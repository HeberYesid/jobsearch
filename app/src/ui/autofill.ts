import { approvedContact, currentAnswers, type Answer } from "../domain/autofill";
import { eligible, type Contact, type Language, type Profile } from "../domain/profile";
import type { Job } from "../domain/jobs";
import type { Artifact } from "../services/documents";
import { action, disclosure, el } from "./elements";

const bankKey = "jobsearch.autofill.answers.v1";
type Api = <T>(path: string, body?: unknown) => Promise<T>;

function labeled(parent: HTMLElement, caption: string, input: HTMLElement) {
  const label = el("label", caption + " ");
  label.append(input);
  parent.append(label);
}

function option(select: HTMLSelectElement, value: string, caption: string) {
  select.add(new Option(caption, value));
}

export function answerBank(profile: Profile, api: Api) {
  const panel = el("div");
  const history = el("ol"), feedback = el("p");
  feedback.setAttribute("role", "status");
  let entries: Answer[] = [];
  const language = el("select"), entry = el("select"), question = el("input"), claim = el("select");
  const disable = action("Retirar respuesta", async () => {
    const id = entry.value;
    try {
      entries = await api("autofill/bank", { operation: "retire", id });
      refresh();
      feedback.textContent = "Respuesta retirada de futuras exportaciones.";
    } catch {
      feedback.textContent = "No se pudo retirar la respuesta.";
    }
  });
  question.maxLength = 300;
  option(language, "es", "Español");
  option(language, "en", "English");
  labeled(panel, "Idioma", language);
  labeled(panel, "Respuesta para versionar", entry);
  labeled(panel, "Pregunta frecuente", question);
  labeled(panel, "Texto aprobado del perfil", claim);
  function selectEntry() {
    const answer = entries.findLast(item => item.id === entry.value);
    question.value = answer?.question ?? "";
    claim.value = answer?.claim ?? "";
    disable.disabled = !answer || !!answer.disabled;
  }
  function refresh(selected = "") {
    const lang = language.value as Language;
    const versions = entries.filter(item => item.language === lang);
    const latest = new Map(versions.map(item => [item.id, item]));
    const usable = new Set(currentAnswers(versions, profile, lang).map(item => item.id));
    entry.replaceChildren();
    option(entry, "", "Nueva respuesta");
    for (const item of latest.values()) option(entry, item.id, item.question);
    entry.value = selected;
    claim.replaceChildren();
    option(claim, "", "Selecciona una afirmación");
    for (const item of eligible(profile, lang).usable) option(claim, item.id, item.variants[lang]!);
    history.replaceChildren(...versions.toReversed().map(item => el("li", `v${item.version} · ${item.question} — ${item.wording} · ${item.disabled ? "Retirada" : latest.get(item.id) !== item ? "Histórica" : usable.has(item.id) ? "Vigente" : "Requiere actualizar"}`)));
    selectEntry();
  }
  language.addEventListener("change", () => refresh());
  entry.addEventListener("change", selectEntry);
  const save = action("Aprobar y guardar versión", async () => {
    const lang = language.value as Language, prompt = question.value, source = claim.value, id = entry.value;
    try {
      entries = await api("autofill/bank", { operation: "approve", profileId: profile.id, language: lang, question: prompt, claim: source, id });
      if (language.value === lang) refresh(id || entries.at(-1)?.id);
      feedback.textContent = "Versión aprobada.";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "No se pudo guardar la versión.";
    }
  });
  const migrate = action("Importar historial de este navegador", async () => {
    try {
      const legacy = localStorage.getItem(bankKey);
      if (!legacy) { feedback.textContent = "No hay historial anterior en este origen."; return; }
      entries = await api("autofill/bank", { operation: "migrate", entries: JSON.parse(legacy) });
      if (localStorage.getItem(bankKey) === legacy) localStorage.removeItem(bankKey);
      refresh();
      feedback.textContent = "Historial disponible en el servidor y en los próximos respaldos.";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "No se pudo importar el historial.";
    }
  });
  panel.append(save, disable, migrate, feedback, disclosure("Historial de versiones", history));
  save.disabled = true;
  refresh();
  void api<Answer[]>("autofill/bank").then(history => {
    entries = history;
    refresh();
  }).catch(() => { feedback.textContent = "No se pudo cargar el banco."; }).finally(() => { save.disabled = false; });
  return disclosure("Banco de respuestas frecuentes (ES / EN)", panel);
}

