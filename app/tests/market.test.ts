import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Job, Observation } from "../src/domain/jobs";
import { extractMarketSkills } from "../src/services/market-skills";
import { marketEvidence, marketJobSkills, marketReport } from "../src/services/market";
import { Workspace } from "../src/services/workspace";
import { Store } from "../src/storage/database";

const workspaces: Workspace[] = [];
afterEach(() => {
  for (const { store } of workspaces.splice(0)) {
    store.close();
    rmSync(store.directory, { recursive: true, force: true });
  }
});

function fixture(defaultSearch = true) {
  const workspace = new Workspace(new Store(mkdtempSync(join(tmpdir(), "jobsearch-market-"))));
  if (defaultSearch) workspace.store.insert("market_search", { id: "default", name: "Todas", enabled: true, created_at: "2026-04-15T00:00:00Z" });
  workspaces.push(workspace);
  return workspace;
}

function capture(w: Workspace, skills: string, posted_at: string | null, title = "Backend", location = "Colombia") {
  const job = w.captureJob({ title, text: skills, posted_at, language: "es", location });
  if (w.store.get("market_search", "default")) w.store.addMarketMembership(job.id, "default");
  return job;
}

test("extrae frases exactas ES/EN, unifica alias y distingue palabras y categorías", () => {
  const skills = extractMarketSkills("React Native / Python", "PostgreSQL, Postgres y C++. ingle\u0301s B2. <p>Comunicación escrita y problem-solving.</p><script>AWS</script> GitHub https://example.test/docker javascriptable");
  expect(Object.fromEntries(skills.map(item => [item.skill, [item.phrase, item.category]]))).toEqual({
    "react-native": ["React Native", "technical"], python: ["Python", "technical"], postgresql: ["PostgreSQL", "technical"],
    cpp: ["C++", "technical"], english: ["ingle\u0301s", "language"], communication: ["Comunicación escrita", "interpersonal"],
    "problem-solving": ["problem-solving", "interpersonal"], github: ["GitHub", "technical"],
  });
});

test("cuenta cada vacante canónica una vez, conserva la primera observación y usa la fecha publicada cuando existe", () => {
  const w = fixture(), db = w.store;
  const primary = capture(w, "Docker Docker", null);
  const first = db.get<Observation>("observation", primary.observation_id)!;
  db.update("observation", { ...first, captured_at: "2026-05-12T11:00:00Z" });
  const alias = w.captureJob({ title: "Backend", text: "Docker PostgreSQL", language: "en" },
    { source: "remotive", recordId: "alias", fetchedAt: "2026-05-13T00:00:00Z" });
  w.duplicateDecision(primary.id, { secondary_id: alias.id, action: "merge", reason: "Misma vacante sintética", confirmed: true });
  const published = capture(w, "Docker", "2026-05-27");
  const report = marketReport(db, { month: "2026-05" });
  expect(report.total).toBe(2);
  expect(report.coverage).toMatchObject({ published: 1, first_seen: 1, with_skills: 2 });
  expect(report.rows[0]).toMatchObject({ skill: "docker", count: 2, percent: 100 });
  expect(marketJobSkills(db, alias.id)).toMatchObject({ month: "2026-05", date_basis: "first_seen" });
  expect(marketJobSkills(db, published.id)).toMatchObject({ month: "2026-05", date_basis: "published" });
  expect(marketEvidence(db, { month: "2026-05" }, "Postgres").jobs).toEqual([expect.objectContaining({ id: primary.id, phrase: "PostgreSQL", source: "remotive", language: "en" })]);
});

test("reconoce comunicación cuando aparece sin calificadores en la lista de habilidades", () => {
  for (const term of ["Comunicación", "Communication"]) {
    const mentions = extractMarketSkills("Backend junior", `• ${term}\n• SQL`);
    expect(mentions).toContainEqual(expect.objectContaining({ skill: "communication", category: "interpersonal", phrase: term }));
  }
});

