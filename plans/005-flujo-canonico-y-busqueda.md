# Plan 005: Unificar los comandos y ejecutar búsquedas desde el perfil vigente

> Implementación pendiente; preservar trabajo ajeno y registrar RED/GREEN. No lanzar búsquedas reales, usar cuentas, introducir credenciales ni aprobar un portal para completar este plan.

## Estado

- P1, esfuerzo M, riesgo MED; categoría tech-debt; confianza HIGH.
- Planificado en `9b63939` + árbol dirty/untracked, 2026-11-14.
- Depende de 003 y 004 para contratos definitivos de aprobación/evaluación. Reutiliza 002, sin duplicar su expansión de capacidades.
- TODO; la sesión asesora carece de ejecutor con escritura aislada.

## Contexto verificado

- `.opencode/commands/setup.md:66–83` produce siete Markdown y promete búsquedas desde sus categorías; no prepara perfil canónico de app.
- `.opencode/commands/scrape.md:12–33` exige loopback pero muestra `search backend`; después conserva instrucciones legacy de descubrimiento, fallback y quick-fit.
- `.opencode/commands/apply.md:12–35` exige perfil versionado; el resto del documento conserva prerrequisitos Markdown y generación obligatoria CV+carta.
- `AGENTS.md:11–25` sigue describiendo el flujo legacy como principal.
- `app/src/services/search.ts:39–43` ya guarda presets; `execute:153–188` recibe keywords/sources y filtra registros, conservando `vacancy_ids` aunque sean ya existentes.
- `app/src/cli.ts:62–81` usa keywords del argumento y fuentes default; no traduce automáticamente las categorías del perfil en estrategia.
- `app/src/services/search.ts:161,180` usa OR local entre keywords; `runPortal:124` las une con espacios. No asumir semánticas de consulta equivalentes.

La arquitectura vigente es un servicio propietario, dos transportes y fuentes admitidas por registro; los CLIs legacy no habilitan fuentes. El skill instalado no es permiso de adquisición. Usar los patterns de `AppError`, `SearchCoordinator`, SourceHttp cache/budgets y tests de adquisición con transporte inyectado.

## Archivos permitidos

- `.opencode/commands/setup.md`, `.opencode/commands/scrape.md`, `.opencode/commands/apply.md`
- `.opencode/skills/job-scraper/SKILL.md`, `.opencode/skills/job-application-assistant/SKILL.md`
- `AGENTS.md`, `README.md`, `SETUP.md`, `CONTRIBUTING.md`
- `app/src/services/search.ts`, crear `app/src/services/search-strategy.ts`
- `app/src/services/search-contract.ts`, `app/src/cli.ts`, `app/src/http/routes.ts`
- `app/src/ui/client.ts` (solo presets, categoría, resultado de búsqueda y prerrequisitos)
- `app/tests/acquisition.test.ts`, `app/tests/cli_parity.test.ts`, `app/tests/http.test.ts`, crear `app/tests/search-strategy.test.ts`
- Crear `tools/test_workflow_contracts.py` para checks de documentación sin red.

No tocar parsers de portales, habilitaciones del registry, scheduler, estilos, datos privados, instrucciones globales instaladas ni ampliar features de 002.

## Comandos

Verificación focalizada propuesta: `bun test ./app/tests/search-strategy.test.ts ./app/tests/acquisition.test.ts ./app/tests/cli_parity.test.ts ./app/tests/http.test.ts --timeout 30000`.

Documentación: `python tools/test_workflow_contracts.py`, `python tools/lint_skills.py`, `python tools/security_guards.py` (los dos últimos ya están declarados en CI; no se observaron sus resultados en esta sesión).

Typecheck: `bun app/node_modules/typescript/bin/tsc -p app/tsconfig.json --noEmit` → baseline observado exit 0. Gate final en `app/`: `bun test --timeout 30000`, `bun run typecheck`, `bun run build`.

## Pasos

### 1. Definir estrategia con fixtures antes de implementar

RED: perfil con categorías junior backend/fullstack/prácticas produce plan de consultas por prioridad; broad incluye categorías adicionales, foco selecciona la correspondiente; overrides de una ejecución no modifican perfil; ausencia de perfil aprobado explica prerrequisito; ejemplos de documentación no se convierten en criterios del candidato.

