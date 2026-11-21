import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Workspace } from "../src/services/workspace";
import { Store } from "../src/storage/database";
import { renderReportHtml, reportModel } from "../src/services/report";

const resources: Array<{ store: Store; dir: string }> = [];
afterEach(() => { for (const resource of resources.splice(0)) { resource.store.close(); rmSync(resource.dir, { recursive: true, force: true }); } });

test("report is self-contained and derived from local records", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-report-")), store = new Store(dir); resources.push({ store, dir });
  const workspace = new Workspace(store);
  workspace.captureJob({ title: "Backend", text: "Synthetic", language: "en" });
  const model = reportModel(workspace);
  const html = renderReportHtml(model);
  expect(html).toContain("<style>");
  expect(html).toContain("Job search report");
  expect(html).not.toContain("https://");
});
