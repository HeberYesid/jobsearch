# Prueba de la app local — ronda R01

**Fecha:** 30 de noviembre de 2026 · **Versión:** `8a9bbfc` · **App:** `0.1.0` · **Entorno:** Windows, Bun `1.3.14`, Chromium `154.0.8037.57`, MiKTeX y `pdftotext`. Ya había cambios locales en `opencode.json` y `tools/security_guards.py`, y un informe anterior sin seguimiento de Git. Se conservaron.

**Alcance:** las siete secciones de la app local, su API y su CLI. El flujo principal se recorrió en el navegador con una base nueva, datos ficticios y respuestas de portales simuladas. No se abrieron los archivos del perfil personal ni se contactó a portales o empleadores. Los flujos anteriores de OpenCode (`/setup`, `/scrape`, `/apply`, XLSX) quedan fuera de esta ronda de la app local.

## 1. Regla para comparar las rondas

1. Anota la fecha, el commit (`git rev-parse --short HEAD`), los cambios locales (`git status --short`), las versiones y si usaste datos simulados o portales en vivo. Usa una carpeta nueva para cada ronda; conserva R01 como referencia.
2. Repite los casos en el mismo orden, con los mismos datos. Haz la segunda búsqueda de `C06` antes de que caduque la caché. En Mercado selecciona el mes del primer hallazgo de la vacante ficticia, aunque no sea noviembre de 2026.
3. Registra por ID: **Pasó** (comportamiento esperado), **Falló** (resultado distinto), **Parcial** (subpasos sin probar) o **Pendiente** (sin ejecutar). Añade si se probó en **navegador**, **API/CLI** o **suite**. Esas tres comprobaciones aportan evidencia diferente.
4. Compara conteos y estados. La hora, el puerto, los identificadores internos y el texto de la próxima consulta cambian entre rondas. En una prueba en vivo, tampoco compares el volumen de vacantes como si fuera un resultado fijo.
5. Para un problema, conserva el mensaje exacto, los pasos, una captura si aparece en pantalla y el resultado esperado. Anota el primer punto donde dudaste o tuviste que pedir ayuda: esa observación es útil aunque el caso pase.

## 2. Arranque reproducible

### Comprobaciones desde `app/`

```powershell
bun --version
bun run test
bun run typecheck
bun run build
$env:JOBSEARCH_PDF_SMOKE = '1'
try { bun test tests/pdf.test.ts --timeout 120000 }
finally { Remove-Item Env:JOBSEARCH_PDF_SMOKE }
```

En R01: **98 pasaron, 1 omitida, 0 fallaron** (509 comprobaciones, 26 archivos). En la prueba de PDF por separado **pasaron las 3**, incluida la omitida de la suite normal. Tipos y compilación de la aplicación: sin errores. La suite incluye el arranque de producción y la descarga de sus archivos web.

### Para el recorrido local en el navegador

Desde la raíz, en una terminal PowerShell nueva, usa una carpeta distinta en cada ejecución:

```powershell
$env:JOBSEARCH_DATA_DIR = Join-Path $env:TEMP ('jobsearch-qa-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$env:JOBSEARCH_PORT = '0'
Set-Location app
bun run start
```

Abre la URL `http://127.0.0.1:…` que imprime la terminal y comprueba que `/api/health` devuelve `status: ready`. Cierra con `Ctrl+C` y vuelve a arrancar usando la misma carpeta solo para `C11`. Para los casos que escriben datos usa esta instancia. «Revisar archivos existentes del perfil» sigue apuntando a los archivos del repositorio, incluso con una base de prueba.

### Para repetir búsqueda y Mercado sin conectarte a portales

Para `C06` y la parte de fuentes de `C07`, R01 arrancó el servidor con su conector de fuentes sustituido por respuestas de prueba. Para repetirlo, guarda el siguiente ejemplo como `server.ts` en una carpeta temporal nueva. Sustituye `C:/ruta/jobsearch` por la raíz de tu copia; usa barras `/`. Ejecuta `bun <ruta-temporal>/server.ts` **desde `app/`**: así Bun sirve correctamente los archivos de la web. La salida indica el puerto y el PID. Usa ese servidor en lugar de `bun run start` para repetir el recorrido entero en una sola base. Desde la CLI usa el puerto impreso.

