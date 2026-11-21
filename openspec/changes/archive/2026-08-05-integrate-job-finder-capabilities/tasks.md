## 1. OpenSpec and shared behavior

- [x] 1.1 Create proposal, design, and delta specs for the integration.
- [x] 1.2 Add the enriched state contract and cross-portal deduplication behavior to the scraper documentation.

## 2. Portal skills

- [x] 2.1 Implement `indeed-search` with search/detail, retry handling, fixtures, tests, and personal-use documentation.
- [x] 2.2 Implement `glassdoor-search` with embedded JSON/HTML fallbacks, fixtures, tests, and personal-use documentation.
- [x] 2.3 Implement `google-ats-search` with ATS-domain filtering, external URL preservation, fixtures, tests, and documentation.
- [x] 2.4 Complete `flexjobs-search` using public listing markup, fixtures, tests, and documentation.

## 3. State, overrides, and export

- [x] 3.1 Add pure helpers for URL normalization, enriched state merging, and safe legacy-state handling.
- [x] 3.2 Add the `/scrape` override syntax and update the orchestration instructions.
- [x] 3.3 Add the XLSX exporter and `/export-jobs` command with accumulated-history filters.

## 4. Documentation and verification

- [x] 4.1 Update README, AGENTS, CONTRIBUTING, SETUP, job-search spec delta, and portal discovery documentation.
- [x] 4.2 Extend CI typecheck/test matrices and preserve security guard coverage.
- [x] 4.3 Run all new and existing tests, typechecks, lint/security guards, and OpenSpec validation.
- [x] 4.4 Run the code review and fix any findings before completion.
