#!/usr/bin/env bun
import { loadState, matchesFilters, type Fit, type JobStatus } from "./state.js"
import { toExportRow, writeWorkbook } from "./xlsx.js"

interface Flags {
  _: string[]
  [key: string]: string | boolean | string[]
}

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith("-")) {
      flags._.push(arg)
      continue
    }
    const key = arg.replace(/^-+/, "")
    const next = argv[i + 1]
    if (next && !next.startsWith("-")) {
      flags[key] = next
      i++
    } else flags[key] = true
  }
  return flags
}

function listFlag(flags: Flags, name: string): string[] | undefined {
  const value = flags[name]
  if (value === undefined || value === true) return undefined
  return String(value).split(",").map((part) => part.trim()).filter(Boolean)
}

function validList<T extends string>(values: string[] | undefined, allowed: readonly T[], name: string): T[] | undefined {
  if (!values) return undefined
  const invalid = values.find((value) => !allowed.includes(value as T))
  if (invalid) throw new Error(`--${name} contains unsupported value "${invalid}"`)
  return values as T[]
}

function defaultOutput(): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")
  return `job_scraper/exports/jobs_${stamp}.xlsx`
}

const HELP = `job-scraper-cli — export accumulated job history

USAGE
  bun run .opencode/skills/job-scraper/cli/src/cli.ts export [flags]

FLAGS
  --state <path>           State file (default job_scraper/seen_jobs.json).
  --out <path>             XLSX output path (default job_scraper/exports/...).
  --fit high,medium,low    Optional fit filter.
  --status new,evaluated   Optional status filter.
  --source linkedin-search Optional portal filter.
  --since YYYY-MM-DD       Include jobs first seen on or after this date.
`

async function exportJobs(flags: Flags): Promise<number> {
  try {
    if (flags._.length > 1) throw new Error(`unexpected argument "${flags._[1]}"`)
    const fit = validList(listFlag(flags, "fit"), ["high", "medium", "low"] as const, "fit")
    const status = validList(listFlag(flags, "status"), ["new", "skipped", "evaluated", "ranked", "expired"] as const, "status")
    const source = listFlag(flags, "source")
    const since = typeof flags.since === "string" ? flags.since : undefined
    if (since) {
      const parsedSince = Date.parse(`${since}T00:00:00Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(parsedSince) || new Date(parsedSince).toISOString().slice(0, 10) !== since) {
        throw new Error("--since must be a valid date in YYYY-MM-DD format")
      }
    }
    const state = await loadState(typeof flags.state === "string" ? flags.state : undefined)
    const rows = Object.values(state.seen)
      .filter((job) => matchesFilters(job, { fit: fit as Fit[] | undefined, status: status as JobStatus[] | undefined, source, since }))
      .map(toExportRow)
    const output = typeof flags.out === "string" ? flags.out : defaultOutput()
    await writeWorkbook(output, rows)
    process.stdout.write(`Exported ${rows.length} jobs to ${output}\n`)
    return 0
  } catch (error) {
    process.stderr.write(JSON.stringify({ error: error instanceof Error ? error.message : String(error), code: "EXPORT_FAILED" }) + "\n")
    return 1
  }
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv)
  const command = flags._[0]
  if (!command || flags.help || flags.h) {
    process.stdout.write(HELP)
    return command ? 0 : 1
  }
  if (command === "export") return exportJobs(flags)
  process.stderr.write(JSON.stringify({ error: `Unknown command "${command}"`, code: "BAD_CMD" }) + "\n")
  return 1
}

if (import.meta.main) main().then((code) => process.exit(code))
