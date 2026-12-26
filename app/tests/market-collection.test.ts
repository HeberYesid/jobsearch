import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { automaticFeedIds } from "../src/acquisition/registry";
import type { Transport } from "../src/acquisition/http";
import { Store } from "../src/storage/database";
import { MarketCollection } from "../src/services/market-collection";
import { SearchCoordinator } from "../src/services/search";
import { Workspace } from "../src/services/workspace";

const now = "2026-11-30T14:00:00.000Z";
const utcDay = 86_400_000;

test("consulta sitios independientes en paralelo y conserva el orden ante fallos parciales", async () => {
  const started: string[] = [];
  const gate = Promise.withResolvers<void>();
  await withCollection(async ({ search }) => {
    const pending = search.run({ sources: ["remotive", "remoteok"], keywords: ["backend"] });
    try {
      expect(started).toEqual(["remotive.com", "remoteok.com"]);
    } finally {
      gate.resolve();
    }
    const result = await pending;
    expect(result.status).toBe("partial");
    expect(result.sources.map(s => [s.source, s.status])).toEqual([["remotive", "success_empty"], ["remoteok", "failed"]]);
  }, async url => {
    started.push(new URL(url).hostname);
    if (url.includes("remoteok.com")) return new Response(null, { status: 500 });
    await gate.promise;
    return Response.json({ jobs: [] });
  });
});
const backend = "market-backend-junior", web = "market-web-junior", internship = "market-development-internship";

async function withCollection(run: (fixture: ReturnType<typeof open>, reopen: () => Promise<ReturnType<typeof open>>) => Promise<void>, transport?: Transport) {
  const directory = mkdtempSync(join(tmpdir(), "market-collection-"));
  let time = Date.parse(now), attempts = 0;
  const clock = () => time;
  function open() {
    const store = new Store(directory), w = new Workspace(store);
    const search = new SearchCoordinator(w, { clock, fetch: async (url, request) => {
      attempts++;
      if (!transport) throw new Error(`Consulta inesperada en prueba: ${url}`);
      return transport(url, request);
    } });
    const market = new MarketCollection(w, search, { clock });
    return { store, w, search, market, advance: (elapsed: number) => { time += elapsed; }, attempts: () => attempts,
      async close() { await market.close(); await search.close(); store.close(); } };
  }
  let current = open();
  try {
    await run(current, async () => { await current.close(); current = open(); return current; });
  } finally { await current.close(); rmSync(directory, { recursive: true, force: true }); }
}

function fixtureJob(w: Workspace, title: string, location: string, extra: Record<string, unknown> = {}) {
  return w.captureJob({ title, location, text: title, language: "es", posted_at: "2026-11-08", ...extra });
}

const sourceRecord = (index: number) => ({
  id: `synthetic-${index}`, url: `https://remotive.com/remote-jobs/testing/${index}`, title: "Junior Backend Developer",
  description: "Backend software engineering.", company_name: "Synthetic", candidate_required_location: "Latin America", publication_date: "2026-10-05T00:00:00Z",
});

