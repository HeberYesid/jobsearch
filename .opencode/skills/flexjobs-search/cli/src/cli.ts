#!/usr/bin/env bun
import { runDetail } from "./commands/detail.js"
import { runSearch, type SearchOpts } from "./commands/search.js"

import { parseLocationFlags as parseFlags, searchNumbers } from "../../../../../tools/portal-runtime.js"
export { parseFlags }
export type { Flags } from "../../../../../tools/portal-runtime.js"

const HELP = `flexjobs-cli — search public FlexJobs listings

USAGE
  bun run src/cli.ts search [flags]
  bun run src/cli.ts detail <url> [--format json|plain]

FLAGS
  --query, -q <text>       Keywords.
  --location, -l <text>    Location.
  --jobage <days>           Best-effort posted-date filter.
  --page <n>                Page number (default 1).
  --limit, -n <n>           Maximum results.
  --format json|table|plain
`

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  const command = flags._[0]
  if (!command || flags.help || flags.h) {
    process.stdout.write(HELP)
    return command ? 0 : 1
  }
  if (command === "search") {
    const numbers = searchNumbers(flags)
    if (!numbers) return 1
    const format = typeof flags.format === "string" && ["json", "table", "plain"].includes(flags.format) ? flags.format as SearchOpts["format"] : "json"
    return runSearch({
      query: typeof flags.query === "string" ? flags.query : undefined,
      location: typeof flags.location === "string" ? flags.location : undefined,
      ...numbers,
      format,
    })
  }
  if (command === "detail") {
    const id = flags._[1]
    if (!id) {
      process.stderr.write(JSON.stringify({ error: "detail requires a URL", code: "NO_ID" }) + "\n")
      return 1
    }
    return runDetail({ id, format: flags.format === "plain" ? "plain" : "json" })
  }
  process.stderr.write(JSON.stringify({ error: `Unknown command "${command}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) process.exit(await main())
