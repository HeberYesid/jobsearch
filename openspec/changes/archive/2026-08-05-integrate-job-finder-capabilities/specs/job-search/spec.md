## ADDED Requirements

### Requirement: Additional portal CLIs
The system SHALL provide `indeed-search`, `glassdoor-search`, `google-ats-search`, and `flexjobs-search` CLIs under `.opencode/skills/`. Each SHALL support `search` and `detail`, emit the shared JSON contract, and run without Python or JobSpy.

#### Scenario: Portal search returns normalized results
- **WHEN** a new portal CLI receives a valid search request with `--format json`
- **THEN** stdout contains `{ "meta": { "count" }, "results": [...] }` and every result has `id`, `title`, `company`, `location`, `date`, and `url`

#### Scenario: One portal is unavailable
- **WHEN** a portal returns a non-success response, malformed markup, or a network error
- **THEN** that CLI writes a structured error to stderr and exits with code 1 without suppressing results from other portals

### Requirement: Experimental public-source handling
The Indeed, Glassdoor, Google ATS, and FlexJobs skills SHALL use public pages only, keep request limits low, avoid authentication and TLS verification bypasses, and carry a prominent personal-use-only warning.

#### Scenario: Blocked or changed markup
- **WHEN** a source blocks the request or its markup no longer contains recognizable postings
- **THEN** the CLI reports an explicit failure or zero results and never invents a posting

### Requirement: Enriched job state
The scraper SHALL preserve the existing seen-job fields and MAY add source, description, location, modality, salary, tags, posted date, application URL, raw URL, and observed source list fields.

#### Scenario: Same posting appears in multiple portals
- **WHEN** two results normalize to the same URL
- **THEN** the state contains one job entry and records both source portals without losing the first-seen date, fit, status, or detail fields

#### Scenario: Legacy state is loaded
- **WHEN** `seen_jobs.json` contains entries without enrichment fields
- **THEN** `/scrape` and `/export-jobs` read them successfully and represent missing values as empty or null output fields

### Requirement: Search overrides
The `/scrape` workflow SHALL use `profile/search-queries.md` by default and SHALL accept one-run overrides for query, location, job age, workplace mode, included portals, and excluded portals.

#### Scenario: One-off search
- **WHEN** the user runs `/scrape --query "Bun developer" --location "Remote" --jobage 7 --remote remote`
- **THEN** the workflow applies those values to the discovered portal CLIs without changing the profile files

#### Scenario: Portal selection
- **WHEN** the user supplies `--portal indeed,linkedin --exclude glassdoor`
- **THEN** only the selected, non-excluded portal skills are invoked and the selection is reported in the result summary

## MODIFIED Requirements

### Requirement: Scraper skill discovery
The job-scraper skill SHALL discover all installed portal CLIs by reading every portal `SKILL.md` under `.opencode/skills/*/SKILL.md`, including the four new integrations, and SHALL translate common search overrides using each skill's documented flags.

#### Scenario: New integrations are discovered
- **WHEN** the four new `SKILL.md` files are present
- **THEN** the next `/scrape` run considers them without adding a hardcoded registration list
