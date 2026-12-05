import type { Application } from "../domain/applications";
import type { SourceRun } from "./search";
import type { WatchedBoard } from "./watched-boards";
import type { Workspace } from "./workspace";

type DigestJob = { id: string; title: string; at: string };
type SourceCheck = { source: string; at: string; status: string; cached: boolean };

export function dailyDigest(w: Workspace, time = Date.now()) {
  const until = new Date(time).toISOString();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);
  const since = new Date(day + "T00:00:00-05:00").toISOString();
  const closingBy = time + 7 * 86_400_000;
  const newJobs: DigestJob[] = [], closing: DigestJob[] = [];
  const overdue: (DigestJob & { action: string })[] = [];
  const pastSubmission = new Set<string>();
  for (const app of w.store.list<Application>("application")) {
    if (["submitted", "interview", "offer", "withdrawn", "rejected", "closed_without_submission"].includes(app.stage)) {
      pastSubmission.add(w.canonicalJobId(app.vacancy_id));
    }
    if (app.next_action && app.due_at && Date.parse(app.due_at) < time && !["withdrawn", "rejected", "closed_without_submission"].includes(app.stage)) {
      const job = w.job(w.canonicalJobId(app.vacancy_id));
      overdue.push({ id: job.id, title: job.title, at: app.due_at, action: app.next_action });
    }
  }
  for (const job of w.store.dailyJobFacts()) {
    if (job.canonical_id || job.verification === "closed_observed" || job.verification === "unavailable") continue;
    const expires = Date.parse(job.expires_at ?? "");
    if (expires <= time) continue;
    if (job.saved_at >= since && job.saved_at <= until) newJobs.push({ id: job.id, title: job.title, at: job.saved_at });
    if (job.expires_at && expires <= closingBy && !pastSubmission.has(job.id)) closing.push({ id: job.id, title: job.title, at: job.expires_at });
  }
  const byDate = (a: DigestJob, b: DigestJob) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id);
  const latest = new Map<string, SourceCheck>();
  const runs = w.store.dailySearchActivity(since, until);
  for (const run of runs) {
    for (const source of JSON.parse(run.sources_json ?? "[]") as SourceRun[]) {
      latest.set(source.source, { source: source.source, at: run.at, status: source.status, cached: source.from_cache });
    }
  }
  for (const board of w.store.list<WatchedBoard>("watched_board")) {
    const result = board.last_result;
    if (result?.checked_at && result.checked_at >= since && result.checked_at <= until) {
      const name = "Ashby / " + board.slug;
      latest.set(name, { source: name, at: result.checked_at, status: result.status, cached: result.status === "cached" });
    }
  }
  return { day, newJobs, closing: closing.sort(byDate), overdue: overdue.sort(byDate),
    sources: [...latest.values()], interrupted: runs.filter(r => r.status === "interrupted").length,
    running: runs.filter(r => r.status === "running").length };
}
export type DailyDigest = ReturnType<typeof dailyDigest>;
