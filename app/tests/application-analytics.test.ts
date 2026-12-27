import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Workspace } from "../src/services/workspace";
import { Store } from "../src/storage/database";
import { outcomes } from "../src/services/outcomes";
import { applicationAnalytics } from "../src/services/application-analytics";
import { route } from "../src/http/routes";
import { SearchCoordinator } from "../src/services/search";
import { Schedules } from "../src/services/schedules";
import { MarketCollection } from "../src/services/market-collection";
import { WatchedBoards } from "../src/services/watched-boards";

const workspaces: Workspace[] = [];
afterEach(() => {
  for (const { store } of workspaces.splice(0)) {
    store.close();
    rmSync(store.directory, { recursive: true, force: true });
  }
});

const date = (day: number) => `2026-01-${String(day).padStart(2, "0")}T12:00:00.000Z`;
function fixture() {
  const w = new Workspace(new Store(mkdtempSync(join(tmpdir(), "application-analytics-"))));
  workspaces.push(w);
  return w;
}
function analytics(w: Workspace, extra = {}) {
  return applicationAnalytics(w, outcomes(w, { as_of: date(31), maturity_days: 14, ...extra }));
}
function prepare(w: Workspace, title: string, language: "es" | "en" = "es") {
  return w.prepare(w.captureJob({ title, text: "Vacante sintética", language }).id);
}
function send(w: Workspace, id: string, day: number, extra = {}) {
  return w.event(id, { type: "submitted", key: "send", asserted_completed: true, occurred_at: date(day), ...extra });
}
function result(w: Workspace, id: string, type: string, day: number) {
  return w.event(id, { type, key: `${type}-${day}`, occurred_at: date(day), notes: "Evento sintético" });
}

test("ventanas iguales, cohorte por envío, mediana y corte semanal", () => {
  const mature = analyticsFixture();
  const { w, late } = mature;
  const report = analytics(w, { from: date(11), to: date(28) });
  expect(report.overall).toEqual({ submitted: 8, mature: 6, replies: 5,
    interview_rate: { numerator: 1, denominator: 6, percent: 1 / 6 * 100 }, median_response_days: 3 });
  expect(report.segments.source[0]).toMatchObject({ key: "manual", mature: 6 });
  expect(report.segments.family).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: "software_development", mature: 6 }),
    expect.objectContaining({ key: "unknown", mature: 0 }),
  ]));
  expect(report.segments.language.find(r => r.key === "en")?.interview_rate.percent).toBeNull();
  expect(report.weekly).toMatchObject({ recent_submissions: 2, newly_mature: { mature: 6 }, silent: 0 });
  expect(analytics(w, { to: date(16) }).overall.mature).toBe(2);

  const correction = result(w, late.id, "interview_round", 30);
  w.event(late.id, { type: "correction", key: "correct", corrects_event_id: correction.id, occurred_at: date(31), notes: "Error" });
  expect(outcomes(w, { as_of: date(30) }).submitted.find(row => row.application_id === late.id)?.interview_rounds).toBe(2);
  expect(outcomes(w, { as_of: date(31) }).submitted.find(row => row.application_id === late.id)?.interview_rounds).toBe(1);
});

function analyticsFixture() {
  const w = fixture();
  prepare(w, "Borrador");
  send(w, prepare(w, "Data Analyst").id, 10);
  for (let i = 1; i <= 5; i++) {
    const a = prepare(w, `Desarrollador Backend ${i}`, i === 1 ? "en" : "es");
    send(w, a.id, 17);
    result(w, a.id, "reply", 17 + i);
    if (i === 1) {
      result(w, a.id, "interview", 21);
      result(w, a.id, "interview_round", 24);
    }
  }
  const late = prepare(w, "Desarrollador Backend tardío");
  send(w, late.id, 11);
  result(w, late.id, "interview", 28);
  const recent = prepare(w, "Backend QA");
  send(w, recent.id, 26);
  result(w, recent.id, "interview", 27);
  send(w, prepare(w, "Puesto sin clasificar").id, 28);
  return { w, late };
}

test("CV declarado, artefacto exacto y correcciones de respuesta y envío", () => {
  const w = fixture();
  const a = prepare(w, "Backend Developer"), b = prepare(w, "Frontend Developer"), c = prepare(w, "Data Analyst");
  w.store.insert("artifact", { id: "cv-a", application_id: a.id, kind: "cv", version: 1, file_hash: "exact-content" });
  w.store.insert("artifact", { id: "new-cv-a", application_id: a.id, kind: "cv", version: 3, file_hash: "draft" });
  w.store.insert("artifact", { id: "letter-b", application_id: b.id, kind: "cover_letter", version: 2, file_hash: "letter" });
  expect(() => send(w, a.id, 17, { artifact_ids: ["cv-a"], external_cv_version: "CV principal" })).toThrow();
  send(w, a.id, 17, { artifact_ids: ["cv-a"] });
  const reply = result(w, a.id, "reply", 19);
  const bSend = send(w, b.id, 17, { artifact_ids: ["letter-b"] });
  send(w, c.id, 17, { external_cv_version: " CV principal " });
  expect(analytics(w).segments.cv.map(row => row.key).sort()).toEqual(["exact-content", "external:CV principal", "unknown"]);
  w.event(a.id, { type: "correction", key: "correct-reply", corrects_event_id: reply.id, occurred_at: date(22), notes: "Error" });
  w.event(b.id, { type: "correction", key: "correct-send", corrects_event_id: bSend.id, occurred_at: date(22), notes: "Error" });
  const report = analytics(w);
  expect(report.overall).toMatchObject({ mature: 2, replies: 0, median_response_days: null });
  expect(report.weekly.follow_up.map(item => item.application_id)).toContain(a.id);
  expect(report.segments.cv.some(row => row.key === "unknown")).toBe(false);
});

