# Plan — Backups configurables, visibles y verificados

**Fecha:** 2026-12-04
**Spec:** [`docs/superpowers/specs/2026-12-04-backups-config.md`](../specs/2026-12-04-backups-config.md)
(propuesta)
**Sprint:** [`docs/tasks/sprint-20-backups/`](../../tasks/sprint-20-backups/README.md)
**Rama:** `sprint/20-backups`, cortada de `main` (no toca NotNow ni la app). El PR va contra
`staging` como manda `AGENTS.md`; puede estar preparado y en verde mientras el propietario prueba el
sprint 19, y su merge espera orden explícita como cualquier otro.
**Base técnica existente:** `.github/workflows/backup.yml`, `restore-drill.yml`,
`scripts/backup/{backup,restore}.sh`, patrón de tick de `module-jobs.yml` + `runDueModuleJobs`.

## 1. Objetivo

Que el propietario gobierne los backups desde el panel —frecuencia, hora, retención, historial,
acciones— y que el sistema **demuestre** que el backup se restaura, sin meter la recuperación de
producción dentro de la app que se está restaurando.

## 2. Precondiciones

- [x] Motor de backup en verde (último run 2026-12-04, 1m32s, 900 KB).
- [ ] Spec aprobada por el propietario (puerta de este documento).
- [ ] Decisión de los secretos nuevos: `GITHUB_DISPATCH_TOKEN` (PAT fine-grained, `Actions: write`,
      un repo, caducidad 12 meses) y credenciales del segundo bucket.
- [ ] Plan aprobado.

## 3. Arquitectura de ficheros

```text
packages/core/src/
  backups/
    types.ts                 -- BackupRun, BackupConfig, RetentionPolicy, Trigger, Status
    schedule.ts (+ test)     -- isBackupDue(): pura, con zona IANA y DST
    retention.ts (+ test)    -- retentionArgs(): política → argv de restic forget
    service.ts (+ test)      -- claimDueRun, finishRun, listRuns, saveTargetCounts
    runbook.ts (+ test)      -- markdown con el snapshot rellenado, sin secretos
  settings/catalog.ts        -- categoría `backups` + instance.maintenance_mode
  api/door.ts                -- bloqueo de escrituras en mantenimiento
supabase/migrations/0044_backups.sql

apps/admin/src/
  app/api/v1/maintenance/backup/route.ts              -- GET claim (cron)
  app/api/v1/maintenance/backups/[id]/route.ts        -- POST report (cron)
  app/api/v1/maintenance/backups/[id]/target/route.ts -- GET url de destino, una vez
  app/api/v1/backups/route.ts                         -- GET historial y estado
  app/api/v1/backups/run/route.ts                     -- POST backup ahora
  app/api/v1/backups/drill/route.ts                   -- POST simulacro
  app/api/v1/backups/verify/route.ts                  -- POST probar credenciales
  app/api/v1/backups/restore/route.ts                 -- POST restaurar a destino
  app/api/v1/backups/[id]/runbook/route.ts            -- GET markdown
  lib/backups.ts            -- deps de lectura para la página
  lib/github-dispatch.ts (+ test) -- POST workflow_dispatch, errores tipados
  app/(panel)/panel/backups/{page.tsx,actions.ts,loading.tsx,page.test.tsx}
  components/panel-nav.tsx  -- entrada «Backups»

.github/workflows/
  backup.yml                -- cron */15, preguntar si toca, reportar
  restore-drill.yml         -- schedule trimestral + reporte
  verify-backup.yml         -- restic snapshots + check --read-data-subset=1%
  restore-target.yml        -- restaurar a un destino y reportar recuentos

scripts/backup/backup.sh    -- retención por entorno (KEEP_*), default intacto
docs/infrastructure.md      -- §4/§5 y threat model
docs/flows/cicd.md          -- workflows nuevos y secretos
```

## 4. Interfaz entre tareas

Estas firmas son el contrato; las tareas posteriores las consumen tal cual.

