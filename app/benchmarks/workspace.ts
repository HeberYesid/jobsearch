import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";

const dataDir = mkdtempSync(join(tmpdir(), "jobsearch-perf-"));
const app = startServer({ dataDir, port: 0 });
async function measure(label: string, task: () => Promise<unknown>) {
  const times = [];
  for (let i = 0; i < 8; i++) {
    const start = performance.now();
    await task();
    if (i) times.push(performance.now() - start);
  }
  console.log(label, times.sort((a, b) => a - b)[3]!.toFixed(2), "ms");
}
try {
  const w = new Workspace(app.store);
  let id = "";
  app.store.atomic(() => {
    for (let i = 0; i < 2000; i++) {
      id = w.captureJob({ title: "Developer " + i, company: "Company " + i % 100,
        text: "Backend development and testing. ".repeat(100), language: "en" }).id;
    }
  });
  for (const path of ["jobs?limit=100", "jobs/" + id, "duplicate-suggestions"]) {
    await measure(path, async () => {
      const response = await fetch(app.url + "api/" + path);
      if (!response.ok) throw Error(await response.text());
      await response.json();
    });
  }
  let time = Date.now();
  const search = new SearchCoordinator(w, { clock: () => time, fetch: async url => {
    await Bun.sleep(100);
    return Response.json(url.includes("remoteok.com") ? [{ legal: "Synthetic" }] : { jobs: [] });
  } });
  await measure("search", async () => {
    time += 2 * 86400000;
    const run = await search.run({ sources: ["remotive", "remoteok", "himalayas"], keywords: ["backend"] });
    if (run.status !== "success_empty" || run.sources.some(s => s.from_cache)) throw Error(JSON.stringify(run.sources));
  });
} finally {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}
