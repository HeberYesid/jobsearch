import { AppError, array, choice, hash, id, identifier, now, object, strings, text } from "../contracts";
import type { Profile } from "./profile";
import { eligible, uniqueIds } from "./profile";
import type { Job } from "./jobs";
export const rulesVersion = "deterministic-v3";
export type RequirementResult = {
  id: string; text: string; locator: string; category: string; priority: "required" | "preferred" | "unclear";
  outcome: "supported" | "partially_supported" | "gap_confirmed" | "unknown" | "conflicted" | "not_applicable";
  claim_id: string | null; evidence_ids: string[]; evidence_locators: string[]; rationale: string;
  interpretation: Record<string, unknown>; hard_blocker: boolean;
  drafting_eligible: boolean;
};
export type Evaluation = {
  id: string; profile_version: string; vacancy_id: string; job_observation_id: string; rules_version: string;
  input_hash: string; created_at: string; results: RequirementResult[]; requirement_inventory_status: "pending_review" | "reviewed_for_decision";
  coverage: { supported_mandatory: number; applicable_mandatory: number; evaluated: number; total: number };
  tier: "recommended" | "needs_information" | "stretch" | "low_fit" | "blocked"; reasons: string[]; stale: boolean;
  [key: string]: unknown;
};
function quoteText(value: string) { return value.normalize("NFC").replace(/\s+/gu, " ").trim(); }

export function checkRequirementQuotes(job: Job, requirements: unknown[]): (Record<string, unknown> & { text: string })[] {
  const posting = quoteText(job.text);
  return requirements.map((value, index) => {
    const requirement = object(value), quote = text(requirement.text, "requirement_text");
    const literal = quoteText(quote).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, "u").test(posting)) {
      throw new AppError("REQUIREMENT_QUOTE_NOT_FOUND", `La cita del requisito ${index + 1} no aparece en la publicación. Copia la frase tal como aparece en el texto original.`);
    }
    return { ...requirement, text: quote };
  });
}

