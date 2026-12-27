import { withoutTrailingSlashes } from "../../../../../tools/portal-runtime.js"
import { randomInt } from "node:crypto"
export const DEFAULT_BASE_URL = "https://www.glassdoor.com"
export const SEARCH_PATH = "/Job/jobs.htm"
export const NUMERIC_DETAIL_PATH = "/partner/jobListing.htm"

export interface FetchOptions {
  maxRetries?: number
  baseDelayMs?: number
  sleep?: (milliseconds: number) => Promise<void>
  fetchImpl?: typeof fetch
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export function getBaseUrl(value?: string): string {
  const raw = (value ?? process.env.GLASSDOOR_BASE_URL ?? DEFAULT_BASE_URL).trim()
  if (!raw) return DEFAULT_BASE_URL

  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`invalid GLASSDOOR_BASE_URL "${raw}"`)
  }
  if (parsed.protocol !== "https:") {
    throw new Error("GLASSDOOR_BASE_URL must use https://")
  }
  if (parsed.username || parsed.password) throw new Error("GLASSDOOR_BASE_URL must not contain credentials")
  return withoutTrailingSlashes(raw)
}

function joinBaseUrl(baseUrl: string, path: string): string {
  return `${getBaseUrl(baseUrl)}${path.startsWith("/") ? path : `/${path}`}`
}

export interface SearchUrlOptions {
  query?: string
  location: string
  jobage?: number
  remote?: string
  page?: number
}

export function remoteFilterValue(mode: string | undefined): string | null {
  switch ((mode ?? "").toLowerCase().replace(/[_\s-]+/g, "")) {
    case "remote":
      return "1"
    case "hybrid":
      return "2"
    case "onsite":
      return "3"
    default:
      return null
  }
}

export function buildSearchUrl(options: SearchUrlOptions, baseUrl = getBaseUrl()): string {
  const params = new URLSearchParams()
  if (options.query?.trim()) params.set("sc.keyword", options.query.trim())
  params.set("locKeyword", options.location.trim())
  if (options.jobage !== undefined && options.jobage > 0) {
    params.set("fromAge", String(options.jobage))
  }
  const remote = remoteFilterValue(options.remote)
  if (remote) params.set("remoteWorkType", remote)
  params.set("p", String(Math.max(1, options.page ?? 1)))
  return `${joinBaseUrl(baseUrl, SEARCH_PATH)}?${params.toString()}`
}

export function buildDetailUrl(idOrUrl: string, baseUrl = getBaseUrl()): string {
  const value = idOrUrl.trim()
  if (/^https?:\/\//i.test(value)) return value
  if (/^\d+$/.test(value)) {
    return `${joinBaseUrl(baseUrl, NUMERIC_DETAIL_PATH)}?jobListingId=${encodeURIComponent(value)}`
  }
  return `${joinBaseUrl(baseUrl, "/job-listing")}/${encodeURIComponent(value)}`
}

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export async function htmlFetch(url: string, options: FetchOptions = {}): Promise<string> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    throw new Error(`invalid request URL "${url}"`)
  }
  if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
    throw new Error("Glassdoor requests must use HTTPS without embedded credentials")
  }
  const maxRetries = options.maxRetries ?? 4
  const baseDelayMs = options.baseDelayMs ?? 300
  const sleep = options.sleep ?? defaultSleep
  const fetchImpl = options.fetchImpl ?? fetch
  let delay = baseDelayMs

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response
    try {
      response = await fetchImpl(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
      })
    } catch (error) {
      throw new Error(`request failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }

    const transient = response.status === 429 || (response.status >= 500 && response.status <= 599)
    if (transient) {
      if (attempt === maxRetries) {
        throw new Error(`request failed: ${response.status} ${response.statusText}`)
      }
      const jitter = randomInt(Math.max(1, Math.min(250, Math.floor(delay))))
      await sleep(delay + jitter)
      delay = Math.min(delay * 2, 8000)
      continue
    }

    if (response.status === 404) return ""
    if (!response.ok) {
      throw new Error(`request failed: ${response.status} ${response.statusText}`)
    }
    return await response.text()
  }

  throw new Error("request failed after retries")
}
