# Plan 004: Separar declaraciones, aprobaciones y soporte real de requisitos

> Plan de implementación pendiente. No aprobar hechos personales en nombre del candidato. Aplicar RED/GREEN por tramo y usar exclusivamente fixtures sintéticos.

## Estado

- Prioridad P1; esfuerzo L; riesgo HIGH (elegibilidad y compatibilidad).
- Categoría bug; confianza HIGH. Planificado en `9b63939` + árbol dirty, 2026-11-14.
- Depende de 003 para nuevas evaluaciones; las pruebas aisladas de perfil pueden prepararse antes.
- TODO; ejecución delegada bloqueada en la sesión asesora por falta de ejecutor de escritura.

## Por qué

Guardar un extracto con hash conserva lo recibido, no prueba que sea fiel al documento ni que una habilidad se haya demostrado. El motor recibe outcomes del cliente y restringe solo ciertos alcances; actualmente soporte IT puede pasar el mínimo numérico de experiencia en desarrollo. Confirmar disponibilidad o salario no debería exigir un logro laboral utilizable en el CV.

## Estado actual verificado

- `app/src/domain/profile.ts:9–14`: claims con `context`, `evidence_status`, `variants`, `approved_languages`, `facts.professional_years`.
- `app/src/domain/profile.ts:41–45`: `declared` puede ser elegible; `conflicted` y `unresolved` no. **No prohibir toda autodeclaración**: conservar esta distinción intencional.
- `app/src/services/workspace.ts:227–233`: `hash: hash(excerpt)` y `availability` dependen del extracto recibido y permiso de retención, no del documento original.
- `app/src/domain/matching.ts:38–55`: `supported` exige claim elegible en todas las categorías; solo educación/autorización comprueban igualdad de categoría; años comparan número y contexto, no ocupación; salario no compara cifras ni monedas.
- `app/src/ui/client.ts:332–337`: un checkbox `confirmed` aprueba todas las variantes presentes mediante `approved_languages: confirmed ? [es && "es", en && "en"].filter(Boolean) : []`.
- Roadmap 001:120–151 distingue empleo, cursos, contribución, discrepancias y aprobación por idioma. Documenta contradicciones aún pendientes; no convertirlas en hechos resueltos ni afirmar que siguen vigentes sin revisar su versión.

Patrón de tests: `app/tests/matching.test.ts` y `workspace.test.ts`, Stores temporales, cierre y cleanup en `afterEach`/`finally`. Errores `AppError`, registros versionados, ningún escritor SQLite adicional.

## Alcance

Modificar: `app/src/domain/profile.ts`, `app/src/domain/matching.ts`, `app/src/services/workspace.ts`, `app/src/services/assistant-packets.ts`, `app/src/http/routes.ts`, `app/src/ui/client.ts` (solo campos/payloads necesarios), `app/tests/matching.test.ts`, `app/tests/workspace.test.ts`, `app/tests/http.test.ts`, `app/tests/documents.test.ts`. Crear `app/src/domain/profile-approvals.ts`, `app/tests/profile-approvals.test.ts`.

No modificar datos reales, adquisición, ranking, plantillas ni `.gitignore`. Campos nuevos aditivos; historial legible. Si cambia el contrato, migrar consumidores y fixtures explícitamente, no relajar pruebas antiguas para ocultar una regresión.

## Comandos

Desde raíz: `bun app/node_modules/typescript/bin/tsc -p app/tsconfig.json --noEmit` (baseline observado exit 0).

Tests de cada tramo: `bun test ./app/tests/profile-approvals.test.ts ./app/tests/matching.test.ts ./app/tests/workspace.test.ts ./app/tests/http.test.ts ./app/tests/documents.test.ts --timeout 30000`. Crear el nuevo fichero antes de ejecutar. Baseline observado de matching/workspace/documents/provenance/pdf: 27 pass, 1 skip, 0 fail. Suite final desde `app/`: `bun test --timeout 30000`, `bun run typecheck`, `bun run build`; no asumir resultados aún.

## Pasos y pruebas

### 1. Aprobación ligada al texto real

RED: aprobar EN no aprueba ES; editar una variante invalida solo su aprobación; cambiar evidencia/contexto/contribución invalida aceptación dependiente; guardar draft no confirma contenido ni retención; inferir C2 desde "nativo" no es válido.

Implementar preview y aceptación de perfil vinculados al hash de payload completo, versión base y variantes exactas. La UI muestra redacciones completas y controles independientes por idioma y retención. Guardar drafts continúa permitido. Metadata de aprobación es constancia de acción explícita, **no autenticación ni prueba externa de verdad**. Registros legacy permanecen legibles, con procedencia de aprobación legacy visible; no atribuirles recibos nuevos retroactivamente.