test("conserva el rango fuera del top, muestra entradas/salidas y no renumera al filtrar el perfil", () => {
  const w = fixture(), db = w.store;
  capture(w, "Python y Docker", "2026-05-03");
  capture(w, "Python", "2026-05-06");
  capture(w, "Docker y Python", "2026-06-03");
  capture(w, "Docker", "2026-06-05");
  capture(w, "Sin detallar tecnologías", "2026-06-25");
  expect(marketReport(db, { month: "2026-06" }).profile_available).toBe(false);
  w.createProfile({ source_summary: "Perfil sintético", preferences: {}, approved: true, evidence: [
    { id: "evidence", kind: "fixture", reference: "local", locator: "excerpt", excerpt: "Python.", retain_approved: true },
  ], claims: [
    { id: "confirmed", category: "technical", context: "personal", contribution: "Implementación", status: "confirmed", evidence_status: "declared", evidence_ids: ["evidence"], variants: { es: "Usé Python." }, approved_languages: ["es"] },
    { id: "draft", category: "technical", context: "personal", contribution: "Implementación", status: "draft", evidence_status: "declared", evidence_ids: ["evidence"], variants: { es: "Usé Docker." }, approved_languages: ["es"] },
  ] });
  const report = marketReport(db, { month: "2026-06", top: "1" });
  expect(report.rows).toEqual([expect.objectContaining({ skill: "docker", rank: 1, percent: 66.7, previous_rank: 2 })]);
  expect(report.entries).toEqual(report.rows);
  expect(report.exits).toEqual([expect.objectContaining({ skill: "python", rank: 2, previous_rank: 1 })]);
  expect(marketReport(db, { month: "2026-05", missing: "1" })).toMatchObject({ profile_available: true, total: 2,
    rows: [expect.objectContaining({ skill: "docker", rank: 2, in_profile: false })] });
  const evidence = marketEvidence(db, { month: "2026-06", top: "1" }, "python");
  expect(evidence.history).toContainEqual({ month: "2026-06", count: 1, total: 3, percent: 33.3, rank: 2, demand_rank: 2 });
  expect(evidence.history.find(point => point.month === "2026-07")).toMatchObject({ count: 0, total: 0, rank: null });
});

test("las habilidades empatadas comparten puesto por demanda sin cambiar el orden del top", () => {
  const w = fixture(), db = w.store;
  capture(w, "Git, Docker, PostgreSQL, Python y Linux", "2026-05-03");
  capture(w, "Git, Docker, PostgreSQL y Python", "2026-05-06");
  capture(w, "Git", "2026-05-08");
  const report = marketReport(db, { month: "2026-05" });
  expect(report.rows.map(row => [row.skill, row.rank, row.demand_rank])).toEqual([
    ["git", 1, 1], ["docker", 2, 2], ["postgresql", 3, 2], ["python", 4, 2], ["linux", 5, 5],
  ]);
  expect(marketReport(db, { month: "2026-05", top: "2" }).rows.map(row => row.skill)).toEqual(["git", "docker"]);
  expect(marketEvidence(db, { month: "2026-05" }, "python").history).toContainEqual(expect.objectContaining({ month: "2026-05", rank: 4, demand_rank: 2 }));
});

test("valida filtros y forma segmentos históricos exclusivamente desde las membresías", () => {
  const w = fixture(false), db = w.store;
  db.insert("market_search", { id: "backend", name: "Backend", keywords: ["desarrollador backend"], enabled: true });
  db.insert("market_search", { id: "data", name: "Data", keywords: ["data engineer"], enabled: true });
  db.insert("market_search", { id: "disabled", name: "Deshabilitada", keywords: ["Otro"], enabled: false });
  const junior = capture(w, "Python", "2026-05-08", "Desarrollador Backend");
  db.addMarketMembership(junior.id, "backend");
  const attributed: Job = capture(w, "Docker", "2026-05-09", "Sin título coincidente");
  db.addMarketMembership(attributed.id, "backend");
  db.addMarketMembership(attributed.id, "data");
  const data = capture(w, "SQL", "2026-05-08", "Data Engineer");
  db.addMarketMembership(data.id, "data");
  capture(w, "Java", "2026-05-08", "Desarrollador Backend Senior");
  const disabled = capture(w, "Java", "2026-05-08", "Otro");
  db.addMarketMembership(disabled.id, "disabled");
  expect(marketReport(db, { month: "2026-05", category: "TECHNICAL", search_id: " backend " }).total).toBe(2);
  expect(marketReport(db, { month: "2026-05", search_id: "data" }).total).toBe(2);
  expect(marketReport(db, { month: "2026-05", search_id: "disabled" }).total).toBe(1);
  expect(marketReport(db, { month: "2026-05" }).total).toBe(4);
  expect(() => marketReport(db, { month: "2026-13" })).toThrow();
  expect(() => marketReport(db, { search_id: "does-not-exist" })).toThrow();
  expect(() => marketReport(db, { category: "skills" })).toThrow();
  expect(() => marketReport(db, { missing: "yes" })).toThrow();
});

