import { AppError, id, now, object, text } from "../contracts";
import type { Job } from "../domain/jobs";
import type { Profile } from "../domain/profile";
import type { Store } from "../storage/database";
import type { Workspace } from "./workspace";
import { guardPosting } from "./posting-guard";

export type RankRequest = {
  all?: boolean;
  limit?: number;
  top?: number;
  focus?: string;
  profile_version?: string;
  now?: string;
};

export type RankRecord = {
  id: string;
  vacancy_id: string;
  observation_id: string;
  profile_version: string | null;
  status: "ranked" | "expired" | "unreachable";
  rank_score: number;
  rank_verdict: "strong_fit" | "good_fit" | "moderate_fit" | "weak_fit" | "poor_fit";
  rank_date: string;
  location_verdict: "PASS" | "FAIL" | "FLAG";
  language_gate: "PASS" | "FAIL" | "FLAG";
  language_note: string;
  deadline: string | null;
  strengths: string[];
  gaps: string[];
  guard: string;
  fetch_attempts: number;
  last_fetch_error: string | null;
  rules_version: string;
  focus: string | null;
  created_at: string;
};

type Candidate = { job: Job; guard: ReturnType<typeof guardPosting> };

function verdict(score: number): RankRecord["rank_verdict"] {
  if (score >= 75) return "strong_fit";
  if (score >= 60) return "good_fit";
  if (score >= 45) return "moderate_fit";
  if (score >= 30) return "weak_fit";
  return "poor_fit";
}

