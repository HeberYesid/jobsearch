import { desktopAvailable, desktopEnabled, startDesktopRadar, toggleDesktop } from "./radar-desktop";
import type { AlertDetail } from "../services/watched-boards";
import type { radarCatalog } from "../services/radar-catalog";
import { developmentKeywords } from "../domain/development-search";
import type { Job, JobDate, JobDates } from "../domain/jobs";
import { answerBank, vacancyAutofill } from "./autofill";
import type { Application, ApplicationEvent, DeliveryItem } from "../domain/applications";
import { effectiveEvents } from "../domain/applications";
import type { Contact, Profile } from "../domain/profile";
import { occupationalScopes } from "../domain/occupational-scopes";
import type { Packet, NotesPreview } from "../services/assistant-packets";
import type { ImportPreview } from "../services/imports";
import type { SourceImportPreview } from "../services/source-imports";
import type { Evaluation, RequirementInventory } from "../domain/matching";
import type { SearchRun } from "../services/search";
import type { Schedule } from "../services/schedules";
import type { DailyDigest } from "../services/daily-digest";
import type { HiringContactResult } from "../services/hiring-contacts";
import type { AutoMatch } from "../domain/automatic-matching";
import type { MatchDisposition } from "../services/automatic-matching";
import { matchingPanel } from "./automatic-matching";
import { profileSteps } from "./profile-steps";
import type { TodayItem } from "../services/today";
import type { NetworkingReminder } from "../domain/networking";
import type { BoardResult, WatchedBoard } from "../services/watched-boards";
import type { Artifact } from "../services/documents";
import type { RenderReport } from "../services/pdf";
import { initializeTheme } from "./theme";
import { displayTime, disclosure, el } from "./elements";
import { createMarketApi } from "./market-api";
import { marketView, jobSkillsView } from "./market";
import { analyticsView } from "./application-analytics";
import type { applicationAnalytics } from "../services/application-analytics";

import { networkingView } from "./networking";

initializeTheme();

