import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { outcomes } from "../src/services/outcomes";
test("outcomes count actual unique submissions and responses, separate repeated rounds and keep recent silence pending", () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-outcomes-")), store = new Store(directory);
  try {
    const w = new Workspace(store), prepare = (title: string) => w.prepare(w.captureJob({ title, text: "Synthetic", language: "es" }).id);
    prepare("Draft only"); const sent = prepare("Submitted"), recent = prepare("Recent");
    w.event(sent.id, { type: "submitted", key: "s1", asserted_completed: true, occurred_at: "2026-10-01T12:00:00Z" });
    w.event(sent.id, { type: "interview", key: "i1", occurred_at: "2026-10-02T12:00:00Z", notes: "Synthetic invitation" });
    w.event(sent.id, { type: "interview_round", key: "i2", occurred_at: "2026-10-03T12:00:00Z", notes: "Synthetic second round" });
    w.event(recent.id, { type: "submitted", key: "s2", asserted_completed: true, occurred_at: "2026-11-09T12:00:00Z" });
    const report = outcomes(w, { as_of: "2026-11-10T12:00:00Z", maturity_days: 14 });
    expect(report.counts.preparing).toBe(1); expect(report.counts.submitted).toBe(2); expect(report.counts.interviewed).toBe(1);
    expect(report.counts.interview_rounds).toBe(2); expect(report.response_rate).toEqual({ numerator: 1, denominator: 2, percent: 50 });
    expect(report.pending_recent).toBe(1); expect(report.counts.rejected).toBe(0);
    expect(report.cohort.from).toBeNull(); expect(report.maturity_days).toBe(14);
    expect(report.by_source).toContainEqual({ key: "manual", submitted: 2, replied: 1, interviewed: 1, offered: 0, response_rate: { numerator: 1, denominator: 2, percent: 50 } });
    expect(report.by_document_version[0]).toMatchObject({ key: "not_recorded", submitted: 2 });
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});
