import { action, displayTime, disclosure, el, marketError } from "./elements";
import { marketCategories, marketSource, type EditableMarketSettings, type MarketApi, type MarketCategory, type MarketFilters, type MarketRanking, type MarketRow, type MarketRun, type MarketSettings } from "./market-api";
import { marketSettingsView } from "./market-settings";

const monthFormat = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });
const numberFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const showMonth = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));
const showPercent = (value: number | null) => value === null ? "—" : `${numberFormat.format(value)} %`;

function filterControl(id: string, label: string, control: HTMLElement) {
  const wrapper = el("div", undefined, "field"), title = el("label", label);
  title.htmlFor = control.id = id;
  wrapper.append(title, control);
  return wrapper;
}

function option(value: string, text: string) {
  const item = el("option", text);
  item.value = value;
  return item;
}

function table(caption: string, headings: string[]) {
  const wrapper = el("div", undefined, "market-table-scroll"), node = el("table"), body = el("tbody");
  const label = el("caption", caption), head = el("thead"), row = el("tr");
  label.id = `market-table-${crypto.randomUUID()}`;
  const hint = el("span", "Desplaza la tabla para ver todas las columnas.", "market-table-hint");
  hint.id = `${label.id}-hint`;
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "region");
  wrapper.setAttribute("aria-labelledby", label.id);
  wrapper.setAttribute("aria-describedby", hint.id);
  for (const heading of headings) {
    const cell = el("th", heading);
    cell.scope = "col";
    row.append(cell);
  }
  head.append(row);
  node.append(label, head, body);
  wrapper.append(node);
  const container = el("div", undefined, "market-table");
  container.append(hint, wrapper);
  return { wrapper: container, body };
}

function rankChange(row: MarketRow) {
  if (row.previous_rank === null) return "Entrada al top";
  if (row.previous_rank > 10) return "Entrada al top";
  const previous = row.previous_demand_rank ?? row.previous_rank;
  const change = previous - (row.demand_rank ?? previous);
  if (change === 0) return "Sin cambio";
  return change > 0 ? `Sube ${change}` : `Baja ${-change}`;
}

function rankingTable(ranking: MarketRanking, openSkill: (row: MarketRow) => void) {
  const { rows, exits, previous_total, category } = ranking;
  const compare = Boolean(previous_total), showProfile = ranking.profile_available !== false;
  const profileHeading = showProfile ? ["En tu perfil"] : [];
  const current = table(`Top 10 · ${marketCategories[category]}`, ["Habilidad", "Puesto", "Ofertas", "% de ofertas", ...(compare ? ["Cambio de puesto"] : []), ...profileHeading]);
  current.wrapper.classList.add("market-ranking-table");
  const skillCell = (row: MarketRow) => {
    const skill = action(row.label, () => openSkill(row));
    skill.className = "market-skill";
    skill.setAttribute("aria-haspopup", "dialog");
    const cell = el("th");
    cell.scope = "row";
    cell.append(skill);
    return cell;
  };
  for (const row of rows) {
    const entry = el("tr");
    const share = el("td", showPercent(row.percent), "market-share");
    const bar = el("span");
    bar.setAttribute("aria-hidden", "true");
    bar.style.setProperty("--share", `${row.percent}%`);
    if (ranking.total > 1) share.append(bar);
    entry.append(skillCell(row), el("td", String(row.demand_rank)), el("td", String(row.count)), share);
    if (compare) entry.append(el("td", rankChange(row)));
    if (showProfile) entry.append(el("td", row.in_profile ? "Sí" : "No"));
    current.body.append(entry);
  }
  const former = table("Habilidades que salieron del top", ["Habilidad", "Puesto anterior", "Puesto actual", "Ofertas", "% de ofertas", ...profileHeading]);
  for (const row of exits) {
    const entry = el("tr");
    entry.append(skillCell(row), ...[row.previous_demand_rank ?? "—", row.demand_rank ?? "—", row.count, showPercent(row.percent)].map(value => el("td", String(value))));
    if (showProfile) entry.append(el("td", row.in_profile ? "Sí" : "No"));
    former.body.append(entry);
  }
  return { current: current.wrapper, former: former.wrapper };
}

