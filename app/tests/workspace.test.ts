import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { createBackup, verifyBackup } from "../src/storage/backup";

const stores: Store[] = [], directories: string[] = [];
afterEach(() => { stores.splice(0).forEach(s => s.close()); directories.splice(0).forEach(d => rmSync(d, { recursive: true, force: true })); });
export function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-workspace-")); directories.push(dir);
  const store = new Store(dir); stores.push(store);
  return new Workspace(store);
}

test("la paginación y los duplicados conservan el orden de captura entre grupos", () => {
  const w = workspace();
  const capture = (company: string, source: string, location?: string) => w.captureJob({
    title: "Developer", company, location, text: "Backend", language: "en",
  }, { source, recordId: crypto.randomUUID(), fetchedAt: new Date().toISOString() });
  const a = capture("Ágil", "one", "Cali"), b = capture("Beta", "one");
  const c = capture("Beta", "two"), d = capture("ÁGIL", "two", "cali");
  const e = capture("Ágil", "two", "Bogotá");
  expect(w.possibleDuplicates().map(p => [p.primary_id, p.secondary_id])).toEqual([[a.id, d.id], [b.id, c.id]]);
  expect(w.jobPage(1, 2).page.map(j => j.id)).toEqual([d.id, c.id]);
  expect(w.jobPage(5, 2)).toEqual({ total: 5, page: [] });
  w.store.update("job", { ...e, canonical_id: d.id });
  w.store.update("job", { ...d, canonical_id: a.id });
  expect(w.jobPage(2, 2).page.map(j => j.id)).toEqual([a.id, e.id]);
  expect(w.observations(e.id).map(o => o.vacancy_id)).toEqual([a.id, d.id, e.id]);
  expect(w.possibleDuplicates().map(p => p.primary_id)).toEqual([b.id]);
});
export const profileInput = () => ({
  source_summary: "Synthetic candidate-approved declarations", approved: true,
  preferences: { residence: "Colombia", target: "backend" },
  evidence: [{ id: "ev-java", kind: "candidate_answer", reference: "Synthetic interview", locator: "answer 1", excerpt: "I implemented a Java project endpoint.", retain_approved: true }],
  claims: [{ id: "java", category: "skill", context: "academic", contribution: "Implemented endpoint", status: "confirmed", evidence_status: "declared", evidence_ids: ["ev-java"], caveats: "Project work, not professional years", variants: { es: "Implementé un endpoint Java." }, approved_languages: ["es"] }],
});

test("profiles preserve immutable versions; claims require evidence, contribution and approved language", () => {
  const w = workspace();
  const first = w.createProfile(profileInput());
  expect(w.eligibleClaims(first.id, "es").usable.map(c => c.id)).toEqual(["java"]);
  expect(w.eligibleClaims(first.id, "en").pending[0]?.reason).toBe("language_variant_pending");
  const changed = profileInput(); changed.claims[0]!.evidence_status = "conflicted";
  const second = w.createProfile(changed);
  expect(w.eligibleClaims(second.id, "es").usable).toHaveLength(0);
  expect(w.profile(first.id).claims[0]!.evidence_status).toBe("declared");
  changed.claims[0]!.evidence_status = "declared"; changed.claims[0]!.contribution = "";
  expect(w.eligibleClaims(w.createProfile(changed).id, "es").usable).toHaveLength(0);
  changed.claims[0]!.evidence_ids = ["nonexistent"];
  expect(() => w.createProfile(changed)).toThrow("UNKNOWN_EVIDENCE");
});

