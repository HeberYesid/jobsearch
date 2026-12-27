#!/usr/bin/env bun
import { runDetail } from "./commands/detail.js"
import { runSearch, type SearchOpts } from "./commands/search.js"
import type { AtsSource } from "./helpers.js"

export interface Flags {
  _: string[]
  [key: string]: string | boolean | string[]
}

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  const aliases: Record<string, string> = { q: "query", l: "location", n: "limit" }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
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

const HELP = `google-ats-cli — search public ATS postings through Google

USAGE
  bun run src/cli.ts search --query <text> [flags]
  bun run src/cli.ts detail <ats-url> [--format json|plain]

FLAGS
  --query, -q <text>       Required keywords.
  --location, -l <text>    Optional location phrase.
  --source <names>         greenhouse,lever,workable,ashby (comma-separated).
  --jobage <days>          Best-effort posted-date filter.
  --page <n>               Google result page (default 1).
  --limit, -n <n>          Maximum results.
  --format json|table|plain
`

function integerFlag(name: string, value: string | boolean | string[]): number | null {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    process.stderr.write(JSON.stringify({ error: `--${name} must be a non-negative integer`, code: "BAD_ARG" }) + "\n")
    return null
  }
  return parsed
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  const command = flags._[0]
  if (!command || flags.help || flags.h) {
    process.stdout.write(HELP)
    return command ? 0 : 1
  }
  if (command === "search") {
    if (typeof flags.query !== "string" || !flags.query.trim()) {
      process.stderr.write(JSON.stringify({ error: "search requires --query", code: "NO_QUERY" }) + "\n")
      return 1
    }
    const sources = typeof flags.source === "string" ? flags.source.split(",").map((value) => value.trim()).filter(Boolean) as AtsSource[] : []
    const valid = new Set(["greenhouse", "lever", "workable", "ashby"])
    if (sources.some((source) => !valid.has(source))) {
      process.stderr.write(JSON.stringify({ error: "--source contains an unsupported ATS", code: "BAD_ARG" }) + "\n")
      return 1
    }
    const jobage = flags.jobage === undefined ? 9999 : integerFlag("jobage", flags.jobage)
    const page = flags.page === undefined ? 1 : integerFlag("page", flags.page)
    const limit = flags.limit === undefined ? undefined : integerFlag("limit", flags.limit)
    if (jobage === null || page === null || limit === null) return 1
    const format = typeof flags.format === "string" && ["json", "table", "plain"].includes(flags.format) ? flags.format as SearchOpts["format"] : "json"
    return runSearch({
      query: flags.query,
      location: typeof flags.location === "string" ? flags.location : undefined,
      jobage,
      sources,
      page: Math.max(1, page),
      limit,
      format,
    })
  }
  if (command === "detail") {
    const id = flags._[1]
    if (!id) {
      process.stderr.write(JSON.stringify({ error: "detail requires an ATS URL", code: "NO_ID" }) + "\n")
      return 1
    }
    return runDetail({ id, format: flags.format === "plain" ? "plain" : "json" })
  }
  process.stderr.write(JSON.stringify({ error: `Unknown command "${command}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) main().then((code) => process.exit(code))
