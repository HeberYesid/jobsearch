// Chrome serializa esta función al inyectarla en el mundo aislado.
export function inspectForm(target, language, keys, operation, token, values = {}, questions = {}) {
  if (location.href !== target || window.top !== window) throw new Error("Abre la URL exacta autorizada.");
  const labels = {
    es: { name: ["nombre completo", "nombres y apellidos"], email: ["correo electrónico", "correo electronico"], phone: ["teléfono", "telefono", "número de teléfono"] },
    en: { name: ["full name"], email: ["email", "email address"], phone: ["phone", "phone number"] },
  }[language];
  labels.linkedin = ["linkedin", "linkedin url", "linkedin profile", "perfil de linkedin", "url de linkedin"];
  labels.github = ["github", "github url", "github profile", "perfil de github", "url de github"];
  const contactTypes = { name: ["text"], email: ["email", "text"], phone: ["tel", "text"], linkedin: ["url", "text"], github: ["url", "text"] };
  const autocomplete = { name: "name", email: "email", phone: "tel", linkedin: "url", github: "url" };
  const tidy = value => value.replace(/\s+/g, " ").trim();
  const normalize = value => tidy(value.normalize("NFC").toLowerCase()).replace(/[\s*:]+$/, "");
  const label = input => tidy([...input.labels].map(item => {
    const copy = item.cloneNode(true);
    copy.querySelectorAll("input,textarea,select,button").forEach(control => control.remove());
    return copy.textContent.trim();
  }).join(" "));
  const sensitive = value => /\b(password|passcode|contrase[nñ]a|passport|pasaporte|ssn|national[ _-]?id|identidad|c[eé]dula|dni|social security|seguridad social|bank|bancari\w*|credit[ _-]?card|tarjeta|birth|nacimiento|race|raza|ethnicity|etnia|gender|g[eé]nero|disability|discapacidad|medical|m[eé]dic\w*|religion|religi[oó]n|military|veteran\w*|signature|firma|consent\w*|terms|t[eé]rminos|agree|acepto|accept|aceptar|tax|fiscal|salary|salario)\b/i.test(value);
  const controls = () => [...document.querySelectorAll("input,textarea,select")];
  const available = input => !input.matches(":disabled, [readonly]") &&
    !input.closest("[hidden], [inert], [aria-hidden=true], [aria-disabled=true], [aria-readonly=true]") &&
    input.getClientRects().length > 0 && input.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const safe = (input, caption, hint) => input.form && !sensitive([caption, input.name, input.id].join(" ")) &&
    !input.hasAttribute("aria-label") && !input.hasAttribute("aria-labelledby") &&
    (!input.autocomplete || ["off", "on", hint].includes(input.autocomplete));

  function candidate(key) {
    const prompt = questions[key];
    const matches = [];
    const all = controls();
    for (const input of all) {
      if (input.type === "hidden") continue;
      const caption = label(input);
      if (!safe(input, caption, autocomplete[key])) continue;
      if (contactTypes[key]?.includes(input.type) && labels[key].includes(normalize(caption))) {
        matches.push({ input, caption, value: values[key], kind: "text" });
      }
      if (!prompt || sensitive(prompt)) continue;
      if (input.type === "radio" && input.name) {
        const group = input.closest("fieldset");
        const legend = group?.querySelector(":scope > legend");
        const peers = all.filter(peer => peer.type === "radio" && peer.name === input.name && peer.form === input.form);
        if (legend && normalize(legend.textContent) === normalize(prompt) && peers.every(peer => peer.closest("fieldset") === group) &&
            normalize(caption) === normalize(values[key])) {
          matches.push({ input, caption: tidy(legend.textContent) + " · " + caption, value: input.value, kind: "check", group, peers });
        }
      } else if (normalize(caption) === normalize(prompt)) {
        if (input.type === "select-one") {
          const options = [...input.options].filter(option => option.value && !option.disabled &&
            !option.closest("optgroup[disabled], [hidden]") && normalize(option.label) === normalize(values[key]));
          // Los valores duplicados impiden identificar la opción con el setter nativo.
          if (options.length === 1 && [...input.options].filter(option => option.value === options[0].value).length === 1) {
            matches.push({ input, caption, value: options[0].value, kind: "select", option: options[0] });
          }
        } else if (input.type === "checkbox" && ["sí", "si", "yes"].includes(normalize(values[key]))) {
          matches.push({ input, caption, value: true, kind: "check", peers: [input] });
        } else if (["text", "textarea", "number"].includes(input.type)) {
          matches.push({ input, caption, value: values[key], kind: "text" });
        }
      }
    }
    if (matches.length !== 1) return null;
    const field = matches[0];
    const { input, kind, value, peers } = field;
    if (!available(input) || (peers ? peers.some(peer => peer.checked) : input.value !== "")) return null;
    if (kind === "text" && value !== undefined && (typeof value !== "string" || !value.trim() ||
        (input.type !== "textarea" && /[\r\n]/.test(value)) ||
        (input.maxLength >= 0 && input.maxLength < value.length))) return null;
    if (input.type === "number") {
      const probe = input.cloneNode();
      probe.value = value;
      if (probe.value !== value || !probe.validity.valid) return null;
    }
    return { ...field, form: input.form, type: input.type, name: input.name };
  }

  const stateKey = "__jobsearch_autofill_preview_v2";
  if (operation === "preview") {
    const fields = new Map();
    for (const key of keys) {
      const field = candidate(key);
      if (field) fields.set(key, field.kind === "text" ? { ...field, value: undefined } : field);
    }
    // Dos respuestas aprobadas con el mismo destino se deben resolver manualmente.
    const unique = new Map([...fields].filter(([, field]) =>
      [...fields.values()].filter(other => other.input === field.input || (field.group && other.group === field.group)).length === 1));
    globalThis[stateKey] = { token, target, fields: unique };
    return [...unique].map(([key, field]) => ({ key, label: field.caption }));
  }

  const state = globalThis[stateKey];
  delete globalThis[stateKey];
  if (!state || state.token !== token || state.target !== target) throw new Error("Vuelve a previsualizar los campos.");
  const filled = [];
  for (const key of keys) {
    const before = state.fields.get(key), field = candidate(key);
    if (location.href !== target || !before || !field) continue;
    const { input, kind, value } = field;
    if (input !== before.input || field.form !== before.form || field.caption !== before.caption ||
        field.type !== before.type || field.name !== before.name || field.option !== before.option ||
        field.group !== before.group || (before.value !== undefined && field.value !== before.value) ||
        field.peers?.length !== before.peers?.length ||
        field.peers?.some((peer, index) => peer !== before.peers[index])) continue;
    const property = kind === "check" ? "checked" : "value";
    const prototype = input instanceof HTMLInputElement ? HTMLInputElement.prototype :
      input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
    const applied = kind === "check" ? true : value;
    if (applied === undefined) continue;
    Object.getOwnPropertyDescriptor(prototype, property).set.call(input, applied);
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    if (input.isConnected && input[property] === applied) {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (input.isConnected && input[property] === applied) filled.push(key);
    }
  }
  return filled;
}
