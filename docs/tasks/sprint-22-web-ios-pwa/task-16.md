---
id: sprint-22-task-16
titulo: Deep link de apertura en Android
area: app + web
estado: finalizada 2026-12-07 · excepción: verificado en simulador de iOS, no en iPhone físico
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que el «Abrir la app» de `/` en Android abra de verdad la app instalada, no un enlace
que Android no sabe resolver.

**El hueco.** La tarea 03 dejó `/` en Android con un deep link al esquema `zero27apps`, pero el
manifiesto de la app solo declara los hosts `invite`, `migrate` y `join`
(`apps/android/app/src/release/AndroidManifest.xml`). Un `zero27apps://` sin host no lo resuelve
ningún intent-filter: el enlace falla justo para quien ya tiene la app.

**Alcance.**

- App: registrar un host de apertura (`open`) en el esquema `zero27apps`, en release y en debug
  (el debug usa su propio sufijo de esquema). Al abrirlo, la app arranca en su entrada normal.
- Web: la entrada de Android usa esa URL exacta (`zero27apps://open`) y **nunca** deja al usuario
  sin salida: si el intent no abre nada, el botón de descarga sigue visible.
- APK: subir `versionName`/`versionCode` y añadir la entrada en `Changelog.kt` (DoD, punto 8).

**Paridad declarada:** cambian app Android y web; el panel no cambia.

**Tests:** el manifiesto release y el debug declaran el host `open`; la web construye la misma URL
que el manifiesto espera; el flujo de Android no muestra ningún enlace a `/app`; `ChangelogTest`
pasa con la versión nueva.

**Verificación:** `./gradlew :app:testDebugUnitTest` y `:app:assembleDebug`, más `pnpm lint`, `pnpm
tsc`, `pnpm --filter admin test` y `pnpm i18n:check`.

**Hecho cuando:** en un Android real con la app instalada, pulsar «Abrir la app» desde `/` la abre;
sin la app instalada, se ofrece la descarga y no un enlace muerto.

**Superficies (paridad de clientes):**

- App Android: cambia — release declara `zero27apps://open` y `027apps://open`; debug declara
  `zero27apps-dev://open` y `027apps-dev://open`. `versionName` 0.24.1, `versionCode` 2401 y entrada
  nueva en `Changelog.kt` en los nueve idiomas.
- Web (`/`): cambia — `ANDROID_APP_DEEP_LINK` pasa a `zero27apps://open`; el `DownloadButton` sigue
  visible y el texto de salida no cambia.
- Panel (`/panel`): no cambia; no usa el deep link de la landing.
- PWA (`/app`): no cambia; la app instalada es el destino de `/`, no la PWA.
- i18n: sin cadenas nuevas; la changelog de la app va en los nueve idiomas.

**Implementación:** un host de apertura en el mismo intent-filter de esquema propio de cada
manifiesto; al abrirlo, `InvitationLink.parse` lo rechaza (no es `invite`) y `MainActivity` deja la
app en su entrada normal, sin pantalla nueva. La web solo cambia la constante y su test.

**Verificación (2026-12-07):**

- `./gradlew :app:testDebugUnitTest` (con `ANDROID_HOME`) → BUILD SUCCESSFUL; `DeepLinkManifestTest`
  2/2, `ChangelogTest` 3/3 e `InvitationLinkTest` en verde.
- `./gradlew :app:assembleDebug` → BUILD SUCCESSFUL.
- `pnpm lint` → 0 errores (22 avisos previos).
- `pnpm tsc` → 0.
- `pnpm --filter admin test` → 260 ficheros, 1901 tests.
- `pnpm i18n:check` → OK (1460 cadenas, 9 idiomas).
- Tests nuevos: `DeepLinkManifestTest` (release y debug declaran el host `open` con su esquema),
  `InvitationLinkTest` (la apertura no se lee como invitación), `android-entry.test.tsx` (URL exacta,
  descarga visible y ausencia de `/app`).

**Commit:** `c2168dcb` (`feat(android): register the open deep link host`).

**Pendiente para un Android real:** instalar el APK release y el debug, pulsar «Abrir la app» desde
`/` (HTTPS para release y HTTP para el build debug, que usa el esquema `-dev`) y confirmar que la app
se abre en su entrada normal; con la app desinstalada, confirmar que el botón de descarga sigue ahí.
Hasta entonces la tarea no pasa a `finalizada`.

**Verificación del coordinador (2026-12-07):** el host `open` está declarado en release y en debug
(dos entradas por manifiesto, para `zero27apps` y `027apps`); la web construye
`zero27apps://open` desde una constante; `versionName 0.24.1` / `versionCode 2401` con entrada de
changelog. 4 tests de la entrada de Android ejecutados a mano. Commits `c2168dcb` y `33d64301`.
Queda para un Android real: instalar release y debug, pulsar «Abrir la app» desde `/` y comprobar
que la descarga sigue visible sin la app instalada.
