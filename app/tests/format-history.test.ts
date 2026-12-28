import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { jobMatch } from "../src/services/automatic-matching";
import { outcomes } from "../src/services/outcomes";
import { applicationAnalytics } from "../src/services/application-analytics";

test("una oferta en prosa y su versión con encabezado conservan el mismo encaje histórico", () => {
  const dir = mkdtempSync(join(tmpdir(), "format-history-"));
  const store = new Store(dir);
  try {
    const w = new Workspace(store);
    const wording = "Implementé una API en Python en un proyecto académico.";
    const profile = {
      approved: true, source_summary: "Perfil sintético", preferences: { residence: "Colombia" },
      evidence: [{ id: "proof", kind: "fixture", reference: "Informe", locator: "1", excerpt: wording, retain_approved: true }],
      claims: [{ id: "project", category: "project", context: "academic", contribution: wording, status: "confirmed",
        evidence_status: "declared", evidence_ids: ["proof"], variants: { es: wording }, approved_languages: ["es"] }],
    };
    w.createProfile(profile);
    const scores = ["", "Requisitos:\n"].map((header, i) => {
      const text = header + "Se requiere Python. Se requieren 3 años de desarrollo de software. Deseable Docker. Remoto.";
      const job = w.captureJob({ title: "Backend junior", language: "es", text, url: "https://example.org/job/" + i });
      const { match } = jobMatch(w, job.id);
      expect(match.requirements).toEqual(expect.arrayContaining([
        expect.objectContaining({ category: "skill", outcome: "supported", priority: "required", evidence: expect.objectContaining({ claim_id: "project" }) }),
        expect.objectContaining({ category: "experience", outcome: "unknown" }),
        expect.objectContaining({ category: "skill", priority: "preferred", outcome: "unknown" }),
      ]));
      expect(match.score).not.toBeNull();
      const app = w.prepare(job.id);
      w.event(app.id, { type: "submitted", key: "sent-" + i, asserted_completed: true, occurred_at: "2026-01-01T15:00:00Z" });
      return match.score;
    });
    expect(scores[0]).toEqual(scores[1]);
    const report = () => outcomes(w, { as_of: "2026-02-01T12:00:00Z", maturity_days: 14 });
    const before = applicationAnalytics(w, report()).segments.matching;
    expect(before).toHaveLength(1);
    expect(before[0]?.key).not.toBe("unknown");
    expect(before[0]?.mature).toBe(2);
    w.createProfile({ ...profile, approved: false });
    expect(applicationAnalytics(w, report()).segments.matching).toEqual(before);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
