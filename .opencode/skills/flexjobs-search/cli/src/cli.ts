#!/usr/bin/env bun
import { runDetail } from "./commands/detail.js"
import { runSearch } from "./commands/search.js"

import { parseLocationFlags as parseFlags, runPortal, searchNumbers } from "../../../../../tools/portal-runtime.js"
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
  return runPortal(flags, HELP, "detail requires a URL", runDetail, (format) => {
    const numbers = searchNumbers(flags)
    if (!numbers) return 1
    return runSearch({
      query: typeof flags.query === "string" ? flags.query : undefined,
      location: typeof flags.location === "string" ? flags.location : undefined,
      ...numbers,
      format,
    })
  })
}

if (import.meta.main) process.exit(await main())
