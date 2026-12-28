# Flujo: git

Cómo se organiza el trabajo en ramas, cómo se integra en `staging` y cómo se promociona a `main`.
Complementa [`cicd.md`](cicd.md) (gates, despliegues y migraciones) y [`release.md`](release.md)
(versiones y APK). Las reglas operativas están en [`AGENTS.md`](../../AGENTS.md#git); este flujo las
ordena y concreta. Decisión de fondo: [ADR 0012](../adr/0012-ramas-cortas-y-auto-merge-a-staging.md)
(actualiza [ADR 0010](../adr/0010-entornos-y-ramas.md) en el modelo de trabajo; el modelo de dos
entornos se mantiene).

## 1. Ramas y entornos

| Rama | Entorno | Qué recibe |
|---|---|---|
| `main` | Producción (`027apps.ericrf.com`, `027apps-prod`) | Solo PRs `staging → main` con merge commit y, en emergencia, un `revert` ([§7](#7-hotfix-y-bugfix)) |
| `staging` | Pruebas (`027apps-dev`, alias de rama protegido) | PRs de las ramas cortas de trabajo (squash) y el merge `main → staging` tras cada release |
| `feature/*`, `fix/*`, `docs/*`, `chore/*`, `refactor/*`, `test/*` | Preview del PR (`027apps-dev`) | Ramas **cortas** por cambio; se borran tras el merge |

- `main` y `staging` siguen siendo las **dos únicas ramas de larga vida**. **`staging` se queda**
  como rama larga de integración y entorno de pruebas (decisión 2026-12-28, ADR 0012): es la que
  despliega a `027apps-dev`, la que reciben los PRs pequeños y la base de las ramas de trabajo.
- **No existe `develop`** ni ramas `production`. Las ramas `sprint/*` son históricas: el modelo de
  sprints con un PR por sprint acumulando semanas **queda retirado** (ADR 0012).
- **Regla dura: nada llega a `main` sin pasar por `staging`.**
- **Flujo de promoción:** rama corta desde `staging` → PR pequeño a `staging` → checks en verde +
  verificación previa en verde → **auto-merge** (squash) a `staging` → Vercel despliega staging →
  pruebas → PR `staging → main` (**merge commit**, con orden explícita del propietario) → Vercel
  despliega producción y `migrations.yml` aplica a `027apps-prod` tras el revisor del Environment
  `production` → tras el release, merge `main → staging` para mantener la ancestría.

## 2. Modelo: una rama corta por cambio

- Cada cambio (feature, fix, docs, chore, refactor o test) vive en **una rama corta** desde
  `staging` actualizado: `feature/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`…
- **Un PR pequeño contra `staging` por cambio**, abierto en draft si quieres CI continuo y pasado a
  listo cuando la implementación y la verificación previa están hechas. No se acumulan semanas de
  trabajo en una rama larga ni se abre un PR por sprint.
- Commits en Conventional Commits (`feat`, `fix`, `docs`, `chore`, `ci`, `refactor`, `test`, `perf`,
  `build`); el título del PR (commit resultante del squash) cumple Conventional Commits y lo valida
  `commitlint`.
- El registro de la tarea es `docs/tasks/changes/<slug>.md` (ver
  [`docs/tasks/README.md`](../tasks/README.md)); no hay fichero de sprint nuevo.

## 3. Calidad e integración

- **CI continuo en el PR:** con el PR abierto (aunque sea draft) corren los jobs requeridos:
  `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs` y el check de Vercel
  ([`cicd.md`](cicd.md)). La rama se mantiene en verde mientras se construye.
- **Mismo trato para todos los cambios:** QA con ojos nuevos, revisión de estilo y auditoría de
  seguridad OWASP por tarea antes de `finalizada` ([`definition-of-done.md`](../conventions/definition-of-done.md)).
- **Verificación previa obligatoria:** antes de mergear a `staging`, `scripts/verify-local.sh` y
  `pnpm validation:plan --run --evidence <fichero> --verify <fichero>` en verde, con la evidencia en
  la tarea/PR ([`pre-delivery-verification.md`](pre-delivery-verification.md)).

## 4. Integración y promoción

- **PR de trabajo → `staging`:** **squash merge automático** cuando los checks requeridos pasan y la
  verificación previa está en verde y evidenciada. **No necesita orden explícita del propietario**;
  el agente activa auto-merge (`gh pr merge --auto --squash`, con la opción *Allow auto-merge* de
  GitHub activada por el propietario) o mergea cuando todo está en verde. El título del PR es el
  mensaje del commit en `staging` (validado por `commitlint`). Vercel despliega staging y el job de
  migraciones aplica a `027apps-dev` ([`cicd.md`](cicd.md#migraciones-supabase)).
- **PR `staging → main`:** **merge commit** (no squash: así `main` contiene los commits de `staging`),
  checks en verde y **orden explícita del propietario** (es una acción irreversible). Vercel
  despliega producción y el job de migraciones de `027apps-prod` queda detrás del Environment
  `production`: el propietario aprueba antes de que toque datos reales.
- **Sincronización `main → staging`:** tras cada release/promoción se hace merge de `main` en
  `staging` con **merge commit** para que `main` siga siendo ancestro de `staging` y la siguiente
  promoción no exija bypass. Se hace una vez por release (ya no hay ceremonia de sincronización por
  sprint). Si un sync se squash-mergea por error, `main` deja de ser ancestro de `staging`; se
  arregla con un graft (PR `main → staging` mergeado con merge commit) y lo avisa el workflow
  [`staging-sync-guard.yml`](../../.github/workflows/staging-sync-guard.yml) en cada push a `staging`
  (sigue siendo un aviso, no un bloqueo).
- `main` **siempre desplegable** y `staging` siempre en verde.
- **Nunca** commits directos a `main` ni a `staging`, force-push ni reescritura de historia compartida
  sin orden explícita del propietario (`AGENTS.md`).
- **Métodos de merge:** los PRs de trabajo a `staging` se **squash-mergean**; la promoción
  `staging → main` y la sincronización `main → staging` usan **merge commit**. Los rulesets
  `protect-staging` y `main-protection` admiten ambos métodos desde el 2026-11-10 (ver §5).

## 5. Protección de `staging` y `main` (puerta de usuario / admin)

Es acción de administrador del repositorio; **no la ejecuta un agente** (editar rulesets o settings
exige acceso admin). Sí se puede **leer** con `gh api repos/rferic/027apps/rulesets` y
`.../rules/branches/<rama>`.

**Estado verificado el 2026-11-09 (lectura con `gh api`), tras ejecutarlo:** `main-protection`
(activo) exige PR con 0 aprobaciones, conversaciones resueltas y descarte de aprobaciones obsoletas,
sin force-push ni borrado, rama al día, los checks requeridos y merge por `merge` o `squash`;
`protect-staging` (activo) exige lo mismo salvo «rama al día» y admite `squash` y `merge`;
`tags-v-protection` protege los tags `v*`. A nivel de repo: rebase merge desactivado y borrado
automático de ramas desactivado. Existen los Environments `staging` (*Deployment branches* =
`staging`) y `production` (*required reviewer* = el propietario, *Deployment branches* = `main`),
**sin secrets ni variables** a nivel de repo. La bypass list de los rulesets no es verificable sin
acceso admin.

**Checks requeridos** (los seis jobs de [`ci.yml`](../../.github/workflows/ci.yml) que corren en
`pull_request`, más Vercel): `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs`
y el check de Vercel. `release` no es requerido: solo corre en tags. Los checks nuevos
(`check:traceability`, `check:docs-links`, `test:guardrails`, `verify-local.sh`) corren **dentro** de
los jobs existentes (`admin`, `ai-docs` y `supabase`), así que no hacen falta checks requeridos
nuevos ni tocar los rulesets por eso.

**Pasos exactos** (para `main`, *editar* `main-protection`; para `staging`, crear `protect-staging`):

1. *Settings → Rules → Rulesets*: en `main`, abrir `main-protection`; en `staging`, *New ruleset → New branch ruleset* con nombre `protect-staging`. *Enforcement status*: **Active**.
2. *Bypass list*: vacía (ni siquiera el propietario se salta el PR; si hace falta una emergencia, edita el ruleset a propósito).
3. *Target branches → Add target → Include by pattern*: `main` (o `staging`).
4. Reglas a marcar: **Restrict deletions**; **Block force pushes**; **Require a pull request before merging**; **Require conversation resolution before merging** (como `main`); **Require status checks to pass** con los siete checks anteriores (el de Vercel se llama `Vercel`). *Require branches to be up to date* está activo en `main`; en `staging` es opcional (con ramas cortas, actualizar es barato; si se activa, la rama se rebasa contra `staging` antes de mergear).
5. *Required approvals*: en `main` hoy es **0** y debe seguir así con un único mantenedor: GitHub no deja aprobar el propio PR y 1 aprobación **bloquearía todo merge**. Solo con un segundo revisor subirlo a 1; mientras tanto, la aprobación del propietario es su orden explícita para promover a producción (no hay revisión humana forzada por GitHub; el control real son el PR, los checks y la verificación previa) (`AGENTS.md`). En `staging`, 0.
6. *Settings → General → Pull Requests*: dejar activos **squash** y **merge commit** y desactivar **rebase merge**; comprobar que *Automatically delete head branches* está **desactivado** (o que el ruleset de `staging` impide su borrado) para que `staging → main` no borre `staging`.
7. Verificación (solo lectura, sin cookie ni secretos): `gh api repos/rferic/027apps/rules/branches/main --jq '.[].type'` y lo mismo con `staging` deben listar `deletion`, `non_fast_forward`, `pull_request` y `required_status_checks`.

**Orden:** los checks solo aparecen en el selector tras haber corrido en el repo; el check de Vercel
aparece cuando Vercel comenta el primer deployment. Las protecciones van **antes** de subir secretos
de firma, de backup o de migraciones ([`cicd.md`, puerta de usuario (ejecutada)](cicd.md#puerta-de-usuario-ejecutada)).
El ruleset de tags `v*` es independiente.

### Cambios de GitHub que solo puede aplicar el propietario (2026-12-28)

Lista cerrada de acciones de administrador que el modelo nuevo necesita; **ningún agente las
aplica**. El resto de rulesets, Environments y secretos se mantienen.

1. **Activar *Allow auto-merge***: *Settings → General → Pull Requests → Allow auto-merge* (con squash y merge commit ya activos y rebase desactivado). Es lo que permite a los agentes dejar el PR de trabajo con auto-merge `--squash` y que GitHub lo mergee a `staging` cuando los checks requeridos pasan. Si no se activa, el agente puede pedir el merge igualmente cuando todo está en verde; no bloquea el flujo, solo elimina el clic.
2. **No hace falta cambiar los checks requeridos**: los checks nuevos corren dentro de los jobs existentes. Opcionalmente, revisar en `protect-staging` que *Require branches to be up to date* esté desactivado o activo según prefieras (con ramas cortas es barato rebasar; activo evita sorpresas de semántica de merge).
3. **Mantener `main-protection`** con *Require branches to be up to date* y merge commit para la promoción; recordar que `staging → main` es la única puerta que necesita orden explícita.
4. **Nada nuevo en Environments ni secretos**: `staging`, `production` y `release` siguen igual.
5. **`staging` sigue siendo rama larga**: no se borra ni se renombra (la opción de borrado automático de ramas debe seguir desactivada para que la promoción no la elimine).
6. Si más adelante se quiere que el sync `main → staging` sea automático tras cada release, haría falta un workflow con permiso de escritura/PR sobre `staging` (hoy es una acción manual de un comando, documentada en §4).

**Métodos de merge (decidido e implementado el 2026-11-10):** ambos rulesets admiten **`squash` y
`merge`**. Los PRs de trabajo se squash-mergean a `staging`; la promoción `staging → main` y la
sincronización `main → staging` usan **merge commit**, de modo que `main` conserva los commits de
`staging` y la siguiente promoción cumple «rama al día» sin bypass de administrador.

## 6. Tags y releases

- Los **tags se crean siempre sobre commits de `main`**, nunca sobre ramas. Un tag `v*` dispara el job `release` del CI ([`cicd.md`](cicd.md#distribución-android-y-actualizaciones)), que verifica que el commit etiquetado es ancestro de `main`. Requiere **orden explícita del propietario** (acción irreversible: publica un binario).
- La secuencia por versión: cambios mergeados en `staging` → pruebas → PR `staging → main` (merge commit, orden del propietario) → tag sobre el commit de `main` (orden del propietario) → CI firma y publica el APK → enlace de Releases → merge `main → staging`.
- El `CHANGELOG.md` (generado desde commits/releases, pendiente de su tarea propia) se alimenta de los commits de `main`, no de ramas.

## 7. Hotfix y bugfix

- **Bugfix:** rama `fix/*` desde `staging`, PR contra `staging`, mismos gates, squash merge automático cuando hay checks y verificación previa en verde; después sigue el flujo de promoción.
- **Hotfix (producción rota):** lo más rápido y seguro es `git revert` del commit en `main` ([`cicd.md`](cicd.md#rollback)) mediante PR contra `main`, con los gates de CI y **orden explícita del propietario** (excepción única a «nada a `main` sin pasar por `staging`»), y después sincronizar `main → staging`. Un arreglo hacia delante (no un revert) sí pasa por `staging`.