test("Python entra al top 10 desde el puesto 12 y sigue en el histórico al volver a salir", () => {
  const w = fixture();
  const otherSkills = ["Java", "Docker", "SQL", "Git", "Linux", "JavaScript", "TypeScript", "Kubernetes", "Terraform", "Redis", "PostgreSQL"];
  for (const [month, pythonCount] of [["04", 1], ["05", 11], ["06", 1]] as const) {
    const date = `2026-${month}-12`;
    // Otras 11 habilidades con frecuencias 24, 22, …, 4, sin empates.
    for (let i = 0; i < 24; i++) {
      const skills = otherSkills.filter((_, index) => i < 24 - 2 * index);
      if (i < pythonCount) skills.push("Python");
      capture(w, skills.join(", "), date);
    }
  }
  const may = marketReport(w.store, { month: "2026-05" });
  expect(may.rows).toHaveLength(10);
  expect(may.entries).toContainEqual(expect.objectContaining({ skill: "python", previous_rank: 12, rank: 8, count: 11 }));
  const june = marketReport(w.store, { month: "2026-06" });
  expect(june.rows.some(row => row.skill === "python")).toBe(false);
  expect(june.exits).toContainEqual(expect.objectContaining({ skill: "python", previous_rank: 8, rank: 12, count: 1 }));
  const evidence = marketEvidence(w.store, { month: "2026-06" }, "python");
  expect(evidence.jobs).toHaveLength(1);
  expect(evidence.history.filter(point => ["2026-04", "2026-05", "2026-06"].includes(point.month)).map(point => point.rank)).toEqual([12, 8, 12]);
});

test("recupera fechas legadas y no extrae tecnologías de notas privadas del importador", () => {
  const w = fixture(), db = w.store;
  const legacy = { first_seen: "2026-05-16T00:00:00Z", posted_at: "2026-04-10", rank_note: "Docker" };
  const withoutDescription = w.captureJob({ title: "Puesto con Python", text: JSON.stringify(legacy), legacy, language: "es" });
  db.addMarketMembership(withoutDescription.id, "default");
  expect(marketJobSkills(db, withoutDescription.id)).toMatchObject({ month: "2026-04", date_basis: "published",
    items: [expect.objectContaining({ phrase: "Python" })] });
  const withDescription = w.captureJob({ title: "Backend", language: "es", text: "SQL", legacy: { ...legacy, description: "SQL", posted_at: "2026-02-30" } });
  db.addMarketMembership(withDescription.id, "default");
  expect(marketJobSkills(db, withDescription.id)).toMatchObject({ month: "2026-05", date_basis: "first_seen",
    items: [expect.objectContaining({ phrase: "SQL" })] });
});

test("usa el primer hallazgo válido entre la fecha legada, la descarga del snapshot y la captura", () => {
  const w = fixture(), db = w.store;
  const backfilled = w.captureJob({ title: "Backend", text: "Python", language: "en", legacy: { first_seen: "2026-06-08" } },
    { source: "remotive", recordId: "backfill", fetchedAt: "2026-05-05T10:00:00Z" });
  db.addMarketMembership(backfilled.id, "default");
  expect(marketJobSkills(db, backfilled.id)).toMatchObject({ month: "2026-05", date_basis: "first_seen" });
  expect(marketReport(db, { month: "2026-05" }).coverage.first_seen).toBe(1);
});

