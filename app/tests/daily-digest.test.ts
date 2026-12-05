import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { dailyDigest } from "../src/services/daily-digest";

test("el resumen separa novedades, cierres y seguimientos de los resultados de cada fuente", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-digest-")), store = new Store(dir);
  try {
    const w = new Workspace(store);
    const t = Date.now(), iso = (offset: number) => new Date(t + offset).toISOString();
    const capture = (title: string, expires: number) => w.captureJob({ title, text: title, language: "es", expires_at: iso(expires) });
    const soon = capture("Cierra temprano", 86_400_000), sent = capture("Con seguimiento", 2 * 86_400_000);
    const expired = capture("Expirada", -1000), far = capture("Cierra después", 8 * 86_400_000);
    const closed = capture("Cerrada", 1_000);
    store.update("job", { ...closed, verification: "closed_observed" });
    const makeApp = (job: typeof soon, stage: string) => store.insert("application", { id: crypto.randomUUID(), vacancy_id: job.id, stage, next_action: "Contactar", due_at: iso(-1000) });
    makeApp(sent, "submitted"); makeApp(expired, "withdrawn");
    const at = new Date().toISOString();
    store.insert("search_run", { id: "run", started_at: at, finished_at: at, status: "partial", sources: [
      { source: "remotive", status: "success_empty", from_cache: true }, { source: "remoteok", status: "failed", from_cache: false },
    ] });
    store.insert("watched_board", { id: "board", slug: "demo", last_result: { checked_at: at, status: "blocked" } });
    const daily = dailyDigest(w, Date.now());
    expect(daily.newJobs.map(j => j.id).sort()).toEqual([soon.id, sent.id, far.id].sort());
    expect(daily.closing.map(j => j.id)).toEqual([soon.id]);
    expect(daily.overdue).toEqual([{ id: sent.id, title: sent.title, at: iso(-1000), action: "Contactar" }]);
    expect(daily.sources).toMatchObject([{ source: "remotive", status: "success_empty", cached: true },
      { source: "remoteok", status: "failed", cached: false }, { source: "Ashby / demo", status: "blocked" }]);
    expect(dailyDigest(w, t + 86_400_000).newJobs).toEqual([]);
    expect(dailyDigest(w, t + 86_400_000).sources).toEqual([]);
    expect(dailyDigest(w, Date.parse("2026-12-02T04:59:59Z")).day).toBe("2026-12-01");
    expect(dailyDigest(w, Date.parse("2026-12-02T05:00:00Z")).day).toBe("2026-12-02");
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});
