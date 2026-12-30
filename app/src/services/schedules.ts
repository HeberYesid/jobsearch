import { AppError, id, object, strings, text } from "../contracts";
import { sources, type SourceId } from "../acquisition/registry";
import { Store } from "../storage/database";
import type { SearchCoordinator } from "./search";
import type { WatchedBoards } from "./watched-boards";
export type Schedule = {
  id: string; sources: SourceId[]; keywords: string[]; frequency_hours: number; enabled: boolean;
  timezone: "America/Bogota"; next_due_at: string; missed_intervals: number; last_run_id: string | null; last_outcome: string | null;
  [key: string]: unknown;
};
export class Schedules {
  private active?: Promise<void>; private timer?: ReturnType<typeof setInterval>; private stopping = false;
  constructor(private store: Store, private search: SearchCoordinator, private clock = Date.now, private boards?: WatchedBoards) {}
  list() { return this.store.list<Schedule>("schedule"); }
  private parseSources(value: unknown): SourceId[] {
    if (!Array.isArray(value) || value.length > 100) throw new AppError("INVALID_ARRAY");
    const allowed = Object.keys(sources) as SourceId[];
    return value.map(source => {
      if (typeof source !== "string" || !allowed.includes(source as SourceId)) throw new AppError("INVALID_SOURCE");
      return source as SourceId;
    });
  }
  save(value: unknown): Schedule {
    const input = object(value), hours = input.frequency_hours;
    if (typeof hours !== "number" || ![6, 12, 24].includes(hours)) throw new AppError("FREQUENCY_REQUIRED", "Elige una frecuencia de 6, 12 o 24 horas.");
    const selected = this.parseSources(input.sources), keywords = strings(input.keywords);
    if (!selected.length || !keywords.length || keywords.length > 20 || new Set(selected).size !== selected.length) throw new AppError("INVALID_SCHEDULE_CRITERIA");
    const previous = input.id ? this.store.get<Schedule>("schedule", text(input.id, "id")) : null;
    if (input.id && !previous) throw new AppError("SCHEDULE_NOT_FOUND");
    if (input.enabled === true && selected.some(source => !this.search.autoEligible(source))) {
      throw new AppError("INVALID_SCHEDULE_CRITERIA", "La programación activa solo admite fuentes de búsqueda automática.");
    }
    const schedule: Schedule = { id: previous?.id ?? id(), sources: selected, keywords, frequency_hours: hours, enabled: input.enabled === true,
      timezone: "America/Bogota", next_due_at: new Date(this.clock() + hours * 3_600_000).toISOString(), missed_intervals: previous?.missed_intervals ?? 0,
      last_run_id: previous?.last_run_id ?? null, last_outcome: previous?.last_outcome ?? null };
    return previous ? this.store.update("schedule", schedule) : this.store.insert("schedule", schedule);
  }
  tick(): Promise<void> {
    if (this.stopping) return Promise.resolve();
    if (this.active) return this.active;
    this.active = this.runDue().finally(() => { this.active = undefined; }); return this.active;
  }
  private async runDue() {
    for (const queued of this.list()) {
      const s = this.store.get<Schedule>("schedule", queued.id);
      if (this.stopping || !s?.enabled || Date.parse(s.next_due_at) > this.clock()) continue;
      // Leave the due time intact so the next tick can catch up after a manual search.
      if (this.search.isBusy) return;
      const interval = s.frequency_hours * 3_600_000, time = this.clock();
      s.missed_intervals += Math.max(0, Math.floor((time - Date.parse(s.next_due_at)) / interval));
      s.next_due_at = new Date(time + interval).toISOString(); s.last_outcome = "running";
      this.store.update("schedule", s);
      try {
        const run = await this.search.run({ sources: s.sources, keywords: s.keywords });
        s.last_run_id = run.id; s.last_outcome = run.status;
      } catch (error) { s.last_outcome = error instanceof AppError && error.code === "SEARCH_BUSY" ? "deferred_busy" : "failed"; }
      // A candidate can change or disable the schedule while collection awaits HTTP.
      // Only publish the result onto the latest settings, never the old snapshot.
      const current = this.store.get<Schedule>("schedule", s.id)!;
      this.store.update("schedule", { ...current, last_run_id: s.last_run_id, last_outcome: s.last_outcome });
    }
    if (!this.stopping) await this.boards?.tick();
  }
  start() {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick().catch(() => undefined); }, 30_000);
    this.timer.unref();
    if (this.boards) {
      this.active = this.boards.tick().finally(() => { this.active = undefined; });
      void this.active.catch(() => undefined);
    }
  }
  async close() { this.stopping = true; if (this.timer) clearInterval(this.timer); await this.search.close(); await this.active; }
}
