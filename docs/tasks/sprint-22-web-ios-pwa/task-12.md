---
id: sprint-22-task-12
titulo: Push web (puerta aparte)
area: web + core
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** recibir notificaciones en el iPhone con la PWA instalada. No bloquea la paridad.

**Ficheros:** `apps/admin/src/app/app/sw.js/route.ts` (handler `push`) ·
`apps/admin/src/lib/pwa/push.ts` · `apps/admin/src/app/app/settings/notifications/actions.ts` ·
`packages/core/src/devices/api.ts` · `packages/core/src/push/`.

**Alcance:** claves VAPID, suscripción por dispositivo, handler `push` con `notificationclick` que
abre la pantalla correcta y baja de la suscripción al desactivar. `devices` hoy solo admite
`android|ios`: hay que decidir si `web` es una plataforma más o una tabla aparte.

**TDD:** suscribir y desuscribir deja el dispositivo en el estado correcto; una notificación sin
permiso no se envía; el clic abre la ruta del recurso, no la portada.

**Hecho cuando:** un recordatorio de NotNow llega a un iPhone real con la PWA instalada.

**Riesgo:** en iOS exige instalación y permiso posterior; si no se puede verificar en un iPhone
real, la tarea queda parcial y no se afirma en la landing.
