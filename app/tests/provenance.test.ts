import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";

const resources: { store: Store; dir: string }[] = [];
afterEach(() => {
  for (const { store, dir } of resources.splice(0).reverse()) {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("source observations preserve discovery, canonical, application and snapshot provenance", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-provenance-"));
  const store = new Store(dir); resources.push({ store, dir });
  const w = new Workspace(store);
  const job = w.captureJob({
    title: "Backend engineer", company: "Synthetic", text: "Remote backend", language: "en",
    url: "https://jobs.example.test/postings/42?utm_source=feed",
    apply_url: "https://boards.greenhouse.io/synthetic/jobs/42",
    discovery_url: "https://feed.example.test/items/42",
    expires_at: "2026-12-01T00:00:00Z",
    location_restrictions: ["Colombia"], timezone_restrictions: ["America/Bogota"],
    attribution: "Synthetic Feed",
  }, { source: "synthetic", recordId: "42", fetchedAt: "2026-11-11T12:00:00Z", snapshotId: "snap-1" });

  expect(job.url).toBe("https://jobs.example.test/postings/42?utm_source=feed");
  expect(job.source_url).toBe(job.url);
  expect(job.canonical_url).toBe("https://jobs.example.test/postings/42");
  expect(job.apply_url).toBe("https://boards.greenhouse.io/synthetic/jobs/42");
  expect(job.discovery_url).toBe("https://feed.example.test/items/42");
  expect(job.source_snapshot_id).toBe("snap-1");
  expect(job.expires_at).toBe("2026-12-01T00:00:00.000Z");
  expect(job.attribution).toBe("Synthetic Feed");
});

test("same application URL is a strong automatic identity across source records", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-provenance-"));
  const store = new Store(dir); resources.push({ store, dir });
  const w = new Workspace(store);
  const first = w.captureJob({ title: "Backend", company: "Synthetic", text: "One", language: "en", url: "https://feed.example/1", apply_url: "https://boards.example/app/42" }, { source: "one", recordId: "a", fetchedAt: "2026-11-11T10:00:00Z" });
  const second = w.captureJob({ title: "Backend", company: "Synthetic", text: "Two", language: "en", url: "https://feed.example/2", apply_url: "https://boards.example/app/42" }, { source: "two", recordId: "b", fetchedAt: "2026-11-11T11:00:00Z" });
  expect(second.id).toBe(first.id);
  expect(w.observations(first.id)).toHaveLength(2);
});

test("same employer requisition identity is a strong automatic identity", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-provenance-"));
  const store = new Store(dir); resources.push({ store, dir });
  const w = new Workspace(store);
  const first = w.captureJob({ title: "Backend", company: "Synthetic", requisition_id: "REQ-42", text: "One", language: "en", url: "https://one.example/42" }, { source: "one", recordId: "a", fetchedAt: "2026-11-11T10:00:00Z" });
  const second = w.captureJob({ title: "Backend", company: "Synthetic", requisition_id: "REQ-42", text: "Two", language: "en", url: "https://two.example/42" }, { source: "two", recordId: "b", fetchedAt: "2026-11-11T11:00:00Z" });
  expect(second.id).toBe(first.id);
});

test("una URL antigua sin normalizar conserva precedencia sobre una identidad posterior", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-provenance-"));
  const store = new Store(dir); resources.push({ store, dir });
  const w = new Workspace(store);
  const input = { title: "Desarrollo", text: "Texto de ejemplo", language: "es" };
  const first = w.captureJob({ ...input, url: "https://old.example/1?utm_source=feed" });
  delete first.canonical_url;
  store.update("job", first);
  const origin = { source: "feed", recordId: "otra", fetchedAt: "2026-11-01T12:00:00Z" };
  const later = w.captureJob({ ...input, url: "https://another.example/2" }, origin);
  expect(later.id).not.toBe(first.id);
  expect(w.captureJob({ ...input, url: "https://old.example/1" }, origin).id).toBe(first.id);
  expect(store.list("job")).toHaveLength(2);
});
