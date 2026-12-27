#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"

import { detailOptions, parseFlags, parseIntFlag } from "../../../../../tools/portal-runtime.js"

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
  const cmd = (flags._ as string[])[0]

  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }

  if (cmd === "search") {
    const fmt = (flags.format as string) || "json"

    if (flags.jobage !== undefined) {
      const v = parseIntFlag("jobage", flags.jobage)
      if (v === null) return 1
      flags.jobage = String(v)
    }
    if (flags.limit !== undefined) {
      const v = parseIntFlag("limit", flags.limit)
      if (v === null) return 1
      flags.limit = String(v)
    }

    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      jobage: flags.jobage ? Number.parseInt(flags.jobage as string, 10) : undefined,
      skill: typeof flags.skill === "string" ? flags.skill : undefined,
      limit: flags.limit ? Number.parseInt(flags.limit as string, 10) : undefined,
      format: (["json", "table", "plain"].includes(fmt) ? fmt : "json") as SearchOpts["format"],
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    const opts = detailOptions(flags, "detail requires an <id>")
    return opts ? runDetail(opts) : 1
  }

  process.stderr.write(JSON.stringify({ error: `Unknown command "${cmd}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) process.exit(await main())