function dateOnly(value: string): string {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function scoreCandidate(candidate: Candidate, profile: Profile | null, focus: string | null, asOf: string): Omit<RankRecord, "id" | "created_at"> {
  const { job, guard } = candidate;
  const body = guard.cleanedText.toLowerCase();
  const focusMatch = focus ? body.includes(focus.toLowerCase()) || job.title.toLowerCase().includes(focus.toLowerCase()) : true;
  const technical = Math.min(100, 35 + (body.match(/\b(api|backend|typescript|javascript|python|sql|git|rest|database|cloud)\b/g)?.length ?? 0) * 8);
  const experience = Math.min(100, 40 + (body.match(/\b(years?|años?|experience|experiencia|junior|intern|internship|pr[aá]ctica)\b/g)?.length ?? 0) * 8);
  const behavioral = Math.min(100, 45 + (body.match(/\b(team|collaborat|communication|comunicaci[oó]n|equipo|ownership)\b/g)?.length ?? 0) * 8);
  const career = focusMatch ? 80 : 35;
  const baseScore = Math.round(technical * 0.30 + experience * 0.25 + behavioral * 0.15 + career * 0.30);

  const acceptedModalities = profile && Array.isArray(profile.preferences?.accepted_modalities)
    ? profile.preferences.accepted_modalities.filter((v): v is string => typeof v === "string").map(v => v.toLowerCase()) : [];
  const location = (job.location ?? "").toLowerCase();
  const locationVerdict: RankRecord["location_verdict"] = !location ? "FLAG"
    : /remote|remoto|worldwide|world wide|latam|colombia/.test(location) && (!acceptedModalities.length || acceptedModalities.some(m => /remote|remoto/.test(m))) ? "PASS"
    : profile && typeof profile.preferences?.residence === "string" && location.includes(String(profile.preferences.residence).toLowerCase()) ? "PASS"
    : profile && acceptedModalities.length ? "FAIL" : "FLAG";
  const profileLanguages = new Set((profile?.claims ?? []).filter(c => c.category === "language" && c.status === "confirmed").flatMap(c => c.approved_languages));
  const languageGate: RankRecord["language_gate"] = !profile ? "FLAG" : profileLanguages.has(job.language) ? "PASS" : "FLAG";
  const languageNote = languageGate === "PASS" ? "La publicación tiene una variante de idioma aprobada." : "Confirma que el idioma de trabajo coincide con una variante aprobada.";
  const expired = typeof job.expires_at === "string" && Number.isFinite(Date.parse(job.expires_at)) && Date.parse(job.expires_at) <= Date.parse(asOf);
  const strengths = [technical >= 65 ? "technical_keywords" : "", experience >= 65 ? "experience_signals" : "", locationVerdict === "PASS" ? "location_match" : ""].filter(Boolean);
  const gaps = [technical < 55 ? "technical_evidence" : "", experience < 55 ? "experience_evidence" : "", locationVerdict === "FAIL" ? "location" : "", languageGate !== "PASS" ? "working_language_confirmation" : ""].filter(Boolean);
  const score = Math.max(0, Math.min(100, baseScore + (guard.guard === "suspicious" ? -5 : 0) + (focusMatch ? 0 : -10)));
  return { vacancy_id: job.id, observation_id: job.observation_id, profile_version: profile?.id ?? null,
    status: guard.guard === "unparseable" ? "unreachable" : expired ? "expired" : "ranked", rank_score: score, rank_verdict: verdict(score), rank_date: dateOnly(asOf),
    location_verdict: locationVerdict, language_gate: languageGate, language_note: languageNote,
    deadline: typeof job.expires_at === "string" && Number.isFinite(Date.parse(job.expires_at)) ? dateOnly(job.expires_at) : null,
    strengths, gaps, guard: guard.guard, fetch_attempts: 1, last_fetch_error: null,
    rules_version: "triage-v1", focus: focus || null };
}

export class RankingService {
  constructor(readonly workspace: Workspace, readonly guard = guardPosting) {}

  rank(value: unknown = {}): { items: RankRecord[]; selected: number; skipped: number; rules_version: string } {
    const input = object(value);
    const all = input.all === true;
    const limit = input.limit === undefined ? 20 : Number(input.limit);
    const top = input.top === undefined ? undefined : Number(input.top);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new AppError("INVALID_LIMIT");
    if (top !== undefined && (!Number.isInteger(top) || top < 1 || top > limit)) throw new AppError("INVALID_TOP");
    const focus = input.focus === undefined ? null : text(input.focus, "focus", false, 200).trim();
    const asOf = input.now === undefined ? new Date().toISOString() : text(input.now, "now", false, 40);
    if (!Number.isFinite(Date.parse(asOf))) throw new AppError("INVALID_TIME");
    const profileId = input.profile_version === undefined ? this.workspace.store.list<Profile>("profile").at(-1)?.id : text(input.profile_version, "profile_version");
    const profile = profileId ? this.workspace.profile(profileId) : null;
    const existing = this.workspace.store.list<RankRecord>("rank");
    const seen = new Set(existing.filter(r => r.status === "ranked").map(r => r.vacancy_id));
    const jobs = this.workspace.store.list<Job>("job").filter(job => !job.canonical_id && (all || !seen.has(job.id))).slice(0, limit);
    const ranked = jobs.map(job => scoreCandidate({ job, guard: this.guard(job.text) }, profile, focus, asOf));
    ranked.sort((a, b) => b.rank_score - a.rank_score || a.vacancy_id.localeCompare(b.vacancy_id));
    const selected = top === undefined ? ranked : ranked.slice(0, top);
    const records = selected.map(row => {
      const previous = existing.find(r => r.vacancy_id === row.vacancy_id);
      const record: RankRecord = { ...row, id: previous?.id ?? id(), created_at: now() };
      if (previous) this.workspace.store.update("rank", record); else this.workspace.store.insert("rank", record, record.vacancy_id);
      return record;
    });
    return { items: records, selected: records.length, skipped: Math.max(0, jobs.length - records.length), rules_version: "triage-v1" };
  }

  list() { return this.workspace.store.list<RankRecord>("rank").toReversed(); }
}

export function rankJobs(workspace: Workspace, value: unknown = {}) { return new RankingService(workspace).rank(value); }
