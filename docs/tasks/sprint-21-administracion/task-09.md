---
id: sprint-21-task-09
titulo: Copias
area: app
estado: finalizada 2026-12-06 · estado del motor, historial, backup, credenciales, simulacro y restauración a destino no productivo, con capturas reales; auditoría cubierta en la 12
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: estado del motor, historial con versión de esquema, «Backup ahora», simulacro,
probar credenciales y preparar restauración a un destino no productivo. **Sin restaurar
producción** (D2). Endpoints del sprint 20.

**TDD**: lanzar un backup lo deja en el historial; el simulacro caducado muestra badge; preparar
restauración exige confirmación y no toca producción; `403` en «sin permiso».

**Dependencia resuelta**: el sprint 20 se promovió a `main` (PRs #257, #259, #260) y esta rama se
puso al día el 2026-12-06. `docs/api/openapi.json` ya publica `GET /backups` y
`POST /backups/{run,verify,drill,restore}`; la app se implementa contra ese contrato
(`docs/api/openapi.json` y `packages/core/src/openapi/backups.ts`). La restauración sigue la
decisión D2: solo prepara un destino no productivo y **nunca restaura producción**.
