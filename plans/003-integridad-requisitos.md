# Plan 003: Vincular cada requisito a su publicación y conservar las correcciones

> Handoff para un implementador sin contexto previo. Este documento no representa cambios implementados. Ejecutar primero las pruebas RED, implementar el mínimo y observar GREEN. No modificar datos reales como parte de los tests.

## Estado y dependencias

- Prioridad: P1; esfuerzo: M; riesgo: MED (contratos de evaluación y compatibilidad).
- Categoría: bug. Confianza del hallazgo: HIGH.
- Planificado: 2026-11-14, commit `9b63939` más árbol dirty/untracked.
- Depende de: implementación local existente de 001; no requiere terminar 002.
- Estado: TODO; ejecución automática bloqueada en la sesión asesora por ausencia de ejecutor con escritura aislada.

## Problema y estado actual

Una ejecución mezcló una prueba técnica de una vacante con otra. El envelope del paquete era correcto, pero sus requisitos no pertenecían al texto de esa publicación. Las claves y hashes identifican versiones; no prueban pertenencia semántica ni fidelidad de citas.

- `app/src/services/assistant-packets.ts:69–78`, `previewRequirements`: valida envelope y claims seleccionados, pero no busca las citas dentro del snapshot.
- `app/src/domain/matching.ts:56`: `text: text(r.text, "requirement_text"), locator: text(r.locator, "posting_locator")` solo valida campos no vacíos.
- `app/src/services/workspace.ts:36–38`: `evaluate` recibe un array arbitrario de requisitos; también es una ruta manual independiente del import.
- `app/src/services/workspace.ts:52–59`: `reviewQuality` añade anotaciones; NO sustituye el inventario ni recalcula la evaluación.
- `app/src/services/assistant-packets.ts:80–86`: aceptar una propuesta produce un inventario `pending_review`, no una evaluación final.

Convenciones: `AppError` en `app/src/contracts.ts`; registros append-only con `id`, hashes y parent IDs; fixtures sintéticos con `Workspace`, `Store` temporal y cierre en `finally`, como `app/tests/workspace.test.ts:127–138`. Mantener el roadmap 001: datos externos no son instrucciones; aprobar inventario pertenece al candidato.

## Alcance cerrado

Modificar únicamente:
- `app/src/services/assistant-packets.ts`
- `app/src/services/workspace.ts`
- `app/src/domain/matching.ts`
- `app/src/http/routes.ts`
- `app/src/ui/client.ts` (solo construcción de payload de inventario, errores y enlaces a versiones)
- Crear `app/src/domain/requirement-provenance.ts`
- `app/tests/workspace.test.ts`, `app/tests/matching.test.ts`, `app/tests/http.test.ts`
- Crear `app/tests/requirement-provenance.test.ts`

Fuera de alcance: adquisición, ranking heurístico, rediseño visual, modificación SQLite directa, archivos de `profile/`, documentos y cualquier dato real. No eliminar evaluaciones históricas.

## Comandos y baseline

Desde la raíz:
- Typecheck instalado: `bun app/node_modules/typescript/bin/tsc -p app/tsconfig.json --noEmit` → exit 0 (observado el 2026-11-14).
- Baseline observado: `bun test ./app/tests/matching.test.ts ./app/tests/workspace.test.ts ./app/tests/documents.test.ts ./app/tests/provenance.test.ts ./app/tests/pdf.test.ts --timeout 30000` → 27 pass, 1 skip, 0 fail.
- Nuevos tests: `bun test ./app/tests/requirement-provenance.test.ts ./app/tests/workspace.test.ts ./app/tests/matching.test.ts ./app/tests/http.test.ts --timeout 30000` → todos pasan tras implementar; inicialmente deben fallar las regresiones nuevas.
- Gate final en `app/`: `bun test --timeout 30000`, `bun run typecheck`, `bun run build`. Son scripts declarados; no se ejecutaron íntegramente en la sesión asesora.

## Pasos

### 1. Escribir regresiones que fallen

Crear dos snapshots sintéticos: A con Python y formulario sin carta; B con prueba Next.js/Clerk. Importar en A una cita exclusiva de B debe fallar antes de persistir preview. Cubrir también `Workspace.evaluate` y HTTP, para impedir que la ruta manual eluda la comprobación.

