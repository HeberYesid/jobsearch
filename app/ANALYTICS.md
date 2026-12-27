# Analítica de postulaciones

En **Postulaciones**, abre **Ya completé el envío** después de confirmar el
envío al empleador. Marca el CV guardado que efectivamente usaste o indica la
versión de un CV externo. Usa la misma etiqueta externa cada vez que envíes
esa misma versión. Si la versión es incierta, deja el campo vacío. Puedes
declarar la carta junto al CV. Registra la fecha de cada respuesta del
empleador, invitación a entrevista, ronda, oferta o rechazo en el historial.

En **Resultados**, elige las fechas de envío y los días de observación. En
**Entrevistas y tiempos de respuesta** puedes abrir los segmentos. El
**Informe semanal** muestra recuentos, acciones y ofertas para revisar en
Mercado. **Exportar informe JSON** incluye la analítica y los registros de
la cohorte. La lectura y el cálculo son locales.

## Cohorte y métricas

- La cohorte incluye una postulación por su primer envío efectivo, con extremos
  inclusivos. El corte usa la fecha de ocurrencia de cada evento. Las correcciones
  excluyen su evento objetivo desde la fecha de la corrección. Usa **Corregir un
  registro sin borrar su historial** para rectificar. Si cambias el evento de
  envío, el flujo existente pide corregir primero sus resultados dependientes y
  registrarlos de nuevo después del envío corregido.
- La tasa de entrevista divide las postulaciones que registraron su primera
  entrevista o ronda dentro de la ventana entre todos los envíos que ya
  cumplieron la ventana, incluidos los que siguen sin respuesta registrada.
  La ventana predeterminada es de 14 días de 24 horas y su último instante es
  inclusivo. Las respuestas tardías siguen visibles en el resumen histórico.
- La mediana se calcula entre quienes registraron primera respuesta dentro de
  la ventana completa. Se consideran respuesta un contacto, entrevista, ronda,
  oferta o rechazo. El silencio solo indica ausencia de respuesta registrada.
- Se requieren al menos cinco envíos con ventana completa para mostrar un
  porcentaje y cinco respuestas con ventana completa para mostrar una mediana.
  Los recuentos siguen visibles. Los segmentos se ordenan por nombre. La fuente
  identifica el origen de la vacante guardada, y el idioma corresponde al de la
  vacante revisada al registrar el envío. La familia se infiere con patrones ES/EN
  del título de esa observación. Las coincidencias múltiples o insuficientes
  quedan como desconocidas.
- Los CV guardados se agrupan por el hash de contenido del artefacto declarado,
  que aparece abreviado junto a la versión en el formulario. La numeración local
  de artefactos pertenece a cada postulación. La declaración de un CV externo se
  agrupa por etiqueta exacta, normalizada en Unicode y sin espacios en los
  extremos. El informe reserva un grupo para envíos con varios CV distintos
  declarados. Si solo hay una carta, un CV preparado o ninguna asociación
  verificable en el historial, la versión figura como desconocida. El registro
  refleja lo que confirma la persona y admite envíos anteriores sin migración.

## Informe semanal y Mercado

La semana es un intervalo móvil de siete días que termina en el corte del
informe. El informe cuenta los envíos nuevos y resume los que cumplieron la
ventana durante esos siete días. Ambos conjuntos respetan el filtro de envíos.
El seguimiento sugiere comprobar los procesos que cumplieron la ventana y
siguen sin una respuesta registrada al corte. Los recuentos reflejan el historial
disponible, que puede cambiar al registrar resultados o corregir eventos.

La sección de Mercado muestra hasta tres habilidades del top técnico del mes
del corte con menciones locales y sin coincidencia en el perfil aprobado vigente.
El botón abre ese mes con el filtro de habilidades ausentes ya marcado. Mercado
usa su muestra de búsquedas guardadas y puede mostrar un mes parcial. Sus
menciones permiten revisar evidencia y decidir qué aprender. Las diferencias de
tasas entre segmentos son descriptivas y no permiten atribuir resultados a una
fuente, familia, idioma, CV o brecha. Para reconstrucciones históricas, la
fecha del mes se conserva y la muestra de Mercado y el perfil se consultan tal
como están al ejecutar el informe.

La UI solicita `GET /api/outcomes?analytics=1` con los filtros existentes.
El resumen histórico y el informe HTML local conservan su flujo anterior.

## Evolución y segmentos nuevos

En Resultados, los controles de frecuencia y métrica cambian el gráfico con
teclado o puntero. Los valores están escritos junto a las barras y en la tabla.
La comparación muestra el cambio entre los dos últimos periodos elegibles.

Los filtros usan hora de Bogotá (UTC−05:00). La evolución muestra hasta ocho
semanas de lunes a domingo u ocho meses calendario. Solo incluye periodos
enteros dentro del filtro y del corte. Los meses pueden tener distinta cantidad
de días. La comparación de tasas requiere que el periodo entero haya completado
la ventana de observación y que haya cinco envíos maduros por periodo.

Las tecnologías se extraen con el catálogo de Mercado de la observación
guardada. Un envío puede pertenecer a varias tecnologías. La modalidad usa
el campo guardado en esa observación. Los datos ausentes quedan como desconocidos.

Al registrar el primer envío se guarda el puntaje calculado por jobMatch, la
versión del perfil empleado y la observación. Si el registro se hace con retraso,
la instantánea corresponde al momento de registro. Un envío corregido conserva
la instantánea original. Los envíos históricos sin instantánea y los puntajes
ausentes quedan como desconocidos. Los intervalos son 0–49, 50–74 y 75–100.

Las recomendaciones comparan los extremos conocidos de modalidad y
compatibilidad a partir de cinco envíos maduros por grupo y diez puntos
porcentuales de diferencia. Muestran entrevistas, denominadores y diferencia.
Son observaciones descriptivas para revisar los cargos o requisitos de cada
grupo. El puntaje expresa compatibilidad con el perfil y la vacante guardados.