```ts
import { startServer } from "C:/ruta/jobsearch/app/src/server.ts";

const publicationDate = process.env.QA_PUBLISHED ?? new Date().toISOString().slice(0, 10);
let requests = 0;
const app = startServer({
  dataDir: `${import.meta.dir}/workspace`,
  port: 0,
  sourceTransport: async (url) => {
    const host = new URL(url).hostname;
    console.log(`Prueba ${++requests}: ${host}`);
    if (host !== "remotive.com") return new Response("Respuesta simulada", { status: 503 });
    return Response.json({ jobs: [{
      id: 90001,
      url: "https://remotive.com/remote-jobs/software-dev/backend-qa-90001",
      title: "Backend QA Feed",
      company_name: "Demo Uno",
      category: "Software Development",
      candidate_required_location: "Colombia",
      publication_date: `${publicationDate}T12:00:00Z`,
      description: "<p>Backend: Python and teamwork.</p>",
    }] });
  },
});
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await app.close();
  process.exit(0);
};
console.log(`Local workspace: ${app.url} · PID ${process.pid}`);
setTimeout(stop, 900_000);
process.once("SIGINT", stop);
```

R01 fijó `QA_PUBLISHED=2026-11-30`. Para medir criterios y conservar la comparación entre rondas normales, usa la fecha del día de ejecución. El caso `C07` usa una vacante manual como base para el ranking: su fecha corresponde al primer hallazgo y el resultado no depende de que coincida la vacante simulada del feed.

## 3. Casos y resultado R01

