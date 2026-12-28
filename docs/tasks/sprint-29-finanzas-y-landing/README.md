---
id: sprint-29-finanzas-y-landing
titulo: Cierre de Finanzas (sobres y reglas manuales), push web, consumo del proveedor y landing con capturas Android
area: web + core + app + docs
estado: en cierre 2026-12-26 · todo en staging
---

# Sprint 29 — Finanzas y landing

Sprint de cierre para terminar lo que quedó fuera de fechas anteriores: completar Finanzas con el
alta y edición de sobres y la creación manual de reglas (las dos entradas que el cierre del sprint
26 dejó en las notas privadas del propietario), resolver las dos tareas pendientes del
[sprint 22](../sprint-22-web-ios-pwa/README.md) (push web y consumo del proveedor), consolidar las
fichas de la landing en `landing-content.ts` con un check en CI y sustituir las capturas de
Finanzas, Dates y Papers por capturas reales de la app Android, incluido el QR de un adjunto
cifrado en local.

Todo lo entregado en este sprint está mergeado en `staging` el 2026-12-26 (PR #605–#610). La
promoción a producción sigue pendiente de la orden explícita del propietario.

## Tareas y evidencia

| # | Tarea | PR | Estado | Evidencia |
|---|---|---|---|---|
| T01 | Limpieza de documentación: entradas ya completadas del backlog y pasos pendientes de CI | #605 | finalizada | Commit `5984915a`, merge `983299d9`. `docs/tasks/backlog.md` sin las entradas de capturas de Dates y Papers (3 y 4); `docs/flows/cicd.md` pasa de «Pendiente de ejecución» a «Puerta de usuario (ejecutada)» con rulesets, Environment `release`, Vercel y backups activos; se actualizan `docs/adr/0010-entornos-y-ramas.md`, `docs/flows/agents.md`, `docs/flows/git.md`, `docs/flows/release.md` y `docs/infrastructure.md`. |
| T02 | Push web para la PWA instalada (sprint 22, tarea 12) | #606 | parcial | Commit `6fef9ff6`, merge `00c03166`. `platform = 'web'` en `devices`, migración `0056_web_push_devices.sql` y su `down`, VAPID (ES256) y cifrado `aes128gcm` en `packages/core/src/push/web-push.ts`, reparto FCM/web en Realtime, handlers `push` y `notificationclick` en el service worker de `/app`, y alta/baja de la suscripción en Ajustes. Tests nuevos en rojo→verde; `packages/core` (1162), `admin` (3648), `pnpm tsc`, `pnpm lint`, `pnpm i18n:check`, `pnpm check:openapi` y build de `admin` en verde; `packages/db-tests` no se pudo ejecutar en su worktree (falta `.env.local`). **Parcial:** falta una notificación real en un iPhone físico (el propietario no tiene iPhone); la landing y `docs/ai/landing.md` mantienen el push web como `planned` y no lo anuncian. |
| T03 | Finanzas: alta y edición de sobres y creación manual de reglas | #607 | finalizada | Commit `04210874`, merge `ee1bffe7`. `POST`/`PATCH /api/v1/finances/envelopes` y `POST /api/v1/finances/rules` con `Idempotency-Key`, permisos owner/member y validación (sobres con nombre normalizado y `color_slot` de los ocho tokens; reglas manuales con patrón normalizado, categoría, atributos cerrados y sobre opcional); panel `/panel/finances/envelopes?account=<id>` y diálogo de alta en `/panel/finances/rules`, 9 idiomas, OpenAPI, `packages/finances/docs/api.md` y README. Tests nuevos de dominio, rutas y panel; `pnpm --filter admin test` 3633 en verde; `pnpm --filter @027apps/finances test` mantiene dos fallos preexistentes ajenos (`movements.test.ts`/`movements-bulk.test.ts`). Android y PWA siguen consumiendo sobres y reglas en solo lectura. Bitácora: `docs/tasks/changes/sprint-29-finances-envelopes-rules.md`. |
| T04 | Landing: fichas de módulos en `landing-content.ts` y `check:landing` en CI | #608 | finalizada | Commit `58f4b9b4`, merge `86b7b745`. `apps/admin/src/lib/landing-content.ts` es la única fuente de las fichas de `/` y `/self-host`; `scripts/check-landing-content.mjs` (`pnpm check:landing`, paso de CI tras `i18n:check`) falla si un módulo empaquetado no tiene ficha, si una ficha `available` está incompleta o le falta una captura, o si falta una clave en `catalog.en.json` o en las 8 traducciones. Tests de contenido, check y landing; `docs/ai/landing.md` actualizado y con el pendiente de mover las fichas eliminado. |
| T05 | Consumo del proveedor en el panel (sprint 22, tarea 15) | #609 | parcial | Commit `56980eea`, merge `cf31f8b7`. Sección `/panel/settings/provider` solo para `super_admin`; `packages/core/src/provider/` con adaptador Vercel (FOCUS `GET /v1/billing/charges` y métricas de uso), servicio con estados `unconfigured`, `invalid_credentials`, `no_billing`, `no_data`, `provider_error` y `ok`, llamada real de verificación al guardar, caché con antigüedad, token solo de lectura cifrado AES-256-GCM con `PROVIDER_TOKEN_KEY`, migración `0057_provider_consumption.sql` y su `down`, auditoría en `admin_actions`. Tests con adaptador falso y `fetch` inyectado en core, panel y RLS. **Parcial:** sin token real de Vercel no se validó la respuesta real de Hobby ni la forma exacta de `POST /v1/usage-metrics/query`, y quedan por confirmar las asunciones del propietario (sección solo `super_admin`; token de solo lectura de equipo/proyecto, la petición no envía `teamId`). |
| T06 | Capturas Android reales de Finanzas, Dates y Papers (+ QR del adjunto cifrado) para la landing | #610 | finalizada | Commit `97b59ec4`, merge `1fbb6272`. 27 pantallas en claro y oscuro (54 PNG, ~3,0 MB) tomadas de la app `0.27.38-debug` en el emulador Pixel 7 (AVD `admin21`, 1080×2400): Finanzas (presupuestos, informe, movimientos, cuentas bancarias), Dates (próximos, calendario de diciembre y enero, detalle) y Papers (lista, categorías, detalle, caducidad y QR de `passport-qr-code.png`, adjunto cifrado en local). Sustituyen las capturas de la PWA `/app` en `apps/admin/public/showcase/` y `docs/mockups/showcase/`; `landing-content.ts` estrena `finances-budgets`, `finances-bank-accounts` y `papers-qr` («Encrypted QR»); `apps/admin/public/showcase/README.md`, `docs/mockups/showcase/README.md` y `docs/ai/landing.md` actualizados; tests de landing en verde. |

## Pendientes declarados

- **Revisión nativa de las traducciones** (propietario): las cadenas nuevas están en los nueve
  idiomas (catálogo en inglés y las 8 traducciones), pero falta la revisión nativa; `docs/ai/landing.md`
  lo mantiene como pendiente.
- **Push web parcial por decisión del propietario (2026-12-26)** (sprint 22, tarea 12): queda
  parcial definitivamente porque no hay iPhone físico; no es un pendiente de verificación en iPhone.
  La landing y `docs/ai/landing.md` lo mantienen como `planned` y no se anuncia.
- **Validación con token real de Vercel** del consumo del proveedor (sprint 22, tarea 15) y
  confirmación de las asunciones del propietario: sección solo `super_admin` y alcance del token de
  solo lectura de equipo/proyecto sin `teamId`.
- **Promoción a producción**: PR `staging → main` con orden explícita del propietario; nada de este
  sprint está aún en producción.
