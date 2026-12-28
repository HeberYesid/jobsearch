import { el } from "./elements";

export function profileSteps(form: HTMLFormElement) {
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const control = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  function makePage(title: string) {
    const page = el("div");
    const heading = el("h3", title);
    heading.tabIndex = -1;
    page.append(heading);
    form.append(page);
    return page;
  }
  const experience = makePage("Describe tu experiencia"), source = makePage("Indica cómo comprobarla"), review = makePage("Revisa y guarda");
  const pages = [experience, source, review];
  function move(page: HTMLElement, ...names: string[]) {
    for (const name of names) page.append(control(name).parentElement!);
  }
  move(experience, "category", "context", "cefr", "occupational_scope", "professional_years");
  experience.append(el("p", "Escribe en español, en inglés o en ambos idiomas. Usa solo versiones que puedas respaldar.", "muted"));
  move(experience, "es", "en", "contribution");
  move(source, "reference", "locator", "excerpt", "evidence_status", "retain", "caveats");
  source.append(form.querySelector("#profile-caveat-help")!);
  const summary = el("div", undefined, "profile-summary");
  review.append(summary, el("p", "Marca los textos que autorizas para tus documentos. Si no marcas ninguno, se guardarán como borrador."));
  move(review, "approved_es", "approved_en");
  const progress = el("p", undefined, "step-progress");
  form.prepend(progress);
  const actions = el("div", undefined, "detail-actions");
  const back = el("button", "Anterior"), next = el("button", "Continuar", "primary");
  back.type = next.type = "button";
  actions.append(back, next, submit);
  form.append(actions);
  let current = 0;
  const value = (name: string) => control(name).value.trim();
  function syncFields() {
    const professional = value("category") === "experience" && value("context") === "professional";
    for (const name of ["cefr", "occupational_scope", "professional_years"]) {
      const visible = name === "cefr" ? value("category") === "language" : professional;
      control(name).disabled = !visible;
      control(name).parentElement!.hidden = !visible;
    }
  }
  function show(index: number, focus = true) {
    current = index;
    syncFields();
    pages.forEach((page, i) => { page.hidden = index !== i; });
    progress.textContent = `Paso ${index + 1} de 3`;
    back.hidden = index === 0;
    submit.hidden = index !== 2;
    next.hidden = index === 2;
    if (index === 2) {
      summary.replaceChildren();
      for (const lang of ["es", "en"]) {
        control("approved_" + lang).parentElement!.hidden = !value(lang);
        if (value(lang)) summary.append(el("strong", lang === "es" ? "Español" : "Inglés"), el("p", value(lang)));
      }
      summary.append(el("strong", "Tu aporte"), el("p", value("contribution")),
        el("strong", value("reference") + " · " + value("locator")), el("p", value("excerpt")));
      const missing = [];
      if (value("context") === "unknown") missing.push("elige un contexto en el paso 1");
      if (!(control("retain") as HTMLInputElement).checked) missing.push("autoriza conservar el fragmento en el paso 2");
      if (["conflicted", "unresolved"].includes(value("evidence_status"))) missing.push("aclara la evidencia del paso 2");
      if (missing.length) summary.append(el("p", "Para usar este texto en documentos, " + missing.join(" y ") + ".", "notice"));
    }
    if (focus) pages[index]!.querySelector("h3")!.focus();
  }
  function advance() {
    const years = control("professional_years");
    if (current === 0 && !years.disabled && value("professional_years")) {
      const number = Number(years.value.replace(",", "."));
      if (!Number.isFinite(number) || number < 0 || number > 60) {
        years.setCustomValidity("Escribe un número entre 0 y 60.");
        years.reportValidity();
        return;
      }
      years.value = String(number);
    }
    const spanish = control("es");
    if (current === 0 && !value("es") && !value("en")) {
      spanish.setCustomValidity("Escribe al menos una versión en español o inglés.");
      spanish.reportValidity();
      return;
    }
    for (const input of pages[current]!.querySelectorAll<HTMLInputElement>("input, textarea, select")) {
      if (input.required && !input.value.trim()) input.setCustomValidity("Completa este campo antes de continuar.");
      if (!input.reportValidity()) return;
    }
    show(current + 1);
  }
  form.addEventListener("input", event => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) event.target.setCustomValidity("");
    control("es").setCustomValidity("");
    if (current !== 2) {
      for (const lang of ["es", "en"]) (control("approved_" + lang) as HTMLInputElement).checked = false;
    }
    syncFields();
  });
  // Enter en los campos de texto debe avanzar, nunca guardar sin revisar.
  form.noValidate = true;
  form.addEventListener("submit", event => {
    if (current === 2) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    advance();
  }, true);
  back.addEventListener("click", () => show(current - 1));
  next.addEventListener("click", advance);
  show(0, false);
  return () => show(0);
}
