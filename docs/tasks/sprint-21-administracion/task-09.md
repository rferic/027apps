---
id: sprint-21-task-09
titulo: Copias
area: app
estado: bloqueada 2026-12-05 · el sprint 20 no ha publicado sus endpoints de copias
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: estado del motor, historial con versión de esquema, «Backup ahora», simulacro,
probar credenciales y preparar restauración a un destino no productivo. **Sin restaurar
producción** (D2). Endpoints del sprint 20.

**TDD**: lanzar un backup lo deja en el historial; el simulacro caducado muestra badge; preparar
restauración exige confirmación y no toca producción; `403` en «sin permiso».

**Dependencia**: endpoints del sprint 20 en `main`. **Comprobado el 2026-12-05**: `docs/api/openapi.json`
de esta rama no tiene ninguna ruta de copias, porque el sprint 20 sigue en `sprint/20-backups`. La
tarea no puede implementarse contra un contrato que no existe: inventar la forma de la respuesta
sería peor que no tener la pantalla. Se retoma en cuanto el 20 haga merge, sin rehacer nada de lo
demás.
