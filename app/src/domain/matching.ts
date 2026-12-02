import { AppError, array, choice, hash, id, identifier, now, object, strings, text } from "../contracts";
import type { Profile } from "./profile";
import { eligible, uniqueIds } from "./profile";
import { occupationalScopeIds } from "./occupational-scopes";
import type { Job } from "./jobs";
export const rulesVersion = "deterministic-v4";
export type RequirementResult = {
  id: string; text: string; locator: string; category: string; priority: "required" | "preferred" | "unclear";
  quote_source?: { text_hash: string; start: number; end: number };
  comparison_note?: string;
  outcome: "supported" | "partially_supported" | "gap_confirmed" | "unknown" | "conflicted" | "not_applicable";
  claim_id: string | null; evidence_ids: string[]; evidence_locators: string[]; rationale: string;
  interpretation: Record<string, unknown>; hard_blocker: boolean;
  drafting_eligible: boolean;
};
export type RequirementInventory = {
  id: string; profile_version: string; vacancy_id: string; job_observation_id: string;
  rules_version: string; requirements: RequirementResult[]; inventory_status: "pending_review";
  [key: string]: unknown;
};
export type Evaluation = {
  id: string; profile_version: string; vacancy_id: string; job_observation_id: string; rules_version: string;
  requirement_inventory_id?: string;
  input_hash: string; created_at: string; results: RequirementResult[]; requirement_inventory_status: "pending_review" | "reviewed_for_decision";
  coverage: { supported_mandatory: number; applicable_mandatory: number; evaluated: number; total: number };
  tier: "recommended" | "needs_information" | "stretch" | "low_fit" | "blocked"; reasons: string[]; stale: boolean;
  [key: string]: unknown;
};
function quoteText(value: string) { return value.normalize("NFC").replace(/\s+/gu, " ").trim(); }

function checkRequirementQuotes(job: Job, requirements: unknown[]) {
  const posting = quoteText(job.text);
  const textHash = hash(posting);
  return requirements.map((value, index) => {
    const requirement = object(value), quote = text(requirement.text, "requirement_text");
    const literal = quoteText(quote).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, "u").exec(posting);
    if (!match) {
      throw new AppError("REQUIREMENT_QUOTE_NOT_FOUND", `La cita del requisito ${index + 1} no aparece en la publicación. Copia la frase tal como aparece en el texto original.`);
    }
    // Posiciones en UTF-16 sobre el texto NFC con espacios unificados; se registra la primera coincidencia.
    return { requirement, quote, quoteSource: { text_hash: textHash, start: match.index, end: match.index + match[0].length } };
  });
}

export function compareRequirements(p: Profile, j: Job, requirements: unknown): RequirementResult[] {
  const claimSet = [...eligible(p, "es").usable, ...eligible(p, "en").usable];
  const results: RequirementResult[] = checkRequirementQuotes(j, array(requirements, 100)).map(({ requirement: r, quote, quoteSource }) => {
    let outcome = choice(r.outcome, ["supported", "partially_supported", "gap_confirmed", "unknown", "conflicted", "not_applicable"]);
    const interpretation = object(r.interpretation ?? {});
    let comparisonNote: string | undefined;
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
    if (r.category === "professional_experience") {
      const minimum = interpretation.minimum_years;
      if (minimum !== undefined && (typeof minimum !== "number" || !Number.isFinite(minimum) || minimum < 0)) throw new AppError("INVALID_YEARS");
      const scope = interpretation.occupational_scope === undefined ? undefined
        : choice(interpretation.occupational_scope, ["any_professional", ...occupationalScopeIds] as const);
      if (c && ["supported", "partially_supported"].includes(outcome)) {
        if (c.context !== "professional") {
          outcome = "partially_supported";
          comparisonNote = "La experiencia práctica aporta evidencia, pero no acredita experiencia profesional.";
        } else if (c.category !== "experience" || !scope || (scope !== "any_professional" && scope !== c.facts?.occupational_scope)) {
          outcome = "unknown";
          comparisonNote = "Falta confirmar que la experiencia profesional corresponde al ámbito que pide la vacante.";
        } else if (typeof minimum === "number") {
          const actual = c.facts?.professional_years;
          if (actual === undefined) {
            outcome = "unknown";
            comparisonNote = "Falta confirmar cuántos años de experiencia profesional están sustentados.";
          } else if (actual < minimum) {
            outcome = "gap_confirmed";
            comparisonNote = "Los años de experiencia sustentados en ese ámbito son inferiores al mínimo indicado.";
          }
        }
      }
    }
    if (r.category === "working_language") {
      const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
      const minimum = typeof interpretation.minimum_cefr === "string" ? levels.indexOf(interpretation.minimum_cefr) : -1;
      const actual = c?.category === "language" && c.facts?.cefr ? levels.indexOf(c.facts.cefr) : -1;
      if (minimum < 0 || actual < 0) outcome = "unknown";
      else if (actual < minimum) { outcome = "gap_confirmed"; hardBlocker = true; }
    }
    if (r.category === "compensation" && (p.preferences.salary_minimum === undefined || p.preferences.salary_minimum === null)) outcome = "not_applicable";
    return { id: identifier(r.id), text: quote, locator: text(r.locator, "posting_locator"), quote_source: quoteSource,
      ...(comparisonNote ? { comparison_note: comparisonNote } : {}),
      category: choice(r.category, ["skill", "professional_experience", "project_experience", "education", "working_language", "location", "modality", "hours", "compensation", "authorization", "deadline", "other"]),
      priority: choice(r.priority, ["required", "preferred", "unclear"]), outcome, claim_id: cid,
      evidence_ids: c?.evidence_ids ?? [], evidence_locators: p.evidence.filter(e => c?.evidence_ids.includes(e.id)).map(e => `${e.reference}: ${e.locator}`),
      rationale: text(r.rationale, "rationale"), interpretation, hard_blocker: hardBlocker,
      drafting_eligible: !!cid && eligible(p, j.language).usable.some(claim => claim.id === cid) };
  });
  uniqueIds(results);
  return results;
}

export function evaluateInventory(p: Profile, inventory: RequirementInventory, input: Record<string, unknown>): Evaluation {
  const results = inventory.requirements;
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
  return { id: id(), created_at: now(), profile_version: p.id, vacancy_id: inventory.vacancy_id, job_observation_id: inventory.job_observation_id,
    rules_version: rulesVersion, requirement_inventory_id: inventory.id,
    input_hash: hash({ profile: p, inventory, reviewed, role_aligned: input.role_aligned }),
    results, requirement_inventory_status: reviewed ? "reviewed_for_decision" : "pending_review", tier, stale: false,
    reasons: [...(!reviewed ? ["Inventory needs complete candidate review"] : []), ...blockers.map(r => `Mandatory blocker: ${r.text}`), ...unknowns.map(r => `Needs confirmation: ${r.text}`), ...gaps.map(r => `Confirmed gap: ${r.text}`)],
    coverage: { supported_mandatory: mandatory.filter(r => r.outcome === "supported").length, applicable_mandatory: mandatory.length,
      evaluated: results.filter(r => !["unknown", "conflicted"].includes(r.outcome)).length, total: results.length } };
}
