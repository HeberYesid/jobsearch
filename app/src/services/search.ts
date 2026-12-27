import type { BoardSource } from "../acquisition/watched-sources";
import { keywordMatcher } from "../domain/development-search";
import { AppError, array, hash, id, now, object, strings, text } from "../contracts";
import { SourceError, SourceHttp, type SourceSnapshot, type Transport } from "../acquisition/http";
import { sources, type SourceId } from "../acquisition/registry";
import { portalAdapters, type PortalJob } from "../acquisition/portal-contract";
import type { Workspace } from "./workspace";
import type { Job } from "../domain/jobs";
import { parseDetailRequest, parseSearchRequest, type DetailRequest, type SearchRequest } from "./search-contract";
export type SourceRun = { source: SourceId; status: string; count: number; from_cache: boolean; fetched_at: string | null; code: string | null; next_allowed_at: string | null };
type SearchMatch = { id: string; title: string; company: string | null; change: "new" | "updated" | "unchanged" };
export type SearchRun = { id: string; status: string; criteria: unknown; started_at: string; finished_at: string | null; sources: SourceRun[]; vacancy_ids: string[]; matches?: SearchMatch[]; [key: string]: unknown };

function comparablePosting(job: Job) {
  return JSON.stringify([job.title, job.company, job.text, job.location, job.salary, job.language,
    job.url, job.apply_url, job.posted_at, job.expires_at, job.location_restrictions, job.timezone_restrictions]);
}
export class SearchCoordinator {
  private running = false;
  private http: SourceHttp;
  private shutdown = new AbortController();
  private active?: Promise<unknown>;
  private readonly transport: Transport;
  private readonly clock: () => number;
  get isBusy() { return this.running; }
  presets() { return this.w.store.list("search_preset"); }
  private registeredSourceIds(): SourceId[] { return Object.keys(sources) as SourceId[]; }
  private policy(source: SourceId): { id: SourceId; state?: string; mode?: string; enabled?: boolean; version?: number; [key: string]: unknown } {
    return sources[source] as unknown as { id: SourceId; state?: string; mode?: string; enabled?: boolean; version?: number; [key: string]: unknown };
  }
  private autoEligible(source: SourceId) {
    const policy = this.policy(source);
    return policy.state ? policy.enabled === true && policy.state === "admitted" && ["public_api", "rss"].includes(String(policy.mode)) : policy.enabled === true;
  }
  private sourceStatus(source: SourceId): "blocked" | "requires_user_action" | null {
    const policy = this.policy(source);
    if (policy.state === "blocked") return "blocked";
    if (!this.autoEligible(source)) return "requires_user_action";
    return null;
  }
  private parseSources(value: unknown): SourceId[] {
    return array(value, 100).map(s => {
      const source = text(s, "source");
      if (!this.registeredSourceIds().includes(source as SourceId)) throw new AppError("INVALID_SOURCE");
      return source as SourceId;
    });
  }
  savePreset(value: unknown) {
    const input = object(value), parsed = parseSearchRequest(input, { requirePortalLocation: true }), selected = this.parseSources(parsed.sources), keywords = strings(parsed.keywords);
    if (!selected.length || !keywords.length || keywords.length > 20 || new Set(selected).size !== selected.length) throw new AppError("INVALID_SEARCH_CRITERIA");
    const { opt_in: _optIn, ...criteria } = parsed;
    return this.w.store.insert("search_preset", { id: id(), name: text(input.name, "name", false, 200), ...criteria, sources: selected, keywords, created_at: now() });
  }
  constructor(private w: Workspace, options: { fetch?: Transport; clock?: () => number } = {}) {
    this.transport = options.fetch ?? fetch;
    this.clock = options.clock ?? Date.now;
    this.http = new SourceHttp(w.store, this.transport, options.clock, this.shutdown.signal);
    for (const run of w.store.list<SearchRun>("search_run")) if (run.status === "running") w.store.update("search_run", { ...run, status: "interrupted", finished_at: now() });
  }
  run(value: unknown): Promise<SearchRun> {
    if (this.shutdown.signal.aborted) return Promise.reject(new AppError("SERVICE_STOPPING"));
    if (this.running) return Promise.reject(new AppError("SEARCH_BUSY", "Ya hay una búsqueda en curso.", 409));
    const run = this.execute(value); this.active = run; return run;
  }
  collectBoard<T>(board: BoardSource, consume: (snapshot: Awaited<ReturnType<SourceHttp["boardSnapshot"]>>) => T): Promise<T> {
    if (this.shutdown.signal.aborted) return Promise.reject(new AppError("SERVICE_STOPPING"));
    if (this.running) return Promise.reject(new AppError("SEARCH_BUSY", "Ya hay una búsqueda en curso.", 409));
    this.running = true;
    const run = this.http.boardSnapshot(board).then(consume).finally(() => { this.running = false; });
    this.active = run;
    return run;
  }
  boardNextAllowed(board: BoardSource) { return this.http.boardNextAllowed(board); }
  collectMarketSnapshots(selected: readonly SourceId[], signal: AbortSignal): Promise<SourceRun[]> {
    if (this.shutdown.signal.aborted) return Promise.reject(new AppError("SERVICE_STOPPING"));
    if (this.running) return Promise.reject(new AppError("SEARCH_BUSY", "Ya hay una búsqueda en curso.", 409));
    this.running = true;
    const run = this.executeMarketSnapshots(selected, signal).finally(() => { this.running = false; });
    this.active = run;
    return run;
  }
  // Fetch independent hosts together, then apply captures in the requested order.
  private async *snapshots(selected: readonly SourceId[], signal?: AbortSignal, input?: SearchRequest) {
    for (let start = 0; start < selected.length;) {
      const hosts = new Set<string>();
      const batch: SourceId[] = [];
      while (start < selected.length && batch.length < 4) {
        const source = selected[start]!;
        const endpoint = sources[source].endpoint;
        const host = endpoint ? new URL(endpoint).hostname : source;
        if (hosts.has(host)) break;
        hosts.add(host);
        batch.push(source);
        start++;
      }
      const results = await Promise.all(batch.map(async source => {
        try {
          if (signal?.aborted) throw new SourceError("CANCELED", "canceled");
          if (input?.location && (source === "linkedin" || source === "indeed")) {
            return { source, portal: await this.runPortal(source, input) };
          }
          const status = this.sourceStatus(source);
          if (status) throw new SourceError(status === "blocked" ? "SOURCE_BLOCKED" : "SOURCE_REQUIRES_USER_ACTION", status);
          return { source, snapshot: await this.http.snapshot(source, signal) };
        } catch (error) { return { source, error }; }
      }));
      yield* results;
    }
  }
  private async executeMarketSnapshots(selected: readonly SourceId[], signal: AbortSignal): Promise<SourceRun[]> {
    const results: SourceRun[] = [];
    for await (const { source, snapshot, error } of this.snapshots(selected, signal)) {
      try {
        if (!snapshot) throw error;
        results.push({ source, status: snapshot.jobs.length ? "success" : "success_empty", count: snapshot.jobs.length, from_cache: snapshot.from_cache, fetched_at: snapshot.fetched_at, code: null, next_allowed_at: null });
      } catch (error) {
        results.push({ source, status: error instanceof SourceError ? error.outcome : "failed", count: 0, from_cache: false, fetched_at: null, code: error instanceof AppError ? error.code : "SOURCE_FAILED", next_allowed_at: error instanceof SourceError ? error.nextAllowedAt : null });
      }
    }
    return results;
  }
  async close() { this.shutdown.abort(); await this.active?.catch(() => undefined); }
  status() {
    return Object.values(sources).map(source => {
      const latest = this.w.store.latestSourceSnapshot<SourceSnapshot>(source.id);
      return { ...source,
        schedulable: this.autoEligible(source.id),
        user_action_required: this.sourceStatus(source.id) === "requires_user_action",
        blocked_pending_review: this.w.store.list("source_block").filter(b => b.source === source.id && b.policy_version === source.version).at(-1) ?? null,
        last_attempt: this.w.store.list("http_attempt").filter(a => a.source === source.id).at(-1) ?? null,
        last_snapshot: latest ? { fetched_at: latest.fetched_at, raw_hash: latest.raw_hash } : null,
      };
    });
  }
  /** Validate a detail request and return a stored observation when available.
   * Portal adapters can hydrate this shape in a later phase; keeping the
   * validation at the service boundary means HTTP and CLI reject the same
   * malformed source/id pairs before any network request.
   */
  async detail(value: unknown) {
    const request = parseDetailRequest(value);
    const match = this.w.store.list<any>("job").find(job => {
      if (job.source !== request.source) return false;
      if (job.source_record_id === request.id_or_url) return true;
      return typeof job.url === "string" && job.url === request.id_or_url;
    });
    if (match) return { source: request.source, id: match.source_record_id ?? match.id, title: match.title, company: match.company ?? null,
      company_url: match.company_url ?? null, location: match.location ?? null, date: match.posted_at ?? null,
      url: match.url, description: match.text ?? null, salary: match.salary ?? null, work_mode: match.work_mode ?? null,
      employment_type: match.employment_type ?? null, tags: Array.isArray(match.tags) ? match.tags : [], apply_url: match.apply_url ?? null,
      raw_url: match.source_url ?? match.url ?? null, source_record_id: match.source_record_id ?? match.id,
      fetched_at: match.fetched_at ?? null, policy_state: this.policy(request.source).state ?? null };
    const adapter = request.source === "linkedin" || request.source === "indeed" ? portalAdapters[request.source] : null;
    if (adapter) {
      if (request.opt_in !== true) throw new AppError("SOURCE_REQUIRES_USER_ACTION", "Selecciona y confirma el uso experimental de la fuente antes de consultar.");
      try {
        const result = await adapter.detail(request.id_or_url, { fetcher: (input, init) => this.transport(String(input), init), signal: this.shutdown.signal });
        const snapshotId = id();
        const captured = this.capturePortalJob(result.job, result.outcome.fetched_at ?? now(), snapshotId);
        return { ...result.job, fetched_at: result.outcome.fetched_at, policy_state: this.policy(request.source).state ?? null, source_snapshot_id: captured.source_snapshot_id };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const code = error instanceof AppError ? error.code : message.split(":")[0];
        const detail = error instanceof AppError ? message : message.split(":").slice(1).join(":") || message;
        throw new AppError(code && /^[A-Z_]+$/.test(code) ? code : "SOURCE_DETAIL_FAILED", detail, code === "NOT_FOUND" ? 404 : 502);
      }
    }
    throw new AppError("SOURCE_DETAIL_UNAVAILABLE", "No hay un detalle local para esa fuente e identificador.", 404);
  }

