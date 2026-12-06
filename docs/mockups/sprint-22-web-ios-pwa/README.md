# Mockup — Web de iPhone como PWA

**Sprint:** 22 · **Tarea:** [01](../../tasks/sprint-22-web-ios-pwa/task-01.md)
**Spec:** [`2026-12-06-web-ios-pwa-design.md`](../../superpowers/specs/2026-12-06-web-ios-pwa-design.md)
**Plan:** [`2026-12-06-web-ios-pwa.md`](../../superpowers/plans/2026-12-06-web-ios-pwa.md)
**Estado:** pendiente de aprobación del propietario (puerta del sprint). Sin esta aprobación no se
escribe código de producto.

## Cómo verlo

Abrir [`index.html`](index.html) en el navegador. No carga fuentes, scripts ni hojas externas: todo
vive en el fichero y funciona incluso sin red.

- **En el móvil:** arriba hay un selector nativo de pantalla, dos flechas de 44 px y el botón de
  tema. El selector agrupa las pantallas (App, OweNo, NotNow, Entrada y estados), así que ninguna
  queda escondida.
- **En el escritorio:** la barra superior muestra todas las pantallas como chips. Las flechas
  izquierda/derecha del teclado también cambian de pantalla.
- **Enlace directo:** `index.html?screen=owe-detalle&theme=dark` (también vale `#owe-detalle`).
  Tema: `system` (defecto), `light` o `dark`.
- Cada marco mide **390 × 844** (iPhone 14). En una pantalla de móvil el marco ocupa el ancho
  disponible y el contenido se desplaza dentro del teléfono.
- La barra inferior del producto navega de verdad: Inicio, Módulos y Ajustes. Las tarjetas abren su
  pantalla y la flecha ‹ vuelve. El segmento de tema de Ajustes cambia también el mockup.
- **Sin red** y **Vacío** son estados, no destinos: se abren desde la barra de revisión porque la app
  no navega a ellos. La barra de revisión no es UI del producto; el teléfono sí.

Los textos de demo están en español porque es el idioma de revisión; en producto salen de
`packages/i18n` (9 idiomas, inglés como clave). Los datos —familia, saldos, tareas— son inventados.

## Inventario

| # | Pantalla | Qué muestra | Tarea del sprint |
|---|---|---|---|
| 1 | **Inicio** | Saludo, widgets del servidor de OweNo y NotNow, aviso de versión nueva y campana | 04, 05 |
| 2 | **Módulos** | Rejilla de módulos activos; solo lo concedido, sin tienda | 04, 05 |
| 3 | **OweNo · grupos** | Saldo total y grupos con su saldo; menú a ajustes del grupo | 06 |
| 4 | **OweNo · detalle** | Saldo del grupo, pestañas Actividad/Saldos, liquidación sugerida y movimientos | 06 |
| 5 | **OweNo · miembros** | Miembros con rol y saldo, invitación pendiente y salida bloqueada por deuda | 07 |
| 6 | **OweNo · ajustes** | Nombre, emoji, moneda, categorías, importación CSV, archivar y borrar | 07, 08 |
| 7 | **NotNow · listas** | Mis tareas, solicitudes, listas con progreso y power, nueva lista y reordenar | 09 |
| 8 | **NotNow · mis tareas** | Pendientes y hechas de todas las listas; reclamar y completar en la tarjeta | 09 |
| 9 | **NotNow · tarea** | Tarea con fecha, repetición y power; completar, reclamar, editar y petición | 09 |
| 10 | **NotNow · peticiones** | Recibidas y enviadas con aceptar/rechazar, y clasificación de power de la temporada | 10 |
| 11 | **Ajustes** | Perfil, idioma, tema, notificaciones, instalar, dispositivos, changelog y sesión | 11 |
| 12 | **Instalar en Safari** | Los tres gestos reales de Safari y la hoja de compartir con «Añadir a pantalla de inicio» | 02, 03, 13 |
| 13 | **Sin red** | Cascarón cacheado, aviso explícito, reintento y ningún dato guardado | 02, 04 |
| 14 | **Estado vacío** | Usuario sin módulos: explicación y salida, sin rejilla vacía | 04, 05 |

### Trazabilidad con las tareas del plan

| Tarea | Dónde se revisa en el mockup |
|---|---|
| 02 · Cascarón PWA | Aviso «Versión nueva lista» (Inicio), pantalla sin red, guía de instalación, `scope` visible en la URL `/app` |
| 03 · Enrutado por plataforma | Guía de instalación: solo iOS; el pie recuerda que Android va a la app |
| 04 · Cimiento del cliente | Barra de tres pestañas, cabeceras con volver, estados vacío y sin red, tema e idioma en Ajustes |
| 05 · Inicio y módulos | Pantallas 1 y 2 |
| 06 · OweNo grupos y detalle | Pantallas 3 y 4 |
| 07 · OweNo miembros y ajustes | Pantallas 5 y 6 |
| 08 · OweNo import CSV | Fila «Importar de Splitwise» en la pantalla 6 (el asistente de 4 pasos no entra en este brief) |
| 09 · NotNow listas y tareas | Pantallas 7, 8 y 9 |
| 10 · NotNow peticiones y powers | Pantalla 10 |
| 11 · Ajustes | Pantalla 11 |
| 13 · Landing, docs y cierre | Guía de instalación y encuadre de la URL `/app`; la landing no se rediseña aquí |

