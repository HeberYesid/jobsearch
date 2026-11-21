# data-export Specification

## Purpose
Provide an on-demand XLSX export of the accumulated normalized job history so
the candidate can review and filter search results outside OpenCode.
## Requirements
### Requirement: Accumulated XLSX export
The system SHALL provide an on-demand `/export-jobs` command that reads the accumulated `job_scraper/seen_jobs.json` state and writes a real `.xlsx` workbook under the ignored `job_scraper/exports/` directory.

#### Scenario: Export accumulated history
- **WHEN** the user runs `/export-jobs`
- **THEN** the command writes a timestamped `.xlsx` file containing one worksheet with stable English columns and one row for each known job

#### Scenario: Empty history
- **WHEN** the state has no seen jobs
- **THEN** the command still writes a valid workbook containing the header row and reports the output path

#### Scenario: Optional filters
- **WHEN** the user supplies fit, status, source, or date filters
- **THEN** only matching history entries are exported without modifying `seen_jobs.json`

### Requirement: Exported job fields
The worksheet SHALL include stable English columns for title, company, location, source, URL, application URL, posted date, first-seen date, fit, status, work mode, salary, seniority, employment type, tags, and description.

#### Scenario: Legacy entry export
- **WHEN** a history entry lacks one of the enriched fields
- **THEN** the corresponding cell is blank and the remaining fields are preserved
