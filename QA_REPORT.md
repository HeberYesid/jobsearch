# Informe QA — AI Job Search

**Fecha:** 2026-11-11

Informe histórico de esa revisión. Para una comprobación en la versión actual,
usa los comandos de [SETUP.md](SETUP.md#personal-local-workspace); los conteos
de este informe corresponden a las ejecuciones fechadas que describe.

**Alcance:** aplicación local `app/`, UI HTTP en loopback, perfil, vacantes, búsqueda, postulaciones, documentos, resultados, importación y respaldos.

## Verificación posterior del EPERM — 2026-11-12

Se reprodujeron las tres fallas de `Bun.spawn` en el sandbox con
`bun test tests/foundation.test.ts tests/built.test.ts tests/http.test.ts --timeout 30000`
desde `app/`: 5 pruebas aprobadas y 3 fallidas con `uv_spawn ...bun.exe: EPERM`.
El mismo comando ejecutado fuera del sandbox mediante la escalación autorizada
terminó con 8 aprobadas y 0 fallidas, sin el diagnóstico EPERM.

Verificación completa por esa vía:

- `bun test --timeout 30000`: **74 aprobadas, 1 omitida, 0 fallidas**, 338 aserciones.
- `bun run build`: **aprobado**, sin EPERM.
- `bun run typecheck`: **aprobado** dentro del sandbox.

La causa observada es la restricción de ejecución del entorno. No fue necesario
modificar código, permisos de Windows ni configuración del sandbox. Las próximas
ejecuciones que necesiten subprocesos deben usar la vía de escalación aprobada o
una PowerShell local normal, según `CONTRIBUTING.md`. El sandbox sigue restringido.
El smoke PDF opcional y su revisión visual permanecen pendientes.

Las secciones siguientes conservan los resultados históricos del 2026-11-11;
sus bloqueos de Bun y build quedan superados por esta verificación.

## Resumen histórico

Se ejecutaron pruebas automáticas y una prueba exploratoria de extremo a extremo en un directorio temporal. La UI no produjo errores de consola durante la exploración.

Resultado automático del 2026-11-11:

- **45 pruebas exitosas**
- **1 prueba omitida:** smoke opcional de compilación TeX
- **3 fallas por limitación del entorno administrado**, todas al crear subprocesos de Bun (`EPERM`)
- **typecheck exitoso**
- **build no verificable en este entorno** por `Cannot read file "C:\Users\HeberYesid\": EPERM`

Las fallas afectan `built.test.ts`, el aislamiento de `owner.lock` y la comprobación CLI de `http.test.ts`; las aserciones funcionales previas de esos archivos sí alcanzan a ejecutarse.

## Comandos ejecutados

```powershell
bun test --timeout 60000
bun run typecheck
bun run build
bun test tests/pdf.test.ts --timeout 120000
```

La prueba focal posterior a la corrección pasa el escape de TeX y comprueba que el comando MiKTeX no usa `--safer` y sí usa `--no-shell-escape`.

El smoke TeX en vivo no se pudo certificar porque el sandbox bloquea la creación del proceso MiKTeX/Bun. La ejecución inicial dejó el diagnóstico:

```text
luaotfload can't run with option --safer. Aborting
```

## Flujos explorados en navegador

Se usó un workspace temporal en `http://127.0.0.1:3217`.

| Flujo | Resultado observado |
|---|---|
| Health y carga de HTML/JS | Correcto; `/api/health` respondió `ready` |
| Guardar vacante manual | Correcto; conserva texto, fuente, ubicación y salario |
| Perfil con evidencia | Correcto; crea una nueva versión y conserva fuentes anteriores |
| Contacto separado | Formulario disponible y separado de la evidencia; el guardado no se ejecutó en esta pasada |
| Comparación de requisitos | Correcta; exige revisar inventario, publicación y alineación |
| Postulación | Correcta; crea preparación sin envío externo |
| Siguiente paso | Correcto; guarda acción y fecha |
| Resultado antes de envío | Correctamente bloqueado con `SUBMISSION_NOT_RECORDED` |
| Envío confirmado | Correcto; requiere fecha, método y confirmación |
| Corrección histórica | Correcta; corrige dependencias y conserva historial |
| Respuesta posterior al envío | Correcta; aparece en resultados |
| Informe de resultados | Correcto; excluye eventos futuros y cuenta 1 envío/1 respuesta al usar una fecha pasada |
| Respaldo | Correcto; crea respaldo privado |
| Verificación de respaldo | Correcta; `hashes_valid: true`, evidencia y artefactos válidos |
| Importación JSON | Correcta con objeto `{ "seen": { ... } }`, vista previa y aceptación |
| Importación JSON inválida `[]` | Rechazada con `INVALID_OBJECT` |
| Preset de búsqueda | Correcto; guarda criterios sin cambiar el perfil |
| Búsqueda pública | Correcta; muestra pausa/cuota por fuente y conserva resultados anteriores |
| Programación | Correcta; frecuencia de 6 horas, activación y desactivación |
| Consola del navegador | Sin errores `error`/`warning` |

## Bug corregido

### PDF: `--safer` incompatible con MiKTeX

**Síntoma:** el smoke de LuaLaTeX fallaba aunque el ejecutable estaba en `PATH`.

**Causa raíz:** `app/src/services/pdf.ts` añadía `--safer` a LuaLaTeX cuando detectaba MiKTeX. La versión instalada de `luaotfload` aborta con ese indicador.

**Corrección:** se centralizó la construcción del comando en `latexCommand()` y se eliminó `--safer` del comando MiKTeX. Se mantienen `--no-shell-escape`, `--interaction=nonstopmode`, `--halt-on-error` y `--disable-installer`.

**Regresión:** `app/tests/pdf.test.ts` comprueba que el comando no contiene `--safer` y sí contiene `--no-shell-escape`.

**Pendiente externo:** ejecutar el smoke TeX completo en una PowerShell normal con permisos de caché MiKTeX y revisar visualmente cada PDF.

## Bloqueos del entorno, no bugs confirmados del dominio

1. Bun 1.3.14 no puede crear subprocesos dentro de este sandbox. El error exacto es `EPERM` sobre `C:\Users\HeberYesid\.bun\bin\bun.exe`.
2. El bundler falla con `Cannot read file "C:\Users\HeberYesid\": EPERM`.
3. Por la misma restricción, no se pudo verificar aquí `bun run start`, la prueba de segundo proceso ni la CLI hija.
4. La prueba TeX viva queda pendiente porque la ruta de compilación también crea un subproceso.

Estos bloqueos deben repetirse en una PowerShell local sin la política de sandbox para separar la limitación del entorno de cualquier fallo del producto.

## Observación sobre fechas

El informe filtra eventos cuya fecha declarada es posterior a `as_of`. Durante la prueba, un envío introducido a las 12:30 hora local quedó fuera porque todavía era futuro respecto al reloj de la aplicación; al corregirlo a una hora pasada, el informe mostró `1` envío y `1` respuesta. Es el comportamiento esperado.

## Pendientes recomendados

- Ejecutar `bun test`, `bun run build` y el smoke PDF fuera del sandbox.
- Abrir cada PDF generado y registrar la inspección visual por versión.
- Repetir importación CSV con filas ambiguas y confirmar cada clasificación.
- Probar una fuente real tras expirar el cooldown, verificando caché y límite diario.