let activeRoot = document.querySelector<HTMLElement>("#content")!;
let detailRevision = 0;
let applicationsRevision = 0;
const status = document.querySelector<HTMLElement>("#status")!;
const title = document.querySelector<HTMLElement>("#page-title")!;
const pageActions = document.querySelector<HTMLElement>("#page-actions")!;
const mobileNavigation = matchMedia("(max-width: 480px)");
const moreNavigation = document.querySelector<HTMLDetailsElement>(".nav-more")!;
const syncNavigation = () => { moreNavigation.open = !mobileNavigation.matches; };
mobileNavigation.addEventListener("change", syncNavigation);
syncNavigation();
const navPaths: Record<string, string> = {
  today: "M4 6h16v15H4z M8 3v5 M16 3v5 M4 11h16 M8 15h3",
  jobs: "M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  networking: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M2 20v-2a6 6 0 0 1 12 0v2 M17 9h5 M19.5 6.5v5",
  market: "M3 20h18 M5 16l5-6 4 3 5-8 M15 5h4v4",
  applications: "M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v3h4v-3",
  profile: "M20 21v-2a8 8 0 0 0-16 0v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  outcomes: "M4 20h17 M7 16v-5 M12 16V4 M17 16V8",
  tools: "M12 3v12 M8 11l4 4 4-4 M4 16v5h16v-5",
};
function icon(path: string, className?: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const drawing = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  drawing.setAttribute("d", path);
  svg.append(drawing);
  return svg;
}
for (const node of document.querySelectorAll<HTMLButtonElement>("nav [data-view]")) {
  const path = navPaths[node.dataset.view!];
  if (path) node.querySelector(".nav-symbol")?.append(icon(path));
}
const labels: Record<string, string> = { preparing: "En preparación", saved: "Guardada", ready_for_review: "Lista para revisar", ready_to_submit: "Lista para enviar", submitted: "Enviada", interview: "Entrevista", offer: "Oferta", rejected: "Rechazada", withdrawn: "Retirada", closed_without_submission: "Cerrada sin envío", note: "Nota", next_action: "Siguiente paso", download: "Descarga local", open_link: "Enlace abierto", reply: "Respuesta recibida", interview_round: "Ronda de entrevista", declared: "Declarada", artifact_observed: "Artefacto observado", run_observed: "Ejecución observada", conflicted: "Con evidencia contradictoria", unresolved: "Sin resolver" };
const label = (value: string) => labels[value] ?? value;
async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error?.message ?? "No se pudo completar la acción.");
  return value as T;
}
const marketApi = createMarketApi(api);
function button(text: string, action: () => unknown) {
  const node = el("button", text); node.type = "button";
  node.addEventListener("click", () => { void busy(node, action); }); return node;
}
function organizeSearchForm(f: HTMLFormElement) {
  const portalControls = el("div", undefined, "search-portal-fields"), advanced = el("div"), sources = el("fieldset"), preferences = el("fieldset");
  sources.append(el("legend", "Fuentes de búsqueda"));
  preferences.append(el("legend", "Detalle de los resultados"));
  for (const node of Array.from(f.querySelectorAll<HTMLElement>(":scope > .field"))) {
    const name = node.querySelector<HTMLInputElement | HTMLSelectElement>("input, select")?.name;
    if (name === "location" || name === "remote") portalControls.append(node);
    else if (name && name !== "keywords") advanced.append(node);
  }
  for (const node of Array.from(f.querySelectorAll<HTMLElement>(":scope > .check"))) {
    const name = node.querySelector<HTMLInputElement>("input")?.name;
    if (name === "source") sources.append(node);
    else if (name === "opt_in") portalControls.append(node);
    else preferences.append(node);
  }
  const portalOptions = disclosure("Opciones para LinkedIn e Indeed", portalControls);
  const portalSources = [...sources.querySelectorAll<HTMLInputElement>('input[value="linkedin"], input[value="indeed"]')];
  for (const source of portalSources) source.addEventListener("change", () => {
    portalOptions.open = portalSources.some(input => input.checked);
  });
  const submit = f.lastElementChild;
  sources.className = "source-grid";
  const picker = disclosure("Fuentes de búsqueda", sources);
  const updateCount = () => {
    const count = sources.querySelectorAll("input:checked").length;
    picker.querySelector("summary")!.textContent = `Elegir fuentes · ${count} de ${sources.querySelectorAll("input").length} seleccionadas`;
  };
  sources.addEventListener("change", updateCount);
  updateCount();
  picker.insertBefore(button("Quitar selección", () => {
    for (const input of sources.querySelectorAll("input")) input.checked = false;
    portalOptions.open = false;
    updateCount();
  }), sources);
  f.insertBefore(picker, submit);
  f.insertBefore(portalOptions, submit);
  f.insertBefore(disclosure("Opciones avanzadas", advanced, preferences), submit);
  f.addEventListener("invalid", event => {
    if (event.target instanceof HTMLElement) {
      const group = event.target.closest("details");
      if (group) group.open = true;
    }
  }, true);
}
async function busy(node: HTMLButtonElement, action: () => unknown) {
  if (node.disabled) return;
  node.disabled = true; status.textContent = "";
  try { await action(); } catch (error) {
    if (!node.isConnected) return;
    status.textContent = error instanceof Error ? error.message : "No se pudo completar la acción.";
    status.scrollIntoView({ block: "nearest" });
  }
  finally { node.disabled = false; }
}
function form(name: string, submitLabel: string, submit: (data: FormData) => Promise<unknown>) {
  const f = el("form"); f.method = "post"; f.action = "/api/"; f.setAttribute("aria-label", name);
  const send = el("button", submitLabel); send.type = "submit";
  f.addEventListener("submit", e => { e.preventDefault(); void busy(send, () => submit(new FormData(f))); });
  f.append(send); return f;
}
function field(f: HTMLElement, name: string, caption: string, kind: "text" | "url" | "textarea" | "datetime-local" = "text", required = false, initial = "") {
  const wrapper = el("div", undefined, "field");
  const control = kind === "textarea" ? el("textarea") : el("input");
  if (control instanceof HTMLInputElement) control.type = kind === "textarea" ? "text" : kind;
  control.id = `field-${crypto.randomUUID()}`; control.name = name; control.required = required; control.value = initial;
  control.maxLength = kind === "textarea" ? 100_000 : 4000;
  if (kind === "textarea") (control as HTMLTextAreaElement).rows = 5;
  const l = el("label", caption + (required ? " (obligatorio)" : "")); l.htmlFor = control.id;
  wrapper.append(l, control); f.insertBefore(wrapper, f.lastElementChild); return control;
}
function select(f: HTMLElement, name: string, caption: string, choices: [string, string][]) {
  const wrapper = el("div", undefined, "field"), l = el("label", caption), control = el("select");
  control.id = `select-${crypto.randomUUID()}`; control.name = name; l.htmlFor = control.id;
  for (const [value, text] of choices) { const option = el("option", text); option.value = value; control.append(option); }
  wrapper.append(l, control); f.insertBefore(wrapper, f.lastElementChild); return control;
}
function checkbox(f: HTMLElement, name: string, caption: string, required = false) {
  const wrapper = el("div", undefined, "check"), input = el("input"), l = el("label", caption);
  input.type = "checkbox"; input.id = `check-${crypto.randomUUID()}`; input.name = name; input.required = required; l.htmlFor = input.id;
  wrapper.append(input, l); f.insertBefore(wrapper, f.lastElementChild); return input;
}
function jsonView(value: unknown) { return el("pre", JSON.stringify(value, null, 2), "source"); }
function badge(text: string, tier?: string) {
  const node = el("span", text, "job-state"); if (tier) node.dataset.tier = tier; return node;
}
function jobListFocus() {
  detailRevision++;
  activeRoot.querySelector("#job-detail")?.removeAttribute("aria-busy");
  const layout = activeRoot.querySelector<HTMLElement>(".split");
  layout?.classList.remove("has-selection");
  (layout?.querySelector<HTMLButtonElement>(".job-row[aria-current]") ?? layout?.querySelector<HTMLElement>(".list-heading"))?.focus();
}
function backToJobs() {
  const back = button("Volver a las vacantes", jobListFocus); back.className = "back-to-list";
  back.prepend(icon("m15 6-6 6 6 6 M9 12h12", "button-icon"));
  return back;
}
function download(name: string, content: string, mime = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type: mime })); const a = el("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function anchor(url: string, text: string) { const a = el("a", text); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
async function loadProfiles() { return (await api<{ items: Profile[] }>("profile/versions")).items; }

function dateText(date: JobDate) {
  if (date.precision === "instant") return `${displayTime(date.value)} (Bogotá)`;
  if (date.precision === "date") return `${date.value.split("-").reverse().join("/")} (sin hora)`;
  return `${date.value} (hora sin confirmar)`;
}
function dateFacts(dates?: JobDates) {
  return [
    ["Publicación original", dates?.original_publication],
    ["Última publicación registrada", dates?.latest_publication],
    ["Primer hallazgo", dates?.first_detected],
  ] as const;
}
const colombiaLabels = { compatible: "Admite Colombia según la fuente", incompatible: "Ubicación o modalidad incompatible con el piloto", unknown: "Disponibilidad para Colombia por confirmar" };

async function jobs(page = 0, mode = "", hours = "24", focusResults = false) {
  const root = activeRoot;
  root.replaceChildren();
  const f = form("Guardar una vacante", "Guardar vacante", async data => {
    const j = await api<Job>("jobs", Object.fromEntries(data));
    if (!f.isConnected) return;
    await jobs(); if (!root.isConnected) return;
    await jobDetail(j.id, "Vacante guardada con su texto original.");
  });
  field(f, "title", "Cargo", "text", true); field(f, "company", "Empresa"); field(f, "url", "Enlace de origen", "url");
  field(f, "text", "Texto completo de la vacante", "textarea", true);
  select(f, "language", "Idioma de la publicación", [["es", "Español"], ["en", "English"]]);
  field(f, "location", "Ubicación indicada"); field(f, "salary", "Salario tal como aparece");
  field(f, "posted_at", "Fecha original indicada en la fuente (opcional)").placeholder = "AAAA-MM-DD o fecha ISO con zona";
  const capture = el("section", undefined, "job-capture");
  capture.append(el("h2", "Nueva vacante"), f);
  capture.hidden = true;
  const add = button("Guardar vacante", () => {
    capture.hidden = !capture.hidden;
    add.setAttribute("aria-expanded", String(!capture.hidden));
    if (!capture.hidden) f.querySelector<HTMLInputElement>("input")?.focus();
  });
  capture.id = "job-capture"; add.className = "primary"; add.setAttribute("aria-controls", capture.id); add.setAttribute("aria-expanded", "false");
  add.prepend(icon("M12 5v14 M5 12h14", "button-icon"));
  pageActions.replaceChildren(add);
  const cancel = button("Cancelar", () => { capture.hidden = true; add.setAttribute("aria-expanded", "false"); add.focus(); });
  f.append(cancel);
  root.append(capture);
  const filters = form("Filtrar por fecha", "Aplicar filtro", async data => { await jobs(0, String(data.get("recency")), windowSize.value, true); });
  filters.className = "recency-filters";
  const recency = select(filters, "recency", "Vista de vacantes", [["", "Todas (orden de revisión)"], ["published", "Publicadas recientemente"], ["detected", "Detectadas recientemente"]]);
  const windowSize = select(filters, "hours", "Ventana de tiempo", [["6", "Últimas 6 horas"], ["24", "Últimas 24 horas"], ["72", "Últimas 72 horas"]]);
  recency.value = mode;
  windowSize.value = hours;
  const updateWindow = () => {
    windowSize.disabled = !recency.value;
    windowSize.closest<HTMLElement>(".field")!.hidden = windowSize.disabled;
  };
  updateWindow();
  recency.addEventListener("change", updateWindow);
  const filterHelp = disclosure("Cómo se calculan las fechas", el("p", "La ventana cuenta hacia atrás desde ahora. Una vacante detectada hoy pudo publicarse antes. Para filtrar por publicación, la fecha original debe incluir hora y zona horaria."));
  filterHelp.className = "filter-help";
  const applied = mode === "published" ? `Publicadas · ${hours} h` : mode === "detected" ? `Detectadas · ${hours} h` : "Todas";
  const filterBody = el("div", undefined, "filter-body");
  filterBody.append(filters, filterHelp);
  const filterBar = disclosure(`Filtros de vacantes: ${applied}`, filterBody);
  filterBar.className = "filter-bar";
  const layout = el("div", undefined, "split"), listPanel = el("section", undefined, "job-list"), list = el("ul", undefined, "records"), detail = el("section"); detail.id = "job-detail";
  list.setAttribute("role", "list");
  const query = new URLSearchParams({ limit: "100", offset: String(page * 100) });
  if (mode) { query.set("recency", mode); query.set("window_hours", hours); }
  const { items, total } = await api<{ items: (Job & { dates?: JobDates; current_evaluation: { tier: string } | null })[]; total: number }>(`jobs?${query}`);
  if (!root.isConnected) return;
  if (total || mode) root.append(filterBar);
  const results = el("h2", undefined, "list-heading");
  results.append(document.createTextNode(mode ? `Vacantes en ${hours} horas ` : "Vacantes guardadas "), el("span", String(total), "list-count"));
  results.tabIndex = -1; listPanel.append(results, list);
  if (!items.length) {
    // Conserva la paginación si cambió el total mientras se recorría la lista.
    if (page > 0) return jobs(page - 1, mode, hours, focusResults);
    const empty = el("section", undefined, "empty-jobs");
    const mark = el("div", undefined, "empty-mark");
    mark.append(icon("M6 4h9l3 3v13H6z M14 4v4h4 M9 12h6 M9 16h4"));
    const heading = el("h2", mode ? "Sin coincidencias para este filtro" : "Empieza tu búsqueda");
    heading.tabIndex = -1;
    const actions = el("div", undefined, "detail-actions");
    if (mode) actions.append(button("Ver todas las vacantes", () => jobs(0, "", "24", true)));
    else actions.append(add, button("Buscar oportunidades", () => show("search")));
    if (mode) empty.append(mark, heading, el("p", "Elige otra ventana de tiempo o vuelve a la lista completa."), actions);
    else {
      const steps = el("ol", undefined, "welcome-steps");
      const step = (name: string, description: string, ...controls: HTMLElement[]) => {
        const item = el("li");
        item.append(el("h3", name), el("p", description), ...controls);
        steps.append(item);
      };
      step("Prepara tu perfil", "Describe una habilidad y cómo la usaste. Puedes hacerlo más tarde.", button("Abrir mi perfil", () => show("profile")));
      step("Elige una vacante", "Pega una oferta que tengas a mano o busca en fuentes públicas.", actions);
      step("Compara y decide", "Abre la oferta para revisar requisitos y preparar tu postulación. Tú decides cuándo enviarla.");
      empty.append(heading, steps);
    }
    root.append(empty);
    if (focusResults) heading.focus();
    return;
  }
  for (const job of items) {
    const item = el("li"), row = button("", () => jobDetail(job.id)); row.className = "job-row"; row.dataset.jobId = job.id;
    const meta = el("span", undefined, "job-row-meta");
    meta.append(el("span", job.company ?? "Empresa sin indicar"), el("span", job.location ?? "Ubicación sin indicar"));
    row.append(el("span", job.title, "job-row-title"), meta);
    const state = el("span", undefined, "job-row-state");
    state.append(badge(job.canonical_id ? "Publicación vinculada" : job.current_evaluation ? tierLabels[job.current_evaluation.tier] ?? job.current_evaluation.tier : "Sin evaluar", job.current_evaluation?.tier));
    if (mode) {
      const date = mode === "published" ? job.dates?.original_publication : job.dates?.first_detected;
      if (date) state.append(el("span", dateText(date), "job-row-date"));
    }
    row.append(state, icon("m9 6 6 6-6 6", "row-arrow"));
    item.append(row); list.append(item);
  }
  if (page > 0) { const previous = el("li"); previous.append(button("Página anterior de vacantes", () => jobs(page - 1, mode, hours, true))); list.append(previous); }
  if (total > (page + 1) * 100) { const next = el("li"); next.append(button("Siguiente página de vacantes", () => jobs(page + 1, mode, hours, true))); list.append(next); }
  detail.className = "detail-empty";
  const illustration = el("div", undefined, "empty-mark");
  illustration.append(icon("M6 4h9l3 3v13H6z M14 4v4h4 M9 12h6 M9 16h4"));
  detail.append(illustration, el("h2", "Elige una vacante"), el("p", "Aquí podrás leer la publicación, revisar sus requisitos y preparar tu postulación."));
  layout.append(listPanel, detail); root.append(layout);
  if (focusResults) results.focus();
}
async function jobDetail(jobId: string, message?: string) {
  const panel = activeRoot.querySelector<HTMLElement>("#job-detail");
  if (!panel) return;
  const revision = ++detailRevision;
  const isCurrent = () => revision === detailRevision && panel.isConnected;
  panel.replaceChildren(backToJobs(), el("p", "Cargando vacante…"));
  panel.setAttribute("aria-busy", "true");
  try {
    await renderJobDetail(jobId, panel, isCurrent);
    if (isCurrent() && message) status.textContent = message;
  } catch (error) {
    if (isCurrent()) {
      status.textContent = error instanceof Error ? error.message : "No se pudo abrir la vacante.";
      panel.replaceChildren(el("p", status.textContent, "field-error"));
      jobListFocus();
    }
  } finally {
    if (isCurrent()) panel.removeAttribute("aria-busy");
  }
}

async function renderJobDetail(jobId: string, panel: HTMLElement, isCurrent: () => boolean) {
  const { job, observations, dates, match, disposition } = await api<{ job: Job; observations: Job[]; dates?: JobDates; match: AutoMatch; disposition: MatchDisposition }>(`jobs/${jobId}`);
  if (!isCurrent()) return;
  panel.classList.remove("detail-empty");
  const layout = panel.closest(".split")!;
  layout.classList.add("has-selection");
  layout.querySelectorAll<HTMLButtonElement>(".job-row").forEach(row => { if (row.dataset.jobId === jobId) row.setAttribute("aria-current", "true"); else row.removeAttribute("aria-current"); });
  const heading = el("h2", job.title); heading.tabIndex = -1;
  panel.replaceChildren(backToJobs(), heading, el("p", job.company ?? "Empresa sin indicar", "job-company"));
  const facts = el("dl", undefined, "job-facts");
  const source = job.attribution ?? (job.source === "manual" ? "Captura manual" : job.source);
  const entries = [["Ubicación", job.location ?? "Sin indicar"], ["Salario", job.salary ?? "Sin indicar"]];
  if (job.work_mode) entries.push(["Modalidad", { remote: "Remota", onsite: "Presencial", hybrid: "Híbrida" }[job.work_mode]]);
  if (job.colombia_eligibility) entries.push(["Lugar de contratación", colombiaLabels[job.colombia_eligibility]]);
  if (job.location_restrictions?.length) entries.push(["Ubicaciones publicadas", job.location_restrictions.join("; ")]);
  for (const [name, value] of entries) {
    const entry = el("div"); entry.append(el("dt", name), el("dd", value)); facts.append(entry);
  }
  const dateList = el("dl", undefined, "job-facts");
  for (const [name, date] of dateFacts(dates)) {
    if (!date && name !== "Primer hallazgo") continue;
    const entry = el("div"), value = el("dd", date ? dateText(date) : "Sin fecha fiable");
    if (date) value.append(el("br"), date.source_url ? anchor(date.source_url, `Fuente: ${date.source}`) : el("small", `Fuente: ${date.source}`));
    entry.append(el("dt", name), value); dateList.append(entry);
  }
  if (!dates?.original_publication && !dates?.latest_publication) {
    const entry = el("div"); entry.append(el("dt", "Publicación"), el("dd", job.posted_at ? `${job.posted_at} (fecha de la fuente, sin confirmar si es la original)` : "Fecha desconocida")); dateList.append(entry);
  }
  const availability = { observed_in_source: "Observada en la fuente", closed_observed: "Cerrada según la fuente", unavailable: "No disponible", unverified: "Sin verificar" };
  const availabilityTier = job.verification === "closed_observed" || job.verification === "unavailable" ? "blocked" : undefined;
  const availabilityLabel = el("p", undefined, "job-availability");
  availabilityLabel.append("Disponibilidad: ", badge(availability[job.verification] ?? "Sin verificar", availabilityTier));
  const provenance = disclosure("Fuente y fechas", el("p", `Fuente: ${source}.`, "job-provenance"), dateList, el("p", `Última captura: ${displayTime(job.captured_at)} (Bogotá).`, "job-provenance"));
  if (job.source === "remotive") provenance.append(el("p", "Fuente: Remotive. Su API publica las vacantes con un retraso de 24 horas."));
  if (job.source === "remoteok") provenance.append(el("p", "Fuente: Remote OK. El enlace original y el enlace de postulación se conservan por separado."));
  const actions = el("div", undefined, "detail-actions"), prepare = button("Preparar postulación", async () => {
    const application = await api<Application>("applications", { vacancy_id: job.id });
    if (!isCurrent()) return;
    await show("applications");
    if (activeRoot.dataset.view === "applications") status.textContent = application.stage === "preparing" ? "Preparación registrada. El envío sigue pendiente." : `Abriste una postulación existente. Estado: ${label(application.stage)}.`;
  }); prepare.className = "primary";
  actions.append(prepare);
  if (job.url) actions.append(anchor(job.url, job.source === "getonboard" ? "Ver oferta y postular en Get on Board" : job.source === "himalayas" ? "Ver la publicación en Himalayas" : "Publicación original"));
  if (job.apply_url && job.apply_url !== job.url) actions.append(anchor(job.apply_url, "Abrir formulario de postulación"));
  const reading = el("section", undefined, "job-publication");
  const publication = el("div", undefined, "job-publication-text");
  publication.lang = job.language;
  const headings = /^(sobre (el equipo|el puesto|la empresa|nosotros)|tu trabajo|lo que buscamos|responsabilidades|requisitos|qué ofrecemos|about (the team|the role|us)|responsibilities|requirements|qualifications|what you['’]ll do|what we offer)\s*:?$/i;
  for (const paragraph of job.text.split(/(?:\r?\n[\t ]*){2,}/)) {
    const lines = paragraph.split(/\r?\n/);
    const first = lines[0]?.trim() ?? "";
    if (headings.test(first)) {
      publication.append(el("h4", lines.shift()));
      if (lines.length) publication.append(el("p", lines.join("\n")));
    } else if (paragraph) publication.append(el("p", paragraph));
  }
  reading.append(el("h3", "Publicación"), publication);
  actions.append(button("Networking de la vacante", () => show("networking", true, { networkingVacancyId: job.id })));
  panel.append(facts, availabilityLabel, actions, matchingPanel(match, disposition, async value => {
    await api(`jobs/${job.id}/match-disposition`, { disposition: value });
    if (isCurrent()) await jobDetail(job.id);
  }), reading, provenance, jobSkillsView(marketApi, job.id, job.language), hiringContactView(job.id));
  heading.focus({ preventScroll: true });
  if (matchMedia("(max-width: 820px)").matches) panel.scrollIntoView({ block: "start" });
  if (job.language_status === "pending_review") {
    const language = form("Confirmar idioma de la publicación", "Confirmar idioma", async d => { await api(`jobs/${job.id}/language-review`, { language: String(d.get("language")) }); if (isCurrent()) await jobDetail(job.id, "Idioma confirmado con una nueva captura fechada."); });
    select(language, "language", "Idioma de esta publicación", [["", "Elige el idioma después de leerla"], ["es", "Español"], ["en", "English"]]).required = true;
    panel.append(el("p", "El idioma del feed aún no está revisado. Confírmalo antes de preparar un paquete o documento.", "notice"), language);
  }
  panel.append(disclosure(`Historial de capturas (${observations.length})`, ...observations.map(o => el("pre", `${displayTime(o.captured_at)}\n${o.text}`, "source"))));
  const notes = await api<{ notes: string; accepted_at: string; operation: string; stale: boolean }[]>(`jobs/${job.id}/reviewed-notes`);
  if (!isCurrent()) return;
  if (notes.length) panel.append(disclosure(`Notas del asistente aceptadas (${notes.length})`, ...notes.toReversed().map(note => {
    const entry = el("section"); entry.append(el("h3", note.operation === "interview_prep" ? "Preparación de entrevista" : "Notas de revisión"), el("p", `Aceptadas: ${displayTime(note.accepted_at)}.`));
    if (note.stale) entry.append(el("p", "Estas notas usan fuentes anteriores o evidencia que requiere revisión. Revisa el perfil y la vacante actuales antes de utilizarlas.", "notice"));
    entry.append(el("pre", note.notes, "source")); return entry;
  })));
  const candidates: Job[] = [];
  for (let offset = 0; ; offset += 100) {
    const { items, total } = await api<{ items: Job[]; total: number }>(`jobs?limit=100&offset=${offset}`);
    if (!isCurrent()) return;
    candidates.push(...items.filter(item => item.id !== job.id));
    if (!items.length || offset + items.length >= total) break;
  }
  const duplicates = form("Decidir sobre duplicados", "Guardar decisión de duplicado", async d => {
    await api(`jobs/${job.id}/duplicate-decisions`, { secondary_id: String(d.get("secondary_id")), action: String(d.get("action")), reason: String(d.get("reason")), confirmed: d.has("confirmed") });
    if (isCurrent()) await show("jobs", true, { jobId: job.id, jobMessage: "Decisión guardada conservando capturas y postulaciones." });
  });
  select(duplicates, "secondary_id", "Otra vacante a revisar", [["", "Elige la otra publicación"], ...candidates.map(j => [j.id, `${j.title} (${j.source})`] as [string, string])]).required = true;
  select(duplicates, "action", "Decisión", [["merge", "Representan la misma vacante: vincular"], ["unmerge", "Son vacantes distintas: separar un vínculo existente"]]);
  field(duplicates, "reason", "Evidencia o motivo de la decisión", "textarea", true); checkbox(duplicates, "confirmed", "Revisé ambas publicaciones y confirmo esta decisión.", true);
  panel.append(disclosure("Revisar un posible duplicado", duplicates));
  if (job.canonical_id) panel.append(el("p", "Esta publicación está vinculada como alias a otra vacante. Las postulaciones se comparten en ese grupo."), button("Abrir vacante principal", () => jobDetail(String(job.canonical_id))));
  const p = (await loadProfiles()).at(-1);
  if (!isCurrent()) return;
  if (p) {
    const comparison = await comparisonForm(p, job, match);
    if (!isCurrent()) return;
    reading.before(comparison);
    if (job.language_status !== "pending_review") panel.append(packetForm(p, job));
  }
  else reading.before(button("Crear mi perfil para comparar", () => show("profile", true, { returnJob: job.id })));
}

function hiringContactView(jobId: string) {
  const section = el("section"), output = el("div"), feedback = el("p");
  feedback.setAttribute("role", "status");
  const lookup = button("Buscar contacto", async () => {
    output.replaceChildren(); feedback.textContent = "Revisando el texto guardado…";
    try {
      const result = await api<HiringContactResult>(`jobs/${jobId}/hiring-contact`);
      feedback.textContent = result.status === "form_required" ? "La oferta pide usar el formulario de postulación." : result.contact ? "Correo publicado para esta vacante." : "No se encontró un correo de contratación en esta oferta.";
      if (result.contact) {
        const contact = result.contact, copyStatus = el("p");
        copyStatus.setAttribute("role", "status");
        const copy = el("button", "Copiar dirección"); copy.type = "button";
        copy.addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(contact.address); copyStatus.textContent = "Dirección copiada."; }
          catch { copyStatus.textContent = "No se pudo copiar. Selecciona la dirección y cópiala manualmente."; }
        });
        const source = el("p", `Observada: ${displayTime(contact.observed_at)} (Bogotá). `);
        source.append(contact.source_url ? anchor(contact.source_url, `Fuente: ${contact.source}`) : el("span", `Fuente: ${contact.source}`));
        output.append(el("p", contact.address, "contact-address"), el("blockquote", contact.excerpt), source, copy, copyStatus);
      }
      if (result.official_url) output.append(anchor(result.official_url, result.status === "form_required" ? "Abrir el formulario indicado" : "Abrir el canal oficial"));
    } catch { feedback.textContent = "No se pudo revisar la publicación. Vuelve a intentarlo."; }
  });
  section.append(el("h3", "Contacto de contratación"), el("p", "Busca en la oferta guardada. Cualquier envío lo haces tú."), lookup, feedback, output);
  return section;
}
const tierLabels: Record<string, string> = { recommended: "Recomendada según los requisitos revisados", needs_information: "Falta información", blocked: "Condición obligatoria incompatible", stretch: "Oportunidad con brechas conocidas", low_fit: "Ajuste bajo" };
const outcomeLabels: Record<string, string> = { supported: "Sustentado", partially_supported: "Sustentado parcialmente", gap_confirmed: "Brecha confirmada", unknown: "Desconocido", conflicted: "Contradictorio", not_applicable: "No aplica" };
async function comparisonForm(p: Profile, job: Job, match: AutoMatch) {
  const box = el("section"), output = el("div"), rows: { prefix: string; group: HTMLFieldSetElement }[] = [];
  box.append(el("h3", "¿Cumples los requisitos?"));
  const render = (evaluation: Evaluation) => {
    const resultLabel = tierLabels[evaluation.tier] ?? evaluation.tier;
    output.replaceChildren(el("h4", evaluation.stale ? `Resultado anterior: ${resultLabel}` : resultLabel));
    if (evaluation.stale) output.append(el("p", "Esta evaluación quedó pendiente de revisión porque cambiaron los datos o las reglas. Vuelve a evaluar con la publicación actual.", "notice"));
    const c = evaluation.coverage;
    const quality = form("Valorar utilidad de la recomendación", "Guardar valoración", async d => { await api(`evaluations/${evaluation.id}/quality-reviews`, Object.fromEntries(d)); status.textContent = "Valoración guardada junto a esta versión de evaluación."; });
    select(quality, "label", "¿Qué tan útil es esta oportunidad para ti?", [["unknown", "Todavía no sé"], ["relevant_and_actionable", "Relevante y puedo avanzar"], ["relevant_not_actionable", "Relevante, pero no puedo avanzar ahora"], ["not_relevant", "No es relevante"]]); field(quality, "rationale", "Motivo de tu valoración", "textarea", true); output.append(disclosure("Valorar esta recomendación", quality));
    output.append(el("p", `Requisitos obligatorios sustentados: ${c.supported_mandatory}/${c.applicable_mandatory}. Requisitos evaluados: ${c.evaluated}/${c.total}.`));
    for (const r of evaluation.results) {
      const row = el("section"); row.append(el("h4", r.text), el("p", outcomeLabels[r.outcome] ?? r.outcome), el("p", r.rationale));
      if (r.comparison_note) row.append(el("p", r.comparison_note));
      row.append(el("p", `Ubicación en la publicación: ${r.locator}. Evidencia: ${r.evidence_locators.join("; ") || "Pendiente"}.`));
      if (!r.drafting_eligible && r.claim_id) row.append(el("p", "Esta afirmación no está disponible para redactar en el idioma de la vacante."));
      output.append(row);
    }
    const decision = form("Registrar decisión propia", "Guardar mi decisión", async d => { await api(`evaluations/${evaluation.id}/overrides`, Object.fromEntries(d)); status.textContent = "Decisión guardada junto al resultado original."; });
    select(decision, "tier", "Tu decisión de ajuste", Object.entries(tierLabels)); field(decision, "rationale", "Por qué tomas esta decisión", "textarea", true);
    output.append(disclosure("Registrar mi criterio sin reemplazar la evaluación", decision), button("Exportar evaluación", () => download(`evaluation-${evaluation.id}.json`, JSON.stringify(evaluation, null, 2))));
  };
  const savedList = el("div");
  let draftVersion = 0;
  const invalidateReview = () => {
    draftVersion++;
    savedList.replaceChildren();
  };
  const f = form("Preparar requisitos de la vacante", "Revisar lista antes de evaluar", async data => {
    savedList.replaceChildren();
    const version = draftVersion;
    const requirements = rows.map(({ prefix }) => {
      const get = (key: string) => String(data.get(`${prefix}-${key}`) ?? "");
      const interpretation: Record<string, unknown> = {};
      if (get("countries")) interpretation.allowed_countries = get("countries").split(",").map(s => s.trim());
      if (get("cefr")) interpretation.minimum_cefr = get("cefr");
      if (get("modality")) interpretation.modality = get("modality");
      if (get("years").trim()) interpretation.minimum_years = Number(get("years"));
      if (get("experience_scope")) interpretation.occupational_scope = get("experience_scope");
      return { id: prefix, text: get("text"), locator: get("locator"), category: get("category"), priority: get("priority"), outcome: get("outcome"), claim_id: get("claim") || null, rationale: get("rationale"), interpretation, hard_blocker: data.has(`${prefix}-hard`) };
    });
    const inventory = await api<RequirementInventory>("requirement-inventories", { profile_version: p.id, vacancy_id: job.id, job_observation_id: job.observation_id, requirements });
    if (version !== draftVersion) return;
    savedList.replaceChildren(inventoryReview(inventory, p, render));
    savedList.querySelector("h4")?.focus();
  });
  f.addEventListener("input", invalidateReview);
  const reviewButton = f.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  reviewButton.disabled = true;
  type Suggestion = AutoMatch["requirements"][number];
  function addRequirement(suggestion?: Suggestion, trigger?: HTMLButtonElement) {
    invalidateReview();
    const prefix = `r${rows.length}-${crypto.randomUUID()}`, group = el("fieldset"); group.append(el("legend", "Requisito de la publicación"));
    const remove = button("Quitar este requisito", () => {
      const index = rows.findIndex(r => r.prefix === prefix);
      if (index >= 0) rows.splice(index, 1);
      group.remove();
      invalidateReview();
      reviewButton.disabled = !rows.length;
      if (trigger) trigger.hidden = false;
      (trigger ?? manual).focus();
    });
    group.append(remove);
    const add = (name: string, caption: string, kind: "text" | "textarea" = "text", required = false) => field(group, `${prefix}-${name}`, caption, kind, required);
    const quote = add("text", "Texto exacto del requisito", "textarea", true);
    const locator = add("locator", "Párrafo o ubicación en la publicación", "text", true);
    select(group, `${prefix}-category`, "Categoría", [["skill", "Habilidad"], ["professional_experience", "Experiencia profesional"], ["project_experience", "Experiencia en proyectos"], ["education", "Formación o condición de estudiante"], ["working_language", "Idioma de trabajo"], ["location", "Residencia o ubicación"], ["modality", "Modalidad"], ["hours", "Horario"], ["compensation", "Salario"], ["authorization", "Autorización para trabajar"], ["deadline", "Fecha límite"], ["other", "Otra condición"]]);
    const priority = select(group, `${prefix}-priority`, "Prioridad indicada", [["required", "Obligatorio"], ["preferred", "Deseable"], ["unclear", "Sin aclarar"]]);
    select(group, `${prefix}-outcome`, "Resultado propuesto de la comparación", [["unknown", "Desconocido"], ...Object.entries(outcomeLabels).filter(([key]) => key !== "unknown")]);
    const claim = select(group, `${prefix}-claim`, "Evidencia de tu perfil", [["", "Sin seleccionar"], ...p.claims.filter(c => c.status === "confirmed").map(c => [c.id, c.variants[job.language] ?? c.variants.es ?? c.variants.en ?? c.id] as [string, string])]);
    const rationale = add("rationale", "¿Por qué elegiste este resultado?", "textarea", true);
    add("countries", "Países permitidos, separados por comas (solo si se indican)");
    select(group, `${prefix}-cefr`, "Nivel mínimo de idioma, si se indica", [["", "No indicado"], ...["A1", "A2", "B1", "B2", "C1", "C2"].map(s => [s, s] as [string, string])]);
    select(group, `${prefix}-modality`, "Modalidad explícita", [["", "Sin aclarar"], ["remote", "Remota"], ["onsite_cucuta", "Presencial en Cúcuta"], ["onsite_elsewhere", "Presencial en otra ciudad"], ["hybrid", "Híbrida"]]);
    select(group, `${prefix}-experience_scope`, "Ámbito de experiencia profesional que pide la vacante", [
      ["", "Sin confirmar o no corresponde"], ...Object.entries(occupationalScopes), ["any_professional", "Acepta explícitamente cualquier ámbito profesional"],
    ]);
    add("years", "Años profesionales mínimos, si se indican").inputMode = "decimal";
    checkbox(group, `${prefix}-hard`, "Es una exclusión obligatoria y he confirmado la incompatibilidad.");
    const category = group.querySelector<HTMLSelectElement>(`[name="${prefix}-category"]`)!;
    const conditions: Record<string, string> = { countries: "location", cefr: "working_language", modality: "modality", experience_scope: "professional_experience", years: "professional_experience" };
    function showConditions() {
      for (const [key, type] of Object.entries(conditions)) {
        const input = group.querySelector<HTMLInputElement>(`[name="${prefix}-${key}"]`)!;
        input.parentElement!.hidden = input.disabled = category.value !== type;
      }
    }
    category.addEventListener("change", showConditions);
    if (suggestion) {
      quote.value = suggestion.citation.quote;
      locator.value = "Línea " + job.text.slice(0, suggestion.citation.start).split("\n").length;
      category.value = { skill: "skill", language: "working_language", experience: "professional_experience", seniority: "other", location: "location", modality: "modality", other: "other" }[suggestion.category];
      priority.value = suggestion.priority;
      if (suggestion.evidence && match.profile_version === p.id) claim.value = suggestion.evidence.claim_id;
      rationale.placeholder = suggestion.reason;
    }
    showConditions();
    rows.push({ prefix, group });
    f.insertBefore(group, reviewButton);
    reviewButton.disabled = false;
    if (trigger) trigger.hidden = true;
    (suggestion ? category : quote).focus();
  }
  const suggestions = el("div", undefined, "requirement-options");
  const manual = button("Añadir requisito", () => addRequirement());
  if (match.observation_id === job.observation_id) {
    for (const item of match.requirements) {
      if (item.citation.field !== "text" || !job.text.includes(item.citation.quote)) continue;
      const pick = button("Añadir · " + item.label, () => addRequirement(item, pick));
      pick.append(el("span", item.citation.quote));
      suggestions.append(pick);
    }
  }
  f.prepend(el("p", suggestions.childElementCount ? "Elige una frase para completar el requisito. Revisa la sugerencia y decide si lo cumples." : "Copia un requisito de la oferta y compáralo con tu perfil."), suggestions, manual);
  box.append(disclosure("Comparar con mi perfil", f, savedList), output);
  const history = await api<Evaluation[]>(`evaluations?vacancy_id=${job.id}`);
  if (history.length) { render(history.at(-1)!); box.append(disclosure("Versiones de evaluación", ...history.map(e => button(`${displayTime(e.created_at)}: ${tierLabels[e.tier]}${e.stale ? " (anterior)" : ""}`, () => render(e))))); }
  return box;
}
function inventoryReview(inventory: RequirementInventory, profile: Profile, onEvaluated: (result: Evaluation) => void) {
  const section = el("section"), heading = el("h4", "Revisa esta lista guardada"), list = el("ul");
  heading.tabIndex = -1;
  for (const requirement of inventory.requirements) {
    const item = el("li"), claim = profile.claims.find(c => c.id === requirement.claim_id);
    const priority = { required: "Obligatorio", preferred: "Deseable", unclear: "Prioridad sin confirmar" }[requirement.priority];
    item.append(el("strong", requirement.text), el("p", `${priority} · ${requirement.locator} · ${outcomeLabels[requirement.outcome] ?? requirement.outcome}`), el("p", requirement.rationale));
    if (requirement.category === "professional_experience") {
      const scope = requirement.interpretation.occupational_scope;
      const caption = scope === "any_professional" ? "Cualquier ámbito profesional" : occupationalScopes[scope as keyof typeof occupationalScopes] ?? "Sin confirmar";
      const years = requirement.interpretation.minimum_years;
      item.append(el("p", `Ámbito requerido: ${caption}${typeof years === "number" ? ` · Años mínimos: ${years}` : ""}`));
    }
    if (requirement.comparison_note) item.append(el("p", requirement.comparison_note));
    if (claim) item.append(el("p", `Evidencia seleccionada: ${claim.variants.es ?? claim.variants.en ?? claim.id}`));
    item.append(disclosure("Detalles de este requisito", jsonView(requirement)));
    list.append(item);
  }
  const review = form("Confirmar la lista guardada", "Evaluar esta lista", async data => {
    const result = await api<Evaluation>("evaluations", { profile_version: inventory.profile_version, vacancy_id: inventory.vacancy_id,
      job_observation_id: inventory.job_observation_id, requirement_inventory_id: inventory.id,
      inventory_reviewed: data.has("reviewed"), inventory_complete_asserted: data.has("complete"), role_aligned: data.has("aligned") });
    onEvaluated(result); status.textContent = "Evaluación guardada con la lista y las versiones que revisaste.";
  });
  checkbox(review, "reviewed", "Revisé los requisitos, su interpretación y la evidencia de esta lista.");
  checkbox(review, "complete", "Revisé toda la publicación y esta lista incluye las condiciones obligatorias relevantes.");
  checkbox(review, "aligned", "El cargo corresponde a mis objetivos confirmados.");
  section.append(heading, inventory.requirements.length ? list : el("p", "La lista está vacía. La evaluación quedará pendiente de información."), review);
  return section;
}
function packetForm(p: Profile, job: Job) {
  const box = el("section"), output = el("div"); box.append(el("h3", "Revisar con el asistente"));
  const f = form("Elegir afirmaciones para el asistente", "Vista previa del paquete", async data => {
    const selected = data.getAll("claim").map(String);
    const packet = await api<Packet>("assistant-packets", { profile_version: p.id, vacancy_id: job.id, language: job.language, operation: String(data.get("operation")), claim_ids: selected });
    output.replaceChildren(jsonView(packet));
    output.append(button("Exportar paquete JSON", () => download(`packet-${packet.id}.json`, JSON.stringify(packet, null, 2))));
    const notes = form("Revisar respuesta del asistente", "Ver propuesta de notas", async d => {
      const response = JSON.parse(String(d.get("response")));
      if (response.operation === "requirement_review") {
        const preview = await api<{ id: string; requirements: Evaluation["results"] }>("assistant-imports/requirements/preview", response);
        const review = el("section"); review.append(jsonView(preview.requirements), button("Aceptar inventario propuesto para revisión", async () => {
          const inventory = await api<RequirementInventory>("assistant-imports/requirements/accept", { preview_id: preview.id, accepted: true });
          const resultView = el("div");
          review.replaceChildren(inventoryReview(inventory, p, result => resultView.replaceChildren(jsonView(result))), resultView);
          review.querySelector("h4")?.focus();
        })); output.append(review); return;
      }
      const preview = await api<NotesPreview>("assistant-imports/preview", response);
      const review = el("div"); review.append(el("pre", preview.notes, "source"), button("Aceptar estas notas", async () => { await api("assistant-imports/accept", { preview_id: preview.id, accepted: true }); if (box.isConnected) await jobDetail(job.id, "Notas aceptadas. Puedes volver a leerlas en «Notas del asistente aceptadas»."); })); output.append(review);
    });
    field(notes, "response", "Respuesta JSON del asistente", "textarea", true); output.append(notes);
  });
  select(f, "operation", "Qué quieres preparar", [["review_notes", "Revisar la oportunidad"], ["requirement_review", "Proponer requisitos y comparación con evidencia"], ["interview_prep", "Preparar una entrevista con historias sustentadas"]]);
  for (const c of p.claims) {
    const available = p.approved && c.status === "confirmed" && !["conflicted", "unresolved"].includes(c.evidence_status) && c.contribution && c.context !== "unknown" && c.approved_languages.includes(job.language) && c.variants[job.language] && c.evidence_ids.length && c.evidence_ids.every(eid => p.evidence.some(e => e.id === eid && e.availability === "retained"));
    if (available) { const cb = checkbox(f, "claim", c.variants[job.language]!); cb.value = c.id; }
    else f.insertBefore(el("p", `${c.variants[job.language] ?? c.id}: pendiente de aprobación, evidencia o redacción en este idioma.`, "muted"), f.lastElementChild);
  }
  box.append(el("p", "Selecciona qué evidencia compartirás y revisa el JSON antes de exportar. La conexión con el asistente es manual."), f, output); return box;
}