## Decisiones que este mockup fija

1. **Tres pestañas persistentes.** Inicio, Módulos y Ajustes viven en la barra inferior en todas las
   pantallas de la app; los módulos son pilas dentro de Módulos, con ‹ para volver. Ninguna pantalla
   queda sin una salida visible.
2. **Dedo, no ratón.** Todo objetivo táctil mide al menos 44 × 44 px: pestañas, botones, filas,
   selectores y acciones de tarjeta. El contenido no genera scroll horizontal a 390 px.
3. **OweNo elige su grupo dentro del módulo.** No hay selector global de grupo. El detalle agrupa
   Actividad y Saldos; Miembros es pantalla propia. El dinero solo se registra en el cliente.
4. **NotNow pone «Mis tareas» primero.** Reclamar y completar ocurren en la tarjeta, sin abrir la
   lista. Solicitudes y power comparten pantalla porque se consultan juntos.
5. **Plazos y power se ven antes de actuar.** Una tarea muestra fecha, repetición, power y quién la
   pide en la misma pantalla que sus acciones.
6. **Estados honestos.** Sin red se ve el cascarón y un aviso, nunca cifras guardadas. Sin módulos se
   ve una explicación, no una rejilla vacía. La app no oculta permisos por UI: decide el servidor.
7. **Actualización sin sorpresas.** El service worker nuevo espera y la app ofrece «Actualizar»; no
   recarga a espaldas del usuario.
8. **La instalación es una guía, no un botón.** Safari no ofrece `beforeinstallprompt`; la guía
   enseña Compartir → Añadir a pantalla de inicio. Solo aparece en iOS y dentro de `/app`.
9. **La PWA está confinada a `/app`.** El mockup muestra esa URL en la guía; landing y panel no
   llevan manifest, service worker ni instalación.
10. **Tokens de `apps/admin/tokens.json`, sin colores nuevos.** Los tintes de estado se derivan del
    token con `color-mix` sobre `surface`; no hay ningún hex fuera de la tabla. Sin fuentes externas:
    pila del sistema.
11. **Idioma por cookie, tema por perfil.** El idioma nunca va en la URL; el tema usa el perfil y, sin
    elección, `prefers-color-scheme`.

## Ambigüedades resueltas

- **`estado vacío`:** se representa como Módulos sin módulos activos, el caso real de un usuario
  recién invitado sin concesiones. Las listas vacías de NotNow usan el mismo patrón.
- **NotNow «peticiones»:** incluye la clasificación de power y temporada en la misma pantalla porque
  la tarea 10 los entrega juntos; no se añade una pantalla extra fuera del brief.
- **Lista de NotNow:** el brief no pide detalle de lista. La tarjeta de lista enseña dos tareas y
  «Ver todas» lleva a Mis tareas; tocar una tarea abre la tarea.
- **Import de OweNo:** aparece como fila en ajustes del grupo; el asistente de cuatro pasos de la
  tarea 08 no forma parte de las pantallas mínimas.
- **Idioma del mockup:** español, igual que los mockups anteriores; la implementación traduce desde
  `packages/i18n` y estos textos no son literales de producto.

## Tokens y accesibilidad

- Paleta de identidad D, espejo exacto de `apps/admin/tokens.json`; claro y oscuro.
- Radios de tarjeta 12 px y control 8 px, los del token; la píldora y el marco son excepciones de
  forma, no de color.
- Contraste AA comprobado en ambos temas para texto principal, secundario, acento y las cuatro
  píldoras de estado (≥ 4,5:1 en texto normal; ≥ 4,6:1 en las píldoras tras ajustar el tinte).
- Foco visible con `:focus-visible`; el segmento, las pestañas y el selector se anuncian con
  `aria-current`/`aria-selected` cuando aplica.
- Revisado a 390 px y a 1200 px con render headless: `scrollWidth == clientWidth` en las 14
  pantallas (sin scroll horizontal) y ningún objetivo táctil visible por debajo de 44 px.

## Qué no cubre, a propósito

- Login, alta por invitación y migración por QR: reutilizan `/invite/[token]` y no cambian.
- El asistente completo de importación de Splitwise (tarea 08), más allá de su entrada.
- Pantalla propia de power/temporadas y archivo de temporadas: la clasificación se enseña dentro de
  peticiones.
- push web (tarea 12, puerta aparte), notificaciones del sistema y widgets de iOS.
- Administración de la instancia: en iPhone se usa el panel; no hay pantalla admin en `/app`.
- Android y escritorio: en Android se va a la app; el escritorio conserva la landing.
- Capturas PNG: el HTML navegable es el artefacto de revisión, como en el sprint 21.

## Cómo se aprueba

1. Abrir `index.html` desde el móvil y recorrer las 14 pantallas con el selector, en claro y oscuro.
2. Anotar los cambios sobre el HTML; cualquier cambio de este documento o de las pantallas exige una
   nueva aprobación.
3. El propietario aprueba por escrito. Solo entonces empieza la tarea 02.
