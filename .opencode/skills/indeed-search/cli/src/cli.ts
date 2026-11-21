#!/usr/bin/env bun
import { runDetail, type DetailOpts } from "./commands/detail.js"
import { runSearch, type SearchOpts } from "./commands/search.js"
import { normalizeWorkMode, writeError } from "./helpers.js"

export interface Flags {
  _: string[]
  [key: string]: string | boolean | string[]
}

const ALIASES: Record<string, string> = { q: "query", l: "location", n: "limit" }

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  let positionalOnly = false
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]
    if (positionalOnly || !argument.startsWith("-")) {
      flags._.push(argument)
      continue
    }
    if (argument === "--") {
      positionalOnly = true
      continue
    }

    const equalsIndex = argument.indexOf("=")
    const rawName = equalsIndex >= 0 ? argument.slice(0, equalsIndex) : argument
    const name = rawName.replace(/^-+/, "")
    const key = ALIASES[name] || name
    const inlineValue = equalsIndex >= 0 ? argument.slice(equalsIndex + 1) : undefined
    const next = argv[index + 1]
    if (inlineValue !== undefined) {
      flags[key] = inlineValue
    } else if (next !== undefined && !next.startsWith("-")) {
      flags[key] = next
      index++
    } else {
      flags[key] = true
    }
  }
  return flags
}

export const HELP = `indeed-cli - search jobs on Indeed public pages

USAGE
  bun run src/cli.ts search --location "<place>" [flags]
  bun run src/cli.ts detail <id|url> [--format json|plain]

SEARCH FLAGS
  --location, -l <text>   Required Indeed location.
  --query, -q <text>      Keywords.
  --jobage <days>         Postings from the last N days.
  --remote <mode>         remote | hybrid | onsite.
  --page <n>              1-indexed page; default 1.
  --limit, -n <n>         Maximum emitted results, including 0.
  --format <fmt>          json (default) | table | plain.

DETAIL
  <id|url>                Indeed jk job key or URL containing jk=.

The default source is https://www.indeed.com. INDEED_BASE_URL may select an
HTTPS Indeed regional host. Personal use only; keep request volume low.
`

type FlagValue = string | boolean | string[] | undefined

function parseIntegerFlag(name: string, value: FlagValue, minimum: number): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    writeError(`--${name} must be a non-negative integer, got "${String(value)}"`, "BAD_ARG")
    return null
  }
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < minimum) {
    writeError(`--${name} must be at least ${minimum}, got "${value}"`, "BAD_ARG")
    return null
  }
  return number
}

function parseFormat(value: FlagValue, allowed: string[]): string | null {
  const format = value === undefined ? "json" : value
  if (typeof format !== "string" || !allowed.includes(format)) {
    writeError(`--format must be one of ${allowed.join(", ")}`, "BAD_ARG")
    return null
  }
  return format
}

function unknownFlag(flags: Flags, allowed: Set<string>): string | null {
  for (const key of Object.keys(flags)) {
    if (key !== "_" && !allowed.has(key)) return key
  }
  return null
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  const command = flags._[0]

  if (!command || flags.help || flags.h) {
    process.stdout.write(HELP)
    return command ? 0 : 1
  }

  if (command === "search") {
    const unknown = unknownFlag(flags, new Set(["query", "location", "jobage", "remote", "page", "limit", "format", "help", "h"]))
    if (unknown) {
      writeError(`unknown flag "--${unknown}"`, "BAD_ARG")
      return 1
    }
    const location = typeof flags.location === "string" ? flags.location.trim() : ""
    if (!location) {
      writeError('the --location/-l flag is required (for example: -l "Remote")', "NO_LOCATION")
      return 1
    }
    if (flags.query !== undefined && typeof flags.query !== "string") {
      writeError("--query/-q requires a value", "BAD_ARG")
      return 1
    }

    const format = parseFormat(flags.format, ["json", "table", "plain"])
    if (!format) return 1

    let jobage: number | undefined
    if (flags.jobage !== undefined) {
      const value = parseIntegerFlag("jobage", flags.jobage, 0)
      if (value === null) return 1
      jobage = value
    }
    let page = 1
    if (flags.page !== undefined) {
      const value = parseIntegerFlag("page", flags.page, 1)
      if (value === null) return 1
      page = value
    }
    let limit: number | undefined
    if (flags.limit !== undefined) {
      const value = parseIntegerFlag("limit", flags.limit, 0)
      if (value === null) return 1
      limit = value
    }

    let remote: string | undefined
    if (flags.remote !== undefined) {
      if (typeof flags.remote !== "string" || !normalizeWorkMode(flags.remote)) {
        writeError("--remote must be remote, hybrid, or onsite", "BAD_ARG")
        return 1
      }
      remote = normalizeWorkMode(flags.remote) || undefined
    }

    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      location,
      jobage,
      remote,
      page,
      limit,
      format: format as SearchOpts["format"],
    }
    return runSearch(opts)
  }

  if (command === "detail") {
    const unknown = unknownFlag(flags, new Set(["format", "help", "h"]))
    if (unknown) {
      writeError(`unknown flag "--${unknown}"`, "BAD_ARG")
      return 1
    }
    const id = flags._[1]
    if (!id) {
      writeError("detail requires an <id|url>", "NO_ID")
      return 1
    }
    const format = parseFormat(flags.format, ["json", "plain"])
    if (!format) return 1
    const opts: DetailOpts = { id, format: format as DetailOpts["format"] }
    return runDetail(opts)
  }

  writeError(`unknown command "${command}"`, "BAD_CMD")
  return 1
}

if (import.meta.main) {
  main().then((code) => {
    process.exitCode = code
  })
}
