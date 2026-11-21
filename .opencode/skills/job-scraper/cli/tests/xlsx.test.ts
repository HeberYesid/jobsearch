import { describe, expect, test } from "bun:test"
import { EXPORT_COLUMNS, toExportRow, workbookBuffer } from "../src/xlsx.js"
import { toSeenJob } from "../src/state.js"

describe("xlsx export", () => {
  test("creates a valid workbook with English headers", async () => {
    const job = toSeenJob({ title: "Backend", company: "Acme", url: "https://example.com/1", source: "indeed-search", description: "Héllo 你好" }, "2026-08-04")
    const row = toExportRow(job)
    const buffer = await workbookBuffer([row])
    expect(Array.from(buffer.slice(0, 2))).toEqual([80, 75])
    expect(EXPORT_COLUMNS).toContain("Description")
    expect(row.Description).toBe("Héllo 你好")
  })

  test("creates a header-only workbook", async () => {
    const buffer = await workbookBuffer([])
    expect(Array.from(buffer.slice(0, 2))).toEqual([80, 75])
  })

  test("prefixes formula-like external values", async () => {
    const job = toSeenJob({ title: "=HYPERLINK(\"https://example.test\")", company: "@company", url: "https://example.com/1" })
    const row = toExportRow(job)
    expect(row.Title).toBe("'=HYPERLINK(\"https://example.test\")")
    expect(row.Company).toBe("'@company")
    expect(Array.from((await workbookBuffer([row])).slice(0, 2))).toEqual([80, 75])
  })
})
