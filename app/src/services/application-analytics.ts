import { occupationalScopes, type OccupationalScope } from "../domain/occupational-scopes";
import type { Artifact } from "./documents";
import { marketReport } from "./market";
import type { outcomes } from "./outcomes";
import type { Workspace } from "./workspace";

const day = 86_400_000;
const minimumSample = 5;
const unknown = { key: "unknown", label: "Desconocido" };

const families: Record<OccupationalScope, RegExp> = {
  software_development: /\b(developer|desarrollador\w*|programador\w*|frontend|backend|full[ -]?stack|software engineer|ingenier\w+ de software)\b/,
  it_support: /\b(help ?desk|service desk|it support|soporte (?:it|tecnico|ti)|mesa de ayuda)\b/,
  data_analytics: /\b(data (?:analy\w+|scien\w+|engineer)|analist\w+ de datos|cien\w+ de datos|business intelligence)\b/,
  quality_assurance: /\b(qa|sdet|tester|quality assurance|pruebas de software)\b/,
  it_infrastructure: /\b(devops|sre|sysadmin|cloud engineer|infraestructura|site reliability)\b/,
  design: /\b(ux|ui designer|graphic design\w*|product designer|disen\w+ (?:grafico|ux|de producto))\b/,
};

function roleFamily(title: string) {
  const normalized = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const matches = (Object.keys(families) as OccupationalScope[]).filter(key => families[key].test(normalized));
  const key = matches.length === 1 ? matches[0] : undefined;
  return key ? { key, label: occupationalScopes[key] } : unknown;
}

type OutcomeRow = ReturnType<typeof outcomes>["submitted"][number];
type MeasuredRow = OutcomeRow & { mature: boolean; response_days: number | null; interview_in_window: boolean };
type Group = { key: string; label: string };

function withinWindow(start: string, event: string | null, days: number) {
  if (event === null) return null;
  const elapsed = (Date.parse(event) - Date.parse(start)) / day;
  return elapsed >= 0 && elapsed <= days ? elapsed : null;
}

function summarize(rows: MeasuredRow[]) {
  const mature = rows.filter(row => row.mature);
  const delays = mature.flatMap(row => row.response_days === null ? [] : [row.response_days]).sort((a, b) => a - b);
  const middle = Math.floor(delays.length / 2);
  const interviews = mature.filter(row => row.interview_in_window).length;
  return {
    submitted: rows.length,
    mature: mature.length,
    replies: delays.length,
    interview_rate: {
      numerator: interviews, denominator: mature.length,
      percent: mature.length >= minimumSample ? interviews / mature.length * 100 : null,
    },
    median_response_days: delays.length < minimumSample ? null : (delays[middle]! + delays[Math.ceil(delays.length / 2) - 1]!) / 2,
  };
}

function segment(rows: MeasuredRow[], classify: (row: MeasuredRow) => Group) {
  const groups = new Map<string, { group: Group; rows: MeasuredRow[] }>();
  for (const row of rows) {
    const group = classify(row);
    const bucket = groups.get(group.key) ?? { group, rows: [] };
    bucket.rows.push(row);
    groups.set(group.key, bucket);
  }
  return [...groups.values()]
    .map(({ group, rows }) => ({ ...group, ...summarize(rows) }))
    .sort((a, b) => a.label.localeCompare(b.label, "es") || a.key.localeCompare(b.key));
}

function sentCv(row: OutcomeRow, artifacts: Map<string, Artifact>): Group {
  if (row.external_cv_version) return { key: `external:${row.external_cv_version}`, label: `CV externo · ${row.external_cv_version}` };
  const cvs = row.submitted_artifact_ids.flatMap(id => {
    const artifact = artifacts.get(id);
    return artifact?.kind === "cv" && artifact.application_id === row.application_id ? [artifact] : [];
  });
  if (!cvs.length || cvs.some(cv => !cv.file_hash)) return unknown;
  const hashes = [...new Set(cvs.map(cv => cv.file_hash))];
  if (hashes.length !== 1) return { key: "multiple", label: "Varios CV distintos declarados" };
  const key = hashes[0]!;
  return { key, label: `CV · ${key.slice(0, 12)}` };
}

function weeklyMarket(w: Workspace, month: string) {
  const market = marketReport(w.store, { month, missing: "1" });
  return { month, total: market.total, partial: market.partial, profile_available: market.profile_available,
    gaps: market.profile_available ? market.rows.slice(0, 3).map(({ skill, label, count }) => ({ skill, label, count })) : [] };
}

export function applicationAnalytics(w: Workspace, report: ReturnType<typeof outcomes>) {
  const artifacts = new Map(w.store.list<Artifact>("artifact").map(artifact => [artifact.id, artifact]));
  const rows = report.submitted.map(row => ({
    ...row,
    mature: row.elapsed_days >= report.maturity_days,
    response_days: withinWindow(row.submitted_at, row.first_response_at, report.maturity_days),
    interview_in_window: withinWindow(row.submitted_at, row.first_interview_at, report.maturity_days) !== null,
  }));
  const cutoff = Date.parse(report.as_of);
  const matureCutoff = cutoff - report.maturity_days * day;
  const newlyMature = rows.filter(row => row.mature && Date.parse(row.submitted_at) > matureCutoff - 7 * day);
  const recent = rows.filter(row => Date.parse(row.submitted_at) > cutoff - 7 * day);
  const silent = newlyMature.filter(row => !row.first_response_at).length;
  const unknownCv = recent.filter(row => sentCv(row, artifacts).key === unknown.key).length;
  const market = weeklyMarket(w, report.as_of.slice(0, 7));
  const recommendations: string[] = [];
  if (silent) recommendations.push(`Revisa ${silent} envíos que cumplieron la ventana esta semana sin respuesta registrada. Confirma el estado antes de decidir si haces seguimiento.`);
  if (unknownCv) recommendations.push(`Verifica qué CV usaste en ${unknownCv} envíos recientes con versión desconocida. Actualiza el registro si puedes confirmarla.`);
  if (newlyMature.length < minimumSample) recommendations.push("Sigue registrando respuestas antes de comparar segmentos. Esta semana hay pocas postulaciones con la ventana completa.");
  if (market.gaps.length) recommendations.push("Revisa las menciones de Mercado antes de priorizar una habilidad. Verifica si puedes acreditarla o si conviene practicarla.");
  if (!recommendations.length) recommendations.push("Revisa las entrevistas recientes y registra los próximos pasos de cada proceso.");
  return {
    as_of: report.as_of, cohort: report.cohort, maturity_days: report.maturity_days, minimum_sample: minimumSample,
    overall: summarize(rows),
    segments: {
      source: segment(rows, row => row.observation_available ? { key: row.source, label: row.source } : unknown),
      family: segment(rows, row => row.observation_available ? roleFamily(row.role) : unknown),
      language: segment(rows, row => row.observation_available && row.language_reviewed ? { key: row.language, label: row.language === "es" ? "Español" : "Inglés" } : unknown),
      cv: segment(rows, row => sentCv(row, artifacts)),
    },
    weekly: {
      from_exclusive: new Date(cutoff - 7 * day).toISOString(),
      mature_from_exclusive: new Date(matureCutoff - 7 * day).toISOString(), mature_to: new Date(matureCutoff).toISOString(),
      recent_submissions: recent.length, newly_mature: summarize(newlyMature), silent,
      follow_up: newlyMature.filter(row => !row.first_response_at).map(({ application_id, role, submitted_at }) => ({ application_id, role, submitted_at })),
      recommendations, market,
    },
  };
}