test("clasifica ofertas, conserva históricos y recalcula membresías al editar filtros", async () => {
  await withCollection(async ({ market, w, attempts, advance }) => {
    expect(market.settings()).toMatchObject({ daily_enabled: false, network_enabled: false, last_run: null });
    expect(await market.tick()).toBeNull();
    const older = fixtureJob(w, "Desarrolladora Backend Jr.", "Cúcuta", { posted_at: "2025-08-05", work_mode: "presencial" });
    const primary = fixtureJob(w, "Desarrollador web junior", "Medellín", { work_mode: "remote" });
    const alias = fixtureJob(w, "Junior Backend Developer", "Remote – Worldwide");
    w.duplicateDecision(primary.id, { secondary_id: alias.id, action: "merge", confirmed: true, reason: "Mismo anuncio" });
    const hybrid = fixtureJob(w, "Junior Backend Developer", "Cúcuta", { work_mode: "hybrid" });
    const trainee = fixtureJob(w, "Pasante de desarrollo de software", "Cúcuta", { posted_at: null });
    const nonTargets = [
      fixtureJob(w, "Junior Data Analyst", "Cúcuta", { text: "Apoya al equipo de backend, Java y React." }),
      fixtureJob(w, "Senior Backend Developer", "Worldwide", { work_mode: "remote" }),
      fixtureJob(w, "Junior Backend Developer", "Remote - United States", { text: "Our company has a team in Colombia." }),
      fixtureJob(w, "Junior Backend Developer", "Colombia", { work_mode: "remote", location_restrictions: ["Europe"] }),
      fixtureJob(w, "Junior Backend Developer", "Remote - Latin America (except Colombia)"),
      fixtureJob(w, "Pasante de desarrollo de software", "Bogotá"),
      fixtureJob(w, "Software Intern", "Worldwide", { work_mode: "remote" }),
      fixtureJob(w, "Software Intern", "Mexico", { work_mode: "presencial" }),
    ];
    const run = await market.refresh();
    expect(run).toMatchObject({ status: "scarce", from: "2026-08-30T14:00:00.000Z", groups: [
      { search_id: backend, count: 3, older_count: 1 }, { search_id: web, count: 1, in_window_count: 1 }, { search_id: internship, count: 1, unknown_date_count: 1 },
    ] });
    expect(market.memberships()).toEqual(expect.arrayContaining([
      { search_id: backend, job_id: older.id }, { search_id: backend, job_id: hybrid.id }, { search_id: backend, job_id: primary.id },
      { search_id: web, job_id: primary.id }, { search_id: internship, job_id: trainee.id },
    ]));
    expect(market.memberships()).toHaveLength(5);
    expect(market.memberships().some(membership => [...nonTargets, alias].some(job => job.id === membership.job_id))).toBe(false);
    expect(attempts()).toBe(0);

    advance(utcDay);
    const before = market.settings().changes.length;
    const saved = market.save({ searches: [{ id: backend, keywords: ["Django"] }, { id: internship, enabled: false }] });
    const revised = saved.searches.find(search => search.previous_search_id === backend)!;
    await expect(market.refresh({ search_id: backend })).rejects.toMatchObject({ code: "MARKET_SEARCH_DISABLED" });
    expect(saved.searches.find(search => search.id === backend)).toMatchObject({ enabled: false, archived_at: "2026-12-01T14:00:00.000Z" });
    expect((await market.refresh({ search_id: revised.id })).groups).toMatchObject([{ count: 0 }]);
    expect(market.memberships()).toHaveLength(5);
    expect(saved.changes).toHaveLength(before + 2);
    expect(saved.changes[0]).toMatchObject({ search_id: internship, at: "2026-12-01T14:00:00.000Z" });
    expect(market.save({ searches: [{ id: revised.id, keywords: ["Django"] }] }).changes).toHaveLength(before + 2);
    expect(() => market.save({ searches: [{ id: web, name: "No guardar" }, { id: revised.id, sources: ["linkedin"] }] })).toThrow();
    expect(market.settings().searches.find(search => search.id === web)?.name).toBe("Fullstack/Web junior");
    const custom = market.save({ searches: [{ name: "Liderazgo de producto", keywords: ["product manager"], seniorities: ["senior"],
      locations: [{ mode: "hybrid", region: "Ciudad de México" }], sources: [] }] }).searches.find(search => search.name === "Liderazgo de producto")!;
    const opportunity = fixtureJob(w, "Senior Product Manager", "Ciudad de México", { work_mode: "hybrid" });
    expect((await market.refresh({ search_id: custom.id })).groups).toMatchObject([{ count: 1 }]);
    expect(market.memberships()).toContainEqual({ search_id: custom.id, job_id: opportunity.id });
  });
});

