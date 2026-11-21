import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { cleanHtml, normalizeAtsUrl, parseDetail, parseSearchResults, sourceForUrl } from "../src/helpers.js"

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")

describe("google ats parsing", () => {
  test("normalizes only recognized ATS urls", () => {
    expect(normalizeAtsUrl("/url?q=https%3A%2F%2Fboards.greenhouse.io%2Facme%2Fjobs%2F1")).toBe("https://boards.greenhouse.io/acme/jobs/1")
    expect(normalizeAtsUrl("https://example.com/nope")).toBeNull()
    expect(sourceForUrl("https://jobs.lever.co/acme/1")).toBe("lever")
  })

  test("parses and deduplicates ATS result cards", () => {
    const jobs = parseSearchResults(fixture("search.html"))
    expect(jobs).toHaveLength(2)
    expect(jobs[0]).toMatchObject({ title: "Backend Engineer - Example Co", source: "greenhouse", location: "Remote" })
    expect(jobs[1].url).toBe("https://jobs.lever.co/acme/abc")
  })

  test("parses JSON-LD job detail", () => {
    const job = parseDetail(fixture("detail.html"), "https://boards.greenhouse.io/example/jobs/123")
    expect(job).toMatchObject({ title: "Backend Engineer", company: "Example Co", location: "Remote", date: "2026-08-03", description: "Build APIs & services." })
  })

  test("cleans entities and empty markup", () => {
    expect(cleanHtml("<p>Héllo &amp; 你好</p>")).toBe("Héllo & 你好")
    expect(parseSearchResults("<html></html>")).toEqual([])
  })
})
