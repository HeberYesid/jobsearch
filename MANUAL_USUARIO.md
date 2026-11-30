# Manual de usuario — AI Job Search (OpenCode + LatAm)

## 1. Qué hace la aplicación

AI Job Search es un espacio local para organizar una búsqueda laboral con evidencia. Permite:

- conservar un perfil bilingüe con versiones y fuentes;
- guardar vacantes manualmente y revisar su idioma, ubicación y datos faltantes;
- consultar Remotive y Remote OK respetando caché, pausas y límites;
- comparar requisitos con afirmaciones aprobadas del perfil;
- preparar CV, carta o notas de entrevista con redacción sustentada;
- registrar preparación, envío y respuestas sin enviar postulaciones automáticamente;
- importar historiales antiguos mediante vista previa;
- crear y verificar respaldos privados;
- consultar resultados descriptivos de la búsqueda.

### Mercado: decidir qué aprender

Abre **Mercado** para ver las diez habilidades técnicas más mencionadas en tus búsquedas. Puedes cambiar de mes o de búsqueda, consultar **Idiomas** e **Interpersonales**, o filtrar las habilidades que no figuran en tu perfil aprobado. El puesto se mantiene al filtrar. Elige una habilidad para ver su trayectoria y las frases de las ofertas que explican su conteo. También puedes consultar estas frases desde la ficha de una vacante.

Por ejemplo, **30 de 100 · 30 %** significa que 30 vacantes únicas de esa muestra mencionan la habilidad. No significa que las 30 la exijan. Se reconocen términos y variantes en español e inglés; un término que el catálogo no reconozca no aparecerá. Una oferta que mencione Python varias veces o coincida con dos búsquedas sigue contando una sola vez en la vista conjunta.

En la configuración de Mercado puedes cambiar las búsquedas iniciales, añadir otras y activar la actualización diaria. Para la primera carga, pulsa **Actualizar ahora**: se aprovechan las vacantes guardadas y las publicaciones que las fuentes admitidas todavía exponen. El histórico inicial de tres meses tiene cobertura parcial. La base puede superar las 1.000 ofertas y muestra rankings antes de llegar a esa cantidad. El volumen real depende de tus criterios y de las fuentes, que conservan sus límites y periodos de espera.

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

Desde la raíz del repositorio:

```powershell
cd app
bun install --frozen-lockfile --ignore-scripts
bun test
bun run typecheck
bun run dev
```

Abre `http://127.0.0.1:3210`.

El arranque usa siempre `3210` (o el puerto indicado en `JOBSEARCH_PORT`). Solo si está ocupado prueba los siguientes, hasta 20 puertos adicionales, e informa la dirección efectiva en la consola. Otros errores no cambian el puerto. Si usa un puerto alternativo, configura ese mismo `JOBSEARCH_PORT` para la CLI. No abras instancias adicionales para revisar cambios: reinicia la existente. El puerto `0` queda reservado para pruebas con asignación automática.

Para usar otra carpeta temporal y otro puerto:

```powershell
$env:JOBSEARCH_DATA_DIR = "$env:TEMP\jobsearch-prueba"
$env:JOBSEARCH_PORT = "3217"
bun run dev
```

Cierra con `Ctrl+C`. Solo debe existir un proceso por carpeta de datos. Si aparece un bloqueo por `owner.lock`, comprueba primero que el proceso anterior ya terminó y elimina únicamente el bloqueo de esa carpeta.

Para ejecutar la versión compilada:

```powershell
bun run build
bun run start
```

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

Marca las dos casillas de autorización y confirmación para guardar una nueva versión. La aplicación conserva las versiones anteriores; no reescribe la historia.

`Declarada`, `Artefacto observado`, `Ejecución observada`, `Con evidencia contradictoria` y `Sin resolver` son estados diferentes. Una afirmación académica o personal no satisface automáticamente un requisito de años profesionales.

### Datos de contacto

