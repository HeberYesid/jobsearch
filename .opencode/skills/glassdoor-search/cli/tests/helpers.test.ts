import { describe, expect, test } from "bun:test"
import {
  htmlFetch,
  parseJobCards,
  parseJobDetail,
  parseJsonLd,
  normalizeJobId,
} from "../src/helpers.js"

const embedded = await Bun.file(new URL("../fixtures/embedded-json.html", import.meta.url)).text()
const dom = await Bun.file(new URL("../fixtures/dom-fallback.html", import.meta.url)).text()
const detail = await Bun.file(new URL("../fixtures/detail-dom.html", import.meta.url)).text()

describe("Glassdoor parsers", () => {
  test("reads listings from __NEXT_DATA__", () => {
    const jobs = parseJobCards(embedded, "https://fixture.test")
    expect(jobs).toHaveLength(2)
    expect(jobs[0]).toMatchObject({
      id: "123456789",
      title: "Senior Software Engineer",
      company: "Northwind Labs",
      location: "Remote",
      date: "2d",
    })
    expect(jobs[0].url).toContain("senior-software-engineer")
  })

  test("uses DOM selectors when embedded data is absent", () => {
    const jobs = parseJobCards(dom, "https://fixture.test")
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({
      id: "246801357",
      title: "Product Analyst",
      company: "Fabrikam",
      location: "Medellin, Colombia",
      date: "5d",
      remote: "Hybrid",
    })
    expect(jobs[0].description).toContain("customer feedback")
  })

  test("parses detail fields from DOM fallback", () => {
    const job = parseJobDetail(detail, "135792468", "https://fixture.test")
    expect(job).toMatchObject({
      id: "135792468",
      title: "Backend Engineer",
      company: "Adventure Works",
      location: "Bogota, Colombia",
      employmentType: "Full-time",
      seniority: "Mid level",
      applyUrl: "https://careers.example.test/backend-engineer",
    })
    expect(job.description).toContain("Build reliable APIs.")
    expect(job.description).toContain("Work with TypeScript")
  })

  test("reads JSON-LD job postings", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@type": "JobPosting",
      identifier: { value: "112233445" },
      title: "Machine Learning Engineer",
      hiringOrganization: { name: "Tailspin Toys" },
      jobLocation: { address: { addressLocality: "Cali", addressCountry: "CO" } },
      datePosted: "2026-08-01",
      description: "<p>Train useful models.</p>",
    })}</script>`
    const jobs = parseJobCards(html, "https://fixture.test")
    expect(parseJsonLd(html)).toHaveLength(1)
    expect(jobs[0]).toMatchObject({
      id: "112233445",
      title: "Machine Learning Engineer",
      company: "Tailspin Toys",
      location: "Cali, CO",
      description: "Train useful models.",
    })
  })

  test("normalizes numeric ids, slugs, and Glassdoor URLs", () => {
    expect(normalizeJobId("J123456789")).toBe("123456789")
    expect(normalizeJobId("https://www.glassdoor.com/job-listing/backend-J123456789.htm")).toBe("backend-J123456789.htm")
    expect(normalizeJobId("not a job")).toBeNull()
  })
})

describe("htmlFetch", () => {
  test("retries transient statuses", async () => {
    let calls = 0
    const sleeps: number[] = []
    const body = await htmlFetch("https://fixture.test/jobs", {
      baseDelayMs: 1,
      sleep: async (milliseconds) => {
        sleeps.push(milliseconds)
      },
      fetchImpl: (async () => {
        calls++
        return calls === 1 ? new Response("busy", { status: 429 }) : new Response("<html>ok</html>")
      }) as typeof fetch,
    })
    expect(body).toBe("<html>ok</html>")
    expect(calls).toBe(2)
    expect(sleeps).toHaveLength(1)
  })

  test("rejects non-HTTPS requests before fetch", async () => {
    await expect(htmlFetch("http://fixture.test/jobs")).rejects.toThrow("HTTPS")
  })
})
