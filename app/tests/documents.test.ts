import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { Documents } from "../src/services/documents";
import { createBackup, verifyBackup } from "../src/storage/backup";
import { outcomes } from "../src/services/outcomes";

test("a reviewer response cannot be previewed against a changed posting", () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-review-freshness-")), store = new Store(directory);
  try {
    const w = new Workspace(store), docs = new Documents(w);
    const p = w.createProfile({ approved: true, source_summary: "Synthetic", preferences: {},
      evidence: [{ id: "ev", kind: "candidate_answer", reference: "Synthetic", locator: "1", excerpt: "Java academic project", retain_approved: true }],
      claims: [{ id: "java", category: "skill", context: "academic", contribution: "Implemented endpoint", status: "confirmed", evidence_status: "declared", evidence_ids: ["ev"], variants: { es: "Implementé un endpoint Java." }, approved_languages: ["es"] }] });
    const posting = { title: "Synthetic Java internship", text: "Java required", url: "https://example.org/reviewer-freshness", language: "es" };
    const app = w.prepare(w.captureJob(posting).id);
    const blocks = [{ claim_id: "java", text: "Implementé un endpoint Java." }];
    const artifact = docs.create({ application_id: app.id, profile_version: p.id, kind: "cv", language: "es", blocks });
    const packet = docs.reviewerPacket(artifact.id);
    const response = { ...packet.output_schema, packet_id: packet.id, notes: "Synthetic review", blocks };
    expect(docs.previewReview(response).artifact_id).toBe(artifact.id);
    w.captureJob({ ...posting, text: "Java and a new mandatory condition" });
    expect(() => docs.previewReview(response)).toThrow("El perfil o la vacante cambiaron");
    expect(() => docs.reviewerPacket(artifact.id)).toThrow("El perfil o la vacante cambiaron");
    expect(docs.list(app.id)).toHaveLength(1);
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("documents use exact approved language claims, immutable application versions and explicit review; text works without PDF tools", () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-documents-")), store = new Store(directory);
  try {
    const w = new Workspace(store), docs = new Documents(w);
    const p = w.createProfile({ approved: true, source_summary: "Synthetic", preferences: {},
      evidence: [{ id: "ev", kind: "candidate_answer", reference: "Synthetic", locator: "1", excerpt: "Java academic project", retain_approved: true }],
      claims: [{ id: "java", category: "skill", context: "academic", contribution: "Implemented endpoint", status: "confirmed", evidence_status: "declared", evidence_ids: ["ev"], caveats: "Nota interna QA: no compartir.", variants: { es: "Implementé un endpoint Java." }, approved_languages: ["es"] }] });
    const j = w.captureJob({ title: "Práctica Java", text: "Java required. Docker preferred.", company: "Same company", language: "es" }); const app = w.prepare(j.id);
    const input = { application_id: app.id, profile_version: p.id, kind: "cv", language: "es", blocks: [{ claim_id: "java", text: "Implementé un endpoint Java." }] };
    const preview = docs.preview(input);
    expect(preview.content).toContain("Implementé un endpoint Java.");
    expect(preview.content).toContain("Contexto académico");
    expect(preview.content).not.toContain("Nota interna QA");
    expect(w.profile(p.id).claims[0]?.caveats).toContain("Nota interna QA");
    expect(docs.list(app.id)).toHaveLength(0);
    expect(preview.changes.added_claim_ids).toEqual(["java"]);
    const contact = w.saveContact({ approved: true, name: "Synthetic Candidate", email: "synthetic@example.org", links: [] });
    expect(docs.preview(input).content).not.toContain("synthetic@example.org");
    expect(docs.preview({ ...input, contact_id: contact.id }).content).toContain("synthetic@example.org");
    const r = { id: "java-required", text: "Java required", locator: "Synthetic requirement", category: "skill", priority: "required", outcome: "supported", claim_id: "java", rationale: "Narrow Java project claim", interpretation: {} };
    const context = { profile_version: p.id, vacancy_id: j.id, job_observation_id: j.observation_id };
    const inventory = w.createRequirementInventory({ ...context, requirements: [r, { ...r, id: "docker-gap", text: "Docker preferred", priority: "preferred", claim_id: null, outcome: "gap_confirmed" }] });
    const evaluation = w.evaluate({ ...context, requirement_inventory_id: inventory.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
    const checked = docs.preview({ ...input, evaluation_id: evaluation.id, keywords: ["Java", "Docker"] });
    expect(checked.keyword_coverage).toMatchObject({ numerator: 1, denominator: 2 });
    expect(checked.keyword_coverage.items.find(item => item.keyword === "Docker")).toMatchObject({ present: false, supported: false });
    expect(checked.content).not.toContain("Docker");
    expect(() => docs.preview({ ...input, keywords: ["Java"] })).toThrow("Elige una evaluación");
    expect(() => docs.preview({ ...input, evaluation_id: evaluation.id, keywords: ["Kubernetes"] })).toThrow("«Kubernetes» no aparece en los requisitos de la evaluación elegida");
    expect(() => docs.create({ ...input, blocks: [{ claim_id: "java", text: "Improved performance by 90% with Docker" }] })).toThrow();
    expect(() => docs.create({ ...input, language: "en" })).toThrow();
    const a = docs.create(input), b = docs.create(input);
    const legacy = { ...a };
    delete legacy.content_policy;
    store.update("artifact", legacy);
    expect(docs.requiresNewDraft(docs.get(a.id))).toBe(true);
    expect(() => docs.review(a.id, true)).toThrow("puede incluir notas internas");
    store.update("artifact", a);
    const backupRoot = join(directory, "../", `jobsearch-backup-${crypto.randomUUID()}`);
    try {
      expect(verifyBackup(backupRoot, createBackup(store, backupRoot).id).artifacts_valid).toBe(true);
      unlinkSync(join(directory, b.relative_path));
      const damaged = verifyBackup(backupRoot, createBackup(store, backupRoot).id);
      expect(damaged.artifacts_valid).toBe(false);
      expect(damaged.artifact_issues).toContainEqual({ id: b.id, code: "ARTIFACT_UNAVAILABLE" });
    } finally { rmSync(backupRoot, { recursive: true, force: true }); }
    expect(a.version).toBe(1); expect(b.version).toBe(2); expect(a.relative_path).not.toBe(b.relative_path);
    expect(readFileSync(join(directory, a.relative_path), "utf8")).toContain("Implementé un endpoint Java.");
    expect(a.checks.compile).toBe("not_run"); expect(a.checks.visual_review).toBe("not_run");
    expect(() => docs.review(a.id, false)).toThrow(); docs.review(a.id, true);
    const reviewPacket = docs.reviewerPacket(a.id);
    const response = { schema_version: 1, packet_id: reviewPacket.id, artifact_id: a.id, artifact_hash: a.file_hash, input_hash: reviewPacket.input_hash, notes: "Synthetic reviewer: retain the narrow academic wording", citations: ["java"], blocks: input.blocks };
    expect(() => docs.previewReview({ ...response, blocks: [{ claim_id: "java", text: "Built a production Docker platform" }] })).toThrow();
    const reviewPreview = docs.previewReview(response);
    expect(docs.list(app.id)).toHaveLength(2);
    expect(() => docs.acceptReview(reviewPreview.id, false)).toThrow("ACCEPTANCE_REQUIRED");
    const revised = docs.acceptReview(reviewPreview.id, true);
    expect(revised.version).toBe(3); expect(w.application(app.id).stage).toBe("preparing");
    const contacted = docs.create({ ...input, contact_id: contact.id });
    expect(docs.readiness(app.id).text_ready).toBe(false);
    docs.review(contacted.id, true);
    expect(docs.readiness(app.id)).toMatchObject({ text_ready: true, pdf_ready: false });
    expect(w.application(app.id).stage).toBe("preparing");
    const submitted = { type: "submitted", asserted_completed: true, occurred_at: "2026-11-10T12:00:00Z", key: "synthetic-submission" };
    expect(() => w.event(app.id, { ...submitted, artifact_ids: ["unknown"] })).toThrow("INVALID_SUBMISSION_ARTIFACT");
    expect(w.event(app.id, { ...submitted, artifact_ids: [contacted.id] }).artifact_ids).toEqual([contacted.id]);
    expect(outcomes(w, { as_of: "2026-11-10T13:00:00Z" }).by_document_version).toContainEqual(expect.objectContaining({ key: contacted.id, submitted: 1 }));
    const other = w.prepare(w.captureJob({ title: "Other role", text: "Synthetic", company: "Same company", language: "es" }).id);
    expect(docs.create({ ...input, application_id: other.id }).relative_path).not.toBe(a.relative_path);
    w.createProfile({ ...p, source_summary: "Changed" });
    expect(() => docs.review(b.id, true)).toThrow();
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});