```ts
// packages/core/src/backups/types.ts
export type BackupTrigger = 'schedule' | 'manual' | 'drill' | 'restore';
export type BackupStatus = 'running' | 'success' | 'failed';
export interface RetentionPolicy { hourly?: number; daily?: number; weekly?: number; monthly?: number; last?: number }
export interface BackupConfig { enabled: boolean; every: 'hourly'|'daily'|'weekly'; hour: number; timezone: string; retention: RetentionPolicy }

// schedule.ts — pura: no toca BD ni reloj del sistema
export function isBackupDue(now: Date, lastSuccessAt: Date | null, config: BackupConfig): boolean;
export function nextDueAt(now: Date, lastSuccessAt: Date | null, config: BackupConfig): Date;

// retention.ts
export function retentionArgs(policy: RetentionPolicy): string[];

// service.ts
export function createBackupService(deps: { db: QueryClient; withTransaction: TransactionRunner; now: () => Date }): {
  claimDueRun(config: BackupConfig, trigger: BackupTrigger, requestedBy?: string): Promise<{ runId: string; retention: RetentionPolicy } | { due: false; nextDueAt: Date }>;
  finishRun(id: string, patch: FinishPatch): Promise<void>;
  listRuns(limit: number): Promise<BackupRun[]>;
  saveTargetCounts(id: string, target: Record<string, number>): Promise<void>;
};

// runbook.ts
export function backupRunbook(run: BackupRun, opts: { projectRef: string }): string;
```

## 5. Tareas

### T01 — Esquema, catálogo y servicio de configuración

**Ficheros:** `supabase/migrations/0044_backups.sql` · `packages/core/src/settings/catalog.ts` (categoría
`backups`, `instance.maintenance_mode`) · `packages/core/src/backups/{types,schedule,retention,service}.ts`
+ tests · `packages/db-tests/src/rls/backups.test.ts`

**Consume:** nada. **Produce:** las firmas de §4 y las claves de settings de la spec §7.

1. **RED** — `packages/db-tests/src/settings/catalog.test.ts` debe fallar al comparar catálogo y
   semilla: escribe el caso de las seis claves `backups.*` y `instance.maintenance_mode`.
2. **RED** — `packages/core/src/backups/schedule.test.ts` con cinco casos fijos: horario dentro de
   la hora ya cubierta (`false`), pasada la hora (`true`), diario antes y después de `hour` en
   `Europe/Madrid`, y el día del cambio de hora (DST) sin duplicar ni saltar el run.
3. **RED** — `retention.test.ts`: `standard` produce exactamente
   `['--keep-hourly','24','--keep-daily','7','--keep-weekly','4','--keep-monthly','12']`; `last-n`
   produce `['--keep-last','5']`; `short` no incluye `--keep-monthly`.
4. Ejecuta `pnpm --filter @027apps/core test` y `pnpm --filter db-tests test`; confirma el fallo.
5. **GREEN** — migración `0044` (tabla y semillas), claves del catálogo con zod y la coherencia
   `last-n` ⇒ `keep_last` obligatorio, y las cuatro funciones puras/servicio.
6. RLS: `backups.test.ts` prueba que un administrador lee y que un miembro no; que el insert directo
   por PostgREST falla.
7. `pnpm lint && pnpm tsc && pnpm --filter @027apps/core test && pnpm --filter db-tests test`.

**Hecho cuando:** el catálogo y la semilla coinciden, el test de RLS pasa y las funciones puras
cubren los cinco casos del paso 2.

---

### T02 — Modo mantenimiento

**Ficheros:** `packages/core/src/api/door.ts` · `packages/core/src/api/door.test.ts` ·
`apps/admin/src/app/(panel)/panel/settings/[section]/page.tsx` (indicador) · claves ya creadas en T01

**Consume:** `instance.maintenance_mode` (T01). **Produce:** `503 { code: 'maintenance' }`.

1. **RED** — en `door.test.ts`: con mantenimiento activo, `POST /api/v1/...` responde `503` con
   `code: 'maintenance'`; `GET` responde normal; `POST /api/v1/maintenance/backup` **no** se bloquea
   (no pasa por el door); `POST /auth` tampoco.
2. **GREEN** — en `withDoor`, junto a la comprobación de métodos de línea 267, lee el ajuste una vez
   por request, y para métodos no seguros (salvo las rutas exentas) corta antes del handler.
3. El panel muestra una banda superior cuando está activo y solo `super_admin` puede cambiarlo
   (el catálogo ya lo marca `superAdminOnly`).
4. `pnpm --filter @027apps/core test && pnpm --filter admin test`.

**Hecho cuando:** los cuatro casos del paso 1 pasan y no hay ninguna ruta de escritura que se salte
la comprobación.

---

### T03 — Tick, claim y ejecución programada

**Ficheros:** `apps/admin/src/app/api/v1/maintenance/backup/route.ts` ·
`.../backups/[id]/route.ts` · `packages/core/src/backups/service.ts` ·
`.github/workflows/backup.yml` · `scripts/backup/backup.sh`

**Consume:** `claimDueRun`, `finishRun`, `retentionArgs` (T01). **Produce:** el ciclo de la spec §5.

1. **RED** — `service.test.ts`: dos claims dentro de la misma hora devuelven `due:true` y
   `due:false`; un run `running` de hace 40 min se marca `failed` y el claim prosigue; un run
   terminado no se reclama dos veces. El índice parcial de la migración es lo que lo garantiza.
