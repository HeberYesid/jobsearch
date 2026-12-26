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
  const cards = Array.from({ length: 10 }, (_, i) => {
    const id = 123450 + i;
    return `<li data-entity-urn="urn:li:jobPosting:${id}"><a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/${id}"></a><h3 class="base-search-card__title">Backend Engineer</h3><h4 class="base-search-card__subtitle">Acme</h4><span class="job-search-card__location">Remote</span></li>`;
  }).join("");
  const indeed = Array.from({ length: 10 }, (_, i) =>
    `<div data-jk="abc123${i}"><h2 class="jobTitle">Backend Engineer</h2><div class="companyName">Acme</div><div class="companyLocation">Remote</div><a href="/viewjob?jk=abc123${i}">view</a></div>`).join("");
  let calls = 0;
  const portals = new SearchCoordinator(w, { clock: () => time, fetch: async url => {
    calls++;
    await Bun.sleep(100);
    if (url.includes("seeMoreJobPostings")) return new Response(cards);
    if (url.includes("indeed.com/jobs")) return new Response(indeed);
    if (url.includes("indeed.com")) return new Response('<h1 class="jobTitle">Backend Engineer</h1><div id="jobDescriptionText">Build APIs</div>');
    return new Response('<h1 class="top-card-layout__title">Backend Engineer</h1><a class="topcard__org-name-link" href="https://www.linkedin.com/company/acme">Acme</a><span class="topcard__flavor topcard__flavor--bullet">Remote</span><div class="show-more-less-html__markup">Build APIs</div>');
  } });
  await measure("linkedin + indeed (20 listings)", async () => {
    time += 2 * 86400000;
    calls = 0;
    const run = await portals.run({ sources: ["linkedin", "indeed"], keywords: ["backend"], location: "Remote", opt_in: true, include_details: true });
    if (run.status !== "success" || calls !== 22 || run.vacancy_ids.length !== 20) throw Error(JSON.stringify([calls, run.sources, run.vacancy_ids.length]));
  });
} finally {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}
