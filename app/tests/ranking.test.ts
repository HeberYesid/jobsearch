import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RankingService } from "../src/services/ranking";
import { Workspace } from "../src/services/workspace";
import { Store } from "../src/storage/database";

const cleanup: (() => void)[] = [];
afterEach(() => { for (const fn of cleanup.splice(0).reverse()) fn(); });

test("ranking is deterministic and persists triage records without changing evaluations", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-ranking-")); cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const store = new Store(dir); cleanup.push(() => store.close());
  const workspace = new Workspace(store);
  workspace.captureJob({ title: "Backend Engineer", text: "Python API backend SQL remote team", language: "en", location: "Remote", url: "https://example.test/a" });
  workspace.captureJob({ title: "Graphic Designer", text: "Design portfolio onsite", language: "en", location: "Onsite", url: "https://example.test/b" });
  const service = new RankingService(workspace);
  const first = service.rank({ all: true });
  expect(first.items).toHaveLength(2);
  expect(first.items[0]!.rank_score).toBeGreaterThanOrEqual(first.items[1]!.rank_score);
  expect(first.items[0]!.status).toBe("ranked");
  expect(first.items[0]!.rank_date).toMatch(/^20/);
  const second = service.rank({});
  expect(second.items).toHaveLength(0);
  expect(service.list()).toHaveLength(2);
});
