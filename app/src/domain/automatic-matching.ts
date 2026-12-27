import type { Job } from "./jobs";
import { eligible, type Claim, type Profile } from "./profile";
import { extractMarketSkills, foldMarketText as fold } from "../services/market-skills";

type Priority = "required" | "preferred" | "unclear";
type Category = "skill" | "experience" | "seniority" | "language" | "location" | "modality" | "other";

export type AutoRequirement = {
  category: Category; priority: Priority; label: string;
  citation: { field: "text" | "title" | "location" | "work_mode" | "colombia_eligibility"; quote: string; start: number; end: number };
  outcome: "supported" | "gap" | "unknown";
  reason: string; evidence: { claim_id: string; wording: string; references: string[] } | null;
  blocker: boolean;
};

export type AutoMatch = {
  profile_version: string | null; observation_id: string; score: number | null;
  coverage: { known: number; total: number; unknown: number }; blocked: boolean;
  requirements: AutoRequirement[]; preferences: { target: boolean; modality: number | null };
};

const terms = {
  backend: /\b(?:back[ -]?end|server[ -]side|lado del servidor)\b/,
  frontend: /\b(?:front[ -]?end|client[ -]side|lado del cliente)\b/,
  fullstack: /\bfull[ -]?stack\b/,
  testing: /\b(?:automated testing|test automation|pruebas automatizadas|automatizacion de pruebas)\b/,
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
const required = /\b(?:requirements?|qualifications|required|mandatory|minimum|must|requisitos?|obligatori[oa]s?|indispensable|minim[oa]s?|debes?|excluyente)\b/;
const preferred = /\b(?:preferred|desirable|nice[ -]to[ -]have|bonus|a plus|deseables?|idealmente|valoramos|plus)\b/;
const negative = /\b(?:no|not|without|sin|lack|lacking|learning|aprendiendo|interested in|interes en)\b/;
const us = String.raw`(?:u\.?s\.?a?\.?|ee\.?\s*uu\.?|united states|estados unidos)`;
const geographyExclusion = new RegExp(String.raw`\b(?:excepto|salvo|except|excluding|not hiring in|no contratamos en)\s+colombia\b|\b(?:must (?:live|reside|be based) in|solo (?:en|desde))\s+(?:the )?${us}(?=\s*$|[.!;)]\s*$|\s+only\b)|^(?:remote|remot[oa])?[, /(-]*(?:(?:residents of|solo)\s+)?${us}[ )-]*(?:only)?$`, "i");
const geoInclusion = /\b(?:worldwide|globalmente|desde cualquier pais|latin america|latinoamerica|latam|colombia)\b/;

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
  const evidence = claims.map(claim => ({
    claim, wording: claim.variants[job.language]!,
    value: fold(claim.variants[job.language]!),
    skills: concepts(claim.variants[job.language]!),
  })).filter(entry => !negative.test(entry.value));
  const requirements: AutoRequirement[] = [];
  let citation: AutoRequirement["citation"];
  let priority: Priority = "unclear";
  const seen = new Map<string, number>();
  let recognized = false;
  const add = (category: Category, label: string, outcome: AutoRequirement["outcome"], reason: string, claim?: Claim, hard = false) => {
    recognized = true;
    const key = JSON.stringify([category, label]);
    const existing = seen.get(key);
    const rank = { unclear: 0, preferred: 1, required: 2 };
    if (existing !== undefined && rank[requirements[existing]!.priority] >= rank[priority]) return;
    const row: AutoRequirement = { category, priority, label, citation, outcome, reason,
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

  let section: Priority = "unclear";
  for (const match of job.text.matchAll(/[^\r\n;!?]+?(?:(?<!\b[\p{L}]{1,2})\.(?=\s|$)|(?=[\r\n;!?]|$))/gu)) {
    const quote = match[0].trim();
    if (!quote) continue;
    const start = match.index + match[0].indexOf(quote);
    const value = fold(quote).replace(/^[\s*•#-]+/, "");
    const header = /^(?:requisitos(?: (?:obligatorios|deseables))?|requirements|(?:preferred|minimum|basic) qualifications|qualifications|nice[ -]to[ -]have|responsibilities|benefits|responsabilidades|beneficios)\s*(?::|$)/.exec(value);
    if (header) {
      section = preferred.test(header[0]) ? "preferred" : required.test(header[0]) ? "required" : "unclear";
      if (!value.slice(header[0].length).trim()) continue;
    } else if (/^[\p{L} ]+:$/u.test(value)) section = "unclear";
    priority = preferred.test(value) ? "preferred" : required.test(value) ? "required" : section;
    cite("text", quote, start);
    if (geographyExclusion.test(value) && colombia) locationSignal("text", quote, "gap", start);
    else if (colombia && geoInclusion.test(value) && /\b(?:hiring|applicants?|candidates?|residir|residency|remot[eo]|based|contratamos|candidat[oa]s?)\b/.test(value) &&
      !/\b(?:no|not|except|excluding|excepto|benefits|beneficios)\b/.test(value)) locationSignal("text", quote, "supported", start);

    if (priority === "unclear" && !/\b(?:experienc[ei]a?|proficiency|fluency)\b/.test(value)) continue;
    if (/\b(?:not required|no (?:es )?(?:necesari[oa]|obligatori[oa]|requerid[oa])|no se requiere|no experience required|sin experiencia)\b/.test(value)) continue;
    recognized = false;
    const years = /\b(\d{1,2}(?:[.,]\d+)?)(?:\s*[-–]\s*\d{1,2})?\s*\+?\s*(?:years?|anos)\b/.exec(value);
    if (years) {
      const minimum = Number(years[1]!.replace(",", "."));
      const scope = matchingKeys(scopes, value);
      const general = /\b(?:professional experience|experiencia profesional)\b/.test(value) && /(?:professional experience|experiencia profesional)\s*\.?$/.test(value);
      const scoped = evidence.filter(e => e.claim.category === "experience" && (scope.length === 1 ? e.claim.facts?.occupational_scope === scope[0] : !scope.length && general));
      const measured = scoped.filter(e => e.claim.context === "professional" && e.claim.facts?.professional_years !== undefined)
        .sort((a, b) => b.claim.facts.professional_years! - a.claim.facts.professional_years!)[0];
      const actual = measured?.claim.facts.professional_years;
      add("experience", `${minimum} años · ${scope.join(" / ") || (general ? "experiencia profesional" : "ámbito por confirmar")}`,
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
    for (const [key, label] of concepts(quote)) {
      const supported = evidence.find(e => e.skills.has(key) && ["skill", "experience", "project"].includes(e.claim.category));
      const alternative = /\b(?:or|o|either|cualquiera)\b|\//.test(value);
      add("skill", label, supported && !alternative ? "supported" : "unknown",
        alternative ? "Revisa las alternativas y la combinación de habilidades en la cita." :
          supported ? "Coincide con una afirmación aprobada en el idioma de la vacante." : "Sin evidencia aprobada para esta habilidad en el idioma de la vacante.", supported?.claim);
    }
    if (!recognized && priority !== "unclear") {
      add("other", quote, "unknown", "La regla local requiere revisión humana para interpretar esta cita.");
    }
  }

  cite("title", job.title);
  priority = "unclear";
  const role = matchingKeys(seniorities, fold(job.title));
  for (const level of role.length > 1 && role.includes("mid") ? role.filter(r => r !== "senior") : role) {
    const supported = evidence.find(e => e.claim.category === "experience" && e.claim.context === "professional" &&
      matchingKeys(seniorities, e.value).includes(level));
    add("seniority", level, supported ? "supported" : "unknown",
      supported ? "El nivel aparece en una afirmación profesional aprobada." : "Confirma el nivel; los años de experiencia por sí solos no lo establecen.", supported?.claim);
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
  const modality = job.work_mode && modes.length ? modes.findIndex(mode => mode === job.work_mode ||
    job.work_mode === "onsite" && (mode === "onsite_cucuta" && /\bcucuta\b/.test(city) ||
      mode === "onsite_elsewhere" && !!city && !/\bcucuta\b/.test(city))) : null;
  if (job.work_mode) {
    cite("work_mode", job.work_mode);
    const unresolvedCity = job.work_mode === "onsite" && !city && modes.some(mode => String(mode).startsWith("onsite_"));
    add("modality", job.work_mode, modality === null || modality === -1 && unresolvedCity ? "unknown" : modality >= 0 ? "supported" : "gap",
      "Modalidad comparada con las preferencias aprobadas.", undefined, true);
  }

  const weight = { required: 3, preferred: 1, unclear: 0 };
  const totalWeight = requirements.reduce((sum, r) => sum + weight[r.priority], 0);
  const earned = requirements.reduce((sum, r) => sum + (r.outcome === "supported" ? weight[r.priority] : 0), 0);
  const unknown = requirements.filter(r => r.outcome === "unknown").length;
  const normalize = (value: string) => " " + fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const target = String(prefs.target ?? "").trim();
  return { profile_version: approved?.id ?? null, observation_id: job.observation_id,
    score: approved && totalWeight ? Math.round(100 * earned / totalWeight) : null,
    coverage: { known: requirements.length - unknown, total: requirements.length, unknown },
    blocked: requirements.some(r => r.blocker), requirements,
    preferences: { target: !!target && normalize(job.title).includes(normalize(target)), modality: modality !== null && modality >= 0 ? modality : null } };
}
