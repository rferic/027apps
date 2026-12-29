# Sprints — índice y orden

Los sprints se numeran **al crearse**, por el primer commit que añade su directorio. El número es
estable: no se reutiliza ni se reordena. Este índice es la fuente del orden real.

| # | Sprint | Arrancado | Estado |
|---|---|---|---|
| 1 | `sprint-01` | 2026-10-24 | finalizada |
| 2 | `sprint-02` | 2026-10-25 | finalizada |
| 3 | `sprint-03` | 2026-10-25 | finalizada |
| 4 | `sprint-04-infra` | 2026-10-25 | finalizada |
| 5 | `sprint-05-core-design` | 2026-10-25 | finalizada |
| 6 | `sprint-06-web` | 2026-10-27 | finalizada |
| 7 | `sprint-07-mcp-oauth` | 2026-10-27 | absorbida por sprint-24 (OAuth en `/mcp`) |
| 8 | `sprint-08-core-base` | 2026-10-27 | finalizada |
| 9 | `sprint-09-core-data` | 2026-10-27 | finalizada |
| 10 | `sprint-10-mcp` | 2026-10-27 | absorbida por sprint-24 (servidor MCP) |
| 11 | `sprint-11-prod-activation` | 2026-11-01 | absorbida por sprint-13 |
| 12 | `sprint-12-new-module-skill` | 2026-11-06 | finalizada |
| 13 | `sprint-13-staging-prod` | 2026-11-08 | finalizada |
| 14 | `sprint-14-mejoras` | 2026-11-10 | finalizada |
| 15 | `sprint-15-app-y-finanzas` | 2026-11-12 | finalizada 2026-11-15 (12 tareas) · PR #97 |
| 16 | `sprint-16-invitation-session-and-migration` | 2026-11-16 | cerrada 2026-11-18 · release 0.19.0 publicada · excepción: push a dos dispositivos (backlog) |
| 17 | `sprint-17-panel-y-notificaciones` | 2026-11-23 (reescrito) | finalizada 2026-11-27 (5 tareas) · release 0.21.0 publicada |
| 18 | `sprint-18-invitation-club` | 2026-11-18 | cerrada 2026-11-23 · release 0.20.0 publicada |
| 19 | `sprint-19-todo` | 2026-11-27 | cerrada 2026-12-04 · releases 0.23.0 y 0.23.1 · NotNow `available` |
| 20 | `sprint-20-backups` | 2026-12-04 | cerrada 2026-12-06 · 6/7 · segunda copia pendiente (excepción) |
| 21 | `sprint-21-administracion` | 2026-12-05 | cerrada 2026-12-06 · 12/13 · 11 parcial (`maintenance/status` sin tipar) · promovida a producción (PR #274) y APK 0.24.0 publicado (tag `v0.24.0`) |
| 22 | `sprint-22-web-ios-pwa` | 2026-12-06 | cerrada 2026-12-07 · 16/16 implementadas · 12 (push web) y 15 (consumo del proveedor) parciales en sprint 29 (PR #606, #609) · PR #280 · release v0.24.1 |
| 23 | `sprint-23-paridad-web` | 2026-12-08 | cerrada 2026-12-08 · 19/19 altas · PR #284-#297 · en producción (`b873d0b7`) |
| 24 | `sprint-24-mcp` | 2026-12-08 | cerrada 2026-12-10 · 10/10 tareas + OAuth (decisión del dueño) · PR #300-#351 · en producción (`4c766b9b`) |
| 25 | `sprint-25-deuda-y-administracion` | 2026-12-10 | cerrada 2026-12-14 · 9/9 tareas · deuda corta y catálogo MCP de administración · en producción |
| 26 | `sprint-26-finanzas` | 2026-12-14 | cerrada 2026-12-15 · 15/15 tareas · en producción (v0.26.52) |
| 27 | `sprint-27-eventos` | 2026-12-14 | en cierre 2026-12-21 · T01–T13 en `sprint/27-eventos-impl` · T14 (landing, docs, demo y auditoría) en PR de cierre |
| 28 | `sprint-28-documentos` | 2026-12-14 | en cierre 2026-12-21 · T01–T14 en `sprint/28-documentos-impl` · T15 (landing, docs, demo y auditoría) en PR de cierre |
| 29 | `sprint-29-finanzas-y-landing` | 2026-12-26 | en cierre 2026-12-26 · todo en staging |
| 30 | `sprint-30-routines` | 2026-12-28 | en cierre 2026-12-28 · T01–T08 en `test` (QA/E2E, verificación local, capturas, cierre documental y auditoría #656 hechos; pendiente prueba en dispositivo físico para cerrar T08) · rama `sprint/30-routines` |

> **Renumeración del 16:** el plan de «panel y notificaciones» vivía en `origin/docs/sprint-16` sin
> aprobar y nunca llegó a `staging`. Al arrancar el flujo de invitación, sesión y migración se le
> asigna el 16 y el plan anterior pasa al 17; su rama original no se borra ni se pisa. El
> 2026-11-23 el 17 se reescribió tras una re-auditoría contra el código (una tarea ya estaba hecha y
> otra apuntaba al sitio equivocado): ver
> [`sprint-17-panel-y-notificaciones/`](sprint-17-panel-y-notificaciones/README.md). El plan
> original queda en el historial de git.

## Regla

1. El número se asigna cuando el sprint arranca (primer commit de su directorio) y no cambia.
2. El directorio es `docs/tasks/sprint-NN-<slug>/`; el `id` de la tarea es `sprint-NN-task-MM`.
3. Al crear un sprint nuevo: número siguiente libre, entrada en esta tabla y rama `sprint/NN-<slug>`.
4. Lo aceptado que no entra en un sprint se anota en las notas privadas del propietario, fuera de
   este repositorio; al planificarse se convierte en tarea del sprint.
