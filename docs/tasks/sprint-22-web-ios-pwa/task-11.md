---
id: sprint-22-task-11
titulo: Ajustes
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que el usuario pueda gobernar su cuenta desde la web sin volver a la app.

**Ficheros:** `apps/admin/src/app/app/settings/page.tsx` ·
`apps/admin/src/app/app/settings/notifications/page.tsx` ·
`apps/admin/src/app/app/settings/devices/page.tsx` ·
`apps/admin/src/app/app/settings/changelog/page.tsx` · `apps/admin/src/app/app/settings/actions.ts`.

**Alcance:** idioma, tema, preferencias de notificación, changelog traducido, dispositivos y sesiones
con revocación, y cierre de sesión. La instancia se muestra en solo lectura: la web de iPhone sirve
a la instancia donde vive.

**TDD:** cambiar idioma se refleja sin recargar y persiste; revocar otro dispositivo lo expulsa;
cerrar sesión limpia la cookie; el changelog no muestra texto sin traducir.

**Hecho cuando:** los ajustes de la web y los de la app coinciden en la misma cuenta.
