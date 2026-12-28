import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server";

import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";
import { WatchedBoards } from "../src/services/watched-boards";
import { Schedules } from "../src/services/schedules";
import { RadarNotifications } from "../src/services/radar-notifications";

const hour = 3_600_000;
const at = Date.parse("2026-12-01T12:00:00Z");

test("Greenhouse and Lever EU use independent boards, detect reappearance and send only through the injected transport", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-radar-")), store = new Store(dir);
  let time = at;
  let rows = [{ id: 1, title: "Backend Engineer", absolute_url: "https://job-boards.greenhouse.io/demo/jobs/1",
    location: { name: "Remote, Colombia" }, first_published: "2026-10-01T00:00:00Z", content: "Build APIs" }];
  const initial = rows[0]!;
  const calls: string[] = [], deliveries: unknown[] = [];
  const search = new SearchCoordinator(new Workspace(store, () => time), { clock: () => time, fetch: async url => {
    calls.push(url);
    return url.includes("greenhouse") ? Response.json({ jobs: rows, meta: { total: rows.length } }) : Response.json([]);
  } });
  const notifications = new RadarNotifications(store, async (_url, init) => {
    deliveries.push(JSON.parse(String(init?.body)));
    return Response.json({ ok: true });
  }, { JOBSEARCH_RADAR_TELEGRAM_TOKEN: "123:fixture", JOBSEARCH_RADAR_TELEGRAM_CHAT_ID: "456" }, () => time);
  const boards = new WatchedBoards(new Workspace(store, () => time), search, () => time, notifications);
  try {
    notifications.save({ telegram_enabled: true });
    const save = (url: string) => boards.save({ name: "Demo", url, keywords: ["backend"] });
    const greenhouse = save("https://job-boards.greenhouse.io/demo"), lever = save("https://jobs.eu.lever.co/demo");
    expect(() => save("https://boards.greenhouse.io/demo")).toThrow();
    expect(await boards.refresh(greenhouse.id)).toMatchObject({ status: "success", new_alerts: 0 });
    expect(boards.list()[0]?.signals?.[0]?.signals).toEqual(["old"]);
    expect(await boards.refresh(greenhouse.id)).toMatchObject({ status: "cached" });
    expect(await boards.refresh(lever.id)).toMatchObject({ status: "success" });
    expect(calls[1]).toBe("https://api.eu.lever.co/v0/postings/demo?mode=json");
    time += 6 * hour;
    rows = [{ ...initial, content: "Build backend services" }];
    await boards.refresh(greenhouse.id);
    expect(boards.list()[0]?.signals?.[0]?.signals).toEqual(["changed", "old"]);
    time += 6 * hour;
    rows = [];
    await boards.refresh(greenhouse.id);
    time += 6 * hour;
    rows = [initial];
    expect(await boards.refresh(greenhouse.id)).toMatchObject({ status: "success", new_alerts: 1 });
    expect(boards.alerts()).toEqual([expect.objectContaining({ kind: "reopened" })]);
    expect(deliveries).toEqual([{ chat_id: "456", text: expect.stringContaining("1 aviso") }]);
    expect(JSON.stringify(notifications.settings())).not.toContain("fixture");
    expect(calls[0]).toBe("https://boards-api.greenhouse.io/v1/boards/demo/jobs?content=true");
  } finally { await search.close(); store.close(); rmSync(dir, { recursive: true, force: true }); }
});
function posting(board: string, number: number, overrides = {}) {
  const jobUrl = `https://jobs.ashbyhq.com/${board}/07be99ec-8e87-4b14-a008-${String(number).padStart(12, "0")}`;
  return { title: "Backend Engineer", location: "Colombia", workplaceType: "Remote", isRemote: true, isListed: true,
    descriptionPlain: "Build APIs for our platform.", publishedAt: "2026-12-01T11:00:00Z", jobUrl, applyUrl: `${jobUrl}/application`, ...overrides };
}

