import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { captureBrowserCoverage } from "./browser-coverage";

const test = base.extend({
  page: async ({ page, baseURL }, use, testInfo) => {
    if (process.env.JOBSEARCH_BROWSER_COVERAGE !== "true") return use(page);
    if (!baseURL) throw new Error("Browser coverage requires a workspace URL");
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(page);
    await captureBrowserCoverage(page, baseURL, testInfo.outputPath("browser-coverage.json"));
  },
  baseURL: async ({ browserName }, use) => {
    const dataDir = await mkdtemp(join(tmpdir(), "jobsearch-e2e-" + browserName + "-"));
    try {
      const server = fork(fileURLToPath(new URL("./serve.ts", import.meta.url)), [dataDir], { execPath: "bun", execArgv: [] });
      const exited = new Promise<number | null>((resolve, reject) => {
        server.once("exit", resolve);
        server.once("error", reject);
      });
      try {
        const url = await Promise.race([
          once(server, "message", { signal: AbortSignal.timeout(10_000) }).then(([url]) => String(url)),
          exited.then(code => { throw new Error(`El servidor E2E terminó antes de arrancar (${code}).`); }),
        ]);
        const health = await fetch(new URL("api/health", url), {
          headers: { connection: "close" }, signal: AbortSignal.timeout(5_000),
        });
        expect(health.status).toBe(200);
        expect(await health.json()).toMatchObject({ status: "ready" });
        await use(url);
      } finally {
        if (server.connected) server.disconnect();
        const stopped = await Promise.race([exited.then(() => true), setTimeout(5_000, false, { ref: false })]);
        if (!stopped) server.kill();
        expect(await exited, `Cierre del servidor E2E (PID ${server.pid})`).toBe(0);
      }
    } finally {
      await rm(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  },
});

test.describe.configure({ mode: "parallel" });

async function postFixture<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(`/api/${path}`, { data, headers: { "idempotency-key": crypto.randomUUID() } });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json() as Promise<T>;
}

function seedVacancy(request: APIRequestContext, title: string) {
  return postFixture<{ id: string; title: string }>(request, "jobs", { title, text: `Publicación de prueba para ${title}.`, language: "es" });
}

async function holdResponse(page: Page, path: string) {
  const requested = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route(path, async route => {
    requested.resolve();
    await release.promise;
    await route.continue();
  });
  return { requested: requested.promise, deliver: release.resolve };
}

async function saveVacancy(page: Page, title: string, posting: string, source?: string) {
  await page.getByRole("button", { name: "Guardar vacante", exact: true }).click();
  const capture = page.getByRole("form", { name: "Guardar una vacante" });
  await capture.getByLabel("Cargo (obligatorio)").fill(title);
  if (source) await capture.getByLabel("Enlace de origen").fill(source);
  await capture.getByLabel("Texto completo de la vacante (obligatorio)").fill(posting);
  await capture.getByRole("button", { name: "Guardar vacante" }).click();
  await expect(page.locator("#status")).toHaveText("Vacante guardada con su texto original.");
}

test("editar el historial o cargar otro archivo invalida la propuesta", async ({ page }) => {
  await page.addInitScript(() => {
    const text = File.prototype.text;
    File.prototype.text = function () {
      if (this.name !== "anterior.csv") return text.call(this);
      return new Promise<string>(resolve => window.addEventListener("read-old-file", () => resolve("title\nDeveloper"), { once: true }));
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Importar y respaldar", exact: true }).click();
  const tracker = page.getByRole("form", { name: "Importar historial" });
  const content = tracker.getByLabel("Contenido del archivo");
  const preview = tracker.getByRole("button", { name: "Ver importación propuesta" });
  const accept = page.getByRole("form", { name: "Aceptar importación" });
  await tracker.getByLabel("Formato").selectOption("tracker");
  await tracker.getByLabel("Nombre de la fuente").fill("Historial de prueba");
  await content.fill("title\nDeveloper");
  await preview.click();
  await expect(accept.getByLabel(/Developer/)).toBeVisible();
  await content.fill("title\nDesigner");
  await expect(accept).toHaveCount(0);
  await preview.click();
  await expect(accept.getByLabel(/Designer/)).toBeVisible();
  await page.route("**/api/imports/preview", route => route.fulfill({ status: 400, json: { error: { message: "Vista previa fallida" } } }), { times: 1 });
  await preview.click();
  await expect(page.locator("#status")).toHaveText("Vista previa fallida");
  await expect(accept).toHaveCount(0);
  await preview.click();
  await expect(accept.getByLabel(/Designer/)).toBeVisible();

  const file = tracker.getByLabel("Cargar un archivo local");
  const oversized = { name: "grande.csv", mimeType: "text/csv", buffer: Buffer.alloc(800_001, 65) };
  await file.setInputFiles(oversized);
  await expect(accept).toHaveCount(0);
  await expect(file).toHaveValue("");
  await expect(tracker.getByLabel("Nombre de la fuente")).toHaveValue("");
  await expect(content).toHaveValue("");
  await expect(page.locator("#status")).toHaveText("El archivo supera el límite de 800 KB.");

  await file.setInputFiles({ name: "anterior.csv", mimeType: "text/csv", buffer: Buffer.from("title\nDeveloper") });
  await file.setInputFiles(oversized);
  await page.evaluate(() => window.dispatchEvent(new Event("read-old-file")));
  await expect(content).toHaveValue("");
});

test("una vista previa tardía no recupera una oferta invalidada", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Importar y respaldar", exact: true }).click();
  await page.getByText("Importar una alerta o una oferta sin iniciar sesión", { exact: true }).click();
  const offer = page.getByRole("form", { name: "Importar una alerta u oferta" });
  const content = offer.getByLabel("Contenido exportado o pegado");
  const preview = offer.getByRole("button", { name: "Previsualizar oferta" });
  const accept = page.getByRole("form", { name: "Confirmar importación asistida" });
  await offer.getByLabel("Formato").selectOption("text");
  await content.fill("Developer\nCompany: Synthetic\nLocation: Remote\nApply: https://example.org/developer");
  await preview.click();
  await expect(accept).toBeVisible();
  const previous = await holdResponse(page, "**/api/source-imports/preview");
  try {
    await preview.click();
    await previous.requested;
    await expect(accept).toHaveCount(0);
    await content.fill("Designer\nCompany: Synthetic\nLocation: Remote\nApply: https://example.org/designer");
  } finally {
    previous.deliver();
  }
  await expect(preview).toBeEnabled();
  await expect(accept).toHaveCount(0);
  await preview.click();
  await expect(accept).toBeVisible();
  await expect(page.getByText("Designer", { exact: true })).toBeVisible();
  await content.fill("Designer actualizado");
  await expect(accept).toHaveCount(0);
});

test("Buscar no cambia el contenido, el foco ni la carga de Mi perfil al responder tarde", async ({ page }) => {
  await page.goto("/");
  const sources = await holdResponse(page, "**/api/sources");
  const contact = await holdResponse(page, "**/api/contact");
  const search = page.getByRole("button", { name: "Buscar", exact: true });
  const profile = page.getByRole("button", { name: "Mi perfil", exact: true });
  const main = page.locator("#content");
  try {
    await search.click();
    await sources.requested;
    await profile.click();
    await contact.requested;
    sources.deliver();
    await expect(search).toBeEnabled();
    await expect(main).toHaveAttribute("aria-busy", "true");
  } finally {
    sources.deliver();
    contact.deliver();
  }
  await expect(profile).toBeEnabled();
  await expect(main).not.toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("heading", { name: "Mi perfil", exact: true })).toBeFocused();
  await expect(page.getByText("Añadir a mi perfil", { exact: true })).toBeVisible();
  await expect(page.getByRole("form", { name: "Buscar oportunidades públicas" })).toHaveCount(0);
});

test("la última vacante conserva el foco y el selector incluye duplicados de otra página", async ({ page, request }) => {
  const first = await seedVacancy(request, "Vacante A");
  await seedVacancy(request, "Vacante B");
  const candidates = Array.from({ length: 99 }, (_, index) => ({
    id: `candidate-${index + 1}`, title: `Vacante candidata ${index + 1}`, source: "manual",
  }));
  const last = candidates.at(-1)!;
  await page.route(url => url.pathname === "/api/jobs" && url.searchParams.has("offset"), async route => {
    if (new URL(route.request().url()).searchParams.get("offset") === "100") {
      await route.fulfill({ json: { items: [last], total: 101 } });
      return;
    }
    const response = await route.fetch();
    const body = await response.json() as { items: { id: string }[] };
    await route.fulfill({ response, json: { items: [...body.items, ...candidates.slice(0, -1)], total: 101 } });
  });
  await page.goto("/");
  const previous = await holdResponse(page, `**/api/jobs/${first.id}`);
  const firstRow = page.getByRole("button", { name: /^Vacante A/ });
  const secondRow = page.getByRole("button", { name: /^Vacante B/ });
  const heading = page.getByRole("heading", { name: "Vacante B", exact: true });
  const detail = page.locator("#job-detail");
  try {
    await firstRow.click();
    await previous.requested;
    await secondRow.click();
    await expect(heading).toBeFocused();
    await expect(secondRow).toBeEnabled();
  } finally {
    previous.deliver();
  }
  await expect(firstRow).toBeEnabled();
  await expect(detail).not.toHaveAttribute("aria-busy", "true");
  await expect(heading).toBeFocused();
  await expect(detail.getByRole("heading", { name: "Vacante A", exact: true })).toHaveCount(0);
  await detail.getByText("Revisar un posible duplicado", { exact: true }).click();
  const select = detail.getByLabel("Otra vacante a revisar");
  await expect(select.locator("option")).toHaveCount(101);
  await select.selectOption(last.id);
  await expect(select).toHaveValue(last.id);
});

test("Buscar permite corregir las fuentes y recuperarse de una consulta fallida", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByText(/Elegir fuentes ·/).click();
  await page.getByRole("button", { name: "Quitar selección" }).click();
  const search = page.getByRole("button", { name: "Buscar oportunidades" });
  await search.click();
  await expect(page.locator("#status")).toContainText("Selecciona al menos una fuente");
  await page.getByRole("checkbox", { name: "Remotive", exact: true }).check();
  await page.route("**/api/search-runs", route => route.abort());
  await search.click();
  await expect(page.getByText(/Consultando las fuentes/)).toHaveCount(0);
  await expect(page.locator("main .field-error:visible")).toHaveCount(1);
  await expect(search).toBeEnabled();
});

test("Resultados sin envíos conserva el informe bajo demanda", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Resultados", exact: true }).click();
  await expect(page.getByText("Aún no hay envíos registrados")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Informe semanal" })).toBeHidden();
  await page.getByText(/Ver conteos/).click();
  await expect(page.getByRole("heading", { name: "Informe semanal" })).toBeVisible();
});

test("Hoy muestra pendientes y abre la vacante seleccionada", async ({ page }) => {
  await page.goto("/");
  const today = page.getByRole("button", { name: "Hoy", exact: true });
  await today.click();
  await expect(page.getByRole("heading", { name: "Sin oportunidades pendientes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resumen diario" })).toBeVisible();
  await expect(page.getByText("Aún no hay resultados de consultas de fuentes hoy.")).toBeVisible();
  await page.getByRole("button", { name: "Ver vacantes", exact: true }).click();
  await saveVacancy(page, "Backend de prueba", "Se requiere Java.");
  await today.click();
  const card = page.getByRole("article").filter({ hasText: "Backend de prueba" });
  const newJobs = page.locator("details").filter({ has: page.getByText("Vacantes nuevas guardadas hoy (1)", { exact: true }) });
  await newJobs.locator("summary").click();
  await expect(newJobs.getByRole("button", { name: "Backend de prueba" })).toBeVisible();
  await expect(card.getByText("Por verificar", { exact: true })).toBeVisible();
  await expect(card.getByText("Cierre sin fecha publicada.")).toBeVisible();
  await card.getByRole("button", { name: "Revisar vacante" }).click();
  await expect(page.locator("#job-detail h2")).toHaveText("Backend de prueba");
});

test("una vacante conecta la coincidencia, los contactos y la preparación con el resto de vistas", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const navigate = (view: string) => page.locator(`button[data-view="${view}"]`).click();
  const title = "Backend remoto de prueba";
  const contact = await request.post("/api/contact", {
    data: { approved: true, name: "Persona de prueba" },
    headers: { "idempotency-key": crypto.randomUUID() },
  });
  expect(contact.status()).toBe(201);
  await page.goto("/");
  await saveVacancy(page, title, "Se requiere Python. Trabajo remoto.");
  await expect(page.getByRole("heading", { name: "Coincidencia automática" })).toBeVisible();
  await page.getByRole("button", { name: "Networking de la vacante" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(title) })).toBeVisible();
  await expect(page.getByText("Añadir contacto", { exact: true })).toBeVisible();
  await navigate("today");
  await page.getByRole("button", { name: "Revisar vacante" }).click();
  await page.getByRole("button", { name: "Preparar postulación" }).click();
  await page.getByText("Documentos, historial y avances", { exact: true }).click();
  await page.getByText("Preparar formulario externo", { exact: true }).click();
  await page.getByRole("button", { name: "Cargar opciones vigentes" }).click();
  await page.getByRole("checkbox", { name: "Nombre completo · Persona de prueba" }).check();
  await page.getByLabel("URL exacta del formulario").fill("https://example.invalid/form");
  await page.getByLabel("ID de la extensión").fill("a".repeat(32));
  await page.getByRole("button", { name: "Autorizar selección durante 5 minutos" }).click();
  await expect(page.getByLabel("Código para pegar en la extensión")).toHaveValue(/^[0-9a-f-]{36}$/);
  await navigate("search");
  await expect(page.getByText(/tableros públicos de Ashby, Greenhouse, Lever y Workable/)).toBeVisible();
  await navigate("outcomes");
  await page.getByText(/Ver conteos/).click();
  await expect(page.getByRole("heading", { name: "Informe semanal" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Networking revisa el borrador, conserva la fuente y abre directamente el seguimiento desde Hoy", async ({ page, request }) => {
  const claim = "Implementé una API para un proyecto académico.";
  const profile = await request.post("/api/profile/versions", { headers: { "idempotency-key": crypto.randomUUID() }, data: {
    approved: true, source_summary: "Perfil sintético", preferences: {},
    evidence: [{ id: "proof", kind: "fixture", reference: "Prueba", locator: "1", excerpt: claim, retain_approved: true }],
    claims: [{ id: "project", category: "project", context: "academic", contribution: "Implementé la API",
      status: "confirmed", evidence_status: "declared", evidence_ids: ["proof"], variants: { es: claim }, approved_languages: ["es"] }],
  } });
  expect(profile.status()).toBe(201);
  const outbound: string[] = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, async route => {
    outbound.push(route.request().url());
    await route.abort();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Networking", exact: true }).click();
  await page.getByText("Añadir contacto", { exact: true }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Persona ficticia");
  await page.getByLabel("Empresa", { exact: true }).fill("Empresa de prueba");
  await page.getByText("Procedencia del contacto", { exact: true }).click();
  await page.getByLabel("Enlace de la fuente pública").fill("https://networking.example/team");
  await page.getByLabel("Fragmento de la fuente pública").fill("Persona ficticia, equipo de la Empresa de prueba.");
  await page.getByLabel("Siguiente paso", { exact: true }).fill("Revisar el borrador");
  await page.getByLabel("Recordatorio (hora de Bogotá)").fill("2020-01-02T09:00");
  await page.getByRole("button", { name: "Guardar contacto" }).click();
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Persona ficticia" }) });
  await expect(card.getByRole("link", { name: "Fuente pública registrada" })).toHaveAttribute("href", "https://networking.example/team");
  await card.getByText("Borradores de contacto").click();
  const copy = card.getByRole("button", { name: "Copiar borrador" });
  const draft = card.getByLabel("Borrador", { exact: true });
  await card.getByLabel("Proyecto o habilidad aprobada").selectOption("project");
  await expect(draft).toHaveValue(new RegExp(claim));
  await expect(copy).toBeDisabled();
  await card.getByLabel("Revisé este borrador").check();
  await expect(copy).toBeEnabled();
  await draft.fill("Borrador modificado.");
  await expect(copy).toBeDisabled();
  await card.getByLabel("Idioma").selectOption("en");
  await expect(draft).toHaveValue(/^Hi Persona ficticia,/);
  await expect(card.getByLabel("Proyecto o habilidad aprobada")).toHaveText("Sin afirmaciones aprobadas en este idioma");
  await page.reload();
  await page.getByRole("button", { name: "Hoy", exact: true }).click();
  await page.getByRole("button", { name: "Abrir contacto · Persona ficticia" }).click();
  await expect(card).toBeFocused();
  await expect(card.getByText("Siguiente paso · Revisar el borrador")).toBeVisible();
  expect(outbound).toEqual([]);
});

test("primer uso en móvil permite corregir, guardar un borrador y volver a la oferta", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Empieza tu búsqueda" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir mi perfil" })).toBeVisible();
  await saveVacancy(page, "Oferta de prueba", "Se requiere Python.");
  await page.getByRole("button", { name: "Crear mi perfil para comparar" }).click();
  const profile = page.getByRole("form", { name: "Información del perfil" });
  const next = profile.getByRole("button", { name: "Continuar" });
  await next.click();
  await expect(profile.getByLabel("Redacción en español", { exact: true })).toBeFocused();
  await profile.getByLabel("Redacción en inglés", { exact: true }).fill("Synthetic test project");
  await profile.getByLabel(/Tu contribución/).fill("Synthetic example");
  await next.click();
  await profile.getByLabel(/Documento o fuente/).fill("Fuente de prueba");
  await profile.getByLabel(/En qué parte aparece/).fill("Página 1");
  await profile.getByLabel(/Fragmento que lo demuestra/).fill("Synthetic test project");
  await next.click();
  await expect(profile.getByText(/Para usar este texto en documentos/)).toBeVisible();
  const consent = profile.getByRole("checkbox", { name: /en inglés/ });
  await consent.check();
  await profile.getByRole("button", { name: "Anterior" }).click();
  await profile.getByLabel(/En qué parte aparece/).fill("Página 2");
  await next.click();
  await expect(consent).not.toBeChecked();
  await expect(profile.getByText(/Fuente de prueba · Página 2/)).toBeVisible();
  await profile.getByRole("button", { name: "Guardar en mi perfil" }).click();
  await expect(page.locator("#status")).toContainText("Borrador guardado");
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(profile.getByLabel("Redacción en inglés", { exact: true })).toHaveValue("Synthetic test project");
  await page.getByRole("button", { name: "Volver a la vacante", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Oferta de prueba", exact: true })).toBeVisible();
  await page.getByText("Comparar con mi perfil", { exact: true }).click();
  await page.getByRole("button", { name: "Añadir requisito", exact: true }).click();
  await page.getByLabel("Categoría", { exact: true }).selectOption("professional_experience");
  await expect(page.getByLabel(/Años profesionales mínimos/)).toBeVisible();
  await expect(page.getByLabel(/Países permitidos/)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("una evaluación guarda la cita revisada y reaparece al reabrir la vacante", async ({ page }) => {
  const title = "Práctica backend de prueba";
  const quote = "Se requiere Python.";
  const wording = "Implementé una API en Python en un proyecto académico.";
  const status = page.locator("#status");
  await page.goto("/");
  await page.getByRole("button", { name: "Mi perfil", exact: true }).click();
  const profile = page.getByRole("form", { name: "Información del perfil" });
  await profile.getByLabel("Redacción en español", { exact: true }).fill(wording);
  await profile.getByLabel("Contexto", { exact: true }).selectOption({ label: "Académico" });
  await profile.getByLabel("Tu contribución concreta (obligatorio)").fill("Implementé los endpoints de la API.");
  await profile.getByRole("button", { name: "Continuar" }).click();
  await profile.getByLabel("Documento o fuente (obligatorio)").fill("Proyecto ficticio");
  await profile.getByLabel(/En qué parte aparece/).fill("Informe, página 2");
  await profile.getByLabel(/Fragmento que lo demuestra/).fill(wording);
  await profile.getByLabel("Autorizo conservar este extracto en el almacenamiento privado local.").check();
  await profile.getByRole("button", { name: "Continuar" }).click();
  await profile.getByLabel("Confirmo mi contribución y apruebo esta redacción en español.").check();
  await profile.getByRole("button", { name: "Guardar en mi perfil" }).click();
  await expect(status).toContainText("Nueva versión guardada");
  await page.locator('button[data-view="applications"]').click();
  await expect(page.getByText(/Banco de respuestas frecuentes/)).toBeVisible();

  await page.getByRole("button", { name: "Vacantes", exact: true }).click();
  await saveVacancy(page, title, `${quote} Se aceptan proyectos académicos.`);
  // El panel de habilidades tiene su propio aviso y puede coexistir con el general.
  await page.getByText("Ver habilidades y frases de respaldo", { exact: true }).click();
  await page.getByText("Comparar con mi perfil", { exact: true }).click();
  await page.getByRole("button", { name: /Añadir · .*Python/i }).first().click();
  const requirement = page.getByRole("group", { name: "Requisito de la publicación" });
  const requirementText = requirement.getByLabel("Texto exacto del requisito (obligatorio)");
  const locator = requirement.getByLabel("Párrafo o ubicación en la publicación (obligatorio)");
  await expect(requirementText).toHaveValue(/Python/);
  await expect(locator).toHaveValue("Línea 1");
  await expect(requirement.getByLabel(/Años profesionales/)).toBeHidden();
  await requirementText.fill("Se requiere Python y COBOL.");
  await locator.fill("Primera frase");
  await requirement.getByLabel("Resultado propuesto de la comparación").selectOption({ label: "Sustentado" });
  await requirement.getByLabel("Evidencia de tu perfil").selectOption({ label: wording });
  await requirement.getByLabel(/Por qué elegiste este resultado/).fill("El proyecto sustenta la habilidad solicitada.");
  const reviewList = page.getByRole("button", { name: "Revisar lista antes de evaluar" });
  const reviewHeading = page.getByRole("heading", { name: "Revisa esta lista guardada" });
  const evaluate = page.getByRole("button", { name: "Evaluar esta lista" });
  await reviewList.click();
  await expect(status).toContainText("no aparece en la publicación");
  await expect(evaluate).toHaveCount(0);

  await requirementText.fill(quote);
  await reviewList.click();
  await expect(reviewHeading).toBeFocused();
  await locator.fill("Párrafo de requisitos");
  await expect(evaluate).toHaveCount(0);
  await reviewList.click();
  await expect(reviewHeading).toBeVisible();
  await page.getByLabel("Revisé los requisitos, su interpretación y la evidencia de esta lista.").check();
  await page.getByLabel("Revisé toda la publicación y esta lista incluye las condiciones obligatorias relevantes.").check();
  await page.getByLabel("El cargo corresponde a mis objetivos confirmados.").check();
  await evaluate.click();
  await expect(status).toHaveText("Evaluación guardada con la lista y las versiones que revisaste.");
  const recommended = page.getByRole("heading", { name: "Recomendada según los requisitos revisados" });
  await expect(recommended).toBeVisible();
  await expect(page.getByText("Requisitos obligatorios sustentados: 1/1. Requisitos evaluados: 1/1.")).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: new RegExp(`${title}.*Recomendada según los requisitos revisados`) }).click();
  await expect(recommended).toBeVisible();
  await expect(page.getByText("Ubicación en la publicación: Párrafo de requisitos. Evidencia: Proyecto ficticio: Informe, página 2.")).toBeVisible();
});

test("el siguiente paso y el historial sobreviven una recarga sin registrar un envío", async ({ page }) => {
  const title = "Analista de datos de prueba";
  const nextAction = "Revisar si solicitan carta de presentación";
  const revisedAction = "Revisar el borrador de la carta";
  const localDate = "2030-06-14T09:45";
  const status = page.locator("#status");
  await page.goto("/");
  await saveVacancy(page, title, "Se requiere SQL.");
  await page.getByRole("button", { name: "Preparar postulación" }).click();
  await expect(page.getByRole("heading", { name: "Postulaciones", exact: true })).toBeVisible();
  await expect(status).toHaveText("Preparación registrada. El envío sigue pendiente.");
  await page.getByRole("button", { name: "Definir siguiente paso" }).click();
  const nextNotes = page.getByLabel("Qué harás después (obligatorio)");
  const due = page.getByLabel("Fecha y hora local");
  const save = page.getByRole("button", { name: "Guardar siguiente paso" });
  const edit = page.getByRole("button", { name: "Editar siguiente paso" });
  await expect(nextNotes).toBeFocused();
  await nextNotes.fill(nextAction);
  await due.fill(localDate);
  await save.click();
  await expect(status).toHaveText("Siguiente paso guardado.");

  await page.reload();
  await page.getByRole("button", { name: "Postulaciones", exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await expect(page.getByText("En preparación", { exact: true })).toBeVisible();
  await expect(page.getByText(nextAction, { exact: true })).toBeVisible();

  await edit.click();
  await expect(due).toHaveValue(localDate);
  await nextNotes.fill(revisedAction);
  await save.click();
  await expect(status).toHaveText("Siguiente paso guardado.");
  await expect(page.locator(".next-step-value")).toHaveText(revisedAction);
  await edit.click();
  await expect(due).toHaveValue(localDate);
  await due.fill("");
  await save.click();
  await expect(status).toHaveText("Siguiente paso guardado.");

  await page.reload();
  await page.getByRole("button", { name: "Postulaciones", exact: true }).click();
  await expect(page.getByText("En preparación", { exact: true })).toBeVisible();
  await edit.click();
  await expect(nextNotes).toHaveValue(revisedAction);
  await expect(due).toHaveValue("");
  await page.getByText("Historial", { exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: `Siguiente paso: ${nextAction}` })).toHaveCount(1);
});

test("Postulaciones pide orden descendente y conserva la página y la fecha al editar", async ({ page, request }) => {
  const older = await seedVacancy(request, "Postulación anterior");
  const middle = await seedVacancy(request, "Postulación intermedia");
  const newer = await seedVacancy(request, "Postulación reciente");
  const previous = await postFixture<{ id: string }>(request, "applications", { vacancy_id: older.id });
  const next = await postFixture<{ id: string }>(request, "applications", { vacancy_id: middle.id });
  const latest = await postFixture<{ id: string }>(request, "applications", { vacancy_id: newer.id });
  const events = `applications/${previous.id}/events`;
  const dueAt = "2026-12-20T15:45:39.125Z";
  await postFixture(request, events, { type: "next_action", key: "seed-step", notes: "Revisar los documentos", due_at: dueAt });
  const queries: string[] = [];
  await page.route(url => url.pathname === "/api/applications" && url.searchParams.has("offset"), async route => {
    const url = new URL(route.request().url());
    queries.push(`${url.searchParams.get("order")}:${url.searchParams.get("offset")}`);
    const second = url.searchParams.get("offset") === "100";
    url.searchParams.set("offset", "0");
    const response = await route.fetch({ url: url.href });
    const body = await response.json() as { items: { id: string; due_at: string | null }[] };
    const ids = second ? [previous.id] : [latest.id, next.id];
    await route.fulfill({ response, json: { items: ids.map(id => body.items.find(item => item.id === id)), total: 101 } });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Postulaciones", exact: true }).click();
  const headings = page.locator("#content .application h2");
  await expect(headings).toHaveText([newer.title, middle.title]);
  await page.getByRole("button", { name: "Siguiente página de postulaciones" }).click();
  await expect(headings).toHaveText([older.title]);
  const edit = page.getByRole("button", { name: "Editar siguiente paso" });
  const save = page.getByRole("button", { name: "Guardar siguiente paso" });
  const due = page.getByLabel("Fecha y hora local");
  const local = await page.evaluate(value => {
    const date = new Date(value);
    const part = (number: number) => String(number).padStart(2, "0");
    return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}`;
  }, dueAt);
  await edit.click();
  await expect(due).toHaveValue(local);
  await page.getByLabel("Qué harás después").fill("Actualizar los documentos");
  const edited = page.waitForResponse(`**/api/${events}`);
  await save.click();
  expect((await edited).request().postDataJSON()).toMatchObject({ due_at: dueAt });
  await expect(page.getByText("Actualizar los documentos", { exact: true })).toBeVisible();
  await expect(headings).toHaveText([older.title]);

  await edit.click();
  await due.fill("");
  const cleared = page.waitForResponse(`**/api/${events}`);
  await save.click();
  expect((await cleared).request().postDataJSON()).toMatchObject({ due_at: null });
  await expect(page.locator("#status")).toHaveText("Siguiente paso guardado.");
  await edit.click();
  await expect(due).toHaveValue("");
  expect(queries).toEqual(["desc:0", "desc:100", "desc:100", "desc:100"]);
});

test("un envío efectivo bloquea otro envío y el cierre sin envío tras retirar la postulación", async ({ page, request }) => {
  const job = await seedVacancy(request, "Postulación retirada de prueba");
  const app = await postFixture<{ id: string }>(request, "applications", { vacancy_id: job.id });
  const events = `applications/${app.id}/events`;
  const sent = await postFixture<{ id: string }>(request, events, { type: "submitted", key: "sent", asserted_completed: true, occurred_at: "2026-12-10T15:00:00Z" });
  await postFixture(request, events, { type: "withdrawn", key: "withdrawn", notes: "Retiro registrado", occurred_at: "2026-12-11T15:00:00Z" });
  await page.goto("/");
  const applications = page.getByRole("button", { name: "Postulaciones", exact: true });
  const more = page.getByText("Documentos, historial y avances", { exact: true });
  const progress = page.getByText("Registrar un avance o resultado", { exact: true });
  const send = page.getByText("Ya completé el envío", { exact: true });
  const close = page.getByLabel("Tipo de avance").locator('option[value="closed_without_submission"]');
  await applications.click();
  await more.click();
  await progress.click();
  await expect(send).toHaveCount(0);
  await expect(close).toHaveCount(0);

  await postFixture(request, events, { type: "correction", key: "corrected", corrects_event_id: sent.id, notes: "El envío se registró por error", occurred_at: "2026-12-12T15:00:00Z" });
  await applications.click();
  await more.click();
  await progress.click();
  await expect(send).toBeVisible();
  await expect(close).toHaveCount(1);
});

test("en móvil, filtrar y volver al listado mantiene el contexto y el foco", async ({ page }) => {
  const title = "Desarrollador de integraciones de prueba";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await saveVacancy(page, title, "Se requiere experiencia con Python y SQL.", "https://example.com/vacante");

  const row = page.getByRole("button", { name: new RegExp(title) });
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeFocused();
  const original = page.getByRole("link", { name: "Publicación original" });
  await expect(original).toBeVisible();
  expect((await original.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(row).toBeHidden();
  await page.getByRole("button", { name: "Volver a las vacantes" }).press("Enter");
  await expect(row).toBeFocused();

  const recency = page.getByLabel("Vista de vacantes");
  const windowSize = page.getByLabel("Ventana de tiempo");
  await page.getByText("Filtros de vacantes: Todas", { exact: true }).click();
  await expect(windowSize).toBeHidden();
  await recency.selectOption("detected");
  await expect(windowSize).toBeEnabled();
  await windowSize.selectOption("6");
  await page.getByRole("button", { name: "Aplicar filtro" }).click();
  await expect(page.getByRole("heading", { name: "Vacantes en 6 horas 1" })).toBeFocused();
  await expect(row).toBeVisible();
  await page.getByText("Filtros de vacantes: Detectadas · 6 h", { exact: true }).click();
  await expect(windowSize).toHaveValue("6");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole("button", { name: "Mi perfil" })).toBeHidden();
  await page.getByText("Más", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Mi perfil" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Mi perfil", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Mi perfil" })).toBeHidden();
});

test("guardar criterios de búsqueda muestra el nombre antes de hacer la solicitud", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  const location = page.getByLabel("Ubicación (por ejemplo Remote)");
  const linkedIn = page.getByRole("checkbox", { name: "LinkedIn Requiere permiso" });
  await page.getByText(/Elegir fuentes ·/).click();
  await expect(location).toBeHidden();
  await linkedIn.check();
  await expect(location).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Autorizo la consulta experimental/ })).not.toBeChecked();
  await linkedIn.uncheck();
  const name = page.getByLabel("Nombre de los criterios");
  const save = page.getByRole("button", { name: "Guardar criterios", exact: true });
  await expect(name).toBeHidden();
  await save.click();
  await expect(name).toBeFocused();
  await expect(page.locator("#status")).toBeEmpty();
  await save.click();
  await expect(name).toBeFocused();
  await expect(page.getByText("Escribe un nombre para guardar estos criterios.")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(save).toBeFocused();
  await expect(name).toBeHidden();
  await save.click();
  await name.fill("Backend para revisar");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: "Buscar con criterios: Backend para revisar" })).toBeVisible();
  await expect(page.locator("#status")).toContainText("Criterios guardados");
});

test("Mercado avisa de la muestra limitada en meses con y sin ofertas", async ({ page, request }) => {
  const posted = "2025-08-05T14:00:00Z";
  const vacancy = await request.post("/api/jobs", {
    headers: { "idempotency-key": "vacante-mercado" },
    data: { title: "Desarrollador backend junior", location: "Remoto, Colombia", text: "Se requiere Python.", language: "es", posted_at: posted },
  });
  expect(vacancy.ok()).toBe(true);
  const refresh = await request.post("/api/market/refresh", {
    headers: { "idempotency-key": "actualizar-mercado" }, data: { opt_in: false },
  });
  expect(refresh.ok()).toBe(true);
  expect(await refresh.json()).toMatchObject({ status: "scarce" });

  await page.goto("/");
  await page.getByRole("button", { name: "Mercado", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: /Última actualización.*muestra limitada/ });
  await expect(page.getByText("Sin datos: 0 ofertas", { exact: true })).toBeVisible();
  await expect(notice).toBeVisible();

  await page.getByText("Cambiar búsqueda, mes o perfil", { exact: true }).click();
  await page.getByLabel("Mes", { exact: true }).selectOption(posted.slice(0, 7));
  await expect(page.getByText("Muestra: 1 oferta", { exact: true })).toBeVisible();
  await expect(notice).toBeVisible();
});

test("Resultados compara periodos con teclado y muestra los datos del grafico en una tabla", async ({ page, request }) => {
  async function post(path: string, data: object) {
    const response = await request.post("/api/" + path, {
      data, headers: { "idempotency-key": crypto.randomUUID() },
    });
    expect(response.status(), await response.text()).toBe(201);
    return await response.json() as { id: string };
  }

  for (const month of ["01", "02"]) {
    for (let index = 0; index < 5; index++) {
      const job = await post("jobs", { title: "Backend " + month + "-" + index, text: "Python y Docker", language: "es", work_mode: "remote" });
      const application = await post("applications", { vacancy_id: job.id });
      await post("applications/" + application.id + "/events", {
        type: "submitted", key: "send", asserted_completed: true, occurred_at: "2026-" + month + "-10T05:00:00Z",
      });
      if (month === "02") await post("applications/" + application.id + "/events", {
        type: "interview", key: "interview", notes: "Fixture", occurred_at: "2026-02-11T05:00:00Z",
      });
    }
  }

  // The form must interpret the entered values in Bogotá even on a device elsewhere.
  await page.goto("/");
  await page.getByRole("button", { name: "Resultados", exact: true }).click();
  await page.getByLabel(/Envíos desde/).fill("2026-01-01T00:00");
  await page.getByLabel(/Envíos hasta/).fill("2026-03-01T00:00");
  await page.getByRole("button", { name: "Actualizar informe" }).click();
  await expect(page.getByText(/Cohorte de envíos: 2026-01-01T00:00 a 2026-03-01T00:00/)).toBeVisible();
  const chart = page.getByRole("group", { name: "Configurar gráfico" });
  const period = chart.getByRole("combobox", { name: "Frecuencia" });
  await period.press("ArrowDown");
  await expect(period).toHaveValue("month");
  const metric = chart.getByRole("combobox", { name: "Métrica" });
  await metric.press("ArrowDown");
  await expect(metric).toHaveValue("rate");
  await expect(page.getByText("2026-02-01 a 2026-02-28 · 100 %", { exact: true })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "100 puntos porcentuales" })).toBeVisible();

  await expect(page.getByRole("listitem").filter({ hasText: "2026-02-01 a 2026-02-28" }).locator(".analytics-bar")).toBeVisible();
  const table = page.getByRole("table", { name: "Datos por periodo" });
  await expect(table.getByRole("row").filter({ hasText: "2026-01-01 a 2026-01-31" })).toContainText("0/5");
  await expect(table.getByRole("row").filter({ hasText: "2026-02-01 a 2026-02-28" })).toContainText("5/5");
  await page.locator("summary").filter({ hasText: "Por tecnología mencionada" }).click();
  await expect(page.getByRole("rowheader", { name: "Docker", exact: true })).toBeVisible();
});
