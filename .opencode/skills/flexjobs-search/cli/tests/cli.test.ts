import { describe, expect, test } from "bun:test"
import { parseFlags } from "../src/cli.js"

describe("flexjobs flags", () => {
  test("supports aliases", () => {
    expect(parseFlags(["search", "-q", "engineer", "-l", "Remote", "--limit", "5"])).toEqual({ _: ["search"], query: "engineer", location: "Remote", limit: "5" })
  })
})
