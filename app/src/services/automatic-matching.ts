import { choice } from "../contracts";
import { automaticMatch, type AutoMatch } from "../domain/automatic-matching";
import type { Profile } from "../domain/profile";
import type { Workspace } from "./workspace";

export type MatchDisposition = "saved" | "dismissed" | "undecided";
type Decision = { id: string; vacancy_id: string; disposition: MatchDisposition };

export function matchingProfile(w: Workspace) {
  const latest = w.store.list<Profile>("profile").at(-1);
  return latest?.approved ? w.profile(latest.id) : undefined;
}

export function matchDispositions(w: Workspace) {
  return new Map(w.store.list<Decision>("match_disposition").map(row => [w.canonicalJobId(row.vacancy_id), row.disposition]));
}

export function jobMatch(w: Workspace, jobId: string) {
  const job = w.job(jobId);
  const match = automaticMatch(job, matchingProfile(w));
  return { match, snapshot: matchSnapshot(match),
    disposition: matchDispositions(w).get(w.canonicalJobId(jobId)) ?? "undecided" };
}

export function matchSnapshot(match: AutoMatch) {
  return {
    version: 1, profile_version: match.profile_version, observation_id: match.observation_id,
    score: match.score, score_range: match.score_range && { ...match.score_range },
    coverage: { ...match.coverage }, weighted_coverage: { ...match.weighted_coverage }, blocked: match.blocked,
  };
}

export function preferenceFeatures(match: AutoMatch) {
  return new Set(match.requirements.flatMap(row => row.category === "modality" && ["remote", "hybrid", "onsite"].includes(row.label)
    ? [`mode:${row.label}`] : row.category === "skill" ? (row.concepts ?? []).map(key => `skill:${key}`) : []));
}

export function setMatchDisposition(w: Workspace, jobId: string, value: unknown) {
  const vacancyId = w.canonicalJobId(jobId);
  const disposition = choice(value, ["saved", "dismissed", "undecided"] as const);
  // Append decisions in order so the newest choice wins even after merging duplicates.
  return w.store.insert("match_disposition", { id: crypto.randomUUID(), vacancy_id: vacancyId, disposition }, vacancyId);
}