La estrategia debe vivir en preferencias versionadas o presets explícitamente asociados a versión, no interpretar Markdown en cada búsqueda. Conservar keywords ES/EN y geografía sin inventar categorías, prioridad remoto, soporte como fallback ni preferencias que no declaró el candidato. Queries no son claims de dominio técnico.

Verificar RED con `search-strategy.test.ts`.

### 2. Orquestar el plan por el servidor existente

Preparar preview de categorías, consultas, fuentes y límites efectivos antes de ejecutar. Fuente default limitada a admitted/enabled; LinkedIn/Indeed requieren selección, ubicación y opt-in del intento según contrato existente. No guardar un opt-in permanente en presets ni activarlo por descubrimiento. Un servicio caído detiene adquisición, sin WebSearch/direct scraping alternativo.

Serializar llamadas respetando `SEARCH_BUSY`, cache compartida y presupuestos; no abrir segundo Store. No prometer seniority/ubicación que un feed no filtra; reportar filtros no soportados y separar triage de evaluación. Una búsqueda OR de varios términos no equivale a AND por unirlos: ejecutar las consultas planificadas con significado explícito por adaptador.

Añadir conteos de nuevos/existentes/actualizados/total únicos en resultados mediante clasificación real del servidor, antes/después de captura por identidad, sin considerar todo `vacancy_ids` como nuevo. Mantener outcome por fuente/run y degradaciones reales.

GREEN: transporte sintético, dos ejecuciones sobre mismo snapshot crean cero nuevos la segunda; ID repetido entre categorías se presenta una vez; cache no salta budgets; portal condicional sin opt-in no realiza requests.

### 3. Conectar CLI y web al mismo contrato

Reutilizar endpoints/servicio para plan y ejecución. Tests de paridad prueban iguales categorías, errores y outcomes. Mantener `search --query` explícito, sin convertir la palabra ilustrativa backend en default personal oculto. No añadir escritor local desde CLI.

Verificar paridad y typecheck; revisar tests existentes antes de actualizar expectativas.

### 4. Corregir instrucciones activas sin un segundo workflow ambiguo

`/setup`: fuentes→preview completo→aprobaciones diferenciadas→perfil app. Markdown es fuente/exportación; no copiar datos automáticamente como aprobados. `/scrape`: estrategia vigente y registry; `/apply`: snapshot/requisitos/entregables y preparación consciente, no CV+carta incondicionales. La regla bilingüe vigente conserva variantes independientes aprobadas; ausencia de traducción no es ausencia de habilidad. No cambiar esta política a traducción automática como parte del plan.

Extraer referencia histórica fuera del cuerpo ejecutable o enlazarla con rótulo inequívoco; no destruir el material legacy. Actualizar frontmatter que promete quick-fit/portales todos. Explicar servidor caído, ausencia de claims elegibles y gates de review sin loops de confirmaciones técnicas. Un "sí" solo autoriza lo que se mostró de forma concreta.

Crear unittest de documentos que detecte contratos activos contradictorios (fallback directo, Markdown como perfil gobernante, carta obligatoria, backend literal default) sin prohibir referencias históricas debidamente separadas. Es un check estructural, no evidencia runtime de comportamiento del LLM.

GREEN: tests de documentos, lint, security guards, suite/typecheck/build.

## Criterios de terminado

- Setup finaliza con perfil canónico o pendientes explícitos, nunca siete archivos como falsa prueba de elegibilidad.
- Categorías declaradas ejecutadas o fuentes/consultas omitidas explicadas; sin tier desde título/snippet.
- Segunda búsqueda repetida no se anuncia como vacantes nuevas.
- CLI/web misma semántica, ninguna red en tests ni ejecución automática de portales reales.
- Documentación activa consistente, histórico preservado, diff acotado e índice actualizado.

## STOP, git y mantenimiento

Detener si faltan preferencias necesarias o contratos 003/004, si se requiere activar una fuente o escribir datos reales, o si un campo de fuente no soporta un filtro prometido: informar limitación, no inventarlo. El árbol local tiene muchos cambios y app untracked; no reset/stash/clean, commit ni push. Delegación requiere snapshot actual autorizado y revisado sin ignorados privados.

Plan 002 sigue cubriendo CLI/help/portales generales; no implementar esas mejoras dos veces. Dar prioridad a esta corrección de flujo antes de nuevas integraciones.
