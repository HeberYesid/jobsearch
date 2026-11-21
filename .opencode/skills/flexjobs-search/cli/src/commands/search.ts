import { BASE_URL, htmlFetch, jobageMatches, parseJobCards, toResult, writeError, type FlexJob } from "../helpers.js"

export interface SearchOpts {
  query?: string
  location?: string
  jobage: number
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

export function buildUrl(opts: SearchOpts): string {
  const base = process.env.FLEXJOBS_BASE_URL || BASE_URL
  const url = new URL("/search", base)
  if (opts.query) url.searchParams.set("search", opts.query)
  if (opts.location) url.searchParams.set("location", opts.location)
  if (opts.page > 1) url.searchParams.set("page", String(opts.page))
  return url.toString()
}

function renderTable(rows: FlexJob[]): string {
  if (rows.length === 0) return "No results."
  const header = "TITLE".padEnd(42) + " COMPANY".padEnd(24) + " LOCATION".padEnd(24) + " DATE"
  const body = rows.map((job) => `${job.title.slice(0, 40).padEnd(40)}  ${(job.company || "—").slice(0, 22).padEnd(22)}  ${(job.location || "—").slice(0, 22).padEnd(22)}  ${job.date || "—"}`)
  return [header, "-".repeat(header.length), ...body].join("\n")
}

function renderPlain(rows: FlexJob[]): string {
  if (rows.length === 0) return "No results."
  return rows.map((job) => [job.title, `  ${job.company || "—"} · ${job.location || "—"} · ${job.date || "—"}`, `  ${job.url}`, job.description || ""].filter(Boolean).join("\n")).join("\n\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    const all = parseJobCards(await htmlFetch(buildUrl(opts)))
    const filtered = all.filter((job) => jobageMatches(job.date, opts.jobage))
    const rows = filtered.slice(0, opts.limit ?? filtered.length).map(toResult)
    if (opts.format === "table") process.stdout.write(renderTable(rows) + "\n")
    else if (opts.format === "plain") process.stdout.write(renderPlain(rows) + "\n")
    else process.stdout.write(JSON.stringify({ meta: { count: rows.length, total: filtered.length, page: opts.page }, results: rows }, null, 2) + "\n")
    return 0
  } catch (error) {
    writeError(error instanceof Error ? error.message : String(error), "SEARCH_FAILED")
    return 1
  }
}