export function evaluateRequirements(p: Profile, j: Job, value: unknown): Evaluation {
  const input = object(value);
  const claimSet = [...eligible(p, "es").usable, ...eligible(p, "en").usable];
  const results: RequirementResult[] = checkRequirementQuotes(j, array(input.requirements, 100)).map(r => {
    let outcome = choice(r.outcome, ["supported", "partially_supported", "gap_confirmed", "unknown", "conflicted", "not_applicable"]);
    const interpretation = object(r.interpretation ?? {});
    let hardBlocker = r.hard_blocker === true;
    if (r.category === "location" && interpretation.allowed_countries !== undefined) {
      const countries = strings(interpretation.allowed_countries).map(s => s.toLowerCase());
      const residence = p.approved && typeof p.preferences.residence === "string" ? p.preferences.residence.toLowerCase() : null;
      if (!residence) outcome = "unknown";
      else if (!countries.includes(residence) && !(residence === "colombia" && countries.includes("co"))) { outcome = "gap_confirmed"; hardBlocker = true; }
    }
    if (r.category === "modality" && typeof interpretation.modality === "string") {
      const accepted = p.approved && Array.isArray(p.preferences.accepted_modalities) ? strings(p.preferences.accepted_modalities) : null;
      if (!accepted) outcome = "unknown";
      else if (!accepted.includes(interpretation.modality)) { outcome = "gap_confirmed"; hardBlocker = true; }
    }
    const cid = r.claim_id ? identifier(r.claim_id) : null, c = claimSet.find(c => c.id === cid);
    if (["supported", "partially_supported"].includes(outcome) && !c) throw new AppError("INELIGIBLE_CLAIM", "El resultado necesita una afirmación aprobada con evidencia válida.");
    if (["supported", "partially_supported"].includes(outcome) && c && ["education", "authorization"].includes(String(r.category)) && c.category !== r.category) throw new AppError("CLAIM_SCOPE_MISMATCH", "Este requisito necesita una afirmación sustentada de la misma categoría; una habilidad técnica no prueba matrícula ni autorización.");
    if (r.category === "professional_experience" && c && c.context !== "professional" && outcome === "supported") outcome = "partially_supported";
    if (r.category === "professional_experience" && c?.context === "professional" && interpretation.minimum_years !== undefined) {
      const minimum = interpretation.minimum_years;
      if (typeof minimum !== "number" || !Number.isFinite(minimum) || minimum < 0) throw new AppError("INVALID_YEARS");
      if (c.facts?.professional_years === undefined) outcome = "unknown";
      else if (c.facts.professional_years < minimum) outcome = "gap_confirmed";
    }
    if (r.category === "working_language") {
      const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
      const minimum = typeof interpretation.minimum_cefr === "string" ? levels.indexOf(interpretation.minimum_cefr) : -1;
      const actual = c?.category === "language" && c.facts?.cefr ? levels.indexOf(c.facts.cefr) : -1;
      if (minimum < 0 || actual < 0) outcome = "unknown";
      else if (actual < minimum) { outcome = "gap_confirmed"; hardBlocker = true; }
    }
    if (r.category === "compensation" && (p.preferences.salary_minimum === undefined || p.preferences.salary_minimum === null)) outcome = "not_applicable";
    return { id: identifier(r.id), text: r.text, locator: text(r.locator, "posting_locator"),
      category: choice(r.category, ["skill", "professional_experience", "project_experience", "education", "working_language", "location", "modality", "hours", "compensation", "authorization", "deadline", "other"]),
      priority: choice(r.priority, ["required", "preferred", "unclear"]), outcome, claim_id: cid,
      evidence_ids: c?.evidence_ids ?? [], evidence_locators: p.evidence.filter(e => c?.evidence_ids.includes(e.id)).map(e => `${e.reference}: ${e.locator}`),
      rationale: text(r.rationale, "rationale"), interpretation, hard_blocker: hardBlocker,
      drafting_eligible: !!cid && eligible(p, j.language).usable.some(claim => claim.id === cid) };
  });
  uniqueIds(results);
  const reviewed = input.inventory_reviewed === true && input.inventory_complete_asserted === true && results.length > 0;
  const mandatory = results.filter(r => r.priority === "required" && r.outcome !== "not_applicable");
  const blockers = mandatory.filter(r => r.hard_blocker && r.outcome === "gap_confirmed");
  const unknowns = results.filter(r => r.priority === "unclear" || r.priority !== "preferred" && ["unknown", "conflicted", "partially_supported"].includes(r.outcome));
  const gaps = results.filter(r => r.outcome === "gap_confirmed");
  const supported = results.filter(r => r.outcome === "supported");
  let tier: Evaluation["tier"] = "needs_information";
  if (blockers.length) tier = "blocked";
  else if (!reviewed || unknowns.length || !p.approved) tier = "needs_information";
  else if (input.role_aligned === true && mandatory.every(r => r.outcome === "supported")) tier = "recommended";
  else if (gaps.length) tier = supported.length ? "stretch" : "low_fit";
  else if (input.role_aligned === false) tier = "low_fit";
  return { id: id(), created_at: now(), profile_version: p.id, vacancy_id: j.id, job_observation_id: j.observation_id,
    rules_version: rulesVersion, input_hash: hash({ profile: p, observation: j.observation_id, requirements: results, reviewed, role_aligned: input.role_aligned, rules: rulesVersion }),
    results, requirement_inventory_status: reviewed ? "reviewed_for_decision" : "pending_review", tier, stale: false,
    reasons: [...(!reviewed ? ["Inventory needs complete candidate review"] : []), ...blockers.map(r => `Mandatory blocker: ${r.text}`), ...unknowns.map(r => `Needs confirmation: ${r.text}`), ...gaps.map(r => `Confirmed gap: ${r.text}`)],
    coverage: { supported_mandatory: mandatory.filter(r => r.outcome === "supported").length, applicable_mandatory: mandatory.length,
      evaluated: results.filter(r => !["unknown", "conflicted"].includes(r.outcome)).length, total: results.length } };
}
