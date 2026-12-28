# Flujo CI/CD de extremo a extremo

Definición completa del flujo de integración y entrega de 027Apps. Se define entero y se implementa por partes: lo que aún no está implementado se marca como tal.

| Pieza | Estado |
|---|---|
| Gates de CI (`admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs`) | Implementado (`.github/workflows/ci.yml`) |
| Release firmado de Android en tag `v*` | Activo: Environment `release` con los secrets del keystore y releases firmadas publicadas (p. ej. `v0.27.38`, `027apps-v0.27.38.apk`) (ver [Puerta de usuario (ejecutada)](#puerta-de-usuario-ejecutada)) |
| Keep-alive diario | Activo (`.github/workflows/keep-alive.yml`) con `PROD_URL`; `workflow_dispatch` en verde el 2026-11-10 |
| `commitlint` | Implementado (`.github/workflows/ci.yml`, config `.commitlintrc.json`); valida el título del PR |
| Deploy Vercel (preview, `staging` y producción) | Activo: preview por PR, `staging` en el alias de rama protegido y producción en `027apps.ericrf.com` (ver [Despliegues](#despliegues) y [ADR 0010](../adr/0010-entornos-y-ramas.md)) |
| Migraciones Supabase | Activo (`.github/workflows/migrations.yml`): Environments `staging` y `production` con sus secrets (ver [Migraciones Supabase](#migraciones-supabase)) |
| Backup diario de la BD | Activo (`.github/workflows/backup.yml`) contra Backblaze B2 (bucket `027apps-backups-ericrf`, `us-east-005`); primer snapshot y simulacro de restauración verificados el 2026-11-10 (ver [Backups](#backups)) |

## Principios

1. Todo lo que entra a `staging` o `main` pasa gates mecánicos (no hay revisión manual que sustituya a un check).
2. Cada PR tiene un preview desplegable.
3. **Nada llega a `main` sin pasar por `staging`.** `staging` se despliega solo desde `staging` en verde y producción solo desde `main` en verde ([`git.md`](git.md#1-ramas-y-entornos)).
4. Los secretos viven únicamente en GitHub Secrets / Vercel / el gestor de contraseñas del usuario; nunca en git.
5. Un fork sin secretos ejecuta solo los gates locales y omite (sin fallar) deploy, migraciones y keep-alive ([Migraciones Supabase](#migraciones-supabase)).
6. El rollback de código es siempre un `git revert` (en `main`, o en `staging` si el fallo es solo de staging); el de migraciones, una migración nueva hacia delante.

## Triggers

| Workflow | Trigger | Qué ejecuta |
|---|---|---|
| `ci.yml` | `pull_request` (`opened`, `synchronize`, `reopened`, `edited`; cualquier rama destino) | `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs` |
| `ci.yml` | `push` a `staging` y a `main` | los mismos checks sobre el commit mergeado (`commitlint` solo corre en `pull_request`). Repo público: minutos de Actions sin coste |
| `ci.yml` | `push` de tag `v*` | los mismos checks + job `release` |
| `migrations.yml` | `push` a `staging` o `main` que toque `supabase/migrations/**`, y `workflow_dispatch` | `staging` → `027apps-dev` sin aprobación; `main` → `027apps-prod` tras la aprobación del *required reviewer* del Environment `production`; se omite sin `SUPABASE_ACCESS_TOKEN` |
| `keep-alive.yml` | `schedule` diario (06:17 UTC) y `workflow_dispatch` | ping a producción si existe `PROD_URL` |
| `backup.yml` | `schedule` cada 15 min y `workflow_dispatch` | pide a `/api/v1/maintenance/backup` si toca; si toca, reclama el run, hace el dump cifrado a restic con la retención del panel y reporta en `backup_runs`. Sin `BACKUP_URL_PRODUCTION` conserva el comportamiento antiguo (diario, 7/4/12) |
| `restore-target.yml` | `workflow_dispatch` | restaura un snapshot en la base destino que indica el panel: lee la URL cifrada una vez, restaura, cuenta filas por tabla y reporta el diff |
| `restore-drill.yml` | `schedule` trimestral (1 ene/abr/jul/oct, 05:00) y `workflow_dispatch` | reclama una fila `drill`, restaura el snapshot en un Postgres 17 desechable, verifica tablas/ajustes, publica el resultado en el summary y lo reporta a `backup_runs` |
| *(Dependabot)* | `.github/dependabot.yml`: semanal, agrupado (npm, actions, gradle), `target-branch: staging` y **sin auto-merge** | PRs de dependencias contra `staging`, nunca contra `main`; una security update no espera a la semana |
| Vercel (app externa) | PR → preview; `staging` → alias de rama protegido (`027apps-git-staging-eric-rf.vercel.app`, plan B); `main` → `027apps.ericrf.com` | deploy de `apps/admin` |

`ci.yml` usa `concurrency` por ref: un push nuevo a un PR cancela la ejecución anterior; en `staging`, `main` y tags nunca se cancela.

## Gates (jobs de `ci.yml`)

Todos corren en `ubuntu-24.04` (imagen fijada explícitamente) con permisos `contents: read` (solo `release` sube a `contents: write`). La etiqueta `ubuntu-latest` está migrando a Ubuntu 26.04 en una ventana rodante (19-oct → 19-nov-2026), así que se fija la imagen para que una misma ejecución no dependa del día. La migración a `ubuntu-26.04` es un cambio aparte, con su propia validación.

| Job | Pasos | Quién lo ejecuta | Qué verifica |
|---|---|---|---|
| `admin` | checkout → pnpm (versión de `packageManager`) → Node 22 con caché → `pnpm install --frozen-lockfile` → `lint` → `tsc` → `pnpm test (todos los paquetes excepto `db-tests`)` (todos los paquetes del workspace; un test rojo en cualquiera hace fallar el job) → `i18n:check` → `check:landing` → `build` → `check:openapi` (documento al día + paridad `route.ts` ↔ registro) → `check:traceability` → `check:docs-links` → `test:guardrails` | GitHub Actions | El lockfile está sincronizado; ESLint, tipos (`next typegen && tsc --noEmit`), vitest de todos los paquetes, `next build`, i18n, landing, OpenAPI, la trazabilidad requisito → test, los enlaces/jobs de la documentación activa y los tests negativos de los guards pasan. Sin env vars de Supabase: `/api/health` responde 503 `degraded`, es lo esperado y el job **no** debe tener secrets para "arreglarlo". |
| `android` | checkout → JDK 17 (temurin) → Android SDK con licencias aceptadas (`android-actions/setup-android`; AGP descarga la plataforma 37) → `gradle/actions/setup-gradle` (caché; `apps/android/gradle.properties` sube el heap del daemon a 3 GB porque D8 se quedaba sin memoria con el valor por defecto en los runners) → `./gradlew :app:testDebugUnitTest :app:assembleDebug` → sube el artifact `apk-debug` | GitHub Actions | Tests unitarios pasan, el APK debug se genera y queda descargable 90 días (retención por defecto) para probar el PR en un dispositivo. |
| `supabase` | checkout → pnpm → Node 22 con caché → `supabase/setup-cli` (fijado por SHA) → `supabase start` (arranca el stack local y aplica las migraciones) → `pnpm --filter db-tests test` con `SUPABASE_DB_URL` apuntando a `127.0.0.1:54322` → arranca el panel contra el stack → **`bash scripts/verify-local.sh http://127.0.0.1:3003`** → flujos de invitación (`qa-invitations.sh`) y navegador (Playwright) | GitHub Actions | Las migraciones se aplican limpias sobre el stack local, la suite de aislamiento RLS pasa al 100 % y la verificación previa a la entrega (`verify-local.sh`: módulos instalados enteros, páginas del panel, API con sesión, camino feliz de Finanzas y páginas públicas) también. No usa el proyecto cloud ni secretos; la guarda de `pg.ts` rechaza cualquier URL que no sea local. |
| `guard-secrets` | checkout → `bash scripts/check-secrets.sh` (el mismo script que `pnpm check:secrets`, con tests negativos en `scripts/__tests__/guardrails.test.mjs`): falla si git rastrea `.env*` (salvo `*.example`), `*.jks`/`*.keystore`/`*.p12`/`*.pem`/`*.key`/`*.p8`, `google-services.json`, o si el árbol contiene valores con forma de secreto (`sbp_…`, `sb_secret_…`, cualquier JWT —las claves anon/service de Supabase lo son—, `SERVICE_ROLE_KEY=<valor>`, bloques `-----BEGIN … PRIVATE KEY-----`, claves de máquina `027_svc_…`/`027_usr_…`, `SETTINGS_ENCRYPTION_KEY=<valor>`, `PROVIDER_TOKEN_KEY=<valor>` y `VAPID_PRIVATE_KEY=<valor>`) | GitHub Actions | Ningún secreto ni keystore se ha colado en git. Solo imprime **nombres de archivo**, nunca el contenido que coincide. Los patrones usan clases de caracteres que impiden que coincidan con su propio texto en `ci.yml`, así que no hace falta excluir el directorio de workflows. |
| `commitlint` | checkout → Node 22 → `commitlint` (versiones fijadas, vía `npx`) sobre el título del PR, pasado por variable de entorno | GitHub Actions | El título del PR cumple Conventional Commits (`feat`, `fix`, `docs`, `chore`, `ci`, `refactor`, `test`, `perf`, `build`). Solo corre en `pull_request`; en push/tag se omite. Como el squash merge usa el título como mensaje del commit en `staging`, validar el título es validar el commit. Renombrar el PR (`edited`) relanza el CI y el `concurrency` cancela la ejecución anterior. |
| `ai-docs` | checkout → Node 22 → `node scripts/check-ai-docs.mjs` → `node scripts/check-traceability.mjs` → `node scripts/check-docs-links.mjs` → `node --test scripts/__tests__/*.test.mjs` | GitHub Actions | La versión del manifest coincide entre `docs/ai/manifest.schema.json` y `docs/ai/module-system.md`; `AGENTS.md`, `CLAUDE.md`, `.opencode`, `.claude` y `.agents` apuntan a la fuente canónica; la spec viva está trazada a tests existentes; los enlaces, rutas, jobs y scripts citados en la documentación activa existen; y los tests negativos de los guards (secretos, BD destructiva, docs de IA, trazabilidad, docs-links, planner) pasan. Sin secretos. |
| `release` | solo en tag `v*`, y solo si el commit etiquetado es ancestro de `origin/main` (`git merge-base --is-ancestor "$GITHUB_SHA" origin/main`, con `fetch-depth: 0`; si no, el job falla antes de tocar secrets); corre en el Environment `release`; ver [Distribución Android](#distribución-android-y-actualizaciones) | GitHub Actions | APK firmado y publicado. |

Los checks `admin`, `android`, `supabase`, `guard-secrets`, `commitlint` y `ai-docs` son los que se marcarán como requeridos en la protección de `staging` y de `main` (junto con el check de Vercel).

### Guardrails locales y planner de validación

- **Hooks**: `.githooks/pre-commit` y `.githooks/pre-push` se instalan una vez por checkout con
  `pnpm hooks:install` (`git config core.hooksPath .githooks`). `pre-commit` ejecuta solo los checks
  baratos aplicables a lo preparado (`secrets`, `destructive-db`, `docs:links`, `traceability`,
  `ai:docs`…); `pre-push` ejecuta los del tier push aplicables al diff contra `origin/staging`
  (lint/tsc/tests de los paquetes tocados, `i18n:check`, `landing`, `openapi`, `android:changelog`…).
  Nunca bloquean por checks de áreas que no se tocaron; lo pesado (build de admin, Android,
  `db-tests`) queda para CI. Ver [`pre-delivery-verification.md`](pre-delivery-verification.md).
- **Planner**: `pnpm validation:plan [--base origin/staging] [--files ...] [--tier commit|push]`
  mapea los ficheros tocados a los checks obligatorios; `--run` los ejecuta, `--evidence <fichero>`
  guarda el resultado y `--verify <fichero>` falla si falta evidencia de algún check requerido o si
  alguno no pasó. Lo usan los hooks y la verificación previa; los tests propios del planner están en
  `scripts/__tests__/guardrails.test.mjs`.
- **Baseline verde**: el job `admin` ejecuta los tests de todos los paquetes del workspace (excepto
  `db-tests`, que necesita el stack y corre en `supabase`); cualquier test rojo, preexistente o
  nuevo, hace fallar el CI. Los dos tests preexistentes que fallaban en `packages/finances`
  (`movements.test.ts`, `movements-bulk.test.ts`) quedaron corregidos en `3b9e3a95`; no hay tests
  cuarentenados.

## Secretos

| Secret | Dónde | Uso | Si falta |
|---|---|---|---|
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | GitHub Secrets (Environment `release`) | Firma del APK de release (solo job `release`) | En un fork el release se omite con aviso; en el repo original el job `release` **falla** (un tag sin firmar no debe pasar desapercibido) |
| `PROD_URL` | GitHub Secrets | URL base de producción para el keep-alive | El ping se omite (paso con `if`, job en verde) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Vercel (Preview y Production) | Runtime de `apps/admin` | `/api/health` devuelve 503 `degraded` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Vercel (Preview para staging y Production para producción) | Cliente OAuth web de Google Calendar para Dates (el ID en claro; el secret como *sensitive*); tienen prioridad sobre Panel → Settings → Integrations | La integración queda `configured: false` y la PWA muestra que no está disponible; redirect URIs exactas en `packages/dates/docs/settings.md` |
| `SUPABASE_ACCESS_TOKEN` | GitHub Secrets **de Environment**: `staging` (para `027apps-dev`) y `production` (para `027apps-prod`), nunca a nivel de repositorio | `migrations.yml`: `supabase link` y `db push` | El job se omite sin fallar |
| `SUPABASE_DB_PASSWORD` (**necesario**) | GitHub Secrets de Environment: `staging` = contraseña de `027apps-dev`; `production` = contraseña de `027apps-prod` | `migrations.yml`: `db push` conecta con la contraseña; el token de acceso **no** la sustituye (verificado 2026-11-09: sin ella el CLI se queda esperando el prompt) | El job no puede completar `db push` |
| `SUPABASE_PROJECT_REF` | GitHub **Variable** del Environment `production` (no es secreto) | `migrations.yml`: ref de `027apps-prod` (se crea en la tarea 06). El de `027apps-dev` está fijo en el workflow | Sin él, el job de producción se omite (nunca cae al ref de dev) |
| `SUPABASE_DB_URL` | GitHub Secrets | Backup: conexión a Postgres (session pooler, puerto 5432) | Todos los pasos del backup se omiten (job en verde) |
| `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` | GitHub Secrets | Backup: repositorio restic y su clave de cifrado | Todos los pasos del backup se omiten |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | GitHub Secrets | Backup: token S3 con alcance a un bucket | Todos los pasos del backup se omiten |
| `HEALTHCHECK_URL` | GitHub Secrets | Backup: ping de éxito/fallo (healthchecks.io) | Sin ping externo; queda el email de fallo de GitHub |
| `BACKUP_S3_REGION` | GitHub Variables | Backup: región de firma S3 (`auto` en R2) | Valor por defecto `auto` |

Reglas de manejo de secretos:

- GitHub no permite leer `secrets.*` en un `if:`. El patrón es pasar el secret a `env` y condicionar con `if: env.X != ''` (o comprobarlo en un paso y exponer un output). Así los pasos dependientes se **omiten** en lugar de fallar con el valor vacío.
- Los secrets se inyectan por paso (no a nivel de workflow) y solo en los pasos que los necesitan, para que las acciones de terceros no los vean.
- Nunca se hace `echo` de un secret ni se interpola `${{ secrets.* }}` dentro de un script `run:`; siempre vía variable de entorno.
- No se usa `pull_request_target`: el código de un PR (incluidos los forks) nunca se ejecuta con secrets. Los PR de forks no reciben secrets y el release solo se dispara por tag en el repo.
- `permissions` mínimos por workflow/job.

## Despliegues

**Quién despliega:** Vercel (integración Git), no GitHub Actions. **Qué lo verifica:** el check de Vercel en el PR y, en producción, el keep-alive.

> **Modelo de entornos** ([ADR 0010](../adr/0010-entornos-y-ramas.md)): dos ramas desplegables con deploy automático al mergear. Sustituye a la rama placeholder `production` y a la pausa por falta de Core (2026-10-25); el Core ya existe. La [puerta de usuario](#puerta-de-usuario-ejecutada) ya está ejecutada.

| Rama | Vercel | Dominio | Supabase |
|---|---|---|---|
| `sprint/*`, `fix/*` (PR) | Preview | URL del deployment | `027apps-dev` |
| `staging` | Preview con las variables de Preview heredadas (sin override por rama) | alias `027apps-git-staging-eric-rf.vercel.app` (protegido, plan B) | `027apps-dev` |
| `main` | Production | `027apps.ericrf.com` | `027apps-prod` |

1. PR abierto/actualizado → Vercel despliega un **preview** de `apps/admin` y comenta la URL en el PR.
2. Merge a `staging` (con la protección de la tarea 02 activa, solo posible con los checks requeridos en verde) → Vercel despliega **staging** y se aplican las migraciones a `027apps-dev`.
3. Merge a `main` (PR `staging → main`, con checks en verde y aprobación) → Vercel despliega **producción**; las migraciones a `027apps-prod` esperan la aprobación del *required reviewer*. **Antes del merge, clasificar el impacto en la base de datos y, si toca, un `Backup` de producción en verde** ([release.md](release.md#backup-antes-de-producción-cuándo)).
4. Un push directo a una rama que no sea `staging` o `main` y sin PR no despliega ni staging ni producción.
5. `staging` está protegido por Vercel (*Standard Protection*, decisión 2026-11-09): lo prueba el propietario, y los agentes usan *Protection Bypass for Automation*. La **app Android de desarrollo** también puede entrar: el build debug envía la cabecera `x-vercel-protection-bypass` cuando se compila con el secreto, y solo hacia hosts `*.vercel.app` (nunca a producción ni a una instancia ajena):

   ```bash
   cd apps/android
   ./gradlew :app:assembleDebug -PvercelProtectionBypass=<secreto>
   ```

   El secreto se genera en Vercel → Project → Settings → Deployment Protection → *Protection Bypass for Automation*. No se versiona: el valor va por propiedad de Gradle o `VERCEL_PROTECTION_BYPASS` en el entorno. Un release nunca lo incluye (`BuildConfig.DEBUG`). Producción (`027apps.ericrf.com`) es pública.

### Trabajos de módulo (cron)

Vercel **Hobby rechaza cualquier cron que corra más de una vez al día** (`Hobby accounts are limited to daily cron jobs`), y un `crons` inválido en `vercel.json` hace fallar *todo* el deployment: no es un job rojo, es el preview entero en `Error`. Por eso `apps/admin/vercel.json` ya no declara crons.

El disparador vive en `.github/workflows/module-jobs.yml`: pide un tick cada **5 minutos** a `/api/v1/maintenance/module-jobs` con `Authorization: Bearer $CRON_SECRET`, pero GitHub solo cumple una fracción de esa cadencia (medido el 2026-12-04: **53 ticks en 18 días**, no 5.184). Por eso el endpoint evalúa la **ventana máxima** de `lookback_minutes` (tope 30 minutos): un tick que llega a las 12:25 sigue reclamando el slot de las 12:05, y la reclamación por minuto (`module_job_runs`) impide que un slot se ejecute dos veces. Si la ventana fuese de 5 minutos, el trabajo horario no se ejecutaría casi nunca. La consecuencia práctica es que la puntualidad no está garantizada: `job_due` tiene además el barrido de la ruta de lectura como red de seguridad.

NotNow añade `job_due` con `*/5 * * * *` (planificaciones y vencimientos con hora) además del `job_hourly` de siempre; la cadencia no cambia. Un trabajo que avisa devuelve `notices` y el despachador los encola; el tick publica lo pendiente al terminar (`afterWrite`), así que el push sale en el mismo tick sin esperar a que alguien abra la app.

La misma ruta ejecuta la sincronización de Google Calendar de Dates (owner
decision 232, opt-in por evento en 1.6.0): resuelve el cliente OAuth desde las
variables de entorno `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (con
prioridad) y, si no están, desde los ajustes `integrations.google_client_id` /
`integrations.google_client_secret` (un par incompleto queda como no
configurado y se reporta en health como `google_oauth_client_partial`), reclama
cada conexión con
`dates_google_credentials.claimed_at` (ventana de 15 minutos), importa los
cambios incrementales con `syncToken` del calendario predeterminado y solo
envía los eventos que cada usuario ha seleccionado explícitamente
(`dates_google_event_selections`) a su calendario elegido; registra
`last_sync_at`/`last_error`; sin cliente OAuth configurado es un no-op y un
fallo de una conexión nunca rompe el tick. Como máximo reclama 5 conexiones
por tick (y 100 escrituras por conexión), con `maxDuration = 60` en la ruta y
`--max-time 60` en el workflow. La respuesta incluye `google_sync` con el
recuento.

Por la misma razón (ticks separados horas, a veces media jornada) `job_remind`
de Dates tolera hasta **24 horas** de retraso en un recordatorio: el primer
tick del día todavía lo entrega y solo lo que llega con más de un día de
retraso se marca `skipped`/`late` (Dates 1.7.0). Declarar el recordatorio `late`
a la primera hora perdida descartaba casi todos los avisos en staging.

El **outbox de eventos no espera a este tick**: el door publica lo pendiente al terminar
cualquier escritura correcta (`afterWrite`), así que realtime y push salen en el mismo
segundo de la acción. El job `outbox.publish` sigue existiendo para reintentos, eventos
fallidos y limpieza.

La configuración son **variables** para las URLs (`vars.MODULE_JOBS_URL_STAGING`, `vars.MODULE_JOBS_URL_PRODUCTION`) y **secretos** para los tokens (`CRON_SECRET_STAGING`, `CRON_SECRET_PRODUCTION`). La URL es pública y no se guarda como secreto; leerla de `secrets` fue el fallo que mantuvo el cron en verde y sin disparar ni una petición hasta el 2026-12-04. Si falta cualquiera de las dos piezas, el paso se salta y el workflow emite un `::warning::` en vez de fingir salud. Staging está tras **Vercel Authentication**: sin el secreto `VERCEL_BYPASS_STAGING` (`x-vercel-protection-bypass`) el tick recibe un `302` al login y el run falla en vez de pasar desapercibido. Los workflows programados solo se ejecutan desde la rama por defecto, así que el tick empieza a funcionar cuando el fichero está en `main`; en staging se puede lanzar a mano con `workflow_dispatch` o un `curl` puntual.

### Backup gobernado

`backup.yml` ya no decide por sí solo: llama con `Authorization: Bearer $CRON_SECRET_PRODUCTION` a
`vars.BACKUP_URL_PRODUCTION` (`https://<instancia>/api/v1/maintenance/backup`). Los tres workflows de backup **solo corren desde `main`**: un tick o un disparo desde otra rama falla antes de leer secretos, y el panel solo ofrece las acciones cuando `VERCEL_ENV=production`. En staging el panel es de solo lectura: los secretos de backup son de producción y un preview no debe respaldar ni restaurar producción. El guard de
restauración compara el *ref* de Supabase (`BACKUP_PROTECTED_REFS`), no solo el host, porque la base
tiene tres alias. El endpoint lee
`backups.*`, decide si toca (`isBackupDue`) y reclama el run en `public.backup_runs`; si no toca,
termina en segundos. Cuando toca, el workflow pasa los `KEEP_*` de la retención resuelta a
`scripts/backup/backup.sh` y, al acabar, reporta snapshot, tamaño, duración, versión de esquema y
error a `/api/v1/maintenance/backups/{id}`. Si la variable o el secreto faltan, el workflow ejecuta
el backup antiguo y no reporta: la recuperación manual no depende del panel (R12).

## App Links (invitaciones y migración en la app)

`GET /.well-known/assetlinks.json` verifica que los enlaces `https://<instancia>/invite/<token>` y
`https://<instancia>/migrate/<token>` los abre la app Android. El manifest de **release** declara
los dos `pathPrefix` en el mismo `intent-filter` con `autoVerify`; el de debug no verifica https y
usa el esquema propio (`zero27apps-dev://invite/…`, `zero27apps-dev://migrate/…`).

Se publica solo con huellas **públicas** del certificado: `ANDROID_APP_SHA256` en Vercel (lista
separada por comas, la del keystore de release y, si quieres probar en debug, la del keystore de
debug). Sin la variable responde `[]`, que significa «ningún enlace verificado», no un error. El
keystore y su contraseña nunca se publican.

Cómo obtener la huella (la imprime el propio release de CI, o el APK instalado):

```bash
# del APK firmado que publica el workflow `release`
apksigner verify --print-certs 027apps-v0.19.0.apk | grep SHA-256
# o del keystore, si lo tienes en local
keytool -list -v -keystore release.jks -alias <alias> | grep SHA256
```

Después: cargar el valor en Vercel (Production, y Preview si se prueba allí) y **redeploy**; el
JSON se lee en cada petición, pero un deployment en marcha no ve la variable nueva. Android cachea
la verificación: `adb shell pm verify-app-links --re-verify com.rferic.zero27apps` y
`pm get-app-links` muestran el estado real.

## Migraciones Supabase

Hay migraciones `0001`–`0019` en `supabase/migrations/`. Cada entorno aplica las suyas; el orden queda definido así:

1. **En local primero**: `supabase db reset` aplica todas las migraciones desde cero sobre el stack local y la suite de aislamiento RLS corre ahí (no necesita el proyecto cloud ni secretos). Una migración que no pasa en local no abre PR. El job `supabase` de CI reproduce esto en cada PR con `supabase start` + `pnpm --filter db-tests test`.
2. El PR con la migración tiene preview contra el proyecto Supabase de desarrollo (`027apps-dev`; nunca contra producción). El preview **no** aplica migraciones.
3. **Merge a `staging`** → Vercel despliega staging y un job aplica las migraciones a `027apps-dev` (sin aprobación: son datos de desarrollo).
4. **Merge a `main`** → Vercel despliega producción y un job aplica las migraciones a `027apps-prod`, protegido por el Environment `production` con *required reviewer* y *Deployment branches* limitado a `main` (obligatorio; *Prevent self-review* solo si hay un segundo revisor): **el propietario aprueba antes de tocar datos reales**. Antes de aplicar, el job verifica el nivel de migraciones (`supabase migration list --linked`).
5. **Jobs** (`.github/workflows/migrations.yml`, solo si cambia `supabase/migrations/**`): `migrate-dev` (rama `staging`, Environment `staging`, ref de `027apps-dev`) y `migrate-prod` (rama `main`, Environment `production`). Ambos hacen `supabase link`, `migration list --linked` y `db push --linked --yes` con el CLI fijado en la misma versión que el job `supabase`; el de producción añade `db push --dry-run` antes de aplicar. Se omiten sin fallar si falta `SUPABASE_ACCESS_TOKEN` (y, en producción, `SUPABASE_PROJECT_REF`), igual que el backup. Los secrets viven solo en los Environments, no en el repositorio, de modo que una rama de PR no puede leerlos. *Puertas de usuario, en este orden*: (1) crear los Environments `staging` (*Deployment branches* = `staging`, obligatorio: el token de Supabase es de cuenta, no de proyecto) y `production` (*required reviewer* y *Deployment branches* = `main`); (2) **solo después** cargar sus secrets y la variable. Un Environment que no existe se autocrea **sin reviewer**: cargar `SUPABASE_ACCESS_TOKEN` y `SUPABASE_PROJECT_REF` en `production` antes de protegerlo dejaría migrar producción sin aprobación. Un job rechazado, omitido o fallido no se reintenta solo (`paths` no se cumple en el merge siguiente sin migraciones): se relanza a mano con `workflow_dispatch` desde `staging` o `main`. Hasta entonces las migraciones se aplican **a mano** con `supabase link --project-ref <ref>` y `supabase db push`.
6. **Antes de una migración destructiva** (borra o transforma datos): verificar el nivel de migraciones y lanzar un backup manual (`workflow_dispatch` de `backup.yml`).
7. **Antes del keep-alive**: el keep-alive diario solo valida salud tras migrar; si la migración falla el job queda en rojo y el siguiente ping no enmascara el problema.
8. Las migraciones deben ser compatibles hacia atrás con la versión anterior del admin (expand → migrate → contract): el admin nuevo ya está desplegado cuando se aplica la migración y un rollback de código debe seguir funcionando.

### `db reset` es local y `db reset --remote` está prohibido

El CLI de Supabase **sí puede limpiar un proyecto remoto**: desde 2.x, `supabase db reset --remote[=<ref>]` borra el esquema del proyecto enlazado (o del que se nombre) y reaplica las migraciones. En local es la herramienta correcta; contra `027apps-prod` sería una pérdida de datos. Por eso:

- **La automatización no puede hacerlo.** `scripts/check-destructive-db.sh` (job `guard-secrets` de CI y `pnpm check:destructive-db`) falla si un workflow, un script o un `package.json` contiene `db reset` con `--remote`/`--linked`/`--db-url`, o `db push`/`db pull`/`migration up` con `--db-url`. Producción cambia solo con `migrations.yml` (`db push --linked`, Environment `production` con revisor).
- **La credencial no está en los portátiles.** La contraseña de `027apps-prod` y el `SUPABASE_ACCESS_TOKEN` viven en el Environment `production` (dos reglas de protección); en local no hay `~/.supabase/access-token` ni `SUPABASE_DB_URL` remoto en `.env.local`. El proyecto enlazado en un checkout es `027apps-dev`. Sin esas dos cosas, `--remote` no tiene con qué autenticarse.
- **La restauración pide permiso.** `scripts/backup/restore.sh` limpia el esquema destino: se niega a tocar un host que no sea loopback/LAN salvo `--yes`.
- **Si aun así pasara**, hay backup lógico diario (`backup.yml`, verde) y simulacro trimestral (`restore-drill.yml`); el runbook está en [`docs/infrastructure.md`](../infrastructure.md#4-backups).

Regla para cualquier persona o agente: **`supabase db reset` solo en local y avisando** (borra los datos de desarrollo); contra un proyecto enlazado, nunca.

## Backups

El backup **no** vive en Supabase: es un dump lógico diario, cifrado con restic y guardado
en un bucket S3-compatible de **otro proveedor**. Retención, cifrado y runbook de
recuperación: [`docs/infrastructure.md`](../infrastructure.md#4-backups).

- **Workflow**: `backup.yml` a las 03:42 UTC y `workflow_dispatch`; `permissions: {}` y
  `concurrency` para que dos ejecuciones no colisionen en el repositorio restic.
- **Scripts**: `scripts/backup/backup.sh` (CI y local) y `scripts/backup/restore.sh`
  (recuperación y simulacro). El mismo código funciona sin GitHub: es parte del modelo de
  amenaza.
- **Antes de cambios destructivos**: lanzar el backup a mano antes de mergear una migración
  que borre o transforme datos.
- **Orden con migraciones**: no hay dependencia técnica (corren a horas distintas); el
  backup diario refleja el estado del día anterior, no el de hace un minuto.
- **Verificación**: TOC (`pg_restore --list`) y `restic check` en cada ejecución, más un
  simulacro de restauración trimestral. Un backup sin simulacro no es una recuperación
  probada.

## Rollback

- **Código/admin:** `git revert <sha>` del commit (o PR) en `main` (o en `staging` si el fallo es solo de staging) → PR → mismos gates → Vercel despliega el estado anterior. Tras revertir en `main`, merge `main → staging`. Alternativa de emergencia (solo el propietario, reconciliando con el `git revert` el mismo día y antes de cualquier merge a `main`): promover en Vercel el deployment anterior (se reconcilia después con el `revert` en git, que sigue siendo la fuente de verdad).
- **Migraciones:** no se revierten con `git revert`; se corrige hacia delante con una migración nueva (por eso deben ser compatibles hacia atrás).
- **Android:** un release malo se corrige publicando un tag nuevo con `versionCode` mayor (Android no permite bajar de versión); el release defectuoso se marca como pre-release/borrador en GitHub.

## Degradación en forks

Un fork (o un PR desde un fork) no tiene secrets. Resultado esperado, sin fallos por falta de secrets:

| Pieza | Comportamiento en fork |
|---|---|
| `admin`, `android`, `supabase`, `guard-secrets`, `commitlint`, `ai-docs` | Se ejecutan completos (no necesitan secrets) |
| `release` | Con `github.event.repository.fork == true` y sin keystore: aviso `::notice::` y todos los pasos de build/publicación se omiten; el job termina en verde |
| `keep-alive` | Los workflows programados vienen deshabilitados en forks; si se lanza a mano, `PROD_URL` vacío omite el ping |
| Vercel | No está conectado en el fork: no hay deploy |
| Migraciones | `migrations.yml` se omite sin fallar: sin `SUPABASE_ACCESS_TOKEN` (los secrets viven en Environments que un fork no tiene) todos los pasos tras «Check configuration» se saltan |
| `backup` | Todos los pasos se omiten (sin `SUPABASE_DB_URL`); el job queda en verde |

Se puede comprobar leyendo las condiciones: ningún paso exige un secret sin una guarda previa y ninguna guarda convierte la ausencia de secret en un error salvo el caso del repo original en un tag (intencionado).

## Distribución Android y actualizaciones

La distribución familiar es **un enlace de descarga**: la página de GitHub Releases del repo (`https://github.com/rferic/027apps/releases/latest`). No hay Play Store.

### El keystore

- El APK de release se firma con un keystore propio. **El archivo vive solo en GitHub Secrets (base64)** y su **copia de seguridad en el gestor de contraseñas del usuario**; nunca en git (`.gitignore` + `guard-secrets`).
- `apps/android/app/build.gradle.kts` lee `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` del entorno y **solo firma cuando existen las cuatro** (no vacías). Sin ellas, `assembleRelease` produce `app-release-unsigned.apk`; con ellas decodifica el keystore a `app/build/signing/` (ignorado por git) y firma.
- **Si se pierde el keystore no habrá actualizaciones firmadas**: Android no instala una versión con otra clave sobre la existente; los usuarios tendrían que desinstalar y reinstalar perdiendo datos locales.

### Flujo "nueva versión"

| # | Paso | Quién | Qué lo verifica |
|---|---|---|---|
| 1 | Subir `versionCode` (obligatorio, debe ser mayor que el anterior) y `versionName` en `apps/android/app/build.gradle.kts`, mergear a `staging` y promocionar a `main` (PR `staging → main`) | Desarrollador, vía PR | Gates de CI |
| 2 | Crear y empujar el tag: `git tag vX.Y.Z && git push origin vX.Y.Z` (un tag con `-`, p. ej. `v0.1.0-sprint1`, se publica como pre-release) | Desarrollador | — |
| 3 | `ci.yml` corre `admin`, `android`, `guard-secrets` y `ai-docs` sobre el tag; `release` espera a los cuatro (`needs`) | GitHub Actions | Checks en verde |
| 4 | `release`: comprueba que el commit del tag es ancestro de `main` (falla si no) → comprueba que están los 4 secrets → `./gradlew :app:assembleRelease` firmado → `apksigner verify --print-certs` → `gh release create` con el APK `027apps-<tag>.apk` y notas autogeneradas | GitHub Actions | El job falla si el commit no está en `main`, si falta un secret, si la firma no verifica o si no se genera el APK |
| 5 | Los usuarios abren el enlace de Releases en su móvil, descargan la APK e instalan (la primera vez habilitan "instalar apps de orígenes desconocidos" para su navegador) | Usuarios | Android instala la actualización sobre la versión anterior solo si la clave de firma y el `applicationId` coinciden y `versionCode` es mayor |

La app **no** se actualiza sola: cada usuario instala la nueva APK manualmente desde el enlace. (Un aviso in-app de nueva versión queda fuera de esta definición.)

### Build de desarrollo pública

El botón «Descargar para Android» (vía `/download/android`, que sirve el APK sin salir de la web) descarga la última release estable firmada (`v*`), p. ej. `v0.27.38`. Las **pre-releases `dev-*`** siguen disponibles para builds de debug (`com.rferic.zero27apps.debug`, etiqueta «027Apps Dev») y solo se ofrecen cuando no hay una release estable con APK. Se etiquetan `dev-*`, no `v*`, para no disparar el job `release` (que exige un tag sobre `main` y el keystore).

### Verificación de extremo a extremo (tag → instalación)

1. Tag `vX.Y.Z` sobre `main` (la primera release firmada fue `v0.17.0`) → CI publica el Release con el APK firmado (`027apps-vX.Y.Z.apk`, p. ej. `027apps-v0.27.38.apk`).
2. Descargar el APK desde el enlace del Release.
3. `apksigner verify --print-certs` muestra el certificado propio (no el de debug).
4. Instalar en un dispositivo/emulador; la app abre y muestra "027Apps".

## Puerta de usuario (ejecutada)

Las puertas de setup ya están ejecutadas: el código que las consume está activo y no quedan pasos pendientes.

- **Rulesets**: `main-protection`, `protect-staging` y `tags-v-protection` activos (detalle en [`git.md` §5](git.md#5-protección-de-staging-y-main-puerta-de-usuario--admin)).
- **Environment `release`**: existe con los secrets del keystore (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), fijados el 2026-11-01.
- **Releases firmadas**: publicadas; la primera fue `v0.17.0` y la última de referencia, `v0.27.38` (`027apps-v0.27.38.apk`).

Los Environments `staging` y `production`, Vercel y los backups ya estaban activos (ver [Despliegues](#despliegues) y [Backups](#backups)). El detalle del keystore vive en [`apps/android/keystore/README.md`](../../apps/android/keystore/README.md).
