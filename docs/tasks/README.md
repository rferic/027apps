# Tareas y evidencia — registro canónico único

**`docs/tasks/` es el único libro de tareas y evidencia del proyecto.** No hay otro.

## Dónde va cada cosa

| Ruta | Qué es | Vigente |
|---|---|---|
| `docs/tasks/changes/<slug>.md` | **Un fichero por cambio** (una rama corta, un PR). Es el registro activo: objetivo, supuestos y decisiones, delta de spec (`REQ-...`), superficies de cliente, tareas internas, evidencia de comandos y pendientes. Se crea desde [`_template.md`](_template.md). | Sí |
| `docs/tasks/sprint-NN-*/` | Archivo histórico del modelo de sprints retirado (ADR 0012). Se conserva como referencia; no se crean sprints nuevos. | Archivo |
| `docs/tasks/changes/` (antiguo directorio `odd/`) | Los 35 ficheros que vivían en `odd/` se movieron aquí. `odd/README.md` es un puente. | Archivo reciente |
| `docs/superpowers/{specs,plans}/` | Archivo histórico de specs y planes fechados. Ver [`../specs/README.md`](../specs/README.md) y [`../superpowers/README.md`](../superpowers/README.md). | Archivo |

## Cómo se trabaja un cambio

1. Copia [`_template.md`](_template.md) a `docs/tasks/changes/<slug>.md` (mismo slug que la rama).
   `estado: pendiente` → `en curso` al empezar.
2. Rellena **Supuestos y decisiones**: qué se asume y por qué; solo se pregunta al propietario lo que
   de verdad cambia el diseño (ver [`../flows/agents.md`](../flows/agents.md)).
3. Escribe el **delta de spec** en la sección `## Specs`: requisitos nuevos o cambiados
   (`REQ-<área>-NNN`) tal como se van a fusionar en [`docs/specs/`](../specs/README.md).
4. Declara las **Superficies** (paridad panel / Android / PWA) antes de implementar.
5. Anota cada paso en `## Log / evidencia`: comandos ejecutados y su resultado (sin secretos). El
   plan de validación (`pnpm validation:plan`) dice qué checks tocan según el diff; pega el resumen
   de su ejecución o la ruta de la evidencia (`validation:plan --run --evidence ... --verify ...`).
6. Pasa `estado: test` cuando la implementación está lista y entra en revisión/QA/auditoría;
   `estado: finalizada` solo al cumplir [`definition-of-done.md`](../conventions/definition-of-done.md)
   (incluida la convergencia contra la spec viva y la auditoría de seguridad).

El estado vive en el fichero, nunca en la memoria de nadie. El agente que trabaja el cambio marca
`en curso`, `test` y `finalizada`; el propietario no aprueba planes ni merges a `staging` (ver
puertas en [`../flows/agents.md`](../flows/agents.md)).

## Archivo de sprints (histórico)

Los directorios `sprint-01` … `sprint-29` conservan el índice del modelo antiguo (un sprint = un
concepto y una rama larga). El modelo vigente son ramas cortas por cambio y PRs pequeños (ADR 0012,
[`docs/flows/git.md`](../flows/git.md)); no se abre ningún `sprint-30` y cualquier tarea nueva va a
`docs/tasks/changes/`.

| # | Sprint | Arrancado | Estado |
|---|---|---|---|
| 1 | `sprint-01` | 2026-10-24 | finalizada (archivo) |
| 2 | `sprint-02` | 2026-10-25 | finalizada (archivo) |
| 3 | `sprint-03` | 2026-10-25 | finalizada (archivo) |
| 4 | `sprint-04-infra` | 2026-10-25 | finalizada (archivo) |
| 5 | `sprint-05-core-design` | 2026-10-25 | finalizada (archivo) |
| 6 | `sprint-06-web` | 2026-10-27 | finalizada (archivo) |
| 7 | `sprint-07-mcp-oauth` | 2026-10-27 | absorbida por sprint-24 (archivo) |
| 8 | `sprint-08-core-base` | 2026-10-27 | finalizada (archivo) |
| 9 | `sprint-09-core-data` | 2026-10-27 | finalizada (archivo) |
| 10 | `sprint-10-mcp` | 2026-10-27 | absorbida por sprint-24 (archivo) |
| 11 | `sprint-11-prod-activation` | 2026-11-01 | absorbida por sprint-13 (archivo) |
| 12 | `sprint-12-new-module-skill` | 2026-11-06 | finalizada (archivo) |
| 13 | `sprint-13-staging-prod` | 2026-11-08 | finalizada (archivo) |
| 14 | `sprint-14-mejoras` | 2026-11-10 | finalizada (archivo) |
| 15 | `sprint-15-app-y-finanzas` | 2026-11-12 | finalizada (archivo) |
| 16 | `sprint-16-invitation-session-and-migration` | 2026-11-16 | cerrada (archivo) |
| 17 | `sprint-17-panel-y-notificaciones` | 2026-11-23 | finalizada (archivo) |
| 18 | `sprint-18-invitation-club` | 2026-11-18 | cerrada (archivo) |
| 19 | `sprint-19-todo` | 2026-11-27 | cerrada (archivo) |
| 20 | `sprint-20-backups` | 2026-12-04 | cerrada (archivo) |
| 21 | `sprint-21-administracion` | 2026-12-05 | cerrada (archivo) |
| 22 | `sprint-22-web-ios-pwa` | 2026-12-06 | cerrada (archivo) |
| 23 | `sprint-23-paridad-web` | 2026-12-08 | cerrada (archivo) |
| 24 | `sprint-24-mcp` | 2026-12-08 | cerrada (archivo) |
| 25 | `sprint-25-deuda-y-administracion` | 2026-12-10 | cerrada (archivo) |
| 26 | `sprint-26-finanzas` | 2026-12-14 | cerrada (archivo) |
| 27 | `sprint-27-eventos` | 2026-12-14 | en cierre (archivo) |
| 28 | `sprint-28-documentos` | 2026-12-14 | en cierre (archivo) |
| 29 | `sprint-29-finanzas-y-landing` | 2026-12-26 | en cierre (archivo) |

La asignación de número y las reglas antiguas quedan en el historial de git; el detalle de cada
sprint está en su propio `README.md`.
