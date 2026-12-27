import { approveAnswer, currentAnswers, type Answer } from "../domain/autofill";
import { eligible, type Contact, type Language, type Profile } from "../domain/profile";
import type { Job } from "../domain/jobs";
import type { Artifact } from "../services/documents";
import { action, disclosure, el } from "./elements";

const bankKey = "jobsearch.autofill.answers.v1";
const readBank = (): Answer[] => JSON.parse(localStorage.getItem(bankKey) ?? "[]");

function labeled(parent: HTMLElement, caption: string, input: HTMLElement) {
  const label = el("label", caption + " ");
  label.append(input);
  parent.append(label);
}

function option(select: HTMLSelectElement, value: string, caption: string) {
  select.add(new Option(caption, value));
}

export function answerBank(profile: Profile) {
  const panel = el("div");
  const history = el("ol"), feedback = el("p");
  feedback.setAttribute("role", "status");
  const language = el("select"), entry = el("select"), question = el("input"), claim = el("select");
  const disable = action("Retirar respuesta", async () => {
    const id = entry.value;
    try {
      await navigator.locks.request(bankKey, () => {
        const entries = readBank();
        const item = entries.findLast(answer => answer.id === id);
        if (!item || item.disabled) return;
        localStorage.setItem(bankKey, JSON.stringify([...entries, { ...item, disabled: true, version: item.version + 1 }]));
      });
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
    const answer = readBank().findLast(item => item.id === entry.value);
    question.value = answer?.question ?? "";
    claim.value = answer?.claim ?? "";
    disable.disabled = !answer || !!answer.disabled;
  }
  function refresh(selected = "") {
    const lang = language.value as Language;
    const entries = readBank().filter(item => item.language === lang);
    const latest = new Map(entries.map(item => [item.id, item]));
    const usable = new Set(currentAnswers(entries, profile, lang).map(item => item.id));
    entry.replaceChildren();
    option(entry, "", "Nueva respuesta");
    for (const item of latest.values()) option(entry, item.id, item.question);
    entry.value = selected;
    claim.replaceChildren();
    option(claim, "", "Selecciona una afirmación");
    for (const item of eligible(profile, lang).usable) option(claim, item.id, item.variants[lang]!);
    history.replaceChildren(...entries.toReversed().map(item => el("li", `v${item.version} · ${item.question} — ${item.wording} · ${item.disabled ? "Retirada" : latest.get(item.id) !== item ? "Histórica" : usable.has(item.id) ? "Vigente" : "Requiere actualizar"}`)));
    selectEntry();
  }
  language.addEventListener("change", () => refresh());
  entry.addEventListener("change", selectEntry);
  panel.append(action("Aprobar y guardar versión", async () => {
    const lang = language.value as Language, prompt = question.value, source = claim.value, id = entry.value;
    try {
      const saved = await navigator.locks.request(bankKey, () => {
        const entries = readBank();
        const next = approveAnswer(entries, profile, lang, prompt, source, id || undefined);
        localStorage.setItem(bankKey, JSON.stringify([...entries, next]));
        return next;
      });
      if (language.value === saved.language) refresh(saved.id);
      feedback.textContent = `Versión ${saved.version} aprobada.`;
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "No se pudo guardar la versión.";
    }
  }), disable, feedback, disclosure("Historial de versiones", history));
  refresh();
  return disclosure("Banco de respuestas frecuentes (ES / EN)", panel);
}

export function vacancyAutofill(job: Job, applicationId: string, load: () => Promise<{ profile?: Profile; contact: Contact | null; artifacts: (Artifact & { requires_new_draft: boolean })[] }>, download: (name: string, value: string) => void) {
  const box = el("div"), fields = el("div"), feedback = el("p"), url = el("input");
  feedback.setAttribute("role", "status");
  url.type = "url";
  url.value = job.apply_url ?? job.url ?? "";
  labeled(box, "URL exacta del formulario", url);
  const cv = el("select");
  labeled(box, "Versión de CV para adjuntar manualmente", cv);
  const refresh = action("Cargar opciones vigentes", async () => {
    refresh.disabled = true;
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
      const contacts = (["name", "email", "phone"] as const).flatMap(key => contact?.approved_at && contact[key] ? [{
        key, value: contact[key], choice: included(fields, `${{ name: "Nombre completo", email: "Correo electrónico", phone: "Teléfono" }[key]} · ${contact[key]}`),
      }] : []);
      const answers = profile ? currentAnswers(readBank(), profile, job.language) : [];
      const rows = answers.map(answer => {
        const row = el("fieldset"), prompt = el("input");
        row.append(el("legend", `v${answer.version} · ${answer.question}`), el("p", answer.wording));
        prompt.value = answer.question;
        prompt.maxLength = 300;
        labeled(row, "Pregunta exacta de esta vacante", prompt);
        const choice = included(row, "Incluir para responder manualmente");
        const coverage = el("p");
        const update = () => {
          const selected = versions.find(item => item.id === cv.value);
          coverage.textContent = selected ? (selected.blocks.some(block => block.claim_id === answer.claim) ? "La afirmación figura en el CV seleccionado." : "La afirmación no figura en el CV seleccionado.") : "";
        };
        fields.append(row, coverage);
        return { answer, choice, prompt, update };
      });
      cv.onchange = () => rows.forEach(row => row.update());
      fields.append(action("Exportar selección para esta vacante", async () => {
        try {
          const target = new URL(url.value.trim());
          if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) throw new Error("Usa la URL HTTP o HTTPS del formulario.");
          const selected = versions.find(item => item.id === cv.value);
          const selectedRows = rows.filter(row => row.choice.checked);
          const selectedContact = contacts.filter(item => item.choice.checked);
          const fresh = await load();
          const active = fresh.profile ? currentAnswers(readBank(), fresh.profile, job.language) : [];
          if (selectedRows.some(row => !active.some(item => item.id === row.answer.id && item.version === row.answer.version)) ||
              selectedContact.some(item => !fresh.contact?.approved_at || fresh.contact[item.key] !== item.value) ||
              (selected && !fresh.artifacts.some(item => item.id === selected.id && !item.requires_new_draft))) {
            throw new Error("Las fuentes cambiaron. Vuelve a cargar las opciones.");
          }
          const questions = selectedRows.map(({ answer, prompt }) => ({
            question: prompt.value.trim(), wording: answer.wording, version: answer.version,
            inCv: selected?.blocks.some(block => block.claim_id === answer.claim) ?? false,
          }));
          if (questions.some(item => !item.question)) throw new Error("Escribe la pregunta para cada respuesta seleccionada.");
          const payload = JSON.stringify({
            schema: "jobsearch-autofill-v1", target: target.href, vacancy: job.title, company: job.company, language: job.language,
            applicationId, vacancyId: job.id,
            cv: selected ? { id: selected.id, version: selected.version } : null,
            contact: Object.fromEntries(selectedContact.map(item => [item.key, item.value])), questions,
          }, null, 2);
          if (new Blob([payload]).size > 128_000) throw new Error("Reduce la selección a menos de 128 KB.");
          download("postulacion-autofill.json", payload);
          feedback.textContent = "Paquete local exportado.";
        } catch (error) {
          feedback.textContent = error instanceof Error ? error.message : "No se pudo exportar.";
        }
      }));
      feedback.textContent = "Selecciona qué datos incluir. El archivo contiene los valores seleccionados en texto claro.";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "No se pudieron cargar las opciones.";
    } finally {
      refresh.disabled = false;
    }
  });
  box.append(refresh, feedback, fields);
  return disclosure("Preparar formulario externo", box);
}