test("candidate-approved contacts are separate from evidence profiles and assistant packets", () => {
  const w = workspace(), p = w.createProfile(profileInput());
  expect(() => w.saveContact({ name: "Synthetic Candidate", email: "synthetic@example.org" })).toThrow("CONTACT_APPROVAL_REQUIRED");
  const contact = w.saveContact({ approved: true, name: "Synthetic Candidate", email: "synthetic@example.org", phone: "+57 000 000", location: "Synthetic city", links: ["https://example.org/portfolio"] });
  expect(w.contact()?.id).toBe(contact.id);
  expect(JSON.stringify(w.profile(p.id))).not.toContain("synthetic@example.org");
  const j = w.captureJob({ title: "Synthetic", text: "Java", language: "es" });
  expect(JSON.stringify(w.packet({ profile_version: p.id, vacancy_id: j.id, language: "es", operation: "review_notes", claim_ids: ["java"] }))).not.toContain("synthetic@example.org");
});

test("manual jobs preserve source snapshots and unknown facts; tracking variants preserve identity without losing observations", () => {
  const w = workspace();
  const a = w.captureJob({ title: "Práctica backend", url: "https://example.org/jobs?id=1&utm_source=test", text: "Vacante sintética <script>alert(1)</script>", language: "es" });
  expect(a.salary).toBeNull(); expect(a.posted_at).toBeNull(); expect(a.verification).toBe("unverified");
  const b = w.captureJob({ title: "Práctica backend revisada", url: "https://example.org/jobs?id=1&utm_source=other", text: "Nuevo texto", language: "es" });
  expect(b.id).toBe(a.id); expect(b.observation_id).not.toBe(a.observation_id);
  expect(w.observations(a.id)).toHaveLength(2);
  expect(w.observations(a.id)[0]?.text).toContain("<script>");
  const c = w.captureJob({ title: "Práctica backend", url: "https://example.org/jobs?id=2", text: "Otra requisición", language: "es" });
  expect(c.id).not.toBe(a.id);
  expect(() => w.captureJob({ title: "Unsafe URL", url: "javascript:alert(1)", text: "Text", language: "es" })).toThrow("INVALID_URL");
});

test("preparation/download/open-link never submit; explicit submission requires time and assertion and retries create one event", () => {
  const w = workspace();
  const j = w.captureJob({ title: "Synthetic", text: "Backend internship", language: "en" });
  const a = w.prepare(j.id);
  expect(w.prepare(j.id).id).toBe(a.id);
  for (const type of ["download", "open_link", "note"]) w.event(a.id, { type, notes: "Local action", key: type });
  expect(w.application(a.id).stage).toBe("preparing");
  expect(() => w.event(a.id, { type: "submitted", key: "send" })).toThrow("SUBMISSION_ASSERTION_REQUIRED");
  const submission = { type: "submitted", key: "send", asserted_completed: true, occurred_at: "2026-11-10T15:00:00Z", notes: "Candidate reports actual completed submission" };
  const e = w.event(a.id, submission);
  expect(w.event(a.id, submission).id).toBe(e.id);
  expect(w.application(a.id).stage).toBe("submitted");
  expect(w.timeline(a.id).filter(e => e.type === "submitted")).toHaveLength(1);
  expect(() => w.event(a.id, { type: "offer", key: "offer" })).toThrow("RESULT_REASON_REQUIRED");
});

test("assistant notes are previewed, version-bound and accepted explicitly; proposals cannot confirm claims or submit", () => {
  const w = workspace(); const input = { ...profileInput(), contact: { email: "private-fixture@example.org" } }; const p = w.createProfile(input);
  const j = w.captureJob({ title: "Práctica", text: "Java", language: "es" });
  const packet = w.packet({ profile_version: p.id, vacancy_id: j.id, language: "es", claim_ids: ["java"], operation: "review_notes" });
  expect(JSON.stringify(packet)).not.toContain("private-fixture@example.org");
  const response = { schema_version: 1, packet_id: packet.id, operation: "review_notes", profile_version: p.id, job_observation_id: j.observation_id, input_hash: packet.input_hash, notes: "Synthetic review proposal", citations: ["java"], unknowns: ["Practice paperwork"] };
  const preview = w.previewNotes(response);
  expect(w.store.list("reviewed_note")).toHaveLength(0);
  expect(() => w.acceptNotes(preview.id, false)).toThrow("ACCEPTANCE_REQUIRED");
  expect(w.acceptNotes(preview.id, true).notes).toBe("Synthetic review proposal");
  expect(() => w.previewNotes({ ...response, submitted: true })).toThrow("UNSUPPORTED_RESPONSE_FIELD");
  w.captureJob({ title: "Updated", url: "https://example.org/2", text: "Text", language: "es" });
  w.createProfile(profileInput());
  expect(() => w.previewNotes(response)).toThrow("Los datos cambiaron");
});

