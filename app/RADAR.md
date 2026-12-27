# Radar de empresas

En **Buscar → Empresas vigiladas**, añade el enlace HTTPS directo al tablero público de Ashby, Greenhouse o Lever, incluido Lever EU. Indica el nombre visible y los términos de cargo separados por comas. El límite es de 20 tableros activos. Los tableros Ashby existentes conservan su configuración.

**Actualizar tablero** establece un inventario inicial silencioso. Puedes activar la revisión automática mientras el servicio esté activo. Ashby conserva su intervalo de una hora. Greenhouse y Lever esperan seis horas por tablero, con hasta cuatro intentos por 24 horas. El radar aplica una pausa de cinco segundos entre solicitudes al mismo proveedor y respeta Retry-After y bloqueos. Las lecturas fallidas, parciales y en caché conservan el último inventario completo.

Un cargo reaparecido estuvo ausente de la lectura completa anterior. Un cambio refleja diferencias en el contenido o los datos principales del aviso. Una vacante antigua tiene una fecha pública de al menos 30 días. En Ashby esa fecha corresponde a la publicación más reciente informada. Se conservan hasta 30 señales de la última lectura por tablero.

Los avisos internos se crean para cargos nuevos o reaparecidos que coincidan con un término del título y tengan evidencia de compatibilidad con Colombia. Se agrupan por vacante canónica y se omiten vacantes confirmadas como cerradas, vencidas o ya postuladas. La compatibilidad usa reglas conservadoras de ubicación y modalidad. La revisión humana sigue disponible en Vacantes.

## Canales opcionales

- **Escritorio.** Activa el canal desde Notificaciones y concede permiso al navegador. Requiere una pestaña de la app abierta y se limita a avisos recientes del navegador en uso.
- **Telegram.** Entrega al proceso del servicio las variables `JOBSEARCH_RADAR_TELEGRAM_TOKEN` y `JOBSEARCH_RADAR_TELEGRAM_CHAT_ID` desde un entorno privado. Usa un chat que ya admita mensajes del bot. Reinicia el servicio y guarda la preferencia en Notificaciones. Cada actualización con avisos envía un único mensaje con el conteo. La API local muestra el estado de configuración y de la última entrega, sin credenciales. Las entregas fallidas se registran sin reintentos.

Workable queda pendiente de una política de acceso y un adaptador admitidos. El correo requeriría una integración de entrega y configuración adicional. Las pruebas del radar usan fuentes y transporte de Telegram simulados.
