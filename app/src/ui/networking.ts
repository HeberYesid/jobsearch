import { outreachKinds, referralStates, type NetworkingContact, type NetworkingOverview } from "../domain/networking";
import { action, disclosure, displayTime, el } from "./elements";
import { outreachDraft } from "./outreach-draft";
import type { HiringContactResult } from "../services/hiring-contacts";

type Api = <T>(path: string, body?: unknown) => Promise<T>;
const referrals = ["Sin gestionar", "Solicitado", "Ofrecido", "Confirmado", "Declinado"];

function field<T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
  parent: HTMLElement, caption: string, control: T, name: string, value: string,
) {
  const label = el("label", caption);
  control.name = name;
  control.value = value;
  label.append(control);
  parent.append(label);
  return control;
}

function input(form: HTMLElement, label: string, name: string, value = "", type = "text", max = 200) {
  const node = el("input");
  node.type = type;
  node.maxLength = max;
  return field(form, label, node, name, value);
}

function select(form: HTMLElement, label: string, name: string, options: [string, string][], value = "") {
  const node = el("select");
  for (const [key, caption] of options) node.add(new Option(caption, key));
  return field(form, label, node, name, value);
}

function submit(form: HTMLFormElement, caption: string, save: (data: Record<string, string>) => Promise<void>) {
  const button = el("button", caption), status = el("p");
  status.setAttribute("role", "status");
  form.append(button, status);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = "";
    try {
      await save(Object.fromEntries(new FormData(form)) as Record<string, string>);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "No se pudo guardar.";
    } finally {
      button.disabled = false;
    }
  });
}

function bogotaInput(iso: string) {
  return new Date(Date.parse(iso) - 5 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function contactForm(data: NetworkingOverview, persist: (values: Record<string, string>) => Promise<void>, contact?: NetworkingContact) {
  const form = el("form");
  input(form, "Nombre", "name", contact?.name, "text", 150).required = true;
  input(form, "Cargo", "role", contact?.role, "text", 150);
  input(form, "Perfil profesional (URL)", "profile_url", contact?.profile_url ?? "", "url", 4000);
  const source = el("div");
  source.append(el("p", "Para registrar a una persona descubierta, usa una página pública que permita la consulta y un fragmento que confirme su identidad y empresa."));
  input(source, "Enlace de la fuente pública", "source_url", contact?.public_source?.url ?? "", "url", 4000);
  field(source, "Fragmento de la fuente pública", el("textarea"), "source_excerpt", contact?.public_source?.excerpt ?? "").maxLength = 1000;
  form.append(disclosure("Procedencia del contacto", source));
  const vacancy = select(form, "Vacante", "vacancy_id", [["", "Solo empresa"],
    ...data.vacancies.map(j => [j.id, [j.company, j.title].filter(Boolean).join(" · ")] as [string, string])],
    contact ? contact.vacancy_id ?? "" : data.scope?.id);
  const company = input(form, "Empresa", "company", contact?.company ?? data.scope?.company ?? "");
  const application = select(form, "Postulación", "application_id", []);
  const syncLinks = (selected = "") => {
    const job = data.vacancies.find(j => j.id === vacancy.value);
    if (job?.company) company.value = job.company;
    company.readOnly = !!job?.company;
    company.required = !job?.company;
    application.replaceChildren(new Option("Sin postulación", ""));
    for (const row of data.applications.filter(a => a.vacancy_id === vacancy.value)) {
      application.add(new Option(`${row.stage} · ${row.id.slice(0, 8)}`, row.id));
    }
    application.value = selected || "";
    application.disabled = application.options.length === 1;
  };
  syncLinks(contact?.application_id ?? "");
  vacancy.addEventListener("change", () => syncLinks());
  select(form, "Estado del referido", "referral", referralStates.map((key, i) => [key, referrals[i]!]), contact?.referral ?? "none");
  input(form, "Siguiente paso", "next_step", contact?.next_step, "text", 500);
  input(form, "Recordatorio (hora de Bogotá)", "reminder_at", contact?.reminder_at ? bogotaInput(contact.reminder_at) : "", "datetime-local");
  submit(form, contact ? "Guardar cambios" : "Guardar contacto", values => persist({
    ...values,
    ...(contact ? { id: contact.id } : {}),
    reminder_at: values.reminder_at ? `${values.reminder_at}-05:00` : "",
  }));
  return form;
}

function external(caption: string, href: string) {
  const link = el("a", caption);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function searchLinks(company: string) {
  const links = el("ul");
  for (const [caption, terms] of [
    ["Buscar la página de equipo o carreras", "(equipo OR team OR careers OR talento)"],
    ["Buscar perfiles públicos de reclutamiento", "site:linkedin.com/in (recruiter OR reclutamiento)"],
    ["Buscar perfiles públicos de empleados", "site:linkedin.com/in (employee OR trabaja)"],
  ] as const) {
    const query = new URLSearchParams({ q: `"${company.replaceAll('"', " ")}" ${terms}` });
    const item = el("li");
    item.append(external(caption, `https://www.google.com/search?${query}`));
    links.append(item);
  }
  return links;
}

function drafts(contact: NetworkingContact, vacancy: NetworkingOverview["scope"], claims: NetworkingOverview["draft_claims"]) {
  const panel = el("div"), output = el("textarea");
  output.rows = 7;
  const language = select(panel, "Idioma", "language", [["es", "Español"], ["en", "English"]], "es");
  const kind = select(panel, "Tipo de mensaje", "kind", outreachKinds.map((key, i) => [key, ["Presentación", "Seguimiento", "Solicitud de referido"][i]!]), "introduction");
  const claim = select(panel, "Proyecto o habilidad aprobada", "claim", []);
  field(panel, "Borrador", output, "draft", "");
  panel.append(el("p", "Puedes editar el borrador y confirmar la revisión antes de copiar."));
  const reviewed = field(panel, "Revisé este borrador", el("input"), "reviewed", "yes");
  reviewed.type = "checkbox";
  const status = el("p");
  status.setAttribute("role", "status");
  const selectedLanguage = () => language.value === "en" ? "en" : "es";
  const invalidate = () => {
    reviewed.checked = false;
    copy.disabled = true;
    status.textContent = "";
  };
  const update = () => {
    const wording = claims[selectedLanguage()].find(row => row.id === claim.value)?.wording;
    output.value = outreachDraft(contact, vacancy, selectedLanguage(), outreachKinds.find(key => key === kind.value) ?? "introduction", wording);
    invalidate();
  };
  const updateClaims = () => {
    const options = claims[selectedLanguage()];
    claim.replaceChildren(new Option(options.length ? "Sin mención de perfil" : "Sin afirmaciones aprobadas en este idioma", ""),
      ...options.map(row => new Option(row.wording, row.id)));
    update();
  };
  language.addEventListener("change", updateClaims);
  kind.addEventListener("change", update);
  claim.addEventListener("change", update);
  output.addEventListener("input", invalidate);
  reviewed.addEventListener("change", () => { copy.disabled = !reviewed.checked || !output.value.trim(); });
  const copy = action("Copiar borrador", () => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(output.value);
        status.textContent = "Borrador copiado.";
      } catch {
        output.focus();
        output.select();
        status.textContent = "Copia el texto seleccionado.";
      }
    })();
  });
  panel.append(copy, status);
  updateClaims();
  return disclosure("Borradores de contacto", panel);
}

