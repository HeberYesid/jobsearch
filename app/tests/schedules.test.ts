import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";
import { Schedules } from "../src/services/schedules";

test("only eligible sources can be scheduled and legacy schedules can be disabled", async () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-schedule-sources-")), store = new Store(directory);
  const scheduler = new Schedules(store, new SearchCoordinator(new Workspace(store)));
  try {
    const input = { sources: ["remotive", "indeed"], keywords: ["backend"], frequency_hours: 6 };
    expect(() => scheduler.save({ ...input, enabled: true })).toThrow(expect.objectContaining({ code: "INVALID_SCHEDULE_CRITERIA" }));
    expect(scheduler.list()).toEqual([]);
    const draft = scheduler.save(input);
    expect(() => scheduler.save({ ...draft, enabled: true })).toThrow(expect.objectContaining({ code: "INVALID_SCHEDULE_CRITERIA" }));
    expect(scheduler.list()).toEqual([draft]);
    store.update("schedule", { ...draft, enabled: true });
    expect(scheduler.save({ ...draft, enabled: false })).toMatchObject({ id: draft.id, enabled: false, sources: input.sources });
    expect(scheduler.save({ ...draft, enabled: true, sources: ["remotive"] }).enabled).toBe(true);
  } finally { await scheduler.close(); store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("una búsqueda manual en curso deja el intervalo pendiente para el siguiente intento", async () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-schedule-busy-")), store = new Store(directory);
  let time = Date.now(), release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const search = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async () => {
    await gate; return Response.json({ jobs: [] });
  } });
  const scheduler = new Schedules(store, search, () => time);
  try {
    const schedule = scheduler.save({ sources: ["remotive"], keywords: ["java"], frequency_hours: 6, enabled: true });
    time += 7 * 3_600_000;
    const manual = search.run({ sources: ["remotive"], keywords: ["backend"] });
    await scheduler.tick();
    expect(scheduler.list()[0]?.next_due_at).toBe(schedule.next_due_at);
    release(); await manual;
    await scheduler.tick();
    expect(scheduler.list()[0]?.last_outcome).toBe("success_empty");
    expect(store.list("search_run")).toHaveLength(2);
    expect(store.list("http_attempt")).toHaveLength(1);
  } finally { release(); await scheduler.close(); store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("a queued due schedule can be disabled while another schedule is collecting", async () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-schedule-queue-")), store = new Store(directory);
  let time = Date.parse("2026-11-10T00:00:00Z"), entered!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const search = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async url => {
    if (url.includes("remotive.com")) { entered(); await gate; return Response.json({ jobs: [] }); }
    return Response.json([{ legal: "Synthetic feed" }]);
  } });
  const scheduler = new Schedules(store, search, () => time);
  try {
    scheduler.save({ sources: ["remotive"], keywords: ["backend"], frequency_hours: 6, enabled: true });
    const queued = scheduler.save({ sources: ["remoteok"], keywords: ["backend"], frequency_hours: 6, enabled: true });
    time += 6 * 3_600_000;
    const running = scheduler.tick(); await started;
    scheduler.save({ ...queued, enabled: false });
    release(); await running;
    expect(scheduler.list().find(s => s.id === queued.id)).toMatchObject({ enabled: false, last_run_id: null, last_outcome: null });
  } finally { release(); await scheduler.close(); store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("disabling a schedule during collection remains effective after the in-flight run finishes", async () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-schedule-edit-")), store = new Store(directory);
  let time = Date.parse("2026-11-10T00:00:00Z"), entered!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const search = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async () => {
    entered(); await gate; return Response.json({ jobs: [] });
  } });
  const scheduler = new Schedules(store, search, () => time);
  try {
    const input = { sources: ["remotive"], keywords: ["backend"], frequency_hours: 6, enabled: true };
    const initial = scheduler.save(input);
    time += 6 * 3_600_000;
    const running = scheduler.tick();
    await started;
    scheduler.save({ ...input, id: initial.id, enabled: false, keywords: ["java"], frequency_hours: 12 });
    release(); await running;
    expect(scheduler.list()[0]).toMatchObject({ enabled: false, keywords: ["java"], frequency_hours: 12, next_due_at: "2026-11-10T18:00:00.000Z", last_outcome: "success_empty" });
    expect(scheduler.list()[0]?.last_run_id).not.toBeNull();
  } finally { release(); await scheduler.close(); store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("schedules start disabled, require a selected frequency, coalesce missed intervals and share source cache", async () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-schedules-")); const store = new Store(directory);
  let time = Date.parse("2026-11-10T00:00:00Z"), attempts = 0;
  const search = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async () => { attempts++; return Response.json({ jobs: [] }); } });
  try {
    let scheduler = new Schedules(store, search, () => time);
    const input = { sources: ["remotive"], keywords: ["backend"], frequency_hours: 6 };
    const initial = scheduler.save(input);
    expect(initial.enabled).toBe(false);
    time += 7 * 3_600_000; await scheduler.tick(); expect(attempts).toBe(0);
    expect(() => scheduler.save({ ...input, frequency_hours: undefined, enabled: true })).toThrow();
    const enabled = scheduler.save({ ...input, id: initial.id, enabled: true });
    time += 30 * 3_600_000;
    scheduler = new Schedules(store, search, () => time); // restart with persisted due state
    await scheduler.tick();
    expect(attempts).toBe(1);
    expect(scheduler.list()[0]?.missed_intervals).toBeGreaterThanOrEqual(3);
    expect(scheduler.list()[0]?.last_run_id).not.toBeNull();
    await scheduler.tick(); expect(attempts).toBe(1);
    await search.run({ sources: ["remotive"], keywords: ["java"] }); expect(attempts).toBe(1);
    expect(enabled.timezone).toBe("America/Bogota");
  } finally { await search.close(); store.close(); rmSync(directory, { recursive: true, force: true }); }
});
