import {
  buildDetailUrl,
  htmlFetch,
  normalizeJobId,
  parseJobDetail,
  writeError,
  type FetchOptions,
  type JobDetail,
  type OutputFormat,
} from "../helpers.js"
import { renderTable } from "./search.js"

export interface DetailOpts {
  id: string
  format: OutputFormat
  baseUrl?: string
  fetchOptions?: FetchOptions
}

export interface JobReference {
  id: string
  url: string | null
}

export function normalizeJobReference(input: string): JobReference | null {
  const id = normalizeJobId(input)
  if (!id) return null
  return {
    id,
    url: /^https?:\/\//i.test(input.trim()) ? input.trim() : null,
  }
}

export function renderDetailPlain(job: JobDetail): string {
  const lines = [
    job.title,
    `${job.company ?? "-"} · ${job.location ?? "-"}`,
    job.date ? `Posted: ${job.date}` : "",
    job.salary ? `Salary: ${job.salary}` : "",
    job.remote ? `Work mode: ${job.remote}` : "",
    job.employmentType ? `Employment: ${job.employmentType}` : "",
    job.seniority ? `Seniority: ${job.seniority}` : "",
    job.jobFunction ? `Function: ${job.jobFunction}` : "",
    job.skills.length > 0 ? `Skills: ${job.skills.join(", ")}` : "",
    "",
    job.description ?? "(no description)",
    "",
    `URL: ${job.url}`,
    job.applyUrl ? `Apply: ${job.applyUrl}` : "",
    `id: ${job.id}`,
  ]
  return lines.filter((line) => line !== "").join("\n")
}

export async function runDetail(options: DetailOpts): Promise<number> {
  const reference = normalizeJobReference(options.id)
  if (!reference) {
    writeError(`could not parse a Glassdoor job id from "${options.id}"`, "BAD_ID")
    return 1
  }

  try {
    const requestUrl = reference.url ?? buildDetailUrl(reference.id, options.baseUrl)
    const html = await htmlFetch(requestUrl, options.fetchOptions)
    if (!html) {
      writeError("job not found", "NOT_FOUND")
      return 1
    }
    const job = parseJobDetail(html, reference.id, options.baseUrl, reference.url ?? undefined)

    if (options.format === "table") {
      process.stdout.write(renderTable([job]) + "\n\n" + renderDetailPlain(job) + "\n")
    } else if (options.format === "plain") {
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
