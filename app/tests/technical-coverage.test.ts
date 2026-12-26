import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { automaticFeedIds } from "../src/acquisition/registry";
import { normalize } from "../src/acquisition/adapters";
import { developmentKeywords, keywordMatcher } from "../src/domain/development-search";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";

test("Himalayas keeps the longest cooldown and never caches an incomplete batch", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-himalayas-")), store = new Store(dir);
  const time = Date.parse("2026-12-04T10:00:00Z");
  let calls = 0;
  const search = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async url => {
    calls++;
    const term = new URL(url).searchParams.get("q");
    if (term === "developer" || term === "intern") return new Response("", {
      status: 429, headers: { "retry-after": term === "developer" ? "90000" : "100000" }
    });
    return Response.json({ jobs: [] });
  } });
  try {
    const criteria = { sources: ["himalayas"], keywords: ["backend"] };
    for (let i = 0; i < 2; i++) {
      const run = await search.run(criteria);
      expect(run.sources[0]).toMatchObject({ status: "deferred_quota", next_allowed_at: new Date(time + 100000000).toISOString() });
    }
    expect(calls).toBe(4);
    expect(store.list("source_cache")).toHaveLength(0);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("matches bilingual role families, internships and applied AI responsibilities", () => {
  const matches = keywordMatcher(developmentKeywords);
  for (const title of ["Full-stack", "AI Engineer", "Programadora", "Desarrollador junior", "Practicante de desarrollo",
    "Ingeniera de datos", "Software Engineer I", "Pasante de desarrollo web", "MLOps Engineer"]) expect(matches(title, "")).toBe(true);
  expect(matches("Practicante SENA", "Apoya al equipo de programación.")).toBe(true);
  expect(matches("Solutions Engineer", "Ship RAG and inference services.")).toBe(true);
  expect(matches("Business Developer", "Sell to software engineers.")).toBe(false);
  expect(matches("Sales Manager", "Our backend uses TypeScript.")).toBe(false);
  expect(keywordMatcher(["marketing"])("Frontend developer", "")).toBe(false);
  expect(keywordMatcher(["marketing"])("Director", "Marketing digital")).toBe(true);
});

test("company boards retain employer, application URL and source dates", () => {
  expect(automaticFeedIds).toEqual(expect.arrayContaining(["kiwi", "latamcent", "katapult", "encora", "aspenview", "jeeves", "caseware", "himalayas", "hackernews", "yc_startup"]));
  const url = "https://example.com/jobs/abc";
  expect(normalize("encora", { jobs: [{ id: 17, title: "AI Engineer", location: { name: "Colombia" }, absolute_url: url,
    content: "&lt;p&gt;Build models&lt;/p&gt;", updated_at: "2026-12-02", first_published: "2026-11-01" }] })[0]).toMatchObject({
    source_id: "17", company: "Encora", text: "Build models", posted_at: "2026-11-01T00:00:00.000Z", url, apply_url: url });
  expect(normalize("jeeves", [{ id: "abc", text: "Software Engineer", hostedUrl: url, applyUrl: url + "/apply", workplaceType: "remote",
    lists: [{ content: "<li>Python</li>" }], categories: { location: "Bogotá" } }])[0]).toMatchObject({ company: "Jeeves", text: "Python", apply_url: url + "/apply", work_mode: "remote" });
  expect(normalize("yc_startup", { hits: [{ objectID: "17", title: "ABC (YC W21) is hiring a Software Engineer", url }] })[0]).toMatchObject({ company: "ABC", source_id: "17", url });
});

test("collects top-level hiring posts and unique Colombia listings until their expiration", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-tech-")), store = new Store(dir);
  const guid = "https://himalayas.app/companies/example/jobs/engineer", applicationLink = guid + "?ref=original";
  let time = Date.parse("2026-12-04T10:00:00Z");
  const requests: string[] = [];
  const search = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async url => {
    requests.push(url);
    if (url.includes("himalayas")) return Response.json({ jobs: [{ guid, applicationLink, companyName: "Example", title: "Fullstack Developer",
      locationRestrictions: Array.from({ length: 45 }, (_, i) => "country" + i), expiryDate: Date.parse("2026-12-04T11:00:00Z") / 1000 }] });
    if (url.endsWith("/items/12")) return Response.json({ id: 12, author: "whoishiring", children: [
      { type: "comment", id: 13, parent_id: 12, text: "Startup | AI Engineer | Remote", children: [{ id: 14, text: "Reply" }] },
      { type: "comment", id: 15, parent_id: 12, text: null }] });
    return Response.json({ hits: [{ objectID: "11", author: "whoishiring", title: "Ask HN: Who wants to be hired? (December 2026)" },
      { objectID: "12", author: "whoishiring", title: "Ask HN: Who is hiring? (December 2026)" }] });
  }});
  try {
    const criteria = { sources: ["himalayas", "hackernews"], keywords: developmentKeywords };
    const first = await search.run(criteria);
    expect(first.status).toBe("success");
    expect(first.vacancy_ids).toHaveLength(2);
    expect(store.list("job").find(job => job.source === "himalayas")).toMatchObject({ apply_url: applicationLink, work_mode: "remote" });
    expect(requests).toHaveLength(6);
    time += 3600_001;
    const next = await search.run(criteria);
    expect(next.sources).toMatchObject([{ count: 0, from_cache: true }, { count: 1, from_cache: true }]);
    expect(requests).toHaveLength(6);
  } finally { await search.close(); store.close(); rmSync(dir, { recursive: true, force: true }); }
});