Los contactos se guardan por separado de la evidencia. Solo se insertan en un documento cuando eliges explícitamente incluirlos.

## 7. Vacantes

### Guardar una publicación

En **Vacantes**, abre **Guardar una vacante** y completa cargo, empresa si aparece, enlace original, texto completo, idioma, ubicación y salario tal como aparecen. Los campos ausentes quedan desconocidos. La fuente manual conserva el texto original y la fecha de captura.

### Revisar requisitos

Selecciona la vacante y abre **Preparar comparación requisito por requisito**. Para cada requisito, copia el texto exacto, indica su ubicación, elige categoría y prioridad, selecciona el resultado de comparación, vincula una afirmación cuando corresponda y escribe la justificación y el alcance de la evidencia. Registra país, modalidad, idioma o años solo si la publicación los exige.

Marca que revisaste todos los requisitos, todas las condiciones obligatorias y la alineación con tus objetivos. La recomendación requiere un inventario revisado, completo y sustentado. Si falta una condición obligatoria, queda desconocida o contradice el perfil, no se recomienda automáticamente.

### Duplicados

**Revisar un posible duplicado** permite vincular dos publicaciones que representan la misma vacante o separarlas cuando son requisiciones distintas. El vínculo conserva las observaciones originales.

## 8. Buscar oportunidades

La búsqueda automática admite las fuentes registradas como API pública o RSS (Remotive, Remote OK y el feed RSS de We Work Remotely). LinkedIn e Indeed tienen adaptadores de página pública condicionales: requieren ubicación y confirmación explícita de uso personal de bajo volumen, sin cuenta, cookies ni envío. Cada fuente tiene caché, pausas y un máximo local de intentos en una ventana móvil de 24 horas. Himalayas, Working Nomads, GetOnBoard, Hacker News y YC aparecen como condicionales hasta completar la revisión de contrato o resolver su adaptador; Torre, Wellfound, Elempleo, Magneto y Computrabajo permanecen en importación asistida. Una respuesta vacía, una pausa o un bloqueo de fuente no significa que no existan vacantes.

En **Buscar**, escribe términos separados por comas, selecciona las fuentes, opcionalmente guarda un nombre de criterios y ejecuta **Buscar oportunidades**. Revisa cada resultado antes de recomendarlo o preparar una postulación. Las fuentes no admitidas se pueden trabajar pegando la vacante manualmente.

En **Importar y respaldar**, puedes procesar una alerta o una oferta guardada como `.eml`, HTML, texto, enlace o JSON. La vista previa detecta cargo, empresa, ubicación, enlace de postulación y enlaces Greenhouse, Lever, Ashby, Workable o Workday. Si faltan empresa, ubicación, cargo o enlace de aplicación, debes confirmarlo explícitamente. La importación no inicia sesión, reutiliza cookies ni envía postulaciones; la observación original y cualquier observación ATS relacionada se conservan por separado.

### Programación local

La programación está desactivada inicialmente. Abre **Programar búsquedas locales**, escribe términos, elige 6, 12 o 24 horas, selecciona fuentes, marca la activación y guarda. El PC y la aplicación deben permanecer encendidos. No se instala un servicio de Windows. Los intervalos perdidos se agrupan en una sola consulta posterior y no generan una ráfaga. Puedes desactivar la frecuencia guardada desde la misma pantalla.

## 9. Postulaciones

**Preparar postulación** crea un registro local en estado de preparación. No envía nada. En **Postulaciones** puedes definir el siguiente paso y su fecha, abrir el historial, preparar contenido para CV/carta/entrevista, revisar texto y cambios, exportar Markdown, aprobar contenido, preparar un paquete JSON de revisión y registrar respuestas, entrevistas, ofertas o rechazos.

La redacción nueva debe aprobarse primero en **Mi perfil**. El contenido se construye con afirmaciones elegibles para el idioma de la publicación; las brechas no se rellenan con palabras clave.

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
