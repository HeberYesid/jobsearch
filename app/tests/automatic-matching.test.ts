import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { jobMatch, setMatchDisposition } from "../src/services/automatic-matching";
import { todayInbox } from "../src/services/today";

test("matching local usa citas, evidencia por idioma y decisiones persistentes separadas", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-auto-match-"));
  let store = new Store(dir), workspace = new Workspace(store);
  const detail = (id: string) => jobMatch(workspace, id);
  const today = () => todayInbox(workspace);
  const capture = (input: unknown) => workspace.captureJob(input);
  try {
    const base = { context: "professional", contribution: "Synthetic", status: "confirmed", evidence_status: "declared",
      evidence_ids: ["proof"], caveats: "", approved_languages: ["es"] };
    const profile = {
      approved: true, source_summary: "Synthetic profile", preferences: { residence: "Colombia", accepted_modalities: ["remote", "hybrid"] },
      evidence: [{ id: "proof", kind: "candidate_answer", reference: "Synthetic", locator: "1", excerpt: "Synthetic evidence", retain_approved: true }],
      claims: [
        { ...base, id: "automation", category: "skill", variants: { es: "Implementé automatización de pruebas." } },
        { ...base, id: "support", category: "experience", variants: { es: "Soporte IT." },
          facts: { professional_years: 5, occupational_scope: "it_support" } },
        { ...base, id: "english", category: "language", variants: { es: "Inglés B1." }, facts: { cefr: "B1" } },
      ],
    };
    workspace.createProfile(profile);
    const text = "Requisitos:\nTest automation\n3 años de desarrollo de software\nDeseable: Docker";
    const remote = capture({ title: "QA Senior", language: "es", text, location: "Colombia", work_mode: "remote" });
    const hybrid = capture({ title: "QA híbrido", language: "es", text, location: "Colombia", work_mode: "hybrid" });
    const english = capture({ title: "QA English", language: "en", text: "Test automation required.", location: "Colombia" });
    const incompatible = capture({ title: "QA incompatible", language: "es", text: "Inglés B2 obligatorio.", location: "Colombia" });
    const outside = capture({ title: "QA EE. UU.", language: "es", text: "Remoto solo desde EE. UU.", location: "Remoto" });

    for (const [job, work_mode] of [[remote, "remote"], [hybrid, "hybrid"]] as const) {
      store.update("job", { ...job, work_mode });
    }
    const { match } = detail(remote.id);
    expect(match.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "skill", priority: "required", outcome: "supported", evidence: expect.objectContaining({ claim_id: "automation" }) }),
      expect.objectContaining({ category: "experience", priority: "required", outcome: "unknown" }),
      expect.objectContaining({ category: "skill", priority: "preferred", outcome: "unknown" }),
      expect.objectContaining({ category: "seniority", outcome: "unknown" }),
    ]));
    expect(match.score).toBeGreaterThan(50);
    expect(match.coverage.unknown).toBe(3);
    for (const { citation } of match.requirements.filter(r => r.citation.field === "text")) {
      expect(text.slice(citation.start, citation.end)).toBe(citation.quote);
    }
    expect((detail(english.id)).match.requirements.find(r => r.category === "skill")?.outcome).toBe("unknown");
    expect((detail(incompatible.id)).match.blocked).toBe(true);
    expect((detail(outside.id)).match.blocked).toBe(true);
    expect((today()).slice(0, 2).map(row => row.id)).toEqual([remote.id, hybrid.id]);
    expect((today()).some(row => row.recommended || row.id === incompatible.id || row.id === outside.id)).toBe(false);
    store.atomic(() => setMatchDisposition(workspace, hybrid.id, "saved"));
    expect((today())[0]?.id).toBe(hybrid.id);
    store.atomic(() => setMatchDisposition(workspace, remote.id, "dismissed"));
    store.close();
    store = new Store(dir); workspace = new Workspace(store);
    expect((detail(remote.id)).disposition).toBe("dismissed");
    expect((today()).some(row => row.id === remote.id)).toBe(false);
    store.atomic(() => setMatchDisposition(workspace, remote.id, "undecided"));
    expect((today()).some(row => row.id === remote.id)).toBe(true);
    expect(store.list("evaluation")).toEqual([]);
    workspace.createProfile({ ...profile, approved: false });
    expect((detail(remote.id)).match.score).toBeNull();
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("prosa, encabezado y lista conservan requisitos, evidencia académica y cobertura", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-match-formats-"));
  const store = new Store(dir);
  const w = new Workspace(store);
  try {
    const base = { context: "academic", contribution: "Synthetic", status: "confirmed", evidence_status: "declared",
      evidence_ids: ["proof"], caveats: "", approved_languages: ["es", "en"] };
    w.createProfile({
      approved: true, source_summary: "Synthetic", preferences: { residence: "Colombia", accepted_modalities: ["remote"] },
      evidence: [{ id: "proof", kind: "candidate_answer", reference: "Synthetic", locator: "1", excerpt: "Synthetic", retain_approved: true }],
      claims: [
        { ...base, id: "python", category: "skill", variants: { es: "Usé Python, pero nunca usé Docker.", en: "I used Python, but never used Docker." } },
        { ...base, id: "support", context: "professional", category: "experience", variants: { es: "Soporte técnico.", en: "Technical support." },
          facts: { professional_years: 2, occupational_scope: "it_support" } },
      ],
    });
    const prose = "Se requiere Python. Se requieren 3 años de desarrollo de software. Deseable: Docker. Remoto.";
    const formats = [prose, "Requisitos: " + prose, "Requisitos:\n1. Python\n2. 3 años de desarrollo de software\nDeseable: Docker\nRemoto"];
    const capture = (title: string, text: string, language = "es") => w.captureJob({ title, text, language });
    const check = (title: string, text: string, language = "es") => jobMatch(w, capture(title, text, language).id);
    const matches = formats.map((text, i) => {
      const detail = check(`Cargo junior ${i}`, text);
      for (const { citation } of detail.match.requirements.filter(row => row.citation.field === "text")) {
        expect(text.slice(citation.start, citation.end)).toBe(citation.quote);
      }
      expect(JSON.parse(JSON.stringify(detail.snapshot))).toEqual(detail.snapshot);
      return { score: detail.match.score, range: detail.match.score_range,
        rows: detail.match.requirements.map(r => [r.category, r.label, r.priority, r.outcome, r.evidence?.claim_id]) };
    });
    expect(matches[0]).toEqual(matches[1]);
    expect(matches[0]).toEqual(matches[2]);
    expect(matches[0]?.rows).toEqual(expect.arrayContaining([
      ["skill", "Python", "required", "supported", "python"],
      ["experience", "3 años · software_development", "required", "unknown", undefined],
      ["skill", "Docker", "preferred", "unknown", undefined],
      ["location", "País de contratación", "required", "unknown", undefined],
      ["seniority", "junior", "unclear", "unknown", undefined],
    ]));
    expect(matches[0]?.score).toBe(46);
    expect(matches[0]?.range).toEqual({ minimum: 46, maximum: 100 });

    const en = check("Junior Developer", "Seniority: Senior. No Java required, but Python or Docker is required. Professional Python experience required. At least 3 years of IT support and 3 years of software development.", "en").match;
    expect(en.requirements.map(r => [r.label, r.outcome])).toEqual(expect.arrayContaining([
      ["Python o Docker", "supported"], ["Python", "unknown"], ["3 años · it_support", "gap"],
      ["3 años · software_development", "unknown"], ["senior", "unknown"], ["junior", "unknown"],
    ]));
    expect(en.requirements.some(r => r.label === "Java")).toBe(false);
    expect(en.blocked).toBe(false);

    const vote = capture("Synthetic vote", "Se requiere Python.");
    const similar = capture("Synthetic peer", "Python obligatorio.");
    const before = jobMatch(w, similar.id);
    const learned = () => todayInbox(w).find(row => row.id === similar.id)?.reasons.find(reason => reason.startsWith("Comparte"));
    expect(learned()).toBeUndefined();
    setMatchDisposition(w, vote.id, "saved");
    expect(learned()).toContain("guardaste");
    setMatchDisposition(w, vote.id, "dismissed");
    expect(learned()).toContain("descartaste");
    expect(jobMatch(w, similar.id)).toEqual(before);
    setMatchDisposition(w, vote.id, "undecided");
    expect(learned()).toBeUndefined();
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
