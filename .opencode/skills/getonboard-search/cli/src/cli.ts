#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"

import { detailOptions, parseFlags, parseIntFlag } from "../../../../../tools/portal-runtime.js"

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
      jobage: flags.jobage ? Number.parseInt(flags.jobage as string, 10) : 9999,
      limit: flags.limit ? Math.max(1, Number.parseInt(flags.limit as string, 10)) : 25,
      format: (["json", "table", "plain"].includes(fmt) ? fmt : "json") as SearchOpts["format"],
      category: typeof flags.category === "string" ? flags.category : undefined,
      modality: typeof flags.modality === "string" ? flags.modality : undefined,
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    const opts = detailOptions(flags, "detail requires an <id> (job slug from search results)")
    return opts ? runDetail(opts) : 1
  }

  process.stderr.write(JSON.stringify({ error: `Unknown command "${cmd}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) process.exit(await main())