test("reutiliza adquisición y caché, incorpora más de mil ofertas y conserva un solo vínculo por vacante", async () => {
  const records = Array.from({ length: 1_021 }, (_, index) => sourceRecord(index));
  records.push({ ...sourceRecord(1_024), publication_date: "2026-08-01T00:00:00Z" }, { ...sourceRecord(1_025), candidate_required_location: "EU only" });
  await withCollection(async ({ market, search, store, attempts }) => {
    const first = await market.refresh({ search_id: backend, opt_in: true });
    expect(first).toMatchObject({ status: "partial", sources: expect.arrayContaining([{ source: "remotive", status: "success", count: 1_023, from_cache: false, fetched_at: now, code: null, next_allowed_at: null }]), groups: [{ search_id: backend, count: 1_021 }] });
    const cached = await market.refresh({ search_id: backend, opt_in: true });
    expect(cached).toMatchObject({ status: "partial", sources: expect.arrayContaining([expect.objectContaining({ source: "remotive", from_cache: true })]), groups: [{ count: 1_021 }] });
    expect(attempts()).toBe(automaticFeedIds.length);
    expect(store.counts()).toMatchObject({ job: 1_021, observation: 1_021 });
    expect(market.memberships()).toHaveLength(1_021);
    const shared = await search.run({ sources: ["remotive"], keywords: ["nonmatching"] });
    expect(shared.sources).toMatchObject([{ from_cache: true }]);
    expect(attempts()).toBe(automaticFeedIds.length);
  }, async () => Response.json({ jobs: records }));
}, 30_000);

test("reanuda una ejecución diaria interrumpida y agrupa intervalos perdidos al reiniciar", async () => {
  await withCollection(async ({ market, store, advance, attempts }, reopen) => {
    market.save({ daily_enabled: true });
    const result = (await market.tick())!;
    expect(result.trigger).toBe("daily");
    expect(result.status).toBe("scarce");
    expect(await market.tick()).toBeNull();
    expect(market.settings().next_due_at).toBe("2026-12-01T14:00:00.000Z");
    const interrupted = { ...result, id: "interrupted-run", status: "running", finished_at: null };
    store.insert("market_run", interrupted);
    advance(utcDay * 4);
    const restarted = await reopen();
    expect(restarted.market.settings().last_run).toMatchObject({ id: interrupted.id, status: "interrupted" });
    expect((await restarted.market.tick())?.trigger).toBe("daily");
    expect(await restarted.market.tick()).toBeNull();
    expect(restarted.market.settings().next_due_at).toBe("2026-12-05T14:00:00.000Z");
    expect(attempts()).toBe(0);
  });
});

test("al iniciar con configuración diaria persistida procesa lo pendiente con la autorización guardada", async () => {
  await withCollection(async ({ market, attempts }, reopen) => {
    market.start();
    expect(attempts()).toBe(0);
    market.save({ daily_enabled: true, network_enabled: true });
    const reopened = await reopen();
    const tick = spyOn(reopened.market, "tick");
    try {
      reopened.market.start();
      const automatic = await tick.mock.results[0]?.value;
      expect(automatic).toMatchObject({ trigger: "daily", network_enabled: true });
      expect(attempts()).toBe(automaticFeedIds.length);
    } finally { tick.mockRestore(); }
  }, async url => url.includes("remotive.com") ? Response.json({ jobs: [] }) :
    url.includes("remoteok.com") ? Response.json([{ legal: "Synthetic" }]) :
    url.includes("getonbrd.com") ? new Response("<source><publisher>Get on Board</publisher></source>") : new Response("<rss><channel /></rss>"));
});

