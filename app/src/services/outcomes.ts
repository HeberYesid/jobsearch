import { AppError, instant, now, object } from "../contracts";
import type { Workspace } from "./workspace";
import { effectiveEvents, type Application, type ApplicationEvent } from "../domain/applications";
import type { Observation } from "../domain/jobs";
import type { Evaluation } from "../domain/matching";
import type { SearchRun } from "./search";

export function qualityReport(w: Workspace) {
  const reviews = new Map<string, ReturnType<typeof w.store.list>[number]>();
  for (const review of w.store.list("quality_review")) reviews.set(String(review.evaluation_id), review);
  const labeled = [...reviews.values()].map(r => ({ review: r, evaluation: w.store.get<Evaluation>("evaluation", String(r.evaluation_id)) })).filter(row => row.evaluation);
  const recommended = labeled.filter(row => row.evaluation?.tier === "recommended" && row.review.label !== "unknown");
  const falsePositives = recommended.filter(row => row.review.label === "not_relevant");
  const latest = new Map<string, Evaluation>();
  for (const e of w.store.list<Evaluation>("evaluation")) latest.set(e.vacancy_id, e);
  const requirements = [...latest.values()].flatMap(e => e.results), missing = requirements.filter(r => ["unknown", "conflicted"].includes(r.outcome));
  const fraction = (numerator: number, denominator: number) => ({ numerator, denominator, percent: denominator ? numerator / denominator * 100 : null });
  const sourceRuns = w.store.list<SearchRun>("search_run").flatMap(r => r.sources);
  return { as_of: now(), labeled_evaluations: labeled.length, unknown_labels: labeled.filter(r => r.review.label === "unknown").length,
    labels: labeled.map(row => ({ evaluation_id: row.review.evaluation_id, label: row.review.label, rationale: row.review.rationale, profile_version: row.review.profile_version, job_observation_id: row.review.job_observation_id })),
    recommended_false_positive_rate: fraction(falsePositives.length, recommended.length),
    missing_fact_rate: fraction(missing.length, requirements.length),
    duplicate_decisions: { merge: w.store.list("duplicate_decision").filter(d => d.action === "merge").length, unmerge: w.store.list("duplicate_decision").filter(d => d.action === "unmerge").length },
    sources: [...new Set(sourceRuns.map(s => s.source))].map(source => {
      const rows = sourceRuns.filter(s => s.source === source);
      return { source, runs: rows.length, failures: rows.filter(s => ["failed", "blocked"].includes(s.status)).length, deferred: rows.filter(s => s.status === "deferred_quota").length, cached: rows.filter(s => s.from_cache).length };
    }),
    limitations: ["Candidate judgments describe usefulness, not employer decisions or independent ground truth.", "Only the latest candidate label per frozen evaluation is counted; unknown labels are excluded from the false-positive denominator.", "Missing facts use the latest saved evaluation per vacancy, including stale snapshots; no unlabeled quality estimate is inferred.", "Source run outcomes include cache uses and deferrals; they are not HTTP attempt counts."] };
}
export function outcomes(w: Workspace, value: unknown = {}) {
  const input = object(value), asOf = input.as_of ? instant(input.as_of) : now();
  const maturity = input.maturity_days ?? 14;
  if (typeof maturity !== "number" || !Number.isFinite(maturity) || maturity < 0 || maturity > 365) throw new AppError("INVALID_MATURITY_WINDOW");
  const from = input.from ? instant(input.from) : null, to = input.to ? instant(input.to) : null;
  if (from && to && from > to) throw new AppError("INVALID_COHORT_RANGE");
  const applications = w.store.list<Application>("application"), events = effectiveEvents(w.store.list<ApplicationEvent>("event").filter(e => e.occurred_at <= asOf));
  const eventsByApplication = new Map<string, ApplicationEvent[]>();
  for (const event of events.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))) {
    const timeline = eventsByApplication.get(event.application_id) ?? [];
    timeline.push(event);
    eventsByApplication.set(event.application_id, timeline);
  }
  const artifactsByApplication = new Map<string, ReturnType<typeof w.store.list>>();
  for (const artifact of w.store.list("artifact")) {
    const applicationId = String(artifact.application_id);
    const artifacts = artifactsByApplication.get(applicationId) ?? [];
    artifacts.push(artifact);
    artifactsByApplication.set(applicationId, artifacts);
  }
  const submitted = applications.flatMap(a => {
    const timeline = eventsByApplication.get(a.id) ?? [];
    const submission = timeline.find(e => e.type === "submitted");
    if (!submission || from && submission.occurred_at < from || to && submission.occurred_at > to) return [];
    const results = timeline.filter(e => e.occurred_at >= submission.occurred_at);
    const firstResponse = results.find(e => ["reply", "interview", "interview_round", "offer", "rejected"].includes(e.type));
    const firstInterview = results.find(e => ["interview", "interview_round"].includes(e.type));
    const replied = !!firstResponse;
    const elapsedDays = Math.max(0, (Date.parse(asOf) - Date.parse(submission.occurred_at)) / 86_400_000);
    const observationId = typeof submission.job_observation_id === "string" ? submission.job_observation_id : a.observation_id;
    const snapshot = w.store.get<Observation>("observation", observationId);
    const observation = snapshot ?? w.job(a.vacancy_id);
    return [{ application_id: a.id, vacancy_id: a.vacancy_id, submitted_at: submission.occurred_at, elapsed_days: elapsedDays,
      replied, interviewed: !!firstInterview, first_response_at: firstResponse?.occurred_at ?? null, first_interview_at: firstInterview?.occurred_at ?? null,
      interview_rounds: results.filter(e => ["interview", "interview_round"].includes(e.type)).length,
      offer: results.some(e => e.type === "offer"), rejected: results.some(e => e.type === "rejected"),
      response_state: replied ? "recorded_response" : elapsedDays < maturity ? "pending_recent" : "no_response_recorded_in_selected_window",
      source: observation.source, role: observation.title, language: observation.language,
      observation_id: snapshot?.id ?? null,
      work_mode: snapshot?.work_mode ?? null,
      submission_match: submission.submission_match ?? null,
      observation_available: !!snapshot, language_reviewed: observation.language_status === "candidate_selected" || (observation.language_status === undefined && observation.source === "manual"),
      submitted_artifact_ids: Array.isArray(submission.artifact_ids) ? submission.artifact_ids.filter((value): value is string => typeof value === "string") : [],
      external_cv_version: typeof submission.external_cv_version === "string" ? submission.external_cv_version : null,
      document_versions: (artifactsByApplication.get(a.id) ?? []).map(d => ({ artifact_id: d.id, version: d.version, created_at: d.created_at })) }];
  });
  const responses = submitted.filter(s => s.replied).length;
  const group = (keys: (row: typeof submitted[number]) => string[]) => {
    const groups = new Map<string, typeof submitted>();
    for (const row of submitted) for (const key of new Set(keys(row))) { const rows = groups.get(key) ?? []; rows.push(row); groups.set(key, rows); }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, rows]) => {
      const replies = rows.filter(r => r.replied).length;
      return { key, submitted: rows.length, replied: replies, interviewed: rows.filter(r => r.interviewed).length, offered: rows.filter(r => r.offer).length,
        response_rate: { numerator: replies, denominator: rows.length, percent: replies / rows.length * 100 } };
    });
  };
  return {
    as_of: asOf, cohort: { from, to }, maturity_days: maturity,
    counts: { discovered: w.store.list("job").length, reviewed: new Set(w.store.list("quality_review").map(r => r.evaluation_id)).size,
      saved: applications.filter(a => a.stage === "saved").length,
      preparing: applications.filter(a => ["preparing", "ready_for_review", "ready_to_submit"].includes(a.stage)).length,
      submitted: submitted.length, replied: responses, interviewed: submitted.filter(s => s.interviewed).length,
      interview_rounds: submitted.reduce((total, s) => total + s.interview_rounds, 0), offered: submitted.filter(s => s.offer).length, rejected: submitted.filter(s => s.rejected).length },
    response_rate: { numerator: responses, denominator: submitted.length, percent: submitted.length ? responses / submitted.length * 100 : null },
    pending_recent: submitted.filter(s => s.response_state === "pending_recent").length, submitted,
    by_source: group(row => [row.source]), by_role: group(row => [row.role]), by_language: group(row => [row.language]),
    by_document_version: group(row => row.submitted_artifact_ids.length ? row.submitted_artifact_ids : ["not_recorded"]),
    limitations: ["Discovered/preparing are current workspace counts; submission outcomes use the stated cohort and as-of time.", "Silence is not rejection. Maturity is a reporting choice, not an employer deadline.", "Prepared document history is separate from candidate-asserted submitted artifact IDs. Missing IDs remain not_recorded; document groups may overlap.", "Descriptive counts do not establish a causal product benefit or internet-wide coverage."] };
}
