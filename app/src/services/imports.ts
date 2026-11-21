import { AppError, choice, hash, id, object, text } from "../contracts";
import type { Workspace } from "./workspace";
export type ImportPreview = {
  id: string; input_hash: string; kind: "seen_jobs" | "tracker"; source: string;
  rows: Record<string, unknown>[]; ambiguous_rows: number; warnings: string[]; [key: string]: unknown;
};
function csv(input: string): Record<string, unknown>[] {
  const rows: string[][] = []; let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (c === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (c === "," && !quoted) { row.push(field); field = ""; }
    else if (c === "\n" && !quoted) { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (quoted) throw new AppError("INVALID_CSV");
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  const headers = rows.shift()?.map(h => h.trim().toLowerCase()) ?? [];
  if (!headers.includes("title") || new Set(headers).size !== headers.length) throw new AppError("CSV_HEADERS_REQUIRED", "El CSV necesita encabezados únicos, incluido title.");
  return rows.filter(r => r.some(Boolean)).map(r => {
    if (r.length !== headers.length) throw new AppError("INVALID_CSV_ROW");
    return Object.fromEntries(headers.map((h, i) => [h, r[i]]));
  });
}
export function previewImport(w: Workspace, value: unknown): ImportPreview {
  const input = object(value), kind = choice(input.kind, ["seen_jobs", "tracker"]);
  const source = text(input.source, "source", false, 1000), contents = text(input.contents, "contents", false, 800_000);
  let rows: Record<string, unknown>[];
  if (kind === "seen_jobs") {
    let raw: unknown;
    try { raw = JSON.parse(contents); } catch { throw new AppError("INVALID_JSON"); }
    rows = Object.values(object(object(raw).seen)).map(object);
  } else rows = csv(contents);
  if (rows.length > 1000) throw new AppError("IMPORT_TOO_LARGE");
  rows.forEach(r => text(r.title, "title", false, 500));
  const preview: ImportPreview = { id: id(), input_hash: hash({ kind, source, contents }), kind, source, rows,
    ambiguous_rows: kind === "tracker" ? rows.length : 0,
    warnings: ["Las etiquetas antiguas son históricas; no constituyen evaluación ni prueba de envío.", "Se conservarán los campos originales y no se modificarán los archivos fuente."] };
  return w.store.insert("import_preview", preview);
}
export function commitImport(w: Workspace, previewId: string, inputHash: string, accepted: boolean, classifications?: string[]) {
  if (!accepted) throw new AppError("ACCEPTANCE_REQUIRED");
  const preview = w.store.get<ImportPreview>("import_preview", previewId);
  if (!preview) throw new AppError("PREVIEW_NOT_FOUND");
  if (preview.input_hash !== inputHash) throw new AppError("INPUT_HASH_MISMATCH");
  if (preview.kind === "tracker" && (!classifications || classifications.length !== preview.rows.length)) throw new AppError("TRACKER_CLASSIFICATION_REQUIRED");
  classifications?.forEach(c => choice(c, ["saved", "preparing", "skip"]));
  const previous = w.store.list("import_commit").find(c => c.input_hash === inputHash);
  if (previous) return previous;
  return w.store.atomic(() => {
    const vacancies: string[] = [];
    preview.rows.forEach((legacy, i) => {
      if (classifications?.[i] === "skip") return;
      const j = w.captureJob({
        title: legacy.title, company: legacy.company ?? null, url: legacy.url || null,
        text: typeof legacy.description === "string" && legacy.description ? legacy.description : JSON.stringify(legacy, null, 2),
        language: legacy.language === "es" ? "es" : "en", language_reviewed: false, salary: legacy.salary ?? null,
        location: legacy.location ?? null, legacy, import_source: preview.source,
      });
      vacancies.push(j.id);
      if (preview.kind === "tracker") {
        const a = w.prepare(j.id);
        if (classifications?.[i] === "saved") w.event(a.id, { type: "saved", key: `import-${preview.id}-${i}`, notes: "Candidate classified legacy row as saved" });
      }
    });
    return w.store.insert("import_commit", { id: id(), input_hash: inputHash, preview_id: preview.id, vacancy_ids: vacancies });
  });
}
