## Context

`jobsearch` is an OpenCode framework with one skill per portal and a shared JSON search contract. `job_finder` is a Python/JobSpy monolith that overlaps with five existing skills, has no persistent model, and emits timestamped Excel files. The integration must preserve the stronger `jobsearch` workflow while porting only the missing sources and useful output behavior.

## Goals / Non-Goals

**Goals:**

- Maintain one OpenCode/Bun workflow from profile setup through application generation.
- Add experimental, low-volume Bun adapters for Indeed and Glassdoor without Python.
- Add a Google ATS search skill that preserves the external ATS URL.
- Complete FlexJobs as a public-listing-only adapter.
- Store enough normalized data for a useful accumulated export and future application review.
- Keep every portal failure isolated and visible instead of aborting the complete search.

**Non-Goals:**

- Porting `job_finder/main.py`, `custom_scrapers.py`, JobSpy, pandas, openpyxl, colorama, or its virtual environment.
- Authenticated access, login automation, CAPTCHA bypass, bulk collection, or commercial scraping.
- Importing the old `job_finder` Excel history.
- Replacing the existing portal implementations that already satisfy the common contract.

## Decisions

### 1. Jobsearch remains the product boundary

New behavior lives under `jobsearch`. The sibling `job_finder` directory remains untouched and serves only as a reference for the Google ATS query idea and FlexJobs selectors.

### 2. One contract, optional fields

Every portal CLI continues to emit `{ meta, results }` for search, a flat object for detail, and JSON errors on stderr. The minimum result fields remain `id`, `title`, `company`, `location`, `date`, and `url`. Optional fields such as `description`, `salary`, `workMode`, `tags`, `applyUrl`, `source`, and `rawUrl` are additive.

### 3. Portal adapters are isolated

Indeed and Glassdoor use public HTML/embedded JSON parsing with short timeouts, retries for 429/5xx, and tolerant fallbacks. Google ATS uses a public search result page and only emits links whose destinations are recognized ATS domains. FlexJobs uses public listing markup and never attempts authentication. No adapter disables TLS verification.

### 4. Enriched state is additive

The `seen_jobs.json` entry keeps the existing `title`, `company`, `url`, `first_seen`, `fit`, and `status` fields. New fields are optional so existing state remains readable. The orchestrator normalizes URLs, deduplicates repeated URLs, and records all observed portal names in `sources` when the same posting appears more than once.

### 5. Export is a separate command

`/scrape` updates state and presents matches. `/export-jobs` reads the accumulated state and writes `job_scraper/exports/jobs_<timestamp>.xlsx`. The exporter is isolated in its own Bun package and uses a JavaScript XLSX writer; no Python dependency is introduced. The stable worksheet columns are English and include identity, source, fit/status, dates, location, modality, salary, application URL, tags, and description.

### 6. Profile defaults plus explicit overrides

The profile remains the normal source of query categories, locations, recency, modality, and portal preferences. `/scrape` may override those values for one run with `--query`, `--location`, `--jobage`, `--remote`, `--portal`, and `--exclude`. Portal-specific flags remain documented in each `SKILL.md`; the orchestration skill translates the common overrides instead of hardcoding parser details.

### 7. Verification without live scraping

Parser tests use committed HTML/JSON fixtures and mock `fetch`. CI typechecks every portal CLI, runs the new offline tests, runs the existing lint/security guards, and validates the OpenSpec change. Live portal behavior remains best-effort and is not a CI dependency.

## Data Shape

An enriched seen entry may look like:

```json
{
  "title": "Senior Backend Engineer",
  "company": "Example Co",
  "url": "https://example.com/jobs/123",
  "first_seen": "2026-08-04",
  "fit": "high",
  "status": "new",
  "sources": ["indeed-search", "google-ats-search"],
  "description": "...",
  "location": "Remote",
  "work_mode": "remote",
  "salary": "$100,000–$130,000",
  "apply_url": "https://example.com/apply/123",
  "tags": ["TypeScript", "Bun"],
  "posted_at": "2026-08-03"
}
```

## Risks / Trade-offs

- Indeed and Glassdoor may change markup or block automated requests. The adapters are explicitly experimental, use low limits, and fail independently so WebSearch fallback can still run.
- Google result pages are dynamic and may return no usable ATS links. The parser records only actual external links and never fabricates job details.
- The XLSX dependency adds runtime weight only to the export command, not to portal CLIs.
- Existing legacy state may lack the new fields. Export handles missing values as blank cells and never rewrites unknown fields away.
