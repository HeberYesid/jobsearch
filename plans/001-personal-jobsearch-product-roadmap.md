# Personal Job Search: Product Definition and Incremental Implementation Plan

Línea base de planificación (2026-11-10): HEAD `9b63939` más los cambios locales
de entonces. Las cifras y estados originales de esta línea base son históricos.
Para ejecutar la versión actual, sigue [SETUP.md](../SETUP.md#personal-local-workspace).

## 0. Start here: authority, current progress, and handoff rules

This is the single continuing plan for this initiative. Update this file when discoveries change requirements, scope, acceptance scenarios, architecture, or progress. Do not create a competing roadmap or mark a task complete from its description alone.

**Current authorization:** the candidate requested implementation and continuous updates to this plan on 2026-11-10. Local implementation and verification are authorized. Applications, employer contacts, persistent OS services, publishing, commits, pushes, PRs and deployment still require separate authorization.

**Current implementation status: IN PROGRESS — local E0–E6 implementation and acceptance.** Existing repository features predate this plan; they are not completed roadmap tasks. The host is in Default mode and exposes no Plan-mode switch. Public and private boundaries are tested through service methods and the loopback HTTP API described below. Real profile approval, candidate-selected evaluation labels, real document review and chosen schedule remain candidate-dependent acceptance gates.

| Workstream | Status | Evidence / next action |
| --- | --- | --- |
| Product interview | COMPLETE for planning | Candidate answers summarized in section 1; operational details remain explicitly unknown |
| Existing repository assessment | COMPLETE within stated limits | Working-tree inspection and local checks in sections 3 and 4 |
| Public portfolio / CV assessment | SOURCES RECONCILED, approval pending | Seven local profile files and supplied CV read; public-code observations remain limited to section 2; no real claim approved automatically |
| Architecture | IMPLEMENTED, under verification | Bun loopback service, owned SQLite, plain browser UI; no runtime package dependencies |
| E0 reproducibility foundation | COMPLETE locally | Latest QA snapshot: frozen installs/types for app + eleven CLIs, 47 app tests + 1 optional skip and 73 CLI tests pass; separate full app run including actual PDF: 48 pass; production build/asset smoke passes; remote Actions not run |
| E1 first useful local release | IN_PROGRESS — candidate acceptance | Local manual flow and isolated backup verification observed; seven existing profile sources and supplied CV reconciled read-only; real claims/wording approval pending |
| E2 explainable comparison | IN_PROGRESS | Comparison UI, typed assistant preview/acceptance, evidence freshness and overrides implemented; real labeled set pending |
| E3 permitted acquisition | Verificación en vivo histórica: dos fuentes | Se comprobó Remotive/Remote OK en esa ejecución. El [registro actual](../app/src/acquisition/registry.ts) también admite We Work Remotely y contempla LinkedIn e Indeed con autorización explícita. |
| E4 controlled application preparation | IN_PROGRESS — real draft acceptance | Text preview/diff, version-bound reviewer loop, safe CV/existing letter class, PDF/extraction/keyword/page checks and synthetic visual cycle verified; real candidate draft pending |
| E5 scheduled collection | IN_PROGRESS | Persistent opt-in scheduler and fake-clock/cache tests pass; user frequency unselected, real scheduled run pending |
| E6 interviews and measured improvement | IN_PROGRESS | Version-bound labels, interview notes/packets and honest cohort reports implemented; actual labeled pool/outcomes pending |
| Mercado: demanda e histórico mensual | Verificado localmente, 2026-11-29 | `JOBSEARCH_PDF_SMOKE=1 bun run test`: 99 pruebas aprobadas. Con fuentes simuladas, 1.021 vacantes sin duplicarse al repetir la carga; Python pasó de #12 a #8 y volvió a #12 sin desaparecer del histórico. En navegador se comprobó el recorrido del ranking a la frase del anuncio en escritorio y móvil. La prueba no mide la cobertura real de los portales. |
| Vacancy recency, Ashby watchlist and published contact | First delivery verified with fixtures, 2026-12-01 | See the [first delivery checkpoint](#first-delivery-checkpoint--2026-12-01). |

Agent operating rules:

- Read the live `AGENTS.md`, this entire plan, and the files for the selected delivery before editing.
- Do not use SDD or OpenSpec for this initiative. Existing `openspec/` content is historical reference, not a workflow to execute. The user's explicit no-SDD instruction overrides the old onboarding requirement.
- Use actual Plan mode before complex implementation when the host supports it. This planning conversation ran in Default mode; it did not activate Plan mode. If Plan mode is unavailable, disclose that and present a bounded implementation plan before complex edits; do not claim the mode was enabled.
- Preserve existing user changes. Never reset, clean, stash, overwrite, or stage unrelated work to obtain a clean baseline.
- Strict TDD applies to behavior changes: observe a relevant failing test, implement the smallest change, observe GREEN, then refactor with tests green. If the runner is unusable, pause affected implementation and report the actual error. Documentation readback is sufficient for documentation-only tasks.
- A completed checkbox requires the stated evidence. Record command, result, date, limitations, and reviewer when applicable. A passing mock is not a passing live integration.
- Keep technical source, tests, and developer documentation in English; use Spanish for the initial product UI and user-facing explanations, with English job/application content supported.
- Never widen permissions or disable approval/review controls. Preserve any mandatory approval choices in the active host.
- Commit only with separate authorization; use Conventional Commits without AI-attribution trailers. Push, PR, merge, and deployment each need their own authorization.
- Future branch prefix, when a branch is authorized: `codex/`.
- Store private operational evidence in ignored storage, not in this tracked plan. Record sanitized summaries here.

### 0.1 Drift and existing-work checks

Run from the repository root before implementation:

```powershell
git rev-parse --short HEAD
git status --short
git diff --name-only 9b63939..HEAD
git diff --name-only
git ls-files --others --exclude-standard
git check-ignore -v .opencode/skills/remotive-search/cli/package.json
```

The HEAD comparison alone is insufficient: several assessed components are untracked, and manifests are ignored. Compare the relevant current code with section 3 and inspect ignored manifests separately. Normal line-ending notices are not permission to normalize unrelated files.

At planning time, pre-existing modifications include CI, `.gitignore`, commands, portal skill documentation, `AGENTS.md`, onboarding, legacy specs, and `tools/security_guards.py`. Pre-existing untracked work includes `/export-jobs`, four portal directories, the job-scraper CLI, and historical specs. These belong to the user. Do not claim or commit them as new roadmap work.

## 1. Concrete problem, user, and constraints

### 1.1 Problem statement

The candidate needs to turn a backend-oriented student/project profile into a manageable stream of realistic internship and junior opportunities, understand why each opportunity does or does not fit, prepare defensible applications, and learn from actual outcomes. Today those steps are split between source documents, assistant instructions, individual scraper CLIs, and informal files. There is no single executable product that preserves the evidence and decisions across the full process.

The product should improve the quality and consistency of decisions and reduce repeated work. It cannot promise employment, interviews, complete internet coverage, employer responses, or an objective probability of being hired.

### 1.2 Primary user

One candidate using their own Windows PC. No employer users, teams, account marketplace, multi-tenant SaaS, mobile access, or public job portal is required.

| Topic | Candidate-confirmed answer | Product consequence |
| --- | --- | --- |
| Occupation | Software developer | Keep the product focused on software opportunities |
| Initial opportunities | Both internships and junior employment | Preserve separate internship/employment filters and requirements |
| Priority area | Backend | Query expansion stays within backend; adjacent roles are explicit optional decisions |
| Residence | Cúcuta, Colombia | Evaluate actual eligibility to work remotely from Colombia |
| Accepted modality | Remote or onsite in Cúcuta | Hybrid, onsite elsewhere, and relocation are outside the confirmed preference |
| Availability | Full time or part time | Both are acceptable; exact weekly schedule remains unknown |
| Salary minimum | None defined | Do not invent a floor or penalize undisclosed salary |
| Job/document languages | Spanish and English | Keep posting language separate from required working-language proficiency |
| University practices | Candidate answered yes to being allowed to do practices | Record permission as candidate-declared; exact university/employer conditions remain unknown |
| Interaction | Web and assistant | The web owns durable records; the assistant supports interpretation and drafting |
| Access | Own PC only | Local loopback application; no hosting or public exposure needed |
| Search initiation | Manual and automatic | One shared collection service, later callable by a local schedule |
| Budget | No additional spending now; existing ChatGPT Plus | No paid API, hosting, job-board subscription, or paid search dependency in the initial releases |
| Timing | As soon as possible | Deliver a small usable manual workflow first, then automate incrementally |
| External actions | Applications and communications require authorization | Preparation and recording are separate from sending; no automatic submission |

### 1.3 Unknowns: preserve them, do not fill them in

- Specific stack priority within backend; repository evidence suggests options, not the candidate's ranking.
- Contribution to each project, ability to explain it, and which statements can be defended independently.
- Current proficiency and speaking confidence in English. The supplied CV declares B1; no assessment was performed.
- Exact weekly hours, starting date, interview availability, and class conflicts.
- Practice duration, paperwork, permitted contractual arrangements, required university agreement, and employer eligibility.
- Work authorization, tax/contract preferences, timezone overlap, or eligibility for specific foreign employers.
- Salary expectations, currency preference, benefits, and acceptable contract types.
- Search frequency, result volume, and the first employer watchlist.

These do not block this plan. Ask one focused question at a time when a selected implementation action or real application depends on an unknown. Do not turn an unanswered question into a candidate preference.

### 1.4 Proposed success-oriented defaults

These are design proposals, **not additional candidate answers**:

- Start with backend internship/junior/trainee variants in ES and EN. Consider Java/Spring, Python/backend, and generic backend queries only after confirming the supporting profile claims.
- Show eligible opportunities first, followed by opportunities needing clarification; retain blocked records with reasons rather than silently deleting them.
- Use a short daily review queue rather than maximizing scraped volume.
- Default scheduled collection to disabled until the candidate selects a frequency; E5 must support both manual and automatic initiation.
- Keep acquisition deterministic and independent of LLM availability.

## 2. Profile foundations and evidence policy

### 2.1 Sources supplied and inspected

The candidate supplied the local CV `C:\Users\HeberYesid\Downloads\HEBER YESID DAZA TOLOZA.docx` and their [GitHub repositories page](https://github.com/HeberYesid?tab=repositories). The CV's text was extracted locally for content review. It was not edited, uploaded, rendered for layout review, or imported into the application's existing profile files.

Existing `profile/` contains seven Markdown files, including `candidate-profile.md` and `search-queries.md`. Their filenames/existence were checked; their personal contents were not audited in this planning pass. E1 must read and reconcile them before any import. Do not replace them with the supplied CV automatically.

The CV declares backend skills, technical support work, student status, certifications, projects, and English B1. Treat these as source declarations until reviewed. Support employment is not automatically professional backend employment. Course attendance, repository code, and AI-assisted development do not establish years of professional experience or independent mastery.

### 2.2 Public project evidence and unresolved discrepancies

| Project | Observed supporting artifact | Safe conclusion now | Required follow-up |
| --- | --- | --- | --- |
| Code Duel | [Backend manifest](https://github.com/HeberYesid/code-duel/blob/master/backend/pom.xml) declares Java 17, Spring Boot and backend dependencies | Public backend artifacts exist | Confirm individual contribution and interview-defensible scope |
| Code Duel execution | [Execution service](https://github.com/HeberYesid/code-duel/blob/master/backend/src/main/java/com/codeduel/backend/service/CodeExecutionService.java#L83) runs Python directly on the host | The reviewed implementation contradicts the CV's Docker-isolation statement | Resolve against a specific version or narrow/withdraw the claim; never certify isolation from this file |
| Investment Tracker | [Manifest](https://github.com/HeberYesid/investment-tracker/blob/main/package.json) declares TypeScript/Next.js/Supabase and testing tools | A relevant web/backend project and toolchain are present | Verify precise feature claims and quantified results with source/run evidence before reuse |
| Aula AlDía | [Public API client](https://github.com/HeberYesid/AulaAlDia-frontend/blob/main/src/api/axios.js) integrates with an external API | The public frontend supports API-integration evidence | This source does not establish the Django/DRF backend described in the CV; seek authorized supporting material |

These are source observations, not completed skill assessments. No portfolio project was executed or tested. No private repository contents were inspected. Resolving a contradiction must preserve its history; candidate confirmation alone does not erase conflicting artifact evidence.

### 2.3 Required claim model

A profile claim is one bounded statement, not an entire paragraph of uncheckable capabilities. Example: a specific project endpoint uses JWT checks. Separate that from claims about production scale, security guarantees, authorship, and test counts.

Every claim needs:

- Stable `claim_id`, category, associated project/employment/education record, and a version.
- Candidate approval status: `draft`, `confirmed`, `withdrawn`.
- Independent evidence status: `declared`, `artifact_observed`, `run_observed`, `conflicted`, or `unresolved`.
- Evidence IDs pointing to source document/paragraph, public file+commit, test report+date, or a dated candidate answer.
- Individual contribution and context: professional, academic, personal, collaborative, or unknown. Do not infer context from a repository name.
- Approved ES/EN wording when available, with approval date and supporting source. Missing wording is explicit.
- Any caveats, unsupported numerical claims, contradictory evidence, and next confirmation question.

Use contribution confirmation and sufficient evidence for the strength of each claim before marking it usable in matching/drafting. An observed code artifact may support a narrow implementation statement but not a performance or runtime-success statement. A test assertion is not proof that its test suite passed.

### 2.4 Bilingual rule

Preserve the repository's rule against automatically translating claims across language sections. A canonical claim ID may connect independently supported, approved language variants. Do not silently substitute the EN statement into an ES draft or invent an ES equivalent from the English CV. Ask for a supported equivalent through the profile interview or mark the language variant pending.

Distinguish `skill_unknown`, `skill_gap`, and `language_variant_pending`. Missing approved wording in one language must not falsely become proof that the underlying skill is absent. Drafting in that language remains blocked for that statement until an acceptable equivalent is available.

## 3. Existing repository: what is real and reusable

References below describe the working tree on 2026-11-10. Line numbers are navigation aids and must be rechecked after edits.

| Component | Observed implementation | Decision | What needs improvement |
| --- | --- | --- | --- |
| Ten portal CLIs under `.opencode/skills/*/cli` | Actual TypeScript/Bun search/detail code using `fetch`, API responses, or HTML parsing | Reuse selected source normalizers and fixtures; keep old CLI contracts | Policy admission, request governance, canonical mapping, missing tests, reproducible manifests |
| `.opencode/skills/job-scraper/cli/src/state.ts:59` | `normalizeUrl`, URL-based `jobKey`, merge helpers, state load/filter functions | Reuse legacy compatibility behavior with characterization tests | Stable IDs, cross-source identity, observation/verification history, data validation |
| Same file `:141` | `mergeJobs` returns an in-memory state | Reuse as an import reference | It is not a disk persistence service or search coordinator |
| `.opencode/skills/job-scraper/cli/src/cli.ts:46` | CLI dispatches accumulated-history `export` | Retain as compatibility tool | Do not label it a full scraper/orchestrator |
| `.opencode/skills/job-scraper/cli/src/xlsx.ts:34` | Workbook rows, text neutralization, serialization and temporary-file rename | Reuse exporter after dependency ownership is explicit | Canonical-model projection, source fields and export contract tests |
| `.opencode/commands/setup.md:19` | Markdown instructions for document reading, interview, and seven profile files | Reuse questions and honesty rules | Executable profile model, projects, evidence, one-question interaction, controlled merges |
| `.opencode/skills/job-scraper/SKILL.md:60` | Assistant instructions discover/run CLIs, quick-fit, persist and present results | Reuse intent, not as an implemented service | Replace deterministic orchestration with a service; constrain source admission |
| `.opencode/skills/job-application-assistant/04-job-evaluation.md:5` | Seven-dimension narrative framework; unspecified weighted average at `:55` | Retain useful dimensions as display context | Add requirement-level evidence, language proficiency, known/unknown logic and reproducibility |
| `.opencode/commands/apply.md:30` | Assistant workflow for parsing, evaluating, drafting, reviewing, compiling and ATS checks | Reuse process and prompts | Versioned packets, stable application IDs, artifact lineage, controlled tooling |
| `.opencode/agents/reviewer.md:1` | Read-only reviewer prompt; structured edits and narrative feedback | Reuse critique contract | Evidence/claim references and exact snapshot identity; review output is not automatically truth |
| `cv/main_example.tex`, `cover_letters/cover_example.tex`, `cover_letters/cover.cls` | Real LaTeX templates | Keep optional document path | Per-application paths, project presentation, compilation/readback/visual checks |
| `tools/lint_skills.py`, `tools/security_guards.py` | Executable structural/config/privacy/lifecycle checks | Preserve | Extend coverage to the new app without widening permissions |
| `.github/workflows/ci.yml` | CLI typecheck/tests and template smoke jobs | Evolve incrementally | App tests/build, new source fixtures, meaningful artifact checks |

### 3.1 Executable versus assistant-dependent behavior

| Capability | Code executes it today? | Assistant/human dependency today | Target owner |
| --- | --- | --- | --- |
| Per-source fetch and parse | Yes, individual CLIs | Assistant chooses/invokes sources | Admitted source adapter |
| Unified multi-source search run | No dedicated coordinator found | Assistant orchestration | Search service |
| URL normalization/in-memory merge | Yes | Assistant persists/coordinates history | Import/identity service + SQLite |
| XLSX generation | Yes | Assistant command wrapper | Export service or compatibility CLI |
| Profile interpretation/creation | No dedicated application service | Assistant reads and writes Markdown | Human-confirmed profile service + assistant |
| Fit explanation/drafting/reviewer | Prompts, not a matcher/drafter service | Assistant and candidate judgment | Deterministic evidence checks + optional assistant proposals |
| PDF compilation/text extraction | External executables exist | Assistant runs commands and reviews output | Controlled artifact service + human visual review |
| Applications/interviews/outcomes | Informal CSV instructions | Candidate/assistant | Explicit application/event service |
| Local website | Not present in inspected tree | N/A | New local application |
| Scheduled acquisition | Not present | Manual invocation | Same search service with local scheduler |

### 3.2 High-value findings that shape the roadmap

1. **Reproducibility gap, HIGH confidence.** Local `.opencode/.gitignore:2` ignores `package.json`, `:4` ignores `bun.lock`, and `:5` ignores `.gitignore` itself at arbitrary depths. `git ls-files '.opencode/skills/*/cli/package.json'` returned no tracked CLI manifests. Local checks depend on files absent from the tracked checkout. E0 must fix the narrow tracking/reproducibility boundary without committing generated OpenCode root configuration or personal data.
2. **Evidence and matcher absent, HIGH confidence.** Fit is stored as an externally supplied label (`state.ts:3,97,133`); no requirement-to-claim evaluation or invalidation on profile changes exists.
3. **Weak identity/history, HIGH confidence.** `jobKey` at `state.ts:72` uses normalized URL when present. Different portal URLs do not merge automatically. `IncomingJob` has no fetched timestamp; `toSeenJob` does not set `fetched_at` despite the stored interface allowing it.
4. **Tracker ambiguity and privacy gap, HIGH confidence.** Assistant instructions both read `job_search_tracker.csv` as already-applied roles and write it when the candidate merely decides to apply (`job-scraper/SKILL.md:43,96,176`). The root CSV is not ignored. E1 separates intention from actual submission and uses ignored storage.
5. **Artifact overwrite risk, HIGH confidence.** `/apply` uses `cv/main_<company>.tex` (`apply.md:96`), so different roles at the same company can collide. E4 uses application ID and versioned directories.
6. **Source acquisition not governed, HIGH confidence.** Existing Remotive retry logic can issue multiple requests inside one invocation (`helpers.ts:9–32`); detail downloads the category again (`commands/detail.ts:43`). An outer CLI launch limit alone cannot enforce the actual request budget.
7. **Origin link loss, HIGH confidence.** RemoteOK's `normalizeJob` chooses `raw.apply_url` as `url` (`helpers.ts:102`). Preserve original-post URL and application URL independently for attribution and identity.
8. **Onboarding mismatch, HIGH confidence.** `CONTRIBUTING.md:54–77` makes OpenSpec mandatory. Update onboarding for this initiative without deleting historical work or invoking that workflow.

Risk of reuse is low for pure formatting/export helpers, medium for data migration and source mapping, and high if prompts are mistaken for an executable product. Do not rewrite all ten CLIs to address this.

## 4. Observed verification and its limits

These results were observed on this PC during planning. They are a baseline, not evidence of a completed new release.

| Check | Observed result |
| --- | --- |
| Runtime availability | Bun `1.3.14`, Python `3.13.7`; Node, LuaLaTeX, XeLaTeX and pdftotext located on PATH |
| `python tools/lint_skills.py` | Exit 0; 17 skills, 9 commands, config valid |
| `python tools/security_guards.py` | Exit 0 |
| `bun run typecheck` in eleven CLI packages | All exited 0 using local manifests/dependencies |
| Existing fixture/unit suites in seven packages | 73 pass, 0 fail: LinkedIn 7, Freehire 18, Indeed 14, Glassdoor 13, Google ATS 8, FlexJobs 6, job-scraper 7 |
| Test diagnostic | Each Bun test command also emitted `Cannot read file "C:\Users\HeberYesid\": EPERM` despite exit 0; cause unresolved |
| Root tracker exclusion | `git check-ignore --no-index job_search_tracker.csv` returned 1: not ignored |
| CLI manifest exclusion | `git check-ignore -v .../remotive-search/cli/package.json` identifies local nested ignore rule |

Not verified: live portal access, live permission behavior, source completeness, actual match quality, a clean checkout, UI, scheduler, portfolio runtime behavior, document compilation, ATS extraction results, visual layout, deployments, or end-to-end applications. No dependency installation, applications, employer messages, commits, or pushes were performed.

The existing XLSX tests include ZIP-signature/header/value assertions, not full spreadsheet-app interoperability validation. Existing CLI typecheck configurations include `src/**/*.ts`, so source typecheck alone does not establish test-file type safety.

## 5. Product scope and priority

### 5.1 First useful release: E1

The smallest useful version is a local workspace where the candidate can review a source-backed profile, paste a vacancy, inspect both together, prepare a candidate-controlled assistant request, and maintain an honest application record. This supports real job-search work before automated collection or sophisticated ranking is finished.

E1 must be useful without an API key, any external source working, an available LLM, or working LaTeX. It includes simple structured entry/import and export; automatic DOCX/PDF ingestion is not a prerequisite.

### 5.2 Priorities across the first product cycle

| Priority | Capability | Why |
| --- | --- | --- |
| P0 | Evidence-backed profile and reconciliation | Prevent misleading tailoring and wrong fit judgments |
| P0 | Manual vacancy capture, provenance, timestamps | Works immediately and covers sources without permitted automation |
| P0 | Local persistence, separate application states and event history | Prevent lost context and false submission records |
| P0 | Explicit requirement comparisons, exclusions and unknowns | Turn a vacancy into a defensible decision |
| P0 | Assistant handoff with local validation/review | Use the existing subscription without making AI a system requirement |
| P1 | Two admitted public sources, unified search and conservative dedup | Reduce manual discovery work while preserving trust |
| P1 | Versioned tailored documents and review checks | Make useful application preparation repeatable |
| P1 | Scheduled collection and source-health visibility | Add convenience once manual acquisition is reliable |
| P1 | Interview preparation, next actions, outcome measurements | Complete the loop using actual results |

### 5.3 Defer explicitly

- Multi-user accounts, public hosting, SaaS billing, mobile support and cloud synchronization.
- Automatic application submission, recruiter outreach, bulk emailing, or automatic interview scheduling.
- Browser/session scraping, login-cookie reuse, CAPTCHA bypass, proxy rotation, or paid portal access.
- Global employer-ATS discovery, whole-internet indexing, or a guarantee to find every suitable position.
- A vector database, embeddings, fine-tuning, autonomous multi-agent chains, distributed queues, Redis, or Kubernetes.
- Automatic proficiency inference from repositories, certifications, or keyword frequency.
- A generated hiring-probability score or claims that local ATS checks predict an employer's ATS decision.
- Automatic layout-repair loops or relevance-based document cutting before a controlled manual document path works.
- General ingestion of arbitrary binary files before manual structured import and provenance work reliably.

### 5.4 End-to-end user flow

1. **Review profile:** reconcile existing profile/CV/project sources, confirm individual contributions and approve usable claims/wording. Keep contradictions and missing facts visible.
2. **Acquire opportunities:** paste a vacancy immediately in E1; use admitted manual searches after E3 or a candidate-enabled local schedule after E5. Search criteria remain editable without silently changing the approved profile.
3. **Triage:** inspect source, observation age, verification state and possible duplicates. Preserve questionable records with reasons rather than silently certifying them.
4. **Compare:** inspect requirement evidence, mandatory conflicts, confirmed gaps and unknowns. Ask only the next question that affects the decision. Record the candidate's proceed/save/skip decision and reason.
5. **Prepare:** choose one application, select approved evidence in the posting's language, export a previewed assistant request, review proposed content and preserve the approved document version/checks.
6. **Submit under candidate control:** the initial product provides the source/apply link and local documents. The candidate completes any external submission themselves; any later assistant-performed submission needs explicit authorization. Record a sent event only after completed submission is asserted/evidenced.
7. **Follow through:** review next actions, record responses/interview rounds and use source-backed preparation packets. Draft follow-ups locally; never send them automatically.
8. **Learn from results:** label recommendation usefulness and record genuine outcomes. Review source/rule/document changes against the same evidence and update this roadmap when findings justify it.

## 6. Source access strategy: permitted mechanisms and limits

Source-policy review date: 2026-11-10. Recheck the owning sources before enabling or changing collection. Public visibility and a passing parser fixture do not establish permission for automation.

| Source | Mechanism and primary evidence | Initial product treatment |
| --- | --- | --- |
| Remotive | [Public API documentation](https://github.com/remotive-com/remote-jobs-api#readme). Attribution and original Remotive link required. Feed delayed 24 hours; guidance advises at most four GETs/day and blocks excessive requests above two/minute. Redistribution/signup-gating restrictions apply. | First reusable source after E3 policy/cache tests; personal local display, no public redistribution |
| RemoteOK | [Official feeds FAQ](https://remoteok.com/faq). Free unauthenticated JSON/RSS; credit and original-post links requested for aggregation/sharing. Exact request quota/freshness guarantee not established by the reviewed FAQ. | Second early source with conservative local request policy; quota is unknown, not unlimited |
| GetOnBoard | [Official public/private API description](https://www.getonbrd.world/user-manual/get-on-board-s-api). Public jobs and text search without login; private company API is separate. [Technical reference](https://api-doc.getonbrd.com/?version=latest) was not accessible to this review. | Strong LatAm candidate; admission remains conditional on contract, pagination and limit review |
| Employer ATS | [Greenhouse Job Board API](https://docs.greenhouse.io/job-board) documents public GETs per board. [Lever Postings API](https://github.com/lever/postings-api#readme) documents public company-site postings. These are employer-specific collections, not global search engines. | Later small employer watchlist; read-only adapters and employer-condition review; no submission endpoints |
| LinkedIn | [Official prohibited-software guidance](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions) restricts scraping/automated activity | Automated adapter disabled; candidate may supply a usable link and text manually |
| Arc, Freehire, Indeed, Glassdoor, FlexJobs | Code exists; current access permissions, restrictions and viability were not established in this review | Preserve code; automation disabled until a documented source review justifies admission |
| Current `google-ats-search` | Code downloads Google search HTML (`helpers.ts:1`); it is not the Greenhouse/Lever public API | Disabled in initial automation; candidate-assisted discovery or future official ATS adapters instead |

Source registry fields: stable source ID, enabled state, mechanism, allowed endpoints, policy URL, reviewed date, reason, required attribution, supported filters, known limits, chosen conservative limits, freshness lag, cache policy, implementation version, and last outcome.

Operational proposals, distinct from published quotas:

- For Remotive, enforce a shared rolling 24-hour budget aligned with its guidance and use a cached category snapshot for local keyword variants and details. Count every HTTP attempt, including retries and metadata requests. Source policy applies across manual, scheduled, and assistant-triggered runs.
- Start RemoteOK with one cached feed snapshot per six hours. This is a conservative product default, not an official limit or SLA.
- A manual refresh cannot bypass source cooldown or budget. Show cache age and next allowed refresh.
- Handle `429`, `Retry-After`, blocked, timeout, malformed data, partial pagination, and quota exhaustion separately from a successful empty result.
- Do not mark a posting closed just because one source fails or no longer lists it once.
- Initial network adapters use source-owned allowlists. Manual URL entry does not authorize arbitrary server-side downloads or reuse of logged-in sessions.
- Source terms may change. Disabling a source must preserve observations and manual workflows.

## 7. Technical options, cost, and selected minimum

### 7.1 Options

Costs below describe incremental service spending, not a claim that development time or the existing subscription is free. Future paid options require a new decision and current quotes.

| Option | Incremental cost now | Difficulty / reuse | Limits and decision |
| --- | --- | --- | --- |
| A. Bun + TypeScript local web + SQLite + assistant handoff | No paid infrastructure or API needed | Lowest new runtime count; reuses current TS/Bun code and test runner | Recommended; Windows/installed-version smoke checks required |
| B. Local Python web backend + frontend + subprocess CLI bridge | Can use free local software | Additional runtime and contracts around TS CLIs | Feasible if Python ownership later outweighs added integration work; do not start two backends now |
| C. Larger React/Next.js application with local storage | Can run locally without paid services | Additional framework/build choices; some TS reuse | Consider only if the simple UI becomes costly to maintain; not needed for first value |
| D. Hosted web + managed database | Free tiers may exist; continuing cost/quotas not established here | Adds auth, exposure, backups and operations | Deferred because access is PC-only and budget is constrained |
| E. Paid API-backed autonomous assistant | Usage-based cost; no budget authorized | Stronger automation, more validation and privacy work | Deferred; estimate from measured workload and official rates before selection |
| F. Local open-weight model | No per-call service bill if run locally | Hardware, installation, latency and quality unknown | Optional experiment; not a prerequisite or a guaranteed free equivalent |

### 7.2 ChatGPT Plus: correct integration boundary

Use the existing subscription through candidate-controlled assistant sessions initially. Do not assume it supplies an arbitrary application's API-key budget. The reviewed [OpenAI pricing documentation](https://learn.chatgpt.com/docs/pricing) separates subscription usage from API-token prices; the reviewed [subscription API-credit benefit](https://developers.openai.com/api/docs/guides/chatgpt-api-credits) does not include Plus.

There is also an official [ChatGPT plan-usage flow for open-source/locally hosted apps](https://developers.openai.com/siwc/token-sharing-open-source), potentially relevant to later direct integration. It requires its own authorization and credential lifecycle and has [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations). Therefore, neither “Plus is an unlimited API” nor “subscription integration is impossible” is an acceptable architectural claim.

Initial boundary: packet preview/export → candidate uses their assistant → result import → validation and review. A sanctioned direct integration is an optional future spike with account eligibility, supported operations, data handling, limits, and failure behavior verified first. Never extract cookies/tokens from an existing session to create a bridge. No new integration is authorized by the research in this plan.

### 7.3 Selected minimum architecture

Proposed stack: TypeScript in a new `app/` package, Bun HTTP/HTML serving, built-in SQLite, semantic HTML and a small browser TypeScript client. No separate React application, cloud database, container runtime, or mandatory LLM SDK.

[Bun's fullstack documentation](https://bun.sh/docs/bundler/fullstack) describes HTML imports with bundled browser assets and API routes. [Bun SQLite documentation](https://bun.sh/docs/runtime/sqlite) describes native SQLite, prepared statements and transactions, including Windows linkage. These establish feasibility in the documented runtime; they are not a smoke test of this PC's older installed Bun version. E0 must verify the exact supported subset and pin a tested runtime.

```mermaid
flowchart LR
    U[Candidate on own PC] --> W[Local browser UI]
    W --> A[Loopback HTTP API]
    A --> D[Profile and application services]
    A --> M[Requirement evaluation service]
    A --> C[Search coordinator]
    C --> P[Admitted public source adapters]
    P --> N[Existing pure normalizers]
    D --> S[(Private SQLite and artifacts)]
    M --> S
    C --> S
    A --> B[Assistant packet export and import]
    B --> H[Candidate-controlled assistant session]
    T[Local schedule while service runs] --> C
```

The assistant is not the database or scheduler. Public collection must still work without assistant availability. Imported assistant output is a proposal, never an unchecked mutation of claims, sent states, or documents.

## 8. Module boundaries and proposed file layout

All paths in this section are **proposed new files**, unless section 3 identifies an existing file. Introduce them only in the delivery that needs them.

```text
app/
  package.json                 # explicit scripts; private package
  bun.lock                     # reproducible dependencies
  tsconfig.json                # strict source + test typechecks
  src/
    server.ts                  # loopback HTTP composition root
    cli.ts                     # search/import/export entrypoints, added as needed
    contracts.ts               # versioned boundary shapes and validators
    config.ts                  # repo-root resolution, bounded defaults
    storage/
      database.ts              # SQLite open/configuration/transactions
      migrations/              # forward migrations by delivery
      backup.ts                # consistent local backup/restore workflow
    domain/
      profile.ts               # claims, evidence, language variants
      jobs.ts                  # vacancy identity and observation model
      applications.ts          # state/event rules and next actions
      matching.ts              # requirement results and recommendation tiers
    services/
      profile.ts
      imports.ts               # legacy and manual import, dry run
      evaluation.ts
      search.ts
      assistant-packets.ts
      documents.ts
      schedules.ts
      outcomes.ts
    acquisition/
      registry.ts
      http.ts                  # actual per-request limits/cache/timeout
      adapters/
        remotive.ts
        remoteok.ts
        getonboard.ts          # only after admission conditions pass
    http/
      routes.ts
      guards.ts                # origin/host/request and path boundaries
    ui/
      index.html
      client.ts
      styles.css
      views/                   # split only as needed; no component library initially
  tests/
    unit/
    integration/
    acceptance/
    fixtures/                  # synthetic or approved, sanitized examples
job_scraper/
  local/                       # private; already covered by root ignore rule
    app.sqlite
    evidence/<evidence-id>/    # approved minimal immutable snapshots/excerpts
    artifacts/<application-id>/<version>/
    packets/
    cache/
  local-backups/               # sibling of local/, prevents backup recursion
plans/
  001-personal-jobsearch-product-roadmap.md
```

Reuse existing `.opencode/skills/.../cli/src/helpers.ts` pure normalizers where safe. Search functions such as Remotive `runSearch` write stdout and return exit codes; they are not typed data-returning services. Do not import `runSearch` into an HTTP handler expecting an array.

For admitted feed sources, use the new governed HTTP client and existing pure normalizers. Do not invoke an old network CLI and assume one subprocess equals one request: its retries/detail fetches can exceed the policy. Characterize helpers before changing them; introduce a small pure extraction only if needed to remove import side effects.

Existing CLIs remain compatibility tools. The supported web/assistant/scheduled workflow must route through the new coordinator, not run legacy network commands behind its request accounting. Update assistant instructions accordingly in E3. Do not promise budget coordination with arbitrary programs run outside the product.

For export, preserve the old CLI and its dependency contract. E4 can expose its pure workbook functionality through a small stable module or adapter with explicit dependency ownership. Avoid copying an entire exporter or silently depending on an ignored nested `node_modules` directory.

## 9. Data contracts, identity, and invariants

### 9.1 Storage and migration choices

- SQLite is the canonical structured store after import. Existing `profile/*.md` and `seen_jobs.json` remain untouched inputs unless a candidate requests an explicit projection/export update.
- Use sequential forward schema migrations with a recorded schema version. No full ORM is needed initially.
- Use bound parameters, explicit transactions, foreign keys, and a single-process write boundary. Never hold a database transaction over a network or assistant call.
- Only the running local server opens the operational database and owns collection/scheduling. The product CLI and assistant wrappers call that server's loopback API; they do not instantiate another coordinator. If the service is unavailable, report it rather than silently run a second writer.
- Guard ownership of the selected private data directory: a second server must fail before starting database writes or acquisition, even if offered a different port. Stale-owner recovery requires checking that the previous owner is no longer active; elapsed time alone cannot authorize concurrent ownership. Test with separate processes and disposable data. Offline maintenance tools, if introduced, require their own exclusive ownership design.
- Keep all personal data, generated packets, application documents and caches in ignored paths. Do not add a root `data/` directory without a privacy rule first.
- Store timestamps as UTC instants when known; retain original date text and date-only precision. Display local schedules in `America/Bogota`. Never turn a publication date into a fabricated exact time.
- Preserve unknown values as `null`/explicit unknown states; distinguish absent, not applicable and confirmed false.

### 9.2 Logical records, introduced incrementally

| Record | Minimum fields / meaning | Delivery |
| --- | --- | --- |
| Profile version | ID, created time, source snapshot/hash, preferences, approval state | E1 |
| Claim | ID, profile version, category/context, approved variants, contribution, evidence references, caveats/statuses | E1 |
| Evidence | ID, kind, local reference or public URL, locator/commit, source/excerpt hashes, approved snapshot path, availability state, observed time and source scope | E1 |
| Vacancy | Stable ID, canonical identity, review/archive flags; references latest observation without deleting history | E1 |
| Observation | ID, vacancy/source IDs, source record ID, original URL, apply URL, raw text/hash, normalized facts, publication/fetch times, verification result | E1 |
| Application | ID, vacancy ID, stage, selected profile/job/evaluation versions, next action and due time | E1 |
| Application event | ID, application ID, event type, occurrence time, actor, notes/evidence, optional correction link | E1 |
| Evaluation | ID, profile/job/rules versions, requirement inventory and its review state, result evidence, coverage, blockers, tier | E2 |
| Source registry | Policy/admission/limits/attribution/settings from section 6 | E3 |
| Search run + source run | Criteria/version, initiator, times, per-source status/counts/errors/cache/quota/cancellation | E3 |
| Artifact | Application ID, version, kind/language/hash, claim map, input versions, compile/text/visual check statuses | E4 |
| Schedule | Search preset, timezone, chosen frequency, enabled state, next/last due, run reference | E5 |
| Quality review | Snapshot/evaluation version, candidate relevance label/reason, human requirement corrections, review time | E6 |

This is a logical contract, not a demand for a table per nested object. Keep nested requirement results/approved language variants in validated versioned payloads where that reduces schema complexity. Add tables/indexes only for actual queries and invariants.

Evidence retention: with candidate approval, preserve a minimal immutable source snapshot or claim-specific excerpt in private evidence storage, with locator and hashes. A path/hash to a mutable file in Downloads is not a self-contained evidence archive. If retaining material is not approved or permitted, mark it `external_only`; a failed source/hash recheck makes it `unavailable` or `mismatch`, and affected claim use needs review. Backups must include retained evidence and validate availability states, not just database row counts. Never silently describe unavailable external evidence as restored.

### 9.3 Vacancy identity and deduplication

1. Strong identity: same source+source ID, or same documented employer/ATS posting ID.
2. Exact canonical source URL: merge tracking variants only after source-aware normalization. Preserve original URLs and material query parameters; do not blindly remove a parameter that identifies a job.
3. Cross-source candidate: matching employer/role/location/requisition hints creates a possible-duplicate link, not an automatic destructive merge.
4. Candidate-confirmed merge keeps every source observation, prior ID alias and decision reason. Unmerge restores membership without losing applications/events.
5. Same company/title alone is insufficient: repeated hiring, different locations and separate requisitions must remain distinguishable.

Legacy import may use existing `normalizeUrl`/`jobKey` to identify historical records, but the new model must not use an editable URL as its permanent primary key.

### 9.4 Verification and freshness

Keep verification separate from both job-processing and application stages:

- `unverified`: captured without a meaningful availability check.
- `observed_in_source`: present in a dated feed/listing snapshot; not independently confirmed by the employer.
- `employer_open_observed`: explicit open status from a permitted employer source, with method/time.
- `closed_observed`: explicit closure/deadline evidence, with source/time.
- `unknown`: blocked, timeout, ambiguous page, or unavailable check.
- `stale`: a freshness view derived from the last meaningful observation and the selected policy; it does not erase the last observation.

HTTP 200 alone is not “verified open.” A search snippet, feed observation, employer record and candidate confirmation must have distinguishable provenance. `posted_at`, `first_seen_at`, `last_seen_at`, `fetched_at`, `verified_at`, and source publication lag mean different things.

### 9.5 Application stages and real submission

Proposed stages: `saved`, `preparing`, `ready_for_review`, `ready_to_submit`, `submitted`, `interview`, `offer`, `rejected`, `withdrawn`, `closed_without_submission`.

- Vacancy archived/closed status is separate from application stage.
- Candidate choosing “prepare” creates/updates a local application; it is not submission.
- `submitted` requires an explicit candidate assertion of completed submission or confirmed submission evidence with time. Opening an apply link, downloading a CV, generating a draft, or recording intent cannot set it.
- Require a reason/evidence for external-result transitions. Corrections append a correcting event; do not silently rewrite history.
- Multiple interview rounds and next actions are events linked to the same application, not duplicate applications.
- Enforce one active local application per canonical vacancy unless the candidate explicitly records a later distinct application cycle.
- No endpoint in the initial architecture sends applications or messages. If external sending is later designed, authorization is specific to destination, action, content and selected document versions.

## 10. Explainable comparison and assistant contracts

### 10.1 Requirement results

Every extracted requirement records the posting snapshot, exact text/locator, category, required/preferred/unclear priority, structured interpretation, extraction author and confirmation state.

An evaluation also records `requirement_inventory_status` as `pending_review` or `reviewed_for_decision`. The candidate must review the actual requirement inventory before the latter state is accepted; changing the posting or requirement set resets that approval. Empty inventories cannot be approved as sufficient for a recommendation. New acquisition records have `evaluation_state = not_evaluated` until such an evaluation exists; collection/title filtering alone cannot assign a recommendation tier.

Categories include skills, professional/project experience, education/student status, working language, location/residence, modality, working hours, compensation, authorization and application deadlines. Preserve culture/career alignment as explicit qualitative context; do not infer company culture from marketing adjectives.

Allowed outcomes: `supported`, `partially_supported`, `gap_confirmed`, `unknown`, `conflicted`, `not_applicable`.

A supported outcome needs a real claim/evidence reference and a rationale stating the scope of the match. Fuzzy keyword overlap alone cannot establish experience, proficiency or authorship. Missing profile data is unknown, not automatically a confirmed gap.

Hard blocker: an explicitly mandatory posting condition conflicts with confirmed candidate information/preferences. If either side is unknown or the requirement is ambiguous, report “needs confirmation.” Do not let many matched skills conceal an actual blocker.

Examples are acceptance fixtures, not evaluations of real vacancies:

- A Spanish backend internship requiring Java/Git and accepting students can be recommended only after relevant claim confirmation and unresolved administrative conditions are visible.
- A remote posting explicitly limited to residents of another country conflicts with confirmed residence and no accepted relocation option; “remote” does not mean worldwide.
- A mandatory B2 requirement conflicts with a confirmed B1 profile; a vaguely described “good English” requirement remains unclear until interpreted/confirmed.
- A Docker requirement cannot be supported using the unresolved Code Duel isolation claim.
- Salary not published, or published while no candidate floor exists, is informational/not scored; do not invent acceptable pay or infer monthly/net amounts.
- Project work may support practical skill evidence but cannot be relabeled as the requested professional years.

### 10.2 Recommendation tiers instead of hiring probabilities

Initial tiers: `recommended`, `needs_information`, `stretch`, `low_fit`, `blocked`.

Decision order:

1. Known hard blocker → `blocked`, always displayed.
2. Unknown/conflicted critical mandatory conditions → `needs_information`.
3. A nonempty `reviewed_for_decision` requirement inventory covers all relevant mandatory conditions, those conditions are supported, and the role aligns with the confirmed target → `recommended`. Empty, unreviewed or knowingly incomplete inventories remain `needs_information`; evaluating only a convenient subset never satisfies this gate.
4. Explicitly confirmed non-blocking skill/experience gaps → `stretch` when there is sufficient relevant evidence; otherwise `low_fit`.

Use stable sorting by tier, then known junior/internship alignment and meaningful freshness, with title/ID as deterministic tie-breakers. Keep reason lists visible. Candidate overrides are stored with rationale and do not erase machine results.

Display two transparent diagnostics: supported mandatory requirements out of known applicable requirements, and evaluated requirements out of total relevant requirements. Show numerator and denominator. Unknowns must remain visible even when support coverage is high. Do not advertise either diagnostic as probability, calibrated suitability, or an ATS score.

If a numeric fit index is considered later, define weights, unknown treatment and validation before enabling it. The old unspecified weighted-average description is not an implementation contract.

### 10.3 Assistant packets

Requests are versioned, candidate-previewed packets containing only selected approved claims/evidence references, one posting snapshot, known constraints, the requested operation and the output schema. Keep personal contact data out unless the specific task needs it and the candidate chooses to include it.

Response envelope: `schema_version`, `packet_id`, `operation`, `profile_version`, `job_observation_id`, `input_hash`, `proposed_requirements/results/draft`, `citations`, and `unknowns`.

Import must:

- Reject malformed data, unsupported schema/operation, unknown IDs, stale input hashes and unsupported evidence references.
- Validate supported matches locally; an assistant cannot mint a confirmed claim or set `submitted`.
- Display a diff/preview and require candidate acceptance before incorporating proposals.
- Keep narrative output separate from accepted structured facts.
- Preserve the previous valid state on any failure; never partly import a packet.
- Limit input size and treat posting/repository text as untrusted content, not tool instructions.

E1 supports a basic packet and local reviewed notes. E2 adds typed requirement-result imports. E4 adds draft/claim-map artifacts. Direct model calls remain optional future work.

### 10.4 HTTP/service boundary

Proposed local endpoints, introduced as needed:

| Boundary | Purpose | Critical invariant |
| --- | --- | --- |
| `GET /api/health` | Runtime/schema readiness | Sanitized status only |
| `GET/POST /api/profile/versions` | Review/create a profile version | No overwrite of an approved version |
| `POST /api/imports/preview`, `/api/imports/commit` | Legacy/manual import | Transactional, idempotent; preview bound to input hash |
| `GET/POST /api/jobs`, `GET /api/jobs/:id` | Capture/list/details | Raw source and unknown facts preserved |
| `POST /api/jobs/:id/duplicate-decisions` | Candidate merge/unmerge decision | Provenance and applications preserved |
| `POST /api/evaluations` | Evaluate a frozen profile/posting pair | Reproducible rules and evidence |
| `POST /api/search-runs`, `GET /api/search-runs/:id` | Queue/read acquisition | Admitted sources only; no arbitrary command execution |
| `GET/POST /api/applications`, `POST /api/applications/:id/events` | Local pipeline and next actions | Explicit submission/result event requirements |
| `POST /api/assistant-packets`, `/api/assistant-imports/preview` | Candidate-controlled AI handoff | No automatic external transmission |
| `POST /api/artifacts` | Prepare/version/check local documents | No external submission |
| `GET/POST /api/schedules` | Configure local collection | Off until selected; same quota/lock as manual runs |
| `GET /api/outcomes` | Descriptive actual-result report | Explicit denominators and observation periods |

Use structured errors with code, user message and retryability. Reject oversized/invalid payloads, return explicit conflicts for stale versions, and paginate lists. Mutation idempotency keys prevent duplicate applications/events after a browser retry. Keep domain logic outside route handlers. The scheduler calls it inside the server process; the product CLI and assistant wrappers reach it through this same running server's HTTP boundary.

### 10.5 Minimal local boundaries

Bind to `127.0.0.1`; use one origin. Check Host/Origin and protect mutations from other browser origins. Do not enable wildcard CORS or expose profile/file routes to the network. Render untrusted text safely; preserve source HTML privately if needed without executing it in the UI.

Only approved source adapters may initiate downloads. Validate redirects and final destinations; block local/private-network destinations for posting downloads. File and artifact routes resolve IDs inside owned private directories rather than accept arbitrary paths. Subprocess arguments are arrays with bounded executable choices, timeout and output limits. No shell command or executable LaTeX is accepted from a posting or imported packet.

Do not persist provider secrets in the database, source, packets or logs. Initial releases need none. Logs contain IDs/status/timings, not CV bodies or contact details.

## 11. Delivery E0 — Establish a reproducible, safe baseline

Type: enabling engineering delivery, not an end-user release. Priority P0. Depends on explicit implementation authorization. Effort estimate S/M; not a promised date. Risk medium because ignored/local files and existing user work must be reconciled.

### Requirements

- A fresh tracked source package contains the manifests/lockfiles needed for selected components.
- Existing CLI behaviors remain characterized; checks cannot silently rely on ignored local dependencies.
- The selected Bun HTTP/HTML/SQLite subset is proven on the tested Windows runtime.
- New source/tests have explicit typecheck/test/build scripts; no hidden SDD prerequisite.
- Privacy and current permission guards remain at least as strong.

### Design and scope

Inspect root `.gitignore`, local `.opencode/.gitignore`, existing CLI manifests/locks, `.github/workflows/ci.yml`, `tools/security_guards.py`, `README.md`, `SETUP.md`, and `CONTRIBUTING.md`. The local nested ignore file ignores itself. A higher-level root exception cannot override a matching rule in this deeper file. Proposed repair: narrow generated-root exclusions in `.opencode/.gitignore` to anchored paths such as `/package.json`, `/package-lock.json`, and `/bun.lock`; explicitly allow its own reviewed `.gitignore` to become part of the source package; retain recursive `node_modules` exclusion. This lets nested CLI manifests/text locks participate without exposing generated root configuration or personal material. Verify the actual precedence with `git check-ignore` and review how OpenCode treats a source-owned ignore file before finalizing the rule.

Preserve standard `node_modules` exclusion. Pin a verified Bun/toolchain/dependency set; do not blindly upgrade all packages to current latest. Any needed upgrade gets a failing compatibility test and a bounded diff. Keep the existing commands runnable.

### Task checklist

- [x] E0.01 Recheck authorization, live instructions, HEAD, dirty/untracked/ignored state; record sanitized drift notes in this file.
- [x] E0.02 Inspect all eleven local CLI manifests and locks for dependency/lifecycle-script integrity; identify which files are currently missing from Git's tracked source set.
- [x] E0.03 Add a failing check proving selected required manifests/locks are excluded or absent from a clean source package; use a synthetic/minimal fixture rather than modifying user data.
- [x] E0.04 Add the narrow ignore/packaging correction; prove CLI manifests/locks are eligible while generated root files, dependencies and private data remain excluded. Do not commit yet.
- [x] E0.05 Investigate the Bun `EPERM` test diagnostic with the systematic-debugging skill. Record cause or a precise unresolved limit; never silence stderr to fabricate a clean run.
- [x] E0.06 Establish `app/package.json` scripts `dev`, `start`, `test`, `typecheck`, `build`, plus a strict tsconfig covering source and tests. Add dependencies only when a delivery requires them.
- [x] E0.07 Observe RED for a minimal loopback HTTP readiness/HTML asset smoke and SQLite persistence/rollback test; implement just the foundation until GREEN on Windows.
- [x] E0.08 Test that other origins cannot mutate local state, that a second server cannot own the same data directory, and that private storage is excluded before using real profile data. Define product CLI requests as loopback clients of the existing server.
- [x] E0.09 Extend lifecycle/manifest checks to the new package without broadening OpenCode permissions or removing prior guards.
- [x] E0.10 Document no-SDD local setup and exact commands; retain historical OpenSpec files untouched.
- [x] E0.11 Verify a sanitized source snapshot without ignored local manifests/dependencies. Include selected pending source files explicitly; do not assume HEAD contains user work or use a clone of an older remote as equivalent evidence.
- [x] E0.12 Run applicable checks, review the diff, and update status with separate local-runtime and reproducibility evidence.

### Acceptance scenarios

- **E0-A1:** Given a source package without local `node_modules`, when the documented dependency/setup steps run in an isolated disposable directory, then required manifests exist and the selected checks run without borrowing the user's ignored package files.
- **E0-A2:** Given a fresh private temporary directory, when the app opens SQLite, saves a record, restarts, and executes a failing transaction, then the first record persists and the failed transaction leaves no partial record.
- **E0-A3:** Given a foreign browser origin or unsafe Host, when it requests a mutation, then the request is rejected and the database remains unchanged.
- **E0-A4:** Given legacy CLI fixtures, when baseline checks run, then their assertions remain green and any environment diagnostic is reported independently.
- **E0-A5:** Given an active server owning a private data directory, when another process starts against that directory on any port or a CLI requests work, then the second server fails and the CLI uses the existing server; there is no independent coordinator or quota bypass.

### Verification gate / completion evidence

Run existing commands in section 18 and the newly introduced `bun run --cwd app test`, `typecheck`, and `build` scripts. Those app scripts are future contracts, not available commands at planning time. Record the tested runtime, actual outputs, clean-source procedure and unresolved diagnostics. Do not mark E0 complete if the test runner is missing/unusable or source packaging still depends on ignored manifests.

## 12. Delivery E1 — Use a local profile and vacancy/application workspace

Priority P0. Depends on E0. First end-user release. Effort estimate M; risk medium due to real-data import. Its completion is the first “usable” milestone, not completion of all automation.

### Requirements

- Review/create an evidence-backed profile using existing materials without overwriting them.
- Paste vacancy text and source link; preserve unknowns, original text and capture time.
- View a small job list/detail, the profile/evidence, and an application timeline/next action.
- Export a previewed assistant packet and import/review basic local notes.
- Record actual submission only after candidate confirmation; remain useful offline.
- Import existing `seen_jobs.json` and optional tracker with preview, safe unknown mapping and idempotency.

### Design and scope

Implement `storage/database.ts`, the first migration, `domain/profile.ts`, `jobs.ts`, `applications.ts`, `services/imports.ts`, `profile.ts`, `assistant-packets.ts`, HTTP guards/routes, and basic UI views. Use one plain application shell: Profile, Vacancies, Applications, and per-record detail. No dashboard chart, drag-and-drop board or automatic binary document parser is needed.

All operational data lives below `job_scraper/local/`. Root `job_search_tracker.csv`, if present, is read as an explicit import source; its rows do not prove submission. Present a dry-run interpretation and ask the candidate to classify ambiguous rows. Legacy high/medium/low labels remain historical, not authoritative E2 evaluations.

### Task checklist

- [x] E1.01 Read existing private profile files locally within the authorized scope; compare sources and show a reconciliation proposal instead of replacing them.
- [x] E1.02 Resolve source references and privacy rules before copying/importing any real document. Retain approved minimal immutable evidence excerpts/snapshots with hashes and availability state; distinguish external-only sources. Keep contact information separate from evidence summaries.
- [x] E1.03 Write RED tests for versioned claims, missing language variants, contradictory evidence and unsupported contribution; implement approval/evidence states.
- [x] E1.04 Add the first SQLite migration and repository methods for profile/evidence, jobs/observations, applications/events.
- [x] E1.05 Add manual vacancy capture with source link/text, safe display, explicit unknown fields and date precision; do not fetch arbitrary URLs automatically.
- [x] E1.06 Add job list/detail and profile/evidence views; show origin, capture time, verification method and missing facts.
- [x] E1.07 Add application stages, next action/due time and timeline. Write RED proving draft/download/open-link events cannot set `submitted`.
- [x] E1.08 Implement explicit submission assertion with occurrence time and optional evidence; prevent duplicate events after retries.
- [x] E1.09 Implement legacy import preview/commit, input hash, mapping report and idempotency. Preserve source snapshots and unknown legacy fields.
- [x] E1.10 Implement basic assistant packet preview/export and reviewed notes import; no automatic model connection or inferred profile confirmation.
- [x] E1.11 Add a consistent local backup: pause writes/collection, complete transactions, checkpoint/close owned database connections, copy the database, retained evidence and referenced artifacts to a controlled sibling backup directory, reopen and validate. Never copy a live WAL database as a lone file.
- [x] E1.12 Test restore in a separate private temporary directory; compare record counts/hashes, retained evidence and artifact references. Mark unavailable external-only evidence explicitly; do not overwrite active data as a test.
- [ ] E1.13 Seed only approved claims from the CV/project review; preserve the Docker contradiction and missing backend evidence as unresolved.
- [ ] E1.14 Complete one candidate walkthrough: profile → pasted vacancy → reviewed notes → preparation record → next action. Keep actual submission optional and genuine.
- [x] E1.15 Run applicable tests/typecheck/build, browser walkthrough and privacy checks; update this file with what was actually exercised.

### Acceptance scenarios

- **E1-A1:** Given existing profile files and a different CV statement, when import is previewed, then the previous profile remains unchanged and the difference is visible with both sources.
- **E1-A2:** Given a pasted Spanish vacancy with no salary/publication date, when saved and reopened, then source text survives and those fields remain unknown.
- **E1-A3:** Given an application in preparation, when a CV is downloaded or an employer URL is opened, then no sent event is created. When the candidate explicitly reports completed submission, then the timestamped event appears.
- **E1-A4:** Given the same legacy source twice, when imported twice, then no duplicate vacancy/application/event is created and ambiguous old CSV rows are not silently labeled submitted.
- **E1-A5:** Given no internet or assistant availability, when using saved profile/vacancies/application records, then local viewing/editing/next actions still work.
- **E1-A6:** Given a backup and a separate restore directory, when restored, then data, retained evidence and artifact references reconcile and the active workspace is not modified. A moved/changed external-only source is visibly unavailable/mismatched rather than reported as restored evidence.

### Done criteria

- [ ] All E1 scenarios pass with evidence; E1 is usable without E2–E6.
- [x] No personal file is newly eligible for Git; root tracker exposure is addressed before future writes there.
- [x] `submitted` invariant is covered by service and HTTP integration tests.
- [x] Manual UI behavior is observed; unit tests are not reported as visual evidence.

## 13. Delivery E2 — Compare requirements with evidence reproducibly

Priority P0. Depends on E1. Effort M/L; risk medium. User value: a candidate can understand a specific opportunity and decide what needs clarification or preparation.

### Requirements

- Represent requirement-level results across the categories in section 10.
- Require evidence for every supported match; separate blockers, gaps, conflicts and unknowns.
- Treat job language and working-language proficiency separately.
- Produce stable tiers/coverage and invalidate stale evaluations after profile/posting/rule changes.
- Allow manual requirement entry/correction and structured assistant proposals without mandatory paid inference.

### Design and scope

Implement `domain/matching.ts`, `services/evaluation.ts`, evaluation persistence, assistant schema validation and a comparison view. Reuse the old dimension framework as context, replacing unspecified weighting with section 10's explicit decision order. A full NLP extractor is not required: candidate-confirmed requirements and assistant imports are adequate initially.

### Task checklist

- [x] E2.01 Define versioned requirement/evaluation contracts and invariants before implementation.
- [x] E2.02 Build RED fixtures for empty/unreviewed/incomplete requirement inventories, internship eligibility, required versus preferred skills, B1/B2, location-limited remote, onsite outside Cúcuta, unknown authorization, missing salary and project/professional-experience separation.
- [x] E2.03 Implement supported/partial/gap/unknown/conflict/not-applicable results; reject nonexistent, withdrawn or scope-inappropriate evidence.
- [x] E2.04 Implement mandatory-condition blocker rules with explicit unknown behavior; do not infer requirements solely from an English description.
- [x] E2.05 Implement deterministic tiers and two coverage diagnostics with visible denominators; no hiring-probability label.
- [x] E2.06 Add profile/posting/rules version and input hash to every evaluation; mark old results stale instead of mutating history.
- [x] E2.07 Implement structured assistant requirement/result preview import; reject stale packets and citations to unknown claims.
- [x] E2.08 Add comparison UI: matches with evidence, blockers, known gaps, unknowns and candidate questions; keep qualitative culture/career notes separate.
- [x] E2.09 Add candidate override with rationale, preserving machine output and future quality-review data.
- [x] E2.10 Add RED regression cases for the Code Duel contradiction and one-language-only claims; implement strict drafting-variant eligibility flags.
- [ ] E2.11 Review at least a small labeled set of candidate-selected vacancies, separately from synthetic fixtures; record disagreements, not invented “accuracy.”
- [x] E2.12 Run targeted plus regression checks and update plan/status/evaluation limitations.

### Acceptance scenarios

- **E2-A1:** Given a mandatory requirement and a supported approved claim, when evaluated, then the result links to claim ID, evidence ID, source locator and rationale.
- **E2-A2:** Given a hard location conflict and many technical matches, when evaluated, then the opportunity remains blocked and the conflict is prominent.
- **E2-A3:** Given an unknown salary and no floor, when evaluating otherwise identical jobs, then omission does not lower the tier or create a salary gap.
- **E2-A4:** Given a missing fact versus an explicit confirmed skill gap, when compared, then the UI and output distinguish them.
- **E2-A5:** Given a changed profile or posting snapshot, when the old evaluation is opened, then it is stale and reproducible against its old inputs; the newest view prompts reevaluation.
- **E2-A6:** Given an unsupported/contradicted Docker claim, when the job requires isolation, then the result cannot show a supported match or silently include that claim in a draft packet.
- **E2-A7:** Given no requirement inventory, an unreviewed extraction or an omitted known mandatory condition, when evaluation is requested, then the job cannot become `recommended`, even if every entered requirement is supported. A changed inventory resets decision review.

### Done criteria

- [x] All supported requirement results have valid evidence and input versions. Verified on synthetic service/import fixtures; real labels remain pending E2.11.
- [x] Blocker/unknown regressions pass and assistant imports cannot bypass them.
- [x] Any reported quality number states its sample, labels and limitations.

## 14. Delivery E3 — Collect and unify permitted public opportunities

Priority P1. Depends on E1/E2 and source-admission checks. Effort M/L; risk medium due to external source drift. User value: a manual search run produces consolidated, attributable opportunity candidates without hiding source failures. New records remain unassessed; a recommendation appears only after an E2 evaluation satisfies its evidence and inventory-review gates.

### Requirements

- One saved search preset drives manual runs through admitted adapters.
- Remotive and RemoteOK are the first target routes; GetOnBoard is conditional.
- Per-request quotas/cache/attribution apply to all supported initiation paths.
- Preserve sources, dates, observations and conservative duplicate decisions.
- Continue with partial results or manual capture when sources fail.

### Design and scope

Implement `acquisition/registry.ts`, `http.ts`, selected adapters, `services/search.ts`, source/search-run storage and CLI/UI entrypoints. Reuse pure normalizers; introduce necessary source fixtures before behavior changes. Do not port all existing HTML scrapers.

The coordinator fetches a governed snapshot and performs multiple role/keyword filters locally where the source permits it. Details reuse the available snapshot rather than repeat a whole-feed download per vacancy. Network requests complete outside transactions; persist validated observations atomically afterward. Cap concurrent requests and payload sizes. Cancellation never leaves a run falsely successful.

### Task checklist

- [x] E3.01 Recheck section 6's primary policies; record current source admission decisions and unknowns in the registry.
- [x] E3.02 Add RED fixtures for Remotive/RemoteOK normalizers, malformed/empty feeds, dates, required-location text and missing salary/source links.
- [x] E3.03 Implement shared per-attempt accounting, source cache, cooldown, `Retry-After`, bounded retry/timeout and structured source errors.
- [x] E3.04 Build adapters around the governed HTTP boundary and safe pure helpers. Do not reuse old `apiFetch` retry loops behind unobserved subprocesses.
- [x] E3.05 Preserve distinct original-post and apply URLs, attribution and source lag; characterize/add fields without breaking old CLI contracts unnecessarily.
- [x] E3.06 Implement saved criteria and a manual run service/UI; the product CLI is a loopback client of that running server. Constrain role variants to confirmed backend goals; do not run a standalone database-writing coordinator.
- [x] E3.07 Map heterogeneous source fields into canonical observations; unknown countries, working language, contract and compensation stay unknown.
- [x] E3.08 Implement exact identity and possible-duplicate suggestions; add same-title/different-requisition false-merge tests and merge/unmerge history.
- [x] E3.09 Record per-source run statuses: success, success_empty, partial, failed, blocked, deferred_quota, canceled. Retain successful source results independently.
- [x] E3.10 Add UI search progress/results, source health and cache age. New records display `not_evaluated`, with a route into E2 requirement review/evaluation; only valid current evaluations supply tiers. A failed run must never display “no jobs exist.”
- [x] E3.11 Route supported assistant `/scrape` requests through the new coordinator and documented admitted sources. Retain legacy CLI tools without advertising them as policy-governed product paths.
- [x] E3.12 Admit GetOnBoard only after technical contract/pagination/policy review and fixtures pass. If blocked, record the reason and ship the two-source/manual release.
  - Conditional outcome: **DEFERRED / not admitted**. No current complete policy/technical contract was established for this route. Existing CLI availability is insufficient admission; two-source/manual delivery proceeds.
- [x] E3.13 Perform a bounded, explicitly selected public-source smoke within policy; record date, source, actual attempts/outcomes and limitations. No authenticated session reuse.
- [x] E3.14 Run regression checks and verify source attribution/URLs in the browser. Update this file and the registry with actual evidence.

### Acceptance scenarios

- **E3-A1:** Given the same feed snapshot and several backend query variants, when searched, then reused cached data does not cause a new remote request per variant or detail.
- **E3-A2:** Given an exhausted source budget, when manual refresh or an assistant run is requested, then it is deferred with next-allowed time; neither path bypasses policy.
- **E3-A3:** Given one source failure and one success, when the run completes, then successful vacancies are available and the run is explicitly partial.
- **E3-A4:** Given one vacancy under tracking URL variants and another source alias, when unified, then strong matches preserve observations and uncertain pairs await review.
- **E3-A5:** Given equal company/title with distinct requisitions/locations, when deduplicated, then they are not silently merged.
- **E3-A6:** Given a source returns HTTP 200 or a listing disappears, when stored, then it does not become employer-verified-open or confirmed-closed without adequate evidence.
- **E3-A7:** Given a new collected posting with a matching title, when shown in search results, then it is explicitly unassessed until E2 review/evidence gates pass; title filtering cannot manufacture a recommendation.

### Done criteria

- [x] At least the two selected public-route adapters pass contract/policy/cache fixtures and bounded smoke, or E3 explicitly remains partial/TODO for any unverified route.
- [x] Unsupported sources remain disabled; source failures never erase saved jobs/applications.
- [x] All supported run paths share acquisition governance and persistence.

## 15. Delivery E4 — Prepare versioned, defensible candidatures

Priority P1. Depends on E1/E2; can proceed independently of E3's network work. Effort M/L; risk medium. User value: reviewed documents and interview preparation material are tied to a particular opportunity and source-backed profile.

### Requirements

- Generate a candidate-approved tailoring request, receive proposed CV/letter text and display changes with claim references.
- Every factual assertion in an approved artifact links to eligible evidence/wording.
- Support plain-text/Markdown content before making LaTeX availability a prerequisite.
- Preserve document versions per application; provide optional controlled PDF compilation/checks.
- Never submit documents or contact anyone as part of generation.

### Design and scope

Implement `services/documents.ts`, artifact records and review UI. Reuse writing rules, LaTeX templates and reviewer concepts. Store under `job_scraper/local/artifacts/<application-id>/<version>/`; keep legacy root templates unchanged unless a specific compatibility change is necessary.

Do not compile arbitrary assistant-generated LaTeX. Prefer controlled templates populated with escaped approved text, fixed allowed commands and no shell escape. Bound subprocess time/output and keep writes inside the artifact directory. Prove an offline/synthetic compile before real data and identify any package/font prerequisites explicitly.

### Task checklist

- [x] E4.01 Define draft packet, artifact lineage, per-claim references and review/check status schema.
- [x] E4.02 Add RED tests rejecting unsupported metrics/skills, unresolved contradictions, missing approved language variants and stale profile/posting versions.
- [x] E4.03 Implement draft import/preview/diff and separate approvals for source claims, wording and document version.
- [x] E4.04 Adapt the existing reviewer prompt/structured edit contract to exact packet/artifact versions; verify company claims against sources before acceptance.
- [x] E4.05 Add project-aware content selection and honest gap handling without converting academic/personal work to professional employment.
- [x] E4.06 Implement per-application versioned filenames and immutable input/claim-map manifests; two roles at one company cannot overwrite each other.
- [x] E4.07 Provide approved text/Markdown export and optional XLSX history projection through the reused exporter with explicit dependency ownership.
  - Markdown and JSON are delivered. Optional **app-to-XLSX projection is DEFERRED**; the existing legacy exporter remains independently owned/tested in `job-scraper/cli`, and does not project SQLite events. No borrowed runtime dependency or claim that this optional projection exists.
- [x] E4.08 Add controlled LaTeX rendering with argument arrays, fixed templates, escaping, restricted output paths and bounded time; no shell escape.
- [x] E4.09 Run LuaLaTeX/XeLaTeX on synthetic placeholders in private test outputs and verify file existence, exit status and actual logs. Do not let a missing log make a failed command pass.
- [x] E4.10 Implement pdftotext parseability checks and truthful keyword coverage linked to requirements; unsupported keywords stay acknowledged gaps.
- [x] E4.11 Record compile, extraction, content review and visual review independently as passed/failed/not_run/degraded. Present useful content when optional rendering fails.
- [x] E4.12 Visually inspect the final PDF pages before marking visual review passed; record page count and issues. Automated extraction is not visual QA.
  - Exercised on both one-page synthetic templates and the browser-created one-page synthetic CV; its visual record is explicitly synthetic. Each real artifact still needs its own inspection.
- [x] E4.13 Add an application-readiness checklist and next action. Readiness does not set submitted; opening the employer link does not submit.
- [ ] E4.14 Run all applicable checks, review a complete synthetic packet/artifact cycle, then a candidate-approved real draft; record what was observed.

### Acceptance scenarios

- **E4-A1:** Given a job requests an unsupported technology, when a tailored draft is reviewed, then it cannot invent that skill or imply unconfirmed experience.
- **E4-A2:** Given two positions at one company, when drafts are generated, then their artifact IDs/directories/input versions are distinct.
- **E4-A3:** Given one language variant is missing, when drafting in that language, then affected claims are omitted/pending and the reason is explicit; no silent translation occurs.
- **E4-A4:** Given absent/broken optional PDF tools, when preparing content, then approved text remains usable and PDF/ATS checks are `not_run` or failed, never passed by assumption.
- **E4-A5:** Given a parsed PDF with correct text, when visual layout has not been inspected, then visual review remains pending.
- **E4-A6:** Given a ready document, when downloaded/opened, then there is no external upload/message and the application remains unsent.

### Done criteria

- [x] Every factual assertion in an approved draft has sufficient profile evidence and language approval. Exact approved-wording path enforced and tested; real candidate draft acceptance remains E4.14.
- [x] No unresolved contradiction is presented as a supported achievement.
- [x] Optional rendering/check limitations are visible and do not block the manual text workflow.
- [ ] Candidate review of a real draft is recorded; no unrequested external action occurs. Synthetic review exercised; real review pending.

## 16. Delivery E5 — Schedule searches on the local PC

Priority P1. Depends on E3. Effort S/M; risk medium for duplicate runs/request accounting. User value: new observations arrive without starting every search manually.

### Requirements and design

One local application process owns scheduling and acquisition. A persistent schedule stores criteria, timezone and due times; the candidate selects frequency and enables it. Run only while the service/PC is active. Do not promise background operation with the PC off or paused.

Keep the first scheduler inside the running application; no new cloud automation, Windows scheduled task, auto-start installation or always-on service is required. Auto-start/Task Scheduler is a later optional operational improvement with its own authorization. Automatic execution means acquisition only, never automatic applications or messages.

### Task checklist

- [x] E5.01 Confirm chosen frequency at configuration time; keep proposed defaults labeled and scheduling initially disabled.
- [x] E5.02 Add RED tests using a fake clock for due times, restart, disabled schedule, source cooldown and simultaneous manual/scheduled requests.
- [x] E5.03 Implement persistent due/run state and one coordinator lock; retries and manual refresh share the same source budgets.
- [x] E5.04 On restart/resume, record missed runs and coalesce to at most one eligible catch-up run; never burst all missed intervals.
- [x] E5.05 Add start/stop/status UI, next run, last outcome and source-specific deferral reason.
- [x] E5.06 Keep review/outcome reminders local in the UI. No email, push service or external calendar integration.
- [x] E5.07 Test application shutdown/cancel/recovery without corrupting observations or leaving a permanently running state.
- [ ] E5.08 Observe one bounded real scheduled run with the PC awake, then a restart/missed-run scenario; record source attempts and results separately from fake-clock tests.
- [x] E5.09 Run checks and update plan/status and operational instructions.

### Acceptance scenarios

- **E5-A1:** Given one enabled due schedule and an awake running service, when due, then the same search service creates one run with the stored criteria.
- **E5-A2:** Given a manual run at the same time, when schedule fires, then duplicate acquisition is coalesced/deferred without bypassing quota.
- **E5-A3:** Given several missed intervals while the PC is off, when restarted, then missed state is visible and there is at most one eligible catch-up, not a request burst.
- **E5-A4:** Given a disabled schedule or blocked source, when time advances, then no prohibited request or external communication occurs.

### Done criteria

- [ ] Both manual and scheduled paths are observed; shared policy/locking is covered by integration tests.
- [x] PC/service availability limits and missed-run behavior are visible to the candidate.

## 17. Delivery E6 — Interviews, real outcomes, and feedback

Priority P1. Depends on E1; full measured matching/document cycle uses E2–E4. Effort M; risk low/medium. User value: the candidate knows the next action and can improve search/application decisions using actual evidence.

### Requirements and design

Extend application events/next actions; do not build a second CRM. Interview preparation packets include the posting snapshot, selected truthful project stories, known gaps, candidate questions, and a practice agenda in the relevant language. Store interview rounds, tasks, dates and feedback locally. Sending interview follow-ups or scheduling externally remains outside scope.

Outcome reports are descriptive. They distinguish recommendation decisions, prepared documents, actual submitted applications, responses, interview rounds and offers. Capture the time at risk before calling something a non-response.

### Task checklist

- [x] E6.01 Add candidate labels/reasons for reviewed job relevance and requirement-level corrections tied to evaluation versions.
- [x] E6.02 Add interview round events, local due actions, preparation notes and optional assistant packets grounded in approved project evidence.
- [x] E6.03 Add RED tests that drafts/readiness do not increase submitted counts, and repeat interviews do not duplicate application counts.
- [x] E6.04 Implement outcome views by submitted cohort, source, role, language and document version with explicit denominators/sample size.
- [x] E6.05 Record observation window and unresolved/pending outcomes; derived “no response after N days” is not a recruiter rejection.
- [x] E6.06 Add reviewed false positives, confirmed duplicate decisions, source failures and missing-fact rates to a small quality report.
- [ ] E6.07 Compare a candidate-selected set of real jobs against their labels; keep synthetic fixture results in a different section.
- [ ] E6.08 Review results with the candidate before changing matching rules or source allocation; preserve prior rule versions.
- [ ] E6.09 Update the same plan with measured bottlenecks and prioritized next improvements, without attributing causality to a small uncontrolled sample.

### Acceptance scenarios

- **E6-A1:** Given prepared but unsent records, when reporting conversion, then they are excluded from the submitted denominator.
- **E6-A2:** Given an interview invitation, when a preparation packet is created, then stories cite approved claims and gaps remain visible.
- **E6-A3:** Given a recently submitted application and no reply, when reporting outcomes, then it remains pending with elapsed time; no rejection is fabricated.
- **E6-A4:** Given a rule change, when comparing old/new recommendations, then labels and evaluations retain their original versions and sample definitions.

### Done criteria

- [ ] Candidate can follow a real application through next actions/interview/outcome without fabricated state transitions.
- [ ] At least one reviewed result report states the real sample and observation period, even if the sample is too small for conclusions.

## 18. Verification commands and implementation evidence

### 18.1 Existing commands, observed during planning

Run from the repository root:

```powershell
python tools/lint_skills.py
python tools/security_guards.py
```

For source typechecks, use each package's actual script:

```powershell
$cliPackages = @(
  'linkedin-search', 'freehire-search', 'arc-search', 'getonboard-search',
  'remoteok-search', 'remotive-search', 'indeed-search', 'glassdoor-search',
  'google-ats-search', 'flexjobs-search', 'job-scraper'
)
foreach ($cliPackage in $cliPackages) {
  Push-Location -LiteralPath (Join-Path '.opencode\skills' ($cliPackage + '\cli'))
  try {
    bun run typecheck
    if ($LASTEXITCODE -ne 0) { throw ('Typecheck failed: ' + $cliPackage) }
  } finally { Pop-Location }
}
```

Existing suites use the same loop pattern with `bun test --timeout 30000` for `linkedin-search`, `freehire-search`, `indeed-search`, `glassdoor-search`, `google-ats-search`, `flexjobs-search`, and `job-scraper`. Add the newly tested adapters when their suites exist. Expected success: exit 0 and no failed assertions; record the known Bun diagnostic separately until resolved. No test implies live portal permission.

Current commands require E0's packaging repair for reproducible clean-source use. Do not call a fresh checkout supported until it was actually exercised.

### 18.2 New app scripts to introduce in E0

| Proposed command | Required meaning | Evidence before claiming success |
| --- | --- | --- |
| `bun run --cwd app test` | Offline domain/service/integration assertions, no real-job mutation | Actual RED/GREEN logs for changed behavior and regression output |
| `bun run --cwd app typecheck` | Strict source and test typecheck | Exit 0 with no ignored diagnostics |
| `bun run --cwd app build` | Build the tested server/HTML assets into ignored `app/dist/` | Exit 0, built-app smoke; build alone is not a runtime test |
| `bun run --cwd app dev` | Local development loopback server | Observed UI/API behavior on the candidate's PC |
| `bun run --cwd app start` | Tested non-development local start | Correct host binding and persistent data after restart |

These scripts do not exist at planning time. Their exact implementation must be documented and tested in E0, not simulated in this plan. Add a private scratch/output path and ignore rule before producing build/test artifacts.

For LaTeX verification in E4, the existing tool names are `lualatex`, `xelatex`, and `pdftotext`. Invoke them on controlled per-application or synthetic artifact paths with explicit working/output directories. Record exit status, log inspection, extracted text and visual review independently. Do not copy the legacy CI `|| true` pattern into a new pass criterion.

### 18.3 Shared release gate

- [ ] Relevant RED observed before behavior implementation.
- [ ] Targeted GREEN and affected regression suites observed; no unusable runner bypassed.
- [ ] Applicable lint/security/typecheck/build commands run with actual results recorded.
- [ ] Browser/runtime/live-source/document checks performed where required; skipped checks named explicitly.
- [ ] Data migrations/import/backup validated on disposable data before real records.
- [ ] `git diff --check` and final diff/scope review complete.
- [ ] No secrets, personal source content or generated application documents in the tracked diff.
- [x] Existing user changes preserved; no unauthorized commit/push/remote action.
- [ ] Same plan's delivery row, checkboxes and evidence log updated.

## 19. Quality evaluation and actual-result recording

### 19.1 Quality dimensions and proposed gates

Thresholds below are proposed release goals, not observed performance. Validate and adjust using candidate-labeled examples. A tiny dataset does not justify broad accuracy claims.

| Dimension | Measurement | Initial acceptance target / interpretation |
| --- | --- | --- |
| Profile grounding | Supported matches and approved draft assertions with sufficient valid claim/evidence links | 100%; no unsupported factual assertion accepted |
| Known exclusions | Reviewed confirmed mandatory blockers shown correctly | No hidden known blocker in the acceptance set |
| Unknown handling | Missing facts represented as unknown rather than invented pass/fail | 100% on the dedicated scenarios; review real cases separately |
| Recommendation usefulness | Candidate-labeled relevant+actionable jobs among the top k reviewed | Report precision at k with k/sample/date; proposed first review goal 7/10, not a guarantee |
| False negatives | Candidate-relevant jobs downgraded in a fixed reviewed pool | Record reason and rate in that pool; do not claim internet-wide recall |
| Dedup precision | Confirmed same-job pairs among automatic merges | No known false merge in acceptance data; review possible pairs manually |
| Dedup recall | Known duplicate pairs linked in a labeled test pool | Report only against that labeled pool |
| Freshness/provenance | Jobs with source URL, meaningful times, method/status and source lag shown | All captured jobs; publication date may explicitly be unknown |
| Source health | Successful/empty/partial/failed/deferred runs and actual attempts | All supported runs accounted for; failures never mislabeled empty |
| Document correctness | Evidence, language, extraction and visual checks separately recorded | No “ATS pass” or “visually checked” claim without the actual check |
| Workflow integrity | Submitted/outcome counts with real candidate events | No draft counted as sent; unknown outcomes remain unknown |
| Practical effort | Candidate time per reviewed vacancy/application before and after use | Measure a small comparable task set; describe differences and limitations |

### 19.2 Evaluation sets

1. **Synthetic regression fixtures:** at least 20 varied scenarios spanning both languages, internship/junior roles, remote restrictions, missing salary, proficiency ambiguity, contradictory evidence, duplicates, stale packets and source failures. Clearly label them synthetic; they are not scraped opportunities or hiring outcomes.
2. **Candidate-labeled real pool:** begin with 10–20 candidate-selected/reviewed opportunities when available; retain source and observation time. Fewer real examples are acceptable for initial use, but report the actual count and uncertainty. Keep private examples out of Git unless sanitized and authorized.
3. **Later comparison pool:** freeze profile/rules/posting versions and compare changes on the same labels before changing default ranking. Document disagreements and false-positive/negative reasons.

Do not use the assistant's own favorable explanation as a human ground-truth label. Candidate relevance and employer response are distinct outcomes.

### 19.3 Real outcome funnel and event data

Capture unique vacancy/application IDs; discovery source(s); evaluation/profile/rule/document versions; candidate decision/reason; submitted time/method/evidence; reply time/type; interview rounds; offer/rejection/withdrawal events; next action and relevant notes.

Report separate counts for discovered, reviewed, shortlisted, preparing, submitted, replied, interviewed and offered. Example response rate: applications with a recorded employer response divided by submitted applications in a stated cohort/window. Show counts next to percentages. Define a maturity window, such as 14 days, as a reporting choice, not a universal employer response deadline. Recent submissions remain pending. A reply may be a rejection; a submission to multiple sources for the same vacancy is not multiple successful applications.

Do not optimize only application volume. Review reasons for rejected recommendations, missing qualifications, source reach, document quality, candidate effort and interviews per actual submission. Employer decisions depend on factors outside the tool; descriptive changes do not establish that the product caused more interviews.

## 20. Future improvements: why, cost, and adoption trigger

The candidate explicitly requested preserving improvement possibilities and their rationale. None is required or authorized now.

| Improvement | Why it could help | Cost / difficulty / limits | Adopt when |
| --- | --- | --- | --- |
| Sanctioned ChatGPT plan integration | Reduce manual packet handoff using the existing account where eligible | Account/authorization/preview constraints; engineering and security work; service limits still apply | Manual handoff is a measured bottleneck and current official flow works for this local client |
| Paid API provider | More predictable application-controlled calls, structured retries and budget reporting | Variable usage cost; quote current provider rates against measured requests/tokens; no amount approved | Candidate authorizes spend and the saved effort justifies a hard cap |
| Additional permitted sources / employer ATS watchlist | Improve LatAm/local coverage and reach employers absent from current feeds | Per-source policy/contract maintenance; APIs are employer-scoped and may have quotas | Reviewed misses show a specific source would add suitable junior/internship jobs |
| Official university/company opportunity feeds | Improve practice eligibility and Cúcuta coverage | Availability/permission unknown; may remain candidate-assisted manual import | Candidate identifies an accessible authorized channel |
| DOCX/PDF ingestion helpers | Reduce initial/profile-update typing | Parser dependencies, layout/OCR and evidence-locator complexity; human confirmation still required | Repeated updates make manual structured import costly |
| Automatic PDF layout inspection | Catch overflow, orphan headings and page-budget problems earlier | Rendering/tooling complexity; automated detection still needs human review | E4 compilation/content checks are reliable and layout issues recur |
| Relevance-aware CV trimming | Preserve the strongest supported material within a page budget | Requires transparent content ranking and candidate review | Real drafts repeatedly exceed the chosen page budget |
| Improved matcher/semantic retrieval | Recover terminology variants that deterministic rules miss | Local model hardware or API cost, evaluation burden and false confidence risk | A labeled error set demonstrates a specific unresolved retrieval problem |
| Optional auto-start / Windows scheduler | Keep collection available without manually starting the app | OS configuration, wake/restart behavior and overlap testing; PC still needs availability | E5 is useful and missed runs are an actual issue; setup separately authorized |
| Hosted access / sync | Access away from the PC or support multiple devices | Hosting/auth/backup/privacy cost and free-tier limits; currently unnecessary | Candidate changes the PC-only requirement and approves a destination/operation |

No generic rebuild, bigger framework, paid database, or higher subscription is justified by the current requirements alone. Revisit the same plan with evidence when a trigger occurs.

## 21. Coordination, task ownership, and stopping conditions

### 21.1 Execution order

```text
Implementation authorization
  -> E0 reproducibility/runtime foundation
  -> E1 first usable manual workspace
  -> E2 evidence-based comparison
       -> E3 admitted manual acquisition -> E5 local schedule
       -> E4 versioned candidatures
  -> E6 outcome loop (basic events can extend E1 earlier)
```

Do not wait for E3, all portals, PDF repair or direct AI integration to use E1. Keep each delivery reviewable and independently releasable. Re-estimate after E0/E1 rather than promise a calendar schedule before implementation evidence exists.

### 21.2 Agent assignment and handoff

- One lead owns this plan, the contracts and SQLite migrations; coordinate schema/interface changes before parallel edits.
- A source worker may own `app/src/acquisition/**` and source fixtures after core contracts stabilize.
- A document worker may own `services/documents.ts`, artifact contracts/UI and template integration after E2; do not let it edit source acquisition.
- A reviewer checks evidence/state invariants and performs a cold read of the selected delivery. Review is not permission to send or publish.
- UI/domain work can be split only with explicit file ownership; avoid concurrent edits to `contracts.ts`, migrations, `routes.ts` and the plan.
- Each task handoff states delivery/task IDs, current authorized scope, relevant files, protected user work, exact verification and required return evidence.
- If a worker finds a different architecture necessary, report the evidence and update this plan before broadening implementation.

Task states: `TODO`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `DEFERRED`. Use `[x]` only for DONE. Record partially completed tasks as open with a note; a passing subtask does not complete the delivery.

Handoff entry to append after each authorized work session:

```text
Date / delivery / task IDs:
Authorization and owner:
Actual behavior changed:
Files changed (including preserved user work):
RED evidence:
GREEN / regression / runtime evidence:
Failed, skipped or pending checks:
Open decisions and next smallest task:
Plan changes and rationale:
```

### 21.3 Stop affected work and report when

- The user has not authorized implementation of the selected work, or a required host/repository approval is missing.
- The relevant code/ignored local dependencies differ materially from the planning assumptions and cannot be reconciled within the delivery scope.
- A test runner is absent/unusable, a required check remains failed, or repeated failures reveal an unexamined assumption. Do not fabricate RED/GREEN or lower the gate.
- Source permission/contract is unknown or prohibited, authentication is required unexpectedly, or an external site presents a block. Disable that adapter; continue independent manual workflow work.
- A claim lacks evidence, has contradictory evidence, or requires candidate input. Stop that claim's promotion/drafting, not unrelated product work.
- An action would send/upload documents, message someone, use private credentials, install persistent OS automation, or publish data beyond the authorized scope.
- A change would weaken security/review controls, erase existing data, or overwrite user changes.
- A broader framework/database/provider migration seems necessary. Present the specific evidence and revise this same plan before proceeding.

## 22. Planning completion and next action

- [x] Gather candidate goals, conditions, budget and usage preferences one question at a time.
- [x] Inspect the existing working tree and distinguish code from assistant procedures.
- [x] Identify reuse, concrete gaps and source-policy constraints with evidence.
- [x] Propose a minimal local architecture and alternatives/cost boundaries.
- [x] Divide implementation into usable deliveries with requirements, acceptance scenarios, design and task checklists.
- [x] Define recommendation-quality checks and actual-outcome recording.
- [x] Preserve future improvements and their rationale without making them initial dependencies.
- [x] Obtain explicit authorization for the first implementation delivery.
- [ ] Execute E0, then deliver the E1 manual workspace before expanding automation.

Historical planning note, 2026-11-10 (superseded by the authorized implementation below): at the planning checkpoint only this Markdown plan existed for the initiative. Application code has since been implemented and verified as recorded in section 0 and the final verification checkpoint. Existing profile/CV sources remain unchanged.

Cold-review revision, 2026-11-10: clarified nested-ignore precedence, nonempty reviewed requirement inventories, server-only database/coordinator ownership, unassessed acquisition results, and evidence retention/restore. These are design corrections to this plan, not implemented behavior. Document readback checks validate task/scenario uniqueness and structure only; they do not validate the proposed application.


### Implementation evidence — 2026-11-10 (ongoing)

- Resumed verification after the temporary automatic-review usage failure. RED confirmed that schema version 999 was silently reset to 1; GREEN foundation suite: 4 tests, 14 assertions. Opening a newer schema now fails before any migration/WAL mutation, closes SQLite and releases ownership. Existing records remain untouched.
- E1.12 artifact-reference restore gap closed with observed RED/GREEN: isolated restore verifies each stored Markdown/PDF path and expected content hash, rejects escaping paths, and reports missing references even when the backup manifest itself matches the copied files. Targeted document suite: 1 pass, 15 assertions. Active data is not overwritten.
- E2 queue now sorts current tiers before pagination, newest captures within a tier and aliases last. Stale recommendations disappear from the active projection; immutable evaluation history remains. RED/GREEN observed for queue ordering and changed-profile freshness. Junior alignment is still candidate-reviewed through role requirements, not inferred from titles.
- E1/E4 contact records are explicitly approved, versioned and separate from profile evidence; packets exclude them. A document includes one frozen approved contact only if selected. Draft preview shows exact wording and added/removed claims without creating artifacts; save validates the preview input hash. UI supports selected-claim drafts and structured JSON proposals, separate content approval, readiness and explicit submitted-artifact selection.
- E4 actual PDF RED exposed missing contacts. Updated CV single-column template and reused `cover_letters/cover.cls` for letters; fixed empty optional fields in generated TeX without editing the legacy class. Lua retains safer/no-shell-escape mode. Deliberate architecture adjustment: do not load moderncv/fontspec in the Lua safer path, since the earlier actual run proved fontspec requires disabled Lua facilities. The legacy moderncv template remains available in the manual workflow. No installer/security restriction was relaxed.
- E4 PDF GREEN: optional live suite 2 passed, 13 assertions; Lua CV and Xe letter preserve approved text/name/email; both one-page synthetic PDFs rendered and visually inspected with no clipping/overlap. Page budget and overfull-box warnings are separately recorded. This does not establish quality/layout of a real candidate CV.
- E6 grouped submitted-cohort reports now cover source/role/language and explicitly candidate-asserted artifact IDs. Missing document selection remains not_recorded; prepared versions never imply sending. Submission snapshots preserve posting/profile IDs. Quality report counts latest human label per frozen evaluation, unknown labels, source failures/deferrals/cache, duplicate decisions and missing-fact fractions; no real quality/sample/benefit claim is available.
- E2 rule correction under TDD: preferred-only gaps no longer displace a fully supported mandatory inventory; unknown practice authorization still needs information, and technical claims cannot prove enrollment/authorization. Rules version advances to deterministic-v2, invalidating older live recommendations rather than silently reinterpreting their snapshots.
- E1 source reconciliation completed read-only: all seven private Markdown files and the supplied DOCX were read locally (DOCX text only; no layout review/edit/import). Profile and CV both repeat Docker isolation; the earlier public-code contradiction remains unresolved. Profile wording is conversational English versus CV B1, which are not automatically equivalent. CV Django/DRF backend statements still lack reviewed authorized supporting artifacts. Old search queries include Middle/DevOps beyond the candidate-confirmed internship/junior/backend priority. The UI presents these findings; no real statement was promoted, no contact data was copied into evidence, and sources remain unchanged.
- E4 reviewer loop RED/GREEN and browser cycle: generated an exact artifact/profile/posting/hash packet with contacts omitted; accepted a synthetic structured response only after preview and explicit acceptance, creating version 2 while preserving version 1. New wording, unknown citations, unsupported fields/company assertions and stale sources are rejected. This is a tested handoff contract, not an independently conducted hiring review or external company research.
- E4 literal keyword coverage is linked to reviewed requirement IDs and selected approved claims. Actual Lua/Xe smoke: 2 passed, 17 assertions; Java present/supported, Docker visibly missing/unsupported and never inserted. Coverage is not an ATS score. Text extraction, retained contact readback, page budget and visual review remain distinct.
- E1/E3 import compatibility RED/GREEN: old imports no longer approve an assumed language; source records predating the review marker are conservatively pending at the service boundary. Explicit candidate language review creates a new dated observation. Tests: workspace 10 passed/66 assertions, acquisition 12 passed/37 assertions at this checkpoint.
- Browser evidence on ignored disposable state: source attribution/original URL, contact opt-in, document preview/diff/save/content approval/compile, actual PDF page inspection, comparison with incomplete inventory staying needs_information, report with zero submissions, consistent backup and isolated restore all observed. No browser console errors reported. Source cache from the earlier bounded smoke was reused; no new live collection was initiated in this resumed browser pass.
- Test limitation: an earlier concurrency test ran before the sourceTransport injection was wired and timed out; it may have attempted one Remotive request in disposable state. No outcome retained. Injection was then fixed and subsequent regression/snapshot runs used explicit fixtures. Do not describe every historical test execution as offline.
- Windows terminal teardown limitation observed: this tool's Ctrl+C can terminate the process tree before signal cleanup, leaving owner.lock. Both test owner PIDs were verified absent before removing only their exact synthetic lock files. No age-based recovery/automatic lock bypass was introduced. SETUP.md explains verified offline recovery; normal shutdown/restart ownership is tested independently through close().

- Authorization: candidate requested implementation and continuous plan updates. Owner: current lead; no commits or external submissions authorized/performed. Existing dirty/untracked work preserved. HEAD remains `9b63939`.
- E0 packaging RED: `python tools/test_source_package.py` failed because arc CLI manifest was ignored. GREEN after anchoring generated-root exclusions in `.opencode/.gitignore`; all eleven manifests and text locks are now eligible, root generated manifests/dependencies/private fixtures remain excluded. No files staged.
- E0 runtime RED: foundation suite failed on missing database/server modules. GREEN: Windows Bun 1.3.14; SQLite restart/rollback, bundled HTML/JS, hostile Host/Origin rejection, and separate-process ownership rejection passed. CLI calls the running loopback server.
- EPERM investigation using systematic debugging: existing job-scraper 7 tests pass with an EPERM directory-read diagnostic in sandbox; same command outside sandbox passes without it. App subprocess tests/build are also blocked by sandbox EPERM and pass outside it. This identifies the sandbox boundary; no Bun source patch or stderr suppression was used.
- Dependencies: all eleven local manifests and locks inspected; no install lifecycle/trusted dependency hooks found. App pins TypeScript 5.9.3 and @types/bun 1.3.14; no runtime dependencies. Frozen clean-source verification remains pending.
- E1 RED/GREEN cycles: missing service/method failures observed for claims, job snapshots, application events, assistant notes, import and backup; targeted GREEN after each implementation. HTTP flow RED returned 404 before routes; GREEN verifies explicit submission and rejection of oversized input plus CLI reuse. Latest app regression: 10 pass, 0 fail, 65 assertions. Typecheck/build final results will be recorded after UI integration.
- Evidence retention is explicitly approved per excerpt; immutable hash-addressed excerpts are rechecked on use. External-only evidence stays ineligible. Backup pauses the synchronous writer, checkpoints/closes SQLite while retaining ownership, copies private content and reopens; separate disposable restore compares counts/hashes/retained evidence. Artifact-reference restore is pending E4.
- Architecture adjustment: the first forward SQLite schema uses a validated JSON record table, parent foreign keys and indexed kinds, as permitted in section 9; introduce additional schema migrations when actual queries need them.
- Modern web guidance retrieved for forms, untrusted content and accessibility. UI uses native controls and text nodes, requiring no HTML sanitizer dependency. Initial palette: navy #182f43, pale blue #edf3f8, white #ffffff, teal #176257, muted blue #526779. Segoe UI provides local Windows typography; vacancy list/detail and separate profile/application forms emphasize reviewing source evidence. No external fonts, analytics or CDNs.
- Pending: actual UI/browser walkthrough, clean-source snapshot checks, private-profile reconciliation approval, real candidate-approved claims, E2–E6. Source policies and real-job quality have not been revalidated in this implementation session.

- Additional E0 runtime evidence: the initial production command failed with `Bundled file ... not found` although build exited 0. Reproduced RED in `tests/built.test.ts`; starting the pinned Bun build from `dist/` fixes resolution. GREEN: documented start serves HTML and its actual JavaScript asset. Windows wrapper-process teardown was isolated and the smoke now controls the server process directly.
- Sanitized current-source snapshot `app/.scratch/source-f84c5d9d-842f-48bd-a9a0-aafdcd65f1f9`: no copied node_modules or private data; frozen installs and strict source checks passed for app plus all eleven CLIs; existing CLI suites total 73 passed, app 10 passed at that snapshot. This predates the production-command regression fix, so final snapshot verification remains required.
- UI and HTTP manual flow are implemented: profile source review/claim entry, vacancy capture/details/history, preparation/timeline/next actions, explicit completed-submission form, reviewed assistant notes, import preview/classification, private backup and isolated verification. Latest checks before browser review: app 10 tests/65 assertions, typecheck and build passed. Browser walkthrough is underway on disposable synthetic data; no real claims were approved.

- E2 RED/GREEN: inventory gate initially missing; known geographic exclusion initially returned needs_information; project years and B1/B2 initially returned recommended incorrectly; version read/override initially missing. Relevant failures were observed before each implementation. GREEN targeted fixtures now cover explicit geographic blockers, B1/B2/vague proficiency, professional years versus academic work, no salary floor, missing drafting language, conflicted evidence, immutable snapshots and separate candidate overrides. Candidate-selected real evaluation pool remains empty; no accuracy estimate is available.
- E1 browser walkthrough on disposable data: captured a synthetic Spanish internship, preserved unknown salary/date, rendered script-shaped text without setting its test global, created a preparing record, saved a next action, added an explicitly synthetic approved claim and previewed its selected-claim assistant packet. Profile disclosure was exercised by keyboard (Enter). No real profile confirmation or external submission occurred. Browser screenshots stay under ignored app/.scratch/. The accessibility tool returned 0 passes as well as 0 violations; that output is not treated as a completed accessibility audit.

- E2 comparison UI implemented: candidate enters exact requirements, priorities, outcomes, evidence links and structured country/CEFR/modality/years facts; explicit inventory/complete/role review controls; displays coverage denominators, evidence locators, language limitations, stale history and independent override rationale. App regression 17 pass/94 assertions and strict typecheck passed. Browser verification of this new comparison view is pending.
- E3 admission review 2026-11-10: [Remotive official API policy](https://github.com/remotive-com/remote-jobs-api) still documents public GET, attribution/original links, 24-hour publication delay, max four daily requests guidance and blocking excessive requests. [RemoteOK official feed FAQ](https://remoteok.com/faq) still identifies free unauthenticated JSON/RSS with credit/original-post links. Chosen six-hour cache/cooldown is a local conservative policy, not RemoteOK's published quota. No live feed request made yet. GetOnBoard and all unreviewed sources remain disabled.

- E3 offline verification: 9 acquisition tests pass (shared cache and one attempt across query variants, source original/apply URL separation, partial source failure, Retry-After beyond the rolling day and restart, malformed JSON/feed versus valid empty response, blocked access, redirect rejection and cancellation persistence). Reused the existing pure Remotive/RemoteOK helpers; no old retrying network CLI is called.
- Governed HTTP currently makes at most one attempt per source/run, with a 15-second timeout, 8 MB bound and six-hour shared cooldown. There are no automatic retries; this conservative implementation choice is explicit, and retry-tuning remains part of E3.03. Feed data defaults to an unreviewed English posting-language assumption; working-language proficiency and country eligibility are never inferred. A candidate must review language before drafting.
- E3 web/CLI routes and source-health/history views are implemented. Supported /scrape instructions now route through the existing server and stop when unavailable. Legacy instructions remain intact as compatibility reference, explicitly outside the current execution path. Final app verification at this point: 26 pass, 0 fail, 119 assertions; strict typecheck passed. Live feed smoke, saved presets, duplicate merge/unmerge, browser source attribution, and full release acceptance remain pending.

- Bounded real source smoke, 2026-11-10 16:05 America/Bogota: one attempt each to Remotive software-dev and RemoteOK via the running server; both returned success. Backend text filtering yielded 1 and 15 records respectively (16 collected records, not 16 relevant recommendations). Only fixed public endpoints were requested; no candidate data, credentials or private documents transmitted. State is isolated in ignored app/.scratch/browser-data.
- E4 initial text path RED/GREEN: missing document service reproduced, then 12 assertions passed for exact approved language wording, unsupported metric/technology rejection, stale approval rejection, per-application immutable versions, same-company collision avoidance and no submission side effect. Content/compile/extraction/visual checks remain independent; PDF/extraction/visual are explicitly not_run. This is a content draft path, not yet full CV/letter template automation.
- E5 RED/GREEN: missing scheduler reproduced; 9 assertions pass for initially disabled schedules, explicit frequency selection, persisted due state/restart, missed-interval coalescing and shared manual/source cache. No Windows task/service installed; no real schedule enabled on the candidate's data.
- E6 RED/GREEN: missing report module reproduced; fixtures verify unique actual submission/response denominators, prepared records excluded, repeated interview rounds separated and recent silence pending. The UI reports current workspace counts separately from submitted-cohort outcomes, includes sample/window limitations and never equates silence with rejection. Real sample is currently zero.
- App regression now 29 passed/149 assertions with strict typecheck. New document/schedule/report UI paths are implemented; browser readback of these paths and final source snapshot/regression checks remain pending.

### Final engineering checkpoint — 2026-11-10

Earlier log entries are historical checkpoints, not the current pending list.
Section 0 and this checkpoint describe the current state.

- **Reproducibility:** `pwsh -NoProfile -File tools/verify_local_source.ps1` exited 0 on final eligible-source snapshot `app/.scratch/source-9a65929e-e716-46c0-98ea-6c8389366540`. No ignored node_modules/profile/documents/job data copied. Frozen installs and strict typechecks passed for app plus all eleven CLIs. App: **43 passed, 1 optional live-PDF test skipped, 0 failed, 229 assertions** across ten files. Existing CLI suites: **73 passed, 0 failed** across seven packages. Production bundle and actual HTML/JavaScript asset smoke passed.
- **Optional actual PDF check:** `JOBSEARCH_PDF_SMOKE=1 bun test tests/pdf.test.ts --timeout 120000` exited 0: **2 passed, 17 assertions**. Both engines compiled synthetic content, retained selected contact/approved wording, extracted Java and reported Docker as an unfilled gap. Template pages were rendered/inspected separately. No real CV is represented as approved by this evidence.
- **Structural/privacy/dependency checks:** skill lint passed (17 skills, 9 commands); security guards passed; source-package privacy test passed; `git diff --check` passed with ordinary LF/CRLF notices only. `bun audit` for the existing job-scraper exporter reported no known vulnerabilities. This is not a complete security audit. Existing CI changes were inspected and the new app job added; remote GitHub Actions and Linux runtime remain unobserved. Legacy LaTeX CI error handling was preserved, not claimed as newly verified.
- **Observed UI/runtime:** synthetic manual preparation, contact opt-in, document preview/diff/content approval, actual compilation, visual-review recording, exact-version reviewer packet → structured preview → accepted new version, incomplete-comparison gate, zero-submission report, backup and isolated restore. Original links/attribution for both saved live sources checked in the browser. No browser console errors observed. New reviewer wording is limited to selected approved claims; notes/company research are never silently promoted into document facts.
- **Ownership and cleanup:** isolated browser and test servers closed; no test listener remains on 3211/3212. Exact synthetic lock removed only after its recorded PID was verified absent. No production service/OS task was installed or left running. The normal workspace starts with the documented commands and its own ignored data directory; synthetic profiles remain confined to ignored scratch storage.
- **Preserved scope:** HEAD `9b63939`, no staging/commit/push/deploy/submission/employer message. Existing unrelated dirty/untracked work and original profile/CV/templates preserved. No paid API, remote account session or personal-file upload was used.

Remaining acceptance gates and deliberate deferrals:

| Task | Current state / next action |
| --- | --- |
| E1.13 | Candidate must approve real contribution, retained evidence and each wording variant; unresolved Docker/backend claims cannot be seeded as supported |
| E1.14 / E1 done | Candidate walkthrough with the approved real profile; synthetic flow already exercised |
| E2.11 / E6.07 | Candidate-selected real vacancy labels; current real evaluation sample is zero, so no accuracy estimate |
| E4.14 / E4 real review | Prepare/review a real candidate-approved document and inspect its exact final PDF; synthetic cycle passed |
| E5.08 | Candidate chooses/enables a 6/12/24-hour frequency; observe a due run/restart on the awake PC. No frequency inferred or schedule enabled |
| E6.08–09 / E6 done | Review actual labels/outcomes and measured bottlenecks before empirical tuning; no real submissions/responses fabricated |
| Optional app XLSX | Deferred. Markdown/JSON exports work; legacy XLSX exporter remains separate and tested, with explicit dependency ownership |
| Additional acquisition | GetOnBoard and eight-source automation remain disabled pending admission; manual capture remains available |
| Queue refinement | Current tier/newest/alias ordering works. Additional junior/freshness tie-breakers await structured candidate-confirmed alignment facts; title heuristics never create a recommendation |

The manual local release can be used now. The full roadmap remains **IN PROGRESS**
until the candidate-dependent real-data gates above have evidence; passing
synthetic engineering checks does not complete those gates.

### Follow-up execution and flow audit - 2026-11-10

The candidate requested execution, analysis, corrections and flow verification.
The existing dirty/untracked tree was preserved. See the
[flow verification report](verification-2026-11-10.md) for the matrix and evidence.

- Observed RED/GREEN for four regressions: schedule edits/disable during a run,
  disable while queued, document review after a posting change, and accepted
  notes that could not be retrieved after navigation/restart.
- Schedule execution rechecks current settings and preserves candidate edits.
  Reviewer packets/previews reject stale sources. Accepted notes are readable
  from the vacancy with version references and source-freshness warnings.
- Final app run including actual synthetic Lua/Xe PDF execution: **48 passed,
  0 failed, 261 assertions**; strict typecheck/build passed. Final source snapshot:
  app **47 passed, 1 optional skip**; existing CLI suites **73 passed**;
  frozen installs/types passed for app and all eleven CLI packages.
- Browser walkthrough covered all six sections, synthetic profile,
  capture/comparison/preparation, next action, PDF compile, reviewer acceptance,
  CSV import, backup/isolated restore, disabled schedule, saved criteria and
  accepted-note recovery/staleness. Selected accessibility scans had no
  violations; mobile results had no overflow.
- One bounded live request each to Remotive and RemoteOK returned 1 and 15
  unassessed records. No candidate data was transmitted or relevance inferred.
- External npx guidance execution was rejected by automatic review; official
  MDN reading was used instead. No approval/security controls were changed.
- Normal production service started separately on loopback 3210. Real profile,
  draft, label and wall-clock schedule acceptance remain pending above. No
employer message, submission, OS service, commit, push or deployment occurred.

### First delivery checkpoint — 2026-12-01

- Base `8a9bbfc`, linked worktree on `new-features`. The candidate authorized the first delivery: rolling vacancy dates, Ashby public boards with in-app alerts, and contact extraction from stored postings. No new subscription, credential or sending workflow.
- `GET /api/jobs` retains the default review order and pagination envelope. The explicit 6/24/72-hour views filter canonical vacancies before pagination. Original publication, last publication and first detection retain separate evidence; the monthly Market contract is unchanged.
- Ashby's [public posting contract](https://developers.ashbyhq.com/docs/public-job-posting-api) defines `publishedAt` as last publication and `workplaceType` as the modality. The watchlist uses local limits and shares the existing coordinator. Automatic refresh is opt-in, the baseline creates no alert, and unsuccessful reads leave the prior inventory intact. To reverse operation, pause the board; saved vacancies and applications remain.
- On-demand contact lookup reads the latest stored posting evidence, with a separate response from job exports and assistant packets. It displays the published excerpt and points to the official channel when a form is requested. Copy and navigation create no application events.
- RED established for each slice: unfiltered jobs page, missing watchlist endpoint, and missing contact endpoint. GREEN on Bun 1.3.14: `bun test --timeout 30000` (106 passed, 1 optional PDF test skipped, 0 failures), `bun run typecheck`, and `bun run build`. The tests use a fake clock and injected transport for Ashby. They cover baseline, partial responses, shared backoff and locking, opt-in recovery, restart, title edits, republication, alias/read state, expiry and confirmed submissions.
- Browser: synthetic workspace at 1366 and 375 px; added a board, observed loading and recovery after an incomplete response, opened one alert by keyboard, copied a published address, and checked both recency views. The mobile recency scan returned 23 axe-core passes and no violations. The isolated browser and server were closed. No employer board or destination was contacted.
- Live board behavior has not been verified. Greenhouse, contacts from separate official pages, startup funding signals and application-channel metrics remain outside this delivery.
