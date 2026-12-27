# Preparar formularios externos

En **Postulaciones → Banco de respuestas frecuentes (ES / EN)**, elige el idioma, escribe la pregunta y selecciona la redacción aprobada en **Mi perfil**. Guarda la versión con **Aprobar y guardar versión**. Para actualizar una respuesta, elige su entrada y aprueba otra versión. Retirarla la excluye de futuras exportaciones. Las versiones históricas se conservan en el almacenamiento del navegador, por origen y puerto de la app. Los respaldos del servidor no incluyen ese almacenamiento.

En la postulación, abre **Documentos, historial y avances → Preparar formulario externo**. Confirma la URL exacta del formulario, incluida la ruta, los parámetros y el fragmento. Carga las opciones vigentes y selecciona los datos de contacto autorizados, las respuestas en el idioma de la vacante y, si corresponde, la versión del CV. Puedes especificar cómo está redactada cada pregunta en esa vacante y comprobar si la afirmación figura en el CV. Exporta la selección a un archivo JSON.

## Instalar la extensión local

1. En Chrome abre `chrome://extensions`. En Edge abre `edge://extensions`.
2. Activa **Modo de desarrollador**, pulsa **Cargar descomprimida** y selecciona la carpeta `app/extension/autofill`.
3. Abre la URL exacta de la vacante, pulsa **Postulaciones locales** en la barra de extensiones y abre el JSON que exportaste.
4. Pulsa **Previsualizar campos**, revisa etiquetas y valores, selecciona los campos y pulsa **Rellenar seleccionados**. Revisa el resultado en la página. Si el portal cambia de URL, genera un paquete con la nueva URL.
5. Usa manualmente las respuestas del paquete, adjunta el CV elegido y completa el envío desde el portal.

El JSON contiene la selección en texto claro. Usa archivos exportados por ti y elimínalos cuando termines. Retirar una respuesta o cambiar el perfil solo afecta exportaciones futuras. La extensión conserva el paquete en memoria mientras el panel está abierto y usa únicamente `activeTab` y `scripting`. La app conserva sus controles de acceso por loopback.

El rellenado se limita a nombre completo, correo y teléfono en campos de texto visibles, vacíos y con etiquetas reconocidas en el documento principal. Los formularios embebidos, etiquetas ambiguas, preguntas de selección, credenciales, datos sensibles y archivos requieren intervención manual. Al rellenar, la página recibe los valores y puede ejecutar su propia lógica. La extensión no envía el formulario ni cambia el estado de la postulación.

## Prueba local

Con las dependencias de `app` y el Chromium de Playwright ya instalados, ejecuta desde `app`:

```powershell
bun run typecheck
bun run test:e2e autofill.browser.ts
```

La prueba intercepta una URL local y usa un formulario sintético sin conexiones externas ni datos reales.
