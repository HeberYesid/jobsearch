import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";

test("rolling publication windows require an original instant, include their exact boundary and sort ties by ID", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-recency-")), store = new Store(dir);
  try {
    const workspace = new Workspace(store, () => Date.parse("2026-12-01T15:00:00Z"));
    const save = (title: string, posted_at?: string) => workspace.captureJob({ title, text: title, language: "en", posted_at });
    const a = save("Six hours in Colombia", "2026-12-01T04:00:00-05:00");
    const b = save("Six hours in Europe", "2026-12-01T10:00:00+01:00");
    const day = save("Twenty-four hours", "2026-11-30T15:00:00Z");
    const three = save("Seventy-two hours", "2026-11-28T15:00:00Z");
    save("Just outside", "2026-11-28T14:59:59.999Z");
    save("Future", "2026-12-01T15:00:00.001Z");
    const dateOnly = save("Calendar day", "2026-12-01");
    const noZone = save("Unspecified zone", "2026-12-01T10:00:00");
    const missing = save("Unknown");
    const legacy = workspace.previewImport({ kind: "seen_jobs", source: "Synthetic legacy", contents: JSON.stringify({ seen: { a: {
      title: "Legacy date", url: "https://example.org/legacy", first_seen: "2026-11-25", posted_at: "2026-11-26",
    } } }) });
    const imported = workspace.commitImport(legacy.id, legacy.input_hash, true).vacancy_ids as string[];
    const ties = [a.id, b.id].sort();
    const published = (hours: 6 | 24 | 72) => workspace.jobs({ mode: "published", hours }).map(j => j.id);
    expect(published(6)).toEqual(ties);
    expect(published(24)).toEqual([...ties, day.id]);
    expect(published(72)).toEqual([...ties, day.id, three.id]);
    const dates = workspace.jobDates();
    expect(dates.get(dateOnly.id)?.original_publication).toMatchObject({ value: "2026-12-01", precision: "date", source: "manual", observation_id: dateOnly.observation_id });
    expect(dates.get(noZone.id)?.original_publication?.precision).toBe("unknown");
    expect(dates.get(missing.id)?.original_publication).toBeNull();
    expect(dates.get(imported[0]!)?.first_detected).toMatchObject({ value: "2026-11-25", precision: "date" });
    expect(dates.get(imported[0]!)?.original_publication).toMatchObject({ value: "2026-11-26", precision: "date" });
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("edits keep the first observation; linking and unlinking use the current canonical group", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-recency-links-")), store = new Store(dir);
  try {
    let clock = Date.parse("2026-11-29T12:00:00Z");
    const workspace = new Workspace(store, () => clock);
    const capture = (slug: string, body: string) => workspace.captureJob({ title: "Backend", company: "Synthetic", text: body, language: "en", url: `https://example.org/${slug}` });
    const older = capture("older", "First source");
    clock = Date.parse("2026-12-01T12:00:00Z");
    const newer = capture("newer", "Second source");
    capture("older", "Edited text");
    expect(workspace.jobDates().get(older.id)?.first_detected?.observation_id).toBe(older.observation_id);
    const decision = { secondary_id: older.id, reason: "Same official posting", confirmed: true };
    workspace.duplicateDecision(newer.id, { ...decision, action: "merge" });
    expect(workspace.jobDates().get(newer.id)?.first_detected?.value).toBe("2026-11-29T12:00:00.000Z");
    expect(workspace.jobs({ mode: "detected", hours: 72 }).map(job => job.id)).toEqual([newer.id]);
    expect(workspace.jobs({ mode: "detected", hours: 6 })).toEqual([]);
    workspace.duplicateDecision(newer.id, { ...decision, action: "unmerge" });
    expect(workspace.jobs({ mode: "detected", hours: 6 }).map(job => job.id)).toEqual([newer.id]);
    expect(workspace.jobDates().get(newer.id)?.first_detected?.observation_id).toBe(newer.observation_id);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});
