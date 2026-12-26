import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";
import { startServer } from "../src/server";

const cleanup: Array<() => void | Promise<void>> = [];
afterEach(async () => { for (const fn of cleanup.splice(0).reverse()) await fn(); });

test("Indeed details are bounded, preserve search order and fall back to the card on failure", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-details-"));
  const store = new Store(dir);
  cleanup.push(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  let active = 0, peak = 0;
  const cards = Array.from({ length: 6 }, (_, i) =>
    `<div data-jk="abc123${i}"><h2 class="jobTitle">Backend card ${i}</h2><a href="/viewjob?jk=abc123${i}">view</a></div>`).join("");
  const service = new SearchCoordinator(new Workspace(store), { fetch: async url => {
    const key = new URL(url).searchParams.get("jk");
    if (!key) return new Response(cards);
    peak = Math.max(peak, ++active);
    await Bun.sleep(key.endsWith("0") ? 15 : 1);
    active--;
    if (key.endsWith("1")) return new Response("", { status: 404 });
    return new Response(`<h1 class="jobTitle">Backend detail ${key.at(-1)}</h1><div id="jobDescriptionText">Build APIs</div>`);
  } });
  const run = await service.run({ sources: ["indeed"], keywords: ["backend"], location: "Remote", opt_in: true, include_details: true });
  expect(peak).toBe(4);
  expect(run.matches?.map(m => m.title)).toEqual(["Backend detail 0", "Backend card 1", "Backend detail 2", "Backend detail 3", "Backend detail 4", "Backend detail 5"]);
  expect(run.matches?.every(m => m.change === "new")).toBe(true);
});

test("conditional portal search requires opt-in and stores normalized provenance after confirmation", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-portal-integration-"));
  const store = new Store(dir); cleanup.push(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const workspace = new Workspace(store);
  let attempts = 0;
  const transport = async (url: string) => {
    attempts++;
    if (url.includes("seeMoreJobPostings")) return new Response(`<li data-entity-urn="urn:li:jobPosting:123456"><a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/123456"></a><h3 class="base-search-card__title">Backend Engineer</h3><h4 class="base-search-card__subtitle">Acme</h4><span class="job-search-card__location">Remote</span></li>`);
    return new Response(`<h1 class="top-card-layout__title">Backend Engineer</h1><a class="topcard__org-name-link" href="https://www.linkedin.com/company/acme">Acme</a><span class="topcard__flavor topcard__flavor--bullet">Remote</span><div class="show-more-less-html__markup">Build APIs<br>with TypeScript</div>`);
  };
  const service = new SearchCoordinator(workspace, { fetch: transport });
  const blocked = await service.run({ sources: ["linkedin"], keywords: ["backend"], location: "Remote" });
  expect(blocked.status).toBe("requires_user_action");
  expect(attempts).toBe(0);
  const run = await service.run({ sources: ["linkedin"], keywords: ["backend"], location: "Remote", opt_in: true, include_details: true });
  expect(run.status).toBe("success");
  expect(run.vacancy_ids).toHaveLength(1);
  expect(workspace.jobs()[0]).toMatchObject({ source: "linkedin", source_record_id: "123456", attribution: "LinkedIn" });
  expect(store.list("portal_snapshot")).toHaveLength(1);
});

test("la búsqueda guardada conserva filtros y requiere un permiso nuevo en cada ejecución", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-portal-preset-"));
  const store = new Store(dir); cleanup.push(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const requests: string[] = [];
  const search = new SearchCoordinator(new Workspace(store), { fetch: async url => { requests.push(url); return new Response("<html>Sin vacantes</html>"); } });
  const preset = search.savePreset({ name: "QA", sources: ["linkedin"], keywords: ["backend"], location: "Remote", remote: "remote", page: 2, limit: 5, jobage: 7, include_details: false, opt_in: true });
  expect(preset).not.toHaveProperty("opt_in");
  const withoutPermission = await search.run({ preset_id: preset.id });
  expect(withoutPermission.status).toBe("requires_user_action");
  expect(requests).toHaveLength(0);
  const allowed = await search.run({ preset_id: preset.id, opt_in: true });
  expect(allowed.criteria).toMatchObject({ location: "Remote", remote: "remote", page: 2, limit: 5, jobage: 7, include_details: false });
  expect(requests).toHaveLength(1);
  expect((await search.run({ preset_id: preset.id })).status).toBe("requires_user_action");
  expect(requests).toHaveLength(1);
});

test("HTTP source detail uses the same adapter and error contract", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-portal-http-"));
  const transport = async (url: string) => new Response(`<h1 class="top-card-layout__title">Backend Engineer</h1><a class="topcard__org-name-link" href="https://www.linkedin.com/company/acme">Acme</a><span class="topcard__flavor topcard__flavor--bullet">Remote</span><div class="show-more-less-html__markup">Build APIs</div>`);
  const app = startServer({ dataDir: dir, port: 0, sourceTransport: transport });
  cleanup.push(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
  const post = (body: unknown) => fetch(new URL("api/source-details", app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) });
  const blocked = await post({ source: "linkedin", id_or_url: "123456" });
  expect(blocked.status).toBe(400);
  expect(await blocked.json()).toMatchObject({ error: { code: "SOURCE_REQUIRES_USER_ACTION", source: "linkedin" } });
  const detail = await post({ source: "linkedin", id_or_url: "123456", opt_in: true });
  expect(detail.status).toBe(201);
  expect(await detail.json()).toMatchObject({ source: "linkedin", id: "123456", title: "Backend Engineer", policy_state: "conditional" });
});
