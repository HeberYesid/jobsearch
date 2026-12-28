import { automaticMatch } from "../src/domain/automatic-matching";
import { expect, test } from "bun:test";
import type { Job } from "../src/domain/jobs";
import { compareRequirements, evaluateInventory, rulesVersion, type RequirementInventory, type RequirementResult } from "../src/domain/matching";
import type { Profile } from "../src/domain/profile";

const profile: Profile = {
  id: "profile", created_at: "2026-11-01T00:00:00Z", source_summary: "Perfil ficticio",
  input_hash: "profile-hash", approved: true, preferences: {}, claims: [], evidence: [],
};

const posting: Job = {
  id: "job", observation_id: "capture", identity: "manual:test", title: "Vacante ficticia",
  text: "  💻 Cafe\u0301:\n  C++ (17)\tobligatorio. También C++ (17).", language: "es",
  company: null, url: null, apply_url: null, salary: null, location: null, posted_at: null,
  publication_precision: "unknown", captured_at: "2026-11-01T00:00:00Z", verification: "unverified",
  source: "manual", input_hash: "job-hash", evaluation_state: "not_evaluated",
};

const requirement: RequirementResult = {
  id: "skill", text: "C++ (17)", locator: "Primera frase", category: "skill", priority: "required",
  outcome: "unknown", claim_id: null, evidence_ids: [], evidence_locators: [], rationale: "Falta evidencia",
  interpretation: {}, hard_blocker: false, drafting_eligible: false,
};

test("las citas registran la primera coincidencia literal sobre el texto normalizado en UTF-16", () => {
  const result = compareRequirements(profile, posting, [{ ...requirement, text: "Café: C++ (17) obligatorio." }]);
  expect(result).toMatchObject([{ text: "Café: C++ (17) obligatorio.", quote_source: { start: 3, end: 30 } }]);
  expect(compareRequirements(profile, posting, [requirement])).toMatchObject([{ quote_source: { start: 9, end: 17 } }]);
});

test.each(["++ (17)", "obligat", "Obligatorio."])("la cita %s debe coincidir literalmente y en límites de palabra", text => {
  expect(() => compareRequirements(profile, posting, [{ ...requirement, text }])).toThrow(expect.objectContaining({ code: "REQUIREMENT_QUOTE_NOT_FOUND" }));
});

test("una brecha confirmada solo da el estado bloqueado si es obligatoria y excluyente", () => {
  const supported: RequirementResult = { ...requirement, outcome: "supported" };
  const gap: RequirementResult = { ...requirement, id: "extra", outcome: "gap_confirmed", priority: "preferred", hard_blocker: true };
  const inventory: RequirementInventory = {
    id: "requirements", profile_version: profile.id, vacancy_id: posting.id, job_observation_id: posting.observation_id,
    rules_version: rulesVersion, inventory_status: "pending_review", requirements: [supported, gap],
  };
  const decision = { inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true };
  expect(evaluateInventory(profile, inventory, decision)).toMatchObject({
    tier: "recommended", coverage: { supported_mandatory: 1, applicable_mandatory: 1, evaluated: 2, total: 2 },
  });
  expect(evaluateInventory(profile, { ...inventory, requirements: [supported, { ...gap, priority: "required", hard_blocker: false }] }, decision)).toMatchObject({
    tier: "stretch", coverage: { supported_mandatory: 1, applicable_mandatory: 2, evaluated: 2, total: 2 },
  });
  expect(evaluateInventory(profile, { ...inventory, requirements: [supported, { ...gap, priority: "required" }] }, decision)).toMatchObject({
    tier: "blocked", coverage: { supported_mandatory: 1, applicable_mandatory: 2, evaluated: 2, total: 2 },
  });
});

test("equivalent skill alternatives collapse and spaced year thresholds survive", () => {
  const text = "Python / Docker is required. Docker or Python is required. At least 3 + years of IT support.";
  const { requirements } = automaticMatch({ ...posting, title: "Developer", text, language: "en" });
  expect(requirements.filter(row => row.category === "skill").map(row => row.label)).toEqual(["Python o Docker"]);
  expect(requirements.some(row => row.label === "3 años · it_support")).toBe(true);
});