type DeliveryChecklist = { job_observation_id: string; reviewed: boolean; items: DeliveryItem[] };
function deliveryView(application: Application, initial: DeliveryChecklist) {
  const endpoint = `applications/${application.id}/deliverables`;
  const summary = el("p"), rows = el("div");
  const kinds: [DeliveryItem["kind"], string][] = [["cv", "CV"], ["cover_letter", "Carta"], ["portfolio", "Portafolio o enlace"], ["form_answers", "Respuestas del formulario"], ["other", "Otro"]];
  const entries = new Map<HTMLFieldSetElement, () => DeliveryItem>();
  const checklist = form("Entregables solicitados por la vacante", "Guardar revisión de entregables", async data => {
    if (!data.has("reviewed")) return;
    const saved = await api<DeliveryChecklist>(endpoint, { job_observation_id: initial.job_observation_id, items: [...entries.values()].map(read => read()) });
    showSummary(saved);
    status.textContent = "Revisión de entregables guardada para esta publicación.";
  });
  const confirm = checkbox(checklist, "reviewed", "Revisé qué pide la publicación y marqué solo los entregables que ya tengo listos.", true);
  const add = button("Añadir entregable", () => addItem().focus());
  checklist.prepend(rows, add);
  function showSummary(current: DeliveryChecklist) {
    const pending = current.items.filter(item => !item.ready).length;
    summary.textContent = !current.reviewed ? "Pendiente de revisar qué pide la publicación." : !current.items.length ? "Revisión guardada sin entregables específicos." : `${current.items.length - pending} de ${current.items.length} entregables marcados como listos.`;
  }
  function addItem(item?: DeliveryItem) {
    const group = el("fieldset"); group.append(el("legend", "Entregable solicitado"));
    const kind = select(group, "delivery_kind", "Tipo de entregable", kinds);
    kind.value = item?.kind ?? "cv";
    const description = field(group, "delivery_description", "Detalle (opcional)", "text", false, item?.description ?? "");
    description.maxLength = 300;
    const ready = checkbox(group, "delivery_ready", "Este entregable está listo.");
    ready.checked = item?.ready ?? false;
    const remove = button("Quitar entregable", () => { entries.delete(group); group.remove(); add.disabled = false; add.focus(); });
    group.append(remove); rows.append(group);
    entries.set(group, () => ({ kind: kind.value as DeliveryItem["kind"], description: description.value.trim(), ready: ready.checked }));
    add.disabled = entries.size >= 20;
    return kind;
  }
  for (const item of initial.items) addItem(initial.reviewed ? item : { ...item, ready: false });
  confirm.checked = initial.reviewed;
  showSummary(initial);
  return disclosure("Entregables que pide la vacante", el("p", "Añade solo lo que pide el empleador. Puedes guardar una lista vacía si la publicación no indica entregables. Marcar un elemento como listo no registra un envío.", "muted"), summary, checklist);
}

