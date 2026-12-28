#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"

import { runPortal, parseFlags, searchLimits } from "../../../../../tools/portal-runtime.js"

const HELP = `getonboard-cli — search tech jobs in Latin America via GetOnBoard

USAGE
  bun run src/cli.ts search [flags]
  bun run src/cli.ts detail <id> [--format json|plain]

SEARCH FLAGS
  --query, -q <text>       Keywords (job title, skill, role). Omit for all recent.
  --jobage <days>          Posted within N days (client-side filter).
  --limit, -n <n>          Cap results emitted (client-side). Default 25.
  --format <fmt>           json (default) | table | plain.
  --category <name>        Filter by category (e.g. programming, data-science).
  --modality <mode>        remote | hybrid | onsite (client-side filter).

DETAIL
  <id>                     Job slug from search results or a full
                           https://www.getonbrd.com/jobs/<slug> URL.

EXAMPLES
  bun run src/cli.ts search -q "react" --modality remote --format table
  bun run src/cli.ts search -q "python" --category data-science --jobage 14 --format table
  bun run src/cli.ts search --limit 10 --format table
  bun run src/cli.ts detail full-stack-java-angularjs-3it-santiago-92fb --format plain

Public API at https://www.getonbrd.com/api/v0 — no authentication required.
Company names resolved from /companies/:id endpoint.
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  return runPortal(flags, HELP, "detail requires an <id> (job slug from search results)", runDetail, (format) => {
    const limits = searchLimits(flags)
    if (!limits) return 1
    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      jobage: limits.jobage ?? 9999,
      limit: limits.limit === undefined ? 25 : Math.max(1, limits.limit),
      format,
      category: typeof flags.category === "string" ? flags.category : undefined,
      modality: typeof flags.modality === "string" ? flags.modality : undefined,
    }
    return runSearch(opts)
  })
}

if (import.meta.main) process.exit(await main())