export function marketView(root: HTMLElement, api: MarketApi, openJob: (id: string) => Promise<void>, gapMonth?: string) {
  const page = el("div", undefined, "market-view");
  const toolbar = el("div", undefined, "market-toolbar");
  const description = el("p", "Usa las vacantes guardadas y las copias de consultas anteriores, o autoriza una consulta a fuentes públicas para esta actualización.", "muted");
  const runStatus = el("p", undefined, "market-message muted");
  runStatus.setAttribute("role", "status");
  const runDetails = el("div");
  const panel = el("section", undefined, "market-panel");
  const heading = el("h2", "Ranking de habilidades");
  heading.tabIndex = -1;
  const filters = el("div", undefined, "market-filters");
  const searchPicker = el("select"), monthPicker = el("select"), missing = el("input");
  const missingField = filterControl("market-missing", "No figura en mi perfil", missing);
  missingField.className = "check market-missing";
  missing.type = "checkbox";
  const categories = el("fieldset", undefined, "market-categories");
  categories.append(el("legend", "Categoría de habilidades"));
  for (const [key, label] of Object.entries(marketCategories)) {
    const input = el("input"), caption = el("label", label);
    input.type = "radio";
    input.name = "market-category";
    input.value = key;
    input.id = `market-category-${key}`;
    input.checked = key === "technical";
    caption.htmlFor = input.id;
    categories.append(input, caption);
    input.addEventListener("change", () => { selected.category = key as MarketCategory; void loadRanking(); });
  }
  const filterPanel = disclosure("Cambiar búsqueda, mes o perfil", filters);
  filterPanel.className = "market-filter-panel";
  const rankingControls = el("div", undefined, "market-ranking-controls");
  rankingControls.append(categories, filterPanel);
  filters.append(filterControl("market-search", "Búsqueda", searchPicker), filterControl("market-month", "Mes", monthPicker), missingField);
  const results = el("div"), rankingStatus = el("p", undefined, "market-message muted");
  rankingStatus.setAttribute("role", "status");
  const settingsPanel = disclosure("Configurar búsquedas y actualización diaria");
  settingsPanel.className = "market-settings";
  const settingsContent = el("div", undefined, "market-settings-content");
  settingsPanel.append(settingsContent);
  const selected: MarketFilters = { searchId: "all", category: "technical", missing: !!gapMonth };
  if (gapMonth) selected.month = gapMonth;
  missing.checked = selected.missing;
  let request = 0;
  let settings: MarketSettings | undefined;

  searchPicker.addEventListener("change", () => { selected.searchId = searchPicker.value; void loadRanking(); });
  monthPicker.addEventListener("change", () => { selected.month = monthPicker.value; void loadRanking(); });
  missing.addEventListener("change", () => { selected.missing = missing.checked; void loadRanking(); });

  const refresh = action("Actualizar con datos guardados", () => { void refreshMarket(false); });
  const refreshOnline = action("Actualizar y consultar fuentes públicas", () => { void refreshMarket(true); });
  refresh.className = "primary";
  refresh.setAttribute("aria-describedby", "market-refresh-description");
  refreshOnline.setAttribute("aria-describedby", "market-refresh-description");
  refresh.disabled = true;
  refreshOnline.disabled = true;
  description.id = "market-refresh-description";
  const refreshActions = el("div", undefined, "detail-actions");
  refreshActions.append(refresh, refreshOnline);
  toolbar.append(description, refreshActions);
  panel.append(heading, rankingControls, rankingStatus, results);
  page.append(toolbar, runStatus, panel, runDetails, settingsPanel);
  root.replaceChildren(page);
  filters.hidden = true;
  void loadSettings();

  async function loadSettings() {
    settingsContent.replaceChildren(el("p", "Cargando configuración…", "muted"));
    if (!settings) rankingStatus.textContent = "Cargando búsquedas…";
    try {
      const data = await api.settings();
      if (!page.isConnected) return;
      showSettings(data);
      await loadRanking();
    } catch (error) {
      const message = marketError(error, "No se pudo cargar la configuración de Mercado.");
      rankingStatus.textContent = message;
      results.replaceChildren(action("Reintentar la carga de Mercado", () => { heading.focus(); void loadSettings(); }));
      settingsContent.replaceChildren(el("p", message, "notice"));
    }
  }

  function showSettings(data: MarketSettings, renderEditor = true) {
    settings = data;
    refresh.disabled = !data.searches.some(search => search.enabled);
    refreshOnline.disabled = !data.searches.some(search => search.enabled && search.sources.length);
    runStatus.textContent = data.last_run ? runSummary(data.last_run) : "Aún no hay una actualización registrada.";
    const { sources = [], warnings = [] } = data.last_run ?? {};
    runDetails.replaceChildren();
    if (sources.length || warnings.length) {
      const list = el("ul");
      for (const source of sources) {
        const cache = source.from_cache ? " · desde caché local" : "";
        const count = source.status === "success" ? ` · ${source.count === 1 ? "1 oferta" : `${source.count} ofertas`}` : "";
        const next = source.next_allowed_at ? ` · próxima consulta permitida: ${displayTime(source.next_allowed_at)}` : "";
        list.append(el("li", `${marketSource(source.source)}: ${sourceStatus[source.status] ?? source.status}${count}${cache}${next}.`));
      }
      for (const warning of warnings) list.append(el("li", warning));
      runDetails.append(disclosure("Fuentes y alcance de la última actualización", list));
    }
    if (selected.searchId !== "all" && !data.searches.some(search => search.id === selected.searchId)) selected.searchId = "all";
    searchPicker.replaceChildren(option("all", "Todas las búsquedas activas"), ...data.searches.map(search => {
      const tag = search.archived_at ? ` (archivada: ${displayTime(search.archived_at)})` : search.enabled ? "" : " (desactivada)";
      return option(search.id, `${search.name}${tag}`);
    }));
    searchPicker.value = selected.searchId;
    filters.hidden = !data.searches.length;
    if (renderEditor) marketSettingsView(settingsContent, data, saveAndReload);
  }

  async function saveAndReload(next: EditableMarketSettings) {
    const saved = await api.saveSettings(next);
    if (!page.isConnected) return;
    const revised = next.searches.some(search => search.id === selected.searchId)
      ? saved.searches.find(search => !search.archived_at && search.previous_search_id === selected.searchId)
      : undefined;
    if (revised) selected.searchId = revised.id;
    showSettings(saved, false);
    marketSettingsView(settingsContent, saved, saveAndReload, "Configuración guardada.");
    await loadRanking();
  }

  async function loadRanking() {
    const active = ++request;
    results.replaceChildren();
    if (!settings?.searches.length) {
      rankingStatus.textContent = "Añade una búsqueda en la configuración para consultar el ranking.";
      return;
    }
    rankingStatus.textContent = "Cargando ranking…";
    if (!monthPicker.options.length) monthPicker.append(option("", "Mes actual"));
    results.setAttribute("aria-busy", "true");
    try {
      const ranking = await api.ranking(selected);
      if (active !== request || !page.isConnected) return;
      selected.month = ranking.month;
      const months = [...new Set([ranking.month, ...ranking.months])].sort((a, b) => a.localeCompare(b)).reverse();
      monthPicker.replaceChildren(...months.map(month => option(month, showMonth(month))));
      monthPicker.value = ranking.month;
      const scope = searchPicker.selectedOptions[0]?.textContent ?? "";
      const sample = `${ranking.total} ${ranking.total === 1 ? "oferta" : "ofertas"}`;
      rankingStatus.replaceChildren(el("strong", ranking.total ? `Muestra: ${sample}` : `Sin datos: ${sample}`));
      if (ranking.partial) {
        rankingStatus.append(el("span", "Cobertura parcial: los porcentajes describen solo esta muestra.", "market-coverage"));
      }
      rankingStatus.append(el("span", `${showMonth(ranking.month)} · ${scope}`, "market-scope"));
      if (ranking.profile_available === false) {
        missing.disabled = true;
        missingField.querySelector("label")!.textContent = "No figura en mi perfil (requiere un perfil aprobado)";
      } else {
        missing.disabled = false;
        missingField.querySelector("label")!.textContent = "No figura en mi perfil";
      }
      if (!ranking.total) return;
      const limitations = [ranking.previous_total ? "" : "Sin datos del mes anterior", ranking.profile_available === false ? "Sin perfil aprobado" : ""].filter(Boolean);
      if (limitations.length) rankingStatus.querySelector(".market-scope")!.append(` · ${limitations.join(" · ")}`);
      const evidenceFilters = { ...selected };
      const tables = rankingTable(ranking, row => openEvidence(page, api, evidenceFilters, ranking.month, row, heading, openJob));
      if (ranking.rows.length) {
        results.append(tables.current);
        if (selected.missing && ranking.profile_available) results.append(el("p", "El filtro conserva el puesto y el porcentaje del ranking completo.", "muted"));
      }
      else if (ranking.total) results.append(el("p", selected.missing && ranking.profile_available !== false ? "No hay habilidades ausentes de tu perfil en el top de esta categoría." : "No hay habilidades para mostrar con estos filtros.", "market-empty muted"));
      if (ranking.previous_total && ranking.exits.length) results.append(tables.former);
      const comparison = ranking.previous_total ? `${ranking.previous_total} ofertas en la muestra del mes anterior.` : "Sin muestra del mes anterior para comparar.";
      const notes = [comparison, "Cada oferta cuenta una vez por habilidad. Una mención no implica que sea obligatoria."];
      if (ranking.rows.some((row, index, rows) => row.count === rows[index - 1]?.count)) notes.push("Las habilidades con el mismo número de ofertas comparten puesto.");
      if (ranking.partial) notes.push("La carga inicial y el mes en curso tienen cobertura parcial.");
      if (ranking.coverage?.first_seen) notes.push(`Ofertas fechadas por primer hallazgo: ${ranking.coverage.first_seen}.`);
      results.append(disclosure("Cómo leer esta muestra", el("p", notes.join(" "), "muted")));
    } catch (error) {
      if (active !== request || !page.isConnected) return;
      rankingStatus.textContent = marketError(error, "No se pudo cargar el ranking.");
      results.replaceChildren(action("Reintentar el ranking", () => { heading.focus(); void loadRanking(); }));
    } finally {
      if (active === request) results.removeAttribute("aria-busy");
    }
  }

  async function refreshMarket(network: boolean) {
    if (refresh.getAttribute("aria-disabled") === "true") return;
    refresh.setAttribute("aria-disabled", "true");
    refreshOnline.setAttribute("aria-disabled", "true");
    runStatus.textContent = network ? "Consultando fuentes públicas para las búsquedas activas…" : "Actualizando con datos guardados…";
    try {
      const run = await api.refresh(network);
      const saved = await api.settings();
      if (!page.isConnected) return;
      showSettings({ ...saved, last_run: saved.last_run ?? run }, false);
      await loadRanking();
    } catch (error) {
      runStatus.textContent = marketError(error, "No se pudo actualizar Mercado.");
    } finally {
      refresh.removeAttribute("aria-disabled");
      refreshOnline.removeAttribute("aria-disabled");
    }
  }
}

