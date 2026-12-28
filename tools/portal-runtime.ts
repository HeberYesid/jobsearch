import { randomInt } from "node:crypto"

export interface Flags {
  _: string[]
  [key: string]: string | boolean | string[]
}

export function parseLocationFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  const aliases: Record<string, string> = { q: "query", l: "location", n: "limit" }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (!arg.startsWith("-")) {
      flags._.push(arg)
      continue
    }
    const withoutDashes = arg.replace(/^-+/, "")
    const equals = withoutDashes.indexOf("=")
    const rawKey = equals >= 0 ? withoutDashes.slice(0, equals) : withoutDashes
    const key = aliases[rawKey] || rawKey
    if (equals >= 0) {
      flags[key] = withoutDashes.slice(equals + 1)
      continue
    }
    const next = argv[i + 1]
    if (next && !next.startsWith("-")) {
      flags[key] = next
      i++
    } else flags[key] = true
  }
  return flags
}

const ALIAS: Record<string, string> = { q: "query", n: "limit" }

export function parseFlags(argv: string[], repeat?: string, location = false): Flags {
  const flags: Flags = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (!a.startsWith("-")) {
      flags._.push(a)
      continue
    }
    const name = a.replace(/^-+/, "")
    const key = location && name === "l" ? "location" : ALIAS[name] ?? name
    const next = argv[i + 1]
    let value: string | boolean = true
    if (next !== undefined && !next.startsWith("-")) {
      value = next
      i++
    }
    if (key === repeat) {
      const values = Array.isArray(flags[key]) ? flags[key] : []
      if (typeof value === "string") values.push(value)
      flags[key] = values
    } else flags[key] = value
  }
  return flags
}

export function parseIntFlag(name: string, raw: string | boolean | string[]): number | null {
  const val = Number.parseInt(raw as string, 10)
  if (Number.isNaN(val)) {
    process.stderr.write(JSON.stringify({ error: `--${name} must be a number, got "${raw}"`, code: "BAD_ARG" }) + "\n")
    return null
  }
  return val
}

function integerFlag(name: string, value: string | boolean | string[]): number | null {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    process.stderr.write(JSON.stringify({ error: `--${name} must be a non-negative integer`, code: "BAD_ARG" }) + "\n")
    return null
  }
  return parsed
}

export function searchNumbers(flags: Flags) {
  const jobage = flags.jobage === undefined ? 9999 : integerFlag("jobage", flags.jobage)
  const page = flags.page === undefined ? 1 : integerFlag("page", flags.page)
  const limit = flags.limit === undefined ? undefined : integerFlag("limit", flags.limit)
  if (jobage === null || page === null || limit === null) return null
  return { jobage, page: Math.max(1, page), limit }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function fetchPortal(url: string, provider: string, agent: string): Promise<string> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    throw new Error(`invalid request URL "${url}"`)
  }
  if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
    throw new Error("Portal requests must use HTTPS without embedded credentials")
  }
  let delay = 500
  for (let attempt = 0; attempt <= 6; attempt++) {
    let response: Response
    try {
      response = await fetch(url, {
        headers: {
          "User-Agent": agent,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
      })
    } catch (error) {
      throw new Error(`could not reach ${provider} at ${url}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt === 6) throw new Error(`request failed: ${response.status} ${response.statusText}`)
      await sleep(delay + randomInt(250))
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

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, value) => numericEntity(Number.parseInt(value, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, value) => numericEntity(Number.parseInt(value, 16)))
}

export function cleanHtml(html: string | null | undefined): string | null {
  if (!html) return null
  const withBreaks = html
    .replace(/<\s*br\s*(?:\/\s*)?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol|div|h\d|article|section)>/gi, "\n")
  return normalizeDescription(withBreaks, decodeHtmlEntities)
}

function normalizeDescription(withBreaks: string, decode: (text: string) => string): string | null {
  const text = decode(withBreaks.replace(/<[^<>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return text || null
}

export function withoutTrailingSlashes(url: string): string {
  let end = url.length
  while (end > 0 && url[end - 1] === "/") end--
  return url.slice(0, end)
}

export function detailOptions(flags: Flags, error: string) {
  const id = flags._[1]
  if (!id) {
    process.stderr.write(JSON.stringify({ error, code: "NO_ID" }) + "\n")
    return null
  }
  const format: "plain" | "json" = flags.format === "plain" ? "plain" : "json"
  return { id, format }
}

// Feed descriptions use case-sensitive entities and a narrower set of block tags.
export function decodeFeedEntities(text: string): string {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replace(/&#(\d+);/g, (_, dec) => numericEntity(Number.parseInt(dec, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hex) => numericEntity(Number.parseInt(hex, 16)))
    .replaceAll("&nbsp;", " ")
}

export function cleanFeedHtml(html: string | null | undefined): string | null {
  if (!html) return null
  const withBreaks = html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, "\n")
  return normalizeDescription(withBreaks, decodeFeedEntities)
}

export async function runPortal(
  flags: Flags,
  help: string,
  missingId: string,
  detail: (options: { id: string; format: "plain" | "json" }) => Promise<number>,
  search: (format: "plain" | "json" | "table") => Promise<number> | number,
): Promise<number> {
  const command = flags._[0]
  if (!command || flags.help || flags.h) {
    process.stdout.write(help)
    return command ? 0 : 1
  }
  if (command === "detail") {
    const options = detailOptions(flags, missingId)
    return options ? detail(options) : 1
  }
  if (command === "search") {
    const format = flags.format
    return search(format === "plain" || format === "table" ? format : "json")
  }
  process.stderr.write(JSON.stringify({ error: 'Unknown command "' + command + '"', code: "BAD_CMD" }) + "\n")
  return 1
}

export function searchLimits(flags: Flags) {
  const jobage = flags.jobage === undefined ? undefined : parseIntFlag("jobage", flags.jobage)
  if (jobage === null) return null
  const limit = flags.limit === undefined ? undefined : parseIntFlag("limit", flags.limit)
  if (limit === null) return null
  return { jobage, limit }
}
