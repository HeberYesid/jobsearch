import { AppError, hash, object, strings, text } from "../contracts";
import { SourceError, type SourceSnapshot } from "../acquisition/http";
import { parseWatchedSource, watchedPolicy, type BoardProvider } from "../acquisition/watched-sources";
import { RadarNotifications } from "./radar-notifications";
import { jobMatch } from "./automatic-matching";
import type { Application, ApplicationEvent } from "../domain/applications";
import { effectiveEvents } from "../domain/applications";
import type { Job } from "../domain/jobs";
import type { SearchCoordinator } from "./search";
import type { Workspace } from "./workspace";

const oldAge = 30 * 86_400_000;
type Signal = "reopened" | "changed" | "old";
type BoardSignal = { vacancy_id: string; title: string; signals: Signal[] };
const boardSource = (board: WatchedBoard) => ({ provider: board.provider ?? "ashby" as const, slug: board.slug });
const comparable = ({ title, text, location, work_mode, expires_at, apply_url, salary, location_restrictions }: SourceSnapshot<string>["jobs"][number]) =>
  hash({ title, text, location, work_mode, expires_at, apply_url, salary, location_restrictions });
export type BoardResult = {
  checked_at?: string;
  status: "success" | "cached" | "failed" | "blocked" | "deferred_quota" | "canceled" | "requires_user_action";
  count: number | null; new_alerts: number; code: string | null; next_allowed_at: string | null;
};
export type WatchedBoard = {
  id: string; name: string; slug: string; url: string; keywords: string[]; enabled: boolean; automatic: boolean;
  last_snapshot_id: string | null; last_complete_at: string | null; count: number | null; last_result: BoardResult | null;
  provider?: BoardProvider; signals?: BoardSignal[]; signal_count?: number;
  next_due_at: string | null; [key: string]: unknown;
};
type WatchedPosting = { id: string; vacancy_id: string; fingerprint: string; [key: string]: unknown };
export type JobAlert = { id: string; vacancy_id: string; detected_at: string; read_at: string | null; kind?: "new" | "reopened"; [key: string]: unknown };
export type AlertDetail = ReturnType<WatchedBoards["detail"]>;

export class WatchedBoards {
  constructor(private w: Workspace, private search: SearchCoordinator, private clock = Date.now,
    readonly notifications = new RadarNotifications(w.store, undefined, undefined, clock)) {}

  list() { return this.w.store.list<WatchedBoard>("watched_board"); }

  private board(id: string) {
    const board = this.w.store.get<WatchedBoard>("watched_board", id);
    if (!board) throw new AppError("BOARD_NOT_FOUND", "El tablero no existe.", 404);
    return board;
  }

  save(value: unknown) {
    const input = object(value), prior = input.id === undefined ? null : this.board(text(input.id, "id", false, 100));
    const { slug, url, provider = "ashby" } = prior ?? parseWatchedSource(input.url);
    const interval = watchedPolicy({ provider, slug }).board_cooldown_ms;
    if ((input.enabled !== undefined && typeof input.enabled !== "boolean") || (input.automatic !== undefined && typeof input.automatic !== "boolean")) {
      throw new AppError("INVALID_BOARD_SETTINGS", "Revisa las opciones del tablero.");
    }
    const enabled = input.enabled ?? prior?.enabled ?? true, automatic = enabled && (input.automatic ?? prior?.automatic ?? false);
    const boards = this.list().filter(board => board.id !== prior?.id);
    if (boards.some(board => boardSource(board).provider === provider && board.slug.toLowerCase() === slug.toLowerCase())) throw new AppError("BOARD_ALREADY_WATCHED", "Ya sigues este tablero. Puedes cambiar sus ajustes.", 409);
    if (enabled && boards.filter(board => board.enabled).length >= 20) throw new AppError("BOARD_LIMIT", "Puedes tener hasta veinte tableros activos.");
    const name = text(input.name ?? prior?.name, "nombre del tablero", false, 200).trim();
    const keywords = [...new Set(strings(input.keywords ?? prior?.keywords ?? []).map(s => s.trim().toLowerCase()))];
    if (!keywords.length || keywords.length > 20) throw new AppError("BOARD_KEYWORDS_REQUIRED", "Indica entre uno y veinte términos de cargo para los avisos.");
    const board: WatchedBoard = {
      ...prior, id: prior?.id ?? `${provider}-board:${slug.toLowerCase()}`, provider, name, slug, url, keywords, enabled, automatic,
      last_snapshot_id: prior?.last_snapshot_id ?? null, last_complete_at: prior?.last_complete_at ?? null,
      count: prior?.count ?? null, last_result: prior?.last_result ?? null,
      next_due_at: automatic ? prior?.next_due_at ?? new Date(this.clock() + interval).toISOString() : null,
    };
    return prior ? this.w.store.update("watched_board", board) : this.w.store.insert("watched_board", board);
  }

