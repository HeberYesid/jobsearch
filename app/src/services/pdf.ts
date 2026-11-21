import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AppError, hash, id, now } from "../contracts";
import { Documents, literalMention } from "./documents";
import type { Workspace } from "./workspace";
import { repositoryRoot } from "../config";
export function texEscape(value: string): string {
  const escapes: Record<string, string> = { "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "#": "\\#", "%": "\\%", "_": "\\_", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}" };
  return value ? value.replace(/[\\{}$&#%_^~]/g, c => escapes[c]!) : "\\mbox{}";
}
async function run(command: string[], cwd: string) {
  let outputLimit = false, timedOut = false;
  const child = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe", env: { ...process.env, openin_any: "p", openout_any: "p" } });
  const timer = setTimeout(() => { timedOut = true; child.kill(); }, 45_000);
  async function collect(stream: ReadableStream<Uint8Array>) {
    const reader = stream.getReader(); let size = 0; const chunks: Uint8Array[] = [];
    while (true) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.length;
      if (size > 200_000) { outputLimit = true; child.kill(); await reader.cancel(); break; } chunks.push(chunk.value); }
    return Buffer.concat(chunks).toString("utf8");
  }
  try { const [stdout, stderr, exitCode] = await Promise.all([collect(child.stdout), collect(child.stderr), child.exited]); return { stdout, stderr, exit_code: exitCode, timed_out: timedOut, output_limit: outputLimit }; }
  finally { clearTimeout(timer); }
}
export function latexCommand(engine: "lualatex" | "xelatex", executable: string, miktex: boolean): string[] {
  // MiKTeX's bundled luaotfload aborts when LuaLaTeX receives --safer.
  // The fixed templates remain protected by --no-shell-escape and the
  // paranoid openin/openout settings passed to the child process.
  return [executable, "--no-shell-escape", "--interaction=nonstopmode", "--halt-on-error", ...(miktex ? ["--disable-installer"] : []), "document.tex"];
}
export type RenderReport = {
  id: string; artifact_id: string; created_at: string; engine: string; compile: "passed" | "failed" | "not_run" | "degraded";
  extraction: "passed" | "failed" | "not_run" | "degraded"; content_readback: "passed" | "failed" | "not_run";
  visual_review: "not_run"; pdf_relative_path: string | null; pdf_hash: string | null; code: string | null;
  [key: string]: unknown;
};
/** Optional fixed-template renderer; imported content can never supply executable TeX. */
export async function renderPdf(w: Workspace, artifactId: string): Promise<RenderReport> {
  const docs = new Documents(w), artifact = docs.get(artifactId), application = w.application(artifact.application_id);
  if (!w.store.list("artifact_review").some(r => r.artifact_id === artifact.id && r.content_review === "passed")) throw new AppError("CONTENT_REVIEW_REQUIRED", "Aprueba primero el contenido de esta versión.");
  if (w.job(application.vacancy_id).observation_id !== artifact.job_observation_id || w.store.list("profile").at(-1)?.id !== artifact.profile_version) throw new AppError("STALE_ARTIFACT");
  const eligible = w.eligibleClaims(artifact.profile_version, artifact.language).usable;
  if (artifact.blocks.some(b => !eligible.some(c => c.id === b.claim_id && c.variants[artifact.language] === b.text))) throw new AppError("INELIGIBLE_CLAIM");
  docs.content(artifact.id);
  const engine = artifact.kind === "cover_letter" ? "xelatex" : "lualatex", report: RenderReport = {
    id: id(), artifact_id: artifact.id, created_at: now(), engine, compile: "not_run", extraction: "not_run", content_readback: "not_run", visual_review: "not_run", pdf_relative_path: null, pdf_hash: null, code: null,
  };
  const executable = Bun.which(engine);
  if (!executable) { report.compile = "degraded"; report.code = "COMPILER_NOT_FOUND"; return w.store.insert("artifact_render", report, artifact.id); }
  const relative = join("artifacts", artifact.application_id, String(artifact.version), "renders", report.id), directory = join(w.store.directory, relative);
  mkdirSync(directory, { recursive: true });
  const job = w.job(application.vacancy_id), es = artifact.language === "es", contact = artifact.contact;
  const contexts: Record<string, string> = es ? { academic: "Proyecto académico", personal: "Proyecto personal", collaborative: "Trabajo colaborativo", professional: "Contexto profesional" } : { academic: "Academic project", personal: "Personal project", collaborative: "Collaborative work", professional: "Professional context" };
  const paragraphs = artifact.blocks.map(block => {
    const claim = eligible.find(c => c.id === block.claim_id)!;
    const note = claim.caveats ? `${contexts[claim.context] ?? claim.context}: ${claim.caveats}` : "";
    return `${texEscape(block.text)}\\par${note ? `\n{\\small ${texEscape(note)}}\\par` : ""}\\medskip`;
  }).join("\n\n");
  const name = contact?.name ?? (es ? "Borrador sin datos de contacto" : "Draft without contact details");
  const contactLines = contact ? [contact.email, contact.phone, contact.location, ...contact.links].filter(Boolean) : [];
  // TeX fonts are used only inside the fixed template; user text is escaped before insertion.
  let source: string;
  if (artifact.kind === "cover_letter") {
    writeFileSync(join(directory, "cover.cls"), readFileSync(join(repositoryRoot, "cover_letters", "cover.cls")), { flag: "wx" });
    source = `\\documentclass{cover}\n\\hyphenpenalty=10000\\relax\n\\sloppy\n\\covername{${texEscape(name)}}\n\\coveremail{${texEscape(contact?.email ?? "")}}\n\\coverphone{${texEscape(contact?.phone ?? "")}}\n\\coveraddress{${texEscape(contact?.location ?? "")}}\n\\coverlink{${texEscape(contact?.links.join(" | ") ?? "")}}\n\\recipientname{${es ? "Equipo de selección" : "Hiring team"}}\n\\recipientcompany{${texEscape(job.company ?? "")}}\n\\recipientaddress{}\n\\coverdate{${artifact.created_at.slice(0, 10)}}\n\\coversubject{${texEscape(job.title)}}\n\\begin{document}\n\\makeheader\n\\makesubject\n\\begin{coverbody}\n${es ? "Estimado equipo de selección:" : "Dear hiring team,"}\\par\\medskip\n${paragraphs}\n${es ? "Atentamente," : "Sincerely,"}\\par\n${texEscape(name)}\n\\end{coverbody}\n\\end{document}\n`;
  } else {
    const heading = artifact.kind === "cv" ? (es ? "Currículum vitae" : "Curriculum vitae") : (es ? "Preparación de entrevista" : "Interview preparation");
    source = `\\documentclass[11pt,a4paper]{article}\n\\usepackage[margin=22mm]{geometry}\n\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}\n\\usepackage{xcolor}\n\\renewcommand{\\familydefault}{\\sfdefault}\n\\setlength{\\parindent}{0pt}\n\\setlength{\\parskip}{6pt}\n\\hyphenpenalty=10000\\relax\n\\sloppy\n\\pagestyle{plain}\n\\begin{document}\n{\\LARGE\\bfseries\\color[HTML]{182F43} ${texEscape(name)}}\\par\n${contactLines.map(line => `{\\small ${texEscape(line)}}\\par`).join("\n")}\n\\medskip\n{\\large\\bfseries ${texEscape(heading)}}\\par\n${texEscape(job.title)}\\par\\medskip\\hrule\\medskip\n${paragraphs}\n\\end{document}\n`;
  }
  writeFileSync(join(directory, "document.tex"), source, { flag: "wx" });
  try {
    const version = await run([executable, "--version"], directory), miktex = /miktex/i.test(version.stdout + version.stderr);
    const result = await run(latexCommand(engine, executable, miktex), directory);
    writeFileSync(join(directory, "compiler.stdout.txt"), result.stdout); writeFileSync(join(directory, "compiler.stderr.txt"), result.stderr);
    const pdf = join(directory, "document.pdf"), log = join(directory, "document.log");
    const logText = existsSync(log) ? readFileSync(log, "utf8") : "";
    report.layout_warnings = logText.split(/\r?\n/).filter(line => /Overfull \\[hv]box/.test(line)).slice(0, 30);
    report.compile = result.exit_code === 0 && !result.timed_out && !result.output_limit && existsSync(pdf) && existsSync(log) && !/^!/m.test(logText) ? "passed" : "failed";
    report.exit_code = result.exit_code; report.timed_out = result.timed_out; report.output_limit = result.output_limit;
    if (report.compile !== "passed") report.code = "COMPILATION_FAILED";
    else {
      report.pdf_relative_path = join(relative, "document.pdf"); report.pdf_hash = new Bun.CryptoHasher("sha256").update(readFileSync(pdf)).digest("hex");
      const extractor = Bun.which("pdftotext");
      if (!extractor) { report.extraction = "degraded"; report.code = "PDFTOTEXT_NOT_FOUND"; }
      else {
        const extracted = await run([extractor, "-layout", "document.pdf", "extracted.txt"], directory), output = join(directory, "extracted.txt");
        const text = existsSync(output) ? readFileSync(output, "utf8") : "";
        report.extraction = extracted.exit_code === 0 && text.trim().length > 0 ? "passed" : "failed";
        const normalize = (s: string) => s.normalize("NFC").replace(/\s+/g, "");
        report.content_readback = report.extraction === "passed" && [...artifact.blocks.map(b => b.text), ...(contact ? [contact.name, ...contactLines] : [])].every(value => normalize(text).includes(normalize(value))) ? "passed" : "failed";
        report.page_count = text.split("\f").filter(page => page.trim()).length;
        report.page_budget = artifact.kind === "cover_letter" ? 1 : 2;
        report.within_page_budget = Number(report.page_count) <= Number(report.page_budget);
        const keywords = (artifact.keyword_checks ?? []).map(k => ({ ...k, present: literalMention(text, k.keyword) }));
        report.keyword_coverage = { status: keywords.length ? "checked" : "not_selected", numerator: keywords.filter(k => k.supported && k.present).length, denominator: keywords.length, items: keywords, limitation: "Literal supported-term coverage only; not an ATS score. Missing/unsupported terms are never inserted." };
        report.text_hash = hash(text);
      }
    }
  } catch { report.compile = "failed"; report.code = "RENDER_TOOL_FAILED"; }
  return w.store.insert("artifact_render", report, artifact.id);
}
