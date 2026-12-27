# Preparar formularios externos

1. Carga `app/extension/autofill` como extensión descomprimida desde `chrome://extensions` o `edge://extensions`, con **Modo de desarrollador** activado. Copia el ID que muestra la extensión.
2. En **Postulaciones → Documentos, historial y avances → Preparar formulario externo**, indica la URL exacta (incluidos parámetros y fragmento) y el ID de la extensión. Carga las opciones vigentes y marca los datos que quieres compartir. Para educación, experiencia y respuestas del banco, escribe la etiqueta exacta de cada pregunta. Si eliges un CV, podrás ver si contiene la afirmación correspondiente.
3. Pulsa **Autorizar selección durante 5 minutos** y copia el código. Abre la extensión desde la pestaña de la vacante, indica el puerto que muestra la app, pega el código y conecta. Cuando el navegador lo solicite, permite el acceso a `http://127.0.0.1` para alcanzar el puerto local. Cada código se canjea una vez y la sesión vive en el panel hasta que cierres el panel o termine el plazo original.
4. Pulsa **Previsualizar campos**, revisa cada valor, marca los campos deseados y pulsa **Rellenar seleccionados**. Vuelve a previsualizar si aparecen campos en la misma URL. Si cambia la URL, el perfil, el contacto seleccionado, una respuesta seleccionada o la vigencia del CV, prepara una nueva autorización.
5. Revisa lo escrito en el portal. Adjunta el CV y envía el formulario manualmente.

La app transmite los datos seleccionados directamente sobre loopback. El código se pega en el panel y viaja en el cuerpo de la solicitud. La extensión requiere una URL exacta y un documento principal. Se admiten entradas de texto, URL, correo, teléfono, número, áreas de texto, listas de selección única, grupos de radio con leyenda y casillas afirmativas. Las opciones deben coincidir con el texto aprobado. Los campos con valores, ambiguos, ocultos o sensibles, los archivos, los marcos embebidos y los controles personalizados requieren intervención manual. La página recibe eventos `input` y `change` y puede ejecutar su propia lógica.

## Banco bilingüe y respaldo

En **Postulaciones → Banco de respuestas frecuentes (ES / EN)**, elige el idioma, escribe la pregunta, selecciona una afirmación aprobada del perfil y guarda una versión. Retirar una respuesta conserva su historial y la excluye de conexiones futuras. Cada idioma conserva sus propias versiones.

Si usabas la versión anterior, visita la app desde el mismo perfil del navegador y origen (incluido el puerto) y pulsa **Importar historial de este navegador**. Repite desde cada origen que contenga historial. La app elimina la copia local que logró importar y conserva el origen ante errores o conflictos. La importación se puede repetir sin duplicar versiones. El banco de SQLite queda incluido en los respaldos normales del servidor. Los códigos y sesiones en memoria se pierden al reiniciar y no forman parte del respaldo.

## Pruebas sintéticas

Desde `app`, con Bun, Playwright y el Chromium completo de Playwright instalados:

```powershell
bun run typecheck
bun test tests/autofill.test.ts
bun run test:e2e autofill.browser.ts
```
