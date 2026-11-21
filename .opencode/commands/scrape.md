---
description: >
  Search job portals for postings matching your profile. Deduplicates across
  runs and presents matches ranked by quick-fit. Accepts optional focus area
  or "broad" to run all search categories.
---

Search for job postings matching your profile. This is step 2 of the workflow (/setup → /scrape → /apply).

Load the `job-scraper` skill for the orchestration workflow.

## Personal workspace route (current initiative)

Use the running loopback service, never a separate database writer or the legacy
network commands below. From the repository root:

```powershell
bun app/src/cli.ts search backend
```

The default port is 3210 (`JOBSEARCH_PORT` may select another local port).
If unavailable, report that the candidate must start `app/` and stop acquisition;
do not fall back to direct CLI scraping or browser/session scraping.
Remotive, RemoteOK and We Work Remotely are admitted feeds. LinkedIn and Indeed
are conditional public-page adapters: select them explicitly, provide a
location, and pass the app's low-volume opt-in confirmation. Shared cache,
per-attempt budgets and source outcomes belong to the server. Return the actual
run ID and source outcomes. New records are `not_evaluated`; a title/snippet
cannot assign a fit tier. Review requirements through the app before recommending.

The remaining workflow is historical compatibility reference and is not the
execution path for this initiative. Installed legacy portals are not implicitly
admitted or enabled by discovery. Tracker rows do not prove completed submission.

## Arguments

- `$ARGUMENTS` is optional. If provided, it can be:
  - A focus area: `/scrape data science` — prioritizes queries from that category in `profile/search-queries.md`
  - "broad": `/scrape broad` — runs all query categories instead of just the top 3
  - Common overrides: `/scrape --query "Bun developer" --location "Remote" --jobage 7 --remote remote`
  - Portal selection: `/scrape --portal linkedin-search,indeed-search --exclude glassdoor-search`

## Prerequisites

1. The user must have run `/setup` first — `/scrape` reads `profile/search-queries.md` for the search strategy. If the file is missing, prompt the user to run `/setup`.
2. `bun` must be installed for CLI-based search. If `bun --version` fails, the scraper falls back to WebSearch (noted in the output).

## Execution

Follow the job-scraper skill's 6-step workflow:

1. **Load state** — read `job_scraper/seen_jobs.json`, `job_search_tracker.csv` (if exists), and `profile/search-queries.md`
2. **Search** — discover installed portal CLIs via `.opencode/skills/*/SKILL.md`, run searches in parallel with `--format json`, fall back to WebSearch for gaps
3. **Fetch & parse** — for promising matches, fetch full detail via each portal's `detail` command or WebFetch; skip already-seen jobs
4. **Quick-fit assessment** — tag each job high/medium/low based on title+snippet vs core skills
5. **Deduplicate & store** — update `job_scraper/seen_jobs.json` with all fetched jobs
6. **Present results** — Markdown table sorted by fit (high first), with high-match highlights; offer handoff to `/apply`

## Portal Discovery

The scraper discovers installed portal skills by reading `SKILL.md` files under
`.opencode/skills/*/SKILL.md`. A skill is a portal only when it documents both
`search` and `detail`; orchestration, application, and OpenSpec skills are
ignored. Currently installed portal skills include:

- **linkedin-search** — public LinkedIn listings with location, recency, and workplace filters.
- **freehire-search** — tech-focused aggregator with region, country, seniority, category, and remote facets.
- **arc-search** — public Arc remote listings.
- **getonboard-search** — structured GetOnBoard API results for LatAm.
- **remoteok-search** — public remote listings and tags.
- **remotive-search** — public remote listings.
- **indeed-search** — experimental public Indeed listings.
- **glassdoor-search** — experimental public Glassdoor listings.
- **google-ats-search** — experimental Google results restricted to Greenhouse, Lever, Workable, and Ashby links.
- **flexjobs-search** — experimental public FlexJobs listings.

The list is informational. Discovery remains automatic, and a failed portal
never aborts the other searches.

Read each portal's `SKILL.md` for exact CLI invocation and supported flags. Do not guess flags — use the documented interface.

## Honesty Rules

- **Never fabricate** job postings. Only present jobs from actual search output.
- If a portal CLI fails, log the error and continue with other portals.
- If no new jobs are found, state "No new positions found" — do not re-present old results.
