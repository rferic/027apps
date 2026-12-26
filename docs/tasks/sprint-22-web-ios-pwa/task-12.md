---
id: sprint-22-task-12
titulo: Push web (puerta aparte)
area: web + core
estado: parcial definitivamente por decisión del propietario (2026-12-26) · implementación y pruebas en local (PR #606 en staging); no hay iPhone físico y no se anuncia en la landing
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

## Implementación (2026-12-26)

**Decisión de modelo:** `web` es una plataforma más de `devices` (`platform = 'web'`). La
suscripción Web Push (JSON con `endpoint`, `p256dh` y `auth`) se guarda en `push_token`; así hereda
el interruptor maestro `push_enabled`, los silencios por tipo, la revocación y la lista de dueño y
administradores sin una tabla paralela. Migración `0056_web_push_devices.sql` y su reversión en
`migrations/down/`.

**Servidor:** `packages/core/src/push/web-push.ts` implementa VAPID (ES256) y el cifrado
`aes128gcm` con `node:crypto`, sin dependencia nueva. Realtime separa destinatarios FCM de
suscripciones web (`PushPort.sendWeb`); sin VAPID configurado las suscripciones web no se envían y
un 404/410 las revoca. Las notificaciones nunca se envían a un dispositivo con `push_enabled = false`,
silenciado o sin suscripción. Las claves se leen de `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y
`VAPID_SUBJECT` (`pnpm vapid:generate`), documentadas en `.env.example` y `docs/self-hosting.md`.

**Cliente:** `apps/admin/src/lib/pwa/push.ts` decide el destino del clic por recurso (evento de
Dates, tarea o lista de NotNow, grupo de OweNo, cuentas de Finances), compone la copia localizada y
solo suscribe si el permiso está concedido. El service worker registra `push` y `notificationclick`;
`settings/notifications` añade el alta y la baja de este navegador mediante server actions.

**Verificación en local:** tests nuevos en rojo antes de verde para cifrado/VAPID, reparto por
plataforma, alta/baja del dispositivo, permiso denegado, clic a la ruta del recurso y acciones de
ajustes. `pnpm --filter @027apps/core test` (1162), `pnpm --filter admin test` (3648), `pnpm tsc`,
`pnpm lint` (0 errores), `pnpm i18n:check`, `pnpm check:openapi` y `pnpm --filter admin build` en
verde. `pnpm test` en la raíz falla solo en dos tests de `packages/finances`, paquete que este cambio no
toca; `packages/db-tests` no se pudo ejecutar en este worktree (falta `.env.local`).

**Parcial (decisión del propietario, 2026-12-26):** falta la puerta de «Hecho cuando»: un
recordatorio real de NotNow en un iPhone con la PWA instalada, permiso concedido y VAPID de
producción. El propietario no tiene iPhone físico y decidió el 2026-12-26 dejar la tarea como
parcial definitivamente, sin verificación en iPhone físico. Por eso la landing y
`docs/ai/landing.md` siguen mostrando el push web como `planned` y no se anuncia como disponible; el
seguimiento queda en el [sprint 29](../sprint-29-finanzas-y-landing/README.md) (PR #606).
