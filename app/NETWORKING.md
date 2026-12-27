# Networking

Abre **Networking** en el menú para ver todos los contactos. Desde una ficha, **Networking de la vacante** muestra los contactos vinculados a la vacante y los contactos generales de su empresa. Usa la opción del menú para volver a la vista completa.

1. En **Añadir contacto**, escribe el nombre y la empresa. Puedes añadir un cargo y un enlace al perfil profesional.
2. Si eliges una vacante, la app toma su empresa y ofrece las postulaciones existentes de esa vacante. El contacto también puede quedar asociado únicamente a una empresa.
3. Registra cada conversación en **Historial de conversaciones**. Indica cuándo ocurrió y escribe tus notas. Las entradas se ordenan por fecha de conversación.
4. Actualiza el referido, el siguiente paso y el recordatorio en **Editar contacto**. Los recordatorios aparecen ordenados por fecha y muestran si están vencidos. Para quitar uno, borra su fecha. Las fechas se ingresan y muestran en hora de Bogotá. Consulta los recordatorios en Networking.
5. Usa los enlaces para buscar reclutadores o empleados manualmente. La búsqueda se abre en otra pestaña e incluye el nombre de la empresa.
6. En **Borradores de contacto**, elige español o inglés y el tipo de mensaje. El borrador usa el nombre, la empresa y la vacante cuando está disponible. Revisa el texto antes de copiarlo. El envío depende de ti.

Los contactos, conversaciones y recordatorios se guardan en la base SQLite local de la app dentro de `JOBSEARCH_DATA_DIR`. Los respaldos de la base incluyen esos datos. Conserva los respaldos en un lugar privado. La app prepara los borradores en el navegador y la búsqueda externa solo se abre al pulsar su enlace.

Pruebas de la función desde `app/` con Bun 1.3.14

```powershell
bun test tests/networking.test.ts
bun run typecheck
```
