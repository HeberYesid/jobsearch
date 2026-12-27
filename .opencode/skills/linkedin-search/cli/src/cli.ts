#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { workTypeFlag } from "./helpers.js"

import { detailOptions, parseFlags, parseIntFlag } from "../../../../../tools/portal-runtime.js"

const HELP = `linkedin-cli — search jobs on LinkedIn (any country/region, plus remote)

USAGE
  bun run src/cli.ts search --location "<place>" [flags]
  bun run src/cli.ts detail <id|url> [--format json|plain]

SEARCH FLAGS
  --location, -l <text>   Location to search. REQUIRED. e.g. "Bogotá, Colombia",
                          "Berlin, Germany", "London, United Kingdom", or "Remote".
  --query, -q <text>      Keywords (job title, skill, or role). Recommended.
  --jobage <days>         Posted within N days: 1, 7, 14, 30. Default: all.
  --jobage-minutes <n>    Posted within N minutes (mutually exclusive with --jobage).
  --remote <mode>         remote | hybrid | onsite. Filter by workplace type.
  --page <n>              1-indexed page (10 results/page). Default 1.
  --limit, -n <n>         Cap results emitted (client-side).
  --format <fmt>          json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search -q "data engineer" -l "Bogotá, Colombia" --jobage 30 --format table
  bun run src/cli.ts search -q "product manager" -l "Berlin, Germany" --remote remote --format table
  bun run src/cli.ts search -q "software engineer" -l "Remote" --format table
  bun run src/cli.ts detail 4300011451 --format plain

Personal use only — uses LinkedIn's public pages; keep volume low (LinkedIn ToS).
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv, undefined, true)
  const cmd = (flags._ as string[])[0]

  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }

  if (cmd === "search") {
    const location = typeof flags.location === "string" ? flags.location : undefined
    if (!location) {
      process.stderr.write(
        JSON.stringify({
          error: 'the --location/-l flag is required (e.g. -l "Bogotá, Colombia", -l "Berlin, Germany", or -l "Remote")',
          code: "NO_LOCATION",
        }) + "\n",
      )
      return 1
    }
    const fmt = (flags.format as string) || "json"

    if (flags.jobage !== undefined && flags["jobage-minutes"] !== undefined) {
      process.stderr.write(JSON.stringify({ error: "--jobage and --jobage-minutes are mutually exclusive", code: "BAD_ARG" }) + "\n")
      return 1
    }
    if (flags.jobage !== undefined) {
      const v = parseIntFlag("jobage", flags.jobage)
      if (v === null) return 1
      flags.jobage = String(v)
    }
    if (flags["jobage-minutes"] !== undefined) {
      const v = parseIntFlag("jobage-minutes", flags["jobage-minutes"])
      if (v === null || v <= 0) return 1
      flags["jobage-minutes"] = String(v)
    }
    if (flags.page !== undefined) {
      const v = parseIntFlag("page", flags.page)
      if (v === null) return 1
      flags.page = String(v)
    }
    if (flags.limit !== undefined) {
      const v = parseIntFlag("limit", flags.limit)
      if (v === null) return 1
      flags.limit = String(v)
    }

    if (flags.remote !== undefined && (typeof flags.remote !== "string" || !workTypeFlag(flags.remote))) {
      process.stderr.write(JSON.stringify({ error: "--remote must be remote, hybrid, or onsite", code: "BAD_ARG" }) + "\n")
      return 1
    }

    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      location,
      jobage: flags.jobage ? Number.parseInt(flags.jobage as string, 10) : flags["jobage-minutes"] ? undefined : 9999,
      jobage_minutes: flags["jobage-minutes"] ? Number.parseInt(flags["jobage-minutes"] as string, 10) : undefined,
      remote: typeof flags.remote === "string" ? flags.remote : undefined,
      page: flags.page ? Math.max(1, Number.parseInt(flags.page as string, 10)) : 1,
      limit: flags.limit ? Number.parseInt(flags.limit as string, 10) : undefined,
      format: (["json", "table", "plain"].includes(fmt) ? fmt : "json") as SearchOpts["format"],
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    const opts = detailOptions(flags, "detail requires an <id|url>")
    return opts ? runDetail(opts) : 1
  }

  process.stderr.write(JSON.stringify({ error: `Unknown command "${cmd}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) process.exit(await main())
