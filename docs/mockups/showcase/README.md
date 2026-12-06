# Showcase — OweNo y NotNow

Galería de presentación de los dos módulos, con capturas reales del emulador y datos de demo.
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

Cada fila existe en `-light.png` y `-dark.png`; 11 pantallas, 22 PNG. La landing usa además
las tres parejas `admin-categories`, `admin-people` y `admin-modules` guardadas en esta misma
carpeta para las filas de Administración (6 PNG más).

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