| ID | Qué hacer y qué debería ocurrir | Resultado R01 |
|---|---|---|
| C01 · Arranque y navegación | Abre una base nueva. La salud debe decir `ready`, Vacantes debe empezar en cero y las siete secciones deben abrir. Cambia Apariencia, prueba Tab/Esc y repite una vista en 390 × 844. | **Pasó en lo recorrido.** Siete secciones, cambio a Claro, retorno del foco al cerrar el detalle de Python con Esc. Resultados a 390 px sin desborde horizontal. Axe: Mi perfil 38, Postulaciones 38 y Resultados 43 comprobaciones aprobadas en las vistas medidas, sin hallazgos de axe. Quedan el recorrido completo por teclado, uso con lector de pantalla y más tamaños. |
| C02 · Perfil | Añade la afirmación ficticia de la sección 4. Debe guardarse con la fuente y sus dos redacciones. En una base nueva solo deberían verse datos propios de esa base o avisos genéricos. | **Parcial.** La afirmación se guardó. Se mostraron discrepancias concretas ajenas al perfil ficticio (`H04`) y un solo control aprobó los dos idiomas (`H07`). Versiones, contacto y elegibilidad del contenido también pasaron en la suite; corrección, retiro y contacto no se completaron desde la web. |
| C03 · Vacantes | Intenta guardar el formulario vacío; completa la vacante A y deja salario en blanco. Debe guardarse con su texto original y mostrar el salario como «Sin indicar». | **Pasó en navegador.** El campo de cargo recibió el foco cuando faltó; después se guardó la vacante y se vio el historial de captura. Vincular y separar duplicados se comprobó en `workspace.test.ts`. |
| C04 · Comparación | Añade el requisito real indicado en la sección 4 y evalúa sin marcar las confirmaciones: debe quedar «Falta información». A continuación repite con la cita alterada y las tres confirmaciones: no debe recomendar a partir de una frase ajena a la publicación. Restaura la cita real y evalúa otra vez. | **Falló el caso de la cita alterada (`H01`)**. Se observaron, en orden: `needs_information`, `recommended` con la cita alterada y `recommended` con la cita real. Revisión de bloqueos y alcance de evidencia cubierta adicionalmente en la suite. |
| C05 · Postulación, asistente y documentos | Abre A, previsualiza un paquete del asistente con la afirmación seleccionada y prepara la postulación. Guarda `Revisar el CV de muestra` como siguiente paso. En Documentos, selecciona CV, la evaluación correcta más reciente y `Python`. Guarda la vista previa. Intenta compilar antes de aprobar, aprueba, compila, abre y revisa una página. Registra una revisión visual. En otro intento de vista previa, usa `Python` y `COBOL` en líneas distintas. | **Parcial.** Paquete y siguiente paso visibles; el aviso antes de aprobar funcionó; CV compilado, texto extraído y revisión visual registrada. La nota interna se imprimió (`H02`). El término ajeno se rechazó con un código sin explicación (`H08`). Carta PDF y revisión de documentos con asistente se probaron en la suite; aquí no se completó el intercambio desde la web, la exportación Markdown ni la preparación de entrevista. |
| C06 · Búsqueda y programación | En Buscar, deja `backend`, selecciona solo Remotive y Remote OK y busca dos veces. Abre los resultados guardados. Guarda una programación de 6 h sin activarla. Guarda otro grupo de criterios con modalidad Remoto y ejecútalo desde el botón con su nombre. | **Parcial.** Primera consulta simulada: 1 por Remotive, Remote OK falló con 503. Segunda: Remotive reutilizó la copia local y Remote OK quedó en espera; el conector siguió con 2 peticiones. La vacante se abrió desde Vacantes y la programación se guardó desactivada. El botón de criterios ejecutó la búsqueda, pero el registro omitió Remoto (`H10`). El temporizador y los límites también se cubrieron en la suite; faltan las respuestas reales de portales. |
| C07 · Mercado | En una base con ajustes por defecto, registra si antes de pulsar «Actualizar ahora» existe un modo de usar solo datos locales. En el servidor simulado, actualiza, abre los detalles de fuentes y agrega la vacante B. Actualiza otra vez y elige el mes de la captura. Abre Python, cambia de categoría y prueba el filtro de perfil y un mes sin datos. | **Parcial.** B contó como una oferta: Python y PostgreSQL en 100 %, Inglés y Trabajo en equipo en sus categorías. «No figura en mi perfil» ocultó Python, octubre no tuvo datos y el detalle de Python mostró la frase de B. Esc devolvió el foco a Python. La actualización manual solicitó fuentes aunque el ajuste de red guardado era falso (`H03`). Históricos y temporizador diario tienen pruebas automáticas. |
| C08 · Importar | En importación asistida, elige Texto pegado y usa la oferta de la sección 4 sin enlace; revisa qué impide terminar. Añade el enlace, vuelve a previsualizar y confirma los datos que faltan. Importa luego el CSV como «Solo guardada». | **Parcial.** Ambas importaciones se guardaron después de completar sus pasos. La primera pide un enlace al final aunque el formulario lo llama opcional (`H06`). El historial no generó un envío. Después, «Preparar postulación» sobre la vacante del histórico devolvió `saved` (`H05`). Los demás formatos y enlaces de sistemas de selección cubiertos por la suite no se repitieron en el navegador. |
| C09 · Resultados e historial | Confirma que un borrador y una fila de histórico con `Applied` pero clasificada «Solo guardada» no se cuentan como envíos. Cambia la ventana de 14 a 7 días. En la base QA, registra mediante API un envío y una respuesta ficticios, corrige primero la respuesta y luego el envío. | **Pasó en lo recorrido.** Web: «0/0. Muestra sin envíos registrados»; cambio a 7 días visible. API: una respuesta antes del envío se rechazó, el envío simulado llevó el conteo a 1 y la tasa a 1/1; las correcciones devolvieron el conteo a 0 y conservaron los eventos. Quedan el filtro por fechas, confirmar el archivo descargado desde la web —el navegador de pruebas canceló la descarga— y repetir en UI la secuencia de eventos. |
| C10 · Respaldo | En Importar y respaldar, crea un respaldo y pulsa «Comprobar copia restaurada». | **Pasó en navegador.** Huellas, evidencia retenida y documentos válidos; cinco vacantes, un documento y un PDF en la copia. Se verificó una copia temporal; no se ensayó reemplazar el espacio activo desde ella. |
| C11 · Reinicio | Cierra el servidor y abre de nuevo la misma carpeta. Revisa salud, Vacantes, siguiente paso, revisión visual, programación y respaldo. | **Pasó por API.** `ready`, 5 vacantes, siguiente paso conservado, 1 inspección de CV, programación desactivada y 1 respaldo. Confirmado el cierre de los procesos de prueba y del navegador. |
| C12 · CLI | En una segunda PowerShell fija `JOBSEARCH_PORT` al puerto efectivo y ejecuta desde la raíz `bun app/src/cli.ts <comando> --format json`. Prueba `health`, `jobs`, `applications`, `sources`, `rank`, `report`. Repite `search --source remotive --query backend` en el servidor simulado y `detail --source linkedin 123456` sin autorización. Ejecuta `report --format html`. | **Parcial.** Salud, listados, fuentes, ordenamiento, informe JSON y búsqueda simulada devolvieron resultados. El detalle condicional sin autorización se rechazó como se esperaba. HTML por CLI falló; la misma exportación por HTTP devolvió 200 (`H09`). |

