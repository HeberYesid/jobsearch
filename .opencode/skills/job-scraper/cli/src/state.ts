import { readFile } from "node:fs/promises"

export type Fit = "high" | "medium" | "low"
export type JobStatus = "new" | "skipped" | "evaluated" | "ranked" | "expired"

export interface SeenJob {
  title: string
  company: string | null
  url: string
  first_seen: string
  fit: Fit | null
  status: JobStatus | null
  source?: string
  source_portal?: string
  sources?: string[]
  id?: string
  description?: string | null
  location?: string | null
  work_mode?: string | null
  salary?: string | null
  seniority?: string | null
  employment_type?: string | null
  tags?: string[]
  posted_at?: string | null
  fetched_at?: string | null
  apply_url?: string | null
  raw_url?: string | null
  [key: string]: unknown
}

export interface SeenState {
  seen: Record<string, SeenJob>
  [key: string]: unknown
}

export interface IncomingJob {
  id?: string
  title: string
  company?: string | null
  url: string
  date?: string | null
  description?: string | null
  location?: string | null
  workMode?: string | null
  salary?: string | null
  seniority?: string | null
  employmentType?: string | null
  tags?: string[]
  applyUrl?: string | null
  source?: string
  sourcePortal?: string
  rawUrl?: string | null
  fit?: Fit | null
  status?: JobStatus | null
}

const TRACKING_KEYS = /^(utm_.*|gclid|fbclid|ref|source)$/i

export function normalizeUrl(value: string): string {
  try {
    const url = new URL(value.trim())
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_KEYS.test(key)) url.searchParams.delete(key)
    }
    url.hash = ""
    return url.toString().replace(/\/$/, "")
  } catch {
    return value.trim().toLowerCase().replace(/\/$/, "")
  }
}

export function jobKey(job: Pick<IncomingJob, "url" | "title" | "company">): string {
  const url = normalizeUrl(job.url)
  if (url) return url
  return `${(job.company || "").trim().toLowerCase()}::${job.title.trim().toLowerCase()}`
}

function earliestDate(first: string, second: string): string {
  return first && second && second < first ? second : first || second
}

function sourceNames(job: SeenJob | IncomingJob): string[] {
  const sourcePortal = "source_portal" in job ? job.source_portal : undefined
  const source = "source" in job ? job.source : undefined
  const sourcePortalCamel = "sourcePortal" in job ? job.sourcePortal : undefined
  const sources = "sources" in job && Array.isArray(job.sources) ? job.sources : []
  return [...new Set([...sources, sourcePortal, sourcePortalCamel, source].filter((value): value is string => typeof value === "string" && value.length > 0))]
}

export function toSeenJob(job: IncomingJob, today = new Date().toISOString().slice(0, 10)): SeenJob {
  const sources = sourceNames(job)
  return {
    title: job.title || "(untitled)",
    company: job.company ?? null,
    url: job.url,
    first_seen: today,
    fit: job.fit ?? null,
    status: job.status ?? "new",
    ...(sources.length > 0 ? { source_portal: sources[0], sources } : {}),
    ...(job.id ? { id: job.id } : {}),
    description: job.description ?? null,
    location: job.location ?? null,
    work_mode: job.workMode ?? null,
    salary: job.salary ?? null,
    seniority: job.seniority ?? null,
    employment_type: job.employmentType ?? null,
    tags: job.tags ?? [],
    posted_at: job.date ?? null,
    ...(job.applyUrl !== undefined ? { apply_url: job.applyUrl } : {}),
    ...(job.rawUrl !== undefined ? { raw_url: job.rawUrl } : {}),
  }
}

export function mergeSeenJob(existing: SeenJob, incoming: IncomingJob, today = new Date().toISOString().slice(0, 10)): SeenJob {
  const next = toSeenJob(incoming, today)
  const sources = [...new Set([...sourceNames(existing), ...sourceNames(next)])]
  return {
    ...existing,
    ...next,
    title: next.title !== "(untitled)" ? next.title : existing.title,
    company: next.company ?? existing.company,
    description: next.description ?? existing.description ?? null,
    location: next.location ?? existing.location ?? null,
    work_mode: next.work_mode ?? existing.work_mode ?? null,
    salary: next.salary ?? existing.salary ?? null,
    seniority: next.seniority ?? existing.seniority ?? null,
    employment_type: next.employment_type ?? existing.employment_type ?? null,
    posted_at: next.posted_at ?? existing.posted_at ?? null,
    fetched_at: next.fetched_at ?? existing.fetched_at,
    apply_url: next.apply_url ?? existing.apply_url ?? null,
    raw_url: next.raw_url ?? existing.raw_url ?? null,
    first_seen: earliestDate(existing.first_seen, next.first_seen),
    fit: existing.fit ?? next.fit,
    status: existing.status ?? next.status,
    sources: sources.length > 0 ? sources : undefined,
    source_portal: sources[0] ?? existing.source_portal,
    tags: [...new Set([...(existing.tags ?? []), ...(next.tags ?? [])])],
  }
}

export function mergeJobs(state: SeenState, jobs: IncomingJob[], today = new Date().toISOString().slice(0, 10)): SeenState {
  const next: SeenState = { ...state, seen: { ...state.seen } }
  for (const incoming of jobs) {
    const key = jobKey(incoming)
    const existing = next.seen[key]
    next.seen[key] = existing ? mergeSeenJob(existing, incoming, today) : toSeenJob(incoming, today)
  }
  return next
}

export async function loadState(path = "job_scraper/seen_jobs.json"): Promise<SeenState> {
  let text: string
  try {
    text = await readFile(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { seen: {} }
    throw new Error(`could not read scraper state at ${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`scraper state at ${path} is invalid JSON: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
  if (!parsed || typeof parsed !== "object" || !("seen" in parsed) || !parsed.seen || typeof parsed.seen !== "object" || Array.isArray(parsed.seen)) {
    throw new Error(`scraper state at ${path} must contain an object named "seen"`)
  }
  return parsed as SeenState
}

export function matchesFilters(job: SeenJob, options: { fit?: Fit[]; status?: JobStatus[]; source?: string[]; since?: string }): boolean {
  if (options.fit && options.fit.length > 0 && (!job.fit || !options.fit.includes(job.fit))) return false
  if (options.status && options.status.length > 0 && (!job.status || !options.status.includes(job.status))) return false
  const sources = sourceNames(job)
  if (options.source && options.source.length > 0 && !options.source.some((source) => sources.includes(source))) return false
  if (options.since && (job.first_seen || "") < options.since) return false
  return true
}