  async refresh(boardId: string): Promise<BoardResult> {
    const board = this.board(boardId);
    if (!board.enabled) throw new AppError("BOARD_DISABLED", "Activa el tablero antes de actualizarlo.", 409);
    try {
      return await this.search.collectBoard(boardSource(board), async snapshot => {
        // Re-read after the network wait; never overwrite an edit made in the meantime.
        const current = this.board(boardId);
        if (!current.enabled) return this.finish(current, "canceled");
        if (snapshot.from_cache) return this.finish(current, "cached");
        const result = this.w.store.atomic(() => {
          const newAlerts: JobAlert[] = [];
          const knownAlerts = new Map(this.w.store.list<JobAlert>("job_alert").map(alert => [this.w.canonicalJobId(alert.vacancy_id), alert]));
          const unavailable = this.unavailable(), signals = new Map<string, BoardSignal>(), alerted = new Set<string>();
          const previous = current.last_snapshot_id && this.w.store.get<SourceSnapshot<string>>("source_cache", current.last_snapshot_id);
          const previousJobs = new Map((previous ? previous.jobs : []).map(job => [job.source_id, job]));
          const provider = boardSource(current).provider;
          for (const source of snapshot.jobs) {
            const { raw, ...facts } = source;
            const postingKey = `${provider}-posting:${source.source_id}`;
            const saved = this.w.store.get<WatchedPosting>("watched_posting", postingKey);
            const input = { ...facts, company: current.name, raw_source: raw };
            const fingerprint = hash({ ...input, captured_at: undefined, source_snapshot_id: undefined });
            const prior = previousJobs.get(source.source_id);
            const reopened = Boolean(saved && previous && !prior);
            const changed = Boolean(prior && comparable(prior) !== comparable(source));
            const job = saved?.fingerprint === fingerprint ? this.w.job(saved.vacancy_id) :
              this.w.captureJob(input, { source: provider, recordId: source.source_id, fetchedAt: snapshot.fetched_at, snapshotId: snapshot.id, jobId: saved?.vacancy_id });
            if (saved?.fingerprint !== fingerprint) {
              const posting = { id: postingKey, vacancy_id: job.id, fingerprint };
              if (saved) this.w.store.update("watched_posting", posting);
              else this.w.store.insert("watched_posting", posting, job.id);
            }
            const canonical = this.w.canonicalJobId(job.id);
            const flags: Signal[] = [];
            if (reopened) flags.push("reopened");
            if (changed) flags.push("changed");
            if (source.posted_at && Date.parse(snapshot.fetched_at) - Date.parse(source.posted_at) >= oldAge) flags.push("old");
            if (flags.length) {
              const priorFlags = signals.get(canonical)?.signals ?? [];
              signals.set(canonical, { vacancy_id: canonical, title: job.title, signals: [...new Set([...priorFlags, ...flags])] });
            }
            if ((saved && !reopened) || !current.last_snapshot_id || source.colombia_eligibility !== "compatible" ||
                !current.keywords.some(term => job.title.toLowerCase().includes(term))) continue;
            const existing = knownAlerts.get(canonical);
            if ((existing && (!reopened || (existing.kind === "reopened" && previous && existing.detected_at > previous.fetched_at))) ||
                alerted.has(canonical) || unavailable.has(canonical) || job.expired ||
                (job.expires_at && Date.parse(job.expires_at) <= this.clock())) continue;
            const kind = reopened ? "reopened" : "new";
            const alert: JobAlert = { id: existing?.id ?? `job-alert:${canonical}`, vacancy_id: canonical,
              detected_at: snapshot.fetched_at, read_at: null, kind };
            if (existing) this.w.store.update("job_alert", alert);
            else this.w.store.insert("job_alert", alert, canonical);
            alerted.add(canonical);
            newAlerts.push(alert);
          }
          const ordered = [...signals.values()].sort((a, b) => Number(b.signals.includes("reopened")) - Number(a.signals.includes("reopened")) ||
            Number(b.signals.includes("changed")) - Number(a.signals.includes("changed")));
          const result = this.finish({ ...current, last_snapshot_id: snapshot.id, last_complete_at: snapshot.fetched_at, count: snapshot.jobs.length,
            signals: ordered.slice(0, 30), signal_count: ordered.length }, "success", null, newAlerts.length);
          return { result, newAlerts };
        });
        await this.notifications.send(result.newAlerts.map(alert => this.publicDetail(alert)));
        return result.result;
      });
    } catch (error) {
      if (error instanceof AppError && ["SEARCH_BUSY", "SERVICE_STOPPING"].includes(error.code)) throw error;
      const source = error instanceof SourceError ? error : null;
      return this.finish(this.board(boardId), source?.outcome ?? "failed", source?.code ?? "BOARD_CAPTURE_FAILED", 0, source?.nextAllowedAt);
    }
  }