2. **GREEN** — `claimDueRun` en una transacción; `GET /api/v1/maintenance/backup` con comparación de
   secreto en tiempo constante, copiando `sameToken` de `module-jobs`; `POST .../backups/{id}` con
   `404`/`409`.
3. Workflow: cron `*/15 * * * *`; paso *¿toca?* que llama al endpoint de staging y producción con
   los secretos existentes (`MODULE_JOBS_URL_*`, `CRON_SECRET_*`); si `due:false`, termina en
   segundos; si `due:true`, exporta `KEEP_*`/`KEEP_LAST` desde la respuesta y ejecuta `backup.sh`;
   `schema_version` con
   `psql "$SUPABASE_DB_URL" -Atc "select max(version::bigint) from supabase_migrations.schema_migrations"`;
   reporta al final con `if: always()` y `--data '{"status":"failed"}'` cuando toque.
4. `backup.sh` acepta `KEEP_HOURLY|KEEP_DAILY|KEEP_WEEKLY|KEEP_MONTHLY|KEEP_LAST`; sin ninguna,
   conserva la política actual (R12: el script sigue sirviendo a mano).
5. Prueba real en staging: lanza el workflow a mano y comprueba en la BD que la fila pasa de
   `running` a `success` con `snapshot_id`, `size_bytes` y `schema_version`.

**Hecho cuando:** un tick sin trabajo tarda segundos, un tick con trabajo deja la fila completa, y
un run colgado no bloquea los siguientes.

---

### T04 — Panel: estado, historial y acciones

**Ficheros:** `apps/admin/src/app/(panel)/panel/backups/{page.tsx,actions.ts,loading.tsx,page.test.tsx}` ·
`apps/admin/src/lib/backups.ts` · `apps/admin/src/lib/github-dispatch.ts` + test ·
`apps/admin/src/components/panel-nav.tsx` · `apps/admin/src/app/api/v1/backups/route.ts` y `run/` ·
`packages/i18n/src/dictionary.ts` (9 idiomas)

**Consume:** `listRuns` (T01), `finishRun`/`claimDueRun` (T03). **Produce:** historial y disparos.

1. **RED** — `github-dispatch.test.ts`: sin `GITHUB_DISPATCH_TOKEN` responde error tipado
   `not_configured` (no 500); un 401/422 de GitHub se traduce a `dispatch_failed` sin filtrar el
   token; la URL construida es `https://api.github.com/repos/rferic/027apps/actions/workflows/<file>/dispatches`.
2. **GREEN** — `dispatchWorkflow(file: WorkflowFile, inputs?: Record<string, string>): Promise<Result>`
   con `fetch`, `Authorization: Bearer`, `Accept: application/vnd.github+json` y tiempo máximo 10 s.
3. `POST /api/v1/backups/run`: crea el claim `manual` con `requested_by`, dispara `backup.yml` y
   responde `202`; si hay otro en curso, `409` sin crear fila ni disparar.
4. Página: cabecera (último backup, último simulacro, espacio, mantenimiento), acciones, tabla con
   versión de esquema y autor. Estado vacío con el comando del runbook.
5. Textos por `t("English text", messages)`; añade las claves nuevas a los nueve diccionarios y pasa
   `pnpm i18n:check`.
6. `pnpm --filter admin test && pnpm --filter admin build`.

**Hecho cuando:** la página se ve con datos reales de staging, *Backup ahora* dispara y el `409` se
muestra como aviso, no como error crudo.

---

### T05 — Simulacro programado y desde el panel

**Ficheros:** `.github/workflows/restore-drill.yml` · `apps/admin/src/app/api/v1/backups/drill/route.ts` ·
`apps/admin/src/lib/backups.ts` · `packages/core/src/backups/service.ts` (`saveTargetCounts`)

**Consume:** `dispatchWorkflow` (T04), `finishRun` (T03). **Produce:** edad del último simulacro.

1. **RED** — `service.test.ts`: un run `drill` con `finished_at` de hace 91 días con
   `backups.drill_stale_days=90` se marca `stale`; con 89, no. Un simulacro `failed` no cuenta como
   último correcto.
2. **GREEN** — `schedule: '0 5 1 1,4,7,10 *'` (trimestral, 1 de enero/abril/julio/octubre); paso
   final que reporta al endpoint con `if: always()`, usando `APP_URL_STAGING|PRODUCTION` y los
   `CRON_SECRET_*` existentes.
3. `POST /api/v1/backups/drill` dispara con `snapshot` validado (`latest` o id hexadecimal).
4. Badge rojo en la cabecera cuando `stale`, con la fecha del último correcto.

