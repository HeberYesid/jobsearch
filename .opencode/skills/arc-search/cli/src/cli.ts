#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"

import { runPortal, parseFlags, searchLimits } from "../../../../../tools/portal-runtime.js"

const HELP = `arc-cli — search remote developer jobs on Arc.dev

USAGE
  bun run src/cli.ts search [flags]
  bun run src/cli.ts detail <id> [--format json|plain]

SEARCH FLAGS
  --query, -q <text>   Keywords (job title, skill, role). Recommended.
  --jobage <days>      Posted within N days. Default: all.
  --skill <name>       Filter by skill tag (e.g. "React", "Python").
  --limit, -n <n>      Cap results emitted (client-side).
  --format <fmt>       json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search -q "react" --format table
  bun run src/cli.ts search -q "devops" --jobage 14 --format table
  bun run src/cli.ts search -q "senior engineer" --format json
  bun run src/cli.ts detail senior-ceph-rook-engineer-ft-emea --format plain

Personal use only — uses Arc's public pages; keep volume low (Arc ToS).
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  return runPortal(flags, HELP, "detail requires an <id>", runDetail, (format) => {
    const limits = searchLimits(flags)
    if (!limits) return 1
    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      jobage: limits.jobage,
      skill: typeof flags.skill === "string" ? flags.skill : undefined,
      limit: limits.limit,
      format,
    }
    return runSearch(opts)
  })
}

if (import.meta.main) process.exit(await main())