const runStates: Record<MarketRun["status"], string> = {
  running: "en curso", success: "completada", partial: "parcial", scarce: "completada con una muestra limitada", failed: "fallida", interrupted: "interrumpida",
};
const sourceStatus: Record<string, string> = {
  success: "consultada", success_empty: "sin resultados", failed: "falló", deferred_quota: "aplazada por límite de consultas",
  blocked: "bloqueada", requires_user_action: "requiere intervención", canceled: "cancelada",
};

function runSummary(run: MarketRun) {
  return `Última actualización (${run.trigger === "daily" ? "diaria" : "manual"}): ${displayTime(run.finished_at ?? run.started_at)} · ${runStates[run.status]}.`;
}

function openEvidence(page: HTMLElement, api: MarketApi, filters: MarketFilters, month: string, skill: MarketRow, fallbackFocus: HTMLElement, openJob: (id: string) => Promise<void>) {
  const dialog = el("dialog", undefined, "market-dialog");
  const heading = el("h2", skill.label), content = el("div"), status = el("p", undefined, "market-message muted");
  heading.id = "market-evidence-title";
  heading.tabIndex = -1;
  heading.autofocus = true;
  dialog.setAttribute("aria-labelledby", heading.id);
  status.setAttribute("role", "status");
  const close = action("Cerrar detalle", () => dialog.close());
  const header = el("header", undefined, "market-dialog-header");
  header.append(heading, close);
  dialog.append(header, status, content);
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (document.activeElement === document.body && fallbackFocus.isConnected) fallbackFocus.focus();
  }, { once: true });
  page.append(dialog);
  dialog.showModal();
  void load();

  async function load() {
    status.textContent = "Cargando historial y ofertas…";
    content.replaceChildren();
    try {
      const record = await api.evidence(filters, skill.skill);
      if (!dialog.open) return;
      status.textContent = "";
      const history = table("Historial mensual", ["Mes", "Ofertas con la habilidad", "Total de ofertas", "% de ofertas", "Puesto"]);
      for (const item of record.history.toSorted((a, b) => b.month.localeCompare(a.month))) {
        const row = el("tr"), month = el("th", showMonth(item.month));
        month.scope = "row";
        row.append(month, ...[item.count, item.total, item.total ? showPercent(item.percent) : "—", item.demand_rank ?? "—"].map(value => el("td", String(value))));
        history.body.append(row);
      }
      content.append(record.history.length ? history.wrapper : el("p", "No hay historial mensual para esta habilidad."));
      content.append(el("h3", `Ofertas con evidencia · ${showMonth(month)}`));
      if (!record.jobs.length) content.append(el("p", "No hay frases de respaldo disponibles para esta habilidad en el mes seleccionado.", "muted"));
      for (const job of record.jobs) {
        const item = el("article", undefined, "market-evidence"), quote = el("blockquote", job.excerpt || job.phrase);
        const link = action("Abrir vacante", () => {
          dialog.close();
          void openJob(job.id).catch(error => {
            const status = document.querySelector("#status");
            if (status) status.textContent = marketError(error, "No se pudo abrir la vacante.");
          });
        });
        link.setAttribute("aria-label", `Abrir vacante: ${job.title}`);
        if (job.language) quote.lang = job.language;
        item.append(el("h4", job.title), el("p", job.company ?? "Empresa sin indicar", "muted"));
        const source = job.attribution || (job.source && marketSource(job.source));
        if (source) item.append(el("p", `Fuente: ${source}`, "muted"));
        item.append(quote, link);
        content.append(item);
      }
    } catch (error) {
      if (!dialog.open) return;
      status.textContent = marketError(error, "No se pudo cargar el detalle de la habilidad.");
      content.append(action("Reintentar el detalle", () => { heading.focus(); void load(); }));
    }
  }
}