Para evidencia distinguir fuente literal retenida de resumen/interpretación. Una declaración del candidato sigue siendo válida como declaración; no elevarla a `artifact_observed` o `run_observed` por tener un enlace o certificado de curso. Fuente normalizada conserva el original y transformaciones; un resumen no se etiqueta como cita exacta. Conservar discrepancias y resolución con fuente/versión, no sobreescribirlas.

GREEN: tests de idioma, hash cambiado, conflictos pendientes y retención; typecheck.

### 2. Alcance de experiencia y requisitos compuestos

RED: un año de soporte IT no demuestra un año profesional backend; proyecto personal no se convierte en empleo; Java no prueba "Java AND Linux"; Python sí puede cubrir una alternativa explícita "Python OR Java" con su evidencia.

Añadir ámbito ocupacional explícito a hechos de experiencia y a interpretación del requisito (sin adivinarlo de título o repo). Legacy sin ámbito queda desconocido para comparaciones específicas. Separar alternativa de años profesionales de alternativa de experiencia práctica; no sumar ambas ni marcar equivalencia automáticamente.

Permitir subcondiciones/referencias múltiples cuando una cita contiene condiciones independientes. Conjunción exige todas; disyunción explícita una; lógica no aclarada queda pendiente. No inferir soporte por coincidencia de keywords. Incrementar `rulesVersion` cuando cambie semántica y conservar staleness reproducible.

GREEN: todos los casos anteriores, años de empleo relevante correctos, preferred faltante no bloquea required completos.

### 3. Preferencias y confirmaciones específicas, no logros ficticios

RED: horario confirmado satisface horario sin crear claim de CV; aceptar un salario satisface aceptación sin acreditar una habilidad; sin dato no significa rechazo; desconocer cultura preferida no implica mala comunicación.

Modelar confirmaciones acotadas a perfil/vacante/snapshot y texto/valor confirmado. Salario puede usar `{amount,currency,period}` cuando sea proporcionado y aceptación explícita de oferta cuando lo confirme el candidato. No consultar ni inventar SMMLV, FX, bruto/neto, beneficios o equivalencia contractor/empleado. Diferente moneda/periodo sin base de comparación queda desconocido; no exige inventar una cifra para avanzar.

Aplicar requisitos no profesionales con su evidencia apropiada; resultados de preferencias no serán `drafting_eligible` como logros. Decidir preparar documentos es acción distinta de alterar tier. Mantener override disponible solo como elección explícita de tier y motivo, no como consecuencia automática de "quiero postular".

GREEN: tests de confirmación actual, confirmación stale, moneda desconocida, rechazo confirmado, sin perfil factual nuevo, override ausente al preparar.

### 4. Integración y compatibilidad

Pasar nuevos contratos por UI/HTTP/paquetes y pruebas correspondientes; mantener avisos para datos legacy. No certificar contenido antiguo automáticamente. Un usuario puede revisar una autodeclaración real sin ser obligado a demostrar dominio con un runner, pero las garantías de producción, seguridad o métricas mantienen su fuerza de evidencia declarada explícita.

Verificar suite completa/typecheck/build; conservar resultados RED/GREEN. Revisar diff y actualizar índice.

## Datos reales: acción posterior, no migración automática

Reconciliar claims grandes en unidades acotadas, contexto de proyectos, fechas y métricas contra materiales autorizados. Mostrar texto EN/ES completo, retirar equivalencia nativo→C2 no confirmada y mantener divergencias de repositorios como preguntas. Una aprobación de arreglar software no aprueba nuevas redacciones personales. Usar backup y API, nunca SQL directo ni archivos temporales con PII en planes.

## Terminado y STOP

- Todas las regresiones nuevas observadas fallar primero y pasar después; ninguna aprobación por idioma inferida.
- Ámbito laboral relevante y lógica AND/OR probados; preferencias no crean logros de CV.
- Historial preservado y reglas versionadas; cualquier reparación real reportada aparte.
- Sin permiso para cambiar datos privados: detener esa parte y continuar solo código sintético autorizado.
- Si hace falta redefinir ranking o abrir otro store, detener y delimitar un plan distinto.
- No cambiar controles de seguridad, ni commitear/push. `app/` es untracked: una delegación desde HEAD perdería el código actual; preparar snapshot autorizado antes de ejecutar aislado.

## Mantenimiento

Los hashes detectan alteración, no veracidad. Los nuevos consumidores deben mantener esta distinción en mensajes y reportes. No convertir cobertura literal ni tier en probabilidad de contratación.
