# Showcase — OweNo, NotNow y Finanzas

Galería de presentación de los tres módulos, con capturas reales de la app/PWA y datos de demo.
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

Cada fila existe en `-light.png` y `-dark.png`; 18 parejas (36 PNG) en esta carpeta, algunas no
usadas por la landing (`owe-no-members`, `todo-config`). La landing usa las 14 parejas anteriores
más las 4 de Finanzas (`finances-overview`, `finances-report`, `finances-movements`,
`finances-review`) y las 2 parejas del panel (`panel-overview`, `panel-members`, guardadas en
`apps/admin/public/showcase/` y capturadas con Playwright a 1440 × 900). En total,
`apps/admin/public/showcase/` sirve 18 pantallas y 36 PNG.

Las capturas de Finanzas son reales del cliente web instalable `/app` en inglés, claro y oscuro,
con datos de demo (`Carter household`, Alex Carter, Mia Turner, Noah Bennett y Ava Brooks; cuentas
Chase; importes en EUR) y sin datos de la familia. Se tomaron con Playwright a 390 × 867 (user
agent de Safari en iPhone, guía de instalación descartada) y se redimensionaron a 1080 × 2400 para
esta carpeta y a 540 × 1200 con 256 colores para `apps/admin/public/showcase/`; el método completo
está en `apps/admin/public/showcase/README.md`. La pareja de revisión sale de una única extracción
en memoria: la variante clara solo cambió la clase de tema y la revisión se descartó sin confirmar.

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

## Datos de demo

Todo vive en la base **local** (`supabase_db_027Apps`), nunca en producción. El grupo
`Flat 4B` tiene cuatro personas (una con cuenta y tres sin cuenta), 10 gastos con categorías
y emojis, y saldos a favor y en contra. La lista `Home` de NotNow tiene 4 miembros, tareas en
todos los estados (pendientes, hechas, reclamadas, con plazo y con nota), peticiones y una
temporada de power con ranking. `Work` y `Weekend` completan el catálogo de listas.

- **Dispositivo:** Pixel 7 (AVD `admin21`), 1080 × 2400 px, densidad 420.
- **Idioma:** el perfil está en `en`; toda la interfaz y los datos de demo están en inglés.
- **Datos:** nombres impersonales (`Alex Carter`, `Mia Turner`, `Noah Bennett`, `Ava Brooks`); sin correos reales.
- **App:** `0.24.1-debug` (2401).
- **Sin retoque:** el PNG es la pantalla tal cual, con su barra de estado y navegación.
- **Logos:** los de las cabeceras de módulo son los SVG reales de `packages/owe-no/assets/icon.svg`
  y `packages/todo/assets/icon.svg`, inline para heredar el color del tema.