async function discovery(data: NetworkingOverview, api: Api) {
  const panel = el("div");
  if (data.scope?.company) panel.append(searchLinks(data.scope.company));
  if (data.scope) {
    const result = await api<HiringContactResult>(`jobs/${data.scope.id}/hiring-contact`);
    const contact = result.contact;
    if (contact) {
      panel.append(el("p", `Correo publicado para esta vacante · ${contact.address}`), el("blockquote", contact.excerpt));
      const source = el("p", `Observada en ${contact.source} el ${displayTime(contact.observed_at)} (Bogotá). `);
      if (contact.source_url) source.append(external("Ver fuente", contact.source_url));
      panel.append(source);
    } else {
      panel.append(el("p", result.status === "form_required"
        ? "La oferta indica usar el formulario." : "Sin correo de contratación en la publicación guardada."));
    }
    if (result.official_url) panel.append(external("Abrir canal oficial de la vacante", result.official_url));
  }
  return disclosure("Descubrir contactos en fuentes públicas", panel);
}

export async function networkingView(root: HTMLElement, api: Api, vacancyId?: string, contactId?: string) {
  const panel = el("section");
  root.replaceChildren(panel);
  const load = async () => {
    const query = vacancyId ? `?vacancy_id=${encodeURIComponent(vacancyId)}` : "";
    const data = await api<NetworkingOverview>(`networking${query}`);
    if (!panel.isConnected) return;
    const save = async (values: Record<string, string>) => {
      await api("networking/contacts", values);
      await load();
    };
    const content = document.createDocumentFragment();
    if (data.scope) content.append(el("h2", [data.scope.company, data.scope.title].filter(Boolean).join(" · ")));
    if (data.scope) {
      const suggestions = el("ul");
      for (const suggestion of data.suggestions) {
        const contact = data.contacts.find(row => row.id === suggestion.contact_id)!;
        const link = el("a", contact.name);
        link.href = `#networking-${contact.id}`;
        const item = el("li");
        item.append(link, suggestion.reason === "vacancy" ? " · Vinculado a esta vacante" : " · Misma empresa");
        suggestions.append(item);
      }
      content.append(el("h2", "Contactos sugeridos"), suggestions.children.length ? suggestions : el("p", "Sin coincidencias registradas."),
        await discovery(data, api));
    }
    content.append(disclosure("Añadir contacto", contactForm(data, save)));
    const metrics = data.conversion;
    const rate = metrics.rate === null ? "Sin envíos registrados" : new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 1 }).format(metrics.rate);
    content.append(el("h2", "Conversión observada a entrevista"),
      el("p", `${metrics.linked} contactos vinculados · ${metrics.submitted} con envío registrado · ${metrics.interviewed} con entrevista · ${rate}`),
      el("p", "Cada contacto cuenta una vez según su vínculo actual. Si varios comparten postulación, comparten su resultado. La asociación no demuestra que el contacto causara la entrevista."));
    const reminders = el("ul");
    for (const contact of data.contacts.filter(c => c.reminder_at).sort((a, b) => a.reminder_at!.localeCompare(b.reminder_at!))) {
      const due = Date.parse(contact.reminder_at!) <= Date.now() ? "Vencido" : "Pendiente";
      const link = el("a", `${contact.name} · ${contact.company}`);
      link.href = `#networking-${contact.id}`;
      const item = el("li");
      item.append(link, ` · ${due} · ${displayTime(contact.reminder_at)} · ${contact.next_step}`);
      reminders.append(item);
    }
    content.append(el("h2", "Recordatorios"), reminders.children.length ? reminders : el("p", "Sin recordatorios."));
    content.append(el("h2", "Contactos"));
    if (!data.contacts.length) content.append(el("p", "Sin contactos registrados."));
    for (const contact of data.contacts) {
      const card = el("article", undefined, "panel");
      card.id = `networking-${contact.id}`;
      card.tabIndex = -1;
      const vacancy = data.vacancies.find(j => j.id === contact.vacancy_id) ?? data.scope;
      const application = data.applications.find(a => a.id === contact.application_id);
      card.append(el("h3", contact.name), el("p", [contact.company, contact.role, vacancy?.title].filter(Boolean).join(" · ")));
      if (application) card.append(el("p", `Postulación ${application.id.slice(0, 8)} · ${application.stage}`));
      if (metrics.interviewed_ids.includes(contact.id)) card.append(el("p", "Entrevista registrada en la postulación vinculada."));
      if (contact.profile_url) card.append(external("Abrir perfil profesional", contact.profile_url));
      if (contact.public_source) card.append(external("Fuente pública registrada", contact.public_source.url), el("blockquote", contact.public_source.excerpt));
      card.append(el("p", `Referido · ${referrals[referralStates.indexOf(contact.referral)]}`));
      if (contact.next_step) card.append(el("p", `Siguiente paso · ${contact.next_step}`));
      const history = el("ul");
      for (const entry of data.conversations.filter(row => row.contact_id === contact.id)) {
        const item = el("li");
        const notes = el("p", entry.notes);
        notes.style.whiteSpace = "pre-wrap";
        item.append(el("time", displayTime(entry.occurred_at)), notes);
        history.append(item);
      }
      const log = el("form");
      input(log, "Fecha de conversación (hora de Bogotá)", "occurred_at", bogotaInput(new Date().toISOString()), "datetime-local").required = true;
      const notes = field(log, "Notas", el("textarea"), "notes", "");
      notes.required = true;
      notes.maxLength = 5000;
      submit(log, "Registrar conversación", async values => {
        await api(`networking/contacts/${contact.id}/conversations`, { ...values, occurred_at: `${values.occurred_at}-05:00` });
        await load();
      });
      card.append(disclosure("Historial de conversaciones", history.children.length ? history : el("p", "Sin conversaciones registradas."), log),
        disclosure("Editar contacto", contactForm(data, save, contact)), drafts(contact, vacancy, data.draft_claims));
      if (!data.scope?.company) card.append(disclosure("Buscar personas en la empresa", searchLinks(contact.company)));
      content.append(card);
    }
    panel.replaceChildren(content);
  };
  await load();
  if (contactId) panel.querySelector<HTMLElement>(`#networking-${CSS.escape(contactId)}`)?.focus();
}
