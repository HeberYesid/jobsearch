import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";

const resources: { store: Store; dir: string }[] = [];
afterEach(() => { for (const resource of resources.splice(0)) { resource.store.close(); rmSync(resource.dir, { recursive: true, force: true }); } });
function fixture() { const dir = mkdtempSync(join(tmpdir(), "jobsearch-coordination-")), store = new Store(dir); resources.push({ store, dir }); return new Workspace(store); }

test("a mixed run keeps admitted results and reports blocked sources as partial", async () => {
  const service = new SearchCoordinator(fixture(), { fetch: async () => Response.json({ jobs: [] }) });
  const run = await service.run({ sources: ["remotive", "linkedin"], keywords: ["backend"] });
  expect(run.status).toBe("partial");
  expect(run.sources.map(source => source.status)).toEqual(["success_empty", "blocked"]);
  expect(run.sources[1]?.code).toBe("SOURCE_BLOCKED");
});

test("manual-only sources require user action without making a network request", async () => {
  let attempts = 0;
  const service = new SearchCoordinator(fixture(), { fetch: async () => { attempts++; return Response.json({ jobs: [] }); } });
  const run = await service.run({ sources: ["elempleo"], keywords: ["backend"] });
  expect(attempts).toBe(0);
  expect(run.status).toBe("requires_user_action");
  expect(run.sources[0]).toMatchObject({ status: "requires_user_action", code: "SOURCE_REQUIRES_USER_ACTION" });
});

test("source status exposes method, policy review and schedulability", () => {
  const service = new SearchCoordinator(fixture());
  const status = service.status();
  expect(status.find(source => source.id === "remotive")).toMatchObject({ mode: "public_api", state: "admitted", reviewed_at: "2026-11-10", schedulable: true });
  expect(status.find(source => source.id === "elempleo")).toMatchObject({ mode: "manual_import", state: "manual_only", schedulable: false, user_action_required: true });
});