test("legacy import is a hash-bound dry run and repeated commits do not duplicate; tracker never proves submission", () => {
  const w = workspace();
  const input = { kind: "seen_jobs", source: "synthetic-seen.json", contents: JSON.stringify({ seen: { legacy: { title: "Legacy Java", url: "https://example.org/legacy", fit: "high", status: "ranked", extra_legacy: "preserved" } } }) };
  const preview = w.previewImport(input);
  expect(w.store.list("job")).toHaveLength(0);
  expect(() => w.commitImport(preview.id, "wrong", true)).toThrow("INPUT_HASH_MISMATCH");
  const committed = w.commitImport(preview.id, preview.input_hash, true);
  expect(w.commitImport(preview.id, preview.input_hash, true)).toEqual(committed);
  expect(w.store.list("job")).toHaveLength(1);
  expect(w.store.list("application")).toHaveLength(0);
  const j = w.store.list("job")[0]!;
  expect(w.job(j.id).language_status).toBe("pending_review");
  w.reviewJobLanguage(j.id, "es"); expect(w.job(j.id).language_status).toBe("candidate_selected");
  expect(w.observations(j.id)[0]?.raw).toMatchObject({ legacy: { extra_legacy: "preserved" } });
  const csv = w.previewImport({ kind: "tracker", source: "synthetic.csv", contents: 'company,title,url,status\nExample,"Junior, backend",https://example.org/csv,applied\n' });
  expect(csv.ambiguous_rows).toBe(1);
  expect(() => w.commitImport(csv.id, csv.input_hash, true)).toThrow("TRACKER_CLASSIFICATION_REQUIRED");
  w.commitImport(csv.id, csv.input_hash, true, ["preparing"]);
  expect(w.store.list("application")[0]?.stage).toBe("preparing");
});

test("consistent backup restores records and retained evidence to a separate directory while leaving active data intact", () => {
  const w = workspace();
  const p = w.createProfile(profileInput());
  const backupRoot = mkdtempSync(join(tmpdir(), "jobsearch-backups-")); directories.push(backupRoot);
  const backup = createBackup(w.store, backupRoot);
  w.captureJob({ title: "Created after backup", text: "Synthetic", language: "en" });
  const report = verifyBackup(backupRoot, backup.id);
  expect(report.hashes_valid).toBe(true); expect(report.counts.profile).toBe(1); expect(report.counts.job).toBeUndefined();
  expect(report.retained_evidence_valid).toBe(true);
  expect(w.store.list("job")).toHaveLength(1);
  expect(w.eligibleClaims(p.id, "es").usable).toHaveLength(1);
});

