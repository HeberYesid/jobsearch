import { expect, test } from "@playwright/test";
// @ts-expect-error The unpacked extension ships directly executable JavaScript.
import { inspectForm } from "../extension/autofill/form.js";

test.use({ channel: "chromium" });

test("previews without filling and only fills selected, unchanged contact fields", async ({ page }) => {
  const target = "http://127.0.0.1:3219/synthetic";
  await page.route(target, route => route.fulfill({
    contentType: "text/html",
    body: `<form onsubmit="throw new Error('Unexpected submission')">
      <input type="hidden" id="csrf" name="csrf" value="synthetic-csrf">
      <label>Full name <input id="name" autocomplete="name"></label>
      <label>Email <input id="email" type="email"></label>
      <label>Phone <input id="phone" type="tel" value="existing"></label>
      <label>National ID <input id="identity"></label>
      <label>CV <input id="cv" type="file"></label>
      <button>Submit</button></form>`,
  }));
  await page.goto(target);
  const run = (operation: string, keys: string[], values = {}) => page.evaluate(
    ({ source, target, operation, keys, values }) => (0, eval)(`(${source})`)(target, "en", keys, operation, "test-preview", values),
    { source: inspectForm.toString(), target, operation, keys, values },
  );
  const keys = ["name", "email", "phone"];
  expect(await run("preview", keys)).toEqual([{ key: "name", label: "Full name" }, { key: "email", label: "Email" }]);
  await expect(page.locator("#csrf")).toHaveValue("synthetic-csrf");
  await expect(page.locator("#name")).toHaveValue("");
  await page.locator("#email").evaluate(input => input.replaceWith(input.cloneNode()));
  expect(await run("apply", ["name", "email"], { name: "Example Person", email: "test@example.invalid" })).toEqual(["name"]);
  await expect(page.locator("#name")).toHaveValue("Example Person");
  await expect(page.locator("#csrf")).toHaveValue("synthetic-csrf");
  await expect(page.locator("#email")).toHaveValue("");
  await expect(page.locator("#phone")).toHaveValue("existing");
  await expect(page.locator("#identity")).toHaveValue("");
  await expect(page.locator("#cv")).toHaveValue("");
});

test("rescans dynamic controls and preserves sensitive and existing values", async ({ page }) => {
  const target = "http://127.0.0.1:3219/dynamic";
  await page.route(target, route => route.fulfill({ contentType: "text/html", body: `
    <form id="form"><label>LinkedIn <input id="linkedin" type="url"></label>
    <label>GitHub <input id="github" value="existing"></label>
    <label>Education <textarea id="education"></textarea></label>
    <label>Years of experience <input id="years" type="number" min="0"></label>
    <label>Work modality <select id="modality"><option value="">Choose</option><option value="r">Remote</option></select></label>
    <fieldset><legend>Schedule?</legend><label>Full time <input id="full" name="schedule" type="radio"></label>
    <label>Part time <input name="schedule" type="radio"></label></fieldset>
    <label>Portfolio available? <input id="portfolio" type="checkbox"></label>
    <label>National ID <input id="identity"></label><input type="file" id="cv">
    <button>Submit</button></form>
    <script>
      window.submissions = 0;
      form.addEventListener("submit", event => { event.preventDefault(); window.submissions++; });
      education.addEventListener("input", () => form.insertAdjacentHTML("beforeend",
        '<label>Describe your experience <textarea id="experience"></textarea></label>'), { once: true });
    </script>` }));
  await page.goto(target);
  const values = { linkedin: "https://www.linkedin.com/in/example", github: "https://github.com/example",
    education: "Synthetic degree", years: "2", modality: "Remote", schedule: "Full time", portfolio: "Yes",
    identity: "example", experience: "Synthetic experience" };
  const questions = { education: "Education", years: "Years of experience", modality: "Work modality",
    schedule: "Schedule?", portfolio: "Portfolio available?", identity: "National ID", experience: "Describe your experience" };
  const run = (operation: string, keys = Object.keys(values)) => page.evaluate(
    ({ source, target, operation, keys, values, questions }) =>
      (0, eval)(`(${source})`)(target, "en", keys, operation, "synthetic", values, questions),
    { source: inspectForm.toString(), target, operation, keys, values, questions },
  );
  const before = await run("preview");
  expect(before.map((field: { key: string }) => field.key)).toEqual(["linkedin", "education", "years", "modality", "schedule", "portfolio"]);
  await expect(page.locator("#education")).toHaveValue("");
  await page.locator("#modality option").last().evaluate(option => option.replaceWith(option.cloneNode(true)));
  expect(await run("apply", ["education", "modality", "schedule", "portfolio"])).toEqual(["education", "schedule", "portfolio"]);
  expect((await run("preview")).map((field: { key: string }) => field.key)).toEqual(["linkedin", "years", "modality", "experience"]);
  expect(await run("apply", ["linkedin", "years", "modality", "experience"])).toEqual(["linkedin", "years", "modality", "experience"]);
  await expect(page.locator("#experience")).toHaveValue("Synthetic experience");
  await expect(page.locator("#full")).toBeChecked();
  await expect(page.locator("#portfolio")).toBeChecked();
  await expect(page.locator("#github")).toHaveValue("existing");
  await expect(page.locator("#identity")).toHaveValue("");
  await expect(page.locator("#cv")).toHaveValue("");
  expect(await page.evaluate(() => Reflect.get(window, "submissions"))).toBe(0);
});

