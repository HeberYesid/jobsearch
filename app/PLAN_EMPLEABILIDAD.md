# Plan de implementación para la búsqueda de empleo

Plan de GPT-6.3 Astra sobre la revisión `86cb45b`. Cada línea de trabajo corresponde a un agente GPT-6.2 Sol en un worktree independiente.

## Recorrido y criterios de aceptación

1. **Encontrar vacantes compatibles.** En Hoy y en la ficha, mostrar qué requisitos se cumplen y cuáles faltan. Con una oferta remota sin país, dejar la elegibilidad pendiente. Si exige tres años de desarrollo, la experiencia en soporte no los acredita. El usuario puede corregir su selección y conservar la evaluación manual.
2. **Conseguir un referido.** Desde una vacante, registrar un contacto y una conversación, preparar un mensaje en el idioma elegido y programar un seguimiento. Al reiniciar, conservar el vínculo con la empresa y la fecha. El envío queda a cargo del usuario.
3. **Vigilar empresas.** Añadir tableros de Greenhouse y Lever junto con Ashby. Probar inventario inicial, nueva vacante, repetición de consulta y fallo temporal. Debe aparecer un solo aviso por novedad. Los canales externos requieren activación expresa.
4. **Completar formularios.** Aprobar respuestas en cada idioma, elegir los datos que se comparten con la extensión y revisar los campos antes de rellenarlos. Comprobar en un formulario sintético que los campos sensibles y el envío permanecen bajo control del candidato.
5. **Medir resultados.** Comparar entrevistas por fuente, familia de cargo, idioma y CV enviado. Separar envíos recientes y versiones desconocidas. Una corrección de envío debe reflejarse en las métricas. Mostrar denominadores y advertir cuando hay pocos datos.

## Integración

- Conservar los cambios locales ajenos al plan. Integrar los commits por separado y revisar las conexiones compartidas en navegación, rutas, almacenamiento y ficha de vacante.
- Ejecutar comprobación de tipos, pruebas de servicios y HTTP, compilación y pruebas de interfaz disponibles sobre datos sintéticos. Revisar especialmente la navegación entre las cinco funciones.
- Referencia inicial con Bun 1.3.14 y acceso a loopback: 134 pruebas aprobadas, una prueba opcional de LaTeX omitida y cero fallos.
- Evaluar la utilidad con el tiempo de revisión por vacante, las respuestas por canal y las entrevistas por envío maduro. Comparar periodos equivalentes y evitar atribuir causalidad a diferencias pequeñas.
