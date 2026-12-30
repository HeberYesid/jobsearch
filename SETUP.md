# Setup Guide

## Personal local workspace

Instala [Bun](https://bun.sh/) **1.3.14** y comprueba la versión con `bun --version`.
Para arrancar y usar el flujo manual no necesitas OpenCode, OpenSpec, claves
de API ni LaTeX. Ejecuta estos comandos desde la raíz del repositorio:

```powershell
cd app
bun install --frozen-lockfile --ignore-scripts
bun run build
bun run start
```

Abre la dirección que aparece después de `Local workspace:`. El puerto habitual
es `3210`; si está ocupado, el servidor intenta usar uno de los 20 siguientes.
Para comprobar que está listo, añade `/api/health` a esa dirección (por ejemplo,
[http://127.0.0.1:3210/api/health](http://127.0.0.1:3210/api/health)): la respuesta
debe incluir `"status": "ready"`. Deja la terminal abierta y cierra con `Ctrl+C`.

- **Desde el código fuente:** ejecuta `bun run dev` desde `app/` después de
  instalar las dependencias. No necesitas compilar.
- **Pruebas unitarias y de integración:** desde `app/`, ejecuta `bun run test`.
  Usa `bun run typecheck` para verificar los tipos, incluidos los de E2E.
- **Pruebas E2E:** con Node.js 20 o superior, ejecuta desde `app/`
  `bun run playwright install chromium` (la extensión necesita Chromium completo)
  y luego `bun run test:e2e`. Cada caso inicia un servidor local en un puerto
  libre con una base temporal y datos ficticios. Si falla, la traza se guarda en
  `app/.scratch/playwright/`. CI ejecuta las tres capas de pruebas.
- **Puerto:** fija `$env:JOBSEARCH_PORT = '3211'` en PowerShell antes de arrancar
  para solicitar otro puerto. Si usas la CLI, configura en su terminal el
  puerto efectivo que imprimió el servidor.
- **Datos:** por defecto se guardan en `job_scraper/local/` dentro del repositorio,
  fuera de Git. Para una prueba, fija `JOBSEARCH_DATA_DIR` a una ruta absoluta
  distinta. Esto separa el almacenamiento, pero **Revisar archivos existentes
  del perfil** sigue leyendo `profile/` del repositorio.
- **Bloqueo:** solo un proceso puede abrir cada directorio de datos, incluso con
  puertos distintos. Si queda un `owner.lock`, verifica que el proceso del PID
  registrado ya terminó antes de eliminar ese archivo concreto.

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
review are separate checks. A synthetic PDF smoke can be run from `app/`:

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
initially off; choose 6, 12 or 24 hours and enable it explicitly. The local
server checks due searches while running. On Windows you can install the optional
per-user task to collect while the server is closed. See [Programación local](MANUAL_USUARIO.md#programación-local)
for installation, status and removal. Missed intervals coalesce per search.

**Mercado** muestra tendencias y las ofertas que respaldan sus conteos. En
**Configurar búsquedas y actualización diaria** puedes habilitar las consultas de
red y la actualización diaria. Ambas están desactivadas en un espacio nuevo.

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

## Flujo anterior de OpenCode (opcional)

Las secciones siguientes corresponden a los comandos y plantillas de OpenCode.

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

### Verification

Verify all tools are installed and accessible:

```powershell
node --version     # v20+
bun --version      # 1.3.14 si también vas a usar la app local
openspec --version # @fission-ai/openspec
lualatex --version # MiKTeX / TeX Live
xelatex --version  # MiKTeX / TeX Live
pdftotext -v       # poppler (optional)
```

### First Run

1. **Build your profile** — run `/setup` in OpenCode:
   - **Path A**: Drop your CV, LinkedIn export, diplomas, references in `documents/` subfolders, then run `/setup`
   - **Path B**: Paste your CV text: `/setup <paste your CV here>`
   - **Path C**: Run `/setup` with no arguments for a guided interview

   Output lands in `profile/` (gitignored — your personal data never gets committed).

2. **Busca vacantes** — inicia la app y usa [`/scrape`](.opencode/commands/scrape.md)
   con el servicio local. `/export-jobs` exporta el historial anterior a XLSX;
   las vacantes de la base local no se incluyen en ese archivo.

3. **Apply to a posting** — run `/apply`:
   ```
   /apply https://linkedin.com/jobs/view/1234567890/
   /apply                     # then paste the job posting text
   ```

   `/apply` will: evaluate fit (7 dimensions) → draft CV + cover letter in LaTeX → spawn a reviewer subagent → revise → compile PDFs → run ATS check.

### Fonts (LaTeX)

The CV and cover letter templates use **Lato** and **Raleway** fonts. Download them from Google Fonts and install system-wide, or place `.ttf` files in `cover_letters/OpenFonts/`. The templates use `IfFontExistsTF` fallback — if the fonts are missing, compilation still succeeds with default sans-serif.

### Troubleshooting

- **`lualatex` not found**: Ensure MiKTeX is installed and its bin directory is in your PATH. On Windows, run `Refresh-Path` or restart your terminal after installing.
- **`pdftotext` not found**: Install poppler (`choco install poppler -y`). The ATS check will work in degraded mode without it.
- **LaTeX compilation fails**: Check the `.log` file in the same directory as the `.tex` file. Common issues: missing packages (MiKTeX auto-installs on first run — allow it), font issues (templates have fallback).
- **`bun` no se reconoce**: instala [Bun](https://bun.sh/) y vuelve a abrir la terminal. `/scrape` necesita que el servicio local esté en ejecución.
