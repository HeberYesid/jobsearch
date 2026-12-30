import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { AppError, array, choice, hash, id, object, text } from "../contracts";
import { repositoryRoot } from "../config";
import { createBackup, verifyBackup } from "../storage/backup";
import { Workspace } from "../services/workspace";
import type { Profile } from "../domain/profile";
import type { SearchCoordinator } from "../services/search";
import { disabledSources } from "../acquisition/registry";
import type { Schedules } from "../services/schedules";
import { Documents } from "../services/documents";
import { outcomes, qualityReport } from "../services/outcomes";
import { applicationAnalytics } from "../services/application-analytics";
import { renderPdf, type RenderReport } from "../services/pdf";
import type { Store } from "../storage/database";
import { parseSearchRequest } from "../services/search-contract";
import { rankJobs, RankingService } from "../services/ranking";
import { reportModel, renderReportHtml } from "../services/report";
import { marketEvidence, marketJobSkills, marketReport } from "../services/market";
import type { MarketCollection } from "../services/market-collection";
import type { WatchedBoards } from "../services/watched-boards";
import { radarCatalog } from "../services/radar-catalog";
import { hiringContact } from "../services/hiring-contacts";
import { jobMatch, setMatchDisposition } from "../services/automatic-matching";
import { todayInbox } from "../services/today";
import { Networking } from "../services/networking";
import { dailyDigest } from "../services/daily-digest";
import { authorize, bank, extensionOrigin, redeem, redemptionPath, updateBank } from "../services/autofill";

const pendingRequests = new WeakMap<Store, Map<string, { hash: string; path: string; promise: Promise<unknown> }>>();