async function profile(returnJob?: string) {
  const root = activeRoot;
  root.replaceChildren();
  const profiles = await loadProfiles();
  if (!root.isConnected) return;
  const refresh = async (message: string) => {
    if (!root.isConnected) return;
    await profile(returnJob);
    if (root.isConnected) status.textContent = message;
  };
  root.append(el("p", profiles.length ? "Solo se usan los textos que apruebes y puedas respaldar." : "Empieza con una habilidad o un proyecto. Podrás añadir más después."));
  const editor = disclosure("Añadir a mi perfil");
  editor.open = !profiles.length;
  root.append(editor);
  if (returnJob) pageActions.replaceChildren(button("Volver a la vacante", () => show("jobs", true, { jobId: returnJob })));
  else if (profiles.length) pageActions.replaceChildren(button("Ver vacantes", () => show("jobs")));
  const contact = await api<Contact | null>("contact");
  if (!root.isConnected) return;
  const contactForm = form("Datos de contacto para documentos", "Guardar contacto aprobado", async d => {
    await api("contact", { ...Object.fromEntries(d), approved: d.has("approved"), links: String(d.get("links")).split(/\r?\n/).map(s => s.trim()).filter(Boolean) });
    await refresh("Contacto guardado por separado. Podrás elegir incluirlo en cada documento.");
  });
  field(contactForm, "name", "Nombre para los documentos", "text", true, contact?.name ?? "");
  field(contactForm, "email", "Correo de contacto", "text", false, contact?.email ?? "");
  field(contactForm, "phone", "Teléfono", "text", false, contact?.phone ?? "");
  field(contactForm, "location", "Ciudad o ubicación para mostrar", "text", false, contact?.location ?? "");
  field(contactForm, "links", "Enlaces de portafolio, uno por línea", "textarea", false, contact?.links.join("\n") ?? "");
  checkbox(contactForm, "approved", "Apruebo guardar estos datos de contacto para seleccionarlos en mis documentos.", true);
  root.append(disclosure("Datos de contacto para el CV y la carta", contactForm));
  const sources = el("div");
  root.append(button("Revisar archivos existentes del perfil", async () => {
    const files = await api<{ name: string; contents: string; hash: string }[]>("profile/sources");
    if (!files.length) {
      sources.replaceChildren(el("p", "No hay archivos de perfil. Puedes añadir una afirmación manualmente."));
      return;
    }
    sources.replaceChildren(...files.map(f => disclosure(f.name, el("p", `Huella: ${f.hash}`), el("pre", f.contents, "source"))));
  }), sources);
  const latest = profiles.at(-1);
  if (latest) {
    const preferences = form("Preferencias de búsqueda confirmadas", "Guardar preferencias", async data => {
      const previous = Object.fromEntries(Object.entries(latest.preferences).filter(([key]) => !["residence", "city", "target", "accepted_modalities"].includes(key)));
      const residence = String(data.get("residence")).trim(), city = String(data.get("city")).trim(), target = String(data.get("target")).trim();
      const modalities = data.getAll("modality").map(String);
      await api("profile/versions", { ...latest, preferences: { ...previous, ...(residence ? { residence } : {}), ...(city ? { city } : {}), ...(target ? { target } : {}), ...(modalities.length ? { accepted_modalities: modalities } : {}) } });
      await refresh("Preferencias guardadas en una versión nueva del perfil.");
    });
    field(preferences, "residence", "País de residencia", "text", false, String(latest.preferences.residence ?? ""));
    field(preferences, "city", "Ciudad de residencia", "text", false, String(latest.preferences.city ?? ""));
    field(preferences, "target", "Cargo u objetivo de búsqueda", "text", false, String(latest.preferences.target ?? ""));
    const modes: [string, string][] = [["remote", "Remota"], ["onsite_cucuta", "Presencial en Cúcuta"], ["onsite_elsewhere", "Presencial en otra ciudad"], ["hybrid", "Híbrida"]];
    const accepted = Array.isArray(latest.preferences.accepted_modalities) ? latest.preferences.accepted_modalities : [];
    for (const [value, caption] of modes) {
      const option = checkbox(preferences, "modality", `Acepto modalidad ${caption.toLowerCase()}.`);
      option.value = value; option.checked = accepted.includes(value);
    }
    root.append(disclosure("Preferencias de búsqueda", el("p", "Confirma solo los datos que quieras usar para comparar vacantes. Si no eliges ninguna modalidad, se mantiene sin confirmar.", "muted"), preferences));
  }
  let editing: string | null = null;
  if (latest) {
    root.append(el("h2", "Versión actual"), el("p", `${displayTime(latest.created_at)} · ${latest.approved ? "Aprobación registrada" : "Borrador"}`));
    const list = el("ul");
    for (const c of latest.claims) {
      const item = el("li", `${label(c.evidence_status)} · ${c.status === "withdrawn" ? "Afirmación retirada" : "Redacciones"}`);
      for (const [language, caption] of [["es", "Español"], ["en", "Inglés"]] as const) {
        if (c.variants[language]) {
          const variantStatus = c.status === "withdrawn" ? "retirada" : latest.approved && c.status === "confirmed" && c.approved_languages.includes(language) ? "aprobada" : "pendiente";
          const wording = el("span", c.variants[language]); wording.lang = language;
          const variant = el("p", `${caption} (${variantStatus}): `); variant.append(wording); item.append(variant);
        }
      }
      if (c.caveats) item.append(el("p", `Notas internas: ${c.caveats}`, "muted"));
      item.append(button("Editar", () => {
        editing = c.id; const e = latest.evidence.find(e => c.evidence_ids.includes(e.id));
        const values = { category: c.category, es: c.variants.es ?? "", en: c.variants.en ?? "", context: c.context, contribution: c.contribution,
          reference: e?.reference ?? "", locator: e?.locator ?? "", excerpt: e?.excerpt ?? "", evidence_status: c.evidence_status, caveats: c.caveats,
          cefr: c.facts?.cefr ?? "", occupational_scope: c.facts?.occupational_scope ?? "", professional_years: c.facts?.professional_years === undefined ? "" : String(c.facts.professional_years) };
        for (const [name, value] of Object.entries(values)) { const control = f.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement; control.value = value; }
        (f.elements.namedItem("retain") as HTMLInputElement).checked = e?.retain_approved ?? false;
        for (const language of ["es", "en"]) (f.elements.namedItem(`approved_${language}`) as HTMLInputElement).checked = false;
        editor.open = true;
        editor.querySelector("summary")!.textContent = "Editar información del perfil";
        restart();
        status.textContent = "La corrección creará una versión nueva. Confirma por separado cada redacción que quieras usar en documentos.";
      }), button("Retirar del perfil", async () => {
        await api("profile/versions", { ...latest, claims: latest.claims.map(other => other.id === c.id ? { ...other, status: "withdrawn" } : other), source_summary: "Candidate withdrew a claim; prior versions retained" }); await refresh("Afirmación retirada en una versión nueva; el historial se conserva.");
      })); list.append(item);
    }
    root.append(list, disclosure("Evidencia y versiones anteriores", ...profiles.toReversed().map(p => jsonView(p))));
  }
  const f = form("Información del perfil", "Guardar en mi perfil", async data => {
    const claimId = editing ?? crypto.randomUUID(), evidenceId = crypto.randomUUID();
    const variants = { es: String(data.get("es") ?? "").trim(), en: String(data.get("en") ?? "").trim() };
    if (!variants.es && !variants.en) throw new Error("Escribe la afirmación en al menos un idioma.");
    const approvedLanguages = (["es", "en"] as const).filter(language => data.has(`approved_${language}`));
    if (approvedLanguages.some(language => !variants[language])) throw new Error("Escribe la redacción del idioma que marcaste o quita su aprobación.");
    const confirmed = approvedLanguages.length > 0;
    const evidence = { id: evidenceId, kind: "candidate_review", reference: String(data.get("reference")), locator: String(data.get("locator")), excerpt: String(data.get("excerpt")), retain_approved: data.has("retain") };
    const claim = { id: claimId, category: String(data.get("category")), context: String(data.get("context")), contribution: String(data.get("contribution")), status: confirmed ? "confirmed" : "draft", evidence_status: String(data.get("evidence_status")), evidence_ids: [evidenceId], caveats: String(data.get("caveats")).trim(), variants, approved_languages: approvedLanguages };
    const cefr = String(data.get("cefr") ?? ""), years = String(data.get("professional_years") ?? "").trim(), scope = String(data.get("occupational_scope") ?? "");
    const facts = { ...(cefr ? { cefr } : {}), ...(years ? { professional_years: Number(years) } : {}), ...(scope && claim.category === "experience" && claim.context === "professional" ? { occupational_scope: scope } : {}) };
    await api("profile/versions", { approved: confirmed || latest?.approved === true, source_summary: String(data.get("reference")), preferences: latest?.preferences ?? {}, claims: [...(latest?.claims ?? []).filter(c => c.id !== editing), { ...claim, facts }], evidence: [...(latest?.evidence ?? []), evidence] });
    await refresh(confirmed ? "Nueva versión guardada. Puedes añadir más información o revisar vacantes." : "Borrador guardado. Usa «Editar» para aprobar el texto cuando esté listo.");
    if (root.isConnected) title.focus();
  });
  select(f, "category", "¿Qué quieres añadir?", [["skill", "Habilidad"], ["project", "Proyecto"], ["education", "Formación o matrícula"], ["authorization", "Autorización o convenio confirmado"], ["language", "Idioma"], ["experience", "Experiencia"], ["preference", "Preferencia o condición"]]);
  const spanish = field(f, "es", "Redacción en español", "textarea");
  const approveSpanish = checkbox(f, "approved_es", "Confirmo mi contribución y apruebo esta redacción en español.");
  const english = field(f, "en", "Redacción en inglés", "textarea");
  const approveEnglish = checkbox(f, "approved_en", "Confirmo mi contribución y apruebo esta redacción en inglés.");
  spanish.addEventListener("input", () => { approveSpanish.checked = false; });
  english.addEventListener("input", () => { approveEnglish.checked = false; });
  select(f, "context", "Contexto", [["unknown", "Por confirmar"], ["academic", "Académico"], ["personal", "Personal"], ["professional", "Profesional"], ["collaborative", "Colaborativo"]]);
  field(f, "contribution", "Tu contribución concreta", "textarea", true).placeholder = "¿Qué parte hiciste tú?";
  select(f, "cefr", "Nivel de idioma confirmado, si corresponde", [["", "Sin dato confirmado"], ...["A1", "A2", "B1", "B2", "C1", "C2"].map(s => [s, s] as [string, string])]);
  select(f, "occupational_scope", "Ámbito laboral (solo para experiencia profesional)", [["", "Sin confirmar o no corresponde"], ...Object.entries(occupationalScopes)]);
  field(f, "professional_years", "Años profesionales sustentados en ese ámbito, si corresponde").inputMode = "decimal";
  field(f, "reference", "Documento o fuente", "text", true).placeholder = "Ej. informe de proyecto o CV";
  field(f, "locator", "¿En qué parte aparece?", "text", true).placeholder = "Ej. página 2, sección Proyectos";
  field(f, "excerpt", "Fragmento que lo demuestra", "textarea", true).placeholder = "Copia solo las líneas necesarias de la fuente.";
  select(f, "evidence_status", "Qué se ha comprobado", ["declared", "artifact_observed", "run_observed", "conflicted", "unresolved"].map(s => [s, label(s)]));
  const caveats = field(f, "caveats", "Notas internas: límites, discrepancias o puntos por confirmar", "textarea");
  const caveatHelp = el("p", "Las notas internas no se añaden al CV ni a la carta. Incluye en la redacción aprobada cualquier aclaración que el empleador necesite para entender tu experiencia.", "muted");
  caveatHelp.id = "profile-caveat-help"; caveats.setAttribute("aria-describedby", caveatHelp.id);
  f.insertBefore(caveatHelp, f.lastElementChild);
  checkbox(f, "retain", "Autorizo conservar este extracto en el almacenamiento privado local.");
  const restart = profileSteps(f);
  editor.append(f);
  if (latest) editor.append(button("Cancelar edición", () => profile(returnJob)));
}