  private capturePortalJob(job: PortalJob, fetchedAt: string, snapshotId: string, previous?: Map<string, Job | null>) {
    return this.w.captureJob({
      title: job.title, company: job.company, url: job.url, apply_url: job.apply_url,
      text: job.description || job.title, language: "en", salary: job.salary, location: job.location,
      posted_at: job.date, source_url: job.raw_url ?? job.url, attribution: sources[job.source as SourceId]?.attribution ?? job.source,
      raw_source: { ...job },
    }, { source: job.source, recordId: job.source_record_id, fetchedAt, snapshotId }, previous);
  }

  private async runPortal(source: "linkedin" | "indeed", input: SearchRequest): Promise<{ jobs: PortalJob[]; fetched_at: string }> {
    const adapter = portalAdapters[source];
    if (!input.location) throw new AppError("BAD_ARG", "LinkedIn e Indeed requieren location.");
    if (input.opt_in !== true) throw new AppError("SOURCE_REQUIRES_USER_ACTION", "Selecciona y confirma el uso experimental de la fuente antes de consultar.");
    const policy = sources[source], time = this.clock(), history = this.w.store.list<any>("http_attempt").filter(attempt => attempt.source === source);
    const recent = history.filter(attempt => time - Number(attempt.at) < 86_400_000);
    const last = history.at(-1), budget = policy.request_budget?.daily_attempts ?? policy.chosen_daily_attempts;
    const next = Math.max(last ? Number(last.at) + (policy.request_budget?.cooldown_ms ?? policy.cooldown_ms) : 0, recent.length >= budget ? Number(recent[0]?.at ?? time) + 86_400_000 : 0);
    if (time < next) throw new AppError("SOURCE_COOLDOWN_OR_QUOTA", "La fuente está en pausa por enfriamiento o cuota.", 429);
    const attempt = { id: id(), source, at: time, outcome: "attempting" };
    this.w.store.insert("http_attempt", attempt);
    const deps = { fetcher: (input: RequestInfo | URL, init?: RequestInit) => this.transport(String(input), init), signal: this.shutdown.signal };
    try {
      const result = await adapter.search({ query: input.keywords.join(" "), location: input.location, jobage: input.jobage, jobage_minutes: input.jobage_minutes, remote: input.remote, page: input.page, limit: input.limit, include_details: input.include_details }, deps);
      attempt.outcome = "success";
      this.w.store.update("http_attempt", attempt);
      if (input.include_details) {
        const cards = result.jobs.slice(0, 10);
        let next = 0;
        const worker = async () => {
          while (next < cards.length && !deps.signal.aborted) {
            const index = next++;
            const card = cards[index]!;
            try {
              const key = source === "indeed" ? card.url : card.id;
              cards[index] = (await adapter.detail(key, deps)).job;
            } catch { /* Keep the original card when a detail is unavailable. */ }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, cards.length) }, worker));
        result.jobs = cards;
      }
    const snapshotId = id();
    this.w.store.insert("portal_snapshot", { id: snapshotId, source, request_url: result.request_url, fetched_at: result.outcome.fetched_at, raw_hash: hash(result.jobs), jobs: result.jobs, parser_version: "portal-v1", policy_version: sources[source].policy_version });
      return { jobs: result.jobs.map(job => ({ ...job, source_snapshot_id: snapshotId })), fetched_at: result.outcome.fetched_at ?? now() };
    } catch (error) {
      attempt.outcome = error instanceof AppError ? error.code : "SOURCE_FAILED";
      this.w.store.update("http_attempt", attempt);
      throw error;
    }
  }
  private async execute(value: unknown): Promise<SearchRun> {
    if (this.running) throw new AppError("SEARCH_BUSY", "Ya hay una búsqueda en curso.", 409);
    const request = object(value), preset = request.preset_id ? this.w.store.get("search_preset", text(request.preset_id, "preset_id")) : null;
    if (request.preset_id && !preset) throw new AppError("PRESET_NOT_FOUND");
    const input = parseSearchRequest(preset ? { ...preset, opt_in: request.opt_in } : request), selected = this.parseSources(input.sources);
    const keywords = input.keywords.map(s => s.toLowerCase());
    const matches = keywordMatcher(keywords);
    const previous = new Map<string, Job | null>();
    const captured = new Map<string, Job>();
    this.running = true;
    const run: SearchRun = { id: id(), status: "running", criteria: { ...input, sources: selected, keywords }, preset_id: preset?.id ?? null, started_at: now(), finished_at: null, sources: [], vacancy_ids: [], matches: [] };
    try {
      this.w.store.insert("search_run", run);
      for await (const { source, snapshot, portal, error } of this.snapshots(selected, undefined, input)) {
        if (source === "linkedin" || source === "indeed") {
          if (!input.location) {
            run.sources.push({ source, status: "blocked", count: 0, from_cache: false, fetched_at: null, code: "SOURCE_BLOCKED", next_allowed_at: null });
            continue;
          }
          try {
            if (!portal) throw error;
            const matching = portal.jobs.filter(j => matches(j.title, j.description ?? ""));
            const jobs = this.w.store.atomic(() => matching.map(job => this.capturePortalJob(job, portal.fetched_at, String(job.source_snapshot_id ?? id()), previous)));
            for (const job of jobs) captured.set(job.id, job);
            run.sources.push({ source, status: matching.length ? "success" : "success_empty", count: matching.length, from_cache: false, fetched_at: portal.fetched_at, code: null, next_allowed_at: null });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error), code = error instanceof AppError ? error.code : message.split(":")[0];
            const status = code === "SOURCE_REQUIRES_USER_ACTION" ? "requires_user_action" : ["RATE_LIMITED", "SOURCE_COOLDOWN_OR_QUOTA"].includes(code ?? "") ? "deferred_quota" : "failed";
            run.sources.push({ source, status, count: 0, from_cache: false, fetched_at: null, code: code && /^[A-Z_]+$/.test(code) ? code : "SOURCE_FAILED", next_allowed_at: null });
          }
          continue;
        }
        const status = this.sourceStatus(source);
        if (status) {
          run.sources.push({ source, status, count: 0, from_cache: false, fetched_at: null, code: status === "blocked" ? "SOURCE_BLOCKED" : "SOURCE_REQUIRES_USER_ACTION", next_allowed_at: null });
          continue;
        }
        try {
          if (!snapshot) throw error;
          const matching = snapshot.jobs.filter(j => matches(j.title, j.text));
          const jobs = this.w.store.atomic(() => matching.map(job => this.w.captureJob({ ...job, text: job.text || job.title, raw_source: job.raw, attribution: job.attribution ?? sources[source].attribution }, { source, recordId: job.source_id, fetchedAt: snapshot.fetched_at, snapshotId: snapshot.source_snapshot_id }, previous)));
          for (const job of jobs) captured.set(job.id, job);
          run.sources.push({ source, status: matching.length ? "success" : "success_empty", count: matching.length, from_cache: snapshot.from_cache, fetched_at: snapshot.fetched_at, code: null, next_allowed_at: null });
        } catch (error) {
          run.sources.push({ source, status: error instanceof SourceError ? error.outcome : "failed", count: 0, from_cache: false, fetched_at: null, code: error instanceof AppError ? error.code : "SOURCE_FAILED", next_allowed_at: error instanceof SourceError ? error.nextAllowedAt : null });
        }
      }
      run.vacancy_ids = [...captured.keys()];
      run.matches = [...captured.values()].map(job => ({ id: job.id, title: job.title, company: job.company,
        change: !previous.get(job.id) ? "new" : comparablePosting(previous.get(job.id)!) === comparablePosting(job) ? "unchanged" : "updated" }));
      const success = run.sources.filter(s => ["success", "success_empty"].includes(s.status)).length;
      run.status = success === selected.length ? run.vacancy_ids.length ? "success" : "success_empty" : success ? "partial" : "failed";
      if (run.sources.every(s => s.status === "canceled")) run.status = "canceled";
      else if (run.sources.every(s => s.status === "requires_user_action")) run.status = "requires_user_action";
      else if (run.sources.every(s => s.status === "blocked")) run.status = "blocked";
      else if (run.sources.every(s => s.status === "deferred_quota")) run.status = "deferred_quota";
      run.finished_at = now(); return this.w.store.update("search_run", run);
    } finally { this.running = false; }
  }
}