const MAX_BODY = 1_000_000;
async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new AppError("JSON_REQUIRED", "Se requiere JSON.", 415);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new AppError("PAYLOAD_TOO_LARGE", "El archivo supera el límite de 1 MB.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("BODY_REQUIRED");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const result = await reader.read(); if (result.done) break;
    size += result.value.length;
    if (size > MAX_BODY) { await reader.cancel(); throw new AppError("PAYLOAD_TOO_LARGE", "El archivo supera el límite de 1 MB.", 413); }
    chunks.push(result.value);
  }
  try { return object(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
  catch (error) { if (error instanceof AppError) throw error; throw new AppError("INVALID_JSON", "Revisa el formato JSON."); }
}
export function profileSources() {
  const root = join(repositoryRoot, "profile");
  if (!existsSync(root)) return [];
  return readdirSync(root).filter(name => /^[a-zA-Z0-9_-]+\.md$/.test(name)).map(name => {
    const contents = readFileSync(join(root, name), "utf8");
    return { name, hash: hash(contents), contents, status: "source_declaration_not_approved", warnings: ["Leer la fuente no confirma sus afirmaciones. Revisa contribución, evidencia y redacción por idioma."] };
  });
}
export async function route(w: Workspace, request: Request, search: SearchCoordinator, schedules: Schedules, market: MarketCollection, boards: WatchedBoards): Promise<Response> {
  const url = new URL(request.url), path = url.pathname, parts = path.split("/").filter(Boolean);
  const documents = new Documents(w);
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  let errorInput: Record<string, unknown> | undefined;
  try {
    if (request.method === "GET") {
      if (path === "/api/networking") return json(new Networking(w).overview(url.searchParams.get("vacancy_id")));
      if (path === "/api/today") {
        const asOf = Date.now();
        return json({ items: todayInbox(w, asOf), digest: dailyDigest(w), networking_reminders: new Networking(w).reminders(asOf) });
      }
      if (path === "/api/autofill/bank") return json(bank(w));
      if (path === "/api/health") return json({ status: "ready", schema_version: 1 });
      if (path === "/api/market/settings") return json(market.settings());
      if (path === "/api/market" || path === "/api/market/evidence") {
        const filters = Object.fromEntries(url.searchParams);
        return json(path === "/api/market" ? marketReport(w.store, filters) : marketEvidence(w.store, filters, text(filters.skill, "skill", false, 100)));
      }
      if (path.startsWith("/api/market/jobs/") && parts.length === 5 && parts[4] === "skills") return json(marketJobSkills(w.store, parts[3]!));
      if (path === "/api/profile/sources") return json(profileSources());
      if (path === "/api/contact") return json(w.contact());
      if (path === "/api/quality") return json(qualityReport(w));
      if (path === "/api/report") {
        const model = reportModel(w);
        if (url.searchParams.get("format") === "html") return new Response(renderReportHtml(model), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
        return json(model);
      }
      if (path === "/api/sources") return json({ admitted: search.status(), disabled: disabledSources });
      if (path === "/api/schedules") return json(schedules.list());
      if (path === "/api/watched-boards") return json(boards.list());
      if (path === "/api/radar/catalog") return json(radarCatalog);
      if (path === "/api/radar/notifications") return json(boards.notifications.settings());
      if (path === "/api/job-alerts") return json(boards.alerts());
      if (path === "/api/search-presets") return json(search.presets());
      if (path === "/api/outcomes") {
        const report = outcomes(w, {
          from: url.searchParams.get("from"), to: url.searchParams.get("to"),
          maturity_days: Number(url.searchParams.get("maturity_days") ?? 14),
        });
        return json(url.searchParams.get("analytics") === "1" ? { ...report, analytics: applicationAnalytics(w, report) } : report);
      }
      if (path === "/api/artifacts") return json(documents.list(text(url.searchParams.get("application_id"), "application_id")).map(artifact => ({ ...artifact, requires_new_draft: documents.requiresNewDraft(artifact) })));
      if (parts[1] === "artifacts" && parts[3] === "renders" && parts.length === 4) return json(w.store.list<RenderReport>("artifact_render").filter(r => r.artifact_id === parts[2]).map(r => ({ ...r, visual_reviews: w.store.list("visual_review").filter(v => v.render_id === r.id) })));
      if (parts[1] === "renders" && parts[3] === "pdf" && parts.length === 4) {
        const report = w.store.get<RenderReport>("artifact_render", parts[2]!);
        if (!report?.pdf_relative_path) throw new AppError("PDF_NOT_AVAILABLE", "PDF no disponible.", 404);
        const pdf = readFileSync(join(w.store.directory, report.pdf_relative_path));
        if (new Bun.CryptoHasher("sha256").update(pdf).digest("hex") !== report.pdf_hash) throw new AppError("PDF_HASH_MISMATCH");
        return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": "inline; filename=document.pdf", "cache-control": "no-store" } });
      }
      if (parts[1] === "artifacts" && parts[3] === "content" && parts.length === 4) return new Response(documents.content(parts[2]!), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
      if (path === "/api/search-runs") return json(w.store.list("search_run").slice(-50));
      if (path === "/api/ranks") return json(new RankingService(w).list());
      if (parts[1] === "search-runs" && parts.length === 3) {
        const run = w.store.get("search_run", parts[2]!); if (!run) throw new AppError("SEARCH_NOT_FOUND", "Búsqueda no encontrada.", 404); return json(run);
      }
      if (path === "/api/backups") {
        const root = join(dirname(w.store.directory), "local-backups");
        return json(existsSync(root) ? readdirSync(root).filter(name => /^[a-f0-9-]{36}$/.test(name)).map(id => ({ id })) : []);
      }
      if (path === "/api/profile/versions") {
        const rows = w.store.list<Profile>("profile").map(p => w.profile(p.id));
        return json({ items: rows.slice(-100), total: rows.length });
      }
      if (path === "/api/jobs" || path === "/api/applications") {
        const offset = Math.max(0, Math.trunc(Number(url.searchParams.get("offset")) || 0)), limit = Math.min(100, Math.max(1, Math.trunc(Number(url.searchParams.get("limit")) || 50)));
        if (path === "/api/applications") {
          const rows = w.store.list("application");
          if (url.searchParams.get("order") === "desc") rows.reverse();
          return json({ items: rows.slice(offset, offset + limit), total: rows.length, offset, limit });
        }
        const mode = url.searchParams.get("recency"), window = url.searchParams.get("window_hours");
        if (mode === null && window !== null) throw new AppError("RECENCY_REQUIRED", "Elige qué fecha quieres filtrar.");
        const recency = mode === null ? undefined : { mode: choice(mode, ["published", "detected"] as const), hours: Number(choice(window ?? "24", ["6", "24", "72"])) as 6 | 24 | 72 };
        const { page, total } = w.jobPage(offset, limit, recency), dates = w.jobDates(page.map(job => job.id));
        return json({ items: page.map(job => ({ ...job, dates: dates.get(job.id) })), total, offset, limit });
      }
      if (parts[1] === "jobs" && parts[3] === "reviewed-notes" && parts.length === 4) return json(w.reviewedNotes(parts[2]!));
      if (parts[1] === "jobs" && parts[3] === "hiring-contact" && parts.length === 4) return json(hiringContact(w, parts[2]!));
      if (parts[1] === "jobs" && parts.length === 3) {
        const job = w.job(parts[2]!);
        return json({ job, ...jobMatch(w, job.id), observations: w.observations(job.id), dates: w.jobDates([job.id]).get(job.id) });
      }
      if (parts[1] === "applications" && parts.length === 3) return json({ application: w.application(parts[2]!), timeline: w.timeline(parts[2]!) });
      if (parts[1] === "applications" && parts[3] === "readiness" && parts.length === 4) return json(documents.readiness(parts[2]!));
      if (parts[1] === "applications" && parts[3] === "deliverables" && parts.length === 4) return json(w.deliveryChecklist(parts[2]!));
      if (parts[1] === "evaluations" && parts.length === 3) return json(w.evaluation(parts[2]!));
      if (path === "/api/evaluations") return json(w.store.list("evaluation").filter(e => !url.searchParams.get("vacancy_id") || e.vacancy_id === url.searchParams.get("vacancy_id")).map(e => w.evaluation(e.id)));
      if (path === "/api/requirement-inventories") return json(w.store.list("requirement_inventory").filter(r => r.vacancy_id === url.searchParams.get("vacancy_id")));
      if (path === "/api/duplicate-suggestions") return json(w.possibleDuplicates());
    }
    if (request.method === "POST") {
      if (path === redemptionPath) {
        const origin = request.headers.get("origin") ?? "";
        if (url.search || !extensionOrigin.test(origin)) throw new AppError("AUTOFILL_DENIED", "Origen de extensión inválido.", 403);
        return json(redeem(w, origin, await readBody(request)));
      }
      if (path === "/api/autofill/authorize") return json(authorize(w, await readBody(request)), 201);
      if (path === "/api/autofill/bank") return json(updateBank(w, await readBody(request)));
      const input = await readBody(request); errorInput = input;
      const key = text(request.headers.get("idempotency-key"), "idempotency-key", false, 200);
      const requestHash = hash({ path, input });
      const previous = w.store.list("http_request").find(r => r.key === key);
      if (previous) {
        if (previous.request_hash !== requestHash) throw new AppError("IDEMPOTENCY_CONFLICT", "Esta acción ya tiene otro contenido.", 409);
        return json(previous.response, 201);
      }
      let pending = pendingRequests.get(w.store);
      if (!pending) { pending = new Map(); pendingRequests.set(w.store, pending); }
      const inflight = pending.get(key);
      if (inflight) { if (inflight.hash !== requestHash) throw new AppError("IDEMPOTENCY_CONFLICT", "La acción en curso tiene otro contenido.", 409); return json(await inflight.promise, 201); }
      const operate = async () => {
        if (path === "/api/market/refresh") return market.refresh(input);
        if (parts[1] === "watched-boards" && parts[3] === "refresh" && parts.length === 4) return boards.refresh(decodeURIComponent(parts[2]!));
        if (path === "/api/search-runs") {
          if (input.preset_id === undefined) parseSearchRequest(input, { requirePortalLocation: true });
          return search.run(input);
        }
        if (path === "/api/source-details") return search.detail(input);
        if (path === "/api/rank") return rankJobs(w, input);
        if (parts[1] === "artifacts" && parts[3] === "renders" && parts.length === 4) return renderPdf(w, parts[2]!);
        if (path === "/api/backups" || (parts[1] === "backups" && parts[3] === "verify" && parts.length === 4)) {
          if (search.isBusy || [...pending!.values()].some(r => r.path.endsWith("/renders"))) throw new AppError("OPERATION_IN_PROGRESS", "Espera a que termine la búsqueda o compilación antes de respaldar.", 409);
          const root = join(dirname(w.store.directory), "local-backups");
          return path === "/api/backups" ? createBackup(w.store, root) : verifyBackup(root, parts[2]!);
        }
        return w.store.atomic(() => {
        let value: unknown;
        if (path === "/api/jobs") value = w.captureJob(input);
        else if (path === "/api/networking/contacts") value = new Networking(w).save(input);
        else if (parts[0] === "api" && parts[1] === "networking" && parts[2] === "contacts" && parts[4] === "conversations" && parts.length === 5) value = new Networking(w).log(parts[3]!, input);
        else if (path === "/api/market/settings") value = market.save(input);
        else if (path === "/api/contact") value = w.saveContact(input);
        else if (parts[1] === "jobs" && parts[3] === "match-disposition" && parts.length === 4) value = setMatchDisposition(w, parts[2]!, input.disposition);
        else if (parts[1] === "jobs" && parts[3] === "language-review" && parts.length === 4) value = w.reviewJobLanguage(parts[2]!, input.language);
        else if (parts[1] === "jobs" && parts[3] === "duplicate-decisions" && parts.length === 4) value = w.duplicateDecision(parts[2]!, input);
        else if (path === "/api/schedules") value = schedules.save(input);
        else if (path === "/api/watched-boards") value = boards.save(input);
        else if (path === "/api/radar/notifications") value = boards.notifications.save(input);
        else if (parts[1] === "job-alerts" && parts[3] === "read" && parts.length === 4) value = boards.read(decodeURIComponent(parts[2]!));
        else if (path === "/api/search-presets") value = search.savePreset(input);
        else if (path === "/api/artifacts") value = documents.create(input);
        else if (path === "/api/artifacts/preview") value = documents.preview(input);
        else if (parts[1] === "artifacts" && parts[3] === "reviewer-packet" && parts.length === 4) value = documents.reviewerPacket(parts[2]!);
        else if (path === "/api/document-reviews/preview") value = documents.previewReview(input);
        else if (path === "/api/document-reviews/accept") value = documents.acceptReview(text(input.preview_id, "preview_id"), input.accepted === true);
        else if (parts[1] === "renders" && parts[3] === "visual-review" && parts.length === 4) {
          const render = w.store.get<RenderReport>("artifact_render", parts[2]!);
          if (!render || render.compile !== "passed" || input.inspected !== true || !Number.isInteger(input.page_count) || Number(input.page_count) < 1 || Number(input.page_count) > 100) throw new AppError("VISUAL_REVIEW_REQUIRED", "Confirma que revisaste las páginas del PDF y registra su cantidad.");
          value = w.store.insert("visual_review", { id: id(), render_id: render.id, pdf_hash: render.pdf_hash, status: "passed", page_count: input.page_count, notes: text(input.notes, "notes", true), actor: "candidate", reviewed_at: new Date().toISOString() }, render.id);
        }
        else if (parts[1] === "artifacts" && parts[3] === "review" && parts.length === 4) value = documents.review(parts[2]!, input.accepted === true);
        else if (parts[1] === "evaluations" && parts[3] === "quality-reviews" && parts.length === 4) value = w.reviewQuality(parts[2]!, input);
        else if (path === "/api/profile/versions") value = w.createProfile(input);
        else if (path === "/api/applications") value = w.prepare(text(input.vacancy_id, "vacancy_id"));
        else if (parts[1] === "applications" && parts[3] === "deliverables" && parts.length === 4) value = w.saveDeliveryChecklist(parts[2]!, input);
        else if (path === "/api/requirement-inventories") value = w.createRequirementInventory(input);
        else if (path === "/api/evaluations") value = w.evaluate(input);
        else if (parts[1] === "evaluations" && parts[3] === "overrides" && parts.length === 4) value = w.overrideEvaluation(parts[2]!, input);
        else if (parts[1] === "applications" && parts[3] === "events" && parts.length === 4) value = w.event(parts[2]!, input);
        else if (path === "/api/assistant-packets") value = w.packet(input);
        else if (path === "/api/assistant-imports/preview") value = w.previewNotes(input);
        else if (path === "/api/assistant-imports/requirements/preview") value = w.previewRequirements(input);
        else if (path === "/api/assistant-imports/requirements/accept") value = w.acceptRequirements(text(input.preview_id, "preview_id"), input.accepted === true);
        else if (path === "/api/assistant-imports/accept") value = w.acceptNotes(text(input.preview_id, "preview_id"), input.accepted === true);
        else if (path === "/api/imports/preview") value = w.previewImport(input);
        else if (path === "/api/imports/commit") value = w.commitImport(text(input.preview_id, "preview_id"), text(input.input_hash, "input_hash"), input.accepted === true,
          input.classifications === undefined ? undefined : array(input.classifications).map(v => text(v, "classification")));
        else if (path === "/api/source-imports/preview") value = w.previewSourceImport(input);
        else if (path === "/api/source-imports/commit") value = w.commitSourceImport(text(input.preview_id, "preview_id"), text(input.input_hash, "input_hash"), input.accepted === true);
        else throw new AppError("NOT_FOUND", "Ruta no encontrada.", 404);
        return value;
        });
      };
      const promise = operate().then(response => { w.store.insert("http_request", { id: id(), key, request_hash: requestHash, response }); return response; });
      pending.set(key, { hash: requestHash, path, promise });
      try { return json(await promise, 201); } finally { pending.delete(key); }
    }
    throw new AppError("NOT_FOUND", "Ruta no encontrada.", 404);
  } catch (error) {
    const failure = error instanceof AppError ? error : new AppError("INTERNAL_ERROR", "No se pudo completar la acción. El estado anterior se conserva.", 500);
    return json({ error: { code: failure.code, message: failure.message, retryable: failure.status >= 500, ...(typeof errorInput?.source === "string" ? { source: errorInput.source } : {}) } }, failure.status);
  }
}
