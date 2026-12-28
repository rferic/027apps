# Spec viva

La **spec viva** es la fuente vigente del comportamiento y de las convenciones del producto. Sustituye
como referencia a las specs y planes fechados de [`docs/superpowers/`](../superpowers/README.md), que
quedan como archivo histórico.

## Modelo (estilo OpenSpec)

- Una spec por área en `docs/specs/<área>.md` (`ui.md`, `modules.md`, `parity.md`, `platform.md`, `delivery.md`…).
- Cada requisito tiene un **ID estable** `REQ-<área>-NNN` y un título en un encabezado
  `### REQ-<área>-NNN — <título>`. El número no se reutiliza ni se reordena.
- Todo requisito escribe sus criterios de aceptación como **Given / When / Then**.
- **Todo cambio entra como delta** en el fichero de tarea del cambio
  (`docs/tasks/changes/<slug>.md`, sección `## Specs`): requisito nuevo (`REQ-...` nuevo), cambio de
  un requisito existente (se describe el antes/después) o retirada (se marca `Retirado` y se conserva
  el ID). Al cerrar la implementación, el delta se **fusiona en la spec viva** en el mismo PR: la
  spec viva y el código nunca divergen en `staging`.
- Nada se implementa sin que su delta esté escrito; si el cambio toca comportamiento ya especificado,
  se actualiza la spec viva en el mismo PR.

## Archivo histórico

- `docs/superpowers/specs/**` y `docs/superpowers/plans/**` ya **no son la fuente vigente**: se
  conservan íntegros como archivo de las decisiones de su fecha. Ver
  [`docs/superpowers/README.md`](../superpowers/README.md).
- Los sprints cerrados de `docs/tasks/sprint-*/` también son archivo; el registro activo de tareas y
  evidencia es [`docs/tasks/`](../tasks/README.md).

## Trazabilidad requisito → test

`docs/specs/traceability.json` mapea cada `REQ-...` a uno o más ficheros de test **existentes** que lo
cubren:

```json
{
  "version": 1,
  "requirements": {
    "REQ-ui-002": ["apps/admin/src/components/ui/action-dock.test.tsx"]
  }
}
```

`pnpm check:traceability` (job `admin` del CI) falla si:

- un requisito de la spec viva no tiene test mapeado;
- la trazabilidad apunta a un requisito que no existe;
- un test mapeado no existe en el repo;
- un requisito no tiene criterios Given/When/Then;
- un ID está duplicado.

Al añadir un requisito se añade su entrada en `traceability.json` con el test que lo cubre (si no hay
test, se escribe primero: TDD).

## Converge (al terminar de implementar)

Antes de marcar una tarea como `finalizada`, el agente que cierra ejecuta la convergencia:

1. `pnpm check:traceability` — ningún requisito sin test ni test apuntando a requisitos inexistentes.
2. `pnpm validation:plan` — el plan de validación del diff contra la base; ejecuta lo que falte
   (`pnpm validation:plan --run`) y guarda la evidencia (`--evidence`).
3. Revisa la spec viva del área tocada contra el código y los tests: lista en la tarea los requisitos
   **sin cobertura** o **desviados** (con el fichero o la decisión), y corrige o abre un delta. Una
   desviación conocida se documenta en la propia spec; no se tapa.
4. `pnpm validation:plan --verify <evidencia>` debe pasar antes de entregar.

La plantilla de requisito está en [`_template.md`](_template.md).
