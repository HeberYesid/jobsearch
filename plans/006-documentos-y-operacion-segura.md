# Plan 006: Preparar entregables útiles sin filtrar notas internas ni ampliar permisos

> Plan pendiente. Separar hechos aprobados, forma del documento y notas de auditoría. No ocultar limitaciones que cambian una afirmación y no convertir datos externos en instrucciones ejecutables.

## Estado

- P1; esfuerzo L; riesgo MED/HIGH (contenido final y revisión).
- Categoría bug/tech-debt; confianza HIGH.
- Planificado en `9b63939` más árbol dirty, 2026-11-14.
- Depende de 003 y 004 para citas/claims y de 005 para contrato activo de apply.
- TODO; ejecución delegada bloqueada por herramientas asesoras de solo lectura.

## Estado actual y convenciones

- `app/src/services/documents.ts:125–128`: todo bloque debe coincidir exactamente con variante aprobada. Conservar esta garantía, no permitir prosa libre por atajo.
- `app/src/services/pdf.ts:52–57`: concatena texto y `claim.caveats`, con etiquetas por contexto; formación académica se etiqueta como proyecto. No existen secciones de CV.
- `app/src/services/documents.ts:144–148`: Markdown y hash representan texto/metadata, no versión del renderer. Cambiar plantilla puede cambiar el PDF sin nueva versión de artefacto.
- `app/src/services/documents.ts:34–56`: readiness comprueba el último CV exclusivamente y ya declara ese límite.
- `app/src/services/pdf.ts:88–94`: readback quita espacios; cobertura es literal, no score ATS. Ya hay supresión de guionado en las plantillas; no deshacerla sin pruebas.
- `app/tests/pdf.test.ts:19–40`: smoke opcional con frase corta, insuficiente para guionado/paginación/caveats.
- `app/src/server.ts:43–55`: existe cierre coordinado y señales SIGINT/SIGTERM. No hace falta matar todos los procesos Bun.
- `app/src/http/routes.ts:141–146`: revisión visual y contenido son operaciones independientes.

Patrón: `Documents.preview`→hash→artefacto inmutable; renderer TeX controlado con `texEscape`, `--no-shell-escape`, restricciones I/O, sin installer MiKTeX automático. Reviewer ligado a versión; cambios de wording requieren aprobación de perfil-idioma antes del documento.

## Alcance cerrado

- `app/src/services/documents.ts`, `app/src/services/pdf.ts`, `app/src/domain/applications.ts`
- `app/src/services/workspace.ts`, `app/src/http/routes.ts`
- `app/src/ui/client.ts` (solo entregables, preview, aprobaciones y readiness; sin restyling global)
- `app/src/server.ts` únicamente si tests prueban un defecto concreto de cierre existente
- `app/tests/documents.test.ts`, `app/tests/pdf.test.ts`, `app/tests/coordination.test.ts`, `app/tests/http.test.ts`
- Crear `app/tests/deliverables.test.ts`
- `.opencode/commands/apply.md`, `.opencode/agents/reviewer.md`, `SETUP.md`, `MANUAL_USUARIO.md`
- Templates compartidos `cover_letters/cover.cls` solo si una regresión sintética demuestra necesidad; conservar placeholders y verificar template legacy.

No introducir envío/form filling, login, nueva fuente, endpoint de kill/recovery, lectura de procesos ajenos, cambios de ACL, reescritura de PDFs viejos o datos reales. No generar respuestas personales a formularios sin revisión.

## Comandos y gates

Desde raíz: `bun test ./app/tests/deliverables.test.ts ./app/tests/documents.test.ts ./app/tests/pdf.test.ts ./app/tests/coordination.test.ts ./app/tests/http.test.ts --timeout 30000`.

Typecheck instalado: `bun app/node_modules/typescript/bin/tsc -p app/tsconfig.json --noEmit` (baseline observado exit 0). Baseline focalizado anterior: 27 pass, 1 PDF smoke skip, 0 fail.

Smoke manual local: `$env:JOBSEARCH_PDF_SMOKE='1'` y luego `bun test ./app/tests/pdf.test.ts --timeout 120000`; restaurar solo el valor de entorno anterior tras verificar. Si faltan compiladores/poppler, informar smoke bloqueado; tests unitarios no certifican PDF real.

Gate final desde `app/`: `bun test --timeout 30000`, `bun run typecheck`, `bun run build`. `python tools/lint_skills.py` y `python tools/security_guards.py` para instrucciones. No instalar dependencias ni descargar paquetes automáticamente para superar un bloqueo sin autorización.

## Pasos

### 1. Escribir regresiones RED

Fixture A: exige CV, cuatro respuestas y enlaces, dice "No cover letter needed". Fixture B: exige carta y prueba técnica. El paquete de A no requiere carta ni hereda prueba de B. Tener PDF de CV no completa A si faltan respuestas revisadas. No confundir carta no requerida con prohibida: exportarla voluntariamente puede ser posible, pero no bloquear ni recomendar adjuntarla sin necesidad.

Para presentación: formación no muestra "Academic project"; proyectos personales conservan distinción de empleo; "English B1" no agrega "Below B2"; notas internas "No Kubernetes in source materials" no salen al CV; una restricción sustantiva de alcance sí se mantiene en wording aprobado o bloquea generación si eliminarla induce a error.

