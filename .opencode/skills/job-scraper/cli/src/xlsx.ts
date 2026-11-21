import writeExcelFile from "write-excel-file/node"
import { mkdir, rename } from "node:fs/promises"
import { dirname } from "node:path"
import type { SeenJob } from "./state.js"

export const EXPORT_COLUMNS = [
  "Title",
  "Company",
  "Location",
  "Source",
  "URL",
  "Application URL",
  "Posted Date",
  "First Seen",
  "Fit",
  "Status",
  "Work Mode",
  "Salary",
  "Seniority",
  "Employment Type",
  "Tags",
  "Description",
] as const

export type ExportRow = Record<(typeof EXPORT_COLUMNS)[number], string>

function text(value: unknown): string {
  if (value == null) return ""
  if (Array.isArray(value)) return value.map((item) => text(item)).filter(Boolean).join(", ")
  const result = String(value)
  return /^[=+\-@\t\r]/.test(result) ? `'${result}` : result
}

export function toExportRow(job: SeenJob): ExportRow {
  const sources = job.sources && job.sources.length > 0 ? job.sources : job.source_portal ? [job.source_portal] : []
  return {
    Title: text(job.title),
    Company: text(job.company),
    Location: text(job.location),
    Source: sources.join(", "),
    URL: text(job.url),
    "Application URL": text(job.apply_url),
    "Posted Date": text(job.posted_at),
    "First Seen": text(job.first_seen),
    Fit: text(job.fit),
    Status: text(job.status),
    "Work Mode": text(job.work_mode),
    Salary: text(job.salary),
    Seniority: text(job.seniority),
    "Employment Type": text(job.employment_type),
    Tags: text(job.tags),
    Description: text(job.description),
  }
}

export async function workbookBuffer(rows: ExportRow[]): Promise<Uint8Array> {
  const values = [EXPORT_COLUMNS as unknown as string[], ...rows.map((row) => EXPORT_COLUMNS.map((column) => row[column]))]
  const buffer = await writeExcelFile(values, { sheet: "Jobs", stickyRowsCount: 1 }).toBuffer()
  return buffer as Uint8Array
}

export async function writeWorkbook(path: string, rows: ExportRow[]): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.tmp-${process.pid}`
  await Bun.write(temporary, await workbookBuffer(rows))
  await rename(temporary, path)
}
