import { AppError, array, hash, id, object, text } from "../contracts";
import { Store } from "../storage/database";
import { sources, type SourceDefinition, type SourceId } from "./registry";
import { normalize, type SourceJob } from "./adapters";
import { latestHiringThread } from "./technical-feeds";
import { watchedJobs, watchedPolicy, type BoardSource } from "./watched-sources";
export type Transport = (url: string, init?: RequestInit) => Promise<Response>;
export class SourceError extends AppError {
  constructor(code: string, readonly outcome: "failed" | "blocked" | "deferred_quota" | "canceled" | "requires_user_action", readonly nextAllowedAt: string | null = null) { super(code); }
}
export type SourceSnapshot<S extends string = SourceId, J extends SourceJob = SourceJob> = { id: string; source: S; fetched_at: string; captured_at: string; source_snapshot_id: string; jobs: J[]; raw_hash: string; [key: string]: unknown };
type Attempt = { id: string; source: string; scope?: string; at: number; outcome: string; next_allowed_at?: number; [key: string]: unknown };
const day = 86_400_000;

function nextAttempt(history: Attempt[], time: number, cooldown: number, limit: number) {
  const recent = history.filter(a => time - a.at < day), last = history.at(-1);
  return Math.max((last?.at ?? -Infinity) + cooldown,
    recent.length >= limit ? recent[recent.length - limit]!.at + day : 0,
    last?.next_allowed_at ?? 0);
}
export class SourceHttp {
  constructor(private store: Store, private transport: Transport = fetch, private clock = Date.now, private stopSignal?: AbortSignal) {}
  async snapshot(source: SourceId, signal?: AbortSignal) {
    const current = (jobs: SourceJob[]) => jobs.filter(job => !job.expires_at || Date.parse(job.expires_at) > this.clock());
    const snapshot = await this.download(source, sources[source], payload => current(normalize(source, payload)), signal);
    return snapshot.from_cache ? { ...snapshot, jobs: current(snapshot.jobs) } : snapshot;
  }
  boardSnapshot(board: BoardSource) {
    const policy = watchedPolicy(board);
    return this.download(board.provider, policy, payload => watchedJobs(board, payload), undefined, board.slug.toLowerCase(),
      () => this.boardNextAllowed(board));
  }
  boardNextAllowed(board: BoardSource) {
    const policy = watchedPolicy(board), time = this.clock();
    const history = this.store.list<Attempt>("http_attempt").filter(a => a.source === board.provider);
    return Math.max(nextAttempt(history, time, policy.cooldown_ms, policy.chosen_daily_attempts),
      nextAttempt(history.filter(a => a.scope === board.slug.toLowerCase()), time, policy.board_cooldown_ms, policy.board_daily_attempts));
  }
  private async download<S extends string, J extends SourceJob>(source: S, policy: SourceDefinition, parse: (payload: unknown) => J[], signal?: AbortSignal, scope: string | null = null, nextScopedAttempt?: () => number) {
    const time = this.clock();
    if (this.stopSignal?.aborted || signal?.aborted) throw new SourceError("CANCELED", "canceled");
    if (policy.state === "blocked") throw new SourceError("SOURCE_BLOCKED", "blocked");
    if (!policy.enabled || policy.state === "manual_only" || !policy.endpoint || policy.state === "conditional") throw new SourceError("SOURCE_REQUIRES_USER_ACTION", "requires_user_action");
    if (this.store.list("source_block").some(block => block.source === source && block.policy_version === policy.version)) throw new SourceError("SOURCE_BLOCKED_PENDING_REVIEW", "blocked");
    const cache = this.store.latestSourceSnapshot<SourceSnapshot<S, J>>(source, scope);
    if (cache && time - Date.parse(cache.fetched_at) < policy.cache_ms) return { ...cache, from_cache: true };
    const next = nextScopedAttempt?.() ?? nextAttempt(this.store.list<Attempt>("http_attempt").filter(a => a.source === source), time, policy.cooldown_ms, policy.chosen_daily_attempts);
    if (time < next) throw new SourceError("SOURCE_COOLDOWN_OR_QUOTA", "deferred_quota", new Date(next).toISOString());
    const attempt: Attempt = { id: id(), source, at: time, outcome: "attempting", ...(scope === null ? {} : { scope }) };
    this.store.insert("http_attempt", attempt);
    const responses: Response[] = [];
    try {
      const hashes: string[] = [];
      const read = async (url: string, index = hashes.length): Promise<unknown> => {
        const endpoint = new URL(url);
        const allowed = (url: URL) => url.protocol === "https:" && !url.port && !url.username && !url.password && policy.domains.includes(url.hostname);
        if (!allowed(endpoint)) throw new SourceError("DESTINATION_NOT_ALLOWLISTED", "blocked");
        const signals = [AbortSignal.timeout(15_000)];
        if (this.stopSignal) signals.push(this.stopSignal);
        if (signal) signals.push(signal);
        const response = await this.transport(url, { redirect: "manual", signal: AbortSignal.any(signals), headers: { accept: policy.format === "json" ? "application/json" : "application/rss+xml, application/atom+xml, text/xml", "user-agent": "personal-jobsearch/0.1 (local personal use; source attribution retained)" } });
        responses.push(response);
        if (this.stopSignal?.aborted || signal?.aborted) throw new SourceError("CANCELED", "canceled");
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("location");
          if (location) { try { if (!allowed(new URL(location, endpoint))) throw new SourceError("DESTINATION_REJECTED", "blocked"); } catch (error) { if (error instanceof SourceError) throw error; } }
          throw new SourceError("REDIRECT_REJECTED", "blocked");
        }
        if (response.status === 401 || response.status === 403) throw new SourceError("SOURCE_ACCESS_BLOCKED", "blocked");
        if (response.status === 429) {
          const retry = response.headers.get("retry-after"), seconds = Number(retry);
          attempt.next_allowed_at = Math.max(attempt.next_allowed_at ?? 0, time + policy.cooldown_ms, retry && Number.isFinite(seconds) ? time + seconds * 1000 : Date.parse(retry ?? "") || 0);
          throw new SourceError("RATE_LIMITED", "deferred_quota", new Date(attempt.next_allowed_at).toISOString());
        }
        if (!response.ok) throw new SourceError(`SOURCE_HTTP_${response.status}`, "failed");
        if (scope !== null && response.status !== 200) throw new SourceError(`SOURCE_HTTP_${response.status}`, "failed");
        if (response.url && !allowed(new URL(response.url))) throw new SourceError("DESTINATION_REJECTED", "blocked");
        const reader = response.body?.getReader(); if (!reader) throw new SourceError("EMPTY_RESPONSE", "failed");
        const chunks: Uint8Array[] = []; let size = 0;
        while (true) {
          const chunk = await reader.read(); if (chunk.done) break;
          size += chunk.value.length; if (size > policy.max_payload_bytes) { await reader.cancel(); throw new SourceError("SOURCE_PAYLOAD_TOO_LARGE", "failed"); } chunks.push(chunk.value);
        }
        const body = Buffer.concat(chunks).toString("utf8");
        hashes[index] = hash(body);
        try { return policy.format === "json" ? JSON.parse(body) : body; } catch { throw new SourceError("MALFORMED_JSON", "failed"); }
      };
      let payload: unknown;
      if (source === "himalayas") {
        // Validate the first page before requesting more from the same host.
        const jobs = new Map<string, unknown>();
        const addPage = (value: unknown) => {
          for (const row of array(object(value).jobs).map(object)) jobs.set(text(row.guid, "guid"), row);
        };
        addPage(await read(policy.endpoint));
        if (this.stopSignal?.aborted || signal?.aborted) throw new SourceError("CANCELED", "canceled");
        // Keep term order for duplicate GUIDs and the snapshot hash.
        const pages = await Promise.allSettled(["developer", "intern", "machine learning"].map((term, index) => {
          const url = new URL(policy.endpoint!);
          url.searchParams.set("q", term);
          return read(url.href, index + 1);
        }));
        const errors = pages.filter(page => page.status === "rejected").map(page => page.reason);
        if (errors.length) {
          const blocked = errors.find(e => e instanceof SourceError && e.outcome === "blocked");
          if (blocked) throw blocked;
          if (attempt.next_allowed_at) throw new SourceError("RATE_LIMITED", "deferred_quota", new Date(attempt.next_allowed_at).toISOString());
          throw errors[0];
        }
        for (const page of pages) if (page.status === "fulfilled") addPage(page.value);
        payload = { jobs: [...jobs.values()] };
      } else payload = await read(policy.endpoint);
      if (source === "hackernews") {
        const thread = latestHiringThread(payload);
        const story = object(await read(`https://hn.algolia.com/api/v1/items/${thread}`));
        if (String(story.id) !== thread || story.author !== "whoishiring") throw new SourceError("HIRING_THREAD_UNAVAILABLE", "failed");
        payload = array(story.children, 2000).map(object).filter(row => row.type === "comment" && String(row.parent_id) === thread && typeof row.text === "string" && row.text.trim())
          .map(row => ({ id: row.id, time: row.created_at_i, text: row.text }));
      }
      const snapshotId = id(), capturedAt = new Date(time).toISOString();
      if (this.stopSignal?.aborted || signal?.aborted) throw new SourceError("CANCELED", "canceled");
      const jobs = parse(payload).map(job => ({ ...job, discovery_url: policy.endpoint!, attribution: policy.attribution, source_snapshot_id: snapshotId, captured_at: capturedAt }));
      const entry: SourceSnapshot<S, J> = { id: snapshotId, source_snapshot_id: snapshotId, source, fetched_at: capturedAt, captured_at: capturedAt, jobs, raw_hash: hashes.length === 1 ? hashes[0]! : hash(hashes), discovery_url: policy.endpoint, attribution: policy.attribution, ...(scope === null ? {} : { scope }) };
      this.store.insert("source_cache", entry);
      attempt.outcome = "success"; return { ...entry, from_cache: false };
    } catch (error) {
      for (const response of responses) if (response.body && !response.body.locked) void response.body.cancel().catch(() => undefined);
      if (this.stopSignal?.aborted || signal?.aborted) { attempt.outcome = "CANCELED"; throw new SourceError("CANCELED", "canceled"); }
      attempt.outcome = error instanceof SourceError ? error.code : "SOURCE_CONTRACT_OR_NETWORK_ERROR";
      if (error instanceof SourceError && error.outcome === "blocked") this.store.insert("source_block", { id: id(), source, policy_version: policy.version, reason: error.code, observed_at: new Date(time).toISOString() });
      if (error instanceof SourceError) throw error;
      if (error instanceof AppError) throw new SourceError(error.code, "failed");
      throw new SourceError(attempt.outcome, "failed");
    } finally { this.store.update("http_attempt", attempt); }
  }
}
