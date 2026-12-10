---
id: sprint-22-task-11
titulo: Ajustes
area: web
estado: finalizada 2026-12-07 · excepción: verificado en simulador de iOS, no en iPhone físico
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que el usuario pueda gobernar su cuenta desde la web sin volver a la app.

**Ficheros:** `apps/admin/src/app/app/(tabs)/settings/page.tsx` ·
`apps/admin/src/app/app/(tabs)/settings/appearance-form.tsx` ·
`apps/admin/src/app/app/(tabs)/settings/notifications/page.tsx` ·
`apps/admin/src/app/app/(tabs)/settings/changelog/page.tsx` ·
`apps/admin/src/app/app/(tabs)/settings/devices/page.tsx` ·
`apps/admin/src/app/app/(tabs)/settings/actions.ts` ·
`apps/admin/src/lib/app/{settings,appearance,changelog,sessions}.ts`.

**Alcance:** idioma, tema, preferencias de notificación, changelog traducido, dispositivos y sesiones
con revocación, y cierre de sesión. La instancia se muestra en solo lectura: la web de iPhone sirve
a la instancia donde vive.

**Decisiones de alcance (2026-12-07):**

- **Instancia:** solo lectura. La página enseña el `Host` de la petición; no hay selector ni
  formulario para cambiarla, porque este despliegue sirve a la instancia donde vive.
- **Notificaciones:** se muestran las preferencias que ya existen y son del teléfono (sprint 17),
  por dispositivo registrado, en solo lectura. No hay interruptores de push web: el push del
  navegador llega en la tarea 12. La pantalla dice que se ajustan por teléfono y que el push web
  llega con la app instalada.
- **Dispositivos y sesiones:** la lista de móviles registrados permite quitarlos de notificaciones
  (revocación local, conserva su sesión). «Cerrar las demás sesiones» expulsa al resto de
  dispositivos y mantiene este navegador, usando el `session_id` del token verificado de la cookie;
  nunca se lee del cliente.
- **Changelog:** espeja las entradas de `Changelog.kt` (0.24.0 y 0.23.1) con sus nueve idiomas; no
  hay caída a inglés.
- **Datos y mutaciones:** casos de uso del Core en servidor (`updateUser`, `listDevices`,
  `revokeDevice`, `revokeOtherSessions`, `readNotificationPreferences`) y server actions. Ningún
  `fetch` del navegador a `/api/v1`; sin websocket.

**Superficies (paridad de clientes):**

- PWA (`/app`): cambia — esta tarea.
- Panel (`/panel`): no cambia; el panel ya tiene sus propios ajustes y dispositivos.
- App Android: no cambia; esta tarea replica su `SettingsScreen` en la web.

**TDD:** cambiar idioma se refleja sin recargar y persiste; revocar otro dispositivo lo expulsa;
cerrar sesión limpia la cookie; el changelog no muestra texto sin traducir; no hay ningún control de
push web visible.

**Hecho cuando:** los ajustes de la web y los de la app coinciden en la misma cuenta.

**Pendiente para dispositivo:** medir 390 px y las safe areas en un iPhone real (tarea 13), y el
push web con su puerta propia (tarea 12).

**Verificación (2026-12-07):**

- `pnpm lint` → 0 errores (los 22 avisos son previos).
- `pnpm tsc` → 0.
- `pnpm --filter admin test` → 254 ficheros, 1875 tests.
- `pnpm --filter admin build` → 0; construye `/app/settings`, `/app/settings/notifications`,
  `/app/settings/changelog` y `/app/settings/devices`.
- `pnpm i18n:check` → OK (1449 cadenas, 9 idiomas).
- 390 px: sin scroll horizontal por composición flexible (`min-width: 0`, host con
  `overflow-wrap`) y selects de 44 px con ancho máximo de 160; la medición en navegador real
  corresponde a la tarea 13.

**Verificación del coordinador (2026-12-07):** 19 tests de Ajustes ejecutados a mano en verde. Commit
`3397a411`. Idioma y tema se aplican sin recargar y persisten; la instancia es de solo lectura; la
pantalla de notificaciones dice literalmente que el push web llegará con la app instalada, sin
interruptores que no hagan nada. Paridad respetada: solo cambió la PWA.
