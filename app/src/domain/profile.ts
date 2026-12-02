import { AppError, array, choice, identifier, object, strings, text } from "../contracts";
import { occupationalScopeIds, type OccupationalScope } from "./occupational-scopes";

export type Language = "es" | "en";
export type Contact = { id: string; name: string; email: string; phone: string; location: string; links: string[]; approved_at: string; [key: string]: unknown };
export type Evidence = {
  id: string; kind: string; reference: string; locator: string; excerpt: string;
  retain_approved: boolean; hash: string; availability: "retained" | "external_only" | "unavailable" | "mismatch";
};
export type Claim = {
  id: string; category: string; context: "professional" | "academic" | "personal" | "collaborative" | "unknown";
  contribution: string; status: "draft" | "confirmed" | "withdrawn";
  evidence_status: "declared" | "artifact_observed" | "run_observed" | "conflicted" | "unresolved";
  evidence_ids: string[]; caveats: string; variants: Partial<Record<Language, string>>; approved_languages: Language[];
  facts: { cefr?: string; professional_years?: number; occupational_scope?: OccupationalScope };
};
export type Profile = {
  id: string; created_at: string; source_summary: string; input_hash: string; approved: boolean;
  preferences: Record<string, unknown>; claims: Claim[]; evidence: Evidence[]; [key: string]: unknown;
};

const documentContexts = {
  es: { academic: "Contexto académico", personal: "Proyecto personal", collaborative: "Trabajo colaborativo", professional: "", unknown: "" },
  en: { academic: "Academic context", personal: "Personal project", collaborative: "Collaborative work", professional: "", unknown: "" },
};
export function documentContext(claim: Claim, language: Language) {
  return documentContexts[language][claim.context];
}

export function parseClaim(value: unknown): Claim {
  const c = object(value), variants = object(c.variants), approved = strings(c.approved_languages);
  const facts = c.facts === undefined ? {} : object(c.facts);
  if (facts.professional_years !== undefined && (typeof facts.professional_years !== "number" || !Number.isFinite(facts.professional_years) || facts.professional_years < 0 || facts.professional_years > 60)) throw new AppError("INVALID_YEARS");
  if (approved.some(lang => !["es", "en"].includes(lang))) throw new AppError("INVALID_LANGUAGE");
  if (approved.some(lang => !variants[lang])) throw new AppError("MISSING_APPROVED_WORDING", "Cada idioma aprobado necesita su redacción correspondiente.");
  const scope = facts.occupational_scope === undefined ? undefined : choice(facts.occupational_scope, occupationalScopeIds);
  if (scope && (c.context !== "professional" || c.category !== "experience")) {
    throw new AppError("INVALID_EXPERIENCE_SCOPE", "Registra el ámbito laboral solo en una afirmación de experiencia profesional.");
  }
  return {
    id: identifier(c.id), category: text(c.category, "category", false, 100),
    context: choice(c.context, ["professional", "academic", "personal", "collaborative", "unknown"]),
    contribution: text(c.contribution, "contribution", true), status: choice(c.status, ["draft", "confirmed", "withdrawn"]),
    evidence_status: choice(c.evidence_status, ["declared", "artifact_observed", "run_observed", "conflicted", "unresolved"]),
    evidence_ids: strings(c.evidence_ids), caveats: text(c.caveats, "caveats", true),
    variants: Object.fromEntries((["es", "en"] as const).filter(lang => variants[lang]).map(lang => [lang, text(variants[lang], lang)])),
    approved_languages: approved as Language[],
    facts: { ...(facts.cefr ? { cefr: choice(facts.cefr, ["A1", "A2", "B1", "B2", "C1", "C2"]) } : {}),
      ...(facts.professional_years !== undefined ? { professional_years: facts.professional_years as number } : {}), ...(scope ? { occupational_scope: scope } : {}) },
  };
}
export function eligible(profile: Profile, language: Language) {
  const usable: Claim[] = [], pending: { claim_id: string; reason: string }[] = [];
  for (const c of profile.claims) {
    let reason: string | null = null;
    if (!profile.approved || c.status !== "confirmed") reason = "candidate_approval_pending";
    else if (["conflicted", "unresolved"].includes(c.evidence_status)) reason = c.evidence_status;
    else if (!c.contribution || c.context === "unknown") reason = "contribution_unknown";
    else if (!c.evidence_ids.length || c.evidence_ids.some(eid => !profile.evidence.some(e => e.id === eid && e.availability === "retained"))) reason = "evidence_unavailable";
    else if (!c.variants[language] || !c.approved_languages.includes(language)) reason = "language_variant_pending";
    if (reason) pending.push({ claim_id: c.id, reason }); else usable.push(c);
  }
  return { usable, pending };
}
export function uniqueIds(values: { id: string }[]) {
  if (new Set(values.map(v => v.id)).size !== values.length) throw new AppError("DUPLICATE_ID");
}