async function applications(page = 0) {
  const root = activeRoot;
  const revision = ++applicationsRevision;
  const isCurrent = () => root.isConnected && revision === applicationsRevision;
  root.replaceChildren(el("p", "Prepara, registra avances y define tu siguiente paso. Solo registra un envío cuando realmente se haya completado."));
  const [profiles, { items, total }] = await Promise.all([
    loadProfiles(), api<{ items: Application[]; total: number }>(`applications?limit=100&offset=${page * 100}&order=desc`),
  ]);
  if (!isCurrent()) return;
  const activeProfile = profiles.at(-1);
  if (activeProfile) root.append(answerBank(activeProfile, api));
  if (!items.length) {
    const empty = el("section", undefined, "application");
    empty.append(el("h2", "Aún no tienes postulaciones"), el("p", "Abre una vacante y elige «Preparar postulación». Para empezar, puedes volver a tus vacantes guardadas."), button("Ir a mis vacantes", () => show("jobs")));
    root.append(empty);
  }
  for (const a of items) {
    const [{ job }, detail, checklist] = await Promise.all([api<{ job: Job }>(`jobs/${a.vacancy_id}`), api<{ timeline: ApplicationEvent[] }>(`applications/${a.id}`), api<DeliveryChecklist>(`applications/${a.id}/deliverables`)]);
    if (!isCurrent()) return;
    const panel = el("section", undefined, "application");
    const refresh = async (message: string) => {
      if (!panel.isConnected) return;
      const pending = applications(page);
      const updated = applicationsRevision;
      await pending;
      if (root.isConnected && updated === applicationsRevision) status.textContent = message;
    };
    const identity = el("div"), header = el("header", undefined, "application-header"), nextStep = el("div", undefined, "next-step");
    identity.append(el("h2", job.title), el("p", job.company ?? "Empresa sin indicar", "muted"));
    header.append(identity, el("p", label(a.stage), "stage"));
    nextStep.append(el("p", "Siguiente paso", "next-step-title"), el("p", a.next_action ?? "Aún por definir", "next-step-value"));
    if (a.due_at) nextStep.append(el("p", displayTime(a.due_at), "muted"));
    panel.append(header, nextStep);
    const contents = el("div");
    const summaryNodes = Array.from(panel.childNodes);
    const timeline = el("ol"); for (const e of detail.timeline) timeline.append(el("li", `${displayTime(e.occurred_at)} · ${label(e.type)}: ${e.notes}`)); panel.append(disclosure("Historial", timeline));
    const corrected = new Set(detail.timeline.filter(e => e.type === "correction").map(e => e.corrects_event_id));
    const hasSubmission = effectiveEvents(detail.timeline).some(event => event.type === "submitted");
    const correction = form("Corregir un evento registrado por error", "Registrar corrección", async d => { await api(`applications/${a.id}/events`, { type: "correction", key: crypto.randomUUID(), corrects_event_id: String(d.get("target")), notes: String(d.get("notes")), occurred_at: new Date(String(d.get("occurred_at"))).toISOString() }); await refresh("Corrección añadida al historial. El evento original se conserva."); });
    select(correction, "target", "Evento registrado por error", [["", "Elige un evento"], ...detail.timeline.filter(e => e.type !== "correction" && !corrected.has(e.id)).map(e => [e.id, `${displayTime(e.occurred_at)}: ${label(e.type)}`] as [string, string])]).required = true;
    field(correction, "notes", "Motivo de la corrección", "textarea", true); field(correction, "occurred_at", "Cuándo confirmaste la corrección", "datetime-local", true); panel.append(disclosure("Corregir un registro sin borrar su historial", correction));
    const p = profiles.at(-1);
    panel.append(deliveryView(a, checklist));
    panel.append(vacancyAutofill(job, a.id, async () => {
      const [versions, contact, artifacts, current] = await Promise.all([
        api<{ items: Profile[] }>("profile/versions"),
        api<Contact | null>("contact"),
        api<(Artifact & { requires_new_draft: boolean })[]>(`artifacts?application_id=${a.id}`),
        api<{ job: Job }>(`jobs/${job.id}`),
      ]);
      if (current.job.observation_id !== job.observation_id) throw new Error("La vacante cambió. Vuelve a abrir la postulación.");
      return { profile: versions.items.at(-1), contact, artifacts };
    }, api));
    if (p) panel.append(await documentView(p, job, a, refresh));
    const next = form("Siguiente paso", "Guardar siguiente paso", async d => {
      const due = String(d.get("due_at") ?? "");
      const due_at = !due ? null : due === initialDue ? a.due_at : new Date(due).toISOString();
      await api(`applications/${a.id}/events`, { type: "next_action", key: crypto.randomUUID(), notes: String(d.get("notes")), due_at });
      await refresh("Siguiente paso guardado.");
    });
    const nextNotes = field(next, "notes", "Qué harás después", "text", true, a.next_action ?? "");
    const dueField = field(next, "due_at", "Fecha y hora local", "datetime-local");
    if (a.due_at) {
      const date = new Date(a.due_at);
      dueField.value = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    }
    const initialDue = dueField.value;
    panel.append(next);
    const eventForm = form("Registrar avance", "Guardar avance", async d => { const occurred = String(d.get("occurred_at") ?? ""); await api(`applications/${a.id}/events`, { type: String(d.get("type")), key: crypto.randomUUID(), notes: String(d.get("notes")), ...(occurred ? { occurred_at: new Date(occurred).toISOString() } : {}) }); await refresh("Avance registrado."); });
    const eventTypes = ["note", "ready_for_review", "ready_to_submit", "reply", "interview", "interview_round", "offer", "rejected", "withdrawn"];
    if (!hasSubmission) eventTypes.push("closed_without_submission");
    select(eventForm, "type", "Tipo de avance", eventTypes.map(s => [s, label(s)]));
    field(eventForm, "notes", "Motivo o detalle", "textarea", true); field(eventForm, "occurred_at", "Cuándo ocurrió (obligatorio para resultados)", "datetime-local"); panel.append(disclosure("Registrar un avance o resultado", eventForm));
    if (!hasSubmission && !["submitted", "interview", "offer", "rejected"].includes(a.stage)) {
      const sent = form("Confirmar envío completado", "Registrar envío completado", async d => { await api(`applications/${a.id}/events`, { type: "submitted", key: crypto.randomUUID(), artifact_ids: d.getAll("artifact_id").map(String), external_cv_version: String(d.get("external_cv_version")), asserted_completed: d.has("completed"), occurred_at: new Date(String(d.get("occurred_at"))).toISOString(), notes: String(d.get("notes")) }); await refresh("Envío registrado según tu confirmación."); });
      for (const artifact of await api<Artifact[]>(`artifacts?application_id=${a.id}`)) if (artifact.kind !== "interview_notes") { const choice = checkbox(sent, "artifact_id", `Usé este documento: ${artifact.kind}, versión ${artifact.version}${artifact.kind === "cv" ? ` · ${artifact.file_hash.slice(0, 12)}` : ""}`); choice.value = artifact.id; }
      field(sent, "external_cv_version", "Versión del CV externo enviado (opcional si no seleccionas un CV guardado)", "text");
      field(sent, "occurred_at", "Fecha y hora del envío", "datetime-local", true); field(sent, "notes", "Método y referencia del envío", "textarea", true); checkbox(sent, "completed", "Confirmo que completé el envío al empleador.", true); panel.append(disclosure("Ya completé el envío", sent));
    }
    for (const child of Array.from(panel.childNodes)) if (!summaryNodes.includes(child)) contents.append(child);
    const more = disclosure("Documentos, historial y avances", contents);
    const editStep = button(a.next_action ? "Editar siguiente paso" : "Definir siguiente paso", () => {
      more.open = true;
      nextNotes.focus();
    });
    editStep.className = "primary";
    nextStep.append(editStep);
    if (!isCurrent()) return;
    panel.append(more); root.append(panel);
  }
  if (page > 0) root.append(button("Página anterior de postulaciones", () => applications(page - 1)));
  if (total > (page + 1) * 100) root.append(button("Siguiente página de postulaciones", () => applications(page + 1)));
}

function importDraft(output: HTMLElement) {
  let revision = 0;
  const invalidate = () => {
    const version = ++revision;
    output.replaceChildren();
    return () => version === revision && output.isConnected;
  };
  async function preview<T>(path: string, input: unknown) {
    const isCurrent = invalidate();
    try {
      const proposal = await api<T>(path, input);
      if (isCurrent()) return { proposal, isCurrent };
    } catch (error) {
      if (isCurrent()) throw error;
    }
  }
  return { invalidate, preview };
}

async function tools() {
  const root = activeRoot;
  root.replaceChildren(el("p", "Importa con vista previa. Los archivos originales no se modifican."));
  const sourceOutput = el("div"), sourceDraft = importDraft(sourceOutput);
  const sourceForm = form("Importar una alerta u oferta", "Previsualizar oferta", async d => {
    const captured = String(d.get("captured_at") ?? "");
    const input = { source_id: String(d.get("source_id")), format: String(d.get("format")), content: String(d.get("content")), ...(d.get("original_url") ? { original_url: String(d.get("original_url")) } : {}), ...(captured ? { captured_at: new Date(captured).toISOString() } : {}) };
    const result = await sourceDraft.preview<SourceImportPreview>("source-imports/preview", input);
    if (!result) return;
    const { proposal: preview, isCurrent } = result;
    const fieldNames: Record<string, string> = { title: "cargo", company: "empresa", location: "ubicación", apply_url: "enlace de postulación" };
    const missing = preview.confirmation_required.map(key => fieldNames[key] ?? key);
    const detected = preview.detected, facts = el("dl", undefined, "job-facts");
    for (const [caption, value] of [["Cargo", detected.title], ["Empresa", detected.company], ["Ubicación", detected.location], ["Enlace original", detected.source_url], ["Enlace de postulación", detected.apply_url]]) {
      const entry = el("div"); entry.append(el("dt", caption ?? ""), el("dd", value || "Sin indicar")); facts.append(entry);
    }
    sourceOutput.replaceChildren(el("h2", "Vista previa de oferta importada"), facts, disclosure("Ver todos los datos detectados", jsonView(detected)), ...preview.warnings.map(w => el("p", w)), preview.possible_duplicates.length ? el("p", `Posibles duplicados para revisar: ${preview.possible_duplicates.join(", ")}.`) : el("p", "No se detectaron duplicados fuertes."));
    if (!preview.detected.title || (!preview.detected.source_url && !preview.detected.apply_url)) {
      status.textContent = !preview.detected.title ? "No se detectó el cargo. Inclúyelo en el contenido y vuelve a previsualizar." : "Añade un enlace de origen o de postulación para guardar la oferta. Después vuelve a previsualizar.";
      sourceOutput.append(el("p", status.textContent, "notice"));
      return;
    }
    const accept = form("Confirmar importación asistida", "Guardar oferta importada", async confirmation => {
      if (!isCurrent()) return;
      await api("source-imports/commit", { preview_id: preview.id, input_hash: preview.input_hash, accepted: confirmation.has("accepted") });
      if (isCurrent()) sourceOutput.replaceChildren(el("p", "Oferta importada. La fuente original y cualquier enlace ATS relacionado quedaron separados para revisión."));
    });
    checkbox(accept, "accepted", preview.requires_confirmation ? `Acepto guardar con estos datos sin indicar: ${missing.join(", ")}.` : "Revisé los campos detectados y acepto guardar esta observación.", true);
    sourceOutput.append(accept);
  });
  field(sourceForm, "source_id", "Fuente de la alerta u oferta", "text", true, "linkedin-alert");
  select(sourceForm, "format", "Formato", [["eml", "Correo .eml"], ["html", "HTML guardado"], ["text", "Texto pegado"], ["url", "Enlace"], ["json", "JSON"]]);
  field(sourceForm, "original_url", "Enlace original (necesario si no hay enlace de postulación)", "url");
  field(sourceForm, "captured_at", "Fecha de captura (opcional)", "datetime-local");
  field(sourceForm, "content", "Contenido exportado o pegado", "textarea", true);
  sourceForm.addEventListener("input", sourceDraft.invalidate);
  sourceForm.addEventListener("change", sourceDraft.invalidate);
  const output = el("div"), historyDraft = importDraft(output);
  const f = form("Importar historial", "Ver importación propuesta", async d => {
    const result = await historyDraft.preview<ImportPreview>("imports/preview", Object.fromEntries(d));
    if (!result) return;
    const { proposal: preview, isCurrent } = result;
    const review = form("Aceptar importación", "Aceptar importación", async accepted => {
      if (!isCurrent()) return;
      const classifications = preview.kind === "tracker" ? preview.rows.map((_, i) => String(accepted.get(`row-${i}`))) : undefined;
      await api("imports/commit", { preview_id: preview.id, input_hash: preview.input_hash, accepted: accepted.has("accepted"), classifications });
      if (isCurrent()) output.replaceChildren(el("p", "Importación completada. Revisa las vacantes guardadas."));
    });
    output.replaceChildren(el("h2", "Revisión de la importación"), ...preview.warnings.map(s => el("p", s)), jsonView(preview.rows));
    if (preview.kind === "tracker") preview.rows.forEach((r, i) => select(review, `row-${i}`, `${String(r.title)}: cómo interpretar esta fila`, [["", "Elige una clasificación"], ["saved", "Solo guardada"], ["preparing", "En preparación"], ["skip", "No importar"]]).required = true);
    checkbox(review, "accepted", "Revisé la propuesta y acepto la importación.", true); output.append(review);
  });
  select(f, "kind", "Formato", [["seen_jobs", "seen_jobs.json"], ["tracker", "Tracker CSV (encabezado title obligatorio)"]]);
  const sourceName = field(f, "source", "Nombre de la fuente", "text", true);
  const content = field(f, "contents", "Contenido del archivo", "textarea", true);
  const fileLabel = el("label", "Cargar un archivo local"), file = el("input"); file.type = "file"; file.accept = ".json,.csv"; file.id = "import-file"; fileLabel.htmlFor = file.id;
  f.addEventListener("input", historyDraft.invalidate);
  f.addEventListener("change", event => { if (event.target !== file) historyDraft.invalidate(); });
  file.addEventListener("change", async () => {
    const isCurrent = historyDraft.invalidate();
    const chosen = file.files?.[0];
    if (!chosen) return;
    content.value = "";
    sourceName.value = "";
    status.textContent = "";
    if (chosen.size > 800_000) {
      file.value = "";
      status.textContent = "El archivo supera el límite de 800 KB.";
      return;
    }
    try {
      const contents = await chosen.text();
      if (!isCurrent()) return;
      content.value = contents;
      sourceName.value = chosen.name;
    } catch {
      if (!isCurrent()) return;
      file.value = "";
      status.textContent = "No se pudo leer el archivo seleccionado.";
    }
  });
  f.prepend(fileLabel, file); root.append(disclosure("Importar una alerta o una oferta sin iniciar sesión", el("p", "Procesa un archivo .eml, HTML, texto, enlace o JSON guardado localmente. No se usan cookies, credenciales ni automatización de la cuenta."), sourceForm, sourceOutput), f, output, el("h2", "Respaldo local"), el("p", "El respaldo incluye SQLite y los extractos retenidos. La comprobación restaura una copia temporal separada y compara sus huellas."));
  root.append(button("Crear respaldo privado", async () => { const backup = await api<{ id: string }>("backups", {}); if (!root.isConnected) return; await tools(); if (root.isConnected) status.textContent = `Respaldo creado: ${backup.id}`; }));
  for (const backup of await api<{ id: string }[]>("backups")) {
    const row = el("p", backup.id); row.append(button("Comprobar copia restaurada", async () => { const report = await api(`backups/${backup.id}/verify`, {}); row.append(jsonView(report)); })); root.append(row);
  }
}

