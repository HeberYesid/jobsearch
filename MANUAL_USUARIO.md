# Manual de usuario — AI Job Search (OpenCode + LatAm)

## 1. Qué hace la aplicación

AI Job Search es un espacio local para organizar una búsqueda laboral con evidencia. Permite:

- conservar un perfil bilingüe con versiones y fuentes;
- guardar vacantes manualmente y revisar su idioma, ubicación y datos faltantes;
- consultar Remotive, Remote OK y We Work Remotely respetando caché, pausas y límites;
- comparar requisitos con afirmaciones aprobadas del perfil;
- preparar CV, carta o notas de entrevista con redacción sustentada;
- registrar preparación, envío y respuestas sin enviar postulaciones automáticamente;
- importar historiales antiguos mediante vista previa;
- crear y verificar respaldos privados;
- consultar resultados descriptivos de la búsqueda.

### Mercado: decidir qué aprender

Abre **Mercado** para ver las diez habilidades técnicas más mencionadas en tus búsquedas. Puedes cambiar de mes o de búsqueda, consultar **Idiomas** e **Interpersonales**, o filtrar las habilidades que no figuran en tu perfil aprobado. El puesto se mantiene al filtrar. Elige una habilidad para ver su trayectoria y las frases de las ofertas que explican su conteo. También puedes consultar estas frases desde la ficha de una vacante.

Por ejemplo, **30 de 100 · 30 %** significa que 30 vacantes únicas de esa muestra mencionan la habilidad. No significa que las 30 la exijan. Se reconocen términos y variantes en español e inglés; un término que el catálogo no reconozca no aparecerá. Una oferta que mencione Python varias veces o coincida con dos búsquedas sigue contando una sola vez en la vista conjunta.

En **Configurar búsquedas y actualización diaria** puedes cambiar las búsquedas iniciales, añadir otras y activar la actualización diaria. Por defecto está apagada. Si la activas, puedes decidir por separado si permite consultas de red. **Actualizar con datos guardados** usa las vacantes y las copias de consultas anteriores. **Actualizar y consultar fuentes públicas** permite una consulta de red para esa ejecución. El histórico inicial de tres meses tiene cobertura parcial. La base puede superar las 1.000 ofertas y muestra rankings antes de llegar a esa cantidad. El volumen real depende de tus criterios y de las fuentes, que conservan sus límites y periodos de espera.

El mes corresponde a la **publicación**; si no se conoce, se usa la primera vez que se encontró la vacante. Una oferta descubierta tarde puede cambiar un mes anterior. Compara los porcentajes junto con el tamaño de cada muestra y revisa si cambiaste tus búsquedas. La actualización diaria requiere que la aplicación esté en ejecución; al volver a abrirla intenta recuperar la actualización pendiente.

La aplicación no confirma por sí sola que una afirmación sea verdadera, no inventa experiencia y no envía formularios a empleadores.

## 2. Datos y privacidad

Los datos privados se guardan por defecto en `job_scraper/local/`, que está ignorado por Git. El perfil no se aprueba automáticamente al instalar el proyecto. Cada afirmación debe conservar su fuente, contribución, extracto de evidencia y límites.

Mantén privados los respaldos: contienen la misma información personal que el workspace activo. La aplicación escucha solo en loopback (`127.0.0.1`) y rechaza hosts u orígenes externos.

## 3. Requisitos

Para el flujo local solo necesitas Bun 1.3.14:

```powershell
bun --version
```

Para generar PDF necesitas además:

```powershell
lualatex --version
xelatex --version
pdftotext -v
```

La ausencia de TeX no impide preparar o exportar el contenido en texto.

## 4. Iniciar y cerrar