**Hecho cuando:** el workflow programado deja una fila `drill` visible y el badge cambia al cruzar
el umbral (probado con una fila antigua insertada a mano en local).

---

### T06 — Restaurar a un destino no productivo

**Ficheros:** `apps/admin/src/app/api/v1/backups/restore/route.ts` ·
`apps/admin/src/app/api/v1/maintenance/backups/[id]/target/route.ts` ·
`.github/workflows/restore-target.yml` · `apps/admin/src/app/(panel)/panel/backups/actions.ts`

**Consume:** `claimDueRun` con `trigger:'restore'`, `saveTargetCounts`. **Produce:** diff por tabla.

1. **RED** — `restore` rechaza `400` una `target_url` cuya URL normalizada (host + base de datos)
   coincide con `SUPABASE_DB_URL`; acepta otra; el test no debe imprimir la URL.
2. **RED** — la URL se guarda cifrada con el puerto de `crypto` y `GET .../target` la devuelve **una
   vez** y deja la columna a `null`; una segunda llamada da `404`.
3. **GREEN** — `restore-target.yml` con `workflow_dispatch` (`snapshot`, `run_id`), pide la URL al
   endpoint, ejecuta `restore.sh --target … --snapshot … --schema public`, cuenta
   `select relname, n_live_tup from pg_stat_user_tables` en el destino y reporta
   `{status, target_counts}`.
4. El servicio compara `target_counts` con los recuentos vivos de `public` y guarda `source_counts`;
   la página muestra la tabla con la diferencia y marca en rojo las que difieren más de un 5 %.
5. La UI exige escribir el id del snapshot para confirmar y ofrece activar mantenimiento antes.

**Hecho cuando:** una restauración a staging deja el diff visible y la URL no aparece en logs ni en
la respuesta de la API.

---

### T07 — Runbook, segunda copia y documentación

**Ficheros:** `packages/core/src/backups/runbook.ts` + test ·
`apps/admin/src/app/api/v1/backups/[id]/runbook/route.ts` · `.github/workflows/backup.yml` (copia
semanal) · `docs/infrastructure.md` · `docs/flows/cicd.md`

**Consume:** `BackupRun`. **Produce:** markdown y 3-2-1.

1. **RED** — `runbook.test.ts`: el markdown contiene el id de snapshot elegido, el comando
   `scripts/backup/restore.sh --snapshot <id> --target <NEW_PROJECT_URL> --schema all` y **no**
   contiene `postgres://` ni ninguna variable de entorno con valor.
2. **GREEN** — `backupRunbook` desde plantilla; `GET /api/v1/backups/{id}/runbook` con
   `content-type: text/markdown`; botón *Runbook* que copia al portapapeles.
3. **Segunda copia:** `restic copy --repo2 "$RESTIC_REPOSITORY_2"` los domingos, tras el backup,
   con `AWS_ACCESS_KEY_ID_2`/`AWS_SECRET_ACCESS_KEY_2` y `RESTIC_PASSWORD_2`; si faltan, aviso y no
   falla el backup principal.
4. `docs/infrastructure.md`: §4 con la tabla de retención y la frecuencia; §5 con el runbook generado
   y la conmutación blue/green; §8 sin el riesgo aceptado "pierdo el bucket". `docs/flows/cicd.md`:
   los cuatro workflows y los secretos nuevos.
5. Verificación real en staging: backup manual, simulacro, prueba de credenciales y restauración a
   un destino; pega la salida en el fichero de tarea.

**Hecho cuando:** el runbook generado se puede pegar en una terminal y funciona, y
`restic snapshots --repo2` lista la copia semanal.

## 6. Puertas del sprint

- [ ] T01–T07 en `test`.
- [ ] Auditoría de seguridad (infra: permisos mínimos, PAT acotado, URL de destino cifrada y efímera).
- [ ] Aceptación del propietario en staging.
- [ ] Un PR por sprint contra `staging`, con orden explícita de merge.

## 7. Riesgos del plan

| Riesgo | Señal temprana | Respuesta |
|---|---|---|
| Conflicto con `sprint-19` en `packages/i18n` y `openapi/registry.ts` | El merge de `staging` choca en esos ficheros | Se resuelve a favor de `staging` y se re-ejecuta `pnpm i18n:check` |
| El PAT caduca y el panel deja de disparar | *Probar credenciales* devuelve `dispatch_failed` | El backup programado no depende del PAT; se rota el PAT |
| El claim se cuelga y bloquea backups | `backup_runs` con `running` de más de 30 min | El claim los marca `failed` y prosigue (T03) |
| Restaurar en producción por error | La URL coincide con producción | `400` antes de disparar (T06), más el mantenimiento |
