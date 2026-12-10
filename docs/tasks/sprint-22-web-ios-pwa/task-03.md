---
id: sprint-22-task-03
titulo: Enrutado por plataforma
area: web
estado: finalizada 2026-12-07 · excepción: verificado en simulador de iOS, no en iPhone físico
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que Android vaya siempre a la app y que iOS encuentre la PWA, sin que ninguno de los
dos vea una web que no le corresponde.

**Ficheros:** `apps/admin/src/lib/platform.ts` · `apps/admin/src/app/page.tsx` ·
`apps/admin/src/components/landing/android-entry.tsx` ·
`apps/admin/src/components/landing/ios-entry.tsx` ·
`apps/admin/src/components/app/install-guide.tsx`. Se reutilizan sin cambios
`apps/admin/src/components/landing/download-button.tsx` y `apps/admin/src/app/download/android/route.ts`.

**Alcance:** Android en `/` recibe la app (deep link `zero27apps` y descarga del APK), sin opción
visible a la web; iOS recibe `/app` con la guía de «Añadir a pantalla de inicio»; escritorio sigue
en la landing. Se reutiliza la detección existente; no se añade librería.

**Decisiones de alcance (2026-12-07):**

- **Detección reutilizada:** `landingRoute()` envuelve `inviteVariant()`, la misma función que ya usa
  la invitación. iPadOS reporta un agente de escritorio y se queda en la landing, como documenta esa
  función; no se añade una segunda heurística.
- **Sesión en `/`:** para decidir si iOS entra en `/app` se lee solo el nombre de la cookie
  `sb-<ref>-auth-token` (posiblemente troceada). `/` sigue siendo pública y sin viaje a Supabase;
  `/app` verifica la sesión en el proxy y en el guard. Una cookie caducada cuesta un redirect a
  `/login`, nunca acceso.
- **Android:** la página no importa la landing ni la barra de navegación. Lleva el deep link
  `zero27apps://` y el `DownloadButton` existente (`/download/android`). Ningún enlace a `/app`.
- **iOS sin sesión:** la landing completa más una entrada fija inferior, con safe area, que abre
  `/app`. Un visitante no miembro puede leer qué es; un miembro con sesión ni la ve porque `/` lo
  manda directo a `/app`.
- **Guía de instalación:** solo iOS y solo fuera de `standalone`; `display-mode: standalone` cubre
  Android y Safari moderno, y `navigator.standalone` cubre Safari antiguo. Sin `beforeinstallprompt`:
  en Safari no existe. La guía se puede descartar y no se muestra dentro de la app instalada.

**Superficies (paridad de clientes):**

- Landing (`/`): cambia — entrada por plataforma y entrada fija en iOS.
- PWA (`/app`): cambia — guía de instalación de Safari cuando no se ejecuta en `standalone`.
- Panel (`/panel`): no cambia; esta tarea no toca su enrutado ni su superficie.
- App Android: no cambia; la web consume el esquema y el APK que la app ya publica.

**TDD:** UA de Android recibe la app y su respuesta no contiene `/app`; UA de iOS con cookie de
sesión acaba en `/app`; UA de iOS sin sesión ve la landing y su entrada; escritorio ve la landing;
la guía solo aparece fuera de `standalone`.

**Hecho cuando:** las tres rutas se prueban con agentes reales y la landing no cambia para
escritorio.

**Pendiente para dispositivo:** comprobar en un iPhone real que el deep link de Android no aplica,
que la guía se ve en Safari y desaparece al abrir desde el icono, y que la entrada fija respeta la
safe area (medición de 390 px en la tarea 13). En Android real, confirmar que el esquema abre la app
cuando está instalada; hoy el manifest de la app registra hosts concretos (`invite`, `migrate`,
`join`), no un host genérico para `/`.

**Verificación (2026-12-07):**

- `pnpm lint` → 0 errores (los 22 avisos son previos).
- `pnpm tsc` → 0.
- `pnpm --filter admin test` → 260 ficheros, 1901 tests.
- `pnpm --filter admin build` → 0; `/` sigue siendo dinámica (`ƒ`).
- `pnpm i18n:check` → OK (1460 cadenas, 9 idiomas).
- Nuevos tests: `platform.test.ts` (4 rutas de entrada, cookie de sesión, standalone y guía),
  `page.test.tsx` (Android, iOS con y sin sesión, escritorio), `android-entry.test.tsx` (deep link,
  APK y ausencia de `/app`), `ios-entry.test.tsx`, `app-landing.test.tsx` (escritorio sin entrada,
  iOS con entrada) e `install-guide.test.tsx` (Compartir → Añadir a pantalla de inicio).

**Commit:** `3d5995b4` (`feat(web): route the landing by platform`).

**Verificación del coordinador (2026-12-07):** 18 tests de entrada por plataforma ejecutados a mano en
verde. Commits `3d5995b4`, `0901f081` y `01ede674`.

**Hueco encontrado y cómo se cierra:** el manifiesto release de la app solo registra los hosts
`invite`, `migrate` y `join` del esquema `zero27apps`, así que un `zero27apps://` sin host **no abre
la app**. La entrada de Android quedaría muerta para quien ya tiene la app instalada. Se cierra en la
[tarea 16](task-16.md), que registra un host de apertura en la app y hace que la web use exactamente
esa URL; hasta entonces, el enlace de Android es una promesa sin cumplir.
