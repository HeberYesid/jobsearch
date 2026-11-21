import { afterEach, describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { runDetail } from "../src/commands/detail.js"
import { runSearch } from "../src/commands/search.js"

const originalFetch = globalThis.fetch
const originalWrite = process.stdout.write
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")

afterEach(() => {
  globalThis.fetch = originalFetch
  process.stdout.write = originalWrite
  delete process.env.GOOGLE_SEARCH_URL
})

describe("google ats commands", () => {
  test("search emits JSON contract", async () => {
    globalThis.fetch = (async () => new Response(fixture("search.html"), { status: 200 })) as unknown as typeof fetch
    let output = ""
    process.stdout.write = ((chunk: string | Uint8Array) => { output += String(chunk); return true }) as typeof process.stdout.write
    const code = await runSearch({ query: "backend", jobage: 9999, sources: [], page: 1, limit: 1, format: "json" })
    expect(code).toBe(0)
    expect(JSON.parse(output)).toMatchObject({ meta: { count: 1 }, results: [{ source: "greenhouse" }] })
  })

  test("search renders plain output", async () => {
    globalThis.fetch = (async () => new Response(fixture("search.html"), { status: 200 })) as unknown as typeof fetch
    let output = ""
    process.stdout.write = ((chunk: string | Uint8Array) => { output += String(chunk); return true }) as typeof process.stdout.write
    await runSearch({ query: "backend", jobage: 9999, sources: ["lever"], page: 1, format: "plain" })
    expect(output).toContain("Data Engineer")
    expect(output).not.toContain("Backend Engineer")
  })

  test("detail emits parsed JSON", async () => {
    globalThis.fetch = (async () => new Response(fixture("detail.html"), { status: 200 })) as unknown as typeof fetch
    let output = ""
    process.stdout.write = ((chunk: string | Uint8Array) => { output += String(chunk); return true }) as typeof process.stdout.write
    const code = await runDetail({ id: "https://boards.greenhouse.io/example/jobs/123", format: "json" })
    expect(code).toBe(0)
    expect(JSON.parse(output).company).toBe("Example Co")
  })
})
