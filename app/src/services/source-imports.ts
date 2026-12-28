import { AppError, choice, hash, id, instant, object, now, safeUrl, text } from "../contracts";
import { canonicalUrl } from "../domain/jobs";
import type { Workspace } from "./workspace";

export type SourceImportFormat = "eml" | "html" | "text" | "url" | "json";
export type DetectedSourceJob = {
  title: string;
  company: string | null;
  location: string | null;
  description: string;
  source_url: string | null;
  apply_url: string | null;
  posted_at: string | null;
  expires_at: string | null;
  language: "es" | "en";
  ats_links: { provider: string; url: string }[];
};
export type SourceImportPreview = {
  id: string;
  input_hash: string;
  source_id: string;
  format: SourceImportFormat;
  captured_at: string;
  detected: DetectedSourceJob;
  confirmation_required: string[];
  requires_confirmation: boolean;
  possible_duplicates: string[];
  warnings: string[];
  original_url: string | null;
  content: string;
};
export type SourceImportCommit = { id: string; input_hash: string; preview_id: string; vacancy_id: string; observation_id: string; ats_links: { provider: string; url: string }[] };

const ATS_PATTERNS: [string, RegExp][] = [
  ["greenhouse", /https?:\/\/(?:boards\.)?greenhouse\.io\/[^\s<>"']+/ig],
  ["lever", /https?:\/\/jobs\.lever\.co\/[^\s<>"']+/ig],
  ["ashby", /https?:\/\/jobs\.ashbyhq\.com\/[^\s<>"']+/ig],
  ["workable", /https?:\/\/(?:apply\.)?workable\.com\/[^\s<>"']+/ig],
  ["workday", /https?:\/\/[^\s<>"']*myworkdayjobs\.com\/[^\s<>"']+/ig],
];

function clean(value: string): string { return value.replace(/\s+/g, " ").trim(); }
function findField(body: string, names: string[]): string | null {
  const key = names.join("|");
  const match = body.match(new RegExp(`(?:^|\\n)\\s*(?:${key})\\s*[:\\-]\\s*(.+)$`, "im"));
  return match ? clean(match[1]!) : null;
}
function stripHtml(html: string): string {
  return clean(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^<>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&"));
}
function trimUrl(value: string): string {
  let end = value.length;
  while (end && "),.;".includes(value.charAt(end - 1))) end--;
  return value.slice(0, end);
}
function urls(body: string): string[] {
  return [...body.matchAll(/https?:\/\/[^\s<>"']+/gi)].map(m => trimUrl(m[0]!));
}
function atsLinks(body: string): { provider: string; url: string }[] {
  const result: { provider: string; url: string }[] = [];
  for (const [provider, pattern] of ATS_PATTERNS) for (const match of body.matchAll(pattern)) {
    try { const url = safeUrl(trimUrl(match[0]!))!; if (!result.some(x => x.url === url)) result.push({ provider, url }); } catch { /* ignore malformed links */ }
  }
  return result;
}
function inferLanguage(body: string): "es" | "en" { return /\b(ubicaci[oó]n|requisitos|postular|empresa|salario)\b/i.test(body) ? "es" : "en"; }
function parseEml(input: string): { body: string; links: string[] } {
  const split = input.split(/\r?\n\r?\n/); const headers = split.shift() ?? ""; const body = split.join("\n\n");
  const decoded = body.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
  return { body: `${headers}\n${decoded}`, links: urls(`${headers}\n${decoded}`) };
}
function parseJson(input: string): { body: string; fields: Record<string, unknown>; links: string[] } {
  let value: unknown; try { value = JSON.parse(input); } catch { throw new AppError("INVALID_SOURCE_IMPORT_JSON"); }
  const root = object(value), fields = root.job && typeof root.job === "object" ? object(root.job) : root;
  const body = JSON.stringify(fields);
  return { body, fields, links: urls(body) };
}
function detect(format: SourceImportFormat, content: string, originalUrl: string | null): DetectedSourceJob {
  let body = content, fields: Record<string, unknown> = {}, links: string[];
  if (format === "eml") ({ body, links } = parseEml(content));
  else if (format === "html") { links = urls(content); body = stripHtml(content); }
  else if (format === "json") ({ body, fields, links } = parseJson(content));
  else if (format === "url") { body = originalUrl ?? content; links = urls(body); }
  else links = urls(content);
  const heading = format === "html" ? clean((content.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i)?.[1] ?? "").replace(/<[^<>]+>/g, " ")) : null;
  const subject = format === "eml" ? findField(body, ["subject"]) : null;
  const urlTitle = format === "url" ? (() => { try { const path = new URL(body).pathname.split("/").filter(Boolean).at(-1) ?? "imported job"; return clean(decodeURIComponent(path).replace(/[-_]+/g, " ")); } catch { return "Imported job"; } })() : null;
  const title = typeof fields.title === "string" ? clean(fields.title) : findField(body, ["title", "job title", "cargo", "puesto"]) ?? heading ?? subject ?? urlTitle ?? (format === "text" ? clean(content.split(/\r?\n/).find(Boolean) ?? "") : "");
  const company = typeof fields.company === "string" ? clean(fields.company) : findField(body, ["company", "empresa", "employer"]);
  const location = typeof fields.location === "string" ? clean(fields.location) : findField(body, ["location", "ubicación", "ubicacion", "where"]);
  const applyCandidate = typeof fields.apply_url === "string" ? fields.apply_url : typeof fields.application_url === "string" ? fields.application_url : findField(body, ["apply", "apply url", "application", "postulación", "postulacion"]);
  let applyUrl: string | null; try { applyUrl = applyCandidate ? safeUrl(applyCandidate, true) : null; } catch { applyUrl = null; }
  const sourceUrl = originalUrl ?? (typeof fields.url === "string" ? safeUrl(fields.url, true) : format === "url" ? safeUrl(content) : null);
  const posted = typeof fields.posted_at === "string" ? fields.posted_at : findField(body, ["posted", "posted at", "publicado"]);
  const expires = typeof fields.expires_at === "string" ? fields.expires_at : findField(body, ["expires", "expires at", "expira"]);
  const allLinks = [...links, ...urls(content)];
  const ats = atsLinks(`${content}\n${allLinks.join("\n")}`);
  if (!applyUrl) applyUrl = ats[0]?.url ?? null;
  const description = typeof fields.description === "string" ? clean(fields.description) : format === "html" ? body : clean(content);
  return { title, company, location, description, source_url: sourceUrl, apply_url: applyUrl, posted_at: posted ?? null, expires_at: expires ?? null, language: typeof fields.language === "string" && fields.language.toLowerCase().startsWith("es") ? "es" : inferLanguage(body), ats_links: ats };
}

export function previewSourceImport(w: Workspace, value: unknown): SourceImportPreview {
  const input = object(value), sourceId = text(input.source_id, "source_id", false, 100), format = choice(input.format, ["eml", "html", "text", "url", "json"] as const);
  const content = text(input.content, "content", format === "url", 900_000);
  const originalUrl = input.original_url === undefined || input.original_url === null || input.original_url === "" ? null : safeUrl(input.original_url);
  const capturedAt = input.captured_at ? instant(input.captured_at) : now();
  const detected = detect(format, content, originalUrl);
  const confirmationRequired = [!detected.title && "title", !detected.company && "company", !detected.location && "location", !detected.apply_url && "apply_url"].filter(Boolean) as string[];
  const possibleDuplicates = w.jobs().filter(j => j.company && detected.company && j.company.toLowerCase() === detected.company.toLowerCase() && j.title.toLowerCase() === detected.title.toLowerCase()).map(j => j.id);
  const preview: SourceImportPreview = { id: id(), input_hash: hash({ sourceId, format, content, originalUrl, capturedAt }), source_id: sourceId, format, captured_at: capturedAt, detected, confirmation_required: confirmationRequired, requires_confirmation: confirmationRequired.length > 0, possible_duplicates: possibleDuplicates, warnings: ["La importación conserva el texto y los enlaces originales; no inicia sesión ni envía postulaciones."], original_url: originalUrl, content };
  return w.store.insert("source_import_preview", preview);
}

export function commitSourceImport(w: Workspace, previewId: string, inputHash: string, accepted: boolean): SourceImportCommit {
  const preview = w.store.get<SourceImportPreview>("source_import_preview", previewId);
  if (!preview) throw new AppError("SOURCE_IMPORT_PREVIEW_NOT_FOUND", "La vista previa no existe.", 404);
  if (preview.input_hash !== inputHash) throw new AppError("SOURCE_IMPORT_INPUT_HASH_MISMATCH");
  if (!accepted) throw new AppError("SOURCE_IMPORT_CONFIRMATION_REQUIRED");
  const prior = w.store.list<SourceImportCommit>("source_import_commit").find(x => x.input_hash === inputHash);
  if (prior) return prior;
  const d = preview.detected, existingByApply = d.apply_url ? w.jobs().find(j => j.apply_url === d.apply_url) : null;
  if (!d.title) throw new AppError("SOURCE_IMPORT_TITLE_REQUIRED", "No se detectó el cargo de la oferta.");
  const captureUrl = existingByApply?.url ?? d.source_url ?? d.apply_url;
  if (!captureUrl) throw new AppError("SOURCE_IMPORT_URL_REQUIRED", "Se requiere un enlace de origen o postulación.");
  const canonical = d.source_url ? canonicalUrl(d.source_url) : canonicalUrl(captureUrl);
  const job = w.captureJob({ title: d.title, company: d.company, location: d.location, text: d.description || d.title, language: d.language, url: captureUrl, apply_url: d.apply_url, posted_at: d.posted_at, source_url: d.source_url, canonical_url: canonical, discovery_url: d.source_url, expires_at: d.expires_at, ats_links: d.ats_links, source_import_id: preview.id, language_reviewed: false }, { source: preview.source_id, recordId: hash(`${preview.source_id}:${d.source_url ?? d.apply_url ?? d.title}`), fetchedAt: preview.captured_at });
  const enriched = { ...job, source_url: d.source_url, canonical_url: d.source_url ? canonicalUrl(d.source_url) : null, discovery_url: d.source_url, expires_at: job.expires_at ?? null, ats_links: d.ats_links, source_import_id: preview.id, source_snapshot_id: preview.id, captured_at: preview.captured_at, attribution: preview.source_id };
  w.store.update("job", enriched);
  const observation = w.store.get("observation", job.observation_id);
  if (observation) w.store.update("observation", { ...observation, ...enriched, id: observation.id, raw: { ...(typeof observation.raw === "object" && observation.raw ? observation.raw : {}), source_import: preview } });
  for (const link of d.ats_links) w.store.insert("ats_observation", { id: id(), vacancy_id: job.id, source_import_id: preview.id, provider: link.provider, url: link.url, observed_at: preview.captured_at, original_source_url: d.source_url });
  return w.store.insert("source_import_commit", { id: id(), input_hash: inputHash, preview_id: preview.id, vacancy_id: job.id, observation_id: job.observation_id, ats_links: d.ats_links });
}
