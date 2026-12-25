# Calendario de Fechas: mes compacto y agenda del día (Android) + contexto de mes (PWA)

Fecha: 2026-12-25 · Origen: auditoría UX v2, hallazgos A1, A2 y N4 (lote 3).
Implementado en Android 0.27.38 y en la PWA `/app/dates`.

Sustituye la cuadrícula de mes como vista principal en móvil sin tocar datos,
sincronización ni reglas de eventos: se reutilizan los mismos endpoints y
proyecciones del mes (`GET /api/v1/dates?from=…&to=…` en Android y
`loadDatesCalendar` en la PWA).

## Antes y después

**Antes (Android, móvil).** El mes era una rejilla de siete columnas con el
número del día y hasta dos títulos de evento dentro de cada celda. En 360–390 dp
cada celda medía unos 44–48 dp de ancho y los títulos quedaban apretados; la
selección del día se anunciaba de forma incompleta y solo se avanzaba mes a mes.
Cambiar de mes vaciaba la lista y una respuesta lenta podía pisar el mes nuevo.

**Después (Android, móvil `< 600 dp`).**

1. **Cabecera de mes**: flecha anterior, nombre del mes, flecha siguiente
   (objetivos de 44 dp, con los textos existentes `datesPreviousMonth` /
   `datesNextMonth`) y acción **Hoy** (`datesToday`). El nombre cambia al
   instante al pulsar una flecha; la petición del mes anterior se cancela.
2. **Mes compacto**: celdas de al menos 44 × 48 dp con el número del día y hasta
   tres puntos del color de cada categoría (nunca el título, nunca 9 sp). El día
   de hoy lleva un tinte suave y el día seleccionado un tinte y borde de acento.
   Cada celda es `selectable(role = Button)` con descripción completa
   `fecha larga + número de eventos` (`dateDayDescription`); TalkBack anuncia
   fecha, recuento y estado seleccionado.
3. **Agenda del día**: debajo del mes, el encabezado con la fecha completa
   (`FormatStyle.FULL`) y las tarjetas de evento del día seleccionado, con el
   mismo `DatesEventCard` de la lista de Próximos (título 15 sp, hora/fecha,
   categoría, participantes y recordatorios). Si ese día no tiene eventos se
   muestra `datesNoDayEvents`; si el mes está vacío, `datesNoMonthEvents`.
4. **Leyenda** de categorías presentes en el mes y estados explícitos de carga
   (indicador ligado a `monthLoading`), error con **Reintentar** y vacío.
5. **Día inicial**: hoy en el mes actual; en otro mes, el primer día con
   eventos; si no hay eventos, el día 1.

**Tabletas y pantallas anchas (`>= 600 dp`).** Se conserva la cuadrícula de mes
con los títulos de los eventos dentro de cada celda (texto de 12 sp, sin 9 sp),
la misma cabecera con Hoy, la misma semántica de celda y la agenda del día
debajo.

**Contexto conservado (Android N4).** Abrir un evento y volver mantiene `month`
y `selectedDay`; guardar una edición, crear o borrar refresca el mes actual sin
resetear la selección. Al cambiar de mes se limpia la selección para no arrastrar
un día de otro mes. La petición de mes se identifica con un contador y un `Job`:
si llega tarde una respuesta de un mes anterior se descarta, y su `finally` no
apaga el indicador de carga del mes vigente.

## PWA (`/app/dates`)

- **Pestañas**: `Próximos` y `Calendario` conservan `month` en el enlace, de modo
  que ir a Próximos y volver no reinicia el mes.
- **Enlaces de evento**: desde el calendario y desde Próximos llevan
  `?tab=calendar&month=YYYY-MM` o `?month=YYYY-MM`; el detalle, la edición y el
  alta reenvían ese contexto en sus enlaces de vuelta, en campos ocultos
  (`return_tab`, `return_month`) y en el `redirect` de las acciones de crear,
  editar, borrar y salir. Un mes inválido en el formulario se descarta y nunca se
  usa como URL de redirección.
- **Hoy y etiqueta**: el calendario añade un enlace **Hoy** de 44 px que apunta
  al mes actual y la etiqueta del mes es `aria-live="polite"`. Las flechas de mes
  siguen siendo enlaces de 44 px y el panel móvil ya usa la agenda a partir de
  `< 640 px` (A1, del lote 1).
- **Error**: el enlace de reintento conserva pestaña y mes.

## Accesibilidad y tokens

- Solo tokens semánticos de ambos temas (`surface`, `border`, `accent`,
  `mutedForeground`, `foreground`, `destructive`) y los tonos de módulo que ya
  usan los chips de Fechas; sin colores nuevos.
- Objetivos táctiles: flechas y Hoy de 44 dp; celdas de mes de 44 × 48 dp;
  tarjetas de evento con área completa; enlaces de la PWA de 44 px.
- Semántica: botones de mes con `contentDescription`, celdas con fecha completa
  y recuento, estado `Selected` en la celda activa, encabezado de agenda legible.
- Idiomas: las cadenas nuevas (`datesToday`, `datesDayEventOne`,
  `datesDayEvents`, `datesNoDayEvents`) están en los nueve catálogos de Android.
  La PWA reutiliza `Today`, ya presente en el catálogo web.
- 360 dp y traducciones largas: la cabecera admite dos líneas de mes y el botón
  Hoy es compacto; las celdas no contienen texto de evento. En RTL el orden de
  filas se invierte con el layout de Compose y en la PWA se usan propiedades
  lógicas.

## Pruebas

- `DatesScreenCalendarTest`: mes compacto frente a ancho, agenda del día y
  selección, descripción accesible con fecha y recuento, celdas de 44 dp, Hoy,
  cambio de mes inmediato con cancelación de la respuesta obsoleta, día sin
  eventos y estado vacío del mes, edición con refresco y contexto conservado.
  Usa un `today` fijo inyectado en `DatesScreen` (25/12/2026) para no depender
  del reloj ni de la zona horaria de CI.
- `DatesScreenCalendarWideTest`: la cuadrícula ancha con títulos sigue bajo la
  cabecera y sobre la agenda.
- `DatesModelTest`: fecha larga, descripción de celda (singular/plural) y día
  inicial.
- PWA: `dates-context.test.ts`, `month-calendar.test.tsx`, `page.test.tsx`,
  detalle/edición/alta, `actions.test.ts`, `detail-actions.test.tsx` y
  `app.css.test.ts` (44 px y agenda móvil).
