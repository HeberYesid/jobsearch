export const SEARCH_URL =
  "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
export const DETAIL_URL =
  "https://www.linkedin.com/jobs-guest/jobs/api/jobPosting"

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

const UA = "personal-jobsearch/0.1 (LinkedIn public-page adapter; low-volume personal use)"

export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
export type Sleeper = (milliseconds: number) => Promise<void>
export interface FetchOptions {
  fetcher?: Fetcher
  sleeper?: Sleeper
  maxRetries?: number
  initialDelayMs?: number
  maxDelayMs?: number
  timeoutMs?: number
  signal?: AbortSignal
}

export async function htmlFetch(url: string, options: FetchOptions = {}): Promise<string> {
  const parsed = new URL(url)
  if (parsed.protocol !== "https:" || !["www.linkedin.com", "linkedin.com"].includes(parsed.hostname)) {
    throw new Error("LinkedIn requests must use an allowlisted HTTPS host")
  }
  const fetcher = options.fetcher || globalThis.fetch
  const sleeper = options.sleeper || ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const maxRetries = Math.min(4, Math.max(0, Math.floor(options.maxRetries ?? 3)))
  const maximumDelay = Math.min(5000, Math.max(0, options.maxDelayMs ?? 2000))
  let delay = Math.min(maximumDelay, Math.max(0, options.initialDelayMs ?? 250))
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response
    try {
      response = await fetcher(url, {
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "manual",
        signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs ?? 15_000)]) : AbortSignal.timeout(options.timeoutMs ?? 15_000),
      })
    } catch (error) {
      throw new Error(`LinkedIn request failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
    if (response.status >= 300 && response.status < 400) {
      throw new Error("LinkedIn redirects are not followed")
    }
    if (response.status === 429 || response.status >= 500) {
      if (attempt === maxRetries) {
        throw new Error(`LinkedIn request failed: ${response.status} ${response.statusText}`)
      }
      const retryAfter = response.headers.get("retry-after")
      const seconds = retryAfter ? Number(retryAfter) : Number.NaN
      const retryDate = retryAfter && !Number.isFinite(seconds) ? Date.parse(retryAfter) : Number.NaN
      const wait = Number.isFinite(seconds)
        ? Math.min(maximumDelay, Math.max(0, seconds * 1000))
        : Number.isFinite(retryDate)
          ? Math.min(maximumDelay, Math.max(0, retryDate - Date.now()))
          : delay
      await sleeper(wait)
      delay = Math.min(delay * 2, maximumDelay)
      continue
    }
    if (response.status === 404) return ""
    if (!response.ok) {
      throw new Error(`LinkedIn request failed: ${response.status} ${response.statusText}`)
    }
    return response.text()
  }
  throw new Error("LinkedIn request failed after retries")
}

export interface JobCard {
  id: string
  title: string
  company: string | null
  companyUrl: string | null
  location: string | null
  date: string | null
  url: string
}

export interface JobDetail extends JobCard {
  description: string | null
  seniority: string | null
  employmentType: string | null
  jobFunction: string | null
  industries: string | null
  applyUrl: string | null
}

function numericEntity(cp: number): string {
  return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ""
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => numericEntity(Number.parseInt(dec, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hex) => numericEntity(Number.parseInt(hex, 16)))
    .replace(/&nbsp;/g, " ")
}

function stripTags(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*(script|style|template)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<([a-z][\w:-]*)\b[^>]*\s(?:hidden(?=\s|=|>)|style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden)[^"']*["']|aria-hidden\s*=\s*["']true["'])[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/(?:p|li|ul|ol|div|section|article|h[1-6])\s*>/gi, "\n")
    .replace(/<[^<>]+>/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[\p{Cc}\u200b-\u200d\u2060\u2066-\u2069\ufeff]/gu, char => {
      const code = char.charCodeAt(0)
      return code === 9 || code === 10 || (code >= 128 && code <= 159) ? char : ""
    })
    .replace(/[ \t\f\r]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function clean(html: string): string {
  return decodeHtmlEntities(stripTags(html))
}

export function parseJobCards(html: string): JobCard[] {
  const results: JobCard[] = []
  const chunks = html.split(/data-entity-urn="urn:li:jobPosting:/).slice(1)

  for (const chunk of chunks) {
    const idMatch = chunk.match(/^(\d+)/)
    if (!idMatch) continue
    const id = idMatch[1]!

    const linkMatch = chunk.match(/class="base-card__full-link[^"]*"[^>]*href="([^"]+)"/i)
    const url = linkMatch ? decodeHtmlEntities(linkMatch[1]!).split("?")[0]! : ""

    let title: string | null = null
    const h3 = chunk.match(/class="base-search-card__title"[^>]*>([\s\S]*?)<\/h3>/i)
    if (h3) title = clean(h3[1]!)
    if (!title) {
      const sr = chunk.match(/class="sr-only"[^>]*>([\s\S]*?)<\/span>/i)
      if (sr) title = clean(sr[1]!)
    }
    if (!title) continue

    let company: string | null = null
    let companyUrl: string | null = null
    const sub = chunk.match(/class="base-search-card__subtitle"[^>]*>([\s\S]*?)<\/h4>/i)
    if (sub) {
      const a = sub[1]!.match(/href="([^"]+)"/i)
      if (a) companyUrl = decodeHtmlEntities(a[1]!).split("?")[0]!
      company = clean(sub[1]!) || null
    }

    const loc = chunk.match(/class="job-search-card__location"[^>]*>([\s\S]*?)<\/span>/i)
    const location = loc ? clean(loc[1]!) || null : null
    const dt = chunk.match(/class="job-search-card__listdate[^"]*"[^>]*datetime="([^"]+)"/i)
    const date = dt ? dt[1]! : null

    results.push({
      id,
      title,
      company,
      companyUrl,
      location,
      date,
      url: url || `https://www.linkedin.com/jobs/view/${id}`,
    })
  }

  return results
}

