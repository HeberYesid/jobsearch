import { afterEach, describe, expect, test } from "bun:test"
import { runDetail } from "../src/commands/detail.js"
import { runSearch } from "../src/commands/search.js"

const embedded = await Bun.file(new URL("../fixtures/embedded-json.html", import.meta.url)).text()
const detail = await Bun.file(new URL("../fixtures/detail-dom.html", import.meta.url)).text()
const originalFetch = globalThis.fetch
const originalStdoutWrite = process.stdout.write

afterEach(() => {
  globalThis.fetch = originalFetch
  process.stdout.write = originalStdoutWrite
})

describe("commands", () => {
  test("search emits the common JSON contract and builds Glassdoor flags", async () => {
    let requested = ""
    globalThis.fetch = (async (input) => {
      requested = String(input)
      return new Response(embedded)
    }) as typeof fetch

    let stdout = ""
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout += chunk.toString()
      return true
    }) as typeof process.stdout.write

    const code = await runSearch({
      query: "engineer",
      location: "Bogota, Colombia",
      jobage: 7,
      remote: "remote",
      page: 2,
      limit: 1,
      format: "json",
      baseUrl: "https://fixture.test",
    })

    const parsed = JSON.parse(stdout)
    const url = new URL(requested)
    expect(code).toBe(0)
    expect(url.pathname).toBe("/Job/jobs.htm")
    expect(url.searchParams.get("sc.keyword")).toBe("engineer")
    expect(url.searchParams.get("locKeyword")).toBe("Bogota, Colombia")
    expect(url.searchParams.get("p")).toBe("2")
    expect(parsed.meta).toMatchObject({ count: 1, total: 1, page: 2, limit: 1 })
    expect(parsed.results[0].title).toBe("Senior Software Engineer")
  })

  test("limit zero still performs a valid search and returns no rows", async () => {
    globalThis.fetch = (async () => new Response(embedded)) as typeof fetch
    let stdout = ""
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout += chunk.toString()
      return true
    }) as typeof process.stdout.write

    const code = await runSearch({
      location: "Remote",
      page: 1,
      limit: 0,
      format: "json",
      baseUrl: "https://fixture.test",
    })

    expect(code).toBe(0)
    expect(JSON.parse(stdout).results).toHaveLength(0)
  })

  test("detail emits the normalized full record", async () => {
    let requested = ""
    globalThis.fetch = (async (input) => {
      requested = String(input)
      return new Response(detail)
    }) as typeof fetch

    let stdout = ""
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout += chunk.toString()
      return true
    }) as typeof process.stdout.write

    const code = await runDetail({
      id: "135792468",
      format: "json",
      baseUrl: "https://fixture.test",
    })

    const parsed = JSON.parse(stdout)
    expect(code).toBe(0)
    expect(requested).toContain("jobListingId=135792468")
    expect(parsed.title).toBe("Backend Engineer")
    expect(parsed.description).toContain("Build reliable APIs.")
    expect(parsed.skills).toEqual([])
  })
})
