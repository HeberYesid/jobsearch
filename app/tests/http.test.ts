import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server";
import type { Application, ApplicationEvent } from "../src/domain/applications";

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const fn of cleanup.splice(0).reverse()) await fn(); });

test("job recency filters before pagination and keeps the default order and envelope", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-http-recency-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const app = startServer({ dataDir: dir, port: 0, clock: () => Date.parse("2026-12-01T15:00:00Z") });
  cleanup.push(() => app.close());
  for (const [title, posted_at] of [["Recent", "2026-12-01T12:00:00Z"], ["Old", "2026-11-01T15:00:00Z"]]) {
    const response = await fetch(new URL("api/jobs", app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify({ title, text: "Synthetic", language: "en", posted_at }) });
    expect(response.status).toBe(201);
  }
  const get = (query: string) => fetch(new URL(`api/jobs?${query}`, app.url));
  expect(await (await get("limit=1")).json()).toMatchObject({ items: [{ title: "Old" }], total: 2, offset: 0, limit: 1 });
  expect(await (await get("limit=1&recency=published&window_hours=6")).json()).toMatchObject({ items: [{ title: "Recent", dates: { original_publication: { value: "2026-12-01T12:00:00Z", precision: "instant" } } }], total: 1, offset: 0, limit: 1 });
  expect(await (await get("offset=1&recency=published&window_hours=6")).json()).toMatchObject({ items: [], total: 1 });
  expect((await get("recency=published&window_hours=12")).status).toBe(400);
});

test("application pages apply descending order to all records before slicing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-application-pages-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const app = startServer({ dataDir: dir, port: 0 });
  cleanup.push(() => app.close());
  const items: Application[] = Array.from({ length: 103 }, (_, index) => ({
    id: `application-${index}`, vacancy_id: `job-${index}`, observation_id: `observation-${index}`,
    stage: "preparing", profile_version: null, created_at: "2026-11-10T15:30:00Z", next_action: null, due_at: null,
  }));
  app.store.atomic(() => { for (const item of items) app.store.insert("application", item); });
  const get = async (query: string) => {
    const response = await fetch(new URL(`api/applications?${query}`, app.url));
    expect(response.status).toBe(200);
    return response.json();
  };
  const descending = items.toReversed();
  expect(await get("order=desc&limit=100")).toEqual({ items: descending.slice(0, 100), total: 103, offset: 0, limit: 100 });
  expect(await get("order=desc&offset=100&limit=100")).toEqual({ items: descending.slice(100), total: 103, offset: 100, limit: 100 });
  expect(await get("offset=100&limit=100")).toEqual({ items: items.slice(100), total: 103, offset: 100, limit: 100 });
});

test("el servidor conserva el puerto preferido y solo cambia si está ocupado", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-ports-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const occupied = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("otro servicio") });
  cleanup.push(() => occupied.stop(true));
  const port = occupied.port!;
  expect(() => startServer({ dataDir: join(dir, "strict"), port })).toThrow();
  const fallback = startServer({ dataDir: join(dir, "fallback"), port, fallbackOnOccupied: true });
  try {
    expect(Number(new URL(fallback.url).port)).toBeGreaterThan(port);
    expect((await fetch(fallback.url)).status).toBe(200);
  } finally { await fallback.close(); }
  await occupied.stop(true);
  const preferred = startServer({ dataDir: join(dir, "preferred"), port, fallbackOnOccupied: true });
  cleanup.push(() => preferred.close());
  expect(Number(new URL(preferred.url).port)).toBe(port);
  expect(() => startServer({ dataDir: join(dir, "invalid"), port: NaN, fallbackOnOccupied: true })).toThrow("JOBSEARCH_PORT");
});

test("accepted assistant notes remain readable after restart and show when their sources change", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-http-notes-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  let app = startServer({ dataDir: dir, port: 0 }); cleanup.push(() => app.close());
  const post = async (path: string, input: unknown) => {
    const response = await fetch(new URL(`api/${path}`, app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(input) });
    expect(response.status).toBe(201); return response.json() as Promise<{ id: string; observation_id?: string; output_schema?: Record<string, unknown> }>;
  };
  const profile = await post("profile/versions", { approved: true, source_summary: "Synthetic notes fixture", preferences: {}, claims: [], evidence: [] });
  const posting = { title: "Synthetic internship", text: "Java required", language: "es", url: "https://example.org/notes-fixture" };
  const job = await post("jobs", posting);
  const packet = await post("assistant-packets", { profile_version: profile.id, vacancy_id: job.id, language: "es", claim_ids: [], operation: "review_notes" });
  const preview = await post("assistant-imports/preview", { ...packet.output_schema, packet_id: packet.id, notes: "Synthetic retained note" });
  await post("assistant-imports/accept", { preview_id: preview.id, accepted: true });
  let response = await fetch(new URL(`api/jobs/${job.id}/reviewed-notes`, app.url));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([expect.objectContaining({ notes: "Synthetic retained note", stale: false, operation: "review_notes" })]);
  await app.close(); app = startServer({ dataDir: dir, port: 0 });
  await post("jobs", { ...posting, text: "Changed mandatory conditions" });
  response = await fetch(new URL(`api/jobs/${job.id}/reviewed-notes`, app.url));
  expect(await response.json()).toEqual([expect.objectContaining({ notes: "Synthetic retained note", stale: true, profile_version: profile.id, job_observation_id: job.observation_id })]);
});

