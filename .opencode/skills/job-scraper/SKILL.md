---
name: job-scraper
description: >
  Finds new job postings matching your profile via installed portal-search CLIs
  (LinkedIn, freehire, Indeed, Glassdoor, Google ATS, FlexJobs, and any other
  documented portal skill). Deduplicates across runs. Triggers on: job scrape,
  find jobs, search jobs, new jobs, job search, scrape jobs, /scrape.
license: MIT
---

# Job Scraper

## Current personal-workspace execution path

For the initiative in `plans/001-personal-jobsearch-product-roadmap.md`, use
`bun app/src/cli.ts search backend` from the repository root. This CLI is a
loopback HTTP client of the existing local server; it never opens SQLite.
If the server is unavailable, report it and stop acquisition. Do not invoke
legacy network CLIs, logged-in browsers or fallback scraping to bypass policy.
The app's registry enables Remotive, RemoteOK and We Work Remotely by default.
LinkedIn and Indeed require explicit low-volume opt-in and a search location.
Cache and budgets count actual attempts across manual, assistant and scheduled calls.

Report each actual run/source outcome and original attribution links. Collected
records stay unassessed until reviewed requirements and valid profile evidence
support an E2 result. Do not treat legacy fit labels as current evaluations,
or ambiguous tracker rows as completed submissions. Do not overwrite legacy
files; use the app's previewed import path for reconciliation.

Sections below preserve the legacy workflow as reference, not permission or
the supported execution route for this initiative.

Searches job portals using the **installed portal-search CLIs** in
`.opencode/skills/` (plus WebSearch as a fallback), using queries from your
profile. It deduplicates against previously seen jobs and the application
tracker, and presents new matches with a quick fit assessment.

## Invocation

The user triggers this skill by saying things like:
- "Find new jobs"
- "Scrape for jobs"
- "Any new positions?"
- "/scrape"

Optional arguments:
- A focus area, e.g. "/scrape data science" or "/scrape backend"
- "broad" to run all search categories, e.g. "/scrape broad"
- `--query "Bun developer"` to replace the profile keywords for one run
- `--location "Remote"` or `-l "Remote"` to replace the profile geography
- `--jobage 7` to replace the recency window for one run
- `--remote remote|hybrid|onsite` to replace the workplace mode
- `--portal indeed-search,linkedin-search` to include only selected portals
- `--exclude glassdoor-search` to skip selected portals

Overrides never modify files under `profile/`.

## Execution Steps

### Step 0: Load State

1. Read `job_scraper/seen_jobs.json` (create if missing — start with `{"seen": {}}`).
2. Read `job_search_tracker.csv` if it exists, to extract already-applied companies+roles.
3. Read `profile/search-queries.md` for the search strategy. If this file does not exist, prompt the user to run `/setup` first and stop.

### Step 1: Search

Read `profile/search-queries.md` for the search strategy. By default, run the top 3 priority query categories. If the user said "broad", run all categories. If the user specified a focus area (e.g. "data science"), prioritize queries from that category.

**Use the installed CLI tools as the primary search mechanism.** Fall back to `WebSearch` only for portals that do not have a CLI skill, or if `bun` is unavailable on the system.

#### 1a. Check bun availability

```bash
bun --version
```

If this fails (bun not installed), skip to **1c (WebSearch fallback)** for all portals and note the fallback in the Step 5 output.

#### 1b. Run CLI tools (primary — run these in parallel where possible)

Discover all installed portal CLI skills by reading every portal `SKILL.md` found under `.opencode/skills/*/SKILL.md`. A file is a portal only when it documents a `search` CLI and a `detail` CLI; ignore orchestration, application, and OpenSpec skills. Each portal file documents its exact CLI flags and usage examples. **Use each portal's own documented interface — do not guess flags.** This approach automatically includes new portal skills without a registration list.

For each installed portal skill:

1. Read its `SKILL.md` to find the correct `bun run …` invocation and supported flags.
2. Translate the query terms from `search-queries.md` into that portal's flag format (e.g. `--query`, `--location`, `--region`, `--remote` — whatever the portal's SKILL.md specifies).
3. Apply one-run overrides when provided, otherwise use the profile values.
4. Scope to the last 14 days using the portal's supported recency flag (`--jobage`, etc. — as documented per portal).
5. Cap results to ~20 per call using the portal's limit flag.
6. Use `--format json` for machine-readable output.

Run all portal CLI calls in parallel where possible. Collect all `results` arrays into a single pool for Step 2, keeping each result tagged with its source portal skill (for Step 2 `detail` lookups).

If a CLI tool exits with a non-zero code, log the error message and continue — do not abort the whole search.

#### 1c. WebSearch fallback

