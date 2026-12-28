# Showcase — OweNo, NotNow, Finanzas, Dates y Papers

Galería de presentación de los cinco módulos, con capturas reales de la app Android y datos de
demo. No es la hoja de Administración: enseña lo más visual del producto, con los módulos como
protagonistas.

Índice: [`index.html`](index.html). Cada captura tiene su pareja claro/oscuro en el propio HTML;
el selector de tema de la cabecera decide qué versión se pinta (y se recuerda en `localStorage`).
`?theme=light` o `?theme=dark` fuerza una para compartir un enlace.

## Inventario

| Fichero base | Pantalla | Qué enseña |
|---|---|---|
| `home` | Inicio de la app | Tareas pendientes, lo que te deben y el último gasto |
| `owe-no-groups` | OweNo · grupos | Flat 4B, 4 personas y el saldo del grupo |
| `owe-no-activity` | OweNo · grupo | 10 gastos con categoría y emoji, quién pagó y qué te toca |
| `owe-no-balances` | OweNo · balances | Ava debe 120,50 €; Noah está a favor con 114,12 € |
| `owe-no-settlement` | OweNo · liquidación | El plan exacto para saldar las cuentas |
| `owe-no-members` | OweNo · miembros | Las cuatro personas y su saldo |
| `todo-lists` | NotNow · listas | Home, Work y Weekend con su progreso |
| `todo-tasks` | NotNow · lista Home | Tareas libres, mías, con plazo y con petición; power en la cabecera |
| `todo-power` | NotNow · power | Temporada 1 mensual con ranking de 4 personas |
| `todo-requests` | NotNow · peticiones | Dos peticiones entrantes para aceptar o denegar |
| `todo-config` | NotNow · ajustes de lista | Nombre, power y temporada |
| `finances-budgets` | Finanzas · presupuestos | Grupo `Carter household` y presupuestos mensuales con avisos al 80–100 %: Home 94 %, Utilities 85 %, Food 90 %, Vehicle 90 % y Family and education 80 %; Leisure 60 % on track |
| `finances-report` | Finanzas · informe | Gasto personal (€24,669.95), ingresos, ahorro, evolución mensual de 12 meses apilada por grupo y gasto por sobre |
| `finances-movements` | Finanzas · movimientos | 134 movimientos con iconos de categoría, acción en lote y filtros |
| `finances-bank-accounts` | Finanzas · cuentas bancarias | Grupo `Carter household`, cuentas `Everyday card` y `Joint account` (Chase) y recordatorios de extracto |
| `dates-upcoming` | Dates · próximos | Cumpleaños, aniversario, viaje, evento enlazado desde Papers y cita médica con participantes y recordatorios |
| `dates-calendar` | Dates · calendario (diciembre 2026) | Diciembre 2026 con los días marcados y las categorías Birthday, Anniversary y Party |
| `dates-january` | Dates · calendario (enero 2027) | Enero 2027 con el viaje, el evento enlazado desde Papers y la cita médica; día 3 seleccionado |
| `dates-detail` | Dates · detalle de evento | Rango de fechas, participantes, recordatorio y notas |
| `papers-list` | Papers · lista | Bloque «Expiring soon» con bandas ≤7/≤30/≤60 días y el comienzo de la lista |
| `papers-categories` | Papers · por categoría | Grupos del catálogo cerrado con su número de documentos |
| `papers-detail` | Papers · detalle | Metadatos, número enmascarado, archivos locales e historial de renovaciones (Cycle 2027 de Annual policy) |
| `papers-expiry` | Papers · caducidad y alertas | Pasaporte por vencer con avisos de 60/30/7 días, evento enlazado y su archivo cifrado en el móvil |
| `papers-qr` | Papers · QR de adjuntos cifrados | QR detectado en `passport-qr-code.png` (adjunto local cifrado): web link `example.test` y acciones Open link, Open file, Show full-screen QR y Copy content |
| `routines-today` | Routines · hoy (Android) | Progreso 1 de 4, secciones Now / Later con Laundry vencida, Baby bath pendiente y la medicación de las 20:00 |
| `routines-detail` | Routines · ficha de rutina (Android) | Participantes con selector y búsqueda, y el historial con una corrección auditada |
| `routines-form` | Routines · nueva rutina (Android) | Formulario en hoja con título, horas, días, inicio y fin opcional |
| `routines-alarm` | Routines · alarma a pantalla completa (Android) | Pantalla completa real de `AlarmManager` con el icono A1 ámbar, título, categoría, notas y acciones Done / Not done / Snooze / Close |
| `panel-routines-today` | Routines · hoy (panel) | Panel de 1440 × 900 con las secciones y acciones por toma |
| `panel-routines-detail` | Routines · detalle (panel) | Ficha con metadatos, participantes e historial con correcciones |
| `panel-routines-form` | Routines · nueva rutina (panel) | Formulario completo con horas, días, categoría, avisos y participantes |

Cada fila existe en `-light.png` y `-dark.png`; 34 parejas (68 PNG) en esta carpeta, algunas no
usadas por la landing (`owe-no-members`, `todo-config`, `admin-categories`, `admin-modules`). La
landing usa 23 parejas de esta carpeta (`home`, OweNo ×4, NotNow ×4, Finanzas ×4, `admin-people`,
Dates ×4 y Papers ×5) más las 2 parejas del panel (`panel-overview`, `panel-members`, guardadas en
`apps/admin/public/showcase/` y capturadas con Playwright a 1440 × 900). En total,
`apps/admin/public/showcase/` sirve 34 pantallas y 68 PNG (incluye `admin-categories` y
`admin-modules`, que ya no se pintan en la landing tras integrar Categorías y Módulos en la fila
de Members).