test("Ashby baseline, partial failure and replay preserve inventory and create a single durable alert", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-watch-"));
  let time = at, response = () => Response.json({ apiVersion: "1", jobs: [posting("acme", 1)] });
  const calls: string[] = [];
  const options = { dataDir: dir, port: 0, clock: () => time, sourceTransport: async (url: string, init?: RequestInit) => {
    expect(url).toBe("https://api.ashbyhq.com/posting-api/job-board/acme");
    expect(init?.redirect).toBe("manual"); calls.push(url); return response();
  } };
  let app = startServer(options);
  const get = <T = unknown>(path: string) => fetch(new URL(`api/${path}`, app.url)).then(r => r.json()) as Promise<T>;
  const post = async <T = unknown>(path: string, input: unknown, status = 201) => {
    const result = await fetch(new URL(`api/${path}`, app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(input) });
    expect(result.status).toBe(status);
    return result.json() as Promise<T>;
  };
  try {
    await post("watched-boards", { name: "Acme", url: "https://jobs.ashbyhq.com.example.org/acme", keywords: ["backend"] }, 400);
    const board = await post<{ id: string; automatic: boolean }>("watched-boards", { name: "Acme", url: "https://jobs.ashbyhq.com/acme", keywords: ["backend", "engineer"] });
    expect(board.automatic).toBe(false);
    const refresh = () => post(`watched-boards/${board.id}/refresh`, {});
    expect(await refresh()).toMatchObject({ status: "success", count: 1 });
    expect((await get<unknown[]>("job-alerts")).length).toBe(0);
    expect(await refresh()).toMatchObject({ status: "cached", count: 1 });
    expect(calls).toHaveLength(1);
    time += hour;
    response = () => Response.json({ apiVersion: "1", jobs: [posting("acme", 2), { isListed: true }] });
    expect(await refresh()).toMatchObject({ status: "failed" });
    expect((await get<{ total: number }>("jobs")).total).toBe(1);
    time += hour;
    response = () => Response.json({ apiVersion: "1", jobs: [
      posting("acme", 1, { title: "Backend Developer" }),
      posting("acme", 2, { publishedAt: undefined, descriptionHtml: '<p>Apply by emailing <a href="mailto:hiring@example.org">our recruiting team</a>.</p>' }),
      posting("acme", 3, { location: "Remote (US)" }), posting("acme", 4, { isListed: false }),
      posting("acme", 5, { location: "Remote" }), posting("acme", 6, { location: "LATAM (Mexico or Brazil)" }),
      posting("acme", 7, { location: "Bogotá, Colombia", workplaceType: "Hybrid" }),
      posting("acme", 8, { location: "LATAM", descriptionPlain: "Candidates must be based in Mexico or Brazil. Build APIs." }),
    ] });
    expect(await refresh()).toMatchObject({ status: "success", count: 7 });
    const [alert] = await get<[{ id: string; vacancy_id: string }]>("job-alerts");
    expect(await get("job-alerts")).toHaveLength(1);
    expect(await get(`jobs/${alert.vacancy_id}`)).toMatchObject({ dates: { original_publication: null, latest_publication: null, first_detected: { value: "2026-12-01T14:00:00.000Z" } } });
    expect(await get(`jobs/${alert.vacancy_id}/hiring-contact`)).toMatchObject({ status: "published", contact: { address: "hiring@example.org", excerpt: expect.stringContaining("recruiting team") } });
    const jobs = await get<{ items: { title: string; location: string; dates: unknown; colombia_eligibility: string }[] }>("jobs");
    expect(jobs.items.find(job => job.title === "Backend Developer")?.dates).toMatchObject({ original_publication: null, latest_publication: { value: "2026-12-01T11:00:00Z" } });
    expect(jobs.items.find(job => job.location === "Remote (US)")?.colombia_eligibility).toBe("incompatible");
    expect(jobs.items.find(job => job.location === "Remote")?.colombia_eligibility).toBe("unknown");
    expect(jobs.items.find(job => job.location === "LATAM (Mexico or Brazil)")?.colombia_eligibility).toBe("incompatible");
    expect(jobs.items.find(job => job.location === "Bogotá, Colombia")).toMatchObject({ work_mode: "hybrid", colombia_eligibility: "incompatible" });
    expect(jobs.items.find(job => job.location === "LATAM")?.colombia_eligibility).toBe("incompatible");
    expect((await get<{ total: number }>("jobs?recency=published&window_hours=24")).total).toBe(0);
    const confirmed = await post<{ observation_id: string }>(`jobs/${alert.vacancy_id}/language-review`, { language: "es" });
    expect(await get(`jobs/${alert.vacancy_id}/hiring-contact`)).toMatchObject({ status: "published", contact: { observation_id: confirmed.observation_id } });
    await post(`job-alerts/${alert.id}/read`, {});
    time += hour;
    response = () => Response.json({ apiVersion: "1", jobs: [posting("acme", 2, { publishedAt: "2026-12-01T15:00:00Z" }), posting("acme", 1, { title: "Backend Developer" })] });
    await refresh();
    time += hour;
    await refresh();
    expect((await get<{ observations: unknown[] }>(`jobs/${alert.vacancy_id}`)).observations).toHaveLength(3);
    await app.close();
    app = startServer(options);
    expect(await get<unknown[]>("job-alerts")).toEqual([expect.objectContaining({ id: alert.id, read_at: expect.any(String) })]);
    expect((await get<{ total: number }>("applications")).total).toBe(0);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("two boards share spacing, Retry-After and the search lock; closing aborts an in-flight request", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-watch-budget-")), store = new Store(dir);
  let time = at;
  const requests: string[] = [];
  let entered!: () => void;
  const pending = new Promise<void>(resolve => { entered = resolve; });
  const workspace = new Workspace(store, () => time);
  const search = new SearchCoordinator(workspace, { clock: () => time, fetch: async (raw, init) => {
    const slug = raw.split("/").at(-1)!;
    requests.push(slug);
    if (requests.length === 1) return Response.json({}, { status: 429, headers: { "retry-after": "7200" } });
    if (requests.length === 2) return Response.json({ apiVersion: "1", jobs: [] });
    entered();
    return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("Canceled")), { once: true }));
  } });
  const boards = new WatchedBoards(workspace, search, () => time), schedules = new Schedules(store, search, () => time, boards);
  try {
    const save = (slug: string, automatic = false) => boards.save({ name: slug, url: `https://jobs.ashbyhq.com/${slug}`, automatic, keywords: ["backend"] });
    const a = save("a"), b = save("b", true);
    expect(await boards.refresh(a.id)).toMatchObject({ status: "deferred_quota", code: "RATE_LIMITED", next_allowed_at: "2026-12-01T14:00:00.000Z" });
    time += hour;
    await schedules.tick();
    expect(boards.list()[1]?.last_result).toMatchObject({ status: "deferred_quota", next_allowed_at: "2026-12-01T14:00:00.000Z" });
    expect(requests).toEqual(["a"]);
    time += hour;
    await schedules.tick();
    expect(boards.list()[1]?.last_result).toMatchObject({ status: "success", count: 0 });
    expect(await boards.refresh(a.id)).toMatchObject({ status: "deferred_quota", next_allowed_at: "2026-12-01T14:00:05.000Z" });
    expect(await boards.refresh(b.id)).toMatchObject({ status: "cached", count: 0 });
    time += 5_000;
    const running = boards.refresh(a.id);
    await pending;
    await expect(boards.refresh(b.id)).rejects.toThrow("Ya hay una búsqueda en curso");
    await expect(search.run({ sources: ["remotive"], keywords: ["backend"] })).rejects.toThrow("Ya hay una búsqueda en curso");
    await schedules.close();
    expect(await running).toMatchObject({ status: "canceled" });
    expect(requests).toEqual(["a", "b", "a"]);
    expect(boards.list()[0]?.last_complete_at).toBeNull();
  } finally { await schedules.close(); store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("confirmed submissions and expiry suppress alerts; a merge preserves the read state", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-watch-merge-")), store = new Store(dir);
  let time = at, jobs: ReturnType<typeof posting>[] = [];
  const workspace = new Workspace(store, () => time), search = new SearchCoordinator(workspace, {
    clock: () => time, fetch: async () => Response.json({ apiVersion: "1", jobs }),
  });
  const boards = new WatchedBoards(workspace, search, () => time);
  try {
    const board = boards.save({ name: "Acme", url: "https://jobs.ashbyhq.com/acme", keywords: ["backend", "engineer"] });
    await boards.refresh(board.id);
    const save = (number: number, expires_at?: string) => workspace.captureJob({ title: "Backend Engineer", text: "Source text", language: "en", url: posting("acme", number).jobUrl, expires_at });
    const application = workspace.prepare(save(1).id);
    workspace.event(application.id, { type: "submitted", occurred_at: "2026-12-01T11:00:00Z", key: "sent", asserted_completed: true });
    const expired = save(2, "2026-12-01T12:00:00Z");
    const unavailable = save(5);
    store.update("job", { ...unavailable, verification: "closed_observed" });
    time += hour;
    jobs = [1, 2, 3, 4, 5].map(number => posting("acme", number));
    expect(await boards.refresh(board.id)).toMatchObject({ status: "success", new_alerts: 2 });
    expect(workspace.job(expired.id).expired).toBe(true);
    expect(workspace.job(unavailable.id).verification).toBe("closed_observed");
    const [a, b] = boards.alerts();
    boards.read(b!.id);
    workspace.duplicateDecision(a!.vacancy_id, { secondary_id: b!.vacancy_id, action: "merge", reason: "Verified same vacancy", confirmed: true });
    expect(boards.alerts()).toEqual([expect.objectContaining({ read_at: expect.any(String), vacancy_id: a!.vacancy_id })]);
  } finally { await search.close(); store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("reopening recovers one due refresh without replaying the hours the app was closed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-watch-reopen-"));
  let time = at;
  const requests: string[] = [];
  const options = { dataDir: dir, port: 0, clock: () => time, sourceTransport: async (url: string) => {
    requests.push(url);
    return Response.json({ apiVersion: "1", jobs: [] });
  } };
  let app = startServer(options);
  try {
    const response = await fetch(new URL("api/watched-boards", app.url), { method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({ name: "Reopen fixture", url: "https://jobs.ashbyhq.com/reopen", keywords: ["backend"], automatic: true }) });
    expect(response.status).toBe(201);
    expect(requests).toEqual([]);
    await app.close();
    time += 8 * hour;
    app = startServer(options);
    try {
      const rows = await fetch(new URL("api/watched-boards", app.url)).then(r => r.json());
      expect(rows).toEqual([expect.objectContaining({ last_complete_at: "2026-12-01T20:00:00.000Z", next_due_at: "2026-12-01T21:00:00.000Z" })]);
    } finally { await app.close(); }
    expect(requests).toEqual(["https://api.ashbyhq.com/posting-api/job-board/reopen"]);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});
