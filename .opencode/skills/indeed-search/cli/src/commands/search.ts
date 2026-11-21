import {
  canonicalJobUrl,
  htmlFetch,
  matchesWorkMode,
  normalizeBaseUrl,
  parseJobCards,
  SEARCH_PATH,
  writeError,
  type Fetcher,
  type JobCard,
  type Sleeper,
} from "../helpers.js"

export interface SearchOpts {
  query?: string
  location: string
  jobage?: number
  remote?: string
  page: number
  limit?: number
  format: "json" | "table" | "plain"
  baseUrl?: string
  fetcher?: Fetcher
  sleeper?: Sleeper
  maxRetries?: number
}

export function buildSearchUrl(opts: SearchOpts, baseUrl?: string): string {
  const params = new URLSearchParams()
  if (opts.query) params.set("q", opts.query)
  params.set("l", opts.location)
  if (opts.jobage !== undefined && opts.jobage > 0) params.set("fromage", String(opts.jobage))
  if (opts.remote && opts.remote.toLowerCase() === "remote") params.set("remotejob", "1")
  params.set("start", String(Math.max(0, (opts.page - 1) * 10)))
  return `${normalizeBaseUrl(baseUrl)}${SEARCH_PATH}?${params.toString()}`
}

function shortDate(date: string | null): string {
  return date ? date.slice(0, 24) : "-"
}

function renderTable(rows: JobCard[]): string {
  if (rows.length === 0) return "No results."
  const columns = [
    { header: "ID", width: Math.max(8, ...rows.map((row) => row.id.length)), get: (row: JobCard) => row.id },
    { header: "TITLE", width: 38, get: (row: JobCard) => row.title },
    { header: "COMPANY", width: 22, get: (row: JobCard) => row.company || "-" },
    { header: "LOCATION", width: 20, get: (row: JobCard) => row.location || "-" },
    { header: "DATE", width: 16, get: (row: JobCard) => shortDate(row.date) },
  ]
  const row = (cells: string[]) => cells.map((cell, index) => cell.slice(0, columns[index].width).padEnd(columns[index].width)).join("  ")
  const header = row(columns.map((column) => column.header))
  return [header, "-".repeat(header.length), ...rows.map((item) => row(columns.map((column) => column.get(item))))].join("\n")
}

export function renderSearchPlain(rows: JobCard[]): string {
  if (rows.length === 0) return "No results."
  return rows
    .map((row) => `${row.title}\n  ${row.company || "-"} - ${row.location || "-"} - ${shortDate(row.date)}\n  id: ${row.id}\n  ${row.url}`)
    .join("\n\n")
}

export function renderSearchTable(rows: JobCard[]): string {
  return renderTable(rows)
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    const baseUrl = normalizeBaseUrl(opts.baseUrl)
    const html = await htmlFetch(buildSearchUrl(opts, baseUrl), {
      fetcher: opts.fetcher,
      sleeper: opts.sleeper,
      maxRetries: opts.maxRetries,
    })
    let rows = parseJobCards(html, baseUrl)
    if (opts.remote) rows = rows.filter((row) => matchesWorkMode(row, opts.remote))

    const total = rows.length
    if (opts.limit !== undefined) rows = rows.slice(0, Math.max(0, opts.limit))

    if (opts.format === "table") {
      process.stdout.write(renderTable(rows) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(renderSearchPlain(rows) + "\n")
    } else {
      process.stdout.write(JSON.stringify({ meta: { count: rows.length, total, page: opts.page }, results: rows }, null, 2) + "\n")
    }
    return 0
  } catch (error) {
    writeError(error instanceof Error ? error.message : String(error), "SEARCH_FAILED")
    return 1
  }
}

export function canonicalUrlForSearchId(id: string, baseUrl?: string): string {
  return canonicalJobUrl(id, normalizeBaseUrl(baseUrl))
}
