export const DEFAULT_BASE_URL = "https://www.indeed.com"
export const SEARCH_PATH = "/jobs"
export const DETAIL_PATH = "/viewjob"

export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
export type Sleeper = (milliseconds: number) => Promise<void>

export interface FetchOptions {
  fetcher?: Fetcher
  sleeper?: Sleeper
  maxRetries?: number
  initialDelayMs?: number
  maxDelayMs?: number
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export function normalizeBaseUrl(value?: string): string {
  const raw = (value || process.env.INDEED_BASE_URL || DEFAULT_BASE_URL).trim()
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`invalid Indeed base URL "${raw}"`)
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Indeed base URL must use https://")
  }
  if (parsed.username || parsed.password) {
    throw new Error("Indeed base URL must not contain credentials")
  }

  parsed.search = ""
  parsed.hash = ""
  parsed.pathname = parsed.pathname.replace(/\/+$/, "")
  return parsed.toString().replace(/\/$/, "")
}

export function canonicalJobUrl(id: string, baseUrl = DEFAULT_BASE_URL): string {
  return `${normalizeBaseUrl(baseUrl)}${DETAIL_PATH}?jk=${encodeURIComponent(id)}`
}

export function buildSearchUrl(options: { query?: string; location: string; jobage?: number; remote?: string; page?: number; limit?: number }, baseUrl?: string): string {
  const params = new URLSearchParams()
  if (options.query?.trim()) params.set("q", options.query.trim())
  params.set("l", options.location.trim())
  if (options.jobage !== undefined && options.jobage > 0) params.set("fromage", String(options.jobage))
  if (options.remote !== undefined) {
    const mode = normalizeWorkMode(options.remote)
    if (!mode) throw new Error("remote must be remote, hybrid, or onsite")
    if (mode === "remote") params.set("remotejob", "1")
  }
  const page = options.page ?? 1
  if (!Number.isInteger(page) || page < 1) throw new Error("page must be at least 1")
  params.set("start", String((page - 1) * 10))
  return `${normalizeBaseUrl(baseUrl)}${SEARCH_PATH}?${params.toString()}`
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function retryAfterMs(response: Response, fallback: number, maximum: number): number {
  const value = response.headers.get("retry-after")
  if (value) {
    const seconds = Number(value)
    if (Number.isFinite(seconds)) return Math.min(maximum, Math.max(0, seconds * 1000))
    const timestamp = Date.parse(value)
    if (Number.isFinite(timestamp)) return Math.min(maximum, Math.max(0, timestamp - Date.now()))
  }
  return Math.min(maximum, Math.max(0, fallback))
}

export async function htmlFetch(url: string, options: FetchOptions = {}): Promise<string> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`invalid Indeed request URL "${url}"`)
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Indeed requests must use HTTPS")
  }

  const fetcher = options.fetcher || globalThis.fetch
  const sleeper = options.sleeper || sleep
  const maxRetries = Math.min(4, Math.max(0, Math.floor(options.maxRetries ?? 3)))
  const maximumDelay = Math.min(5000, Math.max(0, options.maxDelayMs ?? 2000))
  let delay = Math.min(maximumDelay, Math.max(0, options.initialDelayMs ?? 250))

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response
    try {
      response = await fetcher(url, {
        headers: {
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.8",
          "User-Agent": "indeed-search-skill/1.0 (personal use only)",
        },
        redirect: "follow",
      })
    } catch (error) {
      throw new Error(`could not reach Indeed (${error instanceof Error ? error.message : String(error)})`, { cause: error })
    }

    const retryable = response.status === 429 || response.status >= 500
    if (retryable) {
      if (attempt === maxRetries) {
        throw new Error(`Indeed request failed: ${response.status} ${response.statusText}`)
      }
      await sleeper(retryAfterMs(response, delay, maximumDelay))
      delay = Math.min(maximumDelay, delay * 2)
      continue
    }

    if (response.status === 404) return ""
    if (!response.ok) {
      throw new Error(`Indeed request failed: ${response.status} ${response.statusText}`)
    }
    return response.text()
  }

  throw new Error("Indeed request failed after retries")
}