Las capturas de Finanzas, Dates y Papers son reales de la app Android en el emulador Pixel 7 (AVD
`admin21`), en inglés, claro y oscuro, con los mismos datos de demo (`Carter household`, Alex
Carter, Mia Turner, Noah Bennett y Ava Brooks; cuentas Chase; importes en EUR) y sin datos de la
familia. Se tomaron a 1080 × 2400 y se redimensionaron a 540 × 1200 con 256 colores para
`apps/admin/public/showcase/`; el método completo está en `apps/admin/public/showcase/README.md`.
Para Finanzas el grupo `Carter household` tiene dos cuentas Chase (`Everyday card` y `Joint
account` ····4821), seis presupuestos y 134 movimientos de enero a diciembre de 2026; diciembre
deja Home 94 %, Utilities 85 %, Food 90 %, Vehicle 90 % y Family and education 80 % en aviso y
Leisure al 60 %. Dates y Papers salen de la misma base local con sus propios datos de demo
(eventos familiares con participantes y recordatorios; documentos con bandas de caducidad,
renovaciones y alertas opt-in enlazadas a Dates). Para el historial de renovaciones se renovó
Annual policy desde la app (Cycle 2027, nueva caducidad 1 de julio de 2028). Para el QR de
adjuntos cifrados se añadió `passport-qr-code.png` al pasaporte desde `Choose file` con el móvil
bloqueado con PIN: el archivo se guarda cifrado solo en la app y el visor muestra el QR detectado
y su contenido (`https://example.test/papers/passport-demo-7f3a9c2e`).

Las capturas de Routines de T08 se tomaron en inglés con los datos de demo neutros
(`Demo · Laundry`, `Demo · Baby bath`, `Demo · Morning and evening medication`; Ana, Luis y Marta
Demo) en el emulador Pixel 6 (`admin21`, 1080 × 2400, claro y oscuro) y en el panel local a
1440 × 900 (claro y oscuro). La alarma se disparó de verdad con `AlarmManager` y la pantalla
apagada usando una rutina temporal neutra (`Demo · Vitamin D`) que se borró después; el icono de
la pantalla de alarma es el A1 ámbar del módulo. Siguen en el showcase pero la ficha de la landing
continúa `in-development` hasta que se cierre la prueba en dispositivo físico.

## Cómo se generan

```bash
# Panel y Supabase locales, emulador arrancado y app debug instalada.
pnpm --filter admin dev
adb reverse tcp:54321 tcp:54321

# Tema de la app: Ajustes → Tema (Claro / Oscuro).
# Barra de estado: el sistema, no la app.
adb shell cmd uimode night no   # pasada clara
adb shell cmd uimode night yes  # pasada oscura

adb exec-out screencap -p > docs/mockups/showcase/<pantalla>-<tema>.png
```

Las pantallas de módulo se capturan en la app de producto (**Inicio**, **Módulos → OweNo** y
**Módulos → NotNow**). La de ajustes, desde la lista de NotNow: engranaje → Editar.

Las de Finanzas, Dates y Papers se capturaron en la misma app Android contra la instancia local
con los módulos activos y datos de demo en inglés: **Módulos → Finanzas → Carter household**
(pestañas Movements, Report, Budgets y Bank accounts), **Inicio → Dates** (Upcoming, Calendar y
detalle del evento), y **Módulos → Papers** (All, By category, detalle de Annual policy scrolled
to Renewal history, detalle de Passport y QR actions). Para generar `papers-qr` se fijó un PIN en
el emulador (`adb shell locksettings set-pin …`), se añadió un PNG con un QR al pasaporte con
**Choose file** y se abrió **QR actions**.

## Datos de demo

Todo vive en la base **local** (`supabase_db_027Apps`), nunca en producción. El grupo
`Flat 4B` tiene cuatro personas (una con cuenta y tres sin cuenta), 10 gastos con categorías
y emojis, y saldos a favor y en contra. La lista `Home` de NotNow tiene 4 miembros, tareas en
todos los estados (pendientes, hechas, reclamadas, con plazo y con nota), peticiones y una
temporada de power con ranking. `Work` y `Weekend` completan el catálogo de listas. Dates y Papers
usan datos de demo propios en la misma base local: eventos familiares con participantes y
recordatorios (comida familiar, cumpleaños, aniversario, viaje, cita médica) y documentos con
caducidades, renovaciones y alertas opt-in enlazadas a Dates (pasaporte, seguros, inspección del
coche, tarjeta de identidad). Finanzas usa el grupo `Carter household` con Alex Carter como owner,
Mia Turner como miembro, las cuentas `Everyday card` y `Joint account`, los sobres Home, Family,
Car y Travel, seis presupuestos mensuales y 134 movimientos repartidos en las 12 mensualidades de
2026.

- **Dispositivo:** Pixel 7 (AVD `admin21`), 1080 × 2400 px, densidad 420.
- **Idioma:** el perfil está en `en`; toda la interfaz y los datos de demo están en inglés.
- **Datos:** nombres impersonales (`Alex Carter`, `Mia Turner`, `Noah Bennett`, `Ava Brooks`); sin correos reales.
- **App:** `0.27.38-debug` (2738).
- **Bloqueo:** el emulador tiene PIN para habilitar los adjuntos cifrados de Papers en el móvil.
- **QR de demo:** `passport-qr-code.png` contiene `https://example.test/papers/passport-demo-7f3a9c2e`; el archivo se guarda cifrado en local.
- **Sin retoque:** el PNG es la pantalla tal cual, con su barra de estado y navegación.
- **Logos:** los de las cabeceras de módulo son los SVG reales de `packages/owe-no/assets/icon.svg`
  y `packages/todo/assets/icon.svg`, inline para heredar el color del tema.
