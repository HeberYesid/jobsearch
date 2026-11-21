---
name: google-ats-search
description: >
  Search public Google results for job postings hosted by Greenhouse, Lever,
  Workable, and Ashby, preserving the original ATS URL. Use for an additional
  best-effort source when normal job-board coverage is incomplete.
license: MIT
---

# Google ATS Search Skill

Searches public Google HTML results for job pages hosted on common applicant
tracking systems (ATS). It does not use Google Jobs APIs, authentication, or
browser automation. The CLI only emits results whose destination is a known ATS
domain and keeps the external posting URL for `/apply`.

## Personal use only

Google and the indexed ATS sites may restrict automated access. Use this skill
only for personal, low-volume searches. Do not use it for bulk collection,
commercial monitoring, login automation, CAPTCHA bypass, or authenticated
access. A blocked or changed response is reported as a failure; it is never
replaced with fabricated jobs.

## Commands

```bash
bun run .opencode/skills/google-ats-search/cli/src/cli.ts search \
  --query "backend engineer" --location "Remote" --limit 10 --format json

bun run .opencode/skills/google-ats-search/cli/src/cli.ts detail \
  "https://boards.greenhouse.io/example/jobs/123" --format plain
```

Search flags:

- `--query`, `-q`: required keywords.
- `--location`, `-l`: optional location phrase added to the query.
- `--jobage`: best-effort client-side date filter when Google exposes a date.
- `--source`: optional comma-separated `greenhouse`, `lever`, `workable`, or `ashby` filter.
- `--page`: Google result page number, one-indexed.
- `--limit`, `-n`: maximum emitted results.
- `--format`: `json` (default), `table`, or `plain`.

The search URL can be overridden for a test or compatible search endpoint with
`GOOGLE_SEARCH_URL`. No credentials are accepted.