export interface JobCard {
  id: string
  title: string
  company: string | null
  companyUrl?: string | null
  location: string | null
  date: string | null
  url: string
  description?: string | null
  salary?: string | null
  workMode?: string | null
  tags?: string[]
  applyUrl?: string | null
  rawUrl?: string | null
  employmentType?: string | null
}

export interface JobDetail {
  id: string
  title: string
  company: string | null
  companyUrl: string | null
  location: string | null
  date: string | null
  url: string
  description: string | null
  salary: string | null
  workMode: string | null
  tags: string[]
  applyUrl: string | null
  rawUrl: string | null
  employmentType: string | null
}

function numericEntity(codePoint: number): string {
  return codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ""
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, decimal: string) => numericEntity(Number(decimal)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hexadecimal: string) => numericEntity(parseInt(hexadecimal, 16)))
}

export function cleanHtml(value: string | null | undefined): string | null {
  if (!value) return null
  const withBreaks = value
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*(script|style|template|noscript)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<([a-z][\w:-]*)\b[^>]*(?:\bhidden(?:\s|=|>)|aria-hidden\s*=\s*["']true["']|style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden)[^"']*["'])[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/\s*(p|li|ul|ol|div|section|article|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")

  const text = decodeHtmlEntities(withBreaks)
    .replace(/[ \t\f\r]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return text || null
}

export function normalizePostedDate(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!/^\d{10,13}$/.test(trimmed)) return trimmed
  const numeric = Number(trimmed)
  const milliseconds = trimmed.length === 10 ? numeric * 1000 : numeric
  const parsed = new Date(milliseconds)
  return Number.isNaN(parsed.getTime()) ? trimmed : parsed.toISOString()
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function attributeValue(tag: string, attribute: string): string | null {
  const match = tag.match(new RegExp(`\\b${escapeRegex(attribute)}\\s*=\\s*["']([^"']*)["']`, "i"))
  return match ? decodeHtmlEntities(match[1]!) : null
}

function firstTextByMarkers(html: string, attribute: string, markers: string[]): string | null {
  const marker = markers.map(escapeRegex).join("|")
  const expression = new RegExp(
    `<([a-z][\\w:-]*)\\b[^>]*\\b${escapeRegex(attribute)}\\s*=\\s*["'][^"']*(?:${marker})[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
    "i",
  )
  const match = html.match(expression)
  return match ? cleanHtml(match[2]) : null
}

function firstTextById(html: string, id: string): string | null {
  return firstTextByMarkers(html, "id", [id])
}

function allOpeningTags(html: string, tagName: string): Array<{ attributes: string; index: number }> {
  const result: Array<{ attributes: string; index: number }> = []
  const expression = new RegExp(`<${tagName}\\b([^>]*)>`, "gi")
  let match: RegExpExecArray | null
  while ((match = expression.exec(html)) !== null) {
    result.push({ attributes: match[1]!, index: match.index })
  }
  return result
}

function findHrefByMarkers(html: string, markers: string[]): string | null {
  const marker = markers.map(escapeRegex).join("|")
  for (const tag of allOpeningTags(html, "a")) {
    if (!new RegExp(`(?:${marker})`, "i").test(tag.attributes)) continue
    const href = attributeValue(tag.attributes, "href")
    if (href && !/^(?:#|javascript:|mailto:)/i.test(href)) return href
  }
  return null
}

function absoluteUrl(value: string | null, baseUrl: string): string | null {
  if (!value || /^(?:javascript:|mailto:|#)/i.test(value)) return null
  try {
    const url = new URL(value, normalizeBaseUrl(baseUrl))
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null
  } catch {
    return null
  }
}

export function extractIndeedId(value: string): string | null {
  const decoded = decodeHtmlEntities(value.trim())
  const safeDecode = (encoded: string): string => {
    try {
      return decodeURIComponent(encoded)
    } catch {
      return encoded
    }
  }
  try {
    const parsed = new URL(decoded, DEFAULT_BASE_URL)
    for (const key of ["jk", "vjk", "jobkey", "jobKey"]) {
      const id = parsed.searchParams.get(key)
      if (id) return safeDecode(id)
    }
    const pathMatch = parsed.pathname.match(/\/(?:viewjob|jobs\/view)\/?([^/?#]+)/i)
    if (pathMatch) return safeDecode(pathMatch[1]!)
  } catch {
    // Fall through to the permissive query-string matcher below.
  }

  const queryMatch = decoded.match(/[?&](?:jk|vjk|jobkey)=([^&#]+)/i)
  if (queryMatch) return safeDecode(queryMatch[1]!)
  return null
}

export function isAllowedIndeedHost(value: string, baseUrl?: string): boolean {
  try {
    const parsed = new URL(value)
    const base = new URL(normalizeBaseUrl(baseUrl))
    return parsed.protocol === "https:" && !parsed.username && !parsed.password && parsed.hostname === base.hostname
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim()
    return text || null
  }
  if (Array.isArray(value)) {
    const values = value.map(stringValue).filter((item): item is string => Boolean(item))
    return values.length ? values.join(", ") : null
  }
  if (isRecord(value)) {
    for (const key of ["name", "value", "text", "label", "formatted", "url"]) {
      const nested = stringValue(value[key])
      if (nested) return nested
    }
  }
  return null
}

function firstField(record: Record<string, unknown>, fields: string[]): string | null {
  for (const field of fields) {
    const value = stringValue(record[field])
    if (value) return value
  }
  return null
}

function locationValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") return stringValue(value)
  if (Array.isArray(value)) {
    const locations = value.map(locationValue).filter((item): item is string => Boolean(item))
    return locations.length ? locations.join("; ") : null
  }
  if (!isRecord(value)) return null

  for (const key of ["formattedLocation", "formatted", "label", "name"]) {
    const text = stringValue(value[key])
    if (text) return text
  }
  const address = isRecord(value.address) ? value.address : value
  const parts = ["streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry"]
    .map((key) => stringValue(address[key]))
    .filter((item): item is string => Boolean(item))
  return parts.length ? parts.join(", ") : null
}

function recordLocation(record: Record<string, unknown>): string | null {
  for (const field of [
    "formattedLocation",
    "formattedLocationFull",
    "location",
    "jobLocation",
    "candidateRequiredLocation",
    "candidate_required_location",
    "jobLocationText",
  ]) {
    const value = locationValue(record[field])
    if (value) return value
  }
  const parts = ["jobLocationCity", "city", "jobLocationState", "state", "jobLocationCountry", "country"]
    .map((key) => stringValue(record[key]))
    .filter((item): item is string => Boolean(item))
  return parts.length ? parts.join(", ") : null
}

function recordCompany(record: Record<string, unknown>): string | null {
  for (const field of ["company", "companyName", "company_name", "hiringOrganization", "organization"]) {
    const value = stringValue(record[field])
    if (value) return value
  }
  return null
}

function recordCompanyUrl(record: Record<string, unknown>, baseUrl: string): string | null {
  const direct = firstField(record, ["companyUrl", "company_url", "employerUrl"])
  if (direct) return absoluteUrl(direct, baseUrl)
  const organization = record.hiringOrganization
  if (isRecord(organization)) return absoluteUrl(stringValue(organization.url || organization.sameAs), baseUrl)
  return null
}

function salaryValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") return stringValue(value)
  if (!isRecord(value)) return null

  const currency = stringValue(value.currency) || stringValue(value.currencyCode)
  const nested = isRecord(value.value) ? value.value : value
  const minimum = stringValue(nested.minValue || nested.minimum || nested.min)
  const maximum = stringValue(nested.maxValue || nested.maximum || nested.max)
  if (minimum && maximum) return `${minimum}-${maximum}${currency ? ` ${currency}` : ""}`
  if (minimum) return `${minimum}${currency ? ` ${currency}` : ""}`
  if (maximum) return `${maximum}${currency ? ` ${currency}` : ""}`
  return stringValue(value)
}

function recordSalary(record: Record<string, unknown>): string | null {
  for (const field of ["salary", "salarySnippet", "salary_snippet", "estimatedSalary", "baseSalary"]) {
    const value = salaryValue(record[field])
    if (value) return value
  }
  return null
}

export type WorkMode = "remote" | "hybrid" | "onsite"

export function normalizeWorkMode(value: string | null | undefined): WorkMode | null {
  const text = (value || "").toLowerCase().replace(/[\u2013\u2014]/g, "-").trim()
  if (!text) return null
  if (/(?:fully\s+)?remote|telecommut|work\s+from\s+home/.test(text)) return "remote"
  if (/hybrid/.test(text)) return "hybrid"
  if (/(?:on[- ]?site|in[- ]?person|office[- ]?based)/.test(text)) return "onsite"
  return null
}

function recordWorkMode(record: Record<string, unknown>): WorkMode | null {
  for (const field of ["workMode", "work_mode", "workplaceType", "jobLocationType", "remoteStatus", "modality"]) {
    const mode = normalizeWorkMode(stringValue(record[field]))
    if (mode) return mode
  }
  if (record.remote === true || record.isRemote === true) return "remote"
  return null
}

function recordTags(record: Record<string, unknown>): string[] {
  for (const field of ["tags", "skills", "keywords", "attributes", "jobTypes"]) {
    const value = record[field]
    if (!Array.isArray(value)) continue
    const tags = value.map(stringValue).filter((item): item is string => Boolean(item))
    if (tags.length) return [...new Set(tags)]
  }
  return []
}

function recordDescription(record: Record<string, unknown>): string | null {
  for (const field of ["description", "jobDescription", "jobDescriptionText", "snippet", "summary"]) {
    const value = cleanHtml(stringValue(record[field]))
    if (value) return value
  }
  return null
}

function recordApplyUrl(record: Record<string, unknown>, baseUrl: string): string | null {
  for (const field of ["applyUrl", "apply_url", "applicationUrl", "application_url", "applyLink"]) {
    const value = absoluteUrl(stringValue(record[field]), baseUrl)
    if (value) return value
  }
  return null
}

function recordId(record: Record<string, unknown>): string | null {
  for (const field of ["jobkey", "jobKey", "job_id", "jobId", "jk", "vjk", "jobKeyId"]) {
    const value = stringValue(record[field])
    if (value) return extractIndeedId(value) || value
  }
  const identifier = record.identifier
  if (isRecord(identifier)) {
    const value = stringValue(identifier.value || identifier.name)
    if (value) return extractIndeedId(value) || value
  }
  const url = firstField(record, ["url", "href", "link", "jobUrl", "viewJobLink"])
  if (url) {
    const id = extractIndeedId(url)
    if (id) return id
  }
  const type = stringValue(record["@type"])
  const generic = stringValue(record.id)
  if (generic && (type === "JobPosting" || type === "Job" || url)) return extractIndeedId(generic) || generic
  return null
}

function recordRawUrl(record: Record<string, unknown>, baseUrl: string): string | null {
  const value = firstField(record, ["url", "href", "link", "jobUrl", "viewJobLink", "sourceUrl"])
  return absoluteUrl(value, baseUrl)
}

function recordToJob(record: Record<string, unknown>, baseUrl: string): JobCard | null {
  const id = recordId(record)
  const title = firstField(record, ["title", "jobTitle", "job_title", "positionName", "name"])
  if (!id || !title) return null

  const rawUrl = recordRawUrl(record, baseUrl)
  const postedDate = firstField(record, ["datePosted", "date_posted", "postedDate", "publicationDate", "pubDate", "formattedRelativeTime", "date"])
  const job: JobCard = {
    id,
    title: cleanHtml(title) || "(untitled)",
    company: cleanHtml(recordCompany(record)),
    companyUrl: recordCompanyUrl(record, baseUrl),
    location: cleanHtml(recordLocation(record)),
    date: cleanHtml(normalizePostedDate(postedDate)),
    url: canonicalJobUrl(id, baseUrl),
  }

  const description = recordDescription(record)
  const salary = cleanHtml(recordSalary(record))
  const workMode = recordWorkMode(record)
  const tags = recordTags(record)
  const applyUrl = recordApplyUrl(record, baseUrl)
  const employmentType = cleanHtml(firstField(record, ["employmentType", "employment_type", "jobType"]))
  if (description) job.description = description
  if (salary) job.salary = salary
  if (workMode) job.workMode = workMode
  if (tags.length) job.tags = tags
  if (applyUrl) job.applyUrl = applyUrl
  if (employmentType) job.employmentType = employmentType
  if (rawUrl && rawUrl !== job.url) job.rawUrl = rawUrl
  return job
}

function mergeJobs(left: JobCard, right: Partial<JobCard>): JobCard {
  const result: JobCard = { ...left }
  if ((!result.title || result.title === "(untitled)") && right.title) result.title = right.title
  for (const field of ["company", "companyUrl", "location", "date", "description", "salary", "workMode", "applyUrl", "rawUrl", "employmentType"] as const) {
    if ((result[field] === null || result[field] === undefined || result[field] === "") && right[field]) {
      result[field] = right[field] as never
    }
  }
  if ((!result.tags || result.tags.length === 0) && right.tags?.length) result.tags = right.tags
  return result
}

function dedupeJobs(jobs: JobCard[]): JobCard[] {
  const byId = new Map<string, JobCard>()
  for (const job of jobs) {
    const existing = byId.get(job.id)
    byId.set(job.id, existing ? mergeJobs(existing, job) : job)
  }
  return [...byId.values()]
}

function balancedJson(input: string, start: number): string | null {
  const opening = input[start]
  if (opening !== "{" && opening !== "[") return null
  const closing = opening === "{" ? "}" : "]"
  const stack: string[] = [closing]
  let quote = false
  let escaped = false

  for (let index = start + 1; index < input.length; index++) {
    const character = input[index]
    if (quote) {
      if (escaped) escaped = false
      else if (character === "\\") escaped = true
      else if (character === '"') quote = false
      continue
    }
    if (character === '"') {
      quote = true
      continue
    }
    if (character === "{" || character === "[") {
      stack.push(character === "{" ? "}" : "]")
      continue
    }
    if (character === "}" || character === "]") {
      if (stack.pop() !== character) return null
      if (stack.length === 0) return input.slice(start, index + 1)
    }
  }
  return null
}

function parsedJsonValues(content: string): unknown[] {
  const values: unknown[] = []
  const direct = content.trim().replace(/^<!--|-->$/g, "").trim()
  if (direct.startsWith("{") || direct.startsWith("[")) {
    try {
      values.push(JSON.parse(direct))
      return values
    } catch {
      // Try a balanced object below. Some scripts append a semicolon.
    }
  }

  let attempts = 0
  for (let index = 0; index < content.length && attempts < 32; index++) {
    if (content[index] !== "{" && content[index] !== "[") continue
    const candidate = balancedJson(content, index)
    if (!candidate) continue
    attempts++
    try {
      values.push(JSON.parse(candidate))
      index += candidate.length - 1
    } catch {
      // JavaScript source can contain object literals that are not JSON.
    }
  }
  return values
}

export function extractEmbeddedJson(html: string): unknown[] {
  const values: unknown[] = []
  const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi
  let match: RegExpExecArray | null
  while ((match = scripts.exec(html)) !== null) {
    const attributes = match[1] ?? ""
    const content = match[2] ?? ""
    const relevant = /application\/ld\+json|json|mosaic|initial|state|next[_-]?data|hydration|jobcard|jobposting|jobkey/i.test(
      `${attributes} ${content.slice(0, 500)}`,
    ) || /^[\s]*(?:\{|\[)/.test(content)
    if (!relevant) continue
    values.push(...parsedJsonValues(content))
  }
  return values
}

function collectEmbeddedJobs(value: unknown, baseUrl: string, jobs: JobCard[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectEmbeddedJobs(item, baseUrl, jobs)
    return
  }
  if (!isRecord(value)) return

  const job = recordToJob(value, baseUrl)
  if (job) jobs.push(job)
  for (const child of Object.values(value)) {
    if (isRecord(child) || Array.isArray(child)) collectEmbeddedJobs(child, baseUrl, jobs)
  }
}

export function parseEmbeddedJobs(html: string, baseUrl = DEFAULT_BASE_URL): JobCard[] {
  const normalizedBase = normalizeBaseUrl(baseUrl)
  const jobs: JobCard[] = []
  for (const value of extractEmbeddedJson(html)) collectEmbeddedJobs(value, normalizedBase, jobs)
  return dedupeJobs(jobs)
}

function dataJobKey(tag: string): string | null {
  return (
    attributeValue(tag, "data-jk") ||
    attributeValue(tag, "data-jobkey") ||
    attributeValue(tag, "data-job-key")
  )
}

function cardHref(html: string): string | null {
  const links = allOpeningTags(html, "a")
  let fallback: string | null = null
  for (const link of links) {
    const href = attributeValue(link.attributes, "href")
    if (!href || /^(?:#|javascript:|mailto:)/i.test(href)) continue
    if (extractIndeedId(href)) return href
    if (!fallback && /(?:viewjob|rc\/clk|pagead\/clk|job)/i.test(href)) fallback = href
  }
  return fallback
}

function parseDomCard(chunk: string, providedId: string | null, baseUrl: string): JobCard | null {
  const href = cardHref(chunk)
  const id = providedId || (href ? extractIndeedId(href) : null)
  const title =
    firstTextByMarkers(chunk, "class", ["jobTitle", "job-title", "jobTitle-heading", "jobsearch-SerpJobCard-title"]) ||
    firstTextByMarkers(chunk, "data-testid", ["job-title", "jobsearch-SerpJobCard-title"])
  if (!id || !title) return null

  const rawUrl = absoluteUrl(href, baseUrl)
  const job: JobCard = {
    id,
    title,
    company:
      firstTextByMarkers(chunk, "class", ["companyName", "company-name", "jobsearch-CompanyInfoWithoutHeaderImage-companyName"]) ||
      firstTextByMarkers(chunk, "data-testid", ["company-name", "companyName"]),
    location:
      firstTextByMarkers(chunk, "class", ["companyLocation", "company-location", "job-location"]) ||
      firstTextByMarkers(chunk, "data-testid", ["text-location", "job-location", "location"]),
    date:
      firstTextByMarkers(chunk, "class", ["date", "datePosted", "posted", "job-date"]) ||
      firstTextByMarkers(chunk, "data-testid", ["date", "job-date"]),
    url: canonicalJobUrl(id, baseUrl),
  }

  const description =
    firstTextByMarkers(chunk, "class", ["job-snippet", "jobSnippet"]) ||
    firstTextByMarkers(chunk, "data-testid", ["job-snippet", "snippet"])
  const salary =
    firstTextByMarkers(chunk, "class", ["salary-snippet", "salarySnippet", "salary", "metadata-salary"]) ||
    firstTextByMarkers(chunk, "data-testid", ["salary-snippet", "salary"])
  if (description) job.description = description
  if (salary) job.salary = salary
  if (rawUrl && rawUrl !== job.url) job.rawUrl = rawUrl
  return job
}

export function parseJobCards(html: string, baseUrl = DEFAULT_BASE_URL): JobCard[] {
  const normalizedBase = normalizeBaseUrl(baseUrl)
  const jobs = parseEmbeddedJobs(html, normalizedBase)
  const keyTags = /<[^>]*\bdata-(?:jk|jobkey|job-key)\s*=\s*["'][^"']+["'][^>]*>/gi
  const keyMatches: RegExpExecArray[] = []
  let keyMatch: RegExpExecArray | null
  while ((keyMatch = keyTags.exec(html)) !== null) keyMatches.push(keyMatch)
  for (let index = 0; index < keyMatches.length; index++) {
    const current = keyMatches[index]!
    const start = current.index
    const nextStart = keyMatches[index + 1]?.index ?? Math.min(html.length, start + 5000)
    const key = dataJobKey(current[0])
    const forwardChunk = html.slice(start, nextStart)
    const backwardChunk = html.slice(Math.max(0, start - 1000), nextStart)
    const job = parseDomCard(forwardChunk, key, normalizedBase) || parseDomCard(backwardChunk, key, normalizedBase)
    if (job) jobs.push(job)
  }

  const titleTags = /<[^>]*(?:\bclass\s*=\s*["'][^"']*(?:jobTitle|job-title)[^"']*["']|\bdata-testid\s*=\s*["'][^"']*job-title[^"']*["'])[^>]*>/gi
  let titleMatch: RegExpExecArray | null
  while ((titleMatch = titleTags.exec(html)) !== null) {
    const start = titleMatch.index
    const chunk = html.slice(Math.max(0, start - 2200), Math.min(html.length, start + 4200))
    const job = parseDomCard(chunk, null, normalizedBase)
    if (job) jobs.push(job)
  }
  return dedupeJobs(jobs)
}

function parseDetailDom(html: string, id: string, baseUrl: string): Partial<JobCard> {
  const title =
    firstTextByMarkers(html, "class", ["jobsearch-JobInfoHeader-title", "jobInfoHeader-title", "jobTitle", "job-title"]) ||
    firstTextByMarkers(html, "data-testid", ["jobsearch-JobInfoHeader-title", "job-title"])
  const company =
    firstTextByMarkers(html, "class", ["jobsearch-InlineCompanyRating", "jobsearch-CompanyInfoWithoutHeaderImage-companyName", "companyName", "company-name"]) ||
    firstTextByMarkers(html, "data-testid", ["inlineHeader-companyName", "company-name", "companyName"])
  const location =
    firstTextByMarkers(html, "class", ["jobsearch-JobInfoHeader-subtitle", "companyLocation", "company-location", "job-location"]) ||
    firstTextByMarkers(html, "data-testid", ["job-location", "text-location"])
  const description =
    firstTextById(html, "jobDescriptionText") ||
    firstTextByMarkers(html, "class", ["jobsearch-JobComponent-description", "jobDescriptionText", "job-description", "jobDescription"]) ||
    firstTextByMarkers(html, "data-testid", ["jobDescriptionText", "job-description"])
  const salary = firstTextByMarkers(html, "class", ["salary-snippet", "salary", "metadata-salary"])
  const applyHref =
    findHrefByMarkers(html, ["indeedApplyButton", "apply-button", "applyButton", "jobsearch-JobComponent-applyButton", "data-tn-element=jobActionApplyButton"]) ||
    null
  const time = html.match(/<time\b[^>]*\bdatetime\s*=\s*["']([^"']+)["'][^>]*>/i)
  const date = time?.[1] || firstTextByMarkers(html, "data-testid", ["date-posted", "job-date"])

  const result: Partial<JobCard> = { id }
  if (title) result.title = title
  if (company) result.company = company
  if (location) result.location = location
  if (description) result.description = description
  if (salary) result.salary = salary
  if (date) result.date = date
  const applyUrl = absoluteUrl(applyHref, baseUrl)
  if (applyUrl) result.applyUrl = applyUrl

  const modeText = cleanHtml(
    firstTextByMarkers(html, "data-testid", ["jobsearch-JobMetadataHeader-item", "workplace-type"]) ||
      firstTextByMarkers(html, "class", ["jobsearch-JobMetadataHeader-item", "workplace-type"]),
  )
  const mode = normalizeWorkMode(modeText)
  if (mode) result.workMode = mode
  return result
}

export function parseJobDetail(html: string, id: string, baseUrl = DEFAULT_BASE_URL): JobDetail {
  const normalizedBase = normalizeBaseUrl(baseUrl)
  const embedded = parseEmbeddedJobs(html, normalizedBase)
  const embeddedJob = embedded.find((job) => job.id === id) || embedded[0]
  const initial: JobCard = {
    id,
    title: "(untitled)",
    company: null,
    companyUrl: null,
    location: null,
    date: null,
    url: canonicalJobUrl(id, normalizedBase),
  }
  const merged = embeddedJob ? mergeJobs(initial, embeddedJob) : initial
  const withDom = mergeJobs(merged, parseDetailDom(html, id, normalizedBase))
  return {
    id,
    title: withDom.title || "(untitled)",
    company: withDom.company ?? null,
    companyUrl: withDom.companyUrl ?? null,
    location: withDom.location ?? null,
    date: withDom.date ?? null,
    url: canonicalJobUrl(id, normalizedBase),
    description: withDom.description ?? null,
    salary: withDom.salary ?? null,
    workMode: withDom.workMode ?? null,
    tags: withDom.tags ?? [],
    applyUrl: withDom.applyUrl ?? null,
    rawUrl: withDom.rawUrl ?? null,
    employmentType: withDom.employmentType ?? null,
  }
}

export function matchesWorkMode(job: JobCard, requested: string | undefined): boolean {
  if (!requested) return true
  const desired = normalizeWorkMode(requested)
  if (!desired) return true
  const actual = normalizeWorkMode(job.workMode)
  return !actual || actual === desired
}
