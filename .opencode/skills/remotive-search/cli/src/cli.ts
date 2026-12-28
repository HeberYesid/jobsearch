#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { API_BASE_URL } from "./helpers.js"

import { runPortal, parseFlags, searchLimits } from "../../../../../tools/portal-runtime.js"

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
  return runPortal(flags, HELP, "detail requires a <id>", runDetail, (format) => {
    const limits = searchLimits(flags)
    if (!limits) return 1
    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      jobage: limits.jobage,
      limit: limits.limit === undefined ? undefined : Math.max(1, limits.limit),
      format,
      category: typeof flags.category === "string" ? flags.category : undefined,
    }
    return runSearch(opts)
  })
}

if (import.meta.main) process.exit(await main())