Casos: cita correcta, cita ajena, cita vacía, múltiples ocurrencias, Unicode NFC y saltos de línea; actualización de snapshot invalida la referencia anterior. No quitar acentos ni guiones arbitrariamente para conseguir matches.

Verificar con el comando focalizado y conservar la salida RED; no introducir primero el fix.

### 2. Añadir procedencia explícita

El helper compartido debe localizar una cita exacta en el snapshot identificado por `job_observation_id`; permitir exclusivamente normalización NFC y espacios documentada y determinística. Derivar en servidor una referencia de coincidencia (hash del texto fuente y posición/ocurrencia) en lugar de confiar en un locator descriptivo aportado por el asistente.

`text` debe seguir siendo cita, no paráfrasis ni texto ensamblado. La interpretación, prioridad y justificación siguen separadas. Si una condición se infiere pero no tiene cita, mantenerla como pregunta/notas, no como requisito atribuido al empleador.

Aplicar la validación tanto al preview de imports como a evaluaciones manuales. Mantener códigos explícitos, por ejemplo `REQUIREMENT_QUOTE_NOT_IN_POSTING`, sin registrar el texto privado en errores.

Verificar los casos de pertenencia y ausencia de nuevas filas tras fallo.

### 3. Vincular evaluación e inventario revisado

Cuando se evalúe un inventario aceptado, recibir su ID y leer sus requisitos desde servidor. Rechazar inventario ajeno a perfil/vacante/snapshot, y rechazar payloads que intenten sustituir silenciosamente sus requisitos. La ruta manual puede seguir existiendo, pero crea y revisa su propio inventario versionado; no utiliza flags para fingir que el usuario revisó otro contenido.

Actualizar UI y HTTP sin duplicar reglas. Revisar los consumidores antes de cambiar el contrato. Los registros históricos continúan legibles; identificarlos como anteriores a la validación de procedencia, no migrarlos automáticamente a "verificados". Una anotación de calidad no modifica un resultado original.

Verificar tests HTTP de idempotencia y de rechazo de inventario cruzado, además de typecheck.

### 4. Preparar reparación humana, no ejecutarla silenciosamente

Para una postulación real afectada: usar exclusivamente servicio loopback activo, revisar snapshot vigente y crear propuesta corregida. Presentar diferencias: quitar condición ajena, incluir instrucciones de envío reales, conservar antiguo registro. Tras aprobación específica, aceptar inventario y crear nueva evaluación; conservar relación con anterior mediante metadata aditiva y motivo.

Antes de mutaciones reales, solicitar backup por la API y verificarlo. Si el servicio no está activo, detener este paso. No fabricar aprobación del perfil ni de la nueva evaluación. No registrar envío ni invalidar retrospectivamente PDFs sin explicar cambios de versión. Una nota de calidad sirve de auditoría, no de sustituto de la reparación.

Este paso permanece PENDIENTE hasta que el candidato vea y apruebe el contenido concreto. No incorporar nombres, contactos, URLs privadas o IDs reales a tests/planes.

## Criterios de terminado

- Cita de B bajo envelope de A falla por servicio y HTTP, incluso si IDs y hashes del envelope son válidos.
- Nueva evaluación de inventario aceptado no puede sustituir requisitos vía payload.
- Historial anterior permanece íntegro y no se certifica retroactivamente.
- Tests focalizados, suite completa, typecheck y build verdes; reportar skips y bloqueos.
- Reparación de datos reales informada por separado como realizada con aprobación o pendiente.
- Revisar diff solo de archivos permitidos y actualizar fila 003 en `plans/README.md`.

## STOP y mantenimiento

- Detener si el código difiere de los fragmentos, si hacen falta cambios fuera de alcance o si una migración exige reescribir historial.
- No usar un LLM para aprobar la pertenencia de una cita que falla el control determinístico.
- Si aparece `EPERM` del sandbox, reportar el gate bloqueado; no cambiar ACLs, permisos o procesos del equipo.
- No commitear, hacer push ni publicar sin autorización. El árbol tiene trabajo ajeno y `app/` aún es untracked; un worktree de HEAD no lo contiene. Requiere un snapshot de código actual autorizado, sin datos ignorados, antes de delegar.
- Futuros parsers deben conservar texto fuente además de texto limpio para poder reproducir referencias.
