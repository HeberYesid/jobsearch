---
name: flexjobs-search
description: >
  Search public FlexJobs listing pages for flexible and remote job postings.
  Use as a best-effort supplemental source; private member content and login
  flows are not accessed.
license: MIT
---

# FlexJobs Search Skill

Reads public FlexJobs search listing markup and returns normalized job results.
Company names, dates, and descriptions are left blank when the public page does
not expose them. The CLI never guesses hidden member-only fields.

## Personal use only

FlexJobs may restrict automated access and some listing details require a paid
account. Use this skill only for personal, low-volume searches. Do not log in,
automate a member account, bypass access controls, or collect listings in bulk.
If the public page changes or blocks a request, the CLI reports a failure and
the `/scrape` workflow continues with other portals.

## Commands

```bash
bun run .opencode/skills/flexjobs-search/cli/src/cli.ts search \
  --query "software engineer" --location "Remote" --limit 10 --format json

bun run .opencode/skills/flexjobs-search/cli/src/cli.ts detail \
  "https://www.flexjobs.com/remote-jobs/example" --format plain
```

Search flags:

- `--query`, `-q`: keywords.
- `--location`, `-l`: optional location text.
- `--jobage`: best-effort client-side date filter.
- `--page`: one-indexed page number.
- `--limit`, `-n`: maximum emitted results.
- `--format`: `json` (default), `table`, or `plain`.

The public base URL can be overridden with `FLEXJOBS_BASE_URL` for a compatible
HTTPS endpoint. No credentials are accepted.
