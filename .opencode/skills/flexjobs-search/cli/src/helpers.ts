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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function htmlFetch(url: string): Promise<string> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    throw new Error(`invalid request URL "${url}"`)
  }
  if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
    throw new Error("FlexJobs requests must use HTTPS without embedded credentials")
  }
  let delay = 500
  for (let attempt = 0; attempt <= 6; attempt++) {
    let response: Response
    try {
      response = await fetch(url, {
        headers: {
          "User-Agent": "jobsearch-flexjobs/1.0 (personal use)",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
      })
    } catch (error) {
      throw new Error(`could not reach FlexJobs at ${url}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (response.status === 429 || response.status >= 500) {
      if (attempt === 6) throw new Error(`request failed: ${response.status} ${response.statusText}`)
      await sleep(delay + Math.floor(Math.random() * 250))
      delay = Math.min(delay * 2, 8000)
      continue
    }
    if (!response.ok) throw new Error(`request failed: ${response.status} ${response.statusText}`)
    return response.text()
  }
  throw new Error("request failed after retries")
}

function numericEntity(codePoint: number): string {
  return codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ""
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, value) => numericEntity(parseInt(value, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, value) => numericEntity(parseInt(value, 16)))
}

export function cleanHtml(html: string | null | undefined): string | null {
  if (!html) return null
  const withBreaks = html
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\/(p|li|ul|ol|div|h\d|article|section)>/gi, "\n")
  const text = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return text || null
}

function absoluteUrl(value: string): string | null {
  try {
    return new URL(value, process.env.FLEXJOBS_BASE_URL || BASE_URL).toString()
  } catch {
    return null
  }
}

function attr(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`${name}=["']([^"']+)["']`, "i"))
  return match ? decodeHtmlEntities(match[1]) : null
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
