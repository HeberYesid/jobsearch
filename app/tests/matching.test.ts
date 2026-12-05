import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { qualityReport } from "../src/services/outcomes";
import { todayInbox } from "../src/services/today";
const resources: { store: Store; directory: string }[] = [];
afterEach(() => { for (const r of resources.splice(0)) { r.store.close(); rmSync(r.directory, { recursive: true, force: true }); } });
function fixture(conflicted = false) {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-match-")), store = new Store(directory); resources.push({ directory, store });
  const w = new Workspace(store);
  const p = w.createProfile({ approved: true, source_summary: "Synthetic matching fixture", preferences: { residence: "Colombia", target: "backend" },
    evidence: [{ id: "ev", kind: "candidate_answer", reference: "Synthetic interview", locator: "1", excerpt: "I used Java in my academic project.", retain_approved: true }],
    claims: [{ id: "java", category: "skill", context: "academic", contribution: "Implemented endpoint", status: "confirmed", evidence_status: conflicted ? "conflicted" : "declared", evidence_ids: ["ev"], caveats: "No professional years asserted", variants: { es: "Implementé un endpoint Java." }, approved_languages: ["es"] }] });
  const j = w.captureJob({ title: "Backend intern", language: "es", text: [
    "Java required. Students accepted.", "Remote residents of US only", "2 years of professional backend work",
    "Compensation undisclosed", "B2 English mandatory", "Good English", "Onsite Bogota required",
    "Docker preferred", "Eligible internship agreement required", "Currently enrolled student",
  ].join("\n") });
  return { w, p, j };
}
const requirement = () => ({ id: "r1", text: "Java required", locator: "sentence 1", category: "skill", priority: "required", outcome: "supported", claim_id: "java", rationale: "Candidate-reviewed academic Java implementation supports practical skill, not professional years", interpretation: {}, hard_blocker: false });
function evaluate(w: Workspace, input: { vacancy_id: string; profile_version: string; job_observation_id?: string; requirements: unknown[]; [key: string]: unknown }) {
  const { requirements, ...decision } = input;
  const context = { ...decision, job_observation_id: decision.job_observation_id ?? w.job(decision.vacancy_id).observation_id };
  const inventory = w.createRequirementInventory({ ...context, requirements });
  return w.evaluate({ ...context, requirement_inventory_id: inventory.id });
}

