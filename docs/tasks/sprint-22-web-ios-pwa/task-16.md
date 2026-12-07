---
id: sprint-22-task-16
titulo: Deep link de apertura en Android
area: app + web
estado: pendiente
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
