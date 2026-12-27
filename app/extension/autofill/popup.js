import { inspectForm } from "./form.js";
import { readPackage } from "./package-format.js";

const port = document.querySelector("#port");
const code = document.querySelector("#code");
const connect = document.querySelector("#connect");
const details = document.querySelector("#details");
const status = document.querySelector("#status");
const preview = document.querySelector("#preview");
const fields = document.querySelector("#fields");
const apply = document.querySelector("#apply");
document.querySelector("#extension-id").value = chrome.runtime.id;
let connection, inspection;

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

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!Number.isInteger(tab?.id) || !/^https?:\/\//.test(tab.url ?? "")) {
    throw new Error("Abre el formulario autorizado y vuelve a pulsar el icono de la extensión.");
  }
  return tab;
}

async function request(origin, target, secret, operation) {
  const response = await fetch(origin + "/api/autofill/redeem", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ target, code: secret, operation }),
    cache: "no-store", credentials: "omit", redirect: "error",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "La app local rechazó la conexión.");
  return result;
}

connect.addEventListener("click", async () => {
  connection = undefined;
  clearPreview();
  preview.disabled = true;
  connect.disabled = true;
  details.replaceChildren();
  try {
    const number = Number(port.value);
    const secret = code.value.trim();
    if (!Number.isInteger(number) || number < 1 || number > 65535 || !/^[0-9a-f-]{36}$/i.test(secret)) {
      throw new Error("Escribe el puerto de la app y el código de autorización.");
    }
    const allowed = await chrome.permissions.request({ origins: ["http://127.0.0.1/*"] });
    if (!allowed) throw new Error("Concede acceso a la app local para conectar.");
    const tab = await activeTab();
    const origin = "http://127.0.0.1:" + number;
    const { payload, session } = await request(origin, tab.url, secret, "connect");
    const packet = readPackage(JSON.stringify(payload));
    if (packet.target !== tab.url) throw new Error("El formulario no coincide con la autorización.");
    code.value = "";
    const values = { ...packet.contact }, questions = {};
    packet.questions.forEach((item, index) => {
      const key = "question-" + index;
      questions[key] = item.question;
      values[key] = item.wording;
    });
    connection = { origin, session, target: tab.url, language: packet.language, tabId: tab.id, values, questions };
    write(details, "h2", [packet.vacancy, packet.company].filter(Boolean).join(" · "));
    write(details, "p", packet.target);
    if (packet.cv) write(details, "p", "Adjunta manualmente el CV v" + packet.cv.version + ".");
    if (packet.questions.length) {
      write(details, "h3", "Respuestas aprobadas");
      const list = document.createElement("dl");
      for (const item of packet.questions) {
        write(list, "dt", item.question);
        write(list, "dd", item.wording);
        if (packet.cv) write(list, "dd", item.inCv ? "Afirmación vinculada al CV." : "Afirmación fuera del CV seleccionado.");
      }
      details.append(list);
    }
    preview.disabled = !Object.keys(values).length;
    status.textContent = "Conexión autorizada. Previsualiza los campos disponibles.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    connect.disabled = false;
  }
});

preview.addEventListener("click", async () => {
  clearPreview();
  preview.disabled = true;
  connect.disabled = true;
  const current = connection;
  try {
    const tab = await activeTab();
    if (tab.id !== current.tabId || tab.url !== current.target) throw new Error("Vuelve a la pestaña y URL autorizadas.");
    await request(current.origin, tab.url, current.session, "check");
    const token = crypto.randomUUID();
    const [scan] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: inspectForm,
      args: [current.target, current.language, Object.keys(current.values), "preview", token, current.values, current.questions],
    });
    if (!scan?.documentId || !scan.result?.length) throw new Error("No hay campos vacíos con etiquetas compatibles.");
    inspection = { documentId: scan.documentId, token };
    for (const { key, label } of scan.result) {
      const row = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = key;
      checkbox.addEventListener("change", () => { apply.disabled = !fields.querySelector("input:checked"); });
      row.append(checkbox, " " + label + " → " + current.values[key]);
      fields.append(row);
    }
    fields.hidden = false;
    status.textContent = "Selecciona los valores que quieres escribir.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    connect.disabled = false;
    preview.disabled = false;
  }
});

apply.addEventListener("click", async () => {
  const selected = [...fields.querySelectorAll("input:checked")].map(input => input.value);
  if (!inspection || !selected.length) return;
  const current = connection;
  const { documentId, token } = inspection;
  clearPreview();
  connect.disabled = true;
  preview.disabled = true;
  try {
    const tab = await activeTab();
    if (tab.id !== current.tabId || tab.url !== current.target) throw new Error("Vuelve a la pestaña y URL autorizadas.");
    await request(current.origin, tab.url, current.session, "check");
    const [filled] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, documentIds: [documentId] },
      func: inspectForm,
      args: [current.target, current.language, selected, "apply", token, current.values, current.questions],
    });
    status.textContent = "Campos rellenados: " + (filled?.result?.length ?? 0) + " de " + selected.length +
      ". Revisa el formulario. Puedes previsualizar de nuevo si aparecen campos.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    connect.disabled = false;
    preview.disabled = false;
  }
});
