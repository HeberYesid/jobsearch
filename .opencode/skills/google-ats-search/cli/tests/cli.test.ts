import { describe, expect, test } from "bun:test"
import { parseFlags } from "../src/cli.js"

describe("google ats flags", () => {
  test("supports aliases and positional command", () => {
    expect(parseFlags(["search", "-q", "backend", "-l", "Remote", "--limit", "5"])).toEqual({ _: ["search"], query: "backend", location: "Remote", limit: "5" })
  })
})
