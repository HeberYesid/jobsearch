import type { Application } from "../domain/applications";
import type { Job } from "../domain/jobs";
import type { Evaluation } from "../domain/matching";
import { eligible, type Profile } from "../domain/profile";
import { extractMarketSkills, foldMarketText } from "./market-skills";
import type { Workspace } from "./workspace";

export type TodayItem = {
  id: string; title: string; company: string | null; deadline: string | null;
  recommended: boolean; reasons: string[]; supported: string[]; pending: string[];
};

const usa = "(?:u\\.?s\\.?(?:a\\.?)?|ee\\.?\\s*uu\\.?|united states|estados unidos)";
const usLocation = new RegExp("^(?:(?:remote|remot[oa])[\\s,(/-]+)?(?:(?:solo|only)\\s+(?:(?:en|in|from)\\s+)?)?" + usa + "(?:[\\s,)/-]+(?:only|remote|remot[oa]))?\\)?$", "i");
const usHiring = new RegExp("\\b(?:must (?:reside|live|be based) in (?:the )?" + usa + "|(?:residents of|hiring in|remote[\\s(-]+|remoto desde)\\s*(?:the )?" + usa + "[\\s-]+only)(?=\\s*[.!;\\n)]|\\s*$)", "im");
const normalized = (value: string) => foldMarketText(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function hiringLocation(job: Job, description: string, residence: string, evaluation?: Evaluation) {
  const place = job.location ?? "";
  const colombia = residence === "colombia" || residence === "co";
  const inUS = ["us", "u s", "usa", "u s a", "united states", "estados unidos", "ee uu"].includes(residence);
  if (residence && !inUS && (usLocation.test(place.trim()) || usHiring.test(description))) return "excluded";
  if (colombia && /\b(?:excepto|salvo|except|excluding|not hiring in|no contratamos en)\s+colombia\b/i.test(place + "\n" + description)) return "excluded";
  if (colombia && job.colombia_eligibility === "incompatible") return "excluded";
  if (evaluation?.results.some(r => r.category === "location" && r.outcome === "supported")) return "confirmed";
  if (colombia && job.colombia_eligibility === "compatible") return "confirmed";
  if (colombia && job.colombia_eligibility === "unknown") return "unknown";
  const region = normalized(place).replace(/^(?:remote|remot[oa])\s+|\s+(?:remote|remot[oa])$/g, "");
  if (residence && (region === residence || region === "worldwide" || colombia && ["latam", "latin america", "colombia"].includes(region))) return "confirmed";
  return "unknown";
}

export function todayInbox(w: Workspace, asOf = Date.now()): TodayItem[] {
  const profile = w.store.list<Profile>("profile").at(-1);
  const prefs = profile?.approved ? profile.preferences : {};
  const residence = normalized(String(prefs.residence ?? ""));
  const target = normalized(String(prefs.target ?? ""));
  const skills = new Set<string>();
  if (profile) for (const lang of ["es", "en"] as const) {
    for (const claim of eligible(profile, lang).usable) {
      for (const mention of extractMarketSkills("", claim.variants[lang]!)) {
        if (mention.category === "technical") skills.add(mention.skill);
      }
    }
  }
  const handled = new Set(w.store.list<Application>("application").map(a => w.canonicalJobId(a.vacancy_id)));
  const latest = new Map(w.store.list<Evaluation>("evaluation").map(e => [e.vacancy_id, e]));
  const feedback = new Map(w.store.list("quality_review").map(r => [r.evaluation_id, r.label]));
  const candidates = [];
  const jobs = w.store.list<Job>("job");
  const descriptions = new Map(w.store.marketJobTexts(jobs.map(job => job.id)).map(row => [row.id, row.description]));
  for (const job of jobs) {
    if (job.canonical_id || handled.has(job.id) || job.verification === "closed_observed" || job.verification === "unavailable") continue;
    const deadline = job.expires_at ? Date.parse(job.expires_at) : NaN;
    if (deadline <= asOf) continue;
    const saved = latest.get(job.id);
    const checked = saved && w.evaluation(saved.id);
    const evaluation = checked && !checked.stale ? checked : undefined;
    const decision = evaluation?.overrides.at(-1)?.tier;
    if ([evaluation?.tier, decision].some(tier => tier === "blocked" || tier === "low_fit")) continue;
    if (evaluation && ["not_relevant", "relevant_not_actionable"].includes(String(feedback.get(evaluation.id)))) continue;
    const description = descriptions.get(job.id) ?? "";
    const location = hiringLocation(job, description, residence, evaluation);
    if (location === "excluded") continue;
    const modes = prefs.accepted_modalities;
    if (Array.isArray(modes) && modes.length && job.work_mode &&
        !modes.some(m => m === job.work_mode || job.work_mode === "onsite" && String(m).startsWith("onsite_"))) continue;

    const results = evaluation?.results ?? [];
    const supported = [...new Set(results.filter(r => r.outcome === "supported").map(r => r.text))];
    const pending = results.filter(r => r.outcome !== "supported" && r.outcome !== "not_applicable")
      .sort((a, b) => Number(b.priority === "required") - Number(a.priority === "required")).map(r => r.text);
    const recommended = evaluation?.tier === "recommended" && (!decision || decision === "recommended") && location === "confirmed";
    const matchesTarget = !!target && (" " + normalized(job.title) + " ").includes(" " + target + " ");
    const matched = skills.size ? extractMarketSkills(job.title, description).filter(s => skills.has(s.skill)) : [];
    const reasons: string[] = [];
    if (recommended) reasons.push("El cargo y los requisitos obligatorios pasaron tu revisión.");
    if (matchesTarget) reasons.push("El título coincide con tu objetivo de búsqueda.");
    if (matched.length) reasons.push("El anuncio y tu perfil aprobado mencionan " + matched.map(s => s.label).join(", ") + ".");
    if (!reasons.length) reasons.push(evaluation ? "Ya revisaste requisitos de esta vacante." : "Vacante guardada pendiente de evaluación.");
    if (!evaluation || evaluation.requirement_inventory_status !== "reviewed_for_decision") pending.unshift("Revisar los requisitos con tu perfil actual.");
    if (location === "unknown") pending.unshift("Confirmar el país desde el que se puede trabajar.");
    const item: TodayItem = { id: job.id, title: job.title, company: job.company, deadline: Number.isFinite(deadline) ? job.expires_at! : null,
      recommended, reasons, supported, pending: [...new Set(pending)] };
    candidates.push({ item, matchesTarget, skillCount: matched.length, deadline: Number.isFinite(deadline) ? deadline : Infinity, captured: job.captured_at });
  }
  candidates.sort((a, b) => Number(b.item.recommended) - Number(a.item.recommended)
    || Number(b.matchesTarget) - Number(a.matchesTarget) || b.item.supported.length - a.item.supported.length
    || b.skillCount - a.skillCount || a.deadline - b.deadline || b.captured.localeCompare(a.captured) || a.item.id.localeCompare(b.item.id));
  return candidates.slice(0, 5).map(c => c.item);
}
