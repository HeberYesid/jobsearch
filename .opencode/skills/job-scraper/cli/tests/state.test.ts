import { describe, expect, test } from "bun:test"
import { mergeJobs, matchesFilters, normalizeUrl, toSeenJob, type SeenState } from "../src/state.js"

describe("job state", () => {
  test("normalizes tracking parameters and fragments", () => {
    expect(normalizeUrl("https://example.com/jobs/1?utm_source=x&ref=chat#details")).toBe("https://example.com/jobs/1")
  })

  test("merges duplicate jobs and preserves sources", () => {
    const state: SeenState = { seen: {} }
    const first = { title: "Backend", company: "Acme", url: "https://example.com/jobs/1?utm_source=x", source: "indeed-search", description: "first", fit: "high" as const }
    const second = { title: "Backend", company: "Acme", url: "https://example.com/jobs/1", source: "google-ats-search", tags: ["TypeScript"] }
    const merged = mergeJobs(mergeJobs(state, [first], "2026-08-01"), [second], "2026-08-04")
    const job = Object.values(merged.seen)[0]
    expect(Object.keys(merged.seen)).toHaveLength(1)
    expect(job.sources).toEqual(["indeed-search", "google-ats-search"])
    expect(job.first_seen).toBe("2026-08-01")
    expect(job.description).toBe("first")
    expect(job.tags).toEqual(["TypeScript"])
  })

  test("exports legacy fields and applies filters", () => {
    const job = toSeenJob({ title: "Role", company: null, url: "https://example.com/role", source: "linkedin-search", fit: "medium" }, "2026-08-03")
    expect(matchesFilters(job, { fit: ["medium"] })).toBe(true)
    expect(matchesFilters(job, { fit: ["high"] })).toBe(false)
    expect(matchesFilters({ ...job, status: null }, { status: ["new"] })).toBe(false)
  })
})
