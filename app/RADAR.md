# Radar de empresas

En **Buscar → Empresas vigiladas**, abre el catálogo, elige una empresa y revisa los términos del cargo antes de guardar. También puedes añadir por URL un tablero público de Ashby, Greenhouse, Lever, Lever EU o Workable. Puedes activar hasta 20 tableros.

## Catálogo inicial

El 27 de diciembre de 2026 se comprobó el listado público de cada cuenta Workable con `details=true`. Estos ejemplos documentan ubicaciones publicadas. Las ofertas pueden cerrar y cada nueva oferta se evalúa por separado.

| Empresa | Oferta observada | Ubicación publicada |
| --- | --- | --- |
| [Nuvei](https://apply.workable.com/nuvei/) | [Client Support Specialist](https://apply.workable.com/nuvei/j/D8A1BC530B/) | Bogotá, Colombia. La descripción indica modalidad remota o híbrida. |
| [Keen](https://apply.workable.com/keen/) | [Technical Support Agent (English)](https://apply.workable.com/keen/j/A9249FDCDE/) | Bogotá, Colombia. |
| [HireHawk](https://apply.workable.com/hirehawk/) | [Accounts Receivable & Accounts Payable Specialist (Remote) \| LATAM](https://apply.workable.com/hirehawk/j/E7C6FFAE55/) | Colombia figura entre las ubicaciones del cargo remoto. |

## Inventario, compatibilidad y avisos

**Actualizar tablero** crea un inventario inicial silencioso. Las siguientes lecturas completas detectan ofertas nuevas, reaparecidas y cambios en el aviso. Las lecturas fallidas, parciales o en caché conservan el último inventario completo. La bandeja agrupa por vacante canónica y omite oportunidades cerradas, vencidas o ya postuladas.

Un aviso requiere coincidencia con un término del título y evidencia de que la ubicación es compatible con las reglas conservadoras del radar para Colombia. Las vacantes con modalidad o ubicación incierta quedan disponibles en Vacantes. En la bandeja puedes filtrar por evidencia de encaje, bloqueos o casos por evaluar. La explicación de `jobMatch` muestra requisitos, citas y cobertura con el perfil aprobado actual. La ubicación publicada y el encaje con el perfil son indicadores distintos. Ambos requieren revisión antes de postular.

Workable usa el [listado público documentado](https://help.workable.com/hc/en-us/articles/115012771647-Using-the-Workable-API-to-create-a-careers-page). Su URL publicada redirige a `apply.workable.com/api/v1/widget/accounts/{slug}?details=true`. El radar hace GET directamente a ese destino verificado. Usa los shortcodes públicos para construir enlaces de vacante y excluye ubicaciones secundarias marcadas como ocultas. Los tableros Ashby conservan una hora entre lecturas. Greenhouse, Lever y Workable esperan seis horas entre lecturas y permiten hasta cuatro intentos por tablero en 24 horas. El radar aplica pausas entre solicitudes al mismo proveedor y respeta bloqueos y Retry-After.

## Entrega opcional

- **Escritorio.** Activa los avisos y concede permiso al navegador. Requiere una pestaña abierta. Los avisos recientes muestran cargo, empresa, salario cuando se pudo extraer y el enlace HTTPS disponible. Un clic abre la oferta.
- **Telegram.** Configura `JOBSEARCH_RADAR_TELEGRAM_TOKEN` y `JOBSEARCH_RADAR_TELEGRAM_CHAT_ID` en el entorno privado del proceso. Activa el canal para recibir el conteo. Si también activas los detalles, se incluyen cargo, empresa, salario publicado y enlace HTTPS. Cuando el mensaje llega al límite de tamaño, la bandeja local conserva todos los avisos.
- **Correo.** Configura `JOBSEARCH_RADAR_RESEND_KEY`, `JOBSEARCH_RADAR_EMAIL_FROM` (remitente de un dominio verificado) y `JOBSEARCH_RADAR_EMAIL_TO` (un destinatario), y activa el envío de detalles. El radar usa [Resend](https://resend.com/docs/api-reference/emails/send-email) para entregar un resumen en texto plano por actualización.

Los canales externos reciben datos públicos de las ofertas y el destino configurado. El encaje del perfil queda en la app. La bandeja se guarda antes de intentar la entrega. Si el proveedor falla o el proceso se interrumpe, consulta la bandeja. Los envíos externos carecen de reintentos automáticos y «aceptado» indica respuesta de la API de correo.

## Ejecución con el PC apagado

1. Prepara una máquina privada siempre encendida con Bun y las dependencias de `app/`. Configura tableros con **Revisar automáticamente**. Para trasladar una instalación, cierra el servicio y restaura una copia consistente del directorio de datos en un disco local del equipo. Elige un solo equipo como propietario activo.
2. Programa esta ejecución cada minuto en el Programador de tareas de Windows o en cron. Usa rutas absolutas y configura JOBSEARCH_DATA_DIR en el entorno del programador con el mismo directorio privado que usa el servicio. Si antes pasabas la ruta como argumento, configura esta variable antes de actualizar. El argumento opcional solo se acepta si coincide con el directorio configurado o, sin la variable, con el predeterminado. El proceso procesa el trabajo vencido, revisa como máximo un tablero por ejecución y termina.

   ```text
   /ruta/bun /ruta/jobsearch/app/src/background.ts
   ```

3. Usa una cuenta dedicada, directorio de datos privado y variables de entorno protegidas para los canales que habilites. Configura el programador para omitir una nueva instancia si la anterior sigue en curso. Si ya hay un servidor propietario activo en la misma máquina, la ejecución programada devuelve `already_running`. Puedes abrir la app en ese equipo para revisar su bandeja. Mantén el servidor ligado a loopback.
4. Comprueba el próximo intento, el último inventario y el estado de entrega en **Empresas vigiladas**. Cuando el equipo vuelve tras una interrupción, el radar continúa desde la próxima revisión vencida. Telegram y correo pueden funcionar con el navegador y el PC personal apagados si el otro equipo permanece activo.

Validación local con bases temporales y transportes simulados. La comprobación en vivo se limitó a lecturas de fuentes públicas.