## 4. Datos ficticios exactos

- **Afirmación:** tipo Habilidad, contexto Personal, estado Artefacto observado. Español: `Programé una API de ejemplo con Python.` Inglés: `I wrote a sample API in Python.` Contribución: `Implementé una ruta de estado.` Fuente: `Ficha ficticia QA-R01`. Ubicación: `Ejemplo 1`. Extracto: `API de muestra en Python con ruta /health.` Límites: `Nota interna QA: sin experiencia comercial.` Marca la autorización de guardado y la confirmación. No añadas contactos para comparar el PDF con R01.
- **A — vacante principal:** cargo `QA-R01 Backend Python`, empresa `Taller de Pruebas`, enlace `https://example.org/qa/backend-python`, texto `Requisito obligatorio: Python. Modalidad remota. Colaboración en equipo.`, idioma Español, ubicación `Colombia`, salario vacío.
- **Requisito de A:** `Requisito obligatorio: Python.` en `Primera frase`; categoría Habilidad, prioridad Obligatorio, resultado Sustentado; selecciona la afirmación de Python. Justificación: `La evidencia de prueba muestra uso de Python en una API personal.` Cita alterada: `Requisito obligatorio: Python y COBOL.` Cambia solo la cita en el subcaso negativo.
- **B — Mercado:** cargo `Backend junior QA-R01`, empresa `Taller de Pruebas`, enlace `https://example.org/qa/mercado-junior`, texto `Vacante junior. Trabajo remoto en Colombia. Python, PostgreSQL e inglés. Trabajo en equipo.`, idioma Español, ubicación `Remoto, Colombia`.
- **Importación asistida:** fuente `qa-alerta`, formato Texto pegado, primera línea `QA-R01 Oferta importada`, segunda `Se busca apoyo con Python para una prueba.` Deja inicialmente el enlace vacío; después usa `https://example.org/qa/oferta-importada`.
- **Historial:** fuente `qa-historial`, formato Tracker CSV, contenido:

```csv
title,company,url,status
QA-R01 Historial,Demo,https://example.org/qa/historial,Applied
```

## 5. Qué se está haciendo mal

Los hallazgos se pueden comprobar en los casos citados. **Alta**: compromete una decisión, un documento para terceros o una preferencia de red. **Media**: interrumpe o confunde una tarea, con alternativa disponible. **Baja**: el flujo sigue siendo utilizable pero la indicación no ayuda a resolver el problema.