test("Hoy prioriza evidencia vigente y separa país desconocido de restricciones incompatibles", () => {
  const { w, p, j } = fixture();
  const save = (title: string, location: string, text = "Java required") => w.captureJob({ title, location, language: "es", text });
  const good = save("Backend Colombia", "Colombia");
  const ambiguous = save("Backend remoto", "Remoto");
  const restricted = save("Backend internacional", "Remoto, solo EE. UU.");
  const usa = save("Backend US", "Remote - USA");
  const benefits = save("Backend regional", "Remote - LATAM", "Java required. US-only benefits are listed separately.");
  const mixed = save("Backend dos países", "Remote", "Applicants must live in the US or Colombia.");
  const confirmed = evaluate(w, { vacancy_id: good.id, profile_version: p.id, requirements: [requirement()],
    inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
  const items = todayInbox(w);
  expect(items[0]).toMatchObject({ id: good.id, recommended: true, supported: ["Java required"], pending: [] });
  expect(items.find(item => item.id === ambiguous.id)).toMatchObject({ recommended: false, pending: expect.arrayContaining(["Confirmar el país desde el que se puede trabajar."]) });
  expect(items.map(item => item.id)).not.toContain(j.id);
  expect(items.map(item => item.id)).not.toContain(restricted.id);
  expect(items.map(item => item.id)).not.toContain(usa.id);
  expect(items.map(item => item.id)).toContain(benefits.id);
  expect(items.map(item => item.id)).toContain(mixed.id);
  w.reviewQuality(confirmed.id, { label: "not_relevant", rationale: "Ya decidí descartarla" });
  expect(todayInbox(w).map(item => item.id)).not.toContain(good.id);
  w.createProfile({ ...p, source_summary: "Nueva versión del perfil" });
  expect(todayInbox(w).find(item => item.id === good.id)).toMatchObject({ recommended: false, supported: [] });
});

test("Hoy devuelve cinco fichas estables y omite duplicados, gestionadas y vencidas antes de ordenar", () => {
  const { w } = fixture();
  const add = (title: string, text: string, expires_at?: string) => w.captureJob({ title, text, language: "es", location: "Colombia", expires_at });
  const repeated = add("Backend repetido", "Java ".repeat(20), "2030-04-05T00:00:00Z");
  const urgent = add("Backend urgente", "Java", "2030-04-03T00:00:00Z");
  const expired = add("Backend vencido", "Java", "2030-04-01T00:00:00Z");
  const alias = add("Backend duplicado", "Java");
  w.store.update("job", { ...alias, canonical_id: urgent.id });
  const closed = add("Backend cerrado", "Java");
  w.store.update("job", { ...closed, verification: "closed_observed" });
  for (let i = 0; i < 6; i++) add("Diseño " + i, "Diseño");
  const list = () => todayInbox(w, Date.parse("2030-04-02T00:00:00Z")).map(item => item.id);
  expect(list()).toHaveLength(5);
  expect(list().slice(0, 2)).toEqual([urgent.id, repeated.id]);
  for (const id of [expired.id, alias.id, closed.id]) expect(list()).not.toContain(id);
  expect(list()).toEqual(list());
  w.store.insert("application", { id: "linked-application", vacancy_id: alias.id, stage: "submitted" });
  expect(list()).not.toContain(urgent.id);
});

test("los años de soporte no acreditan desarrollo y un ámbito sin confirmar queda pendiente", () => {
  const { w, p, j } = fixture();
  const work = { ...p.claims[0]!, id: "work", category: "experience", context: "professional" };
  const years = { ...requirement(), text: "2 years of professional backend work", category: "professional_experience", claim_id: work.id,
    interpretation: { minimum_years: 2, occupational_scope: "software_development" } };
  const compare = (facts: Record<string, unknown>, interpretation: Record<string, unknown> = years.interpretation) => {
    const profile = w.createProfile({ ...p, claims: [{ ...work, facts }] });
    return evaluate(w, { profile_version: profile.id, vacancy_id: j.id, requirements: [{ ...years, interpretation }],
      inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
  };
  for (const facts of [{ professional_years: 3, occupational_scope: "it_support" }, { professional_years: 3 }]) {
    expect(compare(facts)).toMatchObject({ tier: "needs_information", results: [{ outcome: "unknown" }] });
  }
  expect(compare({ professional_years: 3, occupational_scope: "software_development" }, { minimum_years: 2 }).tier).toBe("needs_information");
  expect(compare({ professional_years: 1, occupational_scope: "software_development" }).results[0]?.outcome).toBe("gap_confirmed");
  expect(compare({ professional_years: 2, occupational_scope: "software_development" }).tier).toBe("recommended");
});
test("rechaza requisitos que no son citas de la publicación y conserva el historial previo", () => {
  const { w, p } = fixture();
  const j = w.captureJob({ title: "QA-R01 Backend Python", text: "Requisito obligatorio:\nPython. Modalidad remota.", language: "es" });
  const base = { profile_version: p.id, vacancy_id: j.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  const genuine = { ...requirement(), text: "Requisito obligatorio: Python." };
  const previous = evaluate(w, { ...base, requirements: [genuine] });
  expect(previous.tier).toBe("recommended");
  for (const quote of ["Requisito obligatorio: Python y COBOL.", "ython"]) {
    expect(() => evaluate(w, { ...base, requirements: [{ ...genuine, text: quote }] })).toThrow("no aparece en la publicación");
  }
  expect(w.store.list("evaluation")).toHaveLength(1);
  w.store.update("evaluation", { ...previous, rules_version: "deterministic-v3" });
  expect(w.evaluation(previous.id)).toMatchObject({ stale: true, results: previous.results });
  expect(w.jobs().find(job => job.id === j.id)?.current_evaluation).toBeNull();
  expect(() => evaluate(w, { ...base, job_observation_id: "older-observation", requirements: [genuine] })).toThrow("La publicación cambió");
});
test("reviewed nonempty requirement inventory links approved evidence; empty, unreviewed and incomplete inventories never recommend", () => {
  const { w, p, j } = fixture();
  const input = { profile_version: p.id, vacancy_id: j.id, requirements: [requirement()], inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  const result = evaluate(w, input);
  expect(result.tier).toBe("recommended");
  expect(result.results[0]?.evidence_ids).toEqual(["ev"]);
  expect(result.coverage).toMatchObject({ supported_mandatory: 1, applicable_mandatory: 1, evaluated: 1, total: 1 });
  for (const change of [{ requirements: [] }, { inventory_reviewed: false }, { inventory_complete_asserted: false }]) expect(evaluate(w, { ...input, ...change }).tier).toBe("needs_information");
});

test("mandatory geographic restrictions override technical matches, while missing residence stays unknown", () => {
  const { w, p, j } = fixture();
  const location = { ...requirement(), id: "location", category: "location", claim_id: null, outcome: "unknown", text: "Remote residents of US only", interpretation: { allowed_countries: ["US"] } };
  const input = { profile_version: p.id, vacancy_id: j.id, requirements: [requirement(), location], inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  const result = evaluate(w, input);
  expect(result.tier).toBe("blocked"); expect(result.results[1]?.hard_blocker).toBe(true);
  const missing = w.createProfile({ ...p, preferences: {} });
  expect(evaluate(w, { ...input, profile_version: missing.id }).tier).toBe("needs_information");
});

test("academic work cannot satisfy professional years; undisclosed salary and absent floor do not lower a tier", () => {
  const { w, p, j } = fixture();
  const input = { profile_version: p.id, vacancy_id: j.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  const years = { ...requirement(), category: "professional_experience", text: "2 years of professional backend work", interpretation: { minimum_years: 2 } };
  expect(evaluate(w, { ...input, requirements: [years] }).tier).toBe("needs_information");
  const salary = { ...requirement(), id: "salary", category: "compensation", text: "Compensation undisclosed", claim_id: null, outcome: "unknown" };
  const result = evaluate(w, { ...input, requirements: [requirement(), salary] });
  expect(result.tier).toBe("recommended"); expect(result.results[1]?.outcome).toBe("not_applicable");
});

test("mandatory B2 conflicts with declared B1; vague English stays unknown and drafting language remains separate", () => {
  const { w, p, j } = fixture();
  const language = { ...p.claims[0]!, id: "english", category: "language", facts: { cefr: "B1" }, variants: { es: "Declaro inglés B1." } };
  const updated = w.createProfile({ ...p, claims: [...p.claims, language] });
  const req = { ...requirement(), id: "english", category: "working_language", text: "B2 English mandatory", claim_id: "english", interpretation: { minimum_cefr: "B2" } };
  const input = { profile_version: updated.id, vacancy_id: j.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  expect(evaluate(w, { ...input, requirements: [requirement(), req] }).tier).toBe("blocked");
  expect(evaluate(w, { ...input, requirements: [{ ...req, text: "Good English", interpretation: {} }] }).tier).toBe("needs_information");
  const englishJob = w.captureJob({ title: "Backend intern", text: "Java required", language: "en" });
  const result = evaluate(w, { ...input, vacancy_id: englishJob.id, requirements: [requirement()] });
  expect(result.results[0]?.outcome).toBe("supported");
  expect(result.results[0]?.drafting_eligible).toBe(false);
});

test("frozen evaluations remain reproducible and become stale after profile or posting changes; overrides preserve machine output", () => {
  const { w, p, j } = fixture();
  const evaluation = evaluate(w, { profile_version: p.id, vacancy_id: j.id, requirements: [requirement()], inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
  w.createProfile({ ...p, source_summary: "New synthetic version" });
  expect(w.evaluation(evaluation.id).stale).toBe(true);
  expect(w.evaluation(evaluation.id).profile_version).toBe(p.id);
  expect(() => w.overrideEvaluation(evaluation.id, { tier: "stretch", rationale: "" })).toThrow();
  w.overrideEvaluation(evaluation.id, { tier: "stretch", rationale: "Candidate chooses to explore a learning opportunity" });
  expect(w.evaluation(evaluation.id).tier).toBe("recommended");
  expect(w.evaluation(evaluation.id).overrides).toHaveLength(1);
});

test("professional-year scope and onsite preferences remain explicit; contradicted claims cannot be used", () => {
  const { w, p, j } = fixture();
  const professional = { ...p.claims[0]!, id: "work", category: "experience", context: "professional", facts: { professional_years: 1, occupational_scope: "software_development" } };
  const updated = w.createProfile({ ...p, preferences: { ...p.preferences, accepted_modalities: ["remote", "onsite_cucuta"] }, claims: [...p.claims, professional] });
  const base = { profile_version: updated.id, vacancy_id: j.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  const years = { ...requirement(), id: "years", category: "professional_experience", text: "2 years of professional backend work", claim_id: "work", interpretation: { minimum_years: 2, occupational_scope: "software_development" } };
  expect(evaluate(w, { ...base, requirements: [requirement(), years] }).results[1]?.outcome).toBe("gap_confirmed");
  const onsite = { ...requirement(), id: "modality", claim_id: null, category: "modality", outcome: "unknown", text: "Onsite Bogota required", interpretation: { modality: "onsite_elsewhere" } };
  expect(evaluate(w, { ...base, requirements: [requirement(), onsite] }).tier).toBe("blocked");
  const conflicted = fixture(true);
  expect(() => evaluate(conflicted.w, { ...base, profile_version: conflicted.p.id, vacancy_id: conflicted.j.id, requirements: [requirement()] })).toThrow();
});

test("ambiguous priorities never recommend and changed retained evidence makes an old supported evaluation stale", () => {
  const { w, p, j } = fixture();
  const base = { profile_version: p.id, vacancy_id: j.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  expect(evaluate(w, { ...base, requirements: [{ ...requirement(), priority: "unclear" }] }).tier).toBe("needs_information");
  const evaluation = evaluate(w, { ...base, requirements: [requirement()] });
  writeFileSync(join(w.store.directory, "evidence", p.evidence[0]!.hash, "excerpt.txt"), "Tampered synthetic evidence");
  expect(w.evaluation(evaluation.id).stale).toBe(true);
  expect(() => w.evaluate({ ...base, job_observation_id: j.observation_id, requirement_inventory_id: evaluation.requirement_inventory_id })).toThrow("Cambió la evidencia de la lista guardada");
});

test("vacancy queue sorts current tiers stably and never reuses a stale recommendation", () => {
  const { w, p, j } = fixture();
  const other = w.captureJob({ title: "Unassessed", text: "Synthetic", language: "es" });
  const evaluation = evaluate(w, { profile_version: p.id, vacancy_id: j.id, requirements: [requirement()], inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
  expect(w.jobs()[0]).toMatchObject({ id: j.id, current_evaluation: { id: evaluation.id, tier: "recommended" } });
  expect(w.jobs().find(row => row.id === other.id)?.current_evaluation).toBeNull();
  w.createProfile({ ...p, source_summary: "Changed version" });
  expect(w.jobs().find(row => row.id === j.id)?.current_evaluation).toBeNull();
  expect(w.jobs().map(row => row.id)).toEqual([other.id, j.id]);
});

test("quality reports count candidate labels per evaluation version without treating machine output as ground truth", () => {
  const { w, p, j } = fixture();
  expect(qualityReport(w).recommended_false_positive_rate.percent).toBeNull();
  const e = evaluate(w, { profile_version: p.id, vacancy_id: j.id, requirements: [requirement()], inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
  w.reviewQuality(e.id, { label: "not_relevant", rationale: "Synthetic candidate disagreement" });
  expect(qualityReport(w)).toMatchObject({ labeled_evaluations: 1, recommended_false_positive_rate: { numerator: 1, denominator: 1, percent: 100 } });
  w.reviewQuality(e.id, { label: "unknown", rationale: "Candidate withdraws judgment pending more facts" });
  expect(qualityReport(w)).toMatchObject({ labeled_evaluations: 1, unknown_labels: 1, recommended_false_positive_rate: { numerator: 0, denominator: 0, percent: null } });
});

test("preferred gaps do not displace a fully supported mandatory inventory; internship and authorization evidence need the right scope", () => {
  const { w, p, j } = fixture();
  const base = { profile_version: p.id, vacancy_id: j.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  const preferred = { ...requirement(), id: "preferred", priority: "preferred", text: "Docker preferred", outcome: "gap_confirmed", claim_id: null };
  expect(evaluate(w, { ...base, requirements: [requirement(), preferred] }).tier).toBe("recommended");
  const authorization = { ...requirement(), id: "authorization", category: "authorization", claim_id: null, outcome: "unknown", text: "Eligible internship agreement required" };
  expect(evaluate(w, { ...base, requirements: [requirement(), authorization] }).tier).toBe("needs_information");
  expect(() => evaluate(w, { ...base, requirements: [{ ...requirement(), category: "education", text: "Currently enrolled student" }] })).toThrow("una habilidad técnica no prueba matrícula ni autorización");
  const student = w.createProfile({ ...p, claims: [...p.claims, { ...p.claims[0]!, id: "student", category: "education", variants: { es: "Soy estudiante en esta prueba sintética." } }] });
  expect(evaluate(w, { ...base, profile_version: student.id, requirements: [{ ...requirement(), category: "education", claim_id: "student", text: "Currently enrolled student" }] }).tier).toBe("recommended");
});
