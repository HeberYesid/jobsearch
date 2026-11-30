import { action, displayTime, disclosure, el, marketError } from "./elements";
import { marketModes, marketSeniorities, marketSource, type EditableMarketSettings, type MarketLocation, type MarketSearchDraft, type MarketSettings } from "./market-api";

export function marketSettingsView(container: HTMLElement, settings: MarketSettings, save: (next: EditableMarketSettings) => Promise<void>, message = "") {
  const form = el("form", undefined, "market-settings-form");
  form.setAttribute("aria-label", "Configurar búsquedas de Mercado");
  const instructions = el("p", "Si cambias las palabras clave, niveles, ubicaciones o fuentes, se archiva la versión anterior. Puedes consultar las versiones archivadas y las búsquedas desactivadas desde el selector del ranking.", "muted");
  const searches = el("div", undefined, "market-searches");
  const schedule = el("fieldset", undefined, "market-schedule");
  const daily = settingCheck("Actualizar Mercado cada día", settings.daily_enabled);
  const consent = settingCheck("Autorizo a la aplicación a consultar fuentes públicas cada día para las búsquedas activas.", false);
  consent.wrapper.hidden = true;
  daily.input.addEventListener("change", () => {
    const activating = daily.input.checked && (!settings.daily_enabled || !settings.network_enabled);
    consent.wrapper.hidden = !activating;
    consent.input.required = activating;
    if (!activating) consent.input.checked = false;
  });
  schedule.append(el("legend", "Actualización diaria"), daily.wrapper, el("p", "La actualización se ejecuta con la aplicación abierta. Puedes desactivarla en cualquier momento.", "muted"), consent.wrapper);
  if (settings.daily_enabled && settings.next_due_at) schedule.append(el("p", `Próxima actualización programada: ${displayTime(settings.next_due_at)}.`, "muted"));

  const readSearches: (() => MarketSearchDraft)[] = [];
  for (const search of settings.searches) if (!search.archived_at) addSearch(search);
  const add = action("Añadir búsqueda", () => addSearch({ name: "", keywords: [], enabled: true, seniorities: ["junior"], locations: [{ mode: "remote", region: "Colombia", allow_broader: true }], sources: settings.allowed_sources }).focus());
  const submit = el("button", "Guardar configuración");
  submit.type = "submit";
  const status = el("p", message, "market-message");
  status.setAttribute("role", "status");
  form.append(instructions, searches, add, schedule, submit, status);
  const history = el("ul", undefined, "market-change-list");
  const historyPanel = disclosure("Historial de cambios", settings.changes.length ? history : el("p", "Todavía no hay cambios registrados.", "muted"));
  for (const change of settings.changes.toSorted((a, b) => b.at.localeCompare(a.at))) {
    const entry = el("li"), time = el("time", displayTime(change.at));
    time.dateTime = change.at;
    entry.append(time, `: ${change.description}`);
    const changes = el("ul");
    const before = describeChange(change.before), after = describeChange(change.after);
    if (before) changes.append(el("li", `Antes: ${before}`));
    if (after) changes.append(el("li", `Después: ${after}`));
    if (changes.childElementCount) entry.append(changes);
    history.append(entry);
  }
  container.replaceChildren(form, historyPanel);
  if (message) submit.focus();

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (submit.getAttribute("aria-disabled") === "true") return;
    status.textContent = "Guardando configuración…";
    status.classList.remove("notice");
    submit.setAttribute("aria-disabled", "true");
    const next = {
      searches: readSearches.map(read => read()),
      daily_enabled: daily.input.checked,
      network_enabled: daily.input.checked && (settings.network_enabled || consent.input.checked),
    };
    searches.inert = true;
    schedule.disabled = true;
    add.disabled = true;
    void save(next).catch(error => {
      status.textContent = marketError(error, "No se pudo guardar la configuración.");
      status.classList.add("notice");
    }).finally(() => {
      submit.removeAttribute("aria-disabled");
      searches.inert = false;
      schedule.disabled = false;
      add.disabled = false;
    });
  });

  function addSearch(search: MarketSearchDraft) {
    const group = el("fieldset");
    group.append(el("legend", search.name || "Nueva búsqueda"));
    const name = textField(group, "Nombre de la búsqueda", search.name);
    name.required = true;
    name.maxLength = 200;
    const keywords = textField(group, "Palabras clave del cargo, separadas por comas", search.keywords.join(", "));
    keywords.required = true;
    const terms = () => keywords.value.split(",").map(term => term.trim()).filter(Boolean);
    name.addEventListener("input", () => name.setCustomValidity(name.value.trim() ? "" : "Escribe un nombre para la búsqueda."));
    keywords.addEventListener("input", () => {
      const values = terms();
      const error = values.length === 0 ? "Incluye al menos una palabra clave."
        : values.length > 30 || values.some(term => term.length > 200) ? "Escribe hasta 30 palabras clave de máximo 200 caracteres cada una." : "";
      keywords.setCustomValidity(error);
    });
    const seniorities = el("fieldset", undefined, "market-criteria");
    seniorities.append(el("legend", "Niveles de experiencia"));
    const seniorityChecks = (Object.keys(marketSeniorities) as (keyof typeof marketSeniorities)[]).map(level => {
      const check = settingCheck(marketSeniorities[level], search.seniorities.includes(level));
      seniorities.append(check.wrapper);
      return { level, check: check.input };
    });
    seniorities.append(el("p", "Si no eliges un nivel, no se filtra por experiencia.", "market-criteria-note muted"));
    const locationReaders = new Map<HTMLElement, () => MarketLocation>();
    group.append(seniorities, locationEditor(search.locations));
    const feeds = el("fieldset", undefined, "market-criteria");
    feeds.append(el("legend", "Fuentes públicas de recolección"));
    const sourceChecks = settings.allowed_sources.map(source => {
      const check = settingCheck(marketSource(source), search.sources.includes(source));
      feeds.append(check.wrapper);
      return { source, check: check.input };
    });
    group.append(feeds);
    const enabled = settingCheck("Búsqueda activa", search.enabled);
    group.append(enabled.wrapper);
    const read = (): MarketSearchDraft => ({
      ...(search.id ? { id: search.id } : {}), name: name.value.trim(), keywords: terms(),
      seniorities: seniorityChecks.filter(({ check }) => check.checked).map(({ level }) => level), locations: [...locationReaders.values()].map(readLocation => readLocation()),
      sources: sourceChecks.filter(({ check }) => check.checked).map(({ source }) => source), enabled: enabled.input.checked,
    });
    if (!search.id) group.append(action("Quitar búsqueda sin guardar", () => {
      readSearches.splice(readSearches.indexOf(read), 1);
      group.remove();
      add.focus();
    }));
    searches.append(group);
    readSearches.push(read);
    return name;

    function locationEditor(locations: MarketLocation[]) {
      const places = el("fieldset", undefined, "market-criteria");
      places.append(el("legend", "Modalidades y ubicaciones"));
      const addPlace = action("Añadir ubicación", () => addLocation({ mode: "remote", region: "", allow_broader: false }).focus());
      places.append(el("p", "Sin ubicaciones, no se filtra por modalidad o lugar.", "market-criteria-note muted"), addPlace);
      for (const place of locations) addLocation(place);
      return places;

      function addLocation(place: MarketLocation) {
        const entry = el("fieldset", undefined, "market-place"), mode = el("select");
        entry.append(el("legend", "Ubicación objetivo"));
        for (const [key, label] of Object.entries(marketModes)) {
          const option = el("option", label);
          option.value = key;
          mode.append(option);
        }
        mode.value = place.mode;
        settingField(entry, "Modalidad", mode);
        const region = textField(entry, "Ciudad, país o región", place.region);
        region.required = true;
        region.maxLength = 200;
        const broader = settingCheck("Incluir ofertas remotas de regiones más amplias", place.allow_broader);
        const showBroader = () => {
          const normalizedRegion = region.value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
          broader.wrapper.hidden = mode.value !== "remote" || normalizedRegion !== "colombia";
        };
        mode.addEventListener("change", showBroader);
        region.addEventListener("input", showBroader);
        showBroader();
        entry.append(broader.wrapper, action("Quitar esta ubicación", () => {
          entry.remove();
          locationReaders.delete(entry);
          addPlace.disabled = false;
          addPlace.focus();
        }));
        locationReaders.set(entry, () => ({ mode: mode.value as MarketLocation["mode"], region: region.value.trim(), allow_broader: !broader.wrapper.hidden && broader.input.checked }));
        places.insertBefore(entry, addPlace);
        addPlace.disabled = locationReaders.size >= 30;
        return mode;
      }
    }
  }
}

