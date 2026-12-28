# Jobsearch · Seguimiento de candidaturas

Una vacante puede aparecer en varias fuentes. El proyecto conecta la captura de ofertas con el seguimiento de candidaturas en una aplicación local.

[Identidad de la vacante](app/src/domain/jobs.ts) · [Persistencia de observaciones](app/src/storage/database.ts)

Para probar el recorrido sin IA, crea un perfil de ejemplo, registra una vacante manual y sigue su postulación. La [guía visual](GUIA-PROYECTO.md) conecta la interfaz, la CLI y SQLite.

## Iniciar la app local

Solo necesitas [Bun](https://bun.sh/) **1.3.14**. Desde la raíz del repositorio:

```powershell
cd app
bun install --frozen-lockfile --ignore-scripts
bun run build
bun run start
```

Abre la URL que imprime la terminal, normalmente [http://127.0.0.1:3210](http://127.0.0.1:3210).
Mantén la terminal abierta mientras usas la app y pulsa `Ctrl+C` para cerrarla.
La app funciona manualmente sin OpenCode, claves de API ni LaTeX.
Consulta [SETUP.md](SETUP.md#personal-local-workspace) para verificar el arranque
y el [manual de usuario](MANUAL_USUARIO.md) para recorrer el flujo.

La [guía visual de arquitectura](GUIA-PROYECTO.md) muestra cómo se conectan la
web, la CLI y SQLite, y cómo funcionan la captura de vacantes, las postulaciones
y el análisis de mercado.

The local UI supports evidence-backed profile versions, manual vacancies,
reviewed comparisons, admitted API/RSS collection (Remotive, RemoteOK and We Work
Remotely), conditional low-volume public-page adapters for LinkedIn and Indeed,
assisted imports from alerts or saved `.eml`/HTML/text/URL/JSON,
optional local schedules, a **Mercado** dashboard, versioned text/PDF preparation,
explicit application history and private backups. Conditional and manual-only portals remain visible
with their policy state and never trigger private-account automation.
Existing profile files require reconciliation/approval; installation never
confirms their claims or sends applications.

The loopback CLI uses the same HTTP service. Run these examples from the
repository root in a second terminal. If the server selected another port,
set `JOBSEARCH_PORT` in that terminal first.

```powershell
bun app/src/cli.ts health
bun app/src/cli.ts search --source remotive,remoteok --query backend --format json
bun app/src/cli.ts search --source linkedin --query backend --location Remote --opt-in --format json
bun app/src/cli.ts detail --source linkedin 123456 --opt-in --format plain
bun app/src/cli.ts rank --all --top 10 --format json
bun app/src/cli.ts report --format html > report.html
```

Portal CLIs remain compatibility wrappers; the active app owns persistence, policy,
normalization and source outcomes. Conditional public-page access still needs
an explicit location and opt-in confirmation and never uses credentials,
cookies, account data or automatic submissions.

[![CI](https://github.com/HeberYesid/jobsearch/actions/workflows/ci.yml/badge.svg)](https://github.com/HeberYesid/jobsearch/actions/workflows/ci.yml)

AI-assisted job search framework: scrape postings, evaluate fit, draft tailored CV + cover letter in LaTeX, and ATS-check the output. Built for **OpenCode** and the **Latin American + remote international market**.

Adapted from [MadsLorentzen/ai-job-search](https://github.com/MadsLorentzen/ai-job-search) (Claude Code + Danish market).

## Flujo anterior de OpenCode (opcional)

### Prerequisites

- [Node.js](https://nodejs.org/) 20+
- [Bun](https://bun.sh/)
- [OpenCode](https://opencode.ai/)
- [OpenSpec](https://github.com/fission-ai/openspec): `npm install -g @fission-ai/openspec@latest`
- LaTeX (MiKTeX on Windows): `choco install miktex -y`
- poppler (ATS check): `choco install poppler -y`

Verify:
```powershell
lualatex --version; xelatex --version; pdftotext -v
```

### Usage

1. **Build your profile**: run `/setup` — drop files in `documents/`, paste your CV, or do a guided interview.
2. **Busca vacantes:** con la app local en ejecución, usa `/scrape` para buscar a través del servicio local. Las fuentes condicionales requieren ubicación y confirmación explícita.
3. **Export history**: run `/export-jobs` to write the accumulated results to `.xlsx`.
4. **Apply**: run `/apply <posting-url>` or `/apply` then paste the posting text.

### Workflow

```
/setup  →  /scrape  →  /apply
```

| Command | What it does |
|---------|-------------|
| `/setup` | Build your bilingual (ES + EN) candidate profile |
| `/scrape` | Consulta el servicio local; revisa los requisitos en la app antes de valorar el encaje |
| `/export-jobs` | Export accumulated job history to a real `.xlsx` workbook |
| `/apply` | Evaluate fit, draft CV + cover letter (LaTeX), review, compile, ATS check |

See [`AGENTS.md`](AGENTS.md) for full workflow rules, [`SETUP.md`](SETUP.md) for detailed setup instructions, and [`CONTRIBUTING.md`](CONTRIBUTING.md) for contribution guidelines.

### Features

- **Bilingual profile** (Spanish + English) — detects posting language, generates in that language
- **7-dimension fit evaluation** — skills, experience, culture, location, career alignment, modality, salary band
- **LaTeX output** — moderncv CV (lualatex) + custom cover letter class (xelatex)
- **ATS check** — pdftotext verification of contact details, reading order, keyword coverage
- **Drafter-reviewer** — a subagent with fresh context researches the company and critiques the draft
- **Honesty-first** — never fabricates skills; unsupported keywords become acknowledged gaps, not stuffing
- **Shareable** — templates use `[PLACEHOLDER]` tokens; your profile is gitignored

## License

[MIT](LICENSE)