test("HTTP manual flow preserves unknowns and timeline, rejects fabricated submission and oversize input; CLI uses this server", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-http-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const app = startServer({ dataDir: dir, port: 0 }); cleanup.push(() => app.close());
  async function post(path: string, body: unknown, key: string = crypto.randomUUID()) {
    return fetch(new URL(path, app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key, origin: new URL(app.url).origin }, body: JSON.stringify(body) });
  }
  const result = await post("api/jobs", { title: "Práctica", text: "Synthetic backend internship", language: "es" }, "job-1");
  expect(result.status).toBe(201);
  const job = await result.json() as { id: string; salary: null };
  expect(job.salary).toBeNull();
  const retry = await post("api/jobs", { title: "Práctica", text: "Synthetic backend internship", language: "es" }, "job-1");
  expect(await retry.json()).toEqual(job);
  const application = await (await post("api/applications", { vacancy_id: job.id })).json() as { id: string };
  const rejected = await post(`api/applications/${application.id}/events`, { type: "submitted", key: "submit-invalid" });
  expect(rejected.status).toBe(400);
  const downloaded = await post(`api/applications/${application.id}/events`, { type: "download", key: "download", notes: "Candidate downloaded content" });
  expect(downloaded.status).toBe(201);
  const before = await (await fetch(new URL(`api/applications/${application.id}`, app.url))).json() as { application: { stage: string } };
  expect(before.application.stage).toBe("preparing");
  const sent = await post(`api/applications/${application.id}/events`, { type: "submitted", key: "real-submit", asserted_completed: true, occurred_at: "2026-11-10T15:30:00Z", notes: "Synthetic completed submission assertion" });
  expect(sent.status).toBe(201);
  expect((await post("api/jobs", { text: "x".repeat(1_100_000) })).status).toBe(413);
  const child = Bun.spawn([process.execPath, "src/cli.ts", "health"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, JOBSEARCH_PORT: new URL(app.url).port }, stdout: "pipe", stderr: "pipe" });
  expect(await new Response(child.stdout).text()).toContain('"status":"ready"');
  expect(await child.exited).toBe(0);
  const report = Bun.spawn([process.execPath, "src/cli.ts", "report", "--format", "html"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, JOBSEARCH_PORT: new URL(app.url).port }, stdout: "pipe", stderr: "pipe" });
  expect(await new Response(report.stdout).text()).toContain("<!doctype html>");
  expect(await report.exited).toBe(0);
});