test("recupera datos históricos para el grupo inicial y las nuevas versiones empiezan al crearse", async () => {
  const records = [sourceRecord(1), { ...sourceRecord(2), title: "Junior Python Developer" }];
  await withCollection(async ({ market, store, w, advance, attempts }) => {
    expect((await market.refresh({ search_id: backend, opt_in: true })).groups[0]?.count).toBe(1);
    const previous = w.captureJob({ title: "Desarrollador Backend Junior", company: "Histórico", location: "Medellín", language: "es", text: "Usa Python.",
      legacy: { posted_at: "2025-05-10", first_seen: "2025-05-15", description: "Usa Python.", work_mode: "remote" } });
    const scan = spyOn(store, "sourceSnapshotsSince");
    advance(utcDay);
    try {
      const initial = await market.refresh({ search_id: backend });
      expect(scan).toHaveBeenLastCalledWith(now, automaticFeedIds);
      expect(initial.groups).toMatchObject([{ count: 2, older_count: 1, in_window_count: 1 }]);
      const revised = market.save({ searches: [{ id: backend, keywords: ["python"] }] }).searches.find(search => search.previous_search_id === backend)!;
      expect(market.memberships()).toContainEqual({ search_id: backend, job_id: previous.id });
      const rerun = await market.refresh({ search_id: revised.id });
      expect(scan).toHaveBeenLastCalledWith("2026-12-01T14:00:00.000Z", automaticFeedIds);
      expect(rerun.groups).toMatchObject([{ count: 0 }]);
      expect(attempts()).toBe(automaticFeedIds.length);
      const repeated = w.captureJob({ title: "Junior Python Developer", text: "Develop Python services.", language: "en", location: "Colombia",
        url: sourceRecord(1).url }, { source: "remotive", recordId: sourceRecord(1).id, fetchedAt: "2026-12-01T14:00:00.000Z" });
      expect((await market.refresh({ search_id: revised.id })).groups).toMatchObject([{ count: 0 }]);
      expect(market.memberships()).not.toContainEqual({ search_id: revised.id, job_id: repeated.id });
    } finally { scan.mockRestore(); }
  }, async () => Response.json({ jobs: records }));
});

test("excluye ejecución manual y diaria simultáneas, reporta bloqueos y respeta su persistencia", async () => {
  let enter!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { enter = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  await withCollection(async ({ market, search, attempts }) => {
    const settings = market.save({ daily_enabled: true, network_enabled: true, searches: [{ id: backend, sources: ["remotive"] }, { id: web, enabled: false }, { id: internship, enabled: false }] });
    const revised = settings.searches.find(search => search.previous_search_id === backend)!;
    const first = market.tick();
    try {
      await started;
      expect(market.isBusy).toBe(true);
      expect(await market.tick()).toBeNull();
      await expect(market.refresh()).rejects.toMatchObject({ code: "MARKET_BUSY", status: 409 });
      await expect(search.run({ sources: ["remotive"], keywords: ["backend"] })).rejects.toMatchObject({ code: "SEARCH_BUSY" });
    } finally { release(); }
    expect(await first).toMatchObject({ status: "failed", sources: [{ source: "remotive", code: "SOURCE_ACCESS_BLOCKED" }] });
    expect(await market.refresh({ search_id: revised.id })).toMatchObject({ status: "failed", sources: [{ code: "SOURCE_BLOCKED_PENDING_REVIEW" }] });
    expect(attempts()).toBe(1);
  }, async () => { enter(); await gate; return new Response(null, { status: 403 }); });
});

test("revocar autorización detiene la recolección antes de contactar otra fuente", async () => {
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  await withCollection(async ({ market, attempts }) => {
    market.save({ network_enabled: true });
    const run = market.refresh({ search_id: backend });
    await started;
    market.save({ network_enabled: false });
    expect(await run).toMatchObject({ status: "interrupted", sources: expect.arrayContaining([expect.objectContaining({ status: "canceled" })]) });
    expect(attempts()).toBe(1);
    await market.refresh({ search_id: backend });
    expect(attempts()).toBe(1);
  }, async (_url, request) => {
    entered();
    return new Promise((_resolve, reject) => request!.signal!.addEventListener("abort", () => reject(new Error("Cancelada")), { once: true }));
  });
});
