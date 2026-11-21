import { afterEach, describe, expect, test } from "bun:test"
import { main, parseFlags } from "../src/cli"

const originalStdoutWrite = process.stdout.write
const originalStderrWrite = process.stderr.write

afterEach(() => {
  process.stdout.write = originalStdoutWrite
  process.stderr.write = originalStderrWrite
})

describe("CLI flags", () => {
  test("supports long flags, aliases, equals syntax, and positionals", () => {
    expect(parseFlags(["search", "-q", "bun", "-l", "Remote", "--limit=3", "--page", "2"])._).toEqual(["search"])
    expect(parseFlags(["search", "-q", "bun", "-l", "Remote", "--limit=3", "--page", "2"])).toMatchObject({
      query: "bun",
      location: "Remote",
      limit: "3",
      page: "2",
    })
    expect(parseFlags(["detail", "abc123", "--format", "plain"])._).toEqual(["detail", "abc123"])
  })

  test("requires location before making a request", async () => {
    let stderr = ""
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderr += chunk.toString()
      return true
    }) as typeof process.stderr.write

    const code = await main(["search", "--query", "engineer"])

    expect(code).toBe(1)
    expect(JSON.parse(stderr)).toMatchObject({ code: "NO_LOCATION" })
  })

  test("rejects invalid numeric and remote flags", async () => {
    let stderr = ""
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderr += chunk.toString()
      return true
    }) as typeof process.stderr.write

    expect(await main(["search", "-l", "Remote", "--limit", "nope"])).toBe(1)
    expect(JSON.parse(stderr)).toMatchObject({ code: "BAD_ARG" })

    stderr = ""
    expect(await main(["search", "-l", "Remote", "--remote", "somewhere"])).toBe(1)
    expect(JSON.parse(stderr)).toMatchObject({ code: "BAD_ARG" })
  })
})