  private finish(board: WatchedBoard, status: BoardResult["status"], code: string | null = null, new_alerts = 0, retry?: string | null) {
    const now = this.clock(), due = Date.parse(board.next_due_at ?? "");
    const allowed = retry ? Date.parse(retry) : this.search.boardNextAllowed(boardSource(board));
    const nextDue = allowed > now ? allowed : (status === "cached" && Number.isFinite(due) && due > now ? due : now + watchedPolicy(boardSource(board)).board_cooldown_ms);
    const result: BoardResult = { status, code, checked_at: new Date(now).toISOString(), count: ["success", "cached"].includes(status) ? board.count : null, new_alerts,
      next_allowed_at: allowed > now && !["blocked", "canceled"].includes(status) ? new Date(allowed).toISOString() : null };
    this.w.store.update("watched_board", { ...board, last_result: result,
      next_due_at: board.automatic ? new Date(status === "blocked" ? now + 86_400_000 : nextDue).toISOString() : null });
    return result;
  }

  async tick() {
    if (this.search.isBusy) return;
    const due = this.list().filter(board => board.enabled && board.automatic && Date.parse(board.next_due_at ?? "") <= this.clock())
      .sort((a, b) => a.next_due_at!.localeCompare(b.next_due_at!))[0];
    if (due) await this.refresh(due.id);
  }

  private unavailable() {
    const blocked = new Set<string>();
    const jobs = this.w.store.list<Job>("job");
    for (const job of jobs) {
      if (job.expired === true || (job.expires_at && Date.parse(job.expires_at) <= this.clock()) || job.verification === "closed_observed" || job.verification === "unavailable") {
        blocked.add(this.w.canonicalJobId(job.id));
      }
    }
    const events = this.w.store.list<ApplicationEvent>("event"), submitted = new Set(effectiveEvents(events).filter(event => event.type === "submitted").map(event => event.application_id));
    for (const app of this.w.store.list<Application>("application")) {
      if (submitted.has(app.id) || ["submitted", "interview", "offer", "rejected"].includes(app.stage)) blocked.add(this.w.canonicalJobId(app.vacancy_id));
    }
    return blocked;
  }

  alerts() {
    const blocked = this.unavailable(), groups = new Map<string, JobAlert>();
    for (const alert of this.w.store.list<JobAlert>("job_alert")) {
      const canonical = this.w.canonicalJobId(alert.vacancy_id);
      if (blocked.has(canonical)) continue;
      const grouped = groups.get(canonical);
      if (!grouped || (alert.kind === "reopened" && alert.detected_at > grouped.detected_at)) {
        groups.set(canonical, { ...alert, vacancy_id: canonical });
      } else if (grouped.kind !== "reopened" || grouped.detected_at === alert.detected_at) {
        grouped.read_at ??= alert.read_at;
      }
    }
    return [...groups.values()].sort((a, b) => b.detected_at.localeCompare(a.detected_at) || a.id.localeCompare(b.id))
      .map(alert => this.detail(alert));
  }

  private publicDetail(alert: JobAlert) {
    const { title, company, salary, source_url, url, colombia_eligibility } = this.w.job(alert.vacancy_id);
    let link: string | null = null;
    const candidate = source_url ?? url;
    if (candidate) {
      const parsed = new URL(candidate);
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.port) link = parsed.href;
    }
    return { title, company, salary, link, colombia_eligibility };
  }

  detail(alert: JobAlert) {
    return { ...alert, ...this.publicDetail(alert), ...jobMatch(this.w, alert.vacancy_id) };
  }

  read(alertId: string) {
    const alert = this.w.store.get<JobAlert>("job_alert", alertId);
    if (!alert) throw new AppError("ALERT_NOT_FOUND", "El aviso no existe.", 404);
    const canonical = this.w.canonicalJobId(alert.vacancy_id), readAt = new Date(this.clock()).toISOString();
    for (const row of this.w.store.list<JobAlert>("job_alert")) {
      if (!row.read_at && this.w.canonicalJobId(row.vacancy_id) === canonical) this.w.store.update("job_alert", { ...row, read_at: readAt });
    }
    return { id: alert.id, read_at: alert.read_at ?? readAt };
  }
}