export function jobSkillsView(api: MarketApi, jobId: string, language: string) {
  const section = el("section", undefined, "job-market-skills");
  const contents = el("div"), status = el("p", undefined, "market-message muted");
  status.setAttribute("role", "status");
  const details = disclosure("Ver habilidades y frases de respaldo", status, contents);
  section.append(el("h3", "Habilidades en la vacante"), details);
  function onToggle() {
    if (!details.open) return;
    details.removeEventListener("toggle", onToggle);
    void load();
  }
  details.addEventListener("toggle", onToggle);
  return section;

  async function load() {
    status.textContent = "Cargando habilidades…";
    contents.replaceChildren();
    try {
      const { items, month, date_basis } = await api.jobSkills(jobId);
      status.textContent = items.length ? "" : "No hay habilidades detectadas para esta publicación.";
      if (month && date_basis) contents.append(el("p", date_basis === "first_seen" ? `Mes en Mercado: ${showMonth(month)}. Se usa el primer hallazgo porque no hay fecha de publicación conocida.` : `Mes en Mercado: ${showMonth(month)}, según la fecha de publicación.`, "muted"));
      for (const [category, label] of Object.entries(marketCategories)) {
        const matches = items.filter(item => item.category === category);
        if (!matches.length) continue;
        const list = el("dl", undefined, "market-job-skill-list");
        for (const skill of matches) {
          const name = el("dt", skill.label), phrase = el("dd", skill.excerpt || skill.phrase);
          phrase.lang = skill.language ?? language;
          const source = skill.attribution || (skill.source && marketSource(skill.source));
          if (source) {
            const attribution = el("span", `Fuente: ${source}`, "market-skill-source muted");
            attribution.lang = "es";
            phrase.append(attribution);
          }
          list.append(name, phrase);
        }
        contents.append(el("h4", label), list);
      }
    } catch (error) {
      status.textContent = marketError(error, "No se pudieron cargar las habilidades de esta vacante.");
      contents.append(action("Reintentar las habilidades", () => { details.querySelector("summary")?.focus(); void load(); }));
    }
  }
}