test("loads the MV3 popup and fills a synthetic page through browser APIs", async () => {
  const { chromium } = await import("@playwright/test");
  const { cp, mkdtemp, readFile, rm, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { createServer } = await import("node:http");
  const folder = await mkdtemp(join(tmpdir(), "autofill-chromium-"));
  const extension = join(folder, "extension");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  let sender: string | undefined;
  const server = createServer((request, response) => {
    if (request.url === "/api/autofill/redeem") {
      sender = request.headers.origin;
      const chunks: Buffer[] = [];
      request.on("data", chunk => chunks.push(chunk));
      request.on("end", () => {
        const { operation } = JSON.parse(Buffer.concat(chunks).toString());
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(operation === "connect" ? {
          session: "synthetic", payload: { schema: "jobsearch-autofill-v1", target, vacancy: "Synthetic", company: null,
            language: "en", cv: null, contact: { name: "Example Person" }, questions: [] },
        } : { approved: true }));
      });
    } else {
      response.setHeader("content-type", "text/html");
      response.end('<form><label>Full name <input id="name"></label><button>Submit</button></form>');
    }
  });
  let target = "";
  try {
    await cp(resolve("extension/autofill"), extension, { recursive: true });
    const manifestPath = join(extension, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    // Open the popup as a normal test tab and identify the extension without browser UI.
    manifest.permissions.push("tabs");
    manifest.host_permissions = manifest.optional_host_permissions;
    delete manifest.optional_host_permissions;
    manifest.background = { service_worker: "test-worker.js" };
    await writeFile(manifestPath, JSON.stringify(manifest));
    await writeFile(join(extension, "test-worker.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    await new Promise<void>((done, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", done); });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing fixture port");
    target = `http://127.0.0.1:${address.port}/synthetic`;
    context = await chromium.launchPersistentContext(join(folder, "profile"), {
      channel: "chromium", args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const origin = worker.url().replace(/\/[^/]+$/, "");
    const form = await context.newPage();
    await form.goto(target);
    const popup = await context.newPage();
    await popup.goto(origin + "/popup.html");
    await popup.evaluate(url => {
      const tabs = Reflect.get(globalThis, "chrome").tabs;
      const query = tabs.query.bind(tabs);
      tabs.query = () => query({ url });
    }, target);
    await popup.locator("#port").fill(String(address.port));
    await popup.locator("#code").fill("00000000-0000-4000-8000-000000000001");
    await popup.locator("#connect").click();
    await expect(popup.locator("#status")).toContainText("Conexión autorizada");
    expect(sender).toBe(origin);
    await popup.locator("#preview").click();
    await expect(form.locator("#name")).toHaveValue("");
    await popup.locator("#fields input").check();
    await popup.locator("#apply").click();
    await expect(form.locator("#name")).toHaveValue("Example Person");
  } finally {
    await context?.close();
    server.closeAllConnections();
    await new Promise<void>(done => server.close(() => done()));
    await rm(folder, { recursive: true, force: true });
  }
});
