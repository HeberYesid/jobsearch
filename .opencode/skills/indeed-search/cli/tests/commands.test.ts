import { afterEach, describe, expect, test } from "bun:test"
import { runDetail } from "../src/commands/detail"
import { runSearch } from "../src/commands/search"
import { type Fetcher } from "../src/helpers"

const originalStdoutWrite = process.stdout.write
const originalStderrWrite = process.stderr.write

afterEach(() => {
  process.stdout.write = originalStdoutWrite
  process.stderr.write = originalStderrWrite
})

function capture(stream: "stdout" | "stderr"): { read: () => string; restore: () => void } {
  const target = stream === "stdout" ? process.stdout : process.stderr
  let output = ""
  const original = target.write
  target.write = ((chunk: string | Uint8Array) => {
    output += chunk.toString()
    return true
  }) as typeof target.write
  return { read: () => output, restore: () => (target.write = original) }
}

const fixture = async (name: string): Promise<string> =>
  Bun.file(new URL(`./fixtures/${name}`, import.meta.url)).text()

describe("commands", () => {
  test("search emits the shared JSON contract and honors limit 0", async () => {
    const stdout = capture("stdout")
    const html = await fixture("search.html")
    const fetcher: Fetcher = async () => new Response(html)

    const code = await runSearch({
      location: "Remote",
      page: 1,
      limit: 0,
      format: "json",
      baseUrl: "https://fixture.invalid",
      fetcher,
      maxRetries: 0,
    })

    expect(code).toBe(0)
    const output = JSON.parse(stdout.read())
    expect(output.meta.count).toBe(0)
    expect(output.meta.total).toBe(2)
    expect(output.results).toEqual([])
    stdout.restore()
  })

  test("detail emits a flat normalized object and plain output", async () => {
    const stdout = capture("stdout")
    const html = await fixture("detail.html")
    const fetcher: Fetcher = async () => new Response(html)

    const code = await runDetail({
      id: "https://www.indeed.com/viewjob?jk=detail789",
      format: "plain",
      baseUrl: "https://fixture.invalid",
      fetcher,
      maxRetries: 0,
    })

    expect(code).toBe(0)
    expect(stdout.read()).toContain("Staff TypeScript Engineer")
    expect(stdout.read()).toContain("https://fixture.invalid/viewjob?jk=detail789")
    stdout.restore()
  })

  test("network failures are structured on stderr", async () => {
    const stderr = capture("stderr")
    const fetcher: Fetcher = async () => new Response("blocked", { status: 403, statusText: "Forbidden" })

    const code = await runSearch({
      location: "Remote",
      page: 1,
      format: "json",
      baseUrl: "https://fixture.invalid",
      fetcher,
      maxRetries: 0,
    })

    expect(code).toBe(1)
    expect(JSON.parse(stderr.read())).toMatchObject({ code: "SEARCH_FAILED" })
    stderr.restore()
  })
})