async function search() {
  const root = activeRoot;
  const boardShortcut = button("Empresas vigiladas", () => document.getElementById("watched-title")?.focus());
  boardShortcut.className = "board-shortcut";
  const [sourceStatus, watched] = await Promise.all([
    api<{ admitted: (Record<string, unknown> & { request_budget?: { daily_attempts?: number }; id: string; name?: string; state?: string; mode?: string; reviewed_at?: string; policy_url?: string; attribution?: string; schedulable?: boolean; user_action_required?: boolean; blocked_pending_review?: { reason?: string } | null; last_snapshot?: { fetched_at?: string } | null })[]; disabled: { id: string; reason?: string }[] }>("sources"),
    watchedBoardsView(unread => { boardShortcut.textContent = unread ? `Empresas vigiladas (${unread} sin leer)` : "Empresas vigiladas"; }),
  ]);
  if (!root.isConnected) return;
  const searchIntro = el("div", undefined, "search-intro");
  searchIntro.append(el("p", "Las ofertas que coincidan se guardarán en Vacantes.", "muted"), boardShortcut);
  watched.append(anchor("https://www.ycombinator.com/jobs/role/software-engineer", "Explorar empleos de ingeniería en Y Combinator"));
  root.replaceChildren(searchIntro);
  const output = el("div");
  output.tabIndex = -1;
  output.setAttribute("aria-live", "polite");
  let searching = false;
  async function runSearch(criteria: object) {
    if (searching) return;
    searching = true;
    output.replaceChildren(el("p", "Consultando las fuentes elegidas…"));
    output.scrollIntoView({ block: "nearest" });
    try {
      const run = await api<SearchRun>("search-runs", criteria);
      if (!output.isConnected) return;
      renderRun(output, run);
    } catch (error) {
      const message = error instanceof TypeError ? "Se perdió la conexión con la app. Comprueba que esté abierta y vuelve a buscar." :
        error instanceof Error ? error.message : "No se pudo completar la búsqueda.";
      output.replaceChildren(el("p", message, "field-error"));
    } finally { searching = false; }
    if (output.isConnected) output.focus();
  }
  const f = form("Buscar oportunidades públicas", "Buscar oportunidades", async data => {
    if (!data.has("source")) {
      output.replaceChildren();
      f.querySelector("details")!.open = true;
      throw new Error("Selecciona al menos una fuente.");
    }
    await runSearch({ ...searchCriteria(data), opt_in: data.has("opt_in") });
  });
  const keywords = field(f, "keywords", "Cargos o habilidades separados por comas", "textarea", true, developmentKeywords.join(", "));
  keywords.placeholder = "Por ejemplo, backend, Python, SQL";
  keywords.maxLength = 4000;
  keywords.className = "search-terms";
  field(f, "location", "Ubicación (por ejemplo Remote)", "text", false, "Remote");
  field(f, "jobage", "Antigüedad máxima en días (LinkedIn e Indeed)");
  field(f, "jobage_minutes", "Antigüedad máxima en minutos (solo LinkedIn; excluye días)");
  select(f, "remote", "Modalidad", [["", "Todas"], ["remote", "Remoto"], ["hybrid", "Híbrido"], ["onsite", "Presencial"]]);
  field(f, "page", "Página (LinkedIn e Indeed)", "text", true, "1"); field(f, "limit", "Máximo de resultados por página (LinkedIn e Indeed)", "text", true, "20");
  for (const source of sourceStatus.admitted) {
    const cb = checkbox(f, "source", source.name ?? source.id); cb.value = source.id; cb.checked = source.schedulable !== false;
    if (source.state === "blocked" || source.user_action_required) cb.checked = false;
    if (source.id === "linkedin" || source.id === "indeed") {
      cb.closest(".check")?.querySelector("label")?.append(" ", el("span", "Requiere permiso", "source-permission"));
    }
  }
  checkbox(f, "include_details", "Cargar detalle de los primeros resultados (usa peticiones adicionales limitadas).");
  checkbox(f, "opt_in", "Autorizo la consulta experimental de páginas públicas de LinkedIn o Indeed en esta búsqueda, en bajo volumen y sin cuenta, cookies ni envío de postulaciones.");
  organizeSearchForm(f);
  const schedule = await scheduleView();
  if (!root.isConnected) return;
  root.append(f, output, watched, schedule);
  const searchSubmit = f.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const openSave = button("Guardar criterios", () => {
    actions.hidden = true;
    searchSubmit.disabled = true;
    saveFields.hidden = false;
    presetName.focus({ preventScroll: true });
    saveFields.scrollIntoView({ block: "nearest" });
  });
  const save = button("Guardar criterios", async () => {
    const name = presetName.value.trim();
    if (!name) {
      nameError.hidden = false;
      presetName.setAttribute("aria-invalid", "true");
      presetName.focus();
      return;
    }
    await api("search-presets", { name, ...searchCriteria(new FormData(f)) });
    if (!root.isConnected) return;
    await search(); if (root.isConnected) status.textContent = "Criterios guardados sin cambiar tu perfil. Los permisos se confirman para cada búsqueda.";
  });
  const saveFields = el("div", undefined, "search-save"), actions = el("div", undefined, "search-actions");
  saveFields.hidden = true;
  const presetName = field(saveFields, "preset_name", "Nombre de los criterios (obligatorio)");
  const nameError = el("p", "Escribe un nombre para guardar estos criterios.", "field-error");
  nameError.id = "save-search-error";
  nameError.hidden = true;
  presetName.setAttribute("aria-describedby", nameError.id);
  const clearNameError = () => { nameError.hidden = true; presetName.removeAttribute("aria-invalid"); };
  presetName.addEventListener("input", clearNameError);
  presetName.addEventListener("keydown", event => {
    if (event instanceof KeyboardEvent && event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      save.click();
    }
  });
  const cancel = button("Cancelar", () => {
    clearNameError();
    saveFields.hidden = true;
    actions.hidden = false;
    searchSubmit.disabled = false;
    openSave.focus();
  });
  save.className = "primary";
  const saveActions = el("div", undefined, "search-actions");
  saveActions.append(save, cancel);
  saveFields.append(nameError, saveActions);
  actions.append(searchSubmit, openSave);
  f.append(saveFields, actions);
  const presets = await api<{ id: string; name: string }[]>("search-presets");
  if (!root.isConnected) return;
  if (presets.length) {
    const group = el("section");
    group.append(el("h2", "Criterios guardados"), el("p", "Para buscar en LinkedIn o Indeed con estos criterios, confirma primero el permiso de consulta arriba.", "muted"));
    for (const preset of presets) group.append(button(`Buscar con criterios: ${preset.name}`, async () => {
      await runSearch({ preset_id: preset.id, opt_in: new FormData(f).has("opt_in") });
    }));
    root.append(group);
  }
  root.append(disclosure("Fuentes y límites de consulta", ...sourceStatus.admitted.map(s => {
    const section = el("section");
    const state = String(s.state ?? (s.enabled ? "admitted" : "blocked"));
    const reason = s.blocked_pending_review ? ` Bloqueada para nuevos intentos: ${String(s.blocked_pending_review.reason ?? "requiere revisión de política")}.` : s.user_action_required ? " Requiere una importación o autorización del usuario." : "";
    const cacheAge = s.last_snapshot?.fetched_at ? `${Math.max(0, Math.round((Date.now() - Date.parse(s.last_snapshot.fetched_at)) / 3_600_000))} h` : "sin caché";
    const budget = Number(s.request_budget?.daily_attempts ?? 4);
    section.append(el("h3", String(s.name ?? s.id)), el("p", `Método: ${String(s.mode ?? "desconocido")}. Estado: ${state}. Última revisión: ${String(s.reviewed_at ?? "sin fecha")}. Edad de caché: ${cacheAge}.${reason}`), el("p", `Caché y espera elegidas: 6 horas. Máximo local: ${budget} intentos en 24 horas. Cada petición y cada fallo consumen un intento.`));
    if (s.policy_url) section.append(anchor(String(s.policy_url), "Consultar política de la fuente"));
    section.append(jsonView({ attribution: s.attribution, last_attempt: s.last_attempt, last_snapshot: s.last_snapshot })); return section;
  }), el("p", `Sin automatización admitida: ${sourceStatus.disabled.map(s => s.id).join(", ")}. Puedes pegar sus vacantes manualmente.`)));
  const history = await api<SearchRun[]>("search-runs");
  if (!root.isConnected) return;
  root.append(disclosure("Historial de búsquedas", ...history.toReversed().map(r => {
    const section = el("section"); renderRun(section, r); return section;
  })));
}

function boardResult(result: BoardResult) {
  const vacancies = `${result.count} ${result.count === 1 ? "vacante listada" : "vacantes listadas"}`;
  const alerts = `${result.new_alerts} ${result.new_alerts === 1 ? "aviso nuevo" : "avisos nuevos"}`;
  const messages = { success: `Consulta completa: ${vacancies} y ${alerts}.`,
    cached: "Se reutilizó la lectura reciente. No se generaron avisos.", failed: "La consulta no se completó. Se conserva el inventario anterior.",
    blocked: "El proveedor bloqueó la consulta. Se requiere revisar la fuente.", deferred_quota: "Consulta en pausa por el límite del proveedor.",
    canceled: "Consulta cancelada.", requires_user_action: "Esta fuente requiere revisión." };
  return `${messages[result.status]}${result.next_allowed_at ? ` Próximo intento permitido: ${displayTime(result.next_allowed_at)} (Bogotá).` : ""}`;
}

async function watchedBoardsView(onUnread: (count: number) => void) {
  const section = el("section", undefined, "watched-boards"), boards = el("div"), inbox = el("div"), feedback = el("p");
  feedback.setAttribute("role", "status");
  const heading = el("h2", "Empresas vigiladas");
  heading.id = "watched-title";
  heading.tabIndex = -1;
  const fail = (error: unknown) => { feedback.textContent = error instanceof Error ? error.message : "No se pudo completar la acción."; };
  const add = form("Seguir un tablero", "Seguir tablero", async data => {
    feedback.textContent = "Guardando el tablero…";
    try {
      const saved = await api<WatchedBoard>("watched-boards", { name: data.get("name"), url: data.get("url"), keywords: terms(data) });
      add.reset(); add.closest("details")!.open = false;
      await render(saved.id); feedback.textContent = "Tablero guardado. Actualízalo para crear el inventario inicial.";
    } catch (error) { fail(error); }
  });
  const terms = (data: FormData) => String(data.get("keywords") ?? "").split(",").map(term => term.trim()).filter(Boolean);
  field(add, "name", "Nombre de la empresa", "text", true);
  const boardUrl = field(add, "url", "Enlace al tablero público", "url", true);
  boardUrl.placeholder = "https://jobs.ashbyhq.com/empresa";
  field(add, "keywords", "Términos del cargo para avisos", "text", true, "backend");
  const catalog = el("ul");
  for (const entry of await api<typeof radarCatalog>("radar/catalog")) {
    const item = el("li");
    item.append(el("strong", entry.name), el("p", entry.evidence.location),
      anchor(entry.evidence.url, entry.evidence.title), button(`Elegir ${entry.name}`, () => {
        (add.elements.namedItem("name") as HTMLInputElement).value = entry.name;
        boardUrl.value = entry.url;
        const keywords = add.elements.namedItem("keywords") as HTMLInputElement;
        keywords.value = entry.keywords.join(", ");
        add.closest("details")!.open = true;
        keywords.focus();
      }));
    catalog.append(item);
  }

  const filter = el("select");
  filter.setAttribute("aria-label", "Filtrar avisos por encaje");
  for (const [value, label] of [["all", "Todos los avisos"], ["supported", "Con evidencia y sin bloqueos"],
    ["unknown", "Por evaluar"], ["blocked", "Con bloqueos"]]) {
    const option = el("option", label);
    option.value = value!;
    filter.append(option);
  }
  filter.addEventListener("change", () => { void renderAlerts().catch(fail); });

  async function renderAlerts() {
    const alerts = await api<AlertDetail[]>("job-alerts");
    const unread = alerts.filter(alert => !alert.read_at).length, list = el("ul");
    onUnread(unread);
    inbox.replaceChildren(el("h3", `Avisos locales (${unread} sin leer)`), filter);
    if (!alerts.length) inbox.append(el("p", "Todavía no hay avisos. La primera lectura de cada tablero solo establece el inventario.", "muted"));
    for (const alert of alerts) {
      const match = alert.match;
      const group = match.blocked ? "blocked" : match.profile_version && match.requirements.some(r => r.category !== "location" && r.outcome === "supported") ? "supported" : "unknown";
      if (filter.value !== "all" && filter.value !== group) continue;
      const card = el("li");
      card.append(button(`Abrir ${alert.title}${alert.company ? ` · ${alert.company}` : ""}`, async () => {
        await show("jobs", true, { jobId: alert.vacancy_id });
        if (!alert.read_at) await api(`job-alerts/${encodeURIComponent(alert.id)}/read`, {});
      }), el("p", `${alert.read_at ? "Leído" : "Sin leer"} · ${alert.kind === "reopened" ? "Vacante reaparecida" : "Vacante nueva"} · ${displayTime(alert.detected_at)} (Bogotá).`, "job-provenance"));
      if (alert.salary) card.append(el("p", alert.salary));
      if (alert.link) card.append(anchor(alert.link, "Ver oferta pública"));
      card.append(el("p", `${group === "blocked" ? "Con bloqueos" : group === "supported" ? "Con evidencia y sin bloqueos" : "Por evaluar"} · ${match.coverage.known}/${match.coverage.total} requisitos evaluados`));
      const reasons = el("ul");
      for (const requirement of match.requirements) reasons.append(el("li",
        `${requirement.label} · ${requirement.reason} · «${requirement.citation.quote}»`));
      if (reasons.childElementCount) card.append(disclosure("Evidencia de encaje", reasons));
      list.append(card);
    }
    if (list.childElementCount) inbox.append(list);
    else if (alerts.length) inbox.append(el("p", "No hay avisos para este filtro."));
  }

  type Notifications = ReturnType<import("../services/radar-notifications").RadarNotifications["settings"]>;
  const delivery = el("p");
  const preferences = form("Canales opcionales", "Guardar preferencias de entrega", async data => {
    try {
      updateChannels(await api<Notifications>("radar/notifications", { telegram_enabled: data.has("telegram"),
        telegram_details: data.has("telegram_details"), email_enabled: data.has("email") }));
      feedback.textContent = "Preferencia guardada.";
    } catch (error) { fail(error); }
  });
  const telegram = checkbox(preferences, "telegram", "Enviar por Telegram la cantidad de avisos nuevos");
  const telegramDetails = checkbox(preferences, "telegram_details", "Incluir cargo, empresa, salario publicado y enlace en Telegram");
  const email = checkbox(preferences, "email", "Enviar los detalles de los avisos por correo");
  const desktop = button(desktopEnabled() ? "Desactivar avisos de escritorio" : "Activar avisos de escritorio", async () => {
    const enabled = await toggleDesktop();
    desktop.textContent = enabled ? "Desactivar avisos de escritorio" : "Activar avisos de escritorio";
    feedback.textContent = enabled ? "Avisos de escritorio activados." : "Avisos de escritorio desactivados.";
  });
  desktop.disabled = !desktopAvailable();
  function updateChannels(settings: Notifications) {
    telegram.checked = settings.telegram_enabled;
    telegramDetails.checked = settings.telegram_details;
    email.checked = settings.email_enabled;
    const last = settings.last_delivery;
    delivery.textContent = [
      settings.telegram_configured ? "Telegram configurado en el servidor." : "Telegram requiere las credenciales en el entorno del servidor.",
      last ? `Último envío ${last.status === "sent" ? "correcto" : "fallido"} · ${displayTime(last.at)} (Bogotá).` : "",
      settings.email_configured ? "Correo configurado en el servidor." : "Correo requiere configuración en el servidor.",
      settings.email_last_delivery ? `Último correo: ${settings.email_last_delivery.status === "sent" ? "aceptado" : "fallido"}.` : "",
    ].filter(Boolean).join(" ");
  }

  async function render(focusId?: string) {
    const items = await api<WatchedBoard[]>("watched-boards");
    updateChannels(await api<Notifications>("radar/notifications"));
    boards.replaceChildren();
    if (!items.length) boards.append(el("p", "Todavía no sigues tableros.", "muted"));
    for (const board of items) {
      const card = el("section", undefined, "watched-board"), name = el("h3", board.name);
      name.tabIndex = -1;
      const provider = { ashby: "Ashby", greenhouse: "Greenhouse", lever: "Lever", "lever-eu": "Lever EU", workable: "Workable" }[board.provider ?? "ashby"];
      card.append(name, el("p", provider, "job-provenance"), anchor(board.url, "Abrir tablero oficial"), el("p", board.enabled ? board.automatic ? `Revisión automática activa. Próxima revisión: ${displayTime(board.next_due_at)} (Bogotá).` : "Revisión manual." : "Tablero pausado."));
      if (board.last_complete_at) card.append(el("p", `Última consulta completa: ${displayTime(board.last_complete_at)} (Bogotá). Inventario: ${board.count} vacantes.`, "job-provenance"));
      if (board.signals?.length) {
        const list = el("ul"), labels = { reopened: "Reaparecida", changed: "Contenido cambiado", old: "Publicada hace al menos 30 días" };
        for (const signal of board.signals) list.append(el("li", `${signal.title} · ${signal.signals.map(flag => labels[flag]).join(", ")}`));
        card.append(disclosure(`Señales en la última lectura (${board.signal_count ?? board.signals.length})`, list));
      }
      if (board.last_result) card.append(el("p", boardResult(board.last_result), "job-provenance"));
      if (board.enabled) card.append(button("Actualizar tablero", async () => {
        feedback.textContent = `Consultando el tablero de ${board.name}…`;
        try {
          const result = await api<BoardResult>(`watched-boards/${encodeURIComponent(board.id)}/refresh`, {});
          await render(board.id); feedback.textContent = boardResult(result);
        } catch (error) { fail(error); }
      }));
      const edit = form(`Ajustes de ${board.name}`, "Guardar ajustes del tablero", async data => {
        try {
          await api("watched-boards", { id: board.id, name: data.get("name"), keywords: terms(data), enabled: data.has("enabled"), automatic: data.has("automatic") });
          await render(board.id); feedback.textContent = "Ajustes guardados.";
        } catch (error) { fail(error); }
      });
      field(edit, "name", "Nombre visible", "text", true, board.name);
      field(edit, "keywords", "Términos del cargo para avisos", "text", true, board.keywords.join(", "));
      checkbox(edit, "enabled", "Tablero activo").checked = board.enabled;
      checkbox(edit, "automatic", "Revisar automáticamente cuando el servicio esté activo").checked = board.automatic;
      card.append(disclosure("Ajustes del tablero", edit)); boards.append(card);
      if (board.id === focusId) name.focus({ preventScroll: true });
    }
    await renderAlerts();
  }

  const channels = el("div");
  channels.append(desktop, delivery, preferences);
  section.append(heading, el("p", "Sigue hasta 20 tableros públicos de Ashby, Greenhouse, Lever y Workable. Los avisos requieren coincidencia con tus términos y evidencia de ubicación compatible con Colombia.", "muted"),
    disclosure("Catálogo con ejemplos en Colombia", catalog), disclosure("Añadir tablero", add), disclosure("Notificaciones", channels), feedback, inbox, boards);
  await render();
  return section;
}

