---
description: Export the accumulated job history from job_scraper/seen_jobs.json to a real XLSX workbook with English columns.
---

Export the accumulated normalized job history. This command is on demand and
does not modify scraper state.

## Usage

Run:

```bash
bun run .opencode/skills/job-scraper/cli/src/cli.ts export [flags]
```

The default output is a timestamped file under `job_scraper/exports/`, which is
gitignored. The workbook contains English columns for title, company, location,
source, URLs, dates, fit, status, modality, salary, seniority, employment type,
tags, and description.

Optional flags:

- `--state <path>` — alternate state file; default `job_scraper/seen_jobs.json`.
- `--out <path>` — explicit `.xlsx` destination.
- `--fit high,medium,low` — export only selected fit values.
- `--status new,evaluated,ranked` — export only selected statuses.
- `--source linkedin-search,indeed-search` — export selected portals.
- `--since YYYY-MM-DD` — export jobs first seen on or after the date.

If the state file is missing, the command writes a valid header-only workbook.
If a portal failed to provide a field, the corresponding cell remains blank.
