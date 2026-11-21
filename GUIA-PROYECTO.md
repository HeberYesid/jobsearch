# Jobsearch

Espacio de trabajo personal para comparar vacantes con evidencia del perfil y preparar postulaciones. La aplicación local en `app/` tiene interfaz web y CLI. El repositorio conserva además comandos de OpenCode para otro flujo; aquella integración no es requisito del recorrido manual de la aplicación.

## Arquitectura y componentes

- [`app/src/server.ts`](app/src/server.ts) arranca en loopback y une interfaz, rutas HTTP, almacenamiento y coordinación. [`app/src/cli.ts`](app/src/cli.ts) es la entrada de terminal. [`app/src/http/routes.ts`](app/src/http/routes.ts) traduce peticiones a operaciones del espacio de trabajo.
- [`app/src/domain/`](app/src/domain/) separa perfil, vacantes, comparación y postulaciones. [`workspace.ts`](app/src/services/workspace.ts) coordina servicios; [`search.ts`](app/src/services/search.ts) y los [adaptadores](app/src/acquisition/) separan la adquisición de ofertas del proceso de evaluación.
- [`database.ts`](app/src/storage/database.ts) guarda el estado en SQLite y controla la exclusividad del directorio de trabajo. La [configuración](app/src/config.ts) define el directorio local; en uso real puede contener información personal y no forma parte de esta revisión.

## Flujo de postulación

El usuario revisa y aprueba afirmaciones e idiomas de su perfil. Luego importa o pega una vacante y revisa el inventario de requisitos. El dominio de comparación usa esos datos para la evaluación; [`documents.ts`](app/src/services/documents.ts) prepara versiones con texto aprobado. El usuario revisa y guarda, y puede exportar revisión o renderizar un PDF mediante [`pdf.ts`](app/src/services/pdf.ts). El flujo local no equivale a enviar automáticamente una postulación.

## Arranque y lectura

Según [SETUP](SETUP.md), desde `app/` usa Bun 1.3.14, `bun install --frozen-lockfile --ignore-scripts` y `bun run dev`; el valor por defecto es `127.0.0.1:3210`. `JOBSEARCH_PORT` y `JOBSEARCH_DATA_DIR` permiten elegir puerto y directorio. El flujo manual no requiere OpenCode ni claves; la generación PDF requiere herramientas TeX y extracción de texto, y la adquisición en vivo depende de las fuentes externas.

Lee [MANUAL_USUARIO](MANUAL_USUARIO.md) → `server.ts` → `http/routes.ts` → `services/workspace.ts` → `domain/matching.ts` y `services/documents.ts`. Para distinguir el otro flujo, mira [los comandos de OpenCode](.opencode/commands/).
