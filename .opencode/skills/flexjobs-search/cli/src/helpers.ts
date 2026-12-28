import { cleanHtml, fetchPortal } from "../../../../../tools/portal-runtime.js"
export { cleanHtml }

export const BASE_URL = "https://www.flexjobs.com"

export interface FlexJob {
  id: string
  title: string
  company: string | null
  location: string | null
  date: string | null
  url: string
  description: string | null
  workMode: string | null
}

export type JobResult = FlexJob
export type JobDetailResult = FlexJob & { applyUrl: string | null }

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export function htmlFetch(url: string): Promise<string> {
  return fetchPortal(url, "FlexJobs", "jobsearch-flexjobs/1.0 (personal use)")
}

function absoluteUrl(value: string): string | null {
  try {
    return new URL(value, process.env.FLEXJOBS_BASE_URL || BASE_URL).toString()
  } catch {
    return null
  }
}

function content(chunk: string, pattern: RegExp): string | null {
  const match = chunk.match(pattern)
  return match ? cleanHtml(match[1]) : null
}

function parseCard(chunk: string): FlexJob | null {
  const linkMatch = chunk.match(/<a[^>]+href=["']([^"']+)["'][^>]*class=["'][^"']*(?:job-title|title)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i) || chunk.match(/<a[^>]+class=["'][^"']*(?:job-title|title)[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
  const title = linkMatch ? cleanHtml(linkMatch[2]) : null
  if (!title) return null
  const href = linkMatch ? linkMatch[1] : null
  const url = href ? absoluteUrl(href) : null
  if (!url) return null
  const id = url
  const company = content(chunk, /class=["'][^"']*(?:job-company|company)[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const location = content(chunk, /class=["'][^"']*(?:job-location|location)[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const description = content(chunk, /class=["'][^"']*(?:job-description|description)[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const rawDate = chunk.match(/datetime=["']([^"']+)["']/i)?.[1] || content(chunk, /class=["'][^"']*date[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const date = rawDate ? cleanHtml(rawDate) : null
  const workMode = location && /remote|work from home|telecommut/i.test(location) ? "remote" : null
  return { id, title, company, location, date, url, description, workMode }
}

export function parseJobCards(html: string): FlexJob[] {
  const results: FlexJob[] = []
  const seen = new Set<string>()
  const listCards = html.match(/<li\b[^>]*class=["'][^"']*(?:job|listing)[^"']*["'][\s\S]*?<\/li>/gi) || []
  const divCards = html.match(/<div\b[^>]*class=["'][^"']*(?:job|listing)[^"']*["'][\s\S]*?(?=<div\b[^>]*class=["'][^"']*(?:job|listing)|<\/body>|<\/html>)/gi) || []
  const cards = listCards.length > 0 ? listCards : divCards
  for (const card of cards) {
    const job = parseCard(card)
    if (job && !seen.has(job.url)) {
      seen.add(job.url)
      results.push(job)
    }
  }
  return results
}

export function parseDetail(html: string, id: string): JobDetailResult {
  const title = content(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) || content(html, /<title[^>]*>([\s\S]*?)<\/title>/i) || "(untitled)"
  const company = content(html, /class=["'][^"']*(?:job-company|company)[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const location = content(html, /class=["'][^"']*(?:job-location|location)[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const description = content(html, /class=["'][^"']*(?:job-description|description|job-details)[^"']*["'][^>]*>([\s\S]*?)<\//i)
  const rawDate = html.match(/datetime=["']([^"']+)["']/i)?.[1] || null
  return { id, title, company, location, date: rawDate, url: id, description, workMode: location && /remote|work from home|telecommut/i.test(location) ? "remote" : null, applyUrl: id }
}

export function jobageMatches(date: string | null, days: number): boolean {
  if (!date || days <= 0 || days >= 9999) return true
  const time = new Date(date).getTime()
  return !Number.isNaN(time) && time >= Date.now() - days * 86400 * 1000
}

export function toResult(job: FlexJob): JobResult {
  return job
}

export function toDetail(job: JobDetailResult): JobDetailResult {
  return job
}
