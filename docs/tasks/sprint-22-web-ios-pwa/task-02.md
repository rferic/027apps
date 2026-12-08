---
id: sprint-22-task-02
titulo: Cascarón PWA confinado a /app
area: web
estado: test 2026-12-07 · verificado por el coordinador; falta instalar en un iPhone real (puerta de cierre)
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que `/app` sea instalable como PWA en iOS y que la landing y el panel no lo sean.

**Ficheros:** `apps/admin/src/app/app/layout.tsx` ·
`apps/admin/src/app/app/manifest.webmanifest/route.ts` · `apps/admin/src/app/app/sw.js/route.ts` ·
`apps/admin/src/app/app/offline/page.tsx` · `apps/admin/src/lib/pwa/{manifest.ts,service-worker.ts,register.ts}` ·
`apps/admin/public/icons/` · `apps/admin/src/lib/content-security-policy.ts`.

**Alcance:** manifest con `scope: "/app/"`, `start_url: "/app"`, `id: "/app/"`, `display:
standalone`, iconos y splash de iOS; service worker servido en `/app/sw.js` con caché versionada del
cascarón y sin cachear `/api`, `/panel` ni `/`; aviso de actualización cuando el SW nuevo espera;
metas `apple-mobile-web-app-*` y `theme-color`; CSP que permita el SW y el manifest.

**TDD:** el manifest responde con el `scope` y el `start_url` correctos; `/` y `/panel` no emiten
`<link rel="manifest">`; el registro del SW solo ocurre bajo `/app`; una respuesta de `/api` no
entra en caché.

**Hecho cuando:** en Safari iOS se instala desde `/app`, abre en modo standalone y `/` sigue sin
ofrecer instalación.

**Riesgo:** el SW es lo único que puede dejar a un usuario con una versión vieja; la caché va
versionada y el aviso es explícito.

**Estado (2026-12-07):** implementado en `bf50b5e6`. Manifest en `/app/manifest.webmanifest` con
`scope: "/app/"`, `start_url: "/app"`, `id: "/app/"`, colores de `tokens.json` e idioma de la
petición (`Vary: Cookie, Accept-Language`); SW en `/app/sw.js` con `Cache-Control: no-cache`,
precache del cascarón, navegación network-first con `offline` de respaldo, estáticos cache-first y
lista de exclusión explícita (`/`, `/api`, `/panel`, `/invite` y sus prefijos); activación solo por
`SKIP_WAITING` tras confirmación; `PwaRegister` montado únicamente en `app/layout.tsx`; CSP con
`worker-src 'self'` y `manifest-src 'self'`, sin aflojar nada más.

Evidencia verificada por el coordinador: `pwa-confinement` + `manifest` + `service-worker` → 29
tests en verde, y lectura del código real (manifest, SW, CSP y layout), no solo del reporte.
`pnpm lint` 0 errores, `pnpm tsc`, `pnpm --filter admin test` 1545 tests, build e `i18n:check` en
verde según el worker.

**Pendiente:** instalar desde `/app` en un iPhone real (Compartir → Añadir a pantalla de inicio),
modo standalone, página offline y aviso de actualización con un SW nuevo. Es puerta de cierre
(tarea 13), no de esta tarea.

## Correcciones de la auditoría de seguridad (2026-12-07)

**H1 (alta).** El worker precacheaba `/app` y guardaba en `networkFirst` la respuesta de cada
navegación, así que en modo avión servía Inicio, Ajustes, OweNo y NotNow con datos sin sesión.
Ahora la navegación es solo red y, si falla, el worker devuelve únicamente `/app/offline`; no se
guarda ningún documento ni payload. La precarga se limita a la página offline y los iconos.
`v3` borra en `activate` la caché `v2` que contenía el documento. En el cierre de sesión y al
cambiar de usuario, `PwaSessionCacheGuard` vacía toda `caches` (`purgePwaCaches`), montado en
`/app` (con el id del miembro) y en `/login` (sin sesión).

**H2 (media).** `cacheFirst` solo intercepta `SHELL_STATIC_PREFIXES` (`/_next/static/`, `/icons/`,
`/brand/`). Las peticiones RSC (`?_rsc` o cabecera `RSC`) se dejan pasar sin cachear y una
respuesta redirigida (`redirected`) no se guarda, incluido el 200 tras el 307 de `/login`.

**H9 (baja).** `start_url` pasa a `/app/` (constante `APP_MANIFEST_START_URL`), dentro de
`scope: "/app/"`; `/app` queda como ruta canónica de la app y el arranque redirige a ella.
Tests del manifiesto y E2E ajustados.

**Evidencia.** `service-worker.test.ts` ejecuta el worker generado sobre cachés simuladas:
la precarga no incluye `/app`, una navegación online no se guarda, sin red `/app` devuelve
`/app/offline`, RSC y redirecciones no se cachean, y `PURGE_CACHES` vacía toda `caches`.
`cache-purge.test.ts` fija que al cerrar sesión o cambiar de usuario la caché queda vacía.
Comandos: `pnpm lint`, `pnpm tsc`, `pnpm --filter admin test`, `pnpm --filter admin build`,
`pnpm i18n:check` (ver task-13).

