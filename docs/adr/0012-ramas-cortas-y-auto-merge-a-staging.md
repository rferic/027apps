# ADR 0012 — Ramas cortas por cambio y auto-merge a `staging`

**Fecha:** 2026-12-28
**Estado:** Aceptada (aprobada por el propietario el 2026-12-28)
**Actualiza:** [ADR 0010](0010-entornos-y-ramas.md) (se mantiene el modelo de dos entornos `staging`/`main`; se retira el modelo de un sprint = una rama larga y un PR por sprint).
**Base:** [`git.md`](../flows/git.md) · [`cicd.md`](../flows/cicd.md) · [`release.md`](../flows/release.md) · [`agents.md`](../flows/agents.md)

## Contexto

El modelo de ADR 0010 y del flujo de git vigente hasta 2026-12-28 encadenaba cada sprint a una rama
larga (`sprint/NN-<concepto>`) con un PR por sprint abierto en draft durante semanas, QA/auditoría
por tarea y sincronizaciones `main → staging` con ceremonia propia (`staging-sync-guard`, grafts en
casos de squash accidental). Para un equipo de una persona con cambios pequeños y frecuentes, ese
flujo:

- mantiene ramas largas que divergen y acumulan conflictos;
- convierte el merge a `staging` en una puerta humana sin valor añadido cuando los checks y la
  verificación previa ya están en verde;
- mezcla el concepto de sprint con el de unidad de integración y obliga a esperar al cierre de todas
  las tareas del sprint para integrar nada.

## Decisión

1. **`staging` sigue siendo rama larga** de integración y entorno de pruebas; `main` sigue siendo
   producción. El modelo de dos ramas desplegables y la regla «nada a `main` sin pasar por
   `staging`» no cambian.
2. **Ramas cortas por cambio**: `feature/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`,
   `refactor/<slug>`, `test/<slug>` creadas desde `staging`; se borran tras el merge. **Un PR
   pequeño contra `staging` por cambio**, no un PR por sprint. El modelo de sprints queda como
   archivo (`docs/tasks/sprint-*`).
3. **Auto-merge a `staging`**: el PR de trabajo se squash-mergea a `staging` automáticamente cuando
   los checks requeridos pasan y la verificación previa (`verify-local.sh` + `validation:plan
   --verify`) está en verde y evidenciada. **No necesita orden explícita del propietario.**
4. **La promoción a producción no cambia**: PR `staging → main` con merge commit, checks en verde y
   **orden explícita del propietario**. Tampoco cambian las puertas de tags/releases, migraciones
   productivas, secretos, borrados ni reescritura de historia.
5. **Sincronización `main → staging` tras cada release**: un merge con merge commit mantiene `main`
   como ancestro de `staging`. Ya no es una ceremonia por sprint sino un paso único tras la
   promoción. `staging-sync-guard.yml` se conserva actualizado como **aviso** (no bloquea) para
   detectar un sync squash-mergeado por error.
6. **Cambios de GitHub pendientes del propietario** (enumerados en [`git.md`](../flows/git.md#cambios-de-github-que-solo-puede-aplicar-el-propietario-2026-12-28)):
   activar *Allow auto-merge* en *Settings → General → Pull Requests*; mantener squash + merge
   commit y rebase desactivado; no borrar `staging`; rulesets y checks requeridos sin cambios (los
   checks nuevos corren dentro de los jobs existentes).

## Alternativas consideradas

- **Mantener sprints como ramas largas**: descartado — la unidad de integración deja de ser un
  concepto de semanas para ser un cambio revisable y desplegable en `staging`, con menos conflictos
  y feedback antes.
- **Trunk-based con `main` único**: descartado — se perdería el entorno de pruebas `staging`
  (`027apps-dev`) que el propietario usa para probar antes de producción y que Vercel/ Supabase ya
  soportan sin coste extra.
- **Auto-merge también a `main`**: descartado — la promoción a producción es irreversible y debe
  llevar orden explícita del propietario (regla dura del proyecto).
- **Eliminar `staging-sync-guard`**: descartado — aunque el modelo de ramas cortas reduce
  conflictos, el guard sigue detectando el caso patológico de un sync squash-mergeado; se mantiene
  como aviso.

## Consecuencias

- `docs/flows/git.md`, `docs/flows/feature.md`, `docs/flows/bugfix.md`, `docs/flows/agents.md`,
  `AGENTS.md` y `docs/tasks/README.md` se alinean con este modelo.
- `staging-sync-guard.yml` actualiza su comentario y mensaje para referirse al modelo actual; sigue
  siendo un aviso en push a `staging`.
- El propietario debe activar *Allow auto-merge* en GitHub para que el auto-merge sea sin clic; sin
  esa opción el agente mergea a `staging` cuando todo está en verde.
- Los sprints desaparecen como unidad de trabajo nuevos; el histórico se conserva en
  `docs/tasks/sprint-*` y las specs/planes fechados en `docs/superpowers/` (archivo).
