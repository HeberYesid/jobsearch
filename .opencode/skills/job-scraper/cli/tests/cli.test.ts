import { describe, expect, test } from "bun:test"
import { parseFlags } from "../src/cli.js"

describe("export flags", () => {
  test("parses command and comma-separated filters", () => {
    expect(parseFlags(["export", "--fit", "high,medium", "--out", "jobs.xlsx"])).toEqual({ _: ["export"], fit: "high,medium", out: "jobs.xlsx" })
  })
})
