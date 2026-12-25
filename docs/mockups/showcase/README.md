# Showcase — OweNo, NotNow, Finanzas, Dates y Papers

Galería de presentación de los cinco módulos, con capturas reales de la app/PWA y datos de demo.
No es la hoja de Administración: enseña lo más visual del producto, con los módulos como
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
| `finances-overview` | Finanzas · resumen | Grupo `Carter household`, cuentas `Everyday card` y `Joint account` y presupuestos mensuales con aviso al 80–100 % |
| `finances-report` | Finanzas · informe | Gasto personal, evolución mensual de 12 meses apilada por grupo y gasto por sobre |
| `finances-movements` | Finanzas · movimientos | Lista con iconos de categoría, atributos y acción en lote |
| `finances-review` | Finanzas · revisión de importación (paso 2) | Resumen de confirmación, un movimiento ya importado omitido y el desglose de confianza |
| `dates-upcoming` | Dates · próximos | Cumpleaños, aniversario, comida familiar y viaje con participantes y recordatorios |
| `dates-calendar` | Dates · calendario (diciembre 2026) | Agenda del mes con categorías Party, Birthday y Anniversary |
| `dates-january` | Dates · calendario (enero 2027) | Viaje de varios días, cita médica y un evento enlazado desde Papers |
| `dates-detail` | Dates · detalle de evento | Rango de fechas, participantes, recordatorio y notas |
| `papers-list` | Papers · lista | Bloque «Expiring soon» con bandas ≤7/≤30/≤60 días y el comienzo de la lista |
| `papers-categories` | Papers · por categoría | Grupos del catálogo cerrado con su número de documentos |
| `papers-detail` | Papers · detalle | Metadatos, número enmascarado e historial de renovaciones |
| `papers-expiry` | Papers · caducidad y alertas | Pasaporte por vencer con aviso de 60/30/7 días y evento enlazado |

Cada fila existe en `-light.png` y `-dark.png`; 26 parejas (52 PNG) en esta carpeta, algunas no
usadas por la landing (`owe-no-members`, `todo-config`, `admin-categories`, `admin-modules`). La
landing usa 22 parejas de esta carpeta (`home`, OweNo ×4, NotNow ×4, Finanzas ×4, `admin-people`,
Dates ×4 y Papers ×4) más las 2 parejas del panel (`panel-overview`, `panel-members`, guardadas en
`apps/admin/public/showcase/` y capturadas con Playwright a 1440 × 900). En total,
`apps/admin/public/showcase/` sirve 26 pantallas y 52 PNG (incluye `admin-categories` y
`admin-modules`, que ya no se pintan en la landing tras integrar Categorías y Módulos en la fila
de Members).

Las capturas de Finanzas, Dates y Papers son reales del cliente web instalable `/app` en inglés,
claro y oscuro, con datos de demo (`Carter household`, Alex Carter, Mia Turner, Noah Bennett y Ava
Brooks; cuentas Chase; importes en EUR) y sin datos de la familia. Se tomaron con Playwright a
390 × 867 (user agent de Safari en iPhone, guía de instalación descartada) y se redimensionaron a
1080 × 2400 para esta carpeta y a 540 × 1200 con 256 colores para `apps/admin/public/showcase/`; el
método completo está en `apps/admin/public/showcase/README.md`. La pareja de revisión sale de una
única extracción en memoria: la variante clara solo cambió la clase de tema y la revisión se
descartó sin confirmar. Dates y Papers salen de la instancia local con ambos módulos activos y sus
propios datos de demo (eventos familiares con participantes y recordatorios; documentos con
bandas de caducidad, renovaciones y alertas opt-in enlazadas a Dates).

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

Las de Finanzas, Dates y Papers se capturaron con Playwright desde el cliente web `/app` en
viewport móvil (390 × 867, user agent de Safari en iPhone, guía de instalación descartada y tema
del perfil claro/oscuro) contra Supabase local con los módulos activos y datos de demo en inglés;
ver `apps/admin/public/showcase/README.md`.

## Datos de demo

Todo vive en la base **local** (`supabase_db_027Apps`), nunca en producción. El grupo
`Flat 4B` tiene cuatro personas (una con cuenta y tres sin cuenta), 10 gastos con categorías
y emojis, y saldos a favor y en contra. La lista `Home` de NotNow tiene 4 miembros, tareas en
todos los estados (pendientes, hechas, reclamadas, con plazo y con nota), peticiones y una
temporada de power con ranking. `Work` y `Weekend` completan el catálogo de listas. Dates y Papers
usan datos de demo propios en la misma base local: eventos familiares con participantes y
recordatorios (comida familiar, cumpleaños, aniversario, viaje, cita médica) y documentos con
caducidades, renovaciones y alertas opt-in enlazadas a Dates (pasaporte, seguros, inspección del
coche, tarjeta de identidad).

- **Dispositivo:** Pixel 7 (AVD `admin21`), 1080 × 2400 px, densidad 420.
- **Idioma:** el perfil está en `en`; toda la interfaz y los datos de demo están en inglés.
- **Datos:** nombres impersonales (`Alex Carter`, `Mia Turner`, `Noah Bennett`, `Ava Brooks`); sin correos reales.
- **App:** `0.24.1-debug` (2401).
- **Sin retoque:** el PNG es la pantalla tal cual, con su barra de estado y navegación.
- **Logos:** los de las cabeceras de módulo son los SVG reales de `packages/owe-no/assets/icon.svg`
  y `packages/todo/assets/icon.svg`, inline para heredar el color del tema.
