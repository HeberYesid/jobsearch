import { afterEach, describe, expect, test } from "bun:test"
import { main, parseFlags } from "../src/cli.js"

const originalStderrWrite = process.stderr.write

afterEach(() => {
  process.stderr.write = originalStderrWrite
})

describe("CLI flags", () => {
  test("supports long flags and short aliases", () => {
    expect(parseFlags(["search", "-q", "data engineer", "-l", "Bogota", "-n", "5", "--page=2"]))
      .toMatchObject({
        _: ["search"],
        query: "data engineer",
        location: "Bogota",
        limit: "5",
        page: "2",
      })
  })

  test("requires location without touching the network", async () => {
    let stderr = ""
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderr += chunk.toString()
      return true
    }) as typeof process.stderr.write

    const code = await main(["search", "-q", "engineer"])
    expect(code).toBe(1)
    expect(JSON.parse(stderr)).toEqual({
      error: expect.stringContaining("--location/-l"),
      code: "NO_LOCATION",
    })
  })

  test("rejects malformed numeric and format flags", async () => {
    let stderr = ""
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderr += chunk.toString()
      return true
    }) as typeof process.stderr.write

    expect(await main(["search", "-l", "Remote", "--page", "nope"])).toBe(1)
    expect(JSON.parse(stderr).code).toBe("BAD_ARG")

    stderr = ""
    expect(await main(["detail", "123456789", "--format", "xml"])).toBe(1)
    expect(JSON.parse(stderr).code).toBe("BAD_FORMAT")
  })
})
