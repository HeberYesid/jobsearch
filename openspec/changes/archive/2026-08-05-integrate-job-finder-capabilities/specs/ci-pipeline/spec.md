## MODIFIED Requirements

### Requirement: CLI typecheck
The CI pipeline SHALL include a matrix job that runs `bun install` and `bun run typecheck` for every installed CLI package: `linkedin-search`, `freehire-search`, `arc-search`, `getonboard-search`, `remoteok-search`, `remotive-search`, `indeed-search`, `glassdoor-search`, `google-ats-search`, `flexjobs-search`, and `job-scraper`. The job SHALL NOT perform live portal scraping.

#### Scenario: All installed CLIs typecheck
- **WHEN** the typecheck matrix runs
- **THEN** every listed CLI passes `bun run typecheck` with exit code 0

#### Scenario: CLI typecheck fails
- **WHEN** any listed CLI has a TypeScript type error
- **THEN** its matrix entry fails and the error is reported

## ADDED Requirements

### Requirement: Offline CLI tests
The CI pipeline SHALL run `bun test` for the portal CLIs and scraper utility package that contain committed offline fixtures: `linkedin-search`, `freehire-search`, `indeed-search`, `glassdoor-search`, `google-ats-search`, `flexjobs-search`, and `job-scraper`. Tests SHALL mock network access and SHALL NOT require live portal responses.

#### Scenario: Offline tests pass
- **WHEN** the test matrix runs against the committed fixtures
- **THEN** every listed package exits successfully without contacting a portal

### Requirement: Dependency audit
The CI pipeline SHALL audit the exporter package dependencies with `bun audit` so known high-severity vulnerabilities in the XLSX writer cannot be introduced unnoticed.

#### Scenario: Exporter dependencies are clean
- **WHEN** the dependency-audit job runs after `bun install`
- **THEN** `bun audit` exits successfully