test("incluye los meses iniciales vacíos y no declara cambios si un mes carece de ofertas", () => {
  const w = fixture(), db = w.store;
  db.insert("market_run", { id: "first-collection", started_at: "2026-05-15T00:00:00Z", search_ids: ["default"] });
  capture(w, "Docker", "2025-03-01");
  capture(w, "Docker", "2026-05-01");
  const report = marketReport(db, { month: "2026-05" });
  expect(report.months).toContain("2026-02");
  expect(marketReport(db, { month: "2026-02" })).toMatchObject({ total: 0, partial: true });
  expect(marketReport(db, { month: "2026-01" })).toMatchObject({ total: 0, partial: false });
  expect(report.partial).toBe(true);
  expect(report.entries).toEqual([]);
  expect(marketReport(db, { month: "2026-06" })).toMatchObject({ partial: false, exits: [], previous_total: 1 });
  const noSearch = fixture(false);
  capture(noSearch, "Docker", "2026-04-01");
  expect(marketReport(noSearch.store)).toMatchObject({ month: new Date().toISOString().slice(0, 7), total: 0 });
});

test("proyecta las fechas históricas y solo carga texto vigente para el mes, su comparación o la ficha", () => {
  const w = fixture(), db = w.store;
  const selected = capture(w, "Python", null);
  const earlier = capture(w, "Python", "2026-05-04");
  const excluded = capture(w, "Python", "2026-04-04");
  const history = db.get<Observation>("observation", selected.observation_id)!;
  db.atomic(() => {
    for (let i = 0; i < 48; i++) {
      db.insert("observation", { ...history, id: `old-observation-${i}`, captured_at: "2026-06-01T00:00:00Z",
        text: "Docker ".repeat(2048), raw: { extra: "Rust ".repeat(2048) } }, selected.id);
    }
  });
  expect(db.counts()).toMatchObject({ job: 3, observation: 51 });
  const list = spyOn(db, "list"), dates = spyOn(db, "marketJobDates"), texts = spyOn(db, "marketJobTexts");
  try {
    const report = marketReport(db, { month: "2026-06" });
    expect(report.rows.map(row => row.skill)).toEqual(["python"]);
    expect(texts.mock.calls).toEqual([[[selected.id]], [[earlier.id]]]);
    expect(dates.mock.calls[0]?.[0]).toContain(excluded.id);
    dates.mockClear();
    texts.mockClear();
    expect(marketJobSkills(db, selected.id)).toMatchObject({ month: "2026-06", date_basis: "first_seen",
      items: [expect.objectContaining({ skill: "python" })] });
    expect(dates.mock.calls).toEqual([[[selected.id]]]);
    expect(texts.mock.calls).toEqual([[[selected.id]]]);
    expect(list.mock.calls.map(([kind]) => kind)).not.toContain("observation");
    expect(list.mock.calls.map(([kind]) => kind)).not.toContain("job");
  } finally { list.mockRestore(); dates.mockRestore(); texts.mockRestore(); }
});

test("consulta por versión archivada sin alterar el ranking ni duplicar el agregado", () => {
  const w = fixture(false), db = w.store;
  db.insert("market_search", { id: "backend-v1", name: "Backend", enabled: false, archived_at: "2026-06-01T00:00:00Z", keywords: ["backend"] });
  db.insert("market_search", { id: "backend-v2", name: "Backend Python", enabled: true, previous_search_id: "backend-v1", keywords: ["python"] });
  const historical = capture(w, "Docker", "2026-05-12");
  const common = capture(w, "Python", "2026-05-13");
  db.addMarketMembership(historical.id, "backend-v1");
  db.addMarketMembership(common.id, "backend-v1");
  db.addMarketMembership(common.id, "backend-v2");
  expect(marketReport(db, { month: "2026-05", search_id: "backend-v1" }).rows.map(row => row.skill)).toEqual(["docker", "python"]);
  expect(marketReport(db, { month: "2026-05", search_id: "backend-v2" }).total).toBe(1);
  expect(marketReport(db, { month: "2026-05" }).total).toBe(2);
});
