#!/usr/bin/env bun
import { runDetail, type DetailOpts } from "./commands/detail.js"
import { runSearch, type SearchOpts } from "./commands/search.js"
import { normalizeJobId, remoteFilterValue, writeError, type OutputFormat } from "./helpers.js"

export interface Flags {
  _: string[]
  [key: string]: string | boolean | string[]
}

const VALUE_FLAGS = new Set(["query", "q", "location", "l", "jobage", "remote", "page", "limit", "n", "format"])
const ALIASES: Record<string, string> = { q: "query", l: "location", n: "limit" }

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]
    if (!argument.startsWith("-")) {
      flags._.push(argument)
      continue
    }

    const withoutDashes = argument.replace(/^-+/, "")
    const equals = withoutDashes.indexOf("=")
    const rawKey = equals >= 0 ? withoutDashes.slice(0, equals) : withoutDashes
    const key = ALIASES[rawKey] ?? rawKey
    if (equals >= 0) {
      flags[key] = withoutDashes.slice(equals + 1)
      continue
    }

    const next = argv[index + 1]
    const canConsumeNext =
      next !== undefined &&
      (!next.startsWith("-") || /^-\d+(?:\.\d+)?$/.test(next)) &&
      (VALUE_FLAGS.has(rawKey) || VALUE_FLAGS.has(key))
    if (canConsumeNext) {
      flags[key] = next
      index++
    } else {
      flags[key] = true
    }
  }
  return flags
}

const HELP = `glassdoor-cli — search Glassdoor's public job pages

USAGE
  bun run src/cli.ts search --location "<place>" [flags]
  bun run src/cli.ts detail <id|url> [--format json|table|plain]

SEARCH FLAGS
  --location, -l <text>   Required Glassdoor location.
  --query, -q <text>      Keywords for title, skills, or company.
  --jobage <days>         Posted within N days. Default: all.
  --remote <mode>         remote | hybrid | onsite.
  --page <n>              1-indexed page. Default: 1.
  --limit, -n <n>         Cap emitted results.
  --format <fmt>          json (default) | table | plain.

CONFIGURATION
  GLASSDOOR_BASE_URL      Default: https://www.glassdoor.com

Personal use only — keep automated requests low-volume and follow Glassdoor's terms.
`

function flagValue(flags: Flags, name: string): string | undefined {
  const value = flags[name]
  return typeof value === "string" ? value : undefined
}

function fail(message: string, code: string): number {
  writeError(message, code)
  return 1
}

function parseIntegerFlag(flags: Flags, name: string): number | null {
  const raw = flags[name]
  if (raw === undefined) return null
  if (typeof raw !== "string" || !/^-?\d+$/.test(raw)) {
    return Number.NaN
  }
  return Number(raw)
}

function validateKnownFlags(flags: Flags, allowed: Set<string>): string | null {
  for (const key of Object.keys(flags)) {
    if (key !== "_" && !allowed.has(key)) return key
  }
  return null
}

function parseFormat(flags: Flags): OutputFormat | null {
  if (flags.format !== undefined && typeof flags.format !== "string") return null
  const format = flagValue(flags, "format") ?? "json"
  if (format === "json" || format === "table" || format === "plain") return format
  return null
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  const command = flags._[0]

  if (flags.help || flags.h) {
    process.stdout.write(HELP)
    return 0
  }
  if (!command) {
    process.stdout.write(HELP)
    return 1
  }

  if (command === "search") {
    const unknown = validateKnownFlags(flags, new Set(["query", "location", "jobage", "remote", "page", "limit", "format", "help", "h"]))
    if (unknown) return fail(`unknown flag "--${unknown}"`, "BAD_ARG")

    const location = flagValue(flags, "location")?.trim()
    if (!location) return fail('the --location/-l flag is required (for example: -l "Bogota, Colombia")', "NO_LOCATION")

    const format = parseFormat(flags)
    if (!format) return fail(`--format must be json, table, or plain`, "BAD_FORMAT")

    const jobage = parseIntegerFlag(flags, "jobage")
    if (Number.isNaN(jobage)) return fail("--jobage must be an integer", "BAD_ARG")
    if (jobage !== null && jobage < 0) return fail("--jobage must be zero or greater", "BAD_ARG")

    const page = parseIntegerFlag(flags, "page")
    if (Number.isNaN(page)) return fail("--page must be an integer", "BAD_ARG")
    if (page !== null && page < 1) return fail("--page must be at least 1", "BAD_ARG")

    const limit = parseIntegerFlag(flags, "limit")
    if (Number.isNaN(limit)) return fail("--limit/-n must be an integer", "BAD_ARG")
    if (limit !== null && limit < 0) return fail("--limit/-n must be zero or greater", "BAD_ARG")

    const queryValue = flags.query
    if (queryValue !== undefined && typeof queryValue !== "string") return fail("--query/-q requires a value", "BAD_ARG")
    const remote = flagValue(flags, "remote")
    if (flags.remote !== undefined && !remote) return fail("--remote requires remote, hybrid, or onsite", "BAD_ARG")
    if (remote && !remoteFilterValue(remote)) return fail("--remote must be remote, hybrid, or onsite", "BAD_ARG")

    const options: SearchOpts = {
      query: typeof queryValue === "string" ? queryValue : undefined,
      location,
      jobage: jobage === null ? undefined : jobage,
      remote,
      page: page === null ? 1 : page,
      limit: limit === null ? undefined : limit,
      format,
    }
    return runSearch(options)
  }

  if (command === "detail") {
    const unknown = validateKnownFlags(flags, new Set(["format", "help", "h"]))
    if (unknown) return fail(`unknown flag "--${unknown}"`, "BAD_ARG")
    const input = flags._[1]
    if (!input) return fail("detail requires an <id|url>", "NO_ID")
    if (!normalizeJobId(input)) return fail(`could not parse a Glassdoor job id from "${input}"`, "BAD_ID")
    const format = parseFormat(flags)
    if (!format) return fail(`--format must be json, table, or plain`, "BAD_FORMAT")
    const options: DetailOpts = { id: input, format }
    return runDetail(options)
  }

  return fail(`unknown command "${command}"`, "BAD_CMD")
}

if (import.meta.main) {
  main().then((code) => {
    process.exitCode = code
  })
}