export function parseJobDetail(html: string, id: string): JobDetail {
  const title = html.match(
    /class="(?:top-card-layout__title|topcard__title)[^"]*"[^>]*>([\s\S]*?)<\/h[12]>/i,
  )?.[1]
  const orgMatch = html.match(
    /class="topcard__org-name-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
  )
  const company = orgMatch ? clean(orgMatch[2]!) || null : null
  const companyUrl = orgMatch ? decodeHtmlEntities(orgMatch[1]!).split("?")[0]! : null

  const locMatch = html.match(
    /class="topcard__flavor topcard__flavor--bullet"[^>]*>([\s\S]*?)<\/span>/i,
  )
  const location = locMatch ? clean(locMatch[1]!) || null : null

  let description: string | null = null
  const desc = html.match(
    /class="(?:show-more-less-html__markup|description__text[^"]*)"[^>]*>([\s\S]*?)<\/div>/i,
  )
  if (desc) {
    const withBreaks = desc[1]!
      .replace(/<\s*br\s*\/?>/gi, "\n")
      .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, "\n")
    description = decodeHtmlEntities(stripTags(withBreaks)).replace(/\n{3,}/g, "\n\n").trim() || null
  }

  const criteria: Record<string, string> = {}
  const itemRe =
    /class="description__job-criteria-subheader"[^>]*>([\s\S]*?)<\/h3>[\s\S]*?class="description__job-criteria-text[^"]*"[^>]*>([\s\S]*?)<\/span>/gi
  let cm: RegExpExecArray | null
  while ((cm = itemRe.exec(html)) !== null) {
    criteria[clean(cm[1]!).toLowerCase()] = clean(cm[2]!)
  }

  const applyMatch = html.match(/class="topcard__link[^"]*"[^>]*href="([^"]+)"/i)
  const applyUrl = applyMatch ? decodeHtmlEntities(applyMatch[1]!).split("?")[0]! : null

  return {
    id,
    title: title ? clean(title) : "(untitled)",
    company,
    companyUrl,
    location,
    date: null,
    url: `https://www.linkedin.com/jobs/view/${id}`,
    description,
    seniority: criteria["seniority level"] ?? null,
    employmentType: criteria["employment type"] ?? null,
    jobFunction: criteria["job function"] ?? null,
    industries: criteria["industries"] ?? null,
    applyUrl,
  }
}

export function jobageToTPR(days: number): string | null {
  if (!days || days <= 0 || days >= 9999) return null
  return `r${days * 86400}`
}

export function jobageMinutesToTPR(minutes: number): string | null {
  if (!Number.isInteger(minutes) || minutes <= 0) return null
  return `r${minutes * 60}`
}

export function normalizeLinkedInId(input: string): string | null {
  const trimmed = input.trim()
  const urn = trimmed.match(/^urn:li:jobPosting:(\d+)$/i)
  if (urn) return urn[1]!
  if (/^\d{6,}$/.test(trimmed)) return trimmed
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "https:" || !["www.linkedin.com", "linkedin.com"].includes(url.hostname) || url.username || url.password) return null
    const match = url.pathname.match(/\/(?:jobs\/view|jobs-guest\/jobs\/api\/jobPosting)\/(\d+)(?:\/)?$/i)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

export function buildSearchUrl(opts: { query?: string; location: string; jobage?: number; jobage_minutes?: number; remote?: string; page?: number; limit?: number }): string {
  if (opts.jobage !== undefined && opts.jobage_minutes !== undefined) throw new Error("jobage and jobage_minutes are mutually exclusive")
  const params = new URLSearchParams()
  if (opts.query?.trim()) params.set("keywords", opts.query.trim())
  if (opts.location?.trim()) params.set("location", opts.location.trim())
  const tpr = opts.jobage_minutes !== undefined ? jobageMinutesToTPR(opts.jobage_minutes) : opts.jobage !== undefined ? jobageToTPR(opts.jobage) : null
  if (tpr) params.set("f_TPR", tpr)
  const wt = workTypeFlag(opts.remote)
  if (opts.remote !== undefined && !wt) throw new Error("remote must be remote, hybrid, or onsite")
  if (wt) params.set("f_WT", wt)
  const page = opts.page ?? 1
  if (!Number.isInteger(page) || page < 1) throw new Error("page must be at least 1")
  params.set("start", String((page - 1) * 10))
  return `${SEARCH_URL}?${params.toString()}`
}

export function workTypeFlag(mode: string | undefined): string | null {
  switch ((mode || "").toLowerCase()) {
    case "remote":
      return "2"
    case "hybrid":
      return "3"
    case "onsite":
    case "on-site":
      return "1"
    default:
      return null
  }
}
