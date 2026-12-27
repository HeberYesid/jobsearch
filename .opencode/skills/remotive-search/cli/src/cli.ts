#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { API_BASE_URL } from "./helpers.js"

import { detailOptions, parseFlags, parseIntFlag } from "../../../../../tools/portal-runtime.js"

const HELP = `remotive-cli — search remote jobs via the Remotive public API

USAGE
  bun run src/cli.ts search [flags]
  bun run src/cli.ts detail <id> [--format json|plain]

SEARCH FLAGS
  --query, -q <text>      Keywords (title, company). Client-side filter; optional.
  --jobage <days>         Posted within N days (client-side date filter).
  --limit, -n <n>         Cap total results emitted (client-side).
  --category <name>       Remotive category slug. Default: software-dev.
  --format <fmt>          json (default) | table | plain.

DETAIL
  <id>                    Numeric job ID from a search result.

EXAMPLES
  bun run src/cli.ts search --limit 10 --format table
  bun run src/cli.ts search -q "react" --jobage 7 --format table
  bun run src/cli.ts search --category customer-support --format table
  bun run src/cli.ts detail 1234567 --format plain

Source: ${API_BASE_URL} — public API, no auth, attribution required.
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  const cmd = (flags._ as string[])[0]

  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }

  if (cmd === "search") {
    const fmt = (flags.format as string) || "json"

    for (const name of ["jobage", "limit"] as const) {
      if (flags[name] !== undefined) {
        const v = parseIntFlag(name, flags[name])
        if (v === null) return 1
        flags[name] = String(v)
      }
    }

    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      jobage: flags.jobage ? Number.parseInt(flags.jobage as string, 10) : undefined,
      limit: flags.limit ? Math.max(1, Number.parseInt(flags.limit as string, 10)) : undefined,
      format: (["json", "table", "plain"].includes(fmt) ? fmt : "json") as SearchOpts["format"],
      category: typeof flags.category === "string" ? flags.category : undefined,
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    const opts = detailOptions(flags, "detail requires a <id>")
    return opts ? runDetail(opts) : 1
  }

  process.stderr.write(JSON.stringify({ error: `Unknown command "${cmd}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) process.exit(await main())