test("reutiliza las menciones de Mercado y exige perfil aprobado para hablar de brechas", () => {
  const w = fixture();
  w.store.insert("market_search", { id: "backend", name: "Backend", enabled: true, created_at: date(1) });
  const job = w.captureJob({ title: "Backend", text: "Python y Docker", posted_at: "2026-01-06", language: "es" });
  w.store.addMarketMembership(job.id, "backend");
  expect(analytics(w).weekly.market).toMatchObject({ total: 1, profile_available: false, gaps: [] });
  w.createProfile({ approved: true, source_summary: "Sintético", preferences: {}, evidence: [
    { id: "sample", kind: "fixture", reference: "local", locator: "excerpt", excerpt: "Python.", retain_approved: true },
  ], claims: [
    { id: "python", category: "technical", context: "personal", contribution: "Implementación", status: "confirmed",
      evidence_status: "declared", evidence_ids: ["sample"], variants: { es: "Usé Python." }, approved_languages: ["es"] },
  ] });
  expect(analytics(w).weekly.market.gaps).toEqual([{ skill: "docker", label: "Docker", count: 1 }]);
});

test("la ruta de Resultados expone la analítica sin consultar fuentes", async () => {
  const w = fixture();
  send(w, prepare(w, "Backend Developer").id, 17);
  let attempts = 0;
  const search = new SearchCoordinator(w, { fetch: async () => { attempts++; throw new Error("Acceso externo inesperado"); } });
  const boards = new WatchedBoards(w, search);
  const schedules = new Schedules(w.store, search);
  const market = new MarketCollection(w, search);
  const request = new Request("http://localhost/api/outcomes?analytics=1&from=2026-01-17T00:00:00Z&maturity_days=14");
  const response = await route(w, request, search, schedules, market, boards);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ analytics: { overall: { submitted: 1, mature: 1 } } });
  expect(attempts).toBe(0);
});

test("periodos completos y limites de Bogota respetan la cohorte", () => {
  const w = fixture();
  send(w, prepare(w, "Backend").id, 1, { occurred_at: "2026-02-01T04:59:59.999Z" });
  send(w, prepare(w, "Frontend").id, 1, { occurred_at: "2026-02-01T05:00:00.000Z" });
  const report = analytics(w, { as_of: "2026-03-01T05:00:00Z", from: "2026-01-01T05:00:00Z" });
  expect(report.periods.month.map(row => [row.from, row.submitted, row.observation_complete])).toEqual([
    ["2026-01-01T05:00:00.000Z", 1, true],
    ["2026-02-01T05:00:00.000Z", 1, false],
  ]);
  expect(report.periods.week.at(-1)?.from).toBe("2026-02-16T05:00:00.000Z");
  expect(analytics(w, { as_of: report.as_of, from: "2026-02-01T05:00:00.001Z" }).periods.month).toEqual([]);
});

test("segmentos historicos, evidencia minima e instantanea estable tras corregir", () => {
  const w = fixture();
  const profile = w.createProfile({ approved: true, source_summary: "Fixture", preferences: {}, evidence: [], claims: [] });
  const jobs = Array.from({ length: 10 }, (_, i) => {
    const job = w.captureJob({ title: "Backend " + i, text: "Python y Docker", language: "es", work_mode: i < 5 ? "remote" : "hybrid" });
    const app = w.prepare(job.id);
    const event = send(w, app.id, 10);
    if (i < 5) result(w, app.id, "interview", 11);
    return { job, app, event };
  });
  const { app, event } = jobs[9]!;
  expect(event.submission_match).toMatchObject({ profile_version: profile.id, observation_id: jobs[9]!.job.observation_id });
  w.createProfile({ approved: false, source_summary: "New fixture", preferences: {}, evidence: [], claims: [] });
  w.event(app.id, { type: "correction", key: "fix", corrects_event_id: event.id, occurred_at: date(20), notes: "Fixture" });
  const replacement = send(w, app.id, 12, { key: "replacement" });
  expect(replacement.submission_match).toEqual(event.submission_match);
  expect(analytics(w).segments.technologies.map(row => [row.key, row.submitted])).toEqual([["docker", 10], ["python", 10]]);
  expect(analytics(w).comparisons).toEqual(expect.arrayContaining([expect.objectContaining({
    difference_points: 100, higher: expect.objectContaining({ key: "remote" }), lower: expect.objectContaining({ key: "hybrid" }),
  })]));
  expect(analytics(w, { to: date(10) }).comparisons).toEqual([]);
});
