---
name: glassdoor-search
description: >
  Use this skill to search public Glassdoor job listings or retrieve a specific
  Glassdoor posting for any role and location. Trigger phrases: Glassdoor jobs,
  search Glassdoor, Glassdoor job search, find jobs on Glassdoor, or look up a
  Glassdoor posting.
license: MIT
compatibility: Bun runtime with network access to Glassdoor's public pages.
---

# Glassdoor Search Skill

Search public Glassdoor job pages without credentials or an API key. The CLI is
written in TypeScript, runs with Bun, and has no runtime dependencies. It reads
the public HTML and embedded page data, then normalizes listings into the same
job-result shape used by the other portal skills in this repository.

## Personal use only

**Personal-use-only warning:** Glassdoor's terms and site controls apply to
automated access. Keep requests low-volume, do not use this skill commercially
or for bulk collection, and use it only at your own responsibility. This skill
does not sign in, submit applications, or access private data.

## Commands

### Search job listings

```bash
bun run .opencode/skills/glassdoor-search/cli/src/cli.ts search --location "<place>" [flags]
```

Flags:

- `--location <text>` / `-l <text>` - **required** Glassdoor location, such as
  `Bogota, Colombia`, `Berlin, Germany`, or `Remote`.
- `--query <text>` / `-q <text>` - keywords for the title, skills, or company.
- `--jobage <days>` - keep listings posted within the last N days.
- `--remote <mode>` - `remote`, `hybrid`, or `onsite`.
- `--page <n>` - 1-indexed Glassdoor results page. Default: `1`.
- `--limit <n>` / `-n <n>` - maximum number of emitted results.
- `--format json|table|plain` - default: `json`.

### Fetch a full listing

```bash
bun run .opencode/skills/glassdoor-search/cli/src/cli.ts detail <id|url> [--format json|table|plain]
```

The `id` is emitted by `search`. A full Glassdoor job URL is also accepted.

## Output contract

JSON search output is:

```json
{
  "meta": { "count": 1, "total": 1, "page": 1 },
  "results": [
    {
      "id": "123456789",
      "title": "Software Engineer",
      "company": "Example Co",
      "location": "Remote",
      "date": "3d",
      "url": "https://www.glassdoor.com/job-listing/example-JV_IC...",
      "salary": "$80K - $120K",
      "remote": "remote",
      "description": null
    }
  ]
}
```

`detail` returns the same common job fields plus `applyUrl`, `employmentType`,
`seniority`, `skills`, and the full description when those values are public.
Missing values are `null`; `skills` is always an array. Errors are one JSON
object per line on **stderr**, for example `{ "error": "...", "code": "BAD_ARG" }`,
and the process exits with status `1`.

## Configuration

The public base URL defaults to `https://www.glassdoor.com`. Set
`GLASSDOOR_BASE_URL` to use another HTTPS Glassdoor locale:

```bash
GLASSDOOR_BASE_URL=https://www.glassdoor.co.uk \
  bun run .opencode/skills/glassdoor-search/cli/src/cli.ts search -q "data engineer" -l "London" --limit 10
```

The client uses the platform `fetch` API over the configured HTTPS URL and
retries transient `429` and `5xx` responses with exponential backoff. It does
not require authentication or accept credentials embedded in the URL.
