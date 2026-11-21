export const DEFAULT_BASE_URL = "https://www.glassdoor.com"
export const SEARCH_PATH = "/Job/jobs.htm"
export const NUMERIC_DETAIL_PATH = "/partner/jobListing.htm"

export type OutputFormat = "json" | "table" | "plain"

export interface JobCard {
  id: string
  title: string
  company: string | null
  location: string | null
  date: string | null
  url: string
  salary: string | null
  remote: string | null
  description: string | null
}

export interface JobDetail extends JobCard {
  applyUrl: string | null
  employmentType: string | null
  seniority: string | null
  jobFunction: string | null
  skills: string[]
}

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
  return raw.replace(/\/+$/, "")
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
      throw new Error(`request failed: ${error instanceof Error ? error.message : String(error)}`)
    }

    const transient = response.status === 429 || (response.status >= 500 && response.status <= 599)
    if (transient) {
      if (attempt === maxRetries) {
        throw new Error(`request failed: ${response.status} ${response.statusText}`)
      }
      const jitter = Math.floor(Math.random() * Math.max(1, Math.min(250, delay)))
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

function numericEntity(codePoint: number): string {
  return codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ""
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&hellip;/gi, "…")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&middot;/gi, "·")
    .replace(/&rsquo;/gi, "’")
    .replace(/&lsquo;/gi, "‘")
    .replace(/&rdquo;/gi, "”")
    .replace(/&ldquo;/gi, "“")
    .replace(/&#(\d+);/g, (_, decimal: string) => numericEntity(Number.parseInt(decimal, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hexadecimal: string) => numericEntity(Number.parseInt(hexadecimal, 16)))
}

export function cleanHtml(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const withBreaks = value
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|ul|ol|div|section|article|h[1-6]|tr)>/gi, "\n")
  const text = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, " "))
    .replace(/[ \t\f\r]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return text || null
}

function normalizedKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "")
}

function findValue(record: Record<string, unknown>, aliases: string[]): unknown {
  const wanted = new Set(aliases.map(normalizedKey))
  for (const [key, value] of Object.entries(record)) {
    if (wanted.has(normalizedKey(key))) return value
  }
  return undefined
}

function valueText(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === "string" || typeof value === "number") return cleanHtml(String(value))
  if (typeof value === "boolean") return value ? "true" : "false"
  if (Array.isArray(value)) {
    const values = value.map(valueText).filter((item): item is string => Boolean(item))
    return values.length > 0 ? values.join(", ") : null
  }
  if (typeof value !== "object") return null

  const object = value as Record<string, unknown>
  for (const key of ["name", "text", "label", "displayName", "formatted", "value"]) {
    const nested = findValue(object, [key])
    const text = valueText(nested)
    if (text) return text
  }
  const address = [
    findValue(object, ["streetAddress"]),
    findValue(object, ["addressLocality"]),
    findValue(object, ["addressRegion"]),
    findValue(object, ["postalCode"]),
    findValue(object, ["addressCountry"]),
  ]
    .map(valueText)
    .filter((item): item is string => Boolean(item))
  return address.length > 0 ? address.join(", ") : null
}

function formatSalary(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === "string" || typeof value === "number") return cleanHtml(String(value))
  if (Array.isArray(value)) return valueText(value)
  if (typeof value !== "object") return null

  const object = value as Record<string, unknown>
  const nestedValue = findValue(object, ["value"])
  if (nestedValue && typeof nestedValue === "object") {
    const nested = nestedValue as Record<string, unknown>
    const minimum = valueText(findValue(nested, ["minValue", "minimumValue"]))
    const maximum = valueText(findValue(nested, ["maxValue", "maximumValue"]))
    const exact = valueText(findValue(nested, ["value"]))
    const currency = valueText(findValue(object, ["currency", "currencyCode"]))
    const unit = valueText(findValue(nested, ["unitText", "unit"]))
    const range = minimum && maximum ? `${minimum} - ${maximum}` : exact
    if (range) return [currency, range, unit ? `/${unit}` : null].filter(Boolean).join(" ")
  }
  const minimum = valueText(findValue(object, ["minValue", "minimumValue", "minSalary"]))
  const maximum = valueText(findValue(object, ["maxValue", "maximumValue", "maxSalary"]))
  if (minimum && maximum) return `${minimum} - ${maximum}`
  return valueText(value)
}