Sigue [los pasos de instalación y arranque](SETUP.md#personal-local-workspace).
Abre la dirección que imprime la terminal, normalmente `http://127.0.0.1:3210`.
Para cerrar la app, pulsa `Ctrl+C` en la terminal del servidor. La guía de arranque
también explica cómo elegir un puerto o separar los datos para una prueba.

## 5. Primer recorrido recomendado

1. Abre **Mi perfil**.
2. Lee la conciliación de fuentes y revisa las discrepancias pendientes.
3. Aprueba solo contactos y afirmaciones que puedas defender en una entrevista.
4. Abre **Vacantes** y pega una publicación completa.
5. Registra los requisitos uno por uno y revisa inventario, interpretación y objetivo.
6. Evalúa la vacante con el perfil actual.
7. En **Postulaciones**, prepara el contenido y registra un siguiente paso.
8. Revisa el texto antes de guardar una versión.
9. Registra un envío únicamente cuando lo hayas completado fuera de la aplicación.
10. Usa **Resultados** para observar la cohorte y sus respuestas.

## 6. Mi perfil

### Revisar fuentes existentes

En **Mi perfil**, usa **Revisar archivos existentes del perfil** para consultar las fuentes originales. Leer una fuente no aprueba sus afirmaciones.

La conciliación puede señalar diferencias entre el CV y un proyecto observado, experiencia que necesita evidencia autorizada, niveles de idioma que no deben equipararse o preferencias de cargo que aún no están confirmadas.

### Guardar una afirmación

Abre **Añadir una afirmación y su evidencia** y completa:

- tipo: habilidad, proyecto, formación, idioma, experiencia, preferencia u otra categoría disponible;
- redacción en español;
- redacción en inglés solo si existe una versión sustentada;
- contexto: académico, personal, profesional o colaborativo;
- contribución concreta;
- nivel de idioma o años profesionales solo cuando estén sustentados;
- fuente, ubicación y extracto mínimo;
- qué se comprobó;
- límites, discrepancias y puntos por confirmar.

Autoriza guardar el extracto y aprueba por separado la redacción en cada idioma que quieras usar. Puedes dejar otra redacción pendiente. Las notas internas se conservan en el perfil y no se incluyen en el texto ni en el PDF de un documento nuevo. Si el empleador necesita una aclaración, inclúyela en la redacción que apruebas. La aplicación conserva las versiones anteriores.

En **Preferencias de búsqueda**, puedes indicar residencia, objetivo y modalidades aceptadas para comparar vacantes. Deja sin confirmar los datos que todavía no has decidido.

`Declarada`, `Artefacto observado`, `Ejecución observada`, `Con evidencia contradictoria` y `Sin resolver` son estados diferentes. Una afirmación académica o personal no satisface automáticamente un requisito de años profesionales.

### Datos de contacto

Los contactos se guardan por separado de la evidencia. Solo se insertan en un documento cuando eliges explícitamente incluirlos.

## 7. Vacantes

### Elegir qué revisar hoy

Abre **Hoy** para ver hasta cinco vacantes guardadas. La bandeja se recalcula al abrirla, sin consultar portales. Prioriza las recomendaciones vigentes, la coincidencia del cargo con tu objetivo, los requisitos sustentados y las habilidades distintas que aparecen en la oferta y en tu perfil aprobado. En caso de empate favorece el cierre más cercano y después la captura más reciente.

Cada ficha muestra el motivo, los requisitos sustentados, lo que falta por confirmar y el cierre si se conoce. «Remoto» por sí solo deja el país por confirmar. **Revisar vacante** abre la publicación y su comparación de requisitos. Las ofertas cerradas, vencidas, vinculadas como duplicado o que ya tienen una postulación se omiten.

En **Coincidencia automática**, abre **Citas y evidencia de la coincidencia** para contrastar cada conclusión con la oferta y tu perfil aprobado. El puntaje estima compatibilidad entre los datos conocidos. Revisa también los requisitos pendientes y las incompatibilidades. **Descartar de Hoy** retira la oferta de la bandeja. Puedes abrirla en **Vacantes** y elegir **Quitar decisión**. Guardar o descartar influye en el orden de Hoy. Puedes revertir la decisión sin modificar la evidencia ni la evaluación manual. [Cómo se calcula la coincidencia](app/MATCHING.md).

En la ficha, **Networking de la vacante** permite registrar un contacto, preparar un mensaje y fijar un recordatorio. Revisa las sugerencias y su procedencia antes de añadir un contacto. Desde **Hoy** puedes abrir los seguimientos pendientes. **Networking** muestra las entrevistas vinculadas a tus contactos. Tú decides cuándo enviar el mensaje. [Guía de contactos y referidos](app/NETWORKING.md).

### Guardar una publicación

En **Vacantes**, abre **Guardar una vacante** y completa cargo, empresa si aparece, enlace original, texto completo, idioma, ubicación y salario tal como aparecen. Puedes indicar la fecha original si figura en la fuente. Los campos ausentes quedan desconocidos. La fuente manual conserva el texto original y la fecha de captura.

### Filtrar por fecha

En **Vista de vacantes**, elige **Publicadas recientemente** o **Detectadas recientemente**, selecciona las últimas **6, 24 o 72 horas** y aplica el filtro. Son ventanas móviles contadas desde el momento de la consulta. La primera vista exige que la fuente respalde una publicación original con hora y zona; una fecha que solo indica el día queda en la lista general. Ashby informa la **última publicación registrada**. El **primer hallazgo** es la observación más antigua del grupo de duplicados: una vacante detectada hoy pudo publicarse antes. Las horas se muestran en la zona de Bogotá.

### Buscar un contacto de contratación

En la ficha, pulsa **Buscar contacto**. Si el texto guardado publica un correo para postular, verás la dirección, el extracto y la fuente. Puedes usar **Copiar dirección**; si el navegador bloquea el portapapeles, selecciona y copia el texto. Si la publicación pide un formulario o no se encuentra un correo de contratación, abre el canal oficial. Copiar o abrir un enlace no registra ningún envío; la postulación y el mensaje los haces tú. La app no verifica si el buzón recibe mensajes.

### Revisar requisitos

Selecciona la vacante y abre **Preparar comparación requisito por requisito**. Para cada requisito, copia el texto exacto, indica su ubicación, elige categoría y prioridad, selecciona el resultado de comparación, vincula una afirmación cuando corresponda y escribe la justificación y el alcance de la evidencia. Si una cita no aparece en la publicación, corrígela antes de evaluar. Registra país, modalidad, idioma o años solo si la publicación los exige.

Pulsa **Revisar lista antes de evaluar**. Revisa la lista que te muestra la app, marca las confirmaciones que correspondan y pulsa **Evaluar esta lista**. Si cambias el borrador, vuelve a guardar y revisar la lista. Las propuestas del asistente también se evalúan desde la lista guardada. Si una condición obligatoria no está sustentada o la lista está incompleta, la app no recomienda automáticamente.

Para comparar experiencia profesional, elige el ámbito indicado en la vacante. En **Mi perfil**, registra el ámbito de cada afirmación de experiencia y solo los años sustentados en ese ámbito. Por ejemplo, los años de soporte IT no acreditan años de desarrollo. Deja el ámbito sin confirmar si no puedes comprobarlo; el requisito quedará pendiente. Selecciona «Acepta explícitamente cualquier ámbito profesional» solo si la publicación lo indica.

### Duplicados

**Revisar un posible duplicado** permite vincular dos publicaciones que representan la misma vacante o separarlas cuando son requisiciones distintas. El vínculo conserva las observaciones originales.

## 8. Buscar oportunidades

Las búsquedas nuevas incluyen Get on Board, Remotive, Remote OK, We Work Remotely y diez fuentes adicionales. Ashby aporta Kiwi, LatamCent y Katapult Labs. Greenhouse aporta Encora y AspenView. Lever aporta Jeeves y Caseware. Himalayas consulta las vacantes recientes de ingeniería, desarrollo, prácticas y machine learning abiertas a Colombia y conserva los enlaces de postulación y vencimientos. Hacker News consulta los anuncios del último hilo mensual *Who is hiring?*. La fuente Y Combinator consulta las publicaciones recientes de startups en HN Jobs. En Buscar también puedes abrir el catálogo completo de ingeniería de YC.

Buscar y las nuevas búsquedas periódicas incluyen títulos editables en español e inglés para desarrollo, IA, datos, perfiles junior y prácticas. En la CLI, `search` sin argumentos usa los mismos términos. Get on Board excluye ofertas vencidas y toma el final del día en Bogotá cuando el cierre solo indica fecha. Remotive incluye todas sus categorías. Cada fuente utiliza caché y límites de consulta. LinkedIn e Indeed siguen requiriendo ubicación y autorización expresa.

En **Buscar**, escribe términos separados por comas, selecciona las fuentes y ejecuta **Buscar oportunidades**. Abre **Vacantes de esta consulta** para ver cuáles son nuevas, cambiaron o ya estaban guardadas. Puedes guardar los términos, las fuentes y los filtros que seleccionaste; confirma los permisos de fuentes condicionales en cada ejecución. Ubicación, modalidad, antigüedad y paginación dependen de la fuente, tal como indica el formulario. Revisa cada resultado antes de recomendarlo o preparar una postulación. Las fuentes no admitidas se pueden trabajar pegando la vacante manualmente.

En **Importar y respaldar**, puedes procesar una alerta o una oferta guardada como `.eml`, HTML, texto, enlace o JSON. La vista previa detecta cargo, empresa, ubicación, enlace de postulación y enlaces Greenhouse, Lever, Ashby, Workable o Workday. Necesitas un cargo y al menos un enlace de origen o de postulación. Si faltan empresa, ubicación o el enlace de postulación, puedes confirmar esos datos faltantes antes de guardar. La importación no inicia sesión, reutiliza cookies ni envía postulaciones; la observación original y cualquier observación ATS relacionada se conservan por separado.

### Seguir empresas en Ashby, Greenhouse, Lever y Workable

En **Buscar → Empresas vigiladas**, elige una empresa del catálogo o abre **Añadir tablero**. Usa el enlace público del tablero (`https://jobs.ashbyhq.com/empresa`), escribe un nombre y separa por comas los términos del cargo que te interesan. Puedes mantener hasta 20 tableros activos. **Actualizar tablero** establece el inventario la primera vez, sin emitir avisos. Después, un cargo nuevo que coincide con tus términos y admite Colombia según la fuente genera un aviso dentro de la app; una ubicación ambigua queda para revisión en **Vacantes**. Abre el aviso para ver la ficha y marcarlo como leído.

En **Ajustes del tablero** puedes activar la revisión cada hora o pausar el tablero. El PC y la app deben estar en marcha. Las consultas manuales y automáticas comparten la caché y respetan las pausas del proveedor, así que el siguiente intento puede tardar más de una hora. Pausar el tablero conserva tus vacantes y postulaciones. Este flujo usa la API pública y no requiere suscripciones ni credenciales (**$0**).

Filtra los avisos por compatibilidad y revisa la evidencia. Puedes activar avisos de escritorio, Telegram o correo. Configura las credenciales fuera del repositorio y decide si quieres compartir detalles por Telegram. Para mantener la vigilancia con tu PC apagado necesitas otro equipo encendido. Consulta la [Configuración del radar](app/RADAR.md).

### Programación local

En **Buscar → Programar búsquedas locales**, escribe los términos, elige las fuentes y una frecuencia de 6, 12 o 24 horas. Marca **Activar esta búsqueda periódica** y guarda. Puedes pausarla desde la misma pantalla. Mientras el servidor local está abierto, atiende las búsquedas activadas aunque cierres la pestaña.

Para que la búsqueda también funcione con el servidor cerrado, abre PowerShell en la carpeta del repositorio con Bun en el PATH. Revisa la tarea y, si quieres activarla para tu cuenta de Windows, instálala:

```powershell
.\tools\jobsearch-task.ps1 -Action Preview
.\tools\jobsearch-task.ps1 -Action Install
```

La tarea usa la carpeta de datos de la app. Si usas otra, especifica su ruta absoluta con `-DataDir` al instalarla. Windows comprueba si hay búsquedas pendientes al iniciar sesión y cada 15 minutos mientras el equipo está encendido y tu sesión está iniciada. Cada búsqueda vencida se ejecuta una vez, aunque haya perdido varios intervalos. También se revisa el siguiente tablero de empresa con seguimiento automático pendiente. Se mantienen los límites de cada fuente.

Para consultar la última ejecución o quitar la tarea, usa `-Action Status` o `-Action Remove`. Quitarla conserva tus búsquedas guardadas. Si mueves Bun, el repositorio o la carpeta de datos, quita la tarea e instálala con las rutas nuevas.

En **Hoy → Resumen diario** verás las vacantes abiertas guardadas por primera vez desde la medianoche de Bogotá, los cierres conocidos en los próximos siete días y los siguientes pasos vencidos de tus postulaciones activas. Puedes desplegar cada grupo y abrir la vacante. La última consulta de cada fuente indica si devolvió resultados, usó caché, quedó en pausa o falló. También se indica si aún no hubo consultas.

## 9. Postulaciones

**Preparar postulación** crea un registro local en estado de preparación o continúa uno que estaba guardado. No envía nada. En **Postulaciones** puedes definir el siguiente paso y su fecha, abrir el historial, preparar contenido para CV/carta/entrevista, revisar texto y cambios, exportar Markdown, aprobar contenido, preparar un paquete JSON de revisión y registrar respuestas, entrevistas, ofertas o rechazos.

En **Entregables que pide la vacante**, anota solo lo que solicita la publicación: por ejemplo, CV y portafolio, o carta y respuestas si las pide. Marca qué elementos están listos. Si cambia la publicación, revisa otra vez la lista. La lista del último CV sigue disponible para comprobar el estado de ese documento.

La redacción nueva debe aprobarse primero en **Mi perfil**. El contenido se construye con afirmaciones elegibles para el idioma de la publicación; las brechas no se rellenan con palabras clave.

### Preparar un formulario externo

Con una versión del perfil guardada, abre **Postulaciones → Banco de respuestas frecuentes**. Revisa y aprueba cada respuesta en su idioma. En **Documentos, historial y avances → Preparar formulario externo**, indica la URL exacta y el ID de la extensión. Selecciona los datos y autorízalos durante cinco minutos. Introduce el puerto y el código de un solo uso en la extensión, revisa la vista previa y elige los campos que quieres rellenar. Adjunta el CV y envía el formulario manualmente. El banco se guarda en la base local y se incluye en los respaldos. Para migrar respuestas antiguas, usa **Importar historial de este navegador** desde el mismo navegador y puerto. [Instalación de la extensión](app/AUTOFILL.md).

### Registrar un envío

Abre **Ya completé el envío** solo después de terminar el envío en el portal externo. Indica fecha y hora, método o referencia y confirma explícitamente que completaste el envío. La aplicación no abre el portal ni envía el formulario por ti. Si registras una fecha futura, el informe la excluirá hasta que llegue el momento indicado.

### Corregir un registro

Si registraste algo por error, abre **Corregir un registro sin borrar su historial**. Corrige primero los resultados que dependan de ese evento. El evento original permanece visible y la corrección se añade al historial.

## 10. Documentos y PDF

La revisión ocurre por etapas separadas: texto propuesto, revisión de contenido, compilación, extracción, cobertura literal de términos, páginas dentro del objetivo e inspección visual manual. La cobertura literal no es una puntuación ATS. Un término no sustentado no se inserta.

Si las herramientas TeX no están disponibles, conserva el texto Markdown y completa la revisión en ese formato. Con MiKTeX, el comando generado usa `--no-shell-escape` y desactiva la instalación automática de paquetes.

## 11. Importar historiales

En **Importar y respaldar** elige `seen_jobs.json`, con un objeto que contiene `seen`, o `Tracker CSV`, con encabezados únicos e incluyendo `title`.

Ejemplo mínimo:

```json
{
  "seen": {
    "legacy-1": {
      "title": "Backend Developer",
      "url": "https://example.org/jobs/backend",
      "company": "Example Co",
      "description": "Python and FastAPI",
      "language": "en"
    }
  }
}
```

Indica fuente, carga o pega el contenido, pulsa **Ver importación propuesta**, revisa advertencias, marca aceptación y confirma. Los datos originales se conservan y las etiquetas antiguas no demuestran evaluación ni envío. Los trackers ambiguos requieren clasificar cada fila como guardada, en preparación u omitir.

## 12. Respaldos

En **Respaldo local**, pulsa **Crear respaldo privado**, guarda el identificador y pulsa **Comprobar copia restaurada**. La verificación restaura en una carpeta temporal separada, compara huellas, cuenta registros y revisa referencias de evidencia y documentos. No reemplaza el workspace activo.

## 13. Resultados

**Resultados** distingue vacantes descubiertas, evaluaciones, postulaciones en preparación, envíos de la cohorte, respuestas, entrevistas, rondas, ofertas y rechazos. Puedes filtrar por fechas y elegir los días de madurez de una postulación reciente. El silencio no se interpreta como rechazo. Los conteos son descriptivos y no prueban causalidad ni cobertura total de Internet.

Las agrupaciones por documento pueden solaparse. Si no vinculaste un documento al registrar el envío, aparecerá como versión no registrada.

En **Entrevistas y tiempos de respuesta**, compara los envíos por fuente, familia de cargo, idioma y versión del CV. Al registrar un envío, identifica el CV que usaste o deja la versión desconocida. Revisa el número de envíos con suficiente tiempo de observación antes de comparar tasas. Compara periodos, tecnologías, modalidad y compatibilidad al enviar. Los cambios posteriores del perfil conservan la puntuación histórica. El **Informe semanal** reúne los próximos pasos. [Guía de analítica](app/ANALYTICS.md).

## 14. Errores frecuentes

- `LOCAL_SERVICE_UNAVAILABLE`: inicia el servidor y revisa `JOBSEARCH_PORT`.
- `FORBIDDEN_ORIGIN`: usa exactamente `http://127.0.0.1:<puerto>`.
- `SOURCE_COOLDOWN_OR_QUOTA`: espera la hora indicada; una consulta manual no salta el límite.
- `SUBMISSION_NOT_RECORDED`: registra primero un envío confirmado.
- `CONTENT_REVIEW_REQUIRED`: aprueba el contenido antes de compilar.
- `STALE_ARTIFACT`: la vacante o el perfil cambiaron; prepara una versión nueva.
- `INPUT_HASH_MISMATCH`: vuelve a generar la vista previa de importación.
- `TRACKER_CLASSIFICATION_REQUIRED`: clasifica todas las filas ambiguas.
- `FREQUENCY_REQUIRED`: selecciona 6, 12 o 24 horas.
- `DATA_DIRECTORY_OWNED`: otro proceso usa la carpeta; no borres su bloqueo sin verificarlo.

## 15. Lista antes de usar un documento

Comprueba idioma, fuentes, contribución, brechas, ubicación, modalidad, autorización, años, contacto aprobado, revisión de texto, extracción y páginas. Revisa también los archivos exactos que pide el empleador.

La aplicación prepara y registra decisiones; la decisión final y el envío siguen siendo tuyos.
