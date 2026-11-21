import { htmlFetch, parseDetail, writeError } from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

export function normalizeId(input: string): string | null {
  try {
    const url = new URL(input, process.env.FLEXJOBS_BASE_URL || "https://www.flexjobs.com")
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null
  } catch {
    return null
  }
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const id = normalizeId(opts.id)
  if (!id) {
    writeError(`Could not parse a FlexJobs URL from "${opts.id}"`, "BAD_ID")
    return 1
  }
  try {
    const job = parseDetail(await htmlFetch(id), id)
    if (opts.format === "plain") {
      process.stdout.write([job.title, `  ${job.company || "—"} · ${job.location || "—"}`, "", job.description || "(no description)", "", `URL: ${job.url}`].join("\n") + "\n")
    } else process.stdout.write(JSON.stringify(job, null, 2) + "\n")
    return 0
  } catch (error) {
    writeError(error instanceof Error ? error.message : String(error), "DETAIL_FAILED")
    return 1
  }
}
