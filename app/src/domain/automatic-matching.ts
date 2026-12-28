import type { Job } from "./jobs";
import { eligible, type Claim, type Profile } from "./profile";
import { extractMarketSkills, foldMarketText as fold } from "../services/market-skills";

import { evidenceClauses, requirementClauses, type Priority } from "./matching-text";
type Category = "skill" | "experience" | "seniority" | "language" | "location" | "modality" | "other";

export type AutoRequirement = {
  category: Category; priority: Priority; label: string;
  citation: { field: "text" | "title" | "location" | "work_mode" | "colombia_eligibility"; quote: string; start: number; end: number };
  outcome: "supported" | "gap" | "unknown";
  reason: string; evidence: { claim_id: string; wording: string; references: string[] } | null;
  blocker: boolean;
  concepts?: string[];
};

export type AutoMatch = {
  profile_version: string | null; observation_id: string; score: number | null;
  coverage: { known: number; total: number; unknown: number }; blocked: boolean;
  score_range: { minimum: number; maximum: number } | null;
  weighted_coverage: { supported: number; gap: number; unknown: number; total: number };
  requirements: AutoRequirement[]; preferences: { target: boolean; modality: number | null };
};

const terms = {
  backend: /\b(?:back[ -]?end|server[ -]side|lado del servidor)\b/,
  frontend: /\b(?:front[ -]?end|client[ -]side|lado del cliente)\b/,
  fullstack: /\bfull[ -]?stack\b/,
  cloud: /\b(?:cloud computing|computacion en la nube)\b/,
  ai: /\b(?:artificial intelligence|inteligencia artificial)\b/,
};
const scopes = {
  software_development: /\b(?:software (?:development|engineering|engineers?)|desarrollo (?:de software|web)|backend|frontend|full[ -]?stack|developer|desarrollador\w*|programming|programacion)\b/,
  it_support: /\b(?:it support|technical support|soporte (?:tecnico|it|ti)|help desk)\b/,
  data_analytics: /\b(?:data analy(?:tics|sis)|analisis de datos)\b/,
  quality_assurance: /\b(?:quality assurance|software testing|qa|calidad de software|pruebas de software)\b/,
  it_infrastructure: /\b(?:infrastructure|infraestructura|devops|it operations)\b/,
  design: /\b(?:design|diseno|ux|ui)\b/,
};
const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
const languages = { English: /\b(?:ingles|english)\b/, Spanish: /\b(?:espanol|spanish|castellano)\b/ };
const seniorities = {
  intern: /\b(?:internship|intern|practicante|practicas|pasantia|pasante)\b/,
  junior: /\b(?:junior|jr)\b/,
  mid: /\b(?:mid[ -]?(?:level)?|semi[ -]?senior|intermedio)\b/,
  senior: /\b(?:senior|sr)\b/,
  lead: /\b(?:tech lead|technical lead|lider tecnico|staff engineer|principal engineer)\b/,
};
const matchingKeys = (patterns: Record<string, RegExp>, value: string) =>
  Object.keys(patterns).filter(key => patterns[key]!.test(value));
const seniorityLevels = (value: string) => matchingKeys(seniorities, value.replace(/\bsemi[ -]?senior\b/g, "intermedio"));
const us = String.raw`(?:u\.?s\.?a?\.?|ee\.?\s*uu\.?|united states|estados unidos)`;
const geographyExclusion = new RegExp(String.raw`\b(?:excepto|salvo|except|excluding|not hiring in|no contratamos en)\s+colombia\b|\b(?:must (?:live|reside|be based) in|solo (?:en|desde))\s+(?:the )?${us}(?=\s*$|[.!;)]\s*$|\s+only\b)|^(?:remote|remot[oa])?[, /(-]*(?:(?:residents of|solo)\s+)?${us}[ )-]*(?:only)?$`, "i");
const geoInclusion = /\b(?:worldwide|globalmente|desde cualquier pais|latin america|latinoamerica|latam|colombia)\b/;

const compareKeys = (a: string, b: string) => a.localeCompare(b, "en");

function concepts(value: string) {
  return new Map([
    ...extractMarketSkills("", value).filter(skill => skill.category !== "language").map(skill => [skill.skill, skill.label] as const),
    ...matchingKeys(terms, fold(value)).map(key => [key, key] as const),
  ]);
}