function absoluteUrl(value: string | null, baseUrl: string): string | null {
  if (!value) return null
  try {
    return new URL(value, `${getBaseUrl(baseUrl)}/`).toString().split("#")[0]
  } catch {
    return value
  }
}

function idFromUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const parsed = new URL(value, DEFAULT_BASE_URL)
    for (const key of ["jobListingId", "jobId", "jl", "listingId"]) {
      const parameter = parsed.searchParams.get(key)
      if (parameter?.trim()) return parameter.trim()
    }
    const path = parsed.pathname
    const numeric = path.match(/(?:-J|\/J|\/)(\d+)(?:\/?$|[/?#])/i)
    if (numeric) return numeric[1]
    const listing = path.match(/\/job-listing\/([^/]+)/i)
    if (listing?.[1]) return decodeURIComponent(listing[1])
  } catch {
    return null
  }
  return null
}

export function normalizeJobId(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  const fromUrl = idFromUrl(value)
  if (fromUrl) return fromUrl
  const numeric = value.match(/^J?(\d+)$/i)
  if (numeric) return numeric[1]
  if (/^[a-z0-9][a-z0-9-]{2,}$/i.test(value)) return value
  return null
}

function stableJobId(seed: string): string {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `job-${(hash >>> 0).toString(16)}`
}

function hasAnyKey(record: Record<string, unknown>, aliases: string[]): boolean {
  const wanted = new Set(aliases.map(normalizedKey))
  return Object.keys(record).some((key) => wanted.has(normalizedKey(key)))
}

function isJobRecord(record: Record<string, unknown>): boolean {
  const title = findValue(record, ["title", "jobTitle", "positionTitle", "roleTitle"])
  if (!valueText(title)) return false
  const type = valueText(findValue(record, ["@type", "type"]))?.toLowerCase() ?? ""
  return (
    type.includes("jobposting") ||
    hasAnyKey(record, ["id", "jobListingId", "jobId", "listingId", "identifier", "url", "jobUrl", "link", "href"]) ||
    hasAnyKey(record, ["company", "companyName", "employer", "employerName", "hiringOrganization"])
  )
}

function collectJobRecords(value: unknown, records: Array<Record<string, unknown>> = [], depth = 0): Array<Record<string, unknown>> {
  if (depth > 80 || records.length >= 2000 || value === null || typeof value !== "object") return records
  if (Array.isArray(value)) {
    for (const item of value) collectJobRecords(item, records, depth + 1)
    return records
  }
  const record = value as Record<string, unknown>
  if (isJobRecord(record)) records.push(record)
  for (const nested of Object.values(record)) collectJobRecords(nested, records, depth + 1)
  return records
}

function recordId(record: Record<string, unknown>, url: string | null, fallbackId?: string): string {
  const raw = findValue(record, ["jobListingId", "jobId", "listingId", "id", "identifier", "jl"])
  const text = valueText(raw)
  return normalizeJobId(text ?? "") ?? idFromUrl(url) ?? fallbackId ?? stableJobId(`${url ?? ""}|${valueText(findValue(record, ["title", "jobTitle"])) ?? ""}`)
}

function locationText(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return valueText(value)
  const object = value as Record<string, unknown>
  const nested = findValue(object, ["address", "location", "name", "value"])
  return nested && nested !== value ? valueText(nested) : valueText(value)
}

function listText(value: unknown): string[] {
  if (!Array.isArray(value)) {
    const one = valueText(value)
    return one ? [one] : []
  }
  return value.map(valueText).filter((item): item is string => Boolean(item))
}

function workplaceText(value: unknown): string | null {
  if (value === true) return "remote"
  const text = valueText(value)
  if (!text) return null
  switch (text.toLowerCase().replace(/[\s_-]+/g, "")) {
    case "1":
    case "remote":
    case "fullyremote":
      return "remote"
    case "2":
    case "hybrid":
      return "hybrid"
    case "3":
    case "onsite":
      return "onsite"
    default:
      return text
  }
}

function mapRecord(record: Record<string, unknown>, baseUrl: string, fallbackId?: string): JobDetail | null {
  if (!isJobRecord(record)) return null
  const title = valueText(findValue(record, ["title", "jobTitle", "positionTitle", "roleTitle"]))
  if (!title) return null

  const rawUrl = valueText(findValue(record, ["url", "jobUrl", "listingUrl", "jobLink", "link", "href"]))
  const url = absoluteUrl(rawUrl, baseUrl)
  const id = recordId(record, url, fallbackId)
  const company = valueText(findValue(record, ["company", "companyName", "employer", "employerName", "hiringOrganization", "organization"]))
  const location = locationText(findValue(record, ["location", "jobLocation", "locationName", "formattedLocation", "jobLocationName", "city"]))
  const remoteValue = findValue(record, ["remote", "workplaceType", "remoteWorkType", "workType", "locationType", "isRemote"])
  const remote = workplaceText(remoteValue)
  const description = cleanHtml(valueText(findValue(record, ["description", "jobDescription", "jobDescriptionText", "summary"])))
  const skills = listText(findValue(record, ["skills", "skillTags", "keywords", "qualifications"]))
  const employmentType = valueText(findValue(record, ["employmentType", "jobType", "employment"]))

  return {
    id,
    title,
    company: company || null,
    location: location || null,
    date: valueText(findValue(record, ["datePosted", "postedDate", "postedAt", "listingDate", "jobListingDate", "discoveredDate", "listingAge", "date", "age"])),
    url: url ?? buildDetailUrl(id, baseUrl),
    salary: formatSalary(findValue(record, ["salary", "salaryEstimate", "salaryText", "pay", "baseSalary", "compensation"])),
    remote,
    description,
    applyUrl: absoluteUrl(valueText(findValue(record, ["applyUrl", "applicationUrl", "applyLink", "applicationLink"])), baseUrl),
    employmentType: employmentType || null,
    seniority: valueText(findValue(record, ["seniority", "seniorityLevel", "experienceLevel", "level"])),
    jobFunction: valueText(findValue(record, ["jobFunction", "function", "department"])),
    skills,
  }
}

function mergeText(oldValue: string | null, newValue: string | null): string | null {
  if (!oldValue) return newValue
  if (!newValue) return oldValue
  return newValue.length > oldValue.length ? newValue : oldValue
}

function mergeDetails(oldValue: JobDetail, newValue: JobDetail): JobDetail {
  return {
    id: oldValue.id || newValue.id,
    title: oldValue.title !== "(untitled)" ? oldValue.title : newValue.title,
    company: oldValue.company ?? newValue.company,
    location: oldValue.location ?? newValue.location,
    date: oldValue.date ?? newValue.date,
    url: oldValue.url.includes("/job-listing/") ? oldValue.url : newValue.url,
    salary: oldValue.salary ?? newValue.salary,
    remote: oldValue.remote ?? newValue.remote,
    description: mergeText(oldValue.description, newValue.description),
    applyUrl: oldValue.applyUrl ?? newValue.applyUrl,
    employmentType: oldValue.employmentType ?? newValue.employmentType,
    seniority: oldValue.seniority ?? newValue.seniority,
    jobFunction: oldValue.jobFunction ?? newValue.jobFunction,
    skills: Array.from(new Set([...oldValue.skills, ...newValue.skills])),
  }
}

function mergeJobList(jobs: JobDetail[]): JobDetail[] {
  const result: JobDetail[] = []
  const positions = new Map<string, number>()
  for (const job of jobs) {
    const key = job.id.toLowerCase() || `${job.title.toLowerCase()}|${job.company ?? ""}`
    const existingIndex = positions.get(key)
    if (existingIndex === undefined) {
      positions.set(key, result.length)
      result.push(job)
    } else {
      result[existingIndex] = mergeDetails(result[existingIndex], job)
    }
  }
  return result
}

function parseJson(text: string): unknown | null {
  try {
    return JSON.parse(text)
  } catch {
    try {
      return JSON.parse(decodeHtmlEntities(text))
    } catch {
      return null
    }
  }
}

function attributeValue(attributes: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = attributes.match(new RegExp(`${escaped}\\s*=\\s*["']([^"']*)["']`, "i"))
  return match ? decodeHtmlEntities(match[1]) : null
}

function extractBalanced(text: string, start: number): string | null {
  const opening = text[start]
  if (opening !== "{" && opening !== "[") return null
  const closing = opening === "{" ? "}" : "]"
  const stack = [closing]
  let quote: string | null = null
  let escaped = false

  for (let index = start + 1; index < text.length; index++) {
    const character = text[index]
    if (quote) {
      if (escaped) escaped = false
      else if (character === "\\") escaped = true
      else if (character === quote) quote = null
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
      continue
    }
    if (character === "{" || character === "[") {
      stack.push(character === "{" ? "}" : "]")
    } else if (character === stack[stack.length - 1]) {
      stack.pop()
      if (stack.length === 0) return text.slice(start, index + 1)
    }
  }
  return null
}

function jsonFragments(text: string): unknown[] {
  const fragments: unknown[] = []
  let attempts = 0
  for (let index = 0; index < text.length && attempts < 500; index++) {
    if (text[index] !== "{" && text[index] !== "[") continue
    attempts++
    const fragment = extractBalanced(text, index)
    if (!fragment) continue
    const parsed = parseJson(fragment)
    if (parsed !== null) fragments.push(parsed)
  }
  return fragments
}

export function extractNextData(html: string): unknown[] {
  const values: unknown[] = []
  const scripts = html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)
  for (const match of scripts) {
    const attributes = match[1]
    const body = match[2].trim()
    const id = attributeValue(attributes, "id")?.toLowerCase()
    const type = attributeValue(attributes, "type")?.toLowerCase()
    if (id === "__next_data__" || type === "application/json") {
      const parsed = parseJson(body)
      if (parsed !== null) values.push(parsed)
    }

    if (/self\.__next_[fs]\.push/i.test(body)) {
      const payloads = body.matchAll(/self\.__next_[fs]\.push\(\s*\[\s*\d+\s*,\s*("(?:\\.|[^"\\])*")\s*\]\s*\)/gi)
      for (const payload of payloads) {
        const decoded = parseJson(payload[1])
        if (typeof decoded === "string") values.push(...jsonFragments(decoded))
      }
    }
  }

  const assignments = html.matchAll(/(?:window|self)\.__[A-Z0-9_]+\s*=\s*([\[{])/gi)
  for (const assignment of assignments) {
    const start = (assignment.index ?? 0) + assignment[0].lastIndexOf(assignment[1])
    const fragment = extractBalanced(html, start)
    const parsed = fragment ? parseJson(fragment) : null
    if (parsed !== null) values.push(parsed)
  }
  return values
}

export function parseJsonLd(html: string): unknown[] {
  const values: unknown[] = []
  const scripts = html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)
  for (const match of scripts) {
    const type = attributeValue(match[1], "type")?.toLowerCase()
    if (!type?.startsWith("application/ld+json")) continue
    const parsed = parseJson(match[2].trim())
    if (parsed !== null) values.push(parsed)
  }
  return values
}

function embeddedJobs(html: string, baseUrl: string, fallbackId?: string): JobDetail[] {
  const roots = [...extractNextData(html), ...parseJsonLd(html)]
  const jobs: JobDetail[] = []
  for (const root of roots) {
    for (const record of collectJobRecords(root)) {
      const job = mapRecord(record, baseUrl, fallbackId)
      if (job) jobs.push(job)
    }
  }
  return jobs
}

interface ElementBlock {
  tag: string
  attributes: string
  inner: string
  outer: string
}

interface ElementBounds {
  closeStart: number
  end: number
}

function findElementBounds(html: string, start: number, tag: string): ElementBounds | null {
  const token = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi")
  token.lastIndex = start
  let depth = 0
  let match: RegExpExecArray | null
  while ((match = token.exec(html)) !== null) {
    const isClosing = /^<\//.test(match[0])
    const isSelfClosing = /\/\s*>$/.test(match[0])
    if (!isClosing && !isSelfClosing) depth++
    if (isClosing) depth--
    if (depth === 0) return { closeStart: match.index, end: match.index + match[0].length }
  }
  return null
}

function findElementEnd(html: string, start: number, tag: string): number | null {
  return findElementBounds(html, start, tag)?.end ?? null
}

function markedElements(html: string, marker: RegExp): ElementBlock[] {
  const elements: ElementBlock[] = []
  const open = /<([a-z][a-z0-9]*)\b([^>]*)>/gi
  let match: RegExpExecArray | null
  while ((match = open.exec(html)) !== null) {
    const tag = match[1].toLowerCase()
    if (tag === "script" || tag === "style") continue
    marker.lastIndex = 0
    if (!marker.test(match[2])) continue
    const bounds = findElementBounds(html, match.index, tag)
    if (bounds === null) continue
    const openingEnd = match.index + match[0].length
    elements.push({
      tag,
      attributes: match[2],
      inner: html.slice(openingEnd, bounds.closeStart),
      outer: html.slice(match.index, bounds.end),
    })
  }
  return elements
}

function firstMarkedText(html: string, marker: RegExp): string | null {
  const element = markedElements(html, marker)[0]
  return element ? cleanHtml(element.inner) : null
}

function firstHref(html: string): string | null {
  const links = html.matchAll(/<a\b([^>]*)>/gi)
  for (const link of links) {
    const href = attributeValue(link[1], "href")
    if (href && /(?:job-listing|jobListing|jobview|jobs\/)/i.test(href)) return href
  }
  return null
}

function cardBlocks(html: string): ElementBlock[] {
  return markedElements(
    html,
    /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:joblisting|job-card|jobcard|listing)[^"']*["']|data-(?:job-id|jobid|listing-id)\s*=|class\s*=\s*["'][^"']*(?:JobCard|job-card|jobCard|job-listing-card)[^"']*["']/i,
  )
}

function inferRemote(text: string, explicit: string | null): string | null {
  if (explicit) return explicit
  const lower = text.toLowerCase()
  if (/\bfully\s+remote\b|\bremote\b/.test(lower)) return "remote"
  if (/\bhybrid\b/.test(lower)) return "hybrid"
  if (/\bonsite\b|on-site/.test(lower)) return "onsite"
  return null
}

function domCard(block: ElementBlock, baseUrl: string): JobDetail | null {
  const idAttribute =
    attributeValue(block.attributes, "data-job-id") ??
    attributeValue(block.attributes, "data-jobid") ??
    attributeValue(block.attributes, "data-listing-id") ??
    attributeValue(block.attributes, "data-id")
  const href = firstHref(block.inner) ?? attributeValue(block.attributes, "href")
  const url = absoluteUrl(href, baseUrl)
  const id = normalizeJobId(idAttribute ?? "") ?? idFromUrl(url) ?? stableJobId(block.outer)
  const title =
    firstMarkedText(block.inner, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:job-title|jobtitle|title)[^"']*["']|class\s*=\s*["'][^"']*(?:jobTitle|job-title|title)[^"']*["']/i) ??
    cleanHtml(block.inner.match(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/i)?.[1])
  if (!title) return null
  const company = firstMarkedText(block.inner, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:employer|company)[^"']*["']|class\s*=\s*["'][^"']*(?:employer|company)[^"']*["']/i)
  const location = firstMarkedText(block.inner, /(?:data-test|data-testid)\s*=\s*["'][^"']*location[^"']*["']|class\s*=\s*["'][^"']*(?:location|place)[^"']*["']/i)
  const date = firstMarkedText(block.inner, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:listing-age|date|age)[^"']*["']|class\s*=\s*["'][^"']*(?:listingAge|date|age)[^"']*/i)
  const salary = firstMarkedText(block.inner, /(?:data-test|data-testid)\s*=\s*["'][^"']*salary[^"']*["']|class\s*=\s*["'][^"']*(?:salary|pay)[^"']*/i) ?? block.inner.match(/[$£€]\s?[\d,.]+\s*(?:K|k|M|m)?(?:\s*[-–]\s*[$£€]?\s?[\d,.]+\s*(?:K|k|M|m)?)?/i)?.[0] ?? null
  const text = cleanHtml(block.inner) ?? ""
  return {
    id,
    title,
    company,
    location,
    date,
    url: url ?? buildDetailUrl(id, baseUrl),
    salary: cleanHtml(salary),
    remote: inferRemote(text, firstMarkedText(block.inner, /(?:data-test|data-testid|class)\s*=\s*["'][^"']*(?:remote|workplace|modality)[^"']*["']/i)),
    description: firstMarkedText(block.inner, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:description|snippet|summary)[^"']*["']|class\s*=\s*["'][^"']*(?:description|snippet|summary)[^"']*/i),
    applyUrl: null,
    employmentType: null,
    seniority: null,
    jobFunction: null,
    skills: [],
  }
}

export function parseDomJobCards(html: string, baseUrl = getBaseUrl()): JobDetail[] {
  return cardBlocks(html).map((block) => domCard(block, baseUrl)).filter((job): job is JobDetail => Boolean(job))
}

export function parseJobCards(html: string, baseUrl = getBaseUrl()): JobCard[] {
  const jobs = [
    ...embeddedJobs(html, baseUrl),
    ...parseDomJobCards(html, baseUrl),
  ]
  return mergeJobList(jobs)
}

function parseDomDetail(html: string, id: string, baseUrl: string, sourceUrl?: string): JobDetail {
  const title =
    firstMarkedText(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:job-title|jobtitle|detail-title)[^"']*["']|class\s*=\s*["'][^"']*(?:jobTitle|job-title|detailTitle)[^"']*/i) ??
    cleanHtml(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]) ??
    "(untitled)"
  const company = firstMarkedText(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:employer|company)[^"']*["']|class\s*=\s*["'][^"']*(?:employer|company)[^"']*/i)
  const location = firstMarkedText(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*location[^"']*["']|class\s*=\s*["'][^"']*(?:location|place)[^"']*/i)
  const description = firstMarkedText(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:jobdescription|job-description|description|content)[^"']*["']|class\s*=\s*["'][^"']*(?:jobDescription|job-description|description|job-body)[^"']*/i)
  const salary = firstMarkedText(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*salary[^"']*["']|class\s*=\s*["'][^"']*(?:salary|pay)[^"']*/i)
  const remote = inferRemote(cleanHtml(html) ?? "", firstMarkedText(html, /(?:data-test|data-testid|class)\s*=\s*["'][^"']*(?:remote|workplace|modality)[^"']*/i))
  const applyElement = markedElements(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:apply|application)[^"']*["']|class\s*=\s*["'][^"']*(?:apply|application)[^"']*/i)[0]
  const applyUrl = applyElement ? attributeValue(applyElement.attributes, "href") : null
  const date = firstMarkedText(html, /(?:data-test|data-testid)\s*=\s*["'][^"']*(?:listing-age|date|age)[^"']*["']|class\s*=\s*["'][^"']*(?:listingAge|date|age)[^"']*/i)
  const url = sourceUrl ?? buildDetailUrl(id, baseUrl)

  return {
    id,
    title,
    company,
    location,
    date,
    url,
    salary: cleanHtml(salary),
    remote,
    description,
    applyUrl: absoluteUrl(applyUrl, baseUrl),
    employmentType: firstMarkedText(html, /(?:data-test|data-testid|class)\s*=\s*["'][^"']*(?:employment|job-type|jobtype)[^"']*["']/i),
    seniority: firstMarkedText(html, /(?:data-test|data-testid|class)\s*=\s*["'][^"']*(?:seniority|experience-level|level)[^"']*["']/i),
    jobFunction: firstMarkedText(html, /(?:data-test|data-testid|class)\s*=\s*["'][^"']*(?:job-function|department|function)[^"']*["']/i),
    skills: [],
  }
}

function matchesReference(job: JobDetail, id: string): boolean {
  const normalized = normalizeJobId(id)
  if (!normalized) return false
  if (job.id === normalized) return true
  return job.url.includes(normalized) || Boolean(idFromUrl(job.url) === normalized)
}

export function parseJobDetail(
  html: string,
  id: string,
  baseUrl = getBaseUrl(),
  sourceUrl?: string,
): JobDetail {
  const embedded = embeddedJobs(html, baseUrl, id)
  const selected = embedded.find((job) => matchesReference(job, id)) ?? embedded[0]
  const dom = parseDomDetail(html, id, baseUrl, sourceUrl)
  if (!selected) return dom
  return mergeDetails(selected, dom)
}

export function extractJobRecords(data: unknown): JobDetail[] {
  const records = collectJobRecords(data)
  return records.map((record) => mapRecord(record, DEFAULT_BASE_URL)).filter((job): job is JobDetail => Boolean(job))
}