function textField(group: HTMLElement, text: string, value: string) {
  const input = el("input");
  input.value = value;
  settingField(group, text, input);
  return input;
}

function settingField(group: HTMLElement, text: string, input: HTMLInputElement | HTMLSelectElement) {
  const wrapper = el("div", undefined, "field"), label = el("label", text);
  input.id = `market-field-${crypto.randomUUID()}`;
  label.htmlFor = input.id;
  wrapper.append(label, input);
  group.append(wrapper);
}

function settingCheck(text: string, checked: boolean) {
  const wrapper = el("div", undefined, "check market-setting-check"), label = el("label", text), input = el("input");
  input.type = "checkbox";
  input.checked = checked;
  input.id = `market-setting-${crypto.randomUUID()}`;
  label.htmlFor = input.id;
  wrapper.append(input, label);
  return { wrapper, input };
}

function describeChange(value: MarketSettings["changes"][number]["before"]) {
  if (!value) return "";
  if (typeof value.daily_enabled === "boolean") return value.daily_enabled ? "Actualización diaria activada" : "Actualización diaria desactivada";
  if (!value.name) return "";
  const levels = value.seniorities?.map(level => marketSeniorities[level]).join(", ");
  const places = value.locations?.map(place => `${marketModes[place.mode]}: ${place.region}${place.allow_broader ? " y regiones más amplias" : ""}`).join("; ");
  return [value.name, value.enabled ? "Activa" : "Desactivada", levels, places, `Palabras clave: ${value.keywords?.join(", ") || "ninguna"}`, `Fuentes: ${value.sources?.map(marketSource).join(", ") || "ninguna"}`].filter(Boolean).join(" · ");
}
