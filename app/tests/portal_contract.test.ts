import { describe, expect, test } from "bun:test";
import { buildSearchUrl as buildLinkedInSearchUrl, normalizeLinkedInId } from "../../.opencode/skills/linkedin-search/cli/src/helpers";
import { buildSearchUrl as buildIndeedSearchUrl, normalizeBaseUrl } from "../../.opencode/skills/indeed-search/cli/src/helpers";
import { indeedAdapter, linkedinAdapter } from "../src/acquisition/portal-contract";

describe("shared portal contract", () => {
  test("builds deterministic LinkedIn filters and rejects conflicting ages", () => {
    const url = new URL(buildLinkedInSearchUrl({ query: "backend", location: "Remote", jobage_minutes: 30, remote: "remote", page: 2 }));
    expect(url.searchParams.get("keywords")).toBe("backend");
    expect(url.searchParams.get("location")).toBe("Remote");
    expect(url.searchParams.get("f_TPR")).toBe("r1800");
    expect(url.searchParams.get("f_WT")).toBe("2");
    expect(url.searchParams.get("start")).toBe("10");
    expect(() => buildLinkedInSearchUrl({ location: "Remote", jobage: 1, jobage_minutes: 2 })).toThrow();
  });

  test("validates portal identifiers before fetch", () => {
    expect(normalizeLinkedInId("urn:li:jobPosting:123456")).toBe("123456");
    expect(normalizeLinkedInId("https://evil.example/jobs/view/123456")).toBeNull();
    expect(() => normalizeBaseUrl("http://indeed.com")).toThrow();
  });

  test("normalizes the same mocked card shape for both adapters", async () => {
    const linkedinHtml = `<li data-entity-urn="urn:li:jobPosting:123456"><a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/123456"></a><h3 class="base-search-card__title">Backend Engineer</h3><h4 class="base-search-card__subtitle">Acme</h4><span class="job-search-card__location">Remote</span></li>`;
    const indeedHtml = `<div data-jk="abc123"><h2 class="jobTitle">Backend Engineer</h2><div class="companyName">Acme</div><div class="companyLocation">Remote</div><a href="/viewjob?jk=abc123">view</a></div>`;
    const fetcher = async (input: RequestInfo | URL) => new Response(String(input).includes("linkedin") ? linkedinHtml : indeedHtml, { status: 200 });
    const [li, indeed] = await Promise.all([
      linkedinAdapter.search({ location: "Remote", query: "backend" }, { fetcher }),
      indeedAdapter.search({ location: "Remote", query: "backend" }, { fetcher }),
    ]);
    expect(li.jobs[0]).toMatchObject({ source: "linkedin", id: "123456", title: "Backend Engineer", location: "Remote" });
    expect(indeed.jobs[0]).toMatchObject({ source: "indeed", id: "abc123", title: "Backend Engineer", location: "Remote" });
  });
});
