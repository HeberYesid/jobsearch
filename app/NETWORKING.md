# Networking

Abre **Networking de la vacante** en su ficha para ver las sugerencias. Primero aparecen las personas vinculadas a esa vacante, incluidos los vínculos resueltos por una unión de duplicados. Después aparecen las personas registradas en la misma empresa, aunque estén vinculadas a otra vacante. La comparación de empresa normaliza mayúsculas, Unicode y espacios. Los nombres parecidos y las empresas sin identificar requieren revisión manual. El menú **Networking** vuelve a la lista completa.

## Descubrir y registrar contactos

1. Abre **Descubrir contactos en fuentes públicas** desde una vacante. Los enlaces permiten buscar páginas de equipo o carreras y perfiles públicos. Al pulsarlos, el buscador recibe el nombre de la empresa y los términos de búsqueda.
2. Revisa el correo de contratación si aparece en la captura guardada. La app muestra el fragmento, el origen, la fecha y el enlace cuando consta. Si la publicación indica usar un formulario, verás el canal indicado. Una dirección publicada puede corresponder a un buzón de equipo.
3. Para guardar a una persona que aparece en una página pública que permite la consulta, selecciona **Añadir contacto**. Escribe su nombre, empresa y, si consta, cargo o perfil. En **Procedencia del contacto**, guarda el enlace junto con el fragmento que sustenta su identidad y empresa. Puedes corregir o retirar esa procedencia editando el contacto. Si la fuente no identifica a una persona, conserva el canal oficial como referencia y deja el alta para cuando puedas verificar la identidad.
4. Vincula una vacante y, opcionalmente, una postulación de esa vacante. Usa **Historial de conversaciones** para registrar interacciones y **Editar contacto** para actualizar el estado del referido.

El descubrimiento fuera de la publicación guardada se hace mediante enlaces de búsqueda y revisión humana. La app analiza la captura local y conserva la procedencia aportada por el usuario. La vigencia de los perfiles y de los canales publicados requiere revisión en sus fuentes.

## Borradores y seguimiento

- Elige el idioma y si quieres presentarte, retomar una conversación o consultar por un referido. Puedes incorporar la redacción exacta de un proyecto o habilidad confirmada en el perfil vigente, con evidencia conservada y aprobación para ese idioma. Si faltan afirmaciones aprobadas, el borrador sigue disponible con el contexto del contacto y de la oportunidad.
- Revisa y edita el texto. Marca **Revisé este borrador** para habilitar **Copiar borrador**. Cualquier edición o cambio de selección desactiva la confirmación. El envío es manual y externo a la app.
- Define un siguiente paso y su recordatorio en hora de Bogotá. **Hoy** muestra los vencidos y los de los próximos siete días, ordenados por fecha. **Abrir contacto** lleva directamente a su tarjeta. Edita la fecha para reprogramar o bórrala para retirar el recordatorio.

## Conversión observada a entrevista

Networking muestra los contactos con postulación vinculada, los que tienen un envío vigente y cuántos de estos tienen una entrevista o ronda posterior o simultánea al envío. La tasa divide el último grupo por los contactos con envío. En el contexto de una vacante, la métrica se limita a los vínculos de esa vacante. Cada contacto cuenta una vez, incluso con varias rondas. Si dos contactos comparten una postulación, cada uno refleja el mismo resultado.

Las correcciones de eventos y cambios de vínculo actualizan las cifras. El resultado describe una asociación entre registros. No demuestra que el contacto haya causado la entrevista ni registra cuántos mensajes se enviaron.

## Privacidad y pruebas

Los contactos, fuentes, conversaciones y recordatorios se guardan en SQLite dentro de `JOBSEARCH_DATA_DIR` y forman parte del respaldo. Los borradores se preparan en el navegador y la búsqueda externa solo se abre al pulsar un enlace. Las notas, afirmaciones del perfil y direcciones registradas quedan fuera de las consultas de búsqueda.

Desde `app/`, con Bun 1.3.14 y Chromium de Playwright instalado

```powershell
bun test tests/networking.test.ts
bun run typecheck
bun run test:e2e -g "Networking revisa|una vacante conecta"
```

Las pruebas usan empresas, personas, perfiles, entrevistas y fuentes sintéticas. Cubren coincidencias, datos faltantes, revisión de borradores, recarga, correcciones, privacidad y ausencia de solicitudes externas durante el flujo local.
