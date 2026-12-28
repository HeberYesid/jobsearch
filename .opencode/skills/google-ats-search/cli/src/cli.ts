#!/usr/bin/env bun
import { runDetail } from "./commands/detail.js"
import { runSearch } from "./commands/search.js"
import type { AtsSource } from "./helpers.js"

import { parseLocationFlags as parseFlags, runPortal, searchNumbers } from "../../../../../tools/portal-runtime.js"
export { parseFlags }
export type { Flags } from "../../../../../tools/portal-runtime.js"

const HELP = `google-ats-cli — search public ATS postings through Google

USAGE
  bun run src/cli.ts search --query <text> [flags]
  bun run src/cli.ts detail <ats-url> [--format json|plain]

FLAGS
  --query, -q <text>       Required keywords.
  --location, -l <text>    Optional location phrase.
  --source <names>         greenhouse,lever,workable,ashby (comma-separated).
  --jobage <days>          Best-effort posted-date filter.
  --page <n>               Google result page (default 1).
  --limit, -n <n>          Maximum results.
  --format json|table|plain
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  return runPortal(flags, HELP, "detail requires an ATS URL", runDetail, (format) => {
    if (typeof flags.query !== "string" || !flags.query.trim()) {
      process.stderr.write(JSON.stringify({ error: "search requires --query", code: "NO_QUERY" }) + "\n")
      return 1
    }
    const sources = typeof flags.source === "string" ? flags.source.split(",").map((value) => value.trim()).filter(Boolean) as AtsSource[] : []
    const valid = new Set(["greenhouse", "lever", "workable", "ashby"])
    if (sources.some((source) => !valid.has(source))) {
      process.stderr.write(JSON.stringify({ error: "--source contains an unsupported ATS", code: "BAD_ARG" }) + "\n")
      return 1
    }
    const numbers = searchNumbers(flags)
    if (!numbers) return 1
    return runSearch({
      query: flags.query,
      location: typeof flags.location === "string" ? flags.location : undefined,
      ...numbers,
      sources,
      format,
    })
  })
}

if (import.meta.main) process.exit(await main())
