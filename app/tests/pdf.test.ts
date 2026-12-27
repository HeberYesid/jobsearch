import { expect, test, spyOn } from "bun:test";
import { writeFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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

test("render reports distinguish compilation, extraction and content failures", async () => {
  const directory = mkdtempSync(join(tmpdir(),"render-contract-")), store = new Store(directory);
  let mode = "absent";
  const which = spyOn(Bun,"which").mockImplementation(name => mode==="absent" || (mode==="no-reader" && name==="pdftotext") ? null : String(name));
  const spawn = spyOn(Bun,"spawn").mockImplementation(((args:string[], options:{cwd:string})=>{
    const path=(name:string)=>join(options.cwd,name);
    if(mode==="exception") throw Error("compiler unavailable");
    if(args[0]==="pdftotext") writeFileSync(path("extracted.txt"),mode==="mismatch"?"unexpected":"Built a synthetic Java endpoint. Synthetic Candidate synthetic@example.org Synthetic city https://example.org/portfolio");
    else if(!args.includes("--version")){
      writeFileSync(path("document.log"),mode==="invalid"?"! failure":"ok");
      writeFileSync(path("document.pdf"),"%PDF-fixture");
    }
    return {stdout:new Response("ok").body,stderr:new Response("").body,exited:Promise.resolve(0),kill(){}};
  }) as unknown as typeof Bun.spawn);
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

      for (mode of ["absent","invalid","exception","no-reader","mismatch","ok"]) {
        const report=await renderPdf(w,artifact.id);
        if(mode==="absent") expect(report.code).toBe("COMPILER_NOT_FOUND");
        if(mode==="invalid") expect(report.code).toBe("COMPILATION_FAILED");
        if(mode==="exception") expect(report.code).toBe("RENDER_TOOL_FAILED");
        if(mode==="no-reader") expect(report.code).toBe("PDFTOTEXT_NOT_FOUND");
        if(mode==="mismatch") expect(report.content_readback).toBe("failed");
        if(mode==="ok") expect(report).toMatchObject({compile:"passed",extraction:"passed",content_readback:"passed",page_count:1,visual_review:"not_run"});
      }
    }
  } finally { spawn.mockRestore(); which.mockRestore(); store.close(); rmSync(directory,{recursive:true,force:true}); }
});
