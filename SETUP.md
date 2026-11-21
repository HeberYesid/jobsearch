# Setup Guide

## Prerequisites

### Personal local workspace

Only Bun **1.3.14** is required for the local app. No OpenCode, OpenSpec,
API key, paid service, or LaTeX installation is required for its manual flow.

```powershell
cd app
bun install --frozen-lockfile --ignore-scripts
bun test
bun run typecheck
bun run build
bun run start
```

Open `http://127.0.0.1:3210`. `bun run dev` starts directly from source.
Private data lives in `job_scraper/local/`, independent of shell location.
Use `JOBSEARCH_PORT` for another port and `JOBSEARCH_DATA_DIR` for disposable
tests. Keep real data in the default ignored location. Close with Ctrl+C.
One process owns each data directory, regardless of port. A stale `owner.lock`
fails closed: inspect its PID and verify the previous process is no longer
active before removing that exact lock. Never delete an active owner's lock.

Start with **Mi perfil**: review the existing source files and reconciliation
notice, then approve only defensible claims and each available language variant.
Contacts are stored separately and included in a document only when selected.
No real profile claims are approved automatically by installation.

In **Vacantes**, paste a posting or review collected results. The comparison
requires a reviewed, complete requirement inventory before recommending. Feed
and legacy-import language assumptions require explicit review before drafting.
In **Postulaciones**, preview selected approved wording, review its changes and
save a version. Reviewer packets are manual exports with a strict version-bound
response import. New wording must first be approved in the profile.

Accepted assistant review/interview notes can be reopened in the vacancy's
**Notas del asistente aceptadas** disclosure. They survive restarts and remain
visible with a warning when their original sources require another review.

PDF rendering is optional: `lualatex`, `xelatex` and `pdftotext` must be on PATH
with their TeX packages/fonts already installed. The app disables shell escape
and MiKTeX package installation. CV uses a controlled single-column template
compatible with Lua safer mode; letters reuse `cover_letters/cover.cls`.
Compile, extraction, literal supported-keyword coverage, page budget and visual
review are separate checks. A synthetic PDF smoke can be run explicitly:

```powershell
$env:JOBSEARCH_PDF_SMOKE = '1'
bun test tests/pdf.test.ts --timeout 120000
Remove-Item Env:JOBSEARCH_PDF_SMOKE
```

The environment variable is opt-in; the normal offline suite skips actual TeX
execution. Text drafts remain usable if tools are absent. Readiness never
records submission. Select document versions only when reporting a genuine
completed external submission; no application is sent by this program.

**Buscar** uses registered public API/RSS sources with a six-hour cache/cooldown
and local cap of four attempts per source per rolling day. Remotive, RemoteOK and
We Work Remotely are admitted feeds. LinkedIn and Indeed are conditional
public-page adapters that require a location and explicit low-volume,
no-account opt-in; other conditional and manual-only sources expose their
policy state and require an import or explicit authorization. The schedule is
initially off; choose 6, 12 or 24 hours and enable it explicitly. The PC and app
must remain running; no OS service is installed. Missed intervals coalesce instead
of producing a burst of requests.

**Importar y respaldar** previews assisted `.eml`, HTML, text, URL and JSON source
captures as well as legacy JSON/CSV. It detects ATS links, keeps source and
application URLs separate, and requires confirmation for missing fields. Legacy
trackers still require row classification for ambiguous rows. Backups are private sibling snapshots; verification
restores to a disposable directory and checks counts, evidence and document/PDF
references. Verification never replaces the active workspace. Keep backups
private, since they contain the same personal material as the live directory.

The app exports Markdown and JSON reports. Optional app-to-XLSX projection is
deferred; the separate legacy exporter owns its `write-excel-file` dependency
and remains available for legacy seen-job history. The app does not borrow that
package's node_modules or claim the legacy export includes new SQLite events.

For reproducibility from the repository root, run
`pwsh -NoProfile -File tools/verify_local_source.ps1`. It copies only eligible
current source into `app/.scratch/`, performs frozen installs and checks the app
plus all eleven CLI packages without copying private data or ignored dependencies.

The sections below describe the legacy assistant/template workflow. OpenSpec
is historical and is not required for this initiative.

### Required

- **[Node.js](https://nodejs.org/) 20+** — runtime for OpenSpec and CLI tools
- **[Bun](https://bun.sh/)** — runtime for scraper CLIs
- **[OpenCode](https://opencode.ai/)** — the AI coding assistant that runs the slash commands
- **[OpenSpec](https://github.com/fission-ai/openspec)** — spec-driven development tool

```powershell
npm install -g @fission-ai/openspec@latest
```

### LaTeX (required for /apply)

Install MiKTeX (Windows) or TeX Live (Linux/macOS):

```powershell
choco install miktex -y
```

### poppler (optional — ATS check)

Install poppler for the ATS text-layer verification:

```powershell
choco install poppler -y
```

If poppler is not installed, `/apply` runs the ATS check in degraded mode (visual keyword review instead of text-layer extraction).

## Verification

Verify all tools are installed and accessible:

```powershell
node --version     # v20+
bun --version      # any recent version
openspec --version # @fission-ai/openspec
lualatex --version # MiKTeX / TeX Live
xelatex --version  # MiKTeX / TeX Live
pdftotext -v       # poppler (optional)
```

## First Run

1. **Build your profile** — run `/setup` in OpenCode:
   - **Path A**: Drop your CV, LinkedIn export, diplomas, references in `documents/` subfolders, then run `/setup`
   - **Path B**: Paste your CV text: `/setup <paste your CV here>`
   - **Path C**: Run `/setup` with no arguments for a guided interview

   Output lands in `profile/` (gitignored — your personal data never gets committed).

2. **Search for jobs** — run `/scrape`:
   ```
   /scrape                    # uses top 3 search categories from your profile
   /scrape broad              # runs all search categories
   /scrape data science       # focuses on a specific category
   /scrape --query "Bun developer" --location "Remote" --jobage 7
                              # one-run overrides; profile remains unchanged

   /export-jobs               # export accumulated history to XLSX
   ```

3. **Apply to a posting** — run `/apply`:
   ```
   /apply https://linkedin.com/jobs/view/1234567890/
   /apply                     # then paste the job posting text
   ```

   `/apply` will: evaluate fit (7 dimensions) → draft CV + cover letter in LaTeX → spawn a reviewer subagent → revise → compile PDFs → run ATS check.

## Fonts (LaTeX)

The CV and cover letter templates use **Lato** and **Raleway** fonts. Download them from Google Fonts and install system-wide, or place `.ttf` files in `cover_letters/OpenFonts/`. The templates use `IfFontExistsTF` fallback — if the fonts are missing, compilation still succeeds with default sans-serif.

## Troubleshooting

- **`lualatex` not found**: Ensure MiKTeX is installed and its bin directory is in your PATH. On Windows, run `Refresh-Path` or restart your terminal after installing.
- **`pdftotext` not found**: Install poppler (`choco install poppler -y`). The ATS check will work in degraded mode without it.
- **LaTeX compilation fails**: Check the `.log` file in the same directory as the `.tex` file. Common issues: missing packages (MiKTeX auto-installs on first run — allow it), font issues (templates have fallback).
- **`bun` command not found**: Install from [bun.sh](https://bun.sh/). The scraper CLIs require Bun to run. Without Bun, `/scrape` falls back to WebSearch.
