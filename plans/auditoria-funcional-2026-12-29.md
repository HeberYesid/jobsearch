# Auditoría funcional del espacio local

Base revisada `9896253`. Objetivo: evitar que una acción guarde datos distintos de los que ve el usuario y mantener accesibles los registros al crecer la base. Usar datos ficticios en un directorio temporal, sin envíos ni cambios en perfiles reales.

## Orden y criterios de aceptación

1. En `app/src/ui/client.ts`, invalidar la revisión al cambiar el archivo, el contenido o el formato. Probar un CSV con cargo Developer, previsualizar y cambiar a Designer. No se debe poder aceptar Developer. Repetir con una oferta, una lectura tardía y un archivo mayor de 800 KB.
2. En la misma interfaz, retrasar la respuesta de Buscar y abrir Mi perfil. El título, contenido y foco deben corresponder al perfil. Repetir al abrir dos vacantes sucesivas.
3. En `app/src/services/workspace.ts` y la vista de postulaciones, conservar el vencimiento al editar solo el texto. Permitir borrarlo de forma explícita. Con un envío vigente, impedir un segundo envío o cerrar sin envío. Comprobar que una corrección legítima permite volver a registrar el envío.
4. En `app/src/http/routes.ts`, ordenar antes de paginar cuando se solicite orden descendente. Verificar la postulación 101 en la primera página, conservar la página al editar y permitir elegir duplicados más allá del registro 100.
5. En `app/src/cli.ts`, comprobar que el orden de `--opt-in` y el identificador no cambia el resultado, rechazar valores ausentes y permitir navegar por las listas. En `app/src/services/schedules.ts`, impedir activar fuentes incompatibles y permitir desactivarlas.
6. En `app/extension/autofill/form.js`, probar un formulario con campo oculto y correo. El correo se puede seleccionar y el campo oculto queda intacto.
7. En `app/e2e`, comparar los mismos casos con y sin paralelismo. Cada prueba debe tener almacenamiento y puerto propios. Retirar solo pruebas con evidencia de duplicación o falta de uso. Conservar la prueba opcional de PDF.

## Verificación

Desde `app`, con Bun 1.3.14 y Node disponibles, ejecutar en orden:

```powershell
bun install --frozen-lockfile --ignore-scripts
bun run typecheck
bun run lint
bun test ../tools/portal_normalization.test.ts
bun run test --coverage --coverage-reporter=lcov --coverage-dir=.scratch/coverage
bun ../tools/check_coverage.ts
bun run build
bun run playwright install chromium
bun run test:e2e
```

En cada `.opencode/skills/*/cli`, instalar con el mismo comando y ejecutar `bun test --coverage --coverage-reporter=lcov --coverage-dir=.scratch/coverage` y `bun ../../../../tools/check_coverage.ts .scratch/coverage/lcov.info --cli`. Exigir cero fallos. Separar errores de conexión local y dependencias ausentes de defectos reproducibles. Si una comprobación requiere credenciales, datos reales o un envío, detener esa comprobación y documentar el límite.