function searchCriteria(data: FormData) {
  const age = String(data.get("jobage") ?? "").trim(), minutes = String(data.get("jobage_minutes") ?? "").trim();
  return {
    sources: data.getAll("source").map(String), keywords: String(data.get("keywords")).split(",").map(term => term.trim()).filter(Boolean),
    location: String(data.get("location") ?? "").trim(), remote: String(data.get("remote") ?? ""),
    ...(age ? { jobage: Number(age) } : {}), ...(minutes ? { jobage_minutes: Number(minutes) } : {}),
    page: Number(data.get("page") || 1), limit: Number(data.get("limit") || 20), include_details: data.has("include_details"),
  };
}
const searchStatusLabels: Record<string, string> = { success: "Consulta completada", success_empty: "Consulta correcta, sin resultados para estos términos", partial: "Consulta parcial", failed: "La consulta no se completó", blocked: "Acceso bloqueado", requires_user_action: "Requiere importación o autorización", deferred_quota: "En espera por límite o pausa de la fuente", canceled: "Consulta cancelada", interrupted: "Interrumpida al cerrar el servicio", cached: "Copia local reutilizada" };
function renderRun(output: HTMLElement, run: SearchRun) {
  const names = searchStatusLabels;
  output.replaceChildren(el("h3", names[run.status] ?? run.status), el("p", displayTime(run.started_at)));
  const diagnostics = el("ul");
  for (const s of run.sources) {
    const summary = s.status === "failed" ? "No se pudo consultar esta fuente. Inténtalo más tarde." :
      `${names[s.status] ?? s.status}. Resultados: ${s.count}.`;
    output.append(el("p", `${s.source}: ${summary} ${s.from_cache ? "Desde caché." : ""} ${s.fetched_at ? `Observados: ${displayTime(s.fetched_at)}.` : ""} ${s.next_allowed_at ? `Próxima consulta permitida: ${displayTime(s.next_allowed_at)}.` : ""}`));
    if (s.code) diagnostics.append(el("li", `${s.source}: ${s.code}`));
  }
  if (diagnostics.childElementCount) output.append(disclosure("Detalles técnicos de las fuentes", diagnostics));
  if (run.matches?.length) {
    const list = el("ul", undefined, "records");
    const changes = { new: "Nueva", updated: "Actualizada", unchanged: "Ya guardada" };
    for (const match of run.matches) {
      const row = button(match.title, () => show("jobs", true, { jobId: match.id }));
      const item = el("li"); item.append(row, el("span", ` ${match.company ? `${match.company} · ` : ""}${changes[match.change]}`)); list.append(item);
    }
    output.append(disclosure(`Vacantes de esta consulta (${run.matches.length})`, list));
  } else if (run.vacancy_ids.length) output.append(button("Revisar vacantes guardadas", () => show("jobs")));
  if (!["success", "success_empty"].includes(run.status)) output.append(el("p", "Un fallo de consulta no indica que no existan vacantes. Las vacantes anteriores se conservan."));
}