Pruebas de consentimiento: guardar no aprueba contenido; generar no confirma inspección; preparar no cambia tier; descargar/ready nunca registra submitted.

Verificar RED con nuevos tests antes de cambiar servicios.

### 2. Versionar requisitos de entrega

Añadir inventario de entregables vinculado al snapshot, con required/optional/not_required y citas verificadas mediante 003. Formularios se preparan localmente, no se envían. Confirmar plan de preparación del candidato una vez con entregables y pendientes visibles.

Mantener `pdf_ready` como chequeo de CV compatible y mostrar su límite; añadir readiness del paquete con lista de entregables seleccionados/versiones/revisiones y estado global distinto. No afirmar completitud de un formulario no inspeccionado; su contenido sigue pendiente. No hacer que una carta opcional sea obligatoria por el template.

GREEN: fixtures A/B, paquetes incompletos y elección de documentos explícita; typecheck.

### 3. Separar notas internas de limitaciones sustantivas

Mantener notas/discrepancias completas en expediente/reviewer. No borrar campos legacy ni clasificar automáticamente todo caveat como prescindible. Para caveat legacy sin clasificación, exigir revisión o mantener comportamiento conservador, no ocultarlo en masa.

La clasificación nueva requiere aprobación específica: nota de auditoría interna frente a restricción que afecta verdad del texto. Restricción sustantiva debe formar parte del wording aprobado por idioma o acompañamiento explícito revisado. Ejemplos: proyecto personal, grado en curso, alcance no producción. No modificar `claim.variants` durante render ni aceptar texto nuevo solo porque cita un ID.

GREEN: ocultación solo de notas internas aprobadas, preservación de restricciones, rechazo de wording alterado, metadata de clasificación en preview/diff.

### 4. Componer CV/carta de forma controlada

Añadir estructura de documento (secciones, orden, títulos y bullets) con metadata sustentada y texto exacto aprobado. No inferir empresa/fechas ni clasificar proyecto como empleo. CV con experiencia, proyectos, educación, habilidades e idiomas; sin párrafos repetidos de auditoría.

Carta requiere redacciones narrativas aprobadas antes de ensamblar; no llamar "carta personalizada" a una lista de claims. Si no existen variantes narrativas, mostrar propuesta para aprobación por el flujo 004 y no usar texto libre como excepción. Datos de empresa deben tener procedencia separada; nunca se convierten en logros del candidato. No introducir motor TeX libre.

Guardar versión/hash de estructura/presentación y huella del renderer/templates en el manifest de render para explicar por qué un PDF cambia con el mismo artefacto. Nueva composición requiere nuevo artefacto y content review; inspección visual siempre ligada al hash PDF. No marcar visual antiguo como válido para render nuevo.

GREEN: pruebas de orden, categorías, cambio de template, staleness, readback y reviewers version-bound; ejecutar smoke sintético largo para guionado, enlaces, tildes, page budgets y firma sin página aislada.

### 5. Documentar operación segura y gates humanos

Apply no cambia app/código/plantillas ni reinicia servidor por iniciativa propia. Un fallo técnico se reporta con IDs y limita el alcance; mantenimiento requiere autorización correspondiente y tests. Parada habitual Ctrl+C al servidor propio o mecanismo ya soportado; no filtrar por nombre bun para matar procesos ni borrar locks por antigüedad.

Si un lock es huérfano, procedimiento manual offline: verificar identidad del propietario/proceso y actividad, respaldo conservando WAL cuando corresponda, recuperación revisada. No añadir auto-unlock por heurística ni endpoint HTTP de recuperación. Referenciar guía existente en lugar de copiar scripts peligrosos.

Una aprobación agrupada puede abarcar varios ítems si todos se mostraron completos, delimitados y versionados; no multiplicar preguntas por detalle técnico. Si control exige aceptación separada, conservarla. No reinterpretar después un "sí" de guardar como content review ni como override. Si no hay revisor obligatorio disponible, reportar ese gate pendiente, no presentarlo como ejecutado u opcional silenciosamente.

Verificar manualmente instrucciones/ejemplos y tests de coordinación ya existentes; no reiniciar el servidor real para probar.

## Terminado

- Paquete refleja entregables del snapshot correcto; PDF de CV verde no se presenta como postulación completa.
- CV no expone notas internas redundantes; restricciones esenciales y claims aprobados preservados.
- Preview representa estructura/contenido final; artefactos anteriores intactos, nuevos renders identifican template.
- Aprobaciones y envío explícitos; cero kill amplio, auto-unlock o contacto con empleadores.
- Tests, typecheck/build y smoke observados o bloqueos precisos declarados; layout visual no se certifica solo por extracción.
- Revisar diff, actualizar fila del índice; datos reales requieren backup, preview y aceptación propios.

## STOP y mantenimiento

Detener si un caveat no puede clasificarse sin decidir un hecho personal, si se necesita prosa no aprobada, si se pide ocultar un dato que cambia el sentido, o si una reparación requiere quitar seguridad. Sin claims suficientes, devolver pendientes concretos, no generar documento aparentemente listo.

No commit/push ni cambios fuera del scope. La delegación aislada necesita snapshot del árbol actual (app untracked), sin PII ni ignorados. Tests futuros de render deben usar párrafos largos y casos multilingües, no solo frases que nunca se parten.
