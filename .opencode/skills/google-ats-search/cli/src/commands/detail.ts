import { htmlFetch, normalizeAtsUrl, parseDetail, writeError, type JobDetailResult } from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

export function normalizeId(input: string): string | null {
  return normalizeAtsUrl(input)
}

function renderPlain(job: JobDetailResult): string {
  return [job.title, `  ${job.company || "—"} · ${job.location || "—"} · via ${job.source}`, job.salary ? `  Salary: ${job.salary}` : "", "", job.description || "(no description)", "", `URL: ${job.url}`].filter((line) => line !== "").join("\n")
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const url = normalizeId(opts.id)
  if (!url) {
    writeError(`Could not parse an ATS URL from "${opts.id}"`, "BAD_ID")
    return 1
  }
  try {
    const job = parseDetail(await htmlFetch(url), url)
    process.stdout.write(opts.format === "plain" ? renderPlain(job) + "\n" : JSON.stringify(job, null, 2) + "\n")
    return 0
  } catch (error) {
    writeError(error instanceof Error ? error.message : String(error), "DETAIL_FAILED")
    return 1
  }
}
