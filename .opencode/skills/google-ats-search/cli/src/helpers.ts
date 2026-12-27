import { cleanHtml, fetchPortal, decodeHtmlEntities } from "../../../../../tools/portal-runtime.js"
export { cleanHtml }

export const SEARCH_URL = "https://www.google.com/search"

const ATS_HOSTS: Record<string, string> = {
  "boards.greenhouse.io": "greenhouse",
  "job-boards.greenhouse.io": "greenhouse",
  "jobs.lever.co": "lever",
  "apply.workable.com": "workable",
  "jobs.ashbyhq.com": "ashby",
}

export type AtsSource = "greenhouse" | "lever" | "workable" | "ashby"

export interface GoogleAtsJob {
  id: string
  title: string
  company: string | null
  location: string | null
  date: string | null
  url: string
  source: AtsSource
  description: string | null
  salary: string | null
  applyUrl: string | null
}

export type JobResult = GoogleAtsJob
export type JobDetailResult = GoogleAtsJob

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export function htmlFetch(url: string): Promise<string> {
  return fetchPortal(url, "Google or the ATS page", "jobsearch-google-ats/1.0 (personal use)")
}

export function normalizeAtsUrl(value: string): string | null {
  let raw = decodeHtmlEntities(value.trim())
  if (raw.startsWith("/url?")) {
    const query = new URLSearchParams(raw.slice(5))
    raw = query.get("q") || query.get("url") || ""
  }
  if (!/^https?:\/\//i.test(raw)) return null
  try {
    const url = new URL(raw)
    const host = url.hostname.toLowerCase().replace(/^www\./, "")
    return ATS_HOSTS[host] && url.protocol === "https:" && !url.username && !url.password ? url.toString() : null
  } catch {
    return null
  }
}

export function sourceForUrl(url: string): AtsSource | null {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "")
    return ATS_HOSTS[host] as AtsSource | undefined || null
  } catch {
    return null
  }
}

function textFromCard(card: string, pattern: RegExp): string | null {
  const match = card.match(pattern)
  return match ? cleanHtml(match[1]) : null
}

function companyFromTitle(title: string): string | null {
  const parts = title.replace(/\s+/g, " ").split(/ [|–—-] /)
  return parts.length > 1 ? parts[parts.length - 1].trim() || null : null
}

function idForUrl(url: string): string {
  return url
}

export function parseSearchResults(html: string): GoogleAtsJob[] {
  const results: GoogleAtsJob[] = []
  const seen = new Set<string>()
  // Google cards contain nested divs, so closing-tag matching would truncate a
  // card at its first child. Splitting on the stable h3 marker keeps each
  // result's link and snippet together without requiring a DOM dependency.
  const cards = html.match(/<div\b[^>]*class="[^"]*MjjYud[^"]*"[\s\S]*?(?=<div\b[^>]*class="[^"]*MjjYud|<\/body>|<\/html>)/gi) || []
  const chunks = cards.length > 0 ? cards : html.split(/(?=<a\b)/i).slice(1)

  for (const card of chunks) {
    const title = textFromCard(card, /<h3[^>]*>([\s\S]*?)<\/h3>/i)
    const href = card.match(/<a[^>]+href="([^"]+)"/i)?.[1]
    const url = href ? normalizeAtsUrl(href) : null
    if (!title || !url || seen.has(url)) continue
    const source = sourceForUrl(url)
    if (!source) continue
    const location = textFromCard(card, /(?:class|aria-label)="[^"]*(?:location|where)[^"]*"[^>]*>([\s\S]*?)<\//i)
    const date = textFromCard(card, /(?:class|aria-label)="[^"]*(?:date|posted)[^"]*"[^>]*>([\s\S]*?)<\//i)
    const description = textFromCard(card, /class="[^"]*(?:VwiC3b|snippet)[^"]*"[^>]*>([\s\S]*?)<\//i)
    seen.add(url)
    results.push({
      id: idForUrl(url),
      title,
      company: companyFromTitle(title),
      location,
      date,
      url,
      source,
      description,
      salary: null,
      applyUrl: url,
    })
  }
  return results
}

function jsonLdObjects(html: string): Array<Record<string, unknown>> {
  const objects: Array<Record<string, unknown>> = []
  for (const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const value = JSON.parse(match[1]) as unknown
      const entries = Array.isArray(value) ? value : [value]
      for (const entry of entries) if (entry && typeof entry === "object") objects.push(entry as Record<string, unknown>)
    } catch {
      continue
    }
  }
  return objects
}

export function parseDetail(html: string, inputUrl: string): JobDetailResult {
  const url = normalizeAtsUrl(inputUrl) || inputUrl
  const source = sourceForUrl(url) || "greenhouse"
  const job = jsonLdObjects(html).find((entry) => entry["@type"] === "JobPosting")
  const title = String(job?.title ?? textFromCard(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? textFromCard(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ?? "(untitled)")
  const companyValue = job?.hiringOrganization
  const company = companyValue && typeof companyValue === "object"
    ? String((companyValue as Record<string, unknown>).name ?? "") || null
    : companyFromTitle(title)
  const locationValue = job?.jobLocation
  const location = locationValue && typeof locationValue === "object"
    ? String(((locationValue as Record<string, unknown>).address as Record<string, unknown> | undefined)?.addressLocality ?? "") || null
    : null
  const date = job?.datePosted ? String(job.datePosted) : null
  const description = job?.description ? cleanHtml(String(job.description)) : textFromCard(html, /<(?:article|main|div)[^>]+class="[^"]*(?:description|job-details|content)[^"]*"[^>]*>([\s\S]*?)<\//i)
  const salary = job?.baseSalary && typeof job.baseSalary === "object"
    ? String(((job.baseSalary as Record<string, unknown>).value as Record<string, unknown> | undefined)?.value ?? "") || null
    : null
  return {
    id: url,
    title: cleanHtml(title) || "(untitled)",
    company,
    location,
    date,
    url,
    source,
    description,
    salary,
    applyUrl: url,
  }
}

export function toResult(job: GoogleAtsJob): JobResult {
  return job
}

export function toDetail(job: GoogleAtsJob): JobDetailResult {
  return job
}

export function jobageMatches(date: string | null, days: number): boolean {
  if (!date || days <= 0 || days >= 9999) return true
  const parsed = new Date(date).getTime()
  return !Number.isNaN(parsed) && parsed >= Date.now() - days * 86400 * 1000
}
