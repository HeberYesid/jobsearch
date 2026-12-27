#!/usr/bin/env bun
import { runSearch, type SearchOpts } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"

import { detailOptions, parseFlags, parseIntFlag } from "../../../../../tools/portal-runtime.js"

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

    const tags = Array.isArray(flags.tag)
      ? (flags.tag as string[])
      : typeof flags.tag === "string"
        ? [flags.tag]
        : []

    const opts: SearchOpts = {
      query: typeof flags.query === "string" ? flags.query : undefined,
      tags,
      jobage: flags.jobage ? Number.parseInt(flags.jobage as string, 10) : 9999,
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
