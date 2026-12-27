import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { radarCatalog } from "../src/services/radar-catalog";
import { parseWatchedSource, watchedJobs, watchedPolicy } from "../src/acquisition/watched-sources";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";
import { WatchedBoards } from "../src/services/watched-boards";
import { RadarNotifications } from "../src/services/radar-notifications";
import { runBackground } from "../src/background";

test("catálogo Workable, inventario, avisos, deduplicación y ejecución programada con transportes simulados", async () => {
  const dir = mkdtempSync(join(tmpdir(), "radar-plan-"));
  let now = Date.parse("2026-12-27T12:00:00Z");
  const clock = () => now;
  const [entry] = radarCatalog;
  const source = parseWatchedSource(entry.url);
  const posting = (shortcode: string, country = "Colombia") => ({ shortcode, title: "Technical Support", country,
    description: "<p>Requirements: Python</p><p>Salary: USD 1,500/month</p>", telecommuting: true });
  let payload: unknown = { jobs: [posting("AAA")] };
  const sent: { url: string; body: string }[] = [];
  const fetch = async (url: string | URL | Request) => {
    expect(String(url)).toBe(watchedPolicy(source).endpoint);
    return Response.json(payload);
  };
  const notificationTransport = async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: String(init?.body) });
    return String(url).includes("telegram") ? Response.json({ ok: true }) : new Response(null, { status: 503 });
  };
  const notificationEnv = { JOBSEARCH_RADAR_TELEGRAM_TOKEN: "123:fixture", JOBSEARCH_RADAR_TELEGRAM_CHAT_ID: "999",
    JOBSEARCH_RADAR_RESEND_KEY: "fixture-key", JOBSEARCH_RADAR_EMAIL_FROM: "from@example.test", JOBSEARCH_RADAR_EMAIL_TO: "to@example.test" };
  let store = new Store(dir);
  try {
    const notifications = new RadarNotifications(store, notificationTransport, notificationEnv, clock);
    const workspace = new Workspace(store, clock);
    const boards = new WatchedBoards(workspace, new SearchCoordinator(workspace, { fetch, clock }), clock, notifications);
    const board = boards.save({ ...entry, automatic: true });
    expect(() => boards.save(entry)).toThrow();
    expect(watchedJobs(source, { jobs: [posting("AAA", "Mexico"), posting("AAA")] }))
      .toMatchObject([{ colombia_eligibility: "compatible", location_restrictions: ["Colombia", "Mexico"] }]);
    expect(await boards.refresh(board.id)).toMatchObject({ status: "success", new_alerts: 0 });
    expect(sent).toHaveLength(0);
    notifications.save({ telegram_enabled: true, telegram_details: true, email_enabled: true });
    store.close();
    now += 6 * 3_600_000;
    payload = { jobs: [posting("AAA"), posting("BBB"), posting("CCC", ""), { ...posting("DDD"), description: "Only from Canada." }] };
    expect(await runBackground(dir, { clock, fetch, notificationTransport, notificationEnv })).toBe("checked");
    expect(await runBackground(dir, { clock, fetch, notificationTransport, notificationEnv })).toBe("checked");
    expect(sent).toHaveLength(2);
    expect(sent[0]?.body).toContain("Technical Support · Nuvei · USD 1,500/month");
    expect(sent[0]?.body).toContain("https://apply.workable.com/nuvei/j/BBB/");
    expect(sent[1]?.body).toContain("BBB");
    store = new Store(dir);
    const after = new RadarNotifications(store, notificationTransport, notificationEnv, clock);
    expect(after.settings()).toMatchObject({ last_delivery: { status: "sent" }, email_last_delivery: { status: "failed" } });
    expect(JSON.stringify(after.settings())).not.toContain("fixture");
    const afterWorkspace = new Workspace(store, clock);
    const afterBoards = new WatchedBoards(afterWorkspace, new SearchCoordinator(afterWorkspace, { fetch, clock }), clock, after);
    expect(afterBoards.alerts()).toMatchObject([{ colombia_eligibility: "compatible", match: { profile_version: null } }]);
    now += 6 * 3_600_000;
    payload = { jobs: [], hasMore: true };
    expect(await afterBoards.refresh(board.id)).toMatchObject({ status: "failed", new_alerts: 0 });
    expect(afterBoards.list()[0]?.count).toBe(4);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
