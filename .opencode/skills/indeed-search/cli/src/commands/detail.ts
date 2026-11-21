import {
  canonicalJobUrl,
  extractIndeedId,
  htmlFetch,
  normalizeBaseUrl,
  parseJobDetail,
  writeError,
  type Fetcher,
  type JobDetail,
  type Sleeper,
} from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
  baseUrl?: string
  fetcher?: Fetcher
  sleeper?: Sleeper
  maxRetries?: number
}

export function normalizeJobId(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  const fromUrl = extractIndeedId(trimmed)
  if (fromUrl) return fromUrl
  if (/^[A-Za-z0-9_-]+$/.test(trimmed)) return trimmed
  return null
}

export function buildDetailUrl(id: string, baseUrl?: string): string {
  return canonicalJobUrl(id, normalizeBaseUrl(baseUrl))
}

export function renderDetailPlain(job: JobDetail): string {
  const lines = [job.title, `${job.company || "-"} - ${job.location || "-"}`]
  if (job.date) lines.push(`Posted: ${job.date}`)
  if (job.salary) lines.push(`Salary: ${job.salary}`)
  if (job.workMode) lines.push(`Work mode: ${job.workMode}`)
  if (job.employmentType) lines.push(`Employment: ${job.employmentType}`)
  if (job.tags.length) lines.push(`Tags: ${job.tags.join(", ")}`)
  lines.push("", job.description || "(no description)", "", `URL: ${job.url}`)
  if (job.applyUrl) lines.push(`Apply: ${job.applyUrl}`)
  return lines.join("\n")
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const id = normalizeJobId(opts.id)
  if (!id) {
    writeError(`could not parse an Indeed job ID from "${opts.id}"`, "BAD_ID")
    return 1
  }

  try {
    const baseUrl = normalizeBaseUrl(opts.baseUrl)
    const html = await htmlFetch(buildDetailUrl(id, baseUrl), {
      fetcher: opts.fetcher,
      sleeper: opts.sleeper,
      maxRetries: opts.maxRetries,
    })
    if (!html) {
      writeError(`Indeed job "${id}" was not found`, "NOT_FOUND")
      return 1
    }
    const job = parseJobDetail(html, id, baseUrl)
    const recognized =
      job.title !== "(untitled)" ||
      Boolean(job.company || job.location || job.date || job.description || job.salary || job.applyUrl)
    if (!recognized) {
      writeError("Indeed detail page did not contain recognizable job fields", "PARSE_FAILED")
      return 1
    }
    if (opts.format === "plain") {
      process.stdout.write(renderDetailPlain(job) + "\n")
    } else {
      process.stdout.write(JSON.stringify(job, null, 2) + "\n")
    }
    return 0
  } catch (error) {
    writeError(error instanceof Error ? error.message : String(error), "DETAIL_FAILED")
    return 1
  }
}
