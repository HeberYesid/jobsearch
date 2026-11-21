import { describe, expect, test } from "bun:test"
import {
  canonicalJobUrl,
  htmlFetch,
  normalizeBaseUrl,
  normalizePostedDate,
  normalizeWorkMode,
  parseEmbeddedJobs,
  parseJobCards,
  parseJobDetail,
  type Fetcher,
} from "../src/helpers"

const fixture = async (name: string): Promise<string> =>
  Bun.file(new URL(`./fixtures/${name}`, import.meta.url)).text()

describe("Indeed parser", () => {
  test("parses HTML cards and embedded JSON together", async () => {
    const html = await fixture("search.html")
    const jobs = parseJobCards(html)

    expect(jobs).toHaveLength(2)
    expect(jobs[0]).toMatchObject({
      id: "embedded123",
      title: "Platform Engineer",
      company: "JSON Labs",
      location: "Remote",
      date: "2 days ago",
      url: "https://www.indeed.com/viewjob?jk=embedded123",
    })
    expect(jobs[1]).toMatchObject({
      id: "html456",
      title: "Senior Backend Engineer",
      company: "HTML Co",
      location: "Bogota, Colombia",
    })
  })

  test("parses JSON-LD detail and HTML fallback fields", async () => {
    const html = await fixture("detail.html")
    const job = parseJobDetail(html, "detail789")

    expect(job).toMatchObject({
      id: "detail789",
      title: "Staff TypeScript Engineer",
      company: "Detail Co",
      date: "2026-08-01",
      workMode: null,
      employmentType: "FULL_TIME",
      applyUrl: "https://detail.example/apply/detail789",
    })
    expect(job.location).toContain("Remote")
    expect(job.description).toContain("Ship reliable services.")
    expect(job.salary).toContain("120000-150000 USD")
  })

  test("skips malformed cards and decodes HTML entities", () => {
    const jobs = parseJobCards(
      `<div data-jk="missing-title"><div class="companyName">Nope</div></div>
       <div data-jk="entity123"><h2 class="jobTitle">Engineer &amp; Platform</h2></div>`,
    )
    expect(jobs).toHaveLength(1)
    expect(jobs[0].title).toBe("Engineer & Platform")
  })

  test("exposes embedded JSON extraction for fixture-level tests", async () => {
    const values = parseEmbeddedJobs(await fixture("search.html"))
    expect(values[0].id).toBe("embedded123")
  })
})

describe("URL and retry helpers", () => {
  test("normalizes the public HTTPS base and canonical URL", () => {
    expect(normalizeBaseUrl("https://uk.indeed.com/")).toBe("https://uk.indeed.com")
    expect(canonicalJobUrl("abc123", "https://uk.indeed.com")).toBe("https://uk.indeed.com/viewjob?jk=abc123")
    expect(() => normalizeBaseUrl("http://example.test")).toThrow()
  })

  test("retries 429 and 5xx with injected sleeper and no network", async () => {
    const statuses = [429, 503, 200]
    let calls = 0
    const waits: number[] = []
    const fetcher: Fetcher = async () => new Response(calls++ < 2 ? "busy" : "ok", { status: statuses[calls - 1] })
    const body = await htmlFetch("https://fixture.invalid/jobs", {
      fetcher,
      sleeper: async (milliseconds) => {
        waits.push(milliseconds)
      },
      initialDelayMs: 1,
      maxDelayMs: 4,
    })

    expect(body).toBe("ok")
    expect(calls).toBe(3)
    expect(waits).toEqual([1, 2])
  })

  test("normalizes Indeed workplace labels", () => {
    expect(normalizeWorkMode("fully remote")).toBe("remote")
    expect(normalizeWorkMode("Hybrid")).toBe("hybrid")
    expect(normalizeWorkMode("on-site")).toBe("onsite")
    expect(normalizeWorkMode("unknown")).toBeNull()
  })

  test("normalizes Unix timestamps from live embedded payloads", () => {
    expect(normalizePostedDate("1784264400000")).toBe("2026-07-17T05:00:00.000Z")
    expect(normalizePostedDate("2 days ago")).toBe("2 days ago")
  })
})
