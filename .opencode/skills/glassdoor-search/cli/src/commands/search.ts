import {
  buildSearchUrl,
  htmlFetch,
  writeError,
  type FetchOptions,
  type JobCard,
  type OutputFormat,
  parseJobCards,
} from "../helpers.js"

export interface SearchOpts {
  query?: string
  location: string
  jobage?: number
  remote?: string
  page: number
  limit?: number
  format: OutputFormat
  baseUrl?: string
  fetchOptions?: FetchOptions
  now?: number
}

function searchableText(job: JobCard): string {
  return [job.title, job.company, job.location, job.remote, job.salary, job.description]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
}

export function queryMatches(job: JobCard, query: string | undefined): boolean {
  if (!query?.trim()) return true
  const text = searchableText(job)
  const normalized = query.toLowerCase().trim()
  if (text.includes(normalized)) return true
  return normalized.split(/\s+/).every((word) => text.includes(word))
}

export function jobAgeMatches(date: string | null, maxDays: number, now = Date.now()): boolean {
  if (!date || maxDays <= 0) return true
  const parsed = Date.parse(date)
  if (!Number.isNaN(parsed)) return now - parsed <= maxDays * 86_400_000

  const age = date.toLowerCase().trim()
  if (/^(just now|today|now)$/.test(age)) return true
  const match = age.match(/^(\d+)\s*(?:h|hr|hrs|hour|hours|d|day|days|w|week|weeks|m|month|months)\+?$/)
  if (!match) return true
  const amount = Number(match[1])
  if (/[hw]/.test(age)) {
    const days = age.includes("w") ? amount * 7 : amount / 24
    return days <= maxDays
  }
  if (/month/.test(age)) return amount * 30 <= maxDays
  return amount <= maxDays
}

export function remoteMatches(job: JobCard, requested: string | undefined): boolean {
  if (!requested) return true
  const mode = requested.toLowerCase().replace(/[_\s-]+/g, "")
  const text = searchableText(job)
  if (mode === "remote") return /\bremote\b|fullyremote/.test(text) || job.remote === "1"
  if (mode === "hybrid") return /\bhybrid\b/.test(text) || job.remote === "2"
  if (mode === "onsite") return /\bonsite\b|on-site/.test(text) || job.remote === "3"
  return true
}

export function filterJobs(jobs: JobCard[], options: SearchOpts): JobCard[] {
  let filtered = jobs.filter((job) => queryMatches(job, options.query))
  if (options.jobage !== undefined) {
    filtered = filtered.filter((job) => jobAgeMatches(job.date, options.jobage ?? 0, options.now))
  }
  if (options.remote) filtered = filtered.filter((job) => remoteMatches(job, options.remote))
  return filtered
}

function shortDate(date: string | null): string {
  if (!date) return "-"
  return date.length > 16 && date.includes("T") ? date.slice(0, 10) : date
}

function cell(value: string | null, width: number): string {
  return (value || "-").slice(0, width).padEnd(width)
}

export function renderTable(rows: JobCard[]): string {
  if (rows.length === 0) return "No results."
  const columns = [
    { header: "ID", width: Math.max(8, ...rows.map((row) => row.id.length)) },
    { header: "TITLE", width: 38 },
    { header: "COMPANY", width: 24 },
    { header: "LOCATION", width: 22 },
    { header: "DATE", width: 12 },
  ]
  const header = columns.map((column) => column.header.padEnd(column.width)).join("  ")
  const lines = rows.map((row) =>
    [
      cell(row.id, columns[0].width),
      cell(row.title, columns[1].width),
      cell(row.company, columns[2].width),
      cell(row.location, columns[3].width),
      cell(shortDate(row.date), columns[4].width),
    ].join("  "),
  )
  return [header, "-".repeat(header.length), ...lines].join("\n")
}

export function renderPlain(rows: JobCard[]): string {
  if (rows.length === 0) return "No results."
  return rows
    .map((row) =>
      [
        row.title,
        `  ${row.company ?? "-"} · ${row.location ?? "-"} · ${shortDate(row.date)}`,
        `  id: ${row.id}`,
        row.salary ? `  salary: ${row.salary}` : "",
        row.remote ? `  work mode: ${row.remote}` : "",
        `  ${row.url}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n")
}

export async function runSearch(options: SearchOpts): Promise<number> {
  try {
    const url = buildSearchUrl(options, options.baseUrl)
    const html = await htmlFetch(url, options.fetchOptions)
    const filtered = filterJobs(parseJobCards(html, options.baseUrl), options)
    const total = filtered.length
    const rows = options.limit !== undefined && options.limit >= 0 ? filtered.slice(0, options.limit) : filtered

    if (options.format === "table") {
      process.stdout.write(renderTable(rows) + "\n")
    } else if (options.format === "plain") {
      process.stdout.write(renderPlain(rows) + "\n")
    } else {
      process.stdout.write(
        JSON.stringify(
          {
            meta: {
              count: rows.length,
              total,
              page: options.page,
              ...(options.limit !== undefined ? { limit: options.limit } : {}),
            },
            results: rows,
          },
          null,
          2,
        ) + "\n",
      )
    }
    return 0
  } catch (error) {
    writeError(error instanceof Error ? error.message : String(error), "SEARCH_FAILED")
    return 1
  }
}