Use `WebSearch` for:
- Portals listed in `search-queries.md` that do **not** have a corresponding directory under `.opencode/skills/`
- Any portal whose CLI fails at runtime
- When bun is unavailable (Step 1a failed)

Use the site-specific query strings from `search-queries.md` directly as WebSearch queries for these portals.

### Step 2: Fetch & Parse

For each promising result from Step 1:

**From CLI results:** Search output already includes title, company, location, date, and URL. For jobs worth a deeper look, fetch full detail with that portal's `detail` command (see its SKILL.md — do not guess flags) to extract **key requirements**, **application deadline**, and a brief description snippet.

**From WebSearch results:** Use `WebFetch` on the posting URL and extract the same fields manually.

For every candidate:
- Skip if the URL or company+title combo already exists in `seen_jobs.json`
- Skip if the company+role already appears in `job_search_tracker.csv`

### Step 3: Quick Fit Assessment

For each new job, do a rapid fit check (NOT the full evaluation from `04-job-evaluation.md` — just a quick signal):

- **High match**: Role directly involves your core skills
- **Medium match**: Role is adjacent to your experience
- **Low match**: Role requires significant skills you lack

### Step 4: Deduplicate & Store

1. Add ALL fetched jobs (new and skipped) to `seen_jobs.json` with structure:
```json
{
  "seen": {
    "<url_or_company_title_key>": {
      "title": "...",
      "company": "...",
      "url": "...",
      "first_seen": "YYYY-MM-DD",
      "fit": "high/medium/low",
      "status": "new/skipped/evaluated/ranked/expired",
      "source_portal": "linkedin-search",
      "sources": ["linkedin-search"],
      "description": "...",
      "location": "...",
      "work_mode": "remote",
      "salary": "...",
      "seniority": "...",
      "employment_type": "...",
      "tags": ["..."],
      "posted_at": "YYYY-MM-DD",
      "fetched_at": "YYYY-MM-DDTHH:mm:ssZ",
      "apply_url": "...",
      "raw_url": "..."
    }
  }
}
```

Use the normalized posting URL as the primary key after removing tracking
parameters and fragments. If the same URL arrives from another portal, keep one
entry and merge the portal names into `sources`. Preserve existing non-empty
detail fields when a later result omits them. Unknown values remain `null` or
empty; never infer or fabricate them.

Future commands (`/rank`, `/outcome`) extend this schema additively: ranked entries also carry `rank_score` (0–100), `rank_verdict` (fit band), and `rank_date`. Do not drop these fields when re-writing entries.

2. Only present jobs NOT already in the seen list or tracker.

### Step 5: Present Results

Present new jobs in a table sorted by fit (high first):

```
## New Job Matches — YYYY-MM-DD

Found X new positions (Y high, Z medium, W low match).

| # | Fit | Title | Company | Location | Deadline | URL |
|---|-----|-------|---------|----------|----------|-----|
| 1 | High | ... | ... | ... | ... | [Link](...) |

### High-Match Highlights
For each high-match job, add 2-3 bullet points:
- Why it matches your profile
- Key requirements to check
- Any red flags
```

If no new jobs are found, state "No new positions found."

After presenting, ask:
> "Want me to evaluate any of these in detail? Just give me the number(s)."

If the user picks a number, invoke the **job-application-assistant** skill workflow (fit evaluation first, then CV + cover letter if approved).

### Step 6: Update Tracker (Optional)

If the user decides to apply to any job, add a row to `job_search_tracker.csv`.

## Export

When the user asks to export results, load the `export-jobs` command. It runs:

```bash
bun run .opencode/skills/job-scraper/cli/src/cli.ts export
```

The command exports the accumulated history to a timestamped `.xlsx` file under
`job_scraper/exports/`. It supports `--fit`, `--status`, `--source`, `--since`,
`--out`, and `--state` filters and never changes scraper state.

## Important Rules

1. **Never fabricate job postings.** Only present jobs from actual CLI search/detail output or WebSearch/WebFetch results.
2. **Respect deduplication.** Always check `seen_jobs.json` AND `job_search_tracker.csv` before presenting.
3. **Focus on configured geographic area.** Skip jobs that require relocation or are clearly outside commute range (unless the user's `search-queries.md` explicitly includes remote/international).
4. **Only open positions.** Skip postings with expired deadlines or those marked as closed.
5. **Be efficient with detail fetches.** Don't run `detail` or WebFetch on every search hit — pre-filter by title/snippet, then fetch only promising matches.
6. **Parallel searches.** Run portal CLI searches in parallel; use WebSearch only for gaps the CLIs don't cover.
7. **Experimental sources.** Indeed, Glassdoor, Google ATS, and FlexJobs are best-effort public sources. Keep limits low, respect each skill's personal-use warning, and report failures instead of hiding them.