test("typed assistant requirement proposals are validated and accepted only as pending-review inventories", () => {
  const w = workspace(), p = w.createProfile(profileInput()), j = w.captureJob({ title: "Práctica", text: "Java required", language: "es" });
  const packet = w.packet({ profile_version: p.id, vacancy_id: j.id, language: "es", claim_ids: ["java"], operation: "requirement_review" });
  const response = { schema_version: 1, packet_id: packet.id, profile_version: p.id, job_observation_id: j.observation_id, input_hash: packet.input_hash, operation: "requirement_review", citations: ["java"], unknowns: [],
    requirements: [{ id: "r1", text: "Java required", locator: "sentence 1", category: "skill", priority: "required", outcome: "supported", claim_id: "java", rationale: "Narrow academic Java implementation", interpretation: {} }] };
  const preview = w.previewRequirements(response);
  expect(w.store.list("evaluation")).toHaveLength(0);
  expect(() => w.previewRequirements({ ...response, requirements: [{ ...response.requirements[0], claim_id: "nonexistent" }] })).toThrow();
  expect(() => w.previewRequirements({ ...response, requirements: [{ ...response.requirements[0], text: "COBOL required" }] })).toThrow("no aparece en la publicación");
  const previous = w.store.insert("requirements_preview", { ...preview, id: "legacy-preview", requirements: [{ ...response.requirements[0], text: "COBOL required" }] });
  expect(() => w.acceptRequirements(previous.id, true)).toThrow("Vuelve a generar la vista previa");
  expect(() => w.acceptRequirements(preview.id, false)).toThrow();
  const accepted = w.acceptRequirements(preview.id, true);
  expect(accepted.inventory_status).toBe("pending_review"); expect(w.store.list("evaluation")).toHaveLength(0);
  expect(w.acceptRequirements(preview.id, true).id).toBe(accepted.id);
  const result = w.evaluate({ profile_version: p.id, vacancy_id: j.id, job_observation_id: j.observation_id,
    requirement_inventory_id: accepted.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
  expect(result).toMatchObject({ requirement_inventory_id: accepted.id, tier: "recommended", results: preview.requirements });
});

test("preparar una vacante importada como guardada avanza la misma postulación una sola vez", () => {
  const w = workspace();
  const preview = w.previewImport({ kind: "tracker", source: "QA", contents: "title,url,status\nQA,https://example.org/qa,Applied" });
  w.commitImport(preview.id, preview.input_hash, true, ["saved"]);
  const saved = w.store.list("application")[0]!;
  expect(w.timeline(saved.id).map(event => event.type)).toEqual(["saved"]);
  expect(w.prepare(String(saved.vacancy_id))).toMatchObject({ id: saved.id, stage: "preparing" });
  expect(w.prepare(String(saved.vacancy_id))).toMatchObject({ id: saved.id, stage: "preparing" });
  expect(w.timeline(saved.id).map(event => event.type)).toEqual(["saved", "preparing"]);
});

test("los entregables se guardan por postulación y se vuelven a revisar si cambia la publicación", () => {
  const w = workspace(), posting = { title: "Práctica", text: "Adjunta CV y portafolio.", url: "https://example.org/delivery", language: "es" };
  const job = w.captureJob(posting), a = w.prepare(job.id);
  const items = [{ kind: "cv", description: "", ready: true }, { kind: "portfolio", description: "Enlace de muestra", ready: false }];
  expect(w.deliveryChecklist(a.id)).toMatchObject({ reviewed: false, items: [] });
  expect(w.saveDeliveryChecklist(a.id, { job_observation_id: job.observation_id, items })).toMatchObject({ reviewed: true, items });
  expect(w.deliveryChecklist(a.id)).toMatchObject({ reviewed: true, items });
  expect(w.timeline(a.id).map(event => event.type)).toEqual(["preparing"]);
  const updated = w.captureJob({ ...posting, text: "Envía solo el CV." });
  expect(w.deliveryChecklist(a.id)).toMatchObject({ reviewed: false, items });
  expect(() => w.saveDeliveryChecklist(a.id, { job_observation_id: job.observation_id, items: [] })).toThrow("La publicación cambió");
  expect(w.saveDeliveryChecklist(a.id, { job_observation_id: updated.observation_id, items: [] })).toMatchObject({ reviewed: true, items: [] });
});

test("candidate duplicate merge/unmerge preserves observation IDs, applications and aliases; different requisitions remain separate", () => {
  const w = workspace();
  const a = w.captureJob({ title: "Backend", company: "Synthetic", url: "https://example.org/a?id=1", text: "First", language: "en" });
  const b = w.captureJob({ title: "Backend", company: "Synthetic", url: "https://example.org/b?id=2", text: "Second", language: "en" });
  const prepared = w.prepare(b.id);
  expect(w.job(a.id).id).not.toBe(w.job(b.id).id);
  expect(() => w.duplicateDecision(a.id, { secondary_id: b.id, action: "merge", reason: "", confirmed: true })).toThrow();
  w.duplicateDecision(a.id, { secondary_id: b.id, action: "merge", reason: "Candidate verified same requisition at both URLs", confirmed: true });
  expect(w.prepare(a.id).id).toBe(prepared.id);
  expect(w.observations(a.id).map(o => o.id).sort()).toEqual([a.observation_id, b.observation_id].sort());
  w.captureJob({ title: "Backend refreshed", url: "https://example.org/b?id=2", text: "Updated", language: "en" });
  expect(w.canonicalJobId(b.id)).toBe(a.id);
  w.duplicateDecision(a.id, { secondary_id: b.id, action: "unmerge", reason: "Candidate found a separate requisition", confirmed: true });
  expect(w.canonicalJobId(b.id)).toBe(b.id); expect(w.observations(a.id)).toHaveLength(1);
  expect(w.timeline(prepared.id)).toHaveLength(1);
});

test("correcting an incorrectly recorded submission appends history and removes its sent state without rewriting the original", () => {
  const w = workspace(), a = w.prepare(w.captureJob({ title: "Synthetic", text: "Test", language: "en" }).id);
  const sent = w.event(a.id, { type: "submitted", asserted_completed: true, occurred_at: "2026-11-10T12:00:00Z", key: "s" });
  w.event(a.id, { type: "correction", corrects_event_id: sent.id, occurred_at: "2026-11-10T12:01:00Z", notes: "Candidate corrects an accidental confirmation; no external submission was completed", key: "correction" });
  expect(w.application(a.id).stage).toBe("preparing");
  expect(w.timeline(a.id).find(e => e.id === sent.id)?.type).toBe("submitted");
  expect(w.effectiveTimeline(a.id).some(e => e.type === "submitted")).toBe(false);
  expect(w.timeline(a.id)).toHaveLength(3);
  expect(w.event(a.id, { type: "submitted", asserted_completed: true, occurred_at: "2026-11-10T12:02:00Z", key: "replacement" }).type).toBe("submitted");
});

test("an effective submission blocks closing without submission and a second submission after withdrawal", () => {
  const w = workspace(), a = w.prepare(w.captureJob({ title: "Synthetic", text: "Test", language: "en" }).id);
  const occurred_at = "2026-11-10T12:00:00Z";
  const submission = { type: "submitted", asserted_completed: true, occurred_at, key: "original" };
  const closed = { type: "closed_without_submission", notes: "Candidate closed the application", occurred_at, key: "closed" };
  const sent = w.event(a.id, submission);
  const expectBlocked = () => {
    const application = w.application(a.id), history = w.timeline(a.id);
    expect(() => w.event(a.id, closed)).toThrow(expect.objectContaining({ code: "INVALID_TRANSITION" }));
    expect(() => w.event(a.id, { ...submission, key: "duplicate" })).toThrow(expect.objectContaining({ code: "ALREADY_SUBMITTED" }));
    expect(w.application(a.id)).toEqual(application);
    expect(w.timeline(a.id)).toEqual(history);
  };
  expectBlocked();
  w.event(a.id, { type: "withdrawn", notes: "Candidate withdrew", occurred_at, key: "withdrawn" });
  expectBlocked();
  expect(w.event(a.id, submission)).toEqual(sent);
  w.event(a.id, { type: "correction", corrects_event_id: sent.id, notes: "Candidate recorded the submission by mistake", occurred_at, key: "correction" });
  expect(w.event(a.id, closed).type).toBe("closed_without_submission");
  expect(w.application(a.id).stage).toBe("closed_without_submission");
});