| ID / prioridad | Hallazgo observado | Qué debería cambiar y cómo comprobarlo | Evidencia |
|---|---|---|---|
| H01 · Alta | Una frase que no existe en la publicación entra como «texto exacto» y puede producir una recomendación. | Validar la cita contra la versión de publicación que se está evaluando. Repetir C04: la cita real debe permitir continuar; la alterada debe señalarse y quedar fuera de la decisión. Aplicar el mismo control al importar una propuesta del asistente. | C04, `evaluaciones.json`, `08-cita-y-publicacion.png`; `app/src/domain/matching.ts:56–74`. Relacionado con [plan 003](003-integridad-requisitos.md). |
| H02 · Alta | El PDF incluyó literalmente «Nota interna QA: sin experiencia comercial», escrita en un campo que también recoge discrepancias y puntos por confirmar. | Mantener la nota interna en el expediente y permitir elegir qué aclaración verá el empleador. El PDF de C05 debe mantener una descripción honesta del trabajo personal y no imprimir por defecto la nota interna. | `11-cv-pagina.png`, `11-cv-texto.txt`; `app/src/services/pdf.ts:52–56`. Relacionado con [plan 006](006-documentos-y-operacion-segura.md). |
| H03 · Alta | En Mercado, «Actualizar ahora» consulta fuentes aunque el ajuste guardado de red esté desactivado. La pantalla menciona las fuentes públicas, pero no ofrece la actualización manual solo local descrita por el manual. | Ofrecer «Actualizar con datos guardados» y una acción explícita para consultar fuentes. Con red desactivada, el resultado local debe usar la base y la caché sin sumar peticiones al conector. | C07: red guardada `false`, ejecución manual `true`, tres fuentes en el detalle y una petición nueva a We Work Remotely simulada. `MANUAL_USUARIO.md:23`, `app/src/ui/market-api.ts:132`, `app/src/ui/market-settings.ts:10–19,52–56`. |
| H04 · Media | Un perfil nuevo muestra la conciliación de otro contexto y, al guardar por primera vez, el formulario registra residencia, ciudad y modalidades predefinidas que no preguntó. | Mostrar avisos y preferencias que pertenezcan al espacio y distinguir valores sugeridos de confirmados. En una base vacía, guardar una habilidad no debe confirmar ubicación ni modalidad. | C02, `20-perfil-texto-fijo.png`; `app/src/ui/client.ts:289,337`. El texto fijo se observó en pantalla; los valores predefinidos también están en la ruta de guardado. |
| H05 · Media | Una fila importada como «Solo guardada» se queda en `saved` al pedir «Preparar postulación». El registro existe, pero el botón no cambia su etapa; el siguiente avance requiere trabajo adicional. | Pasar a «En preparación» y añadir un único evento de inicio. Repetir el botón: debe conservar la misma postulación y no duplicar el evento. | C08, `reinicio-y-eventos.json`, `prepararVacanteImportada: "saved"`; `app/src/services/workspace.ts:76–86`. |
| H06 · Media | La importación dice «Enlace original (opcional)», invita a confirmar faltantes y, cuando faltan ambos enlaces, impide guardar recién en el último paso. También muestra `company`, `location` y `apply_url` al usuario. | Indicar en la vista previa que basta con uno de los dos enlaces y nombrar los datos faltantes en español. Con un enlace válido, la importación de C08 debe poder terminar. | `16-importacion-enlace.png`; `app/src/ui/client.ts:395–405`, `app/src/services/source-imports.ts:117–120`. |
| H07 · Media | La misma casilla aprueba ambas redacciones de perfil. No permite guardar español como aprobado e inglés pendiente en la misma afirmación desde ese formulario. | Aprobar por idioma y mostrar el texto completo que se aprueba. C02 debe poder conservar una variante pendiente sin que se ofrezca en el CV. | C02, `05-perfil-aprobacion.png`; `app/src/ui/client.ts:330–351`. Relacionado con [plan 004](004-evidencia-y-evaluacion.md). |
| H08 · Baja | La vista previa del CV muestra `KEYWORD_NOT_IN_REQUIREMENTS` cuando se escribe un término fuera de la evaluación seleccionada. | Identificar el término y decir cómo corregirlo; no incorporarlo al CV. | C05, `09-error-termino.png`; `app/src/services/documents.ts:138`. |
| H09 · Media | `bun app/src/cli.ts report --format html`, tal como aparece en el README, termina con `BAD_ARG`. | Aceptar `html` específicamente en `report`. El comando debe terminar con código 0 y escribir HTML; `report --format json` debe seguir funcionando. | C12, dos intentos; `GET /api/report?format=html` devolvió HTTP 200; `README.md:44`, `app/src/cli.ts:56–59,121–122,137–141`. |
| H10 · Media | «Guardar estos criterios» guardó los términos y las fuentes, pero omitió la modalidad Remoto seleccionada. Al reutilizar la búsqueda no se conserva todo lo que eligió la persona. | Guardar y restaurar los filtros que sí usa la búsqueda manual; indicar cuáles dependen de cada fuente. Repetir C06 y comparar modalidad, antigüedad y ubicación entre la búsqueda manual y la guardada. | C06, `preset.json`, `23-busqueda-preset.png`; `app/src/ui/client.ts:432–442,458–459`. |