test("la evaluación usa solo la lista guardada para ese perfil y esa publicación", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-http-inventory-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const app = startServer({ dataDir: dir, port: 0 }); cleanup.push(() => app.close());
  const post = (path: string, body: unknown, key = crypto.randomUUID()) => fetch(new URL(`api/${path}`, app.url), {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body),
  });
  const create = async (path: string, body: unknown) => {
    const response = await post(path, body);
    expect(response.status).toBe(201);
    return response.json() as Promise<{ id: string; observation_id: string }>;
  };
  const profileInput = { approved: true, source_summary: "Prueba de inventario", preferences: {}, claims: [], evidence: [] };
  const profile = await create("profile/versions", profileInput);
  const posting = { title: "Práctica", text: "Se requiere:\nPython. Docker es deseable.", language: "es", url: "https://example.org/inventario" };
  const job = await create("jobs", posting);
  const context = { profile_version: profile.id, vacancy_id: job.id, job_observation_id: job.observation_id };
  const requirement = { id: "python", text: "Se requiere: Python.", locator: "Primera frase", category: "skill", priority: "required", outcome: "unknown", rationale: "Falta evidencia" };
  const flags = { inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  expect((await post("evaluations", { ...context, ...flags, requirements: [requirement] })).status).toBe(400);
  const inventory = await create("requirement-inventories", { ...context, requirements: [requirement] });
  const evaluation = { ...context, ...flags, requirement_inventory_id: inventory.id };

  const replacement = { ...requirement, text: "Docker es deseable.", priority: "preferred" };
  expect((await post("evaluations", { ...evaluation, requirements: [replacement] })).status).toBe(400);
  const other = await create("jobs", { ...posting, url: "https://example.org/otra-vacante" });
  expect((await post("evaluations", { ...evaluation, vacancy_id: other.id, job_observation_id: other.observation_id })).status).toBe(409);
  const key = crypto.randomUUID(), result = await post("evaluations", evaluation, key);
  expect(result.status).toBe(201);
  const saved = await result.json();
  expect(saved).toMatchObject({ requirement_inventory_id: inventory.id, tier: "needs_information",
    results: [{ text: requirement.text, priority: "required", quote_source: { start: 0, end: requirement.text.length } }] });
  expect(await (await post("evaluations", evaluation, key)).json()).toEqual(saved);
  expect(await (await fetch(new URL("api/evaluations", app.url))).json()).toHaveLength(1);

  const newProfile = await create("profile/versions", profileInput);
  expect((await post("evaluations", { ...evaluation, profile_version: newProfile.id })).status).toBe(409);
  expect((await post("evaluations", evaluation)).status).toBe(409);
  const freshInventory = await create("requirement-inventories", { ...context, profile_version: newProfile.id, requirements: [requirement] });
  await create("jobs", { ...posting, text: `${posting.text} Se amplió el plazo.` });
  expect((await post("evaluations", { ...evaluation, profile_version: newProfile.id, requirement_inventory_id: freshInventory.id })).status).toBe(409);
});

test("reintentar una actualización tras reiniciar conserva una sola entrada y rechaza reutilizar la clave con otro contenido", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-http-retry-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  let app = startServer({ dataDir: dir, port: 0 });
  cleanup.push(() => app.close());
  const post = (path: string, body: unknown, key: string = crypto.randomUUID()) => fetch(new URL(path, app.url), {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body),
  });
  const vacancy = await post("api/jobs", { title: "Vacante ficticia", text: "Se requiere SQL.", language: "es" });
  expect(vacancy.status).toBe(201);
  const job = await vacancy.json() as { id: string };
  const preparation = await post("api/applications", { vacancy_id: job.id });
  expect(preparation.status).toBe(201);
  const application = await preparation.json() as Application;
  const detailPath = `api/applications/${application.id}`;
  const key = crypto.randomUUID();
  const action = { type: "next_action", key: "candidate-next-action", notes: "Revisar los entregables" };
  const initial = await post(`${detailPath}/events`, action, key);
  expect(initial.status).toBe(201);
  const saved = await initial.json() as ApplicationEvent;

  await app.close();
  app = startServer({ dataDir: dir, port: 0 });
  const retry = await post(`${detailPath}/events`, action, key);
  expect(retry.status).toBe(201);
  expect(await retry.json()).toEqual(saved);
  const conflict = await post(`${detailPath}/events`, { ...action, key: "another-next-action", notes: "Otro contenido" }, key);
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ error: { code: "IDEMPOTENCY_CONFLICT", retryable: false } });
  const detail = await fetch(new URL(detailPath, app.url));
  expect(detail.status).toBe(200);
  const { application: current, timeline } = await detail.json() as { application: Application; timeline: ApplicationEvent[] };
  expect(current).toMatchObject({ stage: "preparing", next_action: "Revisar los entregables" });
  expect(timeline.filter(event => event.type === "next_action")).toEqual([saved]);
});

test("concurrent retries share one search run and backup waits until acquisition is idle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-http-concurrent-")); cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  let release!: () => void, started!: () => void, attempts = 0;
  const gate = new Promise<void>(resolve => { release = resolve; }), entered = new Promise<void>(resolve => { started = resolve; });
  const app = startServer({ dataDir: join(dir, "local"), port: 0, sourceTransport: async () => { attempts++; started(); await gate; return Response.json({ jobs: [] }); } }); cleanup.push(() => app.close());
  const post = (path: string, body: unknown, key: string) => fetch(new URL(path, app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body) });
  const criteria = { sources: ["remotive"], keywords: ["backend"] }, first = post("api/search-runs", criteria, "same-search");
  await entered;
  try {
    expect((await post("api/backups", {}, "backup-during-search")).status).toBe(409);
    const second = post("api/search-runs", criteria, "same-search"); release();
    const [a, b] = await Promise.all([first, second]); expect(a.status).toBe(201); expect(b.status).toBe(201);
    expect(await a.json()).toEqual(await b.json()); expect(attempts).toBe(1);
  } finally { release(); await first; }
});
