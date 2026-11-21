# Local application verification - 2026-11-10

The current working tree was executed and inspected through Chromium
(agent-browser), the HTTP API, public services and the CLI. Pre-existing changes
were preserved. No commit, push, deployment or employer communication occurred.

## Corrections and regression evidence

1. **Schedule edits were overwritten during collection.** RED reproduced a
   disabled/edited schedule reverting to its old enabled state and frequency.
   Completion now applies only run results to the latest settings. Another RED
   reproduced a queued schedule executing after it was disabled. Its settings
   are now reloaded immediately before execution. Both tests pass.
2. **Document review could use an outdated posting.** RED showed a reviewer
   response accepted for preview after a posting update. Packet creation and
   preview now reject outdated source versions. The regression passes; a
   browser/API check returned `409 STALE_ARTIFACT` after a synthetic update.
3. **Accepted notes could not be reopened.** The browser reproduced notes
   becoming inaccessible after navigation; the HTTP regression initially
   returned 404. A read endpoint and vacancy disclosure now recover accepted
   review/interview notes after restart, retain version references and flag
   outdated sources. Browser and API checks pass. Text-node rendering is used.

Production changes are limited to `app/src/services/{schedules,documents,assistant-packets,workspace}.ts`,
`app/src/http/routes.ts` and `app/src/ui/client.ts`. Four tests were added in the
existing document, HTTP and schedule suites.

## Observed verification

| Check | Result |
| --- | --- |
| Full app suite with `JOBSEARCH_PDF_SMOKE=1` | 48 passed, 0 failed, 261 assertions, ten files |
| TypeScript and production build | Passed, including actual built HTML/JavaScript serving |
| Clean eligible-source snapshot | Frozen installs/types passed for app and all eleven CLI packages |
| Snapshot tests | App: 47 passed, 1 optional PDF skip; legacy CLI suites: 73 passed, 0 failed |
| Skill lint, security guards, source privacy check | Passed |
| Selected-page axe scans | Zero violations/incomplete checks: tools 37 passes, results 42, updated vacancy 40 |
| Mobile results layout | 390px viewport/document width; no horizontal overflow |
| Browser application errors | None observed in the exercised flows |

Initial sandboxed subprocess/build commands reported EPERM. The same actual
commands passed outside the sandbox; no application workaround or suppressed
diagnostic was introduced. The nine changed source/test files were reviewed
against the earlier private source snapshot.

## Flow coverage and limits

| Flow | Evidence |
| --- | --- |
| Startup, storage ownership, persistence, rollback | Integration/process tests; normal production readiness and CLI health observed |
| Profile versions, evidence, bilingual claims, contact opt-in | Automated tests; synthetic bilingual claim created through the web |
| Capture, details, unknown fields, safe text | Browser and automated tests |
| Requirement inventory, evidence, blockers, stale evaluations, overrides | Browser incomplete/reviewed comparison; automated scope/language/location cases |
| Assistant notes and interview packets | Automated envelope/acceptance tests; browser notes preview/acceptance/restart recovery/staleness |
| Typed requirement proposals | Automated evidence/envelope validation and pending-review acceptance |
| Document preview, save, approval, versioning | Browser and automated tests |
| Reviewer cycle | Browser packet -> response -> preview -> accepted version 2; stale posting rejection |
| PDF and extraction | Actual Lua/Xe synthetic CV/letter smoke; browser-created one-page CV rendered to PNG and visually inspected |
| Application events, corrections, next action, actual-submission invariant | Automated tests; browser preparation/next action; no real submission |
| Search, criteria, source attribution | Browser saved preset and one live query per admitted source: Remotive 1, RemoteOK 15 records; not recommendations |
| Failures, quotas, cache, cancellation | Automated network-boundary fixtures; no live load/blocking tests |
| Scheduling | Browser saved disabled six-hour QA schedule; fake-clock due/restart/coalescing/concurrency tests |
| Duplicate merge/unmerge | Automated identity/observation/application-history tests |
| Legacy JSON/CSV import | Automated tests; browser CSV preview/classification/commit |
| Backup and isolated restore | Browser and automated hash/evidence/artifact checks; active workspace never replaced |
| Outcomes, report/export paths | Browser two preparations/zero submissions; automated cohort/interview/document attribution and legacy XLSX |

Source policies were checked read-only before the bounded live query:
[Remotive API](https://github.com/remotive-com/remote-jobs-api) and
[RemoteOK feeds FAQ](https://remoteok.com/faq). No candidate profile, credentials
or documents were transmitted. Other sources remain outside the admitted
application search scope.

## Evidence and handoff

Private logs, QA data and screenshots are under ignored
`app/.scratch/qa-20261110/`. Screenshots include `notes-unavailable-before.png`,
`notes-restored-after.png`, `notes-stale-after.png`, `cv-pdf.png` and
`mobile-results.png`. The final source snapshot is
`app/.scratch/source-b6ef4408-7599-4f46-9e9e-d401f72f4d0e/`.

The normal production command is `cd app; bun run start`, serving
`http://127.0.0.1:3210/` with private data in `job_scraper/local/`, separate from
QA. No real profile claim was automatically approved/imported and no normal
schedule was enabled.

Candidate approval of real claims/documents, real relevance labels, actual
submissions/responses and a wall-clock six-hour scheduled run remain
unobserved. Synthetic tests do not complete those acceptance gates. Remote CI
and other operating systems were not executed.

Automatic approval review rejected running the unverified external
`modern-web-guidance@latest` package through npx. It was not executed;
read-only [MDN guidance on safe external text](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Safely_inserting_external_content_into_a_page)
was used instead. Application verification was unaffected.
