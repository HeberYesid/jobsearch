// Chrome serializa esta función al inyectarla en el mundo aislado.
export function inspectForm(target, language, keys, operation, token, values = {}) {
  if (location.href !== target || window.top !== window) throw new Error("La pestaña debe estar en la URL exacta del paquete.");
  const labels = {
    es: { name: ["nombre completo", "nombres y apellidos"], email: ["correo electrónico", "correo electronico"], phone: ["teléfono", "telefono", "número de teléfono"] },
    en: { name: ["full name"], email: ["email", "email address"], phone: ["phone", "phone number"] },
  }[language];
  const types = { name: ["text"], email: ["email", "text"], phone: ["tel", "text"] };
  const autocomplete = { name: "name", email: "email", phone: "tel" };
  const normalize = (value) => value.normalize("NFC").toLowerCase().replace(/\s+/g, " ").replace(/[\s*:]+$/, "").trim();
  const label = (input) => [...input.labels].map(item => item.textContent.trim()).join(" ");
  function candidates(key) {
    return [...document.querySelectorAll("input")].filter(input => {
      const hint = input.getAttribute("autocomplete");
      return input.form && types[key].includes(input.type) &&
        (!hint || ["off", "on", autocomplete[key]].includes(hint)) &&
        !input.hasAttribute("aria-label") && !input.hasAttribute("aria-labelledby") &&
        labels[key].includes(normalize(label(input)));
    });
  }
  function writable(input) {
    return !input.value && !input.matches(":disabled, [readonly]") &&
      !input.closest("[hidden], [inert], [aria-hidden=true], [aria-disabled=true]") &&
      input.getClientRects().length > 0 && input.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  function candidate(key) {
    const matches = candidates(key);
    return matches.length === 1 && writable(matches[0]) ? matches[0] : null;
  }
  const stateKey = "__jobsearch_autofill_preview_v1";
  if (operation === "preview") {
    const fields = new Map();
    for (const key of keys) {
      const input = candidate(key);
      if (input) fields.set(key, { input, label: label(input), form: input.form });
    }
    globalThis[stateKey] = { token, target, fields };
    return [...fields].map(([key, field]) => ({ key, label: field.label }));
  }
  const state = globalThis[stateKey];
  delete globalThis[stateKey];
  if (!state || state.token !== token || state.target !== target) throw new Error("Vuelve a previsualizar los campos.");
  const filled = [];
  for (const key of keys) {
    const field = state.fields.get(key);
    const value = values[key];
    const input = candidate(key);
    if (location.href !== target || !field || !input || input !== field.input ||
        input.form !== field.form || label(input) !== field.label ||
        typeof value !== "string" || !value || /[\r\n]/.test(value) ||
        (input.maxLength >= 0 && input.maxLength < value.length)) continue;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (input.isConnected && input.value === value) filled.push(key);
  }
  return filled;
}