export function automaticMatch(job: Job, profile?: Profile): AutoMatch {
  const approved = profile?.approved ? profile : undefined;
  const prefs = approved?.preferences ?? {};
  const claims = approved && job.language_status !== "pending_review" ? eligible(approved, job.language).usable : [];
  const evidence = claims.map(claim => {
    const clauses = evidenceClauses(claim.variants[job.language]!);
    return { claim, value: clauses.map(clause => clause.value).join(" "),
      skills: new Map(clauses.flatMap(clause => [...concepts(clause.quote)])) };
  }).filter(entry => entry.value);
  const requirements: AutoRequirement[] = [];
  let citation: AutoRequirement["citation"] = { field: "title", quote: job.title, start: 0, end: job.title.length };
  let priority: Priority = "unclear";
  const seen = new Map<string, number>();
  let recognized: boolean;
  const add = (category: Category, label: string, outcome: AutoRequirement["outcome"], reason: string, claim?: Claim, hard = false,
    keys?: string[], expression?: string) => {
    recognized = true;
    const key = JSON.stringify([category, expression ?? keys ?? label]);
    const existing = seen.get(key);
    const rank = { unclear: 0, preferred: 1, required: 2 };
    if (existing !== undefined && rank[requirements[existing]!.priority] >= rank[priority]) return;
    const row: AutoRequirement = { category, priority, label, citation, outcome, reason, ...(keys ? { concepts: keys } : {}),
      blocker: priority === "required" && outcome === "gap" && hard,
      evidence: claim && approved ? { claim_id: claim.id, wording: claim.variants[job.language]!,
        references: approved.evidence.filter(e => claim.evidence_ids.includes(e.id)).map(e => `${e.reference}: ${e.locator}`) } : null };
    if (existing === undefined) {
      seen.set(key, requirements.length);
      requirements.push(row);
    } else requirements[existing] = row;
  };
  const cite = (field: AutoRequirement["citation"]["field"], quote: string, start = 0) => {
    citation = { field, quote, start, end: start + quote.length };
  };

  const residence = fold(String(prefs.residence ?? "")).trim();
  const colombia = ["co", "colombia"].includes(residence);
  let location: AutoRequirement["citation"] | undefined;
  let locationOutcome: AutoRequirement["outcome"] = "unknown";
  const locationSignal = (field: AutoRequirement["citation"]["field"], quote: string, outcome: AutoRequirement["outcome"], start = 0) => {
    if (locationOutcome === "gap" || outcome === "unknown" && location) return;
    location = { field, quote, start, end: start + quote.length };
    locationOutcome = outcome;
  };
  if (job.location) {
    const place = fold(job.location);
    locationSignal("location", job.location, colombia && geographyExclusion.test(place) ? "gap"
      : colombia && geoInclusion.test(place) || residence && place.trim() === residence ? "supported" : "unknown");
  }
  if (job.colombia_eligibility && (colombia || !location)) {
    locationSignal("colombia_eligibility", job.colombia_eligibility, !colombia ? "unknown"
      : job.colombia_eligibility === "compatible" ? "supported" : job.colombia_eligibility === "incompatible" ? "gap" : "unknown");
  }

  const modesInText = new Map<string, AutoRequirement["citation"]>();
  const bodyLevels = new Map<string, AutoRequirement["citation"]>();
  for (const { quote, start, value, priority: clausePriority, skip } of requirementClauses(job.text)) {
    priority = clausePriority;
    cite("text", quote, start);
    if (geographyExclusion.test(value) && colombia) locationSignal("text", quote, "gap", start);
    else if (colombia && geoInclusion.test(value) && /\b(?:hiring|applicants?|candidates?|residir|residency|remot[eo]|based|contratamos|candidat[oa]s?)\b/.test(value) &&
      !/\b(?:no|not|except|excluding|excepto|benefits|beneficios)\b/.test(value)) locationSignal("text", quote, "supported", start);

    if (skip) continue;
    const mode = /^(?:(?:modalidad|work mode)\s*:\s*)?(remote|remot[oa]|hybrid|hibrid[oa]|on[ -]?site|presencial)$/.exec(value)?.[1];
    if (mode) {
      modesInText.set(/^remot/.test(mode) ? "remote" : /^(?:hybrid|hibrid)/.test(mode) ? "hybrid" : "onsite", citation);
      if (!location) location = citation;
      continue;
    }
    const listedLevels = /^(?:seniority|nivel)\s*:/.test(value) || /\b(?:role|position|rol|cargo|perfil|nivel)\b/.test(value) && priority === "required"
      ? seniorityLevels(value) : [];
    for (const level of listedLevels) bodyLevels.set(level, citation);
    if (priority === "unclear" && !/\b(?:experienc[ei]a?|proficiency|fluency)\b/.test(value)) continue;
    recognized = false;
    const skills = concepts(quote);
    const years = /\b(\d{1,2}(?:[.,]\d+)?)(?:\s*[-–]\s*\d{1,2})?\s*(?:\+\s*)?(?:years?|anos)\b/.exec(value);
    if (years) {
      const minimum = Number(years[1]!.replace(",", "."));
      const scope = matchingKeys(scopes, value);
      const specialized = !scope.length && skills.size === 1 ? [...skills.keys()][0] : undefined;
      const general = /\b(?:professional experience|experiencia profesional)\b/.test(value) && /(?:professional experience|experiencia profesional)\s*\.?$/.test(value);
      const scoped = evidence.filter(e => e.claim.category === "experience" && [...skills.keys()].every(key => e.skills.has(key)) &&
        (scope.length === 1 ? e.claim.facts?.occupational_scope === scope[0] : !scope.length && (specialized || general)));
      const measured = scoped.filter(e => e.claim.context === "professional" && e.claim.facts?.professional_years !== undefined)
        .sort((a, b) => b.claim.facts.professional_years! - a.claim.facts.professional_years!)[0];
      const actual = measured?.claim.facts.professional_years;
      add("experience", `${minimum} años · ${scope.join(" / ") || specialized || (general ? "experiencia profesional" : "ámbito por confirmar")}`,
        actual === undefined ? "unknown" : actual >= minimum ? "supported" : "gap",
        actual === undefined ? "Faltan años profesionales acreditados en el ámbito solicitado." : `La afirmación aprobada acredita ${actual} años. Los periodos no se suman.`, measured?.claim);
    }
    const wantedLanguages = matchingKeys(languages, value);
    const minimumLevel = /\b[abc][12]\b/.exec(value)?.[0]?.toUpperCase();
    for (const language of wantedLanguages) {
      const measured = evidence.filter(e => e.claim.category === "language" && languages[language as keyof typeof languages].test(e.value) &&
        matchingKeys(languages, e.value).length === 1 && e.claim.facts?.cefr);
      const actual = [...new Set(measured.map(e => e.claim.facts.cefr))];
      const comparable = wantedLanguages.length === 1 && minimumLevel && actual.length === 1;
      add("language", `${language}${minimumLevel && wantedLanguages.length === 1 ? " " + minimumLevel : ""}`,
        !comparable ? "unknown" : levels.indexOf(actual[0]!) >= levels.indexOf(minimumLevel) ? "supported" : "gap",
        comparable ? `Nivel aprobado: ${actual[0]}.` : "Falta un nivel MCER inequívoco en la publicación o el perfil.", comparable ? measured[0]?.claim : undefined, true);
    }
    const professional = /\b(?:professional|commercial|profesional(?:es)?|laboral(?:es)?|in production|en produccion)\b/.test(value);
    const skillEvidence = (key: string) => evidence.find(e => e.skills.has(key) &&
      ["skill", "experience", "project"].includes(e.claim.category) && (!professional || e.claim.context === "professional"));
    const context = (claim: Claim) => claim.context === "academic" ? " El contexto acreditado es académico."
      : claim.context === "professional" ? " El contexto acreditado es profesional." : "";
    const alternatives = quote.replace(/\s+/gu, " ").split(/ (?:or|o|u) |\//iu).map(part => concepts(part.trim()));
    if (alternatives.length > 1 && alternatives.every(part => part.size) && !years && !wantedLanguages.length) {
      const supported = alternatives.find(part => [...part.keys()].every(key => skillEvidence(key)));
      const supportingClaims = supported && [...new Set([...supported.keys()].map(key => skillEvidence(key)!.claim))];
      const claim = supportingClaims?.length === 1 ? supportingClaims[0] : undefined;
      add("skill", alternatives.map(part => [...part.values()].join(" + ")).join(" o "),
        supported ? "supported" : "unknown",
        supported ? "Una alternativa completa tiene evidencia aprobada." + (claim ? context(claim) : "") : "Falta confirmar una alternativa completa.",
        claim, false, [...new Set(alternatives.flatMap(part => [...part.keys()]))],
        alternatives.map(part => [...part.keys()].sort(compareKeys).join("+")).sort(compareKeys).join("|"));
    } else if (!years) {
      for (const [key, label] of skills) {
        const supported = skillEvidence(key);
        add("skill", label, supported ? "supported" : "unknown",
          supported ? "Coincide con una afirmación aprobada en el idioma de la vacante." + context(supported.claim)
            : professional ? "Falta evidencia profesional aprobada para esta habilidad." : "Sin evidencia aprobada para esta habilidad en el idioma de la vacante.",
          supported?.claim, false, [key]);
      }
    }
    if (!recognized && priority !== "unclear" && !listedLevels.length && !(location?.field === "text" && location.start === start)) {
      add("other", quote, "unknown", "La regla local requiere revisión humana para interpretar esta cita.");
    }
  }

  cite("title", job.title);
  priority = "unclear";
  const role = seniorityLevels(fold(job.title));
  const levelsInPosting = new Set([...role, ...bodyLevels.keys()]);
  for (const level of levelsInPosting) {
    cite("title", job.title);
    if (!role.includes(level)) citation = bodyLevels.get(level)!;
    const tension = level === "junior" && requirements.some(r =>
      r.category === "experience" && r.priority === "required" && Number.parseFloat(r.label) >= 3);
    const supported = levelsInPosting.size === 1 && !tension && evidence.find(e =>
      e.claim.category === "experience" && e.claim.context === "professional" && seniorityLevels(e.value).includes(level));
    add("seniority", level, supported ? "supported" : "unknown",
      levelsInPosting.size > 1 ? "La publicación indica niveles distintos. Confirma el nivel con la empresa."
        : tension ? "El cargo se anuncia como junior y pide al menos tres años. Confirma el alcance del puesto."
          : supported ? "El nivel aparece en una afirmación profesional aprobada." : "Confirma el nivel; los años de experiencia por sí solos no lo establecen.",
      supported ? supported.claim : undefined);
  }

  priority = "required";
  if (location) {
    citation = location;
    add("location", "País de contratación", locationOutcome, {
      supported: "La fuente indica una ubicación compatible con la residencia declarada.",
      gap: "La fuente indica una restricción incompatible con Colombia.",
      unknown: "Falta confirmar el país de contratación y la residencia declarada.",
    }[locationOutcome], undefined, true);
  }

  const modes: unknown[] = Array.isArray(prefs.accepted_modalities) ? prefs.accepted_modalities : [];
  const city = fold(job.location ?? "");
  const inferredMode = modesInText.size === 1 ? [...modesInText.keys()][0] : undefined;
  const workMode = job.work_mode ?? inferredMode;
  const modeConflict = modesInText.size > 1 || !!(job.work_mode && inferredMode && job.work_mode !== inferredMode);
  const modality = workMode && modes.length && !modeConflict ? modes.findIndex(mode => mode === workMode ||
    workMode === "onsite" && (mode === "onsite_cucuta" && /\bcucuta\b/.test(city) ||
      mode === "onsite_elsewhere" && !!city && !/\bcucuta\b/.test(city))) : null;
  if (workMode || modeConflict) {
    if (job.work_mode) cite("work_mode", job.work_mode);
    else citation = modesInText.values().next().value!;
    const unresolvedCity = workMode === "onsite" && !city && modes.some(mode => String(mode).startsWith("onsite_"));
    add("modality", workMode ?? "Modalidad por confirmar", modality === null || modality === -1 && unresolvedCity ? "unknown" : modality >= 0 ? "supported" : "gap",
      modeConflict ? "La publicación contiene señales distintas de modalidad." : "Modalidad comparada con las preferencias aprobadas.", undefined, true);
  }

  const weight = { required: 3, preferred: 1, unclear: 0 };
  const weighted = { supported: 0, gap: 0, unknown: 0, total: 0 };
  for (const row of requirements) {
    weighted[row.outcome] += weight[row.priority];
    weighted.total += weight[row.priority];
  }
  const percent = (value: number) => Math.round(100 * value / weighted.total);
  const range = approved && weighted.total && job.language_status !== "pending_review"
    ? { minimum: percent(weighted.supported), maximum: percent(weighted.supported + weighted.unknown) } : null;
  const unknown = requirements.filter(r => r.outcome === "unknown").length;
  const normalize = (value: string) => " " + fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const target = String(prefs.target ?? "").trim();
  return { profile_version: approved?.id ?? null, observation_id: job.observation_id,
    score: range && weighted.supported + weighted.gap > 0 ? range.minimum : null,
    score_range: range, weighted_coverage: weighted,
    coverage: { known: requirements.length - unknown, total: requirements.length, unknown },
    blocked: requirements.some(r => r.blocker), requirements,
    preferences: { target: !!target && normalize(job.title).includes(normalize(target)), modality: modality !== null && modality >= 0 ? modality : null } };
}
