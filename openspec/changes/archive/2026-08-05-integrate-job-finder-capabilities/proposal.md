## Why

`jobsearch` already provides the stronger candidate-profile, fit-evaluation, application, and ATS workflow, while `job_finder` covers additional job sources and Excel-oriented results. The useful capabilities should converge into one maintained OpenCode/Bun workflow instead of keeping two incompatible implementations.

## What Changes

- Add native Bun scraper skills for Indeed, Glassdoor, Google ATS results, and FlexJobs.
- Keep the existing LinkedIn, freehire, Arc, GetOnBoard, RemoteOK, and Remotive skills as the maintained implementations for their portals.
- Complete the currently empty `flexjobs-search` skill using public listing markup only.
- Enrich `job_scraper/seen_jobs.json` with source, detail, salary, modality, tags, and application metadata while preserving legacy fields.
- Allow `/scrape` to use profile defaults with one-off query, location, recency, modality, and portal overrides.
- Add an on-demand `/export-jobs` command that writes the accumulated normalized history to a real `.xlsx` file with English column names.
- Add parser fixtures, CLI tests, typechecks, documentation, OpenSpec requirements, and CI coverage for the new capabilities.
- Do not import the legacy Python runtime, JobSpy, virtual environment, cache files, or historical `job_finder/ofertas_*.xlsx` files.

## Capabilities

### New Capabilities

- `data-export`: On-demand XLSX export of the accumulated normalized job history.

### Modified Capabilities

- `job-search`: Add four portal integrations, enriched persistence, cross-portal deduplication metadata, and profile-plus-override search execution.
- `ci-pipeline`: Typecheck all installed CLIs and run offline tests for the supported portal and scraper utility packages.

## Impact

- Affected code: `.opencode/skills/*-search/`, `.opencode/skills/job-scraper/`, `.opencode/commands/scrape.md`, new `.opencode/commands/export-jobs.md`, CI, README, and OpenSpec files.
- Dependencies: no Python or JobSpy; scraper CLIs remain dependency-free at runtime. The exporter uses one isolated JavaScript XLSX dependency.
- External services: public job pages and search results only, with low-volume personal-use warnings and graceful failure when a portal blocks access.
- State: `job_scraper/seen_jobs.json` remains gitignored; export files are written under the ignored `job_scraper/exports/` directory.
