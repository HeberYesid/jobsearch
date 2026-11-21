import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { startServer } from "../src/server";

const resources: { store: Store; dir: string }[] = [];
afterEach(() => { for (const r of resources.splice(0)) { r.store.close(); rmSync(r.dir, { recursive: true, force: true }); } });
function fixture() { const dir = mkdtempSync(join(tmpdir(), "jobsearch-source-import-")), store = new Store(dir); resources.push({ store, dir }); return new Workspace(store); }

test("HTML source import previews ATS link and requires confirmation for missing fields", () => {
  const w = fixture();
  const preview = w.previewSourceImport({ source_id: "linkedin-alert", format: "html", content: '<h1>Backend intern</h1><p>Company: Synthetic Labs</p><a href="https://boards.greenhouse.io/synthetic/jobs/123">Apply</a>', original_url: "https://www.linkedin.com/jobs/view/123" });
  expect(preview.detected.title).toBe("Backend intern");
  expect(preview.detected.apply_url).toBe("https://boards.greenhouse.io/synthetic/jobs/123");
  expect(preview.detected.ats_links).toEqual([{ provider: "greenhouse", url: "https://boards.greenhouse.io/synthetic/jobs/123" }]);
  expect(preview.requires_confirmation).toBe(true);
  expect(preview.confirmation_required).toContain("location");
  expect(() => w.commitSourceImport(preview.id, preview.input_hash, false)).toThrow("SOURCE_IMPORT_CONFIRMATION_REQUIRED");
});

test("email import commits an original observation and related ATS observation without contacting the source", () => {
  const w = fixture();
  const preview = w.previewSourceImport({ source_id: "indeed-alert", format: "eml", content: "Subject: Junior API developer\n\nTitle: Junior API developer\nCompany: Synthetic\nLocation: Remote\nApply: https://jobs.lever.co/synthetic/abc\nBuild APIs with TypeScript." });
  expect(preview.requires_confirmation).toBe(false);
  const committed = w.commitSourceImport(preview.id, preview.input_hash, true);
  const job = w.job(committed.vacancy_id);
  expect(job.source).toBe("indeed-alert");
  expect(job.source_url).toBeNull();
  expect(job.apply_url).toBe("https://jobs.lever.co/synthetic/abc");
  expect(w.store.list("ats_observation")).toEqual([expect.objectContaining({ provider: "lever", vacancy_id: job.id })]);
  expect(w.observations(job.id)).toHaveLength(1);
});

test("JSON import reuses a strong application URL identity and remains idempotent", () => {
  const w = fixture();
  const first = w.captureJob({ title: "Backend", company: "Synthetic", location: "Remote", text: "Role", language: "en", url: "https://example.org/listing/1", apply_url: "https://apply.workable.com/synthetic/j/1" });
  const preview = w.previewSourceImport({ source_id: "manual", format: "json", content: JSON.stringify({ title: "Backend", company: "Synthetic", location: "Remote", description: "Updated", url: "https://example.org/other", apply_url: "https://apply.workable.com/synthetic/j/1" }) });
  const committed = w.commitSourceImport(preview.id, preview.input_hash, true);
  expect(committed.vacancy_id).toBe(first.id);
  expect(w.store.list("job")).toHaveLength(1);
  expect(w.commitSourceImport(preview.id, preview.input_hash, true)).toEqual(committed);
});

test("HTTP source import preview and commit are exposed as local idempotent routes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-source-import-http-"));
  const app = startServer({ dataDir: dir, port: 0 });
  try {
    const post = (path: string, body: unknown, key: string) => fetch(new URL(`api/${path}`, app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body) });
    const previewResponse = await post("source-imports/preview", { source_id: "linkedin-alert", format: "text", content: "Backend engineer\nCompany: Synthetic\nLocation: Remote\nApply: https://example.org/apply" }, "source-preview");
    expect(previewResponse.status).toBe(201);
    const preview = await previewResponse.json() as { id: string; input_hash: string };
    const commit = await post("source-imports/commit", { preview_id: preview.id, input_hash: preview.input_hash, accepted: true }, "source-commit");
    expect(commit.status).toBe(201);
    expect((await commit.json()).vacancy_id).toBeString();
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
