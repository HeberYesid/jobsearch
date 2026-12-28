#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"

import { runPortal, parseFlags, searchLimits } from "../../../../../tools/portal-runtime.js"

const HELP = `remoteok-cli — search remote tech jobs via RemoteOK's public API

USAGE
  bun run src/cli.ts search [flags]
  bun run src/cli.ts detail <id> [--format json|plain]

SEARCH FLAGS
  --query, -q <text>    Keywords (matches title, company). Optional.
  --tag <name>          Filter by skill tag (e.g. react, go, rust). Repeatable.
  --jobage <days>       Posted within N days (client-side filter).
  --limit, -n <n>       Cap results emitted (client-side).
  --format <fmt>        json (default) | table | plain.

DETAIL
  <id>                  Numeric job ID from a search result.

EXAMPLES
  bun run src/cli.ts search -q "react" --format table
  bun run src/cli.ts search --tag go --limit 10 --format table
  bun run src/cli.ts search --jobage 7 --format table
  bun run src/cli.ts detail 123456 --format plain

RemoteOK exclusively lists remote jobs. No API key needed.
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv, "tag")
  return runPortal(flags, HELP, "detail requires an <id>", runDetail, (format) => {
    const limits = searchLimits(flags)
    if (!limits) return 1
    const tags = Array.isArray(flags.tag)
      ? (flags.tag as string[])
      : typeof flags.tag === "string"
        ? [flags.tag]
        : []

    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      tags,
      jobage: limits.jobage ?? 9999,
      limit: limits.limit,
      format,
    }
    return runSearch(opts)
  })
}

if (import.meta.main) process.exit(await main())
