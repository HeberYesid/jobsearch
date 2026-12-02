import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { Documents } from "../src/services/documents";
import { latexCommand, renderPdf, texEscape } from "../src/services/pdf";

test("controlled TeX escapes commands, braces and special characters instead of executing draft text", () => {
  expect(texEscape("\\input{private} 90% & $x_1")).toBe("\\textbackslash{}input\\{private\\} 90\\% \\& \\$x\\_1");
});

test("MiKTeX LuaLaTeX command avoids the unsupported safer flag", () => {
  expect(latexCommand("lualatex", "lualatex.exe", true)).not.toContain("--safer");
  expect(latexCommand("lualatex", "lualatex.exe", true)).toContain("--no-shell-escape");
});

test.skipIf(process.env.JOBSEARCH_PDF_SMOKE !== "1")("optional live LuaLaTeX/XeLaTeX smoke compiles approved synthetic content and verifies text; visual stays pending", async () => {
  const keep = process.env.JOBSEARCH_PDF_KEEP === "1", parent = keep ? join(import.meta.dir, "../.scratch") : tmpdir(); mkdirSync(parent, { recursive: true });
  const directory = mkdtempSync(join(parent, "jobsearch-pdf-")), store = new Store(directory);
  if (keep) console.log(`SYNTHETIC_PDF_DIRECTORY=${directory}`);
  try {
    const w = new Workspace(store), docs = new Documents(w);
    const contact = w.saveContact({ approved: true, name: "Synthetic Candidate", email: "synthetic@example.org", location: "Synthetic city", links: ["https://example.org/portfolio"] });
    const p = w.createProfile({ approved: true, source_summary: "Synthetic PDF fixture", preferences: {}, evidence: [{ id: "ev", kind: "candidate_answer", reference: "Synthetic", locator: "1", excerpt: "Built a synthetic Java endpoint.", retain_approved: true }], claims: [{ id: "java", category: "skill", context: "academic", contribution: "Built endpoint", status: "confirmed", evidence_status: "declared", evidence_ids: ["ev"], caveats: "Academic synthetic example", variants: { en: "Built a synthetic Java endpoint." }, approved_languages: ["en"] }] });
    for (const kind of ["cv", "cover_letter"]) {
      const job = w.captureJob({ title: "Synthetic backend internship", text: "Java required. Docker preferred.", language: "en" });
      const app = w.prepare(job.id);
      const context = { profile_version: p.id, vacancy_id: job.id, job_observation_id: job.observation_id };
      const inventory = w.createRequirementInventory({ ...context, requirements: [
        { id: "java", text: "Java required", locator: "1", category: "skill", priority: "required", outcome: "supported", claim_id: "java", rationale: "Narrow synthetic Java project", interpretation: {} },
        { id: "docker", text: "Docker preferred", locator: "2", category: "skill", priority: "preferred", outcome: "gap_confirmed", claim_id: null, rationale: "Synthetic acknowledged gap", interpretation: {} } ] });
      const evaluation = w.evaluate({ ...context, requirement_inventory_id: inventory.id, inventory_reviewed: true, inventory_complete_asserted: true, role_aligned: true });
      const artifact = docs.create({ application_id: app.id, profile_version: p.id, kind, language: "en", contact_id: contact.id, evaluation_id: evaluation.id, keywords: ["Java", "Docker"], blocks: [{ claim_id: "java", text: "Built a synthetic Java endpoint." }] }); docs.review(artifact.id, true);
      const report = await renderPdf(w, artifact.id);
      expect(report.compile).toBe("passed"); expect(report.extraction).toBe("passed"); expect(report.content_readback).toBe("passed"); expect(report.visual_review).toBe("not_run");
      const extracted = readFileSync(join(directory, dirname(report.pdf_relative_path!), "extracted.txt"), "utf8");
      expect(extracted).toContain("Synthetic Candidate"); expect(extracted).toContain("synthetic@example.org");
      expect(extracted).toContain("Academic context");
      expect(extracted).not.toContain("Academic synthetic example");
      expect(report.keyword_coverage).toMatchObject({ status: "checked", numerator: 1, denominator: 2 }); expect(extracted).not.toContain("Docker");
    }
  } finally { store.close(); if (!keep) rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}, 120_000);
