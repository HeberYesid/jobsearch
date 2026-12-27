import { inspectForm } from "./form.js";
import { readPackage } from "./package-format.js";

const file = document.querySelector("#file");
const details = document.querySelector("#details");
const status = document.querySelector("#status");
const preview = document.querySelector("#preview");
const fields = document.querySelector("#fields");
const apply = document.querySelector("#apply");
let packet, inspection;

function write(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
}

function clearPreview() {
  inspection = undefined;
  fields.querySelectorAll("label").forEach(label => label.remove());
  fields.hidden = true;
  apply.disabled = true;
}

file.addEventListener("change", async () => {
  packet = undefined;
  clearPreview();
  preview.disabled = true;
  details.hidden = true;
  details.replaceChildren();
  status.textContent = "";
  const selected = file.files[0];
  if (!selected) return;
  try {
    if (selected.size > 128_000) throw new Error("El paquete supera los 128 KB.");
    const raw = await selected.text();
    if (selected !== file.files[0]) return;
    packet = readPackage(raw);
    write(details, "h2", packet.company ? `${packet.vacancy} · ${packet.company}` : packet.vacancy);
    write(details, "p", packet.target);
    if (packet.cv) write(details, "p", `Adjunta manualmente el CV v${packet.cv.version}.`);
    if (packet.questions.length) {
      write(details, "h3", "Respuestas para uso manual");
      const list = document.createElement("dl");
      for (const item of packet.questions) {
        write(list, "dt", item.question);
        write(list, "dd", `v${item.version} · ${item.wording}`);
        if (packet.cv) write(list, "dd", item.inCv ? "Afirmación vinculada al CV." : "La afirmación no figura en este CV.");
      }
      details.append(list);
    }
    details.hidden = false;
    preview.disabled = Object.keys(packet.contact).length === 0;
  } catch (error) {
    status.textContent = error.message;
  }
});

preview.addEventListener("click", async () => {
  clearPreview();
  preview.disabled = true;
  const current = packet;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!Number.isInteger(tab?.id) || tab.url !== current.target) throw new Error("Abre la URL exacta del paquete en esta pestaña.");
    const token = crypto.randomUUID();
    const [scan] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: inspectForm,
      args: [current.target, current.language, Object.keys(current.contact), "preview", token],
    });
    if (packet !== current) return;
    if (!scan?.documentId || !scan.result?.length) throw new Error("No hay campos de contacto vacíos con etiquetas compatibles.");
    inspection = { tabId: tab.id, documentId: scan.documentId, token };
    for (const { key, label } of scan.result) {
      const row = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = key;
      checkbox.addEventListener("change", () => { apply.disabled = !fields.querySelector("input:checked"); });
      row.append(checkbox, ` ${label} → ${current.contact[key]}`);
      fields.append(row);
    }
    fields.hidden = false;
    status.textContent = "Selecciona los valores que quieres escribir en la página.";
  } catch (error) {
    if (packet === current) status.textContent = error.message;
  } finally {
    if (packet === current) preview.disabled = false;
  }
});

apply.addEventListener("click", async () => {
  const selected = [...fields.querySelectorAll("input:checked")].map(input => input.value);
  if (!inspection || !selected.length) return;
  const current = packet;
  const { tabId, documentId, token } = inspection;
  clearPreview();
  file.disabled = true;
  preview.disabled = true;
  try {
    const values = Object.fromEntries(selected.map(key => [key, current.contact[key]]));
    const [filled] = await chrome.scripting.executeScript({
      target: { tabId, documentIds: [documentId] },
      func: inspectForm,
      args: [current.target, current.language, selected, "apply", token, values],
    });
    status.textContent = `Campos rellenados: ${filled?.result?.length ?? 0} de ${selected.length}. Revisa el formulario antes de enviarlo.`;
  } catch {
    status.textContent = "El formulario cambió o dejó de estar disponible. Vuelve a previsualizar.";
  } finally {
    file.disabled = false;
    preview.disabled = false;
  }
});