export function vacancyAutofill(job: Job, applicationId: string, load: () => Promise<{ profile?: Profile; contact: Contact | null; artifacts: (Artifact & { requires_new_draft: boolean })[] }>, api: Api) {
  const box = el("div"), fields = el("div"), feedback = el("p"), url = el("input");
  feedback.setAttribute("role", "status");
  url.type = "url";
  url.value = job.apply_url ?? job.url ?? "";
  labeled(box, "URL exacta del formulario", url);
  const extensionId = el("input"), code = el("input");
  extensionId.maxLength = 32;
  code.readOnly = true;
  labeled(box, "ID de la extensión", extensionId);
  labeled(box, "Código para pegar en la extensión", code);
  const cv = el("select");
  labeled(box, "Versión de CV para adjuntar manualmente", cv);
  const refresh = action("Cargar opciones vigentes", async () => {
    refresh.disabled = true;
    code.value = "";
    fields.replaceChildren();
    try {
      const { profile, contact, artifacts } = await load();
      const versions = artifacts.filter(item => item.kind === "cv" && item.language === job.language && item.application_id === applicationId && item.job_observation_id === job.observation_id && !item.requires_new_draft);
      cv.replaceChildren();
      option(cv, "", "Sin CV asociado");
      for (const item of versions) option(cv, item.id, `CV v${item.version}`);
      const included = (parent: HTMLElement, caption: string) => {
        const choice = el("input");
        choice.type = "checkbox";
        labeled(parent, caption, choice);
        return choice;
      };
      const captions: Record<string, string> = { name: "Nombre completo", email: "Correo electrónico", phone: "Teléfono", linkedin: "LinkedIn", github: "GitHub" };
      const contacts = Object.entries(approvedContact(contact)).map(([key, value]) => ({
        key, value, choice: included(fields, `${captions[key]} · ${value}`),
      }));
      const answers = profile ? currentAnswers(await api<Answer[]>("autofill/bank"), profile, job.language) : [];
      const claims = profile ? eligible(profile, job.language).usable.filter(item => item.context === "academic" || item.category === "experience") : [];
      const rows = [
        ...answers.map(answer => ({ ...answer, caption: `v${answer.version} · ${answer.question}`, selection: { id: answer.id, version: answer.version } })),
        ...claims.map(claim => ({
          caption: claim.context === "academic" ? "Educación" : "Experiencia",
          question: "", wording: claim.variants[job.language]!, claim: claim.id,
          selection: { claim: claim.id, wording: claim.variants[job.language]! },
        })),
      ].map(answer => {
        const row = el("fieldset"), prompt = el("input");
        row.append(el("legend", answer.caption), el("p", answer.wording));
        prompt.value = answer.question;
        prompt.maxLength = 300;
        labeled(row, "Pregunta exacta de esta vacante", prompt);
        const choice = included(row, "Incluir texto aprobado");
        const coverage = el("p");
        const update = () => {
          const selected = versions.find(item => item.id === cv.value);
          coverage.textContent = selected ? (selected.blocks.some(block => block.claim_id === answer.claim) ? "La afirmación figura en el CV seleccionado." : "La afirmación no figura en el CV seleccionado.") : "";
        };
        fields.append(row, coverage);
        return { answer, choice, prompt, update };
      });
      cv.onchange = () => rows.forEach(row => row.update());
      fields.append(action("Autorizar selección durante 5 minutos", async () => {
        code.value = "";
        try {
          const target = new URL(url.value.trim());
          if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) throw new Error("Usa la URL HTTP o HTTPS del formulario.");
          const selected = versions.find(item => item.id === cv.value);
          const selectedRows = rows.filter(row => row.choice.checked);
          const selectedContact = contacts.filter(item => item.choice.checked);
          const questions = selectedRows.map(({ answer, prompt }) => ({
            ...answer.selection, question: prompt.value.trim(),
          }));
          if (questions.some(item => !item.question)) throw new Error("Escribe la pregunta para cada respuesta seleccionada.");
          const grant = await api<{ code: string }>("autofill/authorize", {
            target: target.href, applicationId, observationId: job.observation_id, profileId: profile?.id ?? null,
            extensionId: extensionId.value.trim(), cv: selected?.id ?? null,
            contact: Object.fromEntries(selectedContact.map(item => [item.key, item.value])), questions,
          });
          code.value = grant.code;
          code.select();
          feedback.textContent = "Copia el código y abre la extensión en la URL autorizada.";
        } catch (error) {
          feedback.textContent = error instanceof Error ? error.message : "No se pudo autorizar.";
        }
      }));
      feedback.textContent = "Selecciona los datos que quieres compartir con la extensión.";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "No se pudieron cargar las opciones.";
    } finally {
      refresh.disabled = false;
    }
  });
  box.append(refresh, feedback, fields);
  return disclosure("Preparar formulario externo", box);
}