async function documentView(p: Profile, job: Job, a: Application, refresh: (message: string) => Promise<void>) {
  const panel = el("section"), previewOutput = el("div"), contact = await api<Contact | null>("contact");
  const evaluations = (await api<Evaluation[]>(`evaluations?vacancy_id=${job.id}`)).filter(e => !e.stale && e.profile_version === p.id);
  const readiness = await api<{ checks: { name: string; status: string }[]; text_ready: boolean; pdf_ready: boolean }>(`applications/${a.id}/readiness`);
  const names: Record<string, string> = { cv_selected: "CV seleccionado", private_notes_excluded: "Nueva versión sin notas internas", sources_current: "Perfil y vacante actuales", claims_eligible: "Afirmaciones sustentadas", file_intact: "Archivo íntegro", contact_selected: "Contacto seleccionado", content_review: "Contenido aprobado", pdf_compile: "PDF compilado", pdf_extraction: "Texto extraíble", pdf_content: "Contenido conservado", pdf_page_budget: "Cantidad de páginas", pdf_visual_review: "Páginas revisadas" };
  const checklist = el("ul"); for (const check of readiness.checks) checklist.append(el("li", `${names[check.name] ?? check.name}: ${check.status === "passed" ? "Comprobado" : "Pendiente o requiere revisión"}`));
  panel.append(disclosure("Lista de preparación del último CV", checklist, el("p", "Revisa además los documentos que pide el empleador. Esta lista no confirma un envío.")));
  async function preview(input: unknown) {
    const result = await api<{ content: string; input_hash: string; previous_version: number | null; keyword_coverage: { numerator: number; denominator: number; items: unknown[] }; changes: { added_claim_ids: string[]; removed_claim_ids: string[] } }>("artifacts/preview", input);
    const changes = (ids: string[]) => ids.map(id => p.claims.find(c => c.id === id)?.variants[job.language] ?? "Afirmación de una versión anterior").join("; ") || "Ninguna";
    const accept = form("Aceptar versión de documento", "Guardar esta versión", async d => { if (!d.has("accepted")) return; await api("artifacts", { ...input as object, preview_hash: result.input_hash }); await refresh("Versión guardada para revisar el contenido y su formato."); });
    checkbox(accept, "accepted", "Revisé el texto y los cambios y quiero guardar esta versión.", true);
    previewOutput.replaceChildren(el("h4", "Vista previa antes de guardar"), el("pre", result.content, "source"), el("p", `Añadidas o cambiadas: ${changes(result.changes.added_claim_ids)}. Retiradas: ${changes(result.changes.removed_claim_ids)}.`), el("p", `Términos seleccionados presentes y sustentados: ${result.keyword_coverage.numerator}/${result.keyword_coverage.denominator}. Es una comprobación literal, no una puntuación ATS. Los términos ausentes no se insertan.`), disclosure("Detalle de términos y brechas", jsonView(result.keyword_coverage.items)), accept);
  }
  const docs = form("Preparar documento de contenido aprobado", "Revisar borrador antes de guardar", async d => {
    const blocks = d.getAll("claim").map(cid => { const c = p.claims.find(c => c.id === cid)!; return { claim_id: c.id, text: c.variants[job.language] }; });
    await preview({ application_id: a.id, profile_version: p.id, kind: String(d.get("kind")), language: job.language, blocks, ...(d.get("evaluation_id") ? { evaluation_id: String(d.get("evaluation_id")) } : {}), keywords: String(d.get("keywords") ?? "").split(/\r?\n/).map(s => s.trim()).filter(Boolean), ...(d.has("contact") && contact ? { contact_id: contact.id } : {}) });
  });
  select(docs, "kind", "Contenido que prepararás", [["cv", "Contenido para CV"], ["cover_letter", "Contenido para carta"], ["interview_notes", "Historias para entrevista"]]);
  if (contact) checkbox(docs, "contact", "Incluir los datos de contacto que aprobé en Mi perfil.");
  select(docs, "evaluation_id", "Evaluación para comprobar términos (opcional)", [["", "Sin comprobación de términos"], ...evaluations.toReversed().map(e => [e.id, `${displayTime(e.created_at)}: ${tierLabels[e.tier]}`] as [string, string])]);
  field(docs, "keywords", "Términos exactos de los requisitos, uno por línea (opcional)", "textarea");
  for (const c of p.claims.filter(c => c.variants[job.language] && c.approved_languages.includes(job.language) && c.status === "confirmed")) { const cb = checkbox(docs, "claim", c.variants[job.language]!); cb.value = c.id; }
  const imported = form("Revisar borrador estructurado", "Validar borrador importado", async d => { const input = JSON.parse(String(d.get("proposal"))); if (!input || input.application_id !== a.id) throw new Error("El borrador debe corresponder a esta postulación."); await preview(input); });
  field(imported, "proposal", "Borrador JSON con application_id, profile_version, kind, language y blocks (claim_id, text)", "textarea", true);
  panel.append(disclosure("Preparar contenido con afirmaciones aprobadas", el("p", "Esta ruta crea texto revisable con contexto y evidencia. Para cambiar una afirmación, aprueba antes su nueva redacción en Mi perfil."), docs, disclosure("Importar propuesta estructurada para revisión", imported), previewOutput));
  for (const artifact of await api<(Artifact & { requires_new_draft: boolean })[]>(`artifacts?application_id=${a.id}`)) {
    const response = await fetch(`/api/artifacts/${artifact.id}/content`); if (!response.ok) throw new Error("No se pudo leer el documento."); const content = await response.text();
    const artifactPanel = disclosure(`Contenido ${artifact.kind}, versión ${artifact.version}`);
    if (artifact.requires_new_draft) artifactPanel.append(el("p", "Versión histórica: este texto y sus PDF anteriores pueden contener notas internas. Prepara una nueva versión antes de usarlo.", "notice"));
    artifactPanel.append(el("pre", content, "source"));
    if (!artifact.requires_new_draft) artifactPanel.append(
      button("Exportar texto Markdown", () => download(`document-${a.id}-v${artifact.version}.md`, content, "text/markdown")),
      button("Aprobar contenido de esta versión", async () => { await api(`artifacts/${artifact.id}/review`, { accepted: true }); await refresh("Revisión de contenido registrada. El envío y la revisión visual siguen pendientes."); }),
      button("Compilar PDF de contenido aprobado", async () => { const report = await api<RenderReport>(`artifacts/${artifact.id}/renders`, {}); await refresh(report.compile === "passed" ? "PDF compilado. Abre su versión para revisar el texto y las páginas." : "No se completó el PDF. El contenido de texto sigue disponible; revisa el estado de las herramientas."); }));
    const reviewOutput = el("div"), reviewForm = form("Importar revisión de este documento", "Revisar propuesta del revisor", async d => {
      const response = JSON.parse(String(d.get("response"))); if (!response || response.artifact_id !== artifact.id) throw new Error("La respuesta debe corresponder a esta versión de documento.");
      const proposal = await api<{ id: string; notes: string; preview: { content: string; changes: unknown } }>("document-reviews/preview", response);
      const accept = form("Aceptar revisión de documento", "Guardar propuesta como nueva versión", async d => { await api("document-reviews/accept", { preview_id: proposal.id, accepted: d.has("accepted") }); await refresh("Propuesta guardada en otra versión. Revisa y aprueba su contenido antes de compilarla."); });
      checkbox(accept, "accepted", "Leí los comentarios y el texto propuesto y acepto guardar otra versión.", true);
      reviewOutput.replaceChildren(el("p", proposal.notes), el("pre", proposal.preview.content, "source"), disclosure("Cambios propuestos", jsonView(proposal.preview.changes)), accept);
    });
    field(reviewForm, "response", "Respuesta JSON del revisor vinculada a este paquete", "textarea", true);
    const packetOutput = el("div");
    artifactPanel.append(disclosure("Revisar esta versión con un asistente", el("p", "El paquete omite contactos y fija las fuentes y el documento. El revisor puede proponer cambios; la redacción nueva necesita aprobación previa en Mi perfil."),
      button("Preparar paquete de revisión de documento", async () => { const packet = await api<{ id: string }>(`artifacts/${artifact.id}/reviewer-packet`, {}); packetOutput.replaceChildren(jsonView(packet), button("Exportar paquete para el revisor", () => download(`document-review-${packet.id}.json`, JSON.stringify(packet, null, 2)))); }), packetOutput, reviewForm, reviewOutput));
    for (const report of await api<RenderReport[]>(`artifacts/${artifact.id}/renders`)) {
      const state = (s: string) => ({ passed: "Correcta", failed: "Falló", not_run: "Sin ejecutar", degraded: "Limitada" })[s] ?? s;
      const checked = el("section"); checked.append(el("p", `Compilación: ${state(report.compile)}. Extracción: ${state(report.extraction)}. Lectura del contenido: ${state(report.content_readback)}. Revisión visual automática: sin ejecutar.`));
      if (Array.isArray(report.visual_reviews) && report.visual_reviews.length) checked.append(el("p", `Inspecciones visuales registradas para este PDF: ${report.visual_reviews.length}. La lista de preparación usa estas revisiones, separadas de la compilación.`));
      if (report.page_count) checked.append(el("p", `Páginas: ${report.page_count}/${report.page_budget}. ${report.within_page_budget ? "Dentro del objetivo de extensión." : "Revisa la extensión antes de usarlo."}`));
      if (report.keyword_coverage) checked.append(disclosure("Cobertura literal de términos del PDF", jsonView(report.keyword_coverage)));
      if (report.compile === "passed") {
        checked.append(anchor(`/api/renders/${report.id}/pdf`, "Abrir PDF para revisar páginas"));
        if (!artifact.requires_new_draft) {
          const visual = form("Registrar inspección visual de este PDF", "Registrar revisión visual", async d => { await api(`renders/${report.id}/visual-review`, { inspected: d.has("inspected"), page_count: Number(d.get("pages")), notes: String(d.get("notes")) }); await refresh("Inspección visual registrada para esta versión exacta de PDF."); });
          field(visual, "pages", "Cantidad de páginas que revisaste", "text", true); field(visual, "notes", "Observaciones de diseño y legibilidad", "textarea"); checkbox(visual, "inspected", "Abrí este PDF y revisé todas sus páginas.", true); checked.append(visual);
        }
      } else if (report.code) checked.append(el("p", report.code));
      artifactPanel.append(checked);
    }
    panel.append(artifactPanel);
  }
  return panel;
}
async function scheduleView() {
  const root = activeRoot;
  const sourceStatus = await api<{ admitted: { id: string; name?: string; schedulable?: boolean; state?: string }[] }>("sources");
  const panel = el("section"), scheduler = form("Configurar búsqueda local periódica", "Guardar programación", async d => {
    await api("schedules", { sources: d.getAll("source").map(String), keywords: String(d.get("keywords")).split(",").map(s => s.trim()).filter(Boolean), frequency_hours: Number(d.get("frequency")), enabled: d.has("enabled") });
    if (!panel.isConnected) return;
    await search(); if (root.isConnected) status.textContent = "Programación guardada con la frecuencia y activación elegidas.";
  });
  field(scheduler, "keywords", "Términos de la búsqueda periódica", "text", true, developmentKeywords.join(", "));
  select(scheduler, "frequency", "Frecuencia que eliges", [["", "Elige una frecuencia"], ["6", "Cada 6 horas"], ["12", "Cada 12 horas"], ["24", "Cada 24 horas"]]).required = true;
  for (const source of sourceStatus.admitted.filter(source => source.schedulable !== false)) { const cb = checkbox(scheduler, "source", source.name ?? source.id); cb.value = source.id; cb.checked = true; }
  checkbox(scheduler, "enabled", "Activar esta búsqueda periódica.");
  panel.append(disclosure("Programar búsquedas locales (desactivado inicialmente)", el("p", "Para buscar también con la aplicación cerrada, instala la tarea opcional de Windows según la sección «Programación local» del manual. Al reanudar, los intervalos perdidos se agrupan en una consulta por búsqueda."), scheduler));
  for (const s of await api<Schedule[]>("schedules")) {
    const row = el("section"); row.append(el("p", `${s.enabled ? "Activada" : "Desactivada"}: cada ${s.frequency_hours} horas, ${s.keywords.join(", ")}. Próxima: ${displayTime(s.next_due_at)}. Intervalos perdidos: ${s.missed_intervals}. Último resultado: ${s.last_outcome ?? "Sin ejecutar"}.`),
      button(s.enabled ? "Desactivar búsqueda periódica" : "Activar frecuencia guardada", async () => { await api("schedules", { ...s, enabled: !s.enabled }); if (!panel.isConnected) return; await search(); if (root.isConnected) status.textContent = "Estado de programación actualizado."; })); panel.append(row);
  }
  return panel;
}
async function outcomeView() {
  const root = activeRoot;
  root.replaceChildren(el("p", "Aquí verás las respuestas y entrevistas de tus postulaciones enviadas."));
  const output = el("div"), f = form("Elegir ventana del informe", "Actualizar informe", async d => { await render(Number(d.get("maturity")), String(d.get("from")), String(d.get("to"))); });
  field(f, "from", "Envíos desde (hora de Bogotá, opcional)", "datetime-local"); field(f, "to", "Envíos hasta (hora de Bogotá, opcional)", "datetime-local");
  field(f, "maturity", "Días para considerar reciente un envío", "text", true, "14"); root.append(f, output);
  async function render(days: number, from = "", to = "") {
    const query = new URLSearchParams({ maturity_days: String(days), analytics: "1" }); if (from) query.set("from", new Date(from + "-05:00").toISOString()); if (to) query.set("to", new Date(to + "-05:00").toISOString());
    const report = await api<{ counts: Record<string, number>; as_of: string; maturity_days: number; response_rate: { numerator: number; denominator: number; percent: number | null }; pending_recent: number; submitted: unknown[]; analytics: ReturnType<typeof applicationAnalytics> }>(`outcomes?${query}`);
    const names: Record<string, string> = { discovered: "Vacantes guardadas", reviewed: "Evaluaciones valoradas", saved: "Postulaciones guardadas", preparing: "En preparación", submitted: "Enviadas en el periodo", replied: "Con respuesta registrada", interviewed: "Postulaciones con entrevista", interview_rounds: "Rondas de entrevista", offered: "Con oferta", rejected: "Con rechazo registrado" };
    const table = el("table"), caption = el("caption", "Estado y resultados registrados"); table.append(caption);
    const body = el("tbody"); for (const [key, value] of Object.entries(report.counts)) { const row = el("tr"), heading = el("th", names[key] ?? key); heading.scope = "row"; row.append(heading, el("td", String(value))); body.append(row); } table.append(body);
    output.replaceChildren(el("h2", "Resultados registrados"), el("p", `Observados hasta ${displayTime(report.as_of)}. Cohorte de envíos: ${from || "sin inicio limitado"} a ${to || "la fecha de observación"}. Ventana elegida: ${report.maturity_days} días.`), table,
      el("p", `Respuestas: ${report.response_rate.numerator}/${report.response_rate.denominator}${report.response_rate.percent === null ? ". Muestra sin envíos registrados." : ` (${report.response_rate.percent.toFixed(1)}%).`}`),
      el("p", `Envíos recientes pendientes: ${report.pending_recent}. El silencio no se interpreta como rechazo.`),
      el("p", "Las vacantes y preparaciones son conteos actuales. Selecciona los documentos que realmente usaste al registrar un envío."),
      disclosure("Detalle de la muestra", jsonView(report.submitted)), button("Exportar informe JSON", () => download("outcomes.json", JSON.stringify(report, null, 2))), anchor("/api/report?format=html", "Abrir informe HTML local"));
    const analytics = analyticsView(report.analytics, month => { void show("market", true, { marketGapMonth: month }); }, () => { void show("applications"); });
    if (!report.counts.submitted) {
      const details = disclosure("Ver conteos, informe semanal y exportaciones", ...Array.from(output.childNodes), analytics);
      output.replaceChildren(el("h2", from || to ? "Sin envíos en estas fechas" : "Aún no hay envíos registrados"),
        el("p", from || to ? "Prueba con otras fechas o borra ambos campos y actualiza el informe." : "Cuando envíes una candidatura fuera de la app, registra el envío en Postulaciones."),
        button("Ir a Postulaciones", () => show("applications")), details);
      if (!from && !to && f.parentElement === root) {
        const filters = disclosure("Filtrar por fechas y antigüedad", f);
        root.insertBefore(filters, output);
      }
    } else output.append(analytics);
    const quality = await api<{ labeled_evaluations: number; unknown_labels: number; recommended_false_positive_rate: { numerator: number; denominator: number }; missing_fact_rate: { numerator: number; denominator: number }; duplicate_decisions: unknown; sources: unknown[] }>("quality");
    output.append(disclosure("Calidad de las recomendaciones y fuentes", el("p", `Evaluaciones valoradas por ti: ${quality.labeled_evaluations}; sin juicio confirmado: ${quality.unknown_labels}. Recomendaciones que marcaste como no relevantes: ${quality.recommended_false_positive_rate.numerator}/${quality.recommended_false_positive_rate.denominator}. Requisitos con información desconocida o contradictoria: ${quality.missing_fact_rate.numerator}/${quality.missing_fact_rate.denominator}.`), el("p", "Estas valoraciones describen tu utilidad percibida. No son una medida de precisión independiente ni de probabilidad de contratación. Los requisitos usan la última evaluación guardada de cada vacante, que puede necesitar actualización."), jsonView({ duplicates: quality.duplicate_decisions, sources: quality.sources }), button("Exportar informe de calidad", () => download("quality.json", JSON.stringify(quality, null, 2)))));
  }
  await render(14);
}
function digestPanel(digest: DailyDigest) {
  const panel = el("section");
  panel.append(el("h2", "Resumen diario"), el("p", digest.day + " · Hora de Bogotá", "muted"));
  const groups = [
    ["Vacantes nuevas guardadas hoy", digest.newJobs],
    ["Cierres en los próximos 7 días", digest.closing],
    ["Seguimientos vencidos", digest.overdue],
  ] as const;
  for (const [caption, jobs] of groups) {
    if (!jobs.length) { panel.append(el("p", caption + " (0)")); continue; }
    const list = el("ul");
    for (const job of jobs) {
      const row = el("li");
      row.append(button(job.title, () => show("jobs", true, { jobId: job.id })),
        el("span", " · " + ("action" in job ? job.action + " · " : "") + displayTime(job.at)));
      list.append(row);
    }
    panel.append(disclosure(caption + " (" + jobs.length + ")", list));
  }
  panel.append(el("h3", "Última consulta de cada fuente hoy"));
  if (digest.running) panel.append(el("p", "Búsqueda en curso."));
  if (digest.interrupted) panel.append(el("p", "Búsquedas interrumpidas hoy: " + digest.interrupted));
  if (!digest.sources.length) panel.append(el("p", "Aún no hay resultados de consultas de fuentes hoy."));
  for (const source of digest.sources) {
    panel.append(el("p", source.source + " · " + (searchStatusLabels[source.status] ?? source.status) +
      (source.cached && source.status !== "cached" ? " (caché)" : "") + " · " + displayTime(source.at)));
  }
  return panel;
}
async function today() {
  const root = activeRoot;
  const { items, digest, networking_reminders } = await api<{ items: TodayItem[]; digest: DailyDigest; networking_reminders: NetworkingReminder[] }>("today");
  if (!root.isConnected) return;
  root.replaceChildren(digestPanel(digest));
  const reminders = el("section");
  reminders.append(el("h2", "Seguimientos de networking"));
  const upcoming = el("ul");
  for (const reminder of networking_reminders) {
    const row = el("li");
    row.append(button(`Abrir contacto · ${reminder.name}`, () => show("networking", false, { networkingContactId: reminder.id })),
      ` · ${reminder.company} · ${reminder.overdue ? "Vencido" : "Próximo"} · ${displayTime(reminder.reminder_at)} (Bogotá) · ${reminder.next_step}`);
    upcoming.append(row);
  }
  reminders.append(upcoming.children.length ? upcoming : el("p", "Sin seguimientos vencidos o previstos en los próximos siete días."));
  root.append(reminders);
  if (!items.length) {
    root.append(el("h2", "Sin oportunidades pendientes"), el("p", "Busca o guarda una vacante para revisarla aquí."),
      button("Buscar oportunidades", () => show("search")), button("Ver vacantes", () => show("jobs")));
    return;
  }
  root.append(el("p", "Hasta cinco vacantes guardadas para revisar hoy. Las que cumplen tus requisitos revisados aparecen primero."));
  for (const item of items) {
    const card = el("article", undefined, "application");
    card.append(badge(item.recommended ? "Recomendada" : "Por verificar", item.recommended ? "recommended" : "needs_information"),
      el("h2", item.title), el("p", item.company ?? "Empresa sin indicar"), el("p", item.reasons.join(" ")));
    for (const [caption, values, empty] of [
      ["Requisitos sustentados", item.supported, "Aún sin requisitos sustentados en una evaluación vigente."],
      ["Por confirmar", item.pending, "Sin pendientes en la revisión actual."],
    ] as const) {
      card.append(el("h3", caption));
      if (values.length) {
        const list = el("ul");
        for (const value of values) list.append(el("li", value));
        card.append(list);
      } else card.append(el("p", empty));
    }
    card.append(matchingPanel(item.match, item.disposition, async value => {
      await api(`jobs/${item.id}/match-disposition`, { disposition: value });
      if (card.isConnected) await today();
    }));
    card.append(el("p", item.deadline ? "Cierre: " + displayTime(item.deadline) + " (Bogotá)." : "Cierre sin fecha publicada."),
      button("Revisar vacante", () => show("jobs", true, { jobId: item.id })));
    root.append(card);
  }
}

async function show(view: string, focusHeading = true, context: { marketGapMonth?: string; networkingVacancyId?: string; networkingContactId?: string; returnJob?: string; jobId?: string; jobMessage?: string } = {}) {
  // Each navigation owns its content. A pending render can only update its detached view.
  const root = activeRoot.cloneNode(false) as HTMLElement;
  activeRoot.replaceWith(root);
  activeRoot = root;
  const views: Record<string, [string, () => void | Promise<void>]> = { jobs: ["Vacantes", jobs], search: ["Buscar oportunidades", search], market: ["Mercado", () => marketView(root, marketApi, id => show("jobs", true, { jobId: id }), context.marketGapMonth)], profile: ["Mi perfil", () => profile(context.returnJob)], applications: ["Postulaciones", applications], outcomes: ["Resultados", outcomeView], tools: ["Importar y respaldar", tools] };
  views.networking = ["Networking", () => networkingView(root, api, context.networkingVacancyId, context.networkingContactId)];
  views.today = ["Hoy", today];
  const selected = views[view] ?? views.jobs!; title.textContent = selected[0]; document.title = `${selected[0]} | Mi búsqueda laboral`;
  document.querySelectorAll<HTMLButtonElement>("nav [data-view]").forEach(b => { if (b.dataset.view === view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  pageActions.replaceChildren();
  root.dataset.view = view; status.textContent = ""; root.setAttribute("aria-busy", "true");
  try {
    await selected[1]();
    if (!root.isConnected) return;
    if (context.jobId) await jobDetail(context.jobId, context.jobMessage);
    else if (focusHeading) title.focus();
  } catch (error) {
    if (root.isConnected) throw error;
  } finally {
    root.removeAttribute("aria-busy");
  }
}
document.querySelectorAll<HTMLButtonElement>("nav [data-view]").forEach(b => b.addEventListener("click", () => {
  if (mobileNavigation.matches) moreNavigation.open = false;
  const pending = show(b.dataset.view!);
  const root = activeRoot;
  void pending.catch(error => {
    if (root.isConnected) status.textContent = error instanceof Error ? error.message : "No se pudo abrir la vista.";
  });
}));
void show("jobs", false).catch(error => { status.textContent = error.message; });

startDesktopRadar(() => api("job-alerts"));
