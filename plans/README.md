# Implementation Plans

El [plan 001](001-personal-jobsearch-product-roadmap.md) conserva el roadmap de
la app. El plan 002 describe la paridad de funcionalidades entre web y CLI.
Para ejecutar la versión del repositorio, consulta
[SETUP.md](../SETUP.md#personal-local-workspace).

Los planes 003–006 se añadieron el 2026-11-14 para corregir la fiabilidad del
flujo antes de ampliar capacidades. Los estados de la tabla corresponden a la
planificación original; comprueba cada criterio contra el código y las pruebas
actuales antes de retomar un plan.

## Orden y estado al planificar

| Plan | Title | Priority | Effort | Depends on | Status |
|---|---|---:|---:|---|---|
| [001](001-personal-jobsearch-product-roadmap.md) | Personal Job Search: Product Definition and Incremental Implementation Plan | P1 | L | — | IN PROGRESS |
| [002](002-cli-web-upstream-parity.md) | Make the CLI and web workspace feature-equivalent with upstream, including tested LinkedIn and Indeed portals | P1 | L | 001 E0–E6 baseline | TODO |
| [003](003-integridad-requisitos.md) | Integridad de citas, inventarios y correcciones versionadas | P1 | M | Base local 001 | TODO |
| [004](004-evidencia-y-evaluacion.md) | Evidencia, aprobaciones por idioma y evaluación de alcance real | P1 | L | 003 | TODO |
| [005](005-flujo-canonico-y-busqueda.md) | Flujo canónico y búsqueda derivada del perfil vigente | P1 | M | 003, 004 | TODO |
| [006](006-documentos-y-operacion-segura.md) | Entregables útiles, notas internas y operación segura | P1 | L | 003, 004, 005 | TODO |

Status values: `TODO`, `IN PROGRESS`, `DONE`, `BLOCKED` (with one-line reason),
`REJECTED` (with one-line rationale).

**Avance de 003 y 004:** la evaluación manual y la del asistente usan una lista
guardada por versión de publicación y perfil. La comparación de experiencia
profesional distingue el ámbito laboral y deja pendiente el requisito si falta
confirmarlo. Quedan fuera de esta entrega la reparación de datos históricos,
los requisitos compuestos y las confirmaciones de horario y salario.

## Dependency notes

- Plan 002 reuses the local SQLite, evidence, document, scheduler, and source
  policy foundations established in Plan 001. It must not replace them with the
  upstream flat-file model.
- LinkedIn/Indeed fixture and adapter contracts must be complete before their
  web activation, ranking detail hydration, or live smoke.
- The CLI/web parity harness must be green before adding the remaining upstream
  commands; otherwise new features will continue to diverge by transport.
- Priorizar 003 → 004 → 005 → 006 antes de nuevas expansiones de 002. No se
  sustituye el roadmap 001 ni se declara 002 completado. Reutilizar contratos y
  pruebas ya implementados en lugar de duplicarlos.
- `app/` y los planes ya están versionados. Para reproducir el entorno sin
  copiar datos privados, usa el procedimiento de verificación de
  [SETUP.md](../SETUP.md#personal-local-workspace).

## Evidencia de planificación (2026-11-14)

- HEAD: `9b63939`, más árbol local dirty/untracked inspeccionado.
- Typecheck instalado: `bun app/node_modules/typescript/bin/tsc -p app/tsconfig.json --noEmit`
  terminó sin errores.
- Baseline focalizado: `bun test ./app/tests/matching.test.ts ./app/tests/workspace.test.ts ./app/tests/documents.test.ts ./app/tests/provenance.test.ts ./app/tests/pdf.test.ts --timeout 30000`
  produjo **27 pass, 1 skip, 0 fail**, 155 aserciones. El skip es el smoke PDF
  opcional; no se inspeccionaron PDFs ni se probó visualmente la app.
- No se ejecutó suite completa, build, red de portales, migración de datos ni
  reparación de la postulación durante esta planificación.

## Hallazgos considerados y descartados como objetivo

- Activar todos los portales: no corrige búsqueda mal dirigida y viola la
  separación entre descubrimiento, admisión y opt-in.
- Ocultar todos los caveats: podría ocultar limitaciones sustantivas; 006 exige
  clasificación y wording revisado, conservando expediente interno.
- Convertir nativo a C2, cursos a experiencia de producción o soporte a años de
  desarrollo: no son normalizaciones seguras.
- Cambiar unknown a supported por intención de postular: confunde decisión con
  evidencia. 004 separa ambos conceptos.
- Suponer que un hash demuestra veracidad o una cita fiel: solo demuestra
  integridad de los bytes/valor almacenados.
- Reescritura total, nuevas integraciones y reparación automática de layout:
  fuera del alcance prioritario; mantener controles actuales.
