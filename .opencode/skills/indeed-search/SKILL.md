---
name: indeed-search
description: >
  Use this skill whenever the user wants to search public Indeed job listings in
  a specified location, find openings by title or skill, or inspect a specific
  Indeed posting. It supports country, city, and remote searches without an
  account or API key. Trigger phrases: Indeed jobs, Indeed search, find jobs on
  Indeed, Indeed posting, or look up this Indeed job.
license: MIT
---

# Indeed Search Skill

Search live listings from Indeed's public job pages with a Bun/TypeScript CLI.
It uses only the platform `fetch` API and has no runtime dependencies, Python,
JobSpy, authentication, or TLS verification bypass.

## Personal use only

**Personal-use-only warning:**

This skill makes automated requests to Indeed public pages. Use it only for
low-volume personal research, do not use it commercially or for bulk collection,
and comply with Indeed's Terms of Service and applicable laws. Indeed can rate
limit or change its markup at any time.

## Commands

### Search job listings

```bash
bun run .opencode/skills/indeed-search/cli/src/cli.ts search --location "Remote" [flags]
```

Required and optional flags:

- `--location <text>` / `-l <text>` - required Indeed location, for example `Bogota, Colombia`, `Berlin, Germany`, or `Remote`.
- `--query <text>` / `-q <text>` - title, skill, or keyword query.
- `--jobage <days>` - ask Indeed for postings from the last N days.
- `--remote <mode>` - `remote`, `hybrid`, or `onsite`; remote is sent to Indeed and other modes are filtered when metadata is available.
- `--page <n>` - 1-indexed Indeed results page. Indeed currently returns about 10-15 cards per page; the CLI uses a 10-card offset.
- `--limit <n>` / `-n <n>` - client-side maximum, including `0`.
- `--format json|table|plain` - default `json`.

### Fetch a full posting

```bash
bun run .opencode/skills/indeed-search/cli/src/cli.ts detail <id|url> [--format json|plain]
```

`id` is the `jk` job key from search output. A full Indeed URL containing
`jk=...` is also accepted. Detail output includes the description when Indeed
publishes it, plus salary, work mode, employment type, tags, application URL,
and the canonical Indeed URL when available.

## Examples

```bash
# Backend roles in a city, posted during the last 30 days
bun run .opencode/skills/indeed-search/cli/src/cli.ts search -q "backend engineer" -l "Bogota, Colombia" --jobage 30 --format table

# Remote product roles
bun run .opencode/skills/indeed-search/cli/src/cli.ts search -q "product manager" -l "Remote" --remote remote --limit 10

# Inspect one posting
bun run .opencode/skills/indeed-search/cli/src/cli.ts detail "https://www.indeed.com/viewjob?jk=abc123" --format plain
```

## Output contract

JSON search output is:

```json
{
  "meta": { "count": 1, "total": 1, "page": 1 },
  "results": [
    {
      "id": "abc123",
      "title": "Example role",
      "company": "Example Co",
      "location": "Remote",
      "date": "2 days ago",
      "url": "https://www.indeed.com/viewjob?jk=abc123"
    }
  ]
}
```

Every result has `id`, `title`, `company`, `location`, `date`, and `url`.
Optional fields are additive. Detail JSON is one flat job object using the same
fields and adding `description`, `salary`, `workMode`, `tags`, `applyUrl`, and
`employmentType` where available. Missing values are `null` (or an empty tags
array in detail).

Errors are JSON objects written to stderr, for example
`{"error":"...","code":"SEARCH_FAILED"}`, and exit with status `1`.

## Source and configuration

The default source is the public HTTPS site `https://www.indeed.com`. Set
`INDEED_BASE_URL` to an HTTPS Indeed regional host when appropriate, such as
`https://uk.indeed.com`. The CLI never sends credentials and rejects non-HTTPS
base URLs. Requests retry 429 and 5xx responses with a short bounded backoff.
Tests use committed HTML fixtures and mocked fetch calls; they never require a
live Indeed request.
