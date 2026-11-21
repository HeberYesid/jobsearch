import {
  htmlFetch,
  jobageMatches,
  parseSearchResults,
  SEARCH_URL,
  toResult,
  writeError,
  type AtsSource,
  type GoogleAtsJob,
} from "../helpers.js"

export interface SearchOpts {
  query: string
  location?: string
  jobage: number
  sources: AtsSource[]
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

export function buildUrl(opts: SearchOpts): string {
  const sites = opts.sources.length > 0
    ? opts.sources.map((source) => source === "greenhouse" ? "site:boards.greenhouse.io" : `site:${source === "lever" ? "jobs.lever.co" : source === "workable" ? "apply.workable.com" : "jobs.ashbyhq.com"}`).join(" OR ")
    : "site:boards.greenhouse.io OR site:jobs.lever.co OR site:apply.workable.com OR site:jobs.ashbyhq.com"
  const location = opts.location ? ` "${opts.location}"` : ""
  const query = `(${sites}) "${opts.query}"${location}`
  const params = new URLSearchParams({ q: query, start: String((opts.page - 1) * 10) })
  return `${process.env.GOOGLE_SEARCH_URL || SEARCH_URL}?${params.toString()}`
}

function renderTable(rows: GoogleAtsJob[]): string {
  if (rows.length === 0) return "No results."
  const header = "SOURCE".padEnd(12) + " TITLE".padEnd(44) + " COMPANY".padEnd(24) + " URL"
  const body = rows.map((row) => `${row.source.padEnd(12)} ${(row.title || "").slice(0, 42).padEnd(42)} ${(row.company || "—").slice(0, 22).padEnd(22)} ${row.url}`)
  return [header, "-".repeat(Math.min(180, header.length)), ...body].join("\n")
}

function renderPlain(rows: GoogleAtsJob[]): string {
  if (rows.length === 0) return "No results."
  return rows.map((row) => [row.title, `  ${row.company || "—"} · ${row.location || "—"} · via ${row.source}`, `  ${row.url}`, row.description || ""].filter(Boolean).join("\n")).join("\n\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    const all = parseSearchResults(await htmlFetch(buildUrl(opts)))
    const filtered = all.filter((job) => (opts.sources.length === 0 || opts.sources.includes(job.source)) && jobageMatches(job.date, opts.jobage))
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
