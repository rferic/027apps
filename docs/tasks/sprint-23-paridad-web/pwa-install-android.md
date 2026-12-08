# Bug del propietario — la PWA no se ofrece instalar en Android

**Fecha:** 2026-12-08 · **Rama:** `fix/pwa-install-android` · **PR:** contra `staging`

**Reporte:** entrando en `https://027apps.ericrf.com/app` desde Chrome en Android, el navegador no
ofrece instalar la PWA.

## Superficies

| Superficie | Cambio |
|---|---|
| PWA (`/app`) | Manifest y service worker alineados en `/app` (sin barra final); entrada de instalación visible que usa `beforeinstallprompt`. |
| Panel (`/panel`) | No cambia. |
| App Android | No cambia. |
| Landing (`/`) | No cambia. |
| i18n (9 idiomas) | 3 cadenas nuevas (`catalog.en.json` + `ca, de, es, eu, fr, gl, it, pt`). |
| Contrato/OpenAPI | No cambia. |

## Causa raíz, con la evidencia delante

Probado en local con el stack de Supabase, Chromium 159 emulando un Pixel 8 (`Pixel 8` de
Playwright) y sesión real:

| Comprobación | Antes |
|---|---|
| `GET /app/` | **308** `location: /app` (también en producción, `server: Vercel`) |
| `GET /app` con sesión | 200; el propietario abre esta URL |
| Manifest | `scope: "/app/"`, `start_url: "/app/"`, `id: "/app/"` |
| Registro del worker | `scope: "http://…/app/"`, activo |
| `navigator.serviceWorker.controller` en `/app` | **`null`** (página fuera del scope) |
| `navigator.serviceWorker.controller` en `/app/settings` | `/app/sw.js` |

El contrato del manifiesto estaba roto: el `start_url` anunciado (`/app/`) lo redirige el servidor
a `/app`, y el worker se registraba solo para `/app/`, así que **la URL de arranque de la app
instalada nunca quedaba bajo el control del worker**. La app instalada habría abierto Chrome
fuera de su propio scope, sin carcasa ni respaldo offline.

Además, la app no tenía ninguna entrada de instalación: dependía por completo de que Chrome
mostrara su promoción automática. La documentación vigente de Chrome
(web.dev/articles/install-criteria) ya no exige service worker para considerar la app instalable,
así que el manifiesto por sí solo pasaba los criterios (name, `start_url`, 192/512, `display`), pero
la promoción automática depende del heurístico de interacción (≥ 30 s y un toque) y se suprime
tras un descarte. Sin un botón propio, cuando esa promoción no aparece el usuario no tiene ninguna
forma visible de instalar.

## Qué se hizo

- `APP_SCOPE` y `APP_MANIFEST_START_URL` pasan a `/app` (sin barra): la ruta canónica que sirve
  Next, dentro del scope y sin redirección. El scope segmentado sigue excluyendo `/application`.
- `/app/sw.js` se sirve con `Service-Worker-Allowed: /app` y el registrador pide `scope: "/app"`.
  El registro anterior con el scope por defecto (`/app/`) se retira antes, porque un worker no
  puede cambiar de scope y el más largo seguiría ganando en `/app/...`.
- Entrada de instalación en el layout de la app (`PwaInstallEntry`):
  - un script inline en el primer HTML captura `beforeinstallprompt` antes de la hidratación,
    hace `preventDefault()` y guarda el evento en `window`, avisando a React con un evento propio;
  - con el evento capturado, muestra el botón «Instalar aplicación» y llama a `prompt()` al pulsar;
  - sin evento (Chromium sin heurístico aún), muestra el mensaje honesto: abrir el menú del
    navegador y elegir instalar/añadir a pantalla de inicio;
  - se oculta dentro de la app instalada (`display-mode: standalone`), en iOS (la guía de Safari
    sigue igual) y en navegadores que no pueden instalar (Safari, WebView de navegador incrustado);
  - se descarta al instalar o al cerrar la app con «Entendido».

## Pruebas

- `src/lib/pwa/installability.test.ts` — el manifiesto cumple los requisitos de Chrome; `start_url`
  e `id` dentro del scope; manifiesto y worker públicos; `Service-Worker-Allowed` igual al scope
  registrado; el worker generado maneja la navegación en `start_url` y en `/app/settings`, y no en
  `/application` ni `/panel`.
- `src/lib/pwa/install.test.ts` — el script inline difiere el evento y avisa; el modo de la entrada
  (acción / mensaje / oculta) por estado; detección de Chromium y del WebView.
- `src/components/pwa/install-entry.test.tsx` — el botón aparece con el evento, el mensaje cuando no
  hay evento, y nada en iOS o instalada.
- `e2e/web-client.spec.ts` — en un navegador real: el worker **controla** `/app` (antes `null`), el
  `start_url` no redirige, y la entrada pasa de mensaje a botón al disparar el evento.

## Verificación

| Comprobación | Resultado |
|---|---|
| `pnpm lint` | 0 errores (22 avisos, todos previos) |
| `pnpm tsc` | 8 proyectos en verde |
| `pnpm --filter admin test` | 275 ficheros, 2038 tests |
| `pnpm --filter admin build` | compilado |
| `pnpm i18n:check` | OK (1486 cadenas, 9 idiomas) |
| `pnpm exec playwright test e2e/web-client.spec.ts` | 8 tests en verde |