## 6. Qué hace falta o conviene mejorar

1. **Una lista de entregables por vacante.** Hoy hay una lista del último CV (`app/src/services/documents.ts:34–56`). Sería útil ver juntos los requisitos de entrega de la vacante: CV, enlace de portafolio, carta si la piden y respuestas del formulario. Permite distinguir qué componente falta antes de decidir si se postula. Véase [plan 006](006-documentos-y-operacion-segura.md).
2. **Resultados de búsqueda reconocibles y filtros que se puedan repetir.** La vista de resultados muestra conteos por fuente y envía a toda la lista, sin identificar qué vacantes se acaban de encontrar en esa consulta (`app/src/ui/client.ts:458,475–480`). Mejoraría con una lista propia de la ejecución, etiquetas «nueva / ya guardada / actualizada» y criterios guardados que recuperen todos los filtros relevantes. Véase [plan 005](005-flujo-canonico-y-busqueda.md).
3. **Un recorrido automático de navegador para los pasos centrales.** Las 98 pruebas dieron una buena referencia del servicio, pero no detectaron el fallo de HTML ni la recomendación con la cita incorrecta. Priorizar una comprobación con vacante ficticia, perfil, comparación, documento y resultados. Mantener las pruebas de fuentes reales separadas de la ronda repetible.

## 7. Tu parte en la siguiente pasada

1. Arranca una base de prueba según la sección 2. Haz `C02`, `C03`, `C04` y `C05` en este orden, usando la sección 4. En `C05`, abre `11-cv-pagina.png` o tu PDF equivalente y mira la línea que aparece debajo de la experiencia en Python.
2. Anota **dónde dudaste primero**, qué pensabas que iba a pasar y qué viste. Ejemplo: `C05 | Falló para mí | Pensé que “Límites” solo quedaba en el perfil | Aparece en el PDF`. Tu observación sobre si enviarías un CV con esa presentación complementa la verificación técnica.
3. Usa este formato para cualquier caso y añade tanto los que pasan como los que fallan:

   `R02 | commit | Cxx | Pasó/Falló/Parcial/Pendiente | navegador/API/CLI/suite | resultado | evidencia`

4. Si quieres una fase en vivo, define antes el portal, consulta, ubicación y volumen; las fuentes condicionales necesitan además el permiso explícito de su propia interfaz. Esa fase sirve para valorar relevancia y disponibilidad reales. No hace falta para repetir R01.

## 8. Evidencias y límites

- Capturas, registros de prueba, texto del CV y respuestas locales de R01: `%TEMP%\opencode\qa-jobsearch-20261130-r01\`. Los nombres de evidencia de la tabla corresponden a esta carpeta. Los archivos de diagnóstico `01-inicio.png` y `03-vacante-guardada.png` son intentos anteriores; para la evidencia de arranque y guardado usa `02-vacantes-vacio.png` y `04-vacante-guardada.png`.
- Cierre verificado de los cuatro procesos de servidor de prueba (`54245`, `54353`, `55194`, `55254`) y de las sesiones de Chromium. Ninguno de esos puertos quedó escuchando. El primer arranque del conector desde su carpeta temporal no sirvió los recursos de la web; se corrigió el directorio de ejecución a `app/`, tal como indica la receta. El build normal se verificó por separado. El equipo no tenía `ffmpeg` en `PATH`; la evidencia visual de esta ronda quedó en capturas, junto con pasos y resultados.
- Las verificaciones de herramientas del repositorio también pasaron: `python tools/lint_skills.py`, `python tools/security_guards.py` y `python tools/test_source_package.py` (5 pruebas).
- Los cambios sugeridos no se implementaron. En un ciclo posterior siguen pendientes las comprobaciones manuales indicadas en C01–C12, fuentes reales, temporizadores a tiempo real y juicio del usuario sobre relevancia y documentos. El [informe anterior de verificación](verification-2026-11-10.md) aporta contexto, pero sus resultados no se contaron como pruebas ejecutadas en R01.
