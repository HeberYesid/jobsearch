# Jobsearch: guía visual de arquitectura

Jobsearch es un espacio de trabajo personal para reunir vacantes, compararlas con evidencia del perfil, preparar documentos y llevar el historial de postulaciones. El navegador y la CLI consultan el mismo servidor local, que guarda el estado en SQLite. El flujo manual funciona sin OpenCode, claves de API ni conexión a portales.

**En esta guía:** [Arquitectura](#arquitectura) · [Búsqueda](#busqueda-y-captura) · [Postulación](#evaluacion-y-postulacion) · [Mercado](#mercado) · [Datos](#datos-locales) · [Operación](#operacion-y-flujo-de-opencode)

<a id="arquitectura"></a>
## 1. Arquitectura: del navegador y la CLI a los datos

```mermaid
flowchart TB
    Web["Navegador · interfaz web"]
    CLI["Terminal · CLI"]
    Feeds["Fuentes públicas · API, RSS y páginas autorizadas"]
    TeX["Herramientas locales · TeX y pdftotext"]
    subgraph Local["Proceso local de Bun · 127.0.0.1"]
        HTTP["Servidor y rutas HTTP"]
        Work["Espacio de trabajo · perfil, vacantes y postulaciones"]
        Search["Coordinador de búsqueda y adaptadores"]
        Market["Análisis y recolección de mercado"]
        Docs["Versionado de documentos y PDF"]
        Store[("Store · SQLite")]
        Files["Archivos locales · borradores y PDFs"]
        HTTP --> Work & Search & Market & Docs
        Search -->|Captura de vacantes| Work
        Market -->|Recolección habilitada| Search
        Work --> Store
        Search --> Store
        Market --> Store
        Docs --> Store & Files
    end
    Web -->|HTTP local| HTTP
    CLI -->|HTTP local| HTTP
    Search -->|Consulta pública| Feeds
    Docs -.->|Renderizado opcional| TeX
```

| Pieza | Responsabilidad | Entrada en el código |
|---|---|---|
| Interfaces | La web ofrece el recorrido completo; la CLI permite buscar, consultar detalles, priorizar y exportar informes. | [`ui/index.html`](app/src/ui/index.html), [`ui/client.ts`](app/src/ui/client.ts), [`cli.ts`](app/src/cli.ts) |
| Servidor HTTP | Sirve la interfaz en `127.0.0.1`, controla el origen de las peticiones a la API y dirige las operaciones. Los `POST` requieren una clave para reconocer reintentos de la misma acción. | [`server.ts`](app/src/server.ts), [`http/routes.ts`](app/src/http/routes.ts) |
| Servicios y dominio | Los servicios coordinan las operaciones; el dominio define las entidades y reglas, como qué evidencia puede sustentar un requisito. | [`services/workspace.ts`](app/src/services/workspace.ts), [`domain/`](app/src/domain/) |
| Almacenamiento | SQLite guarda los registros. Un solo proceso puede usar cada directorio de datos; los documentos generados se guardan como archivos. | [`storage/database.ts`](app/src/storage/database.ts), [`services/documents.ts`](app/src/services/documents.ts) |

<a id="busqueda-y-captura"></a>
## 2. Búsqueda y captura de vacantes

```mermaid
flowchart TD
    Query["Buscar desde la web o la CLI"] --> Policy{"Política de la fuente"}
    Policy -->|API o RSS admitidos| Fetch["Consulta pública o respuesta en caché"]
    Policy -->|LinkedIn o Indeed| OptIn{"¿Ubicación y autorización explícita?"}
    OptIn -->|Sí| Fetch
    OptIn -->|No| NoFetch["La consulta requiere confirmación"]
    Policy -->|Fuente sin acceso automático| NoAuto["Sin consulta automática"]
    NoAuto -.-> Manual["Captura aportada por la persona"]
    Manual --> Preview["Pegar vacante o revisar y confirmar importación"]
    Fetch --> Normalize["Normalizar campos y registrar resultado por fuente"]
    Preview --> Capture["Identificar la vacante y guardar la observación"]
    Normalize --> Capture
    Capture --> Jobs[("Vacantes y observaciones en SQLite")]
```

- **Fuentes admitidas:** Remotive y Remote OK por API pública, We Work Remotely por RSS. El coordinador aplica caché y límites por fuente. LinkedIn e Indeed tienen adaptadores para páginas públicas, sujetos a ubicación, autorización explícita y límites propios; no se usan cuentas privadas. Consulta el [registro de fuentes](app/src/acquisition/registry.ts).
- **Entradas locales:** se puede pegar una vacante directamente o importar una captura (`.eml`, HTML, texto, URL o JSON) tras revisar la vista previa. La app distingue el enlace de la fuente del enlace de postulación. También admite importar registros anteriores en JSON o CSV.
- **Vacante y observación:** una vacante identifica la oportunidad; una observación registra qué se capturó, cuándo y de dónde. Si coincide una identidad conocida, URL normalizada o referencia de requisición, la captura puede agregar una observación a una vacante existente. Las sugerencias de duplicados dudosos se revisan por separado.

Código: [coordinación de búsqueda](app/src/services/search.ts) · [adaptadores](app/src/acquisition/) · [importación de fuentes](app/src/services/source-imports.ts) · [captura y duplicados](app/src/services/workspace.ts).

<a id="evaluacion-y-postulacion"></a>
## 3. Evaluación y postulación: de la evidencia al documento

```mermaid
flowchart TD
    Profile["Aprobar perfil, evidencia y redacción por idioma"] --> Eval["Comparar requisitos con evidencia"]
    Vacancy["Revisar vacante, idioma e inventario de requisitos"] --> Eval
    Eval --> Decision{"¿La persona decide continuar?"}
    Decision -->|Faltan datos o no encaja| Review["Revisar la información o dejar la vacante"]
    Decision -->|Sí| Draft["Preparar CV o carta con redacción aprobada"]
    Draft --> Version["Previsualizar, guardar una versión y revisar el contenido"]
    Version -->|Opcional| PDF["Generar PDF y revisar texto extraído, páginas y apariencia"]
    Version --> External["Postular desde el canal externo elegido"]
    PDF --> External
    External --> History["Registrar manualmente el envío y sus resultados"]
```

El diagrama muestra el recorrido recomendado. La app distingue tres resultados que responden a preguntas diferentes:

| Resultado | Pregunta que responde | Cómo se obtiene |
|---|---|---|
| Priorización de vacantes | ¿Qué ofertas conviene revisar primero? | El [servicio de ranking](app/src/services/ranking.ts) calcula una puntuación preliminar. |
| Evaluación de una vacante | ¿Qué requisitos están sustentados, cuáles son brechas y cuáles siguen sin resolverse? | La [comparación](app/src/domain/matching.ts) usa una versión del perfil, una observación y el inventario de requisitos. Para recomendar exige un inventario revisado y confirmado como completo, ajuste al rol y respaldo de los requisitos obligatorios aplicables. |
| Preparación y seguimiento | ¿Qué versiones se prepararon y qué pasó después? | [Documentos](app/src/services/documents.ts) versiona los borradores y comprueba la preparación del CV más reciente; el [historial](app/src/domain/applications.ts) registra los eventos de la postulación. |

Las variantes en español e inglés se aprueban por separado y el contacto se incluye solo cuando se selecciona. Los paquetes para el asistente se exportan manualmente y sus respuestas se validan antes de aceptarse. Renderizar, descargar o marcar un documento como listo no registra un envío: la persona confirma el envío ya realizado y su fecha.

<a id="mercado"></a>
## 4. Mercado: cómo se construyen las tendencias

```mermaid
flowchart TD
    Network["Feeds admitidos · red opcional"] -.-> Cached["Vacantes y caché locales"]
    Cached --> Groups["Agrupar por búsqueda configurada y vacante canónica"]
    Groups --> Months["Asignar mes por publicación o primera detección"]
    Months --> Mentions["Extraer menciones del título y la descripción"]
    Mentions --> Charts["Ranking mensual, cobertura e historial"]
    Mentions --> Evidence["Vacantes y fragmentos que respaldan cada habilidad"]
    Approved["Perfil aprobado"] --> Charts
```

La vista cuenta **vacantes con una mención** de cada habilidad y muestra su proporción sobre las ofertas del conjunto filtrado. Permite comparar con el mes anterior cuando ambos meses tienen datos, contrastar las habilidades con el perfil aprobado y consultar los fragmentos que sustentan cada detección.

Mercado parte de los datos locales. Su actualización manual o diaria puede consultar los feeds admitidos si se autoriza la red; la programación diaria y el acceso a red comienzan desactivados. La recolección usa una ventana de tres meses y los feeds entregan instantáneas; la cobertura histórica depende de la caché y de las importaciones, y la presencial e híbrida depende de ofertas locales e importadas. El informe distingue fechas de publicación y de primera detección, y marca periodos parciales. Las cifras describen la muestra local disponible.

Código: [recolección](app/src/services/market-collection.ts) · [informe de mercado](app/src/services/market.ts) · [detección de habilidades](app/src/services/market-skills.ts) · [vista web](app/src/ui/market.ts).

<a id="datos-locales"></a>
## 5. Datos locales y trazabilidad

```mermaid
flowchart LR
    Profile["Versión de perfil<br/>Afirmaciones y evidencia"] --> Evaluation["Evaluación<br/>Requisitos, cobertura y razones"]
    Job["Vacante"] --> Observation["Observación<br/>Texto, fechas y origen"]
    Observation --> Evaluation
    Job --> Application["Postulación"]
    Application --> History["Eventos<br/>Envío, entrevista, oferta y otros"]
    Application --> Artifact["Versión de CV o carta"]
    Profile --> Artifact
    Observation --> Artifact
    Evaluation -.->|Si se vincula| Artifact
    Artifact --> Render["Borrador y PDF opcional<br/>Archivos y comprobaciones"]
```

El diagrama muestra **relaciones lógicas**. En SQLite, `records` guarda el tipo de registro y su contenido JSON, con una referencia opcional a otro registro (`parent_id`). `market_membership` guarda la relación entre vacantes y búsquedas de Mercado. Una evaluación registra qué versión del perfil y qué observación usó; un cambio en cualquiera de ellas puede dejarla desactualizada. Los documentos conservan las referencias a sus fuentes y huellas para verificar los archivos generados.

| Ruta predeterminada | Contenido |
|---|---|
| `job_scraper/local/app.sqlite` | Perfil, vacantes, observaciones, evaluaciones, historial, caché, configuración y metadatos. |
| `job_scraper/local/artifacts/` | Borradores versionados y renderizados PDF opcionales. |
| `job_scraper/local/owner.lock` | Propiedad exclusiva del directorio de datos mientras corre el servidor. |
| `job_scraper/local-backups/` | Copias privadas. La verificación restaura en un directorio temporal y comprueba los datos sin reemplazar el original. |
| `profile/` | Archivos privados del flujo de OpenCode; la app los muestra como fuentes pendientes de reconciliación y aprobación. |

Código: [esquema y exclusividad](app/src/storage/database.ts) · [copias y verificación](app/src/storage/backup.ts) · [ruta de datos](app/src/config.ts).

<a id="operacion-y-flujo-de-opencode"></a>
## 6. Operación y flujo de OpenCode

| | App local (`app/`) | Flujo de OpenCode (`.opencode/`) |
|---|---|---|
| Punto de entrada | Navegador o CLI contra `127.0.0.1:3210` por defecto. | `/setup`, `/scrape`, `/export-jobs` y `/apply`. |
| Estado | SQLite y archivos de documentos bajo el directorio de datos. | Perfil Markdown en `profile/`. El historial del buscador anterior se guarda en `job_scraper/seen_jobs.json`. |
| Salidas | Documentos versionados, PDF opcional e informes, por ejemplo, JSON o HTML desde la CLI. | CV y carta mediante plantillas de LaTeX; `/export-jobs` genera un XLSX del historial anterior. |

En el flujo actual, [`/scrape`](.opencode/commands/scrape.md) usa la CLI contra el servidor local y las vacantes quedan en SQLite. [`/export-jobs`](.opencode/commands/export-jobs.md) sigue leyendo `seen_jobs.json`, por lo que su XLSX no incluye esas nuevas capturas.

- **Arranque:** sigue la [configuración de la app local](SETUP.md#personal-local-workspace). La app usa Bun 1.3.14; `JOBSEARCH_PORT` cambia el puerto y `JOBSEARCH_DATA_DIR` cambia el directorio de datos. Para generar PDFs hacen falta las herramientas TeX y `pdftotext` en el `PATH`.
- **Tareas programadas:** Buscar tiene horarios opcionales de 6, 12 o 24 horas; Mercado tiene su propia configuración diaria. Ambas dependen de que el proceso de la app siga en ejecución.
- **Siguientes lecturas:** [manual de usuario](MANUAL_USUARIO.md) para recorrer la interfaz, [comandos de OpenCode](.opencode/commands/) para el flujo asistido y [pruebas de la app](app/tests/) para consultar los casos automatizados.
