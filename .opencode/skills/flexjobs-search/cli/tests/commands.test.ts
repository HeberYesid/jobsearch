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
  delete process.env.FLEXJOBS_BASE_URL
})

describe("flexjobs commands", () => {
  test("search emits normalized JSON", async () => {
    globalThis.fetch = (async () => new Response(fixture("search.html"), { status: 200 })) as unknown as typeof fetch
    let output = ""
    process.stdout.write = ((chunk: string | Uint8Array) => { output += String(chunk); return true }) as typeof process.stdout.write
    const code = await runSearch({ query: "engineer", jobage: 9999, page: 1, limit: 1, format: "json" })
    expect(code).toBe(0)
    expect(JSON.parse(output)).toMatchObject({ meta: { count: 1 }, results: [{ title: "Senior Engineer" }] })
  })

  test("detail renders plain text", async () => {
    globalThis.fetch = (async () => new Response(fixture("detail.html"), { status: 200 })) as unknown as typeof fetch
    let output = ""
    process.stdout.write = ((chunk: string | Uint8Array) => { output += String(chunk); return true }) as typeof process.stdout.write
    const code = await runDetail({ id: "https://www.flexjobs.com/remote-jobs/example-engineer", format: "plain" })
    expect(code).toBe(0)
    expect(output).toContain("Build reliable systems.")
  })
})
