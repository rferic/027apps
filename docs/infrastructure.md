# Infraestructura

Inventario de servicios, secretos y operación de una instancia desplegada. Complementa
[`docs/flows/cicd.md`](flows/cicd.md) (CI/CD y despliegue),
[`docs/self-hosting.md`](self-hosting.md) (guía paso a paso para montar una instancia desde cero)
y [`docs/superpowers/specs/2026-10-26-backups.md`](superpowers/specs/2026-10-26-backups.md)
(decisión de backup). **Nunca** se escriben valores de secretos aquí: solo nombres.

> **Estado:** documento en construcción. Hoy cubre el inventario básico, Vercel, SMTP
> transaccional (Resend), backups y recuperación (tasks 05, 06 y 12 del sprint de infra);
> releases y el resto de la operación se completarán con las tareas de despliegue.

## 1. Servicios

| Servicio | Uso | Plan / límite | Si se pierde |
|---|---|---|---|
| GitHub (`rferic/027apps`) | Código, CI, releases del APK | Free (repo público: minutos de Actions sin coste) | El código vive en clones locales; el APK firmado requiere el keystore (gestor de contraseñas) |
| Vercel | Admin + `/api/v1` | Hobby | Se recrea desde el repo; solo hay que reponer env vars. El cron de módulos **no** usa Vercel Cron: el plan Hobby lo rechaza (solo permite una ejecución diaria) y un `crons` inválido tumba el deployment completo. Lo dispara `.github/workflows/module-jobs.yml` cada 5 minutos contra `/api/v1/maintenance/module-jobs`, firmado con `CRON_SECRET`; el endpoint evalúa una ventana de 5 minutos para no perderse un job de las :00. `MAINTENANCE_CRON_SECRET` sigue valiendo para llamadas manuales y local. Sin ninguna de las dos el endpoint responde 503 y los jobs de módulo no se ejecutan. Los eventos (realtime y push) no dependen de ese tick: el door publica el outbox al cerrar cada escritura. |
| Supabase | Postgres, Auth, Storage, Realtime | Free: **sin backups**, 500 MB de BD, pausa por inactividad (~1 semana) | **Se reconstruye** desde el backup + migraciones (este documento) |
| Supabase local (dev) | BD/Auth/Storage/Realtime para desarrollar y para el TDD de migraciones + RLS | Docker, sin coste; lo levanta `supabase start` | Se recrea con `supabase start`; `supabase db reset` deja la BD limpia y aplica las migraciones |
| **Supabase `027apps-dev`** (cloud) | **Project ref `wrigkwhrihawvwiciouy`** (`https://wrigkwhrihawvwiciouy.supabase.co`, eu-west) | Env vars solo en Vercel y en el gestor del propietario (nunca en git) | Se recupera con `supabase link --project-ref wrigkwhrihawvwiciouy` + migraciones |
| **Supabase `027apps-prod`** (cloud) | **Project ref `pmsxqwcvsvtiipgfgwdt`** (`https://pmsxqwcvsvtiipgfgwdt.supabase.co`, **eu-west-2**, creado 2026-11-09; 19 migraciones aplicadas; contraseña en el gestor) | Env vars solo en Vercel Production y en el gestor (nunca en git); sin secretos compartidos con dev | Se recupera desde el backup + migraciones `supabase link --project-ref pmsxqwcvsvtiipgfgwdt` |
| Resend | Email transaccional de Auth (invitaciones, resets) | Free: 100 emails/día (3.000/mes) | Se recrea la cuenta y el dominio; el DNS sigue en Vercel |
| Firebase (FCM) | Push (Android) | Free (opcional) | Se recrea el proyecto; los valores van en settings |
| VAPID (Web Push) | Push (PWA instalada en iPhone) | Free (opcional) | Par de claves en variables de entorno `VAPID_*`; `pnpm vapid:generate` |
| Cloudflare R2 (o Backblaze B2) | Backups cifrados de la BD | R2: 10 GB gratis, sin coste de egress | **Punto único de los backups**: ver copia secundaria (§8) |
| healthchecks.io (opcional) | Vigilancia de que el backup corre | Free | Se pierde la alerta proactiva; queda el email de fallo de GitHub |

### Vercel (admin + `/api/v1`)

- **Proyecto**: `027apps` en el team EricRF (plan Hobby), conectado a GitHub
  `rferic/027apps` (deploy automático por PR y push). El proyecto legacy se borró
  en el reset del 2026-10-27; este se creó desde el repo.
- **Root Directory**: `apps/admin`, con ficheros de la raíz incluidos (workspace pnpm
  necesita el `pnpm-workspace.yaml` de la raíz).
- **Región de funciones**: **`lhr1`** (Londres), junto a Supabase `eu-west-2`. Declarada en
  `apps/admin/vercel.json` (`regions`) y en los ajustes del proyecto. Antes estaba en `iad1`
  (valor por defecto), lo que añadía un salto transatlántico a cada consulta; el antes/después
  vive en [`flows/performance.md`](flows/performance.md).
- **Modelo de entornos** ([ADR 0010](adr/0010-entornos-y-ramas.md)): `main` = Production
  (`027apps.ericrf.com`, `027apps-prod`); `staging` = rama de Preview con `027apps-dev` (Hobby
  no permite entornos custom ni branch tracking editable). **Plan B (2026-11-10):** staging se
  usa por el alias de rama `027apps-git-staging-eric-rf.vercel.app`, protegido; el dominio
  `staging.027apps.ericrf.com` **no se asigna** porque la protección de Hobby no cubre dominios
  custom. Los PRs generan previews contra `027apps-dev`. Todos con deploy automático al
  mergear.
- **Preview selectivo**: `apps/admin/vercel.json` declara `ignoreCommand` (`node scripts/vercel-ignore-build.mjs`). Los previews de cambios que no afectan a la web (`apps/android/**`, `docs/**`, `odd/**`, `.github/**`, markdown, y los bumps de Gradle/Actions de Dependabot) se saltan; `main`, `staging` y `production` construyen siempre. Criterio completo en [`flows/cicd.md`](flows/cicd.md#cuándo-se-salta-un-preview-ignorecommand).
- **Production Branch**: `main` (desde el 2026-11-10). La rama placeholder `production` se
  **borró** de GitHub. Producción sirve `https://027apps.ericrf.com` con las variables de scope
  Production.
- **Protección**: Vercel Authentication activa en todas las URLs de deployment menos
  dominios custom (los previews solo se ven autenticado). Objetivo (tarea 05): *Standard
  Protection*, que protege previews y `staging` y deja pública producción; **staging queda
  protegido** (decisión 2026-11-09): la familia no accede en Hobby, lo prueba el propietario y
  los agentes usan *Protection Bypass for Automation*.
- **Env vars** (nunca valores aquí; solo nombres): 5 con scope **Preview** —
  `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publicas por diseño),
  `SUPABASE_SERVICE_ROLE_KEY`, `SETTINGS_ENCRYPTION_KEY` y `SUPABASE_DB_URL` (tipo *sensitive*/*Secret*;
  las tres últimas se guardan como sensitive, nunca como variables públicas).
  `SETUP_BOOTSTRAP_TOKEN` es opcional (también *sensitive*): si se define, el
  primer arranque exige ese valor en el asistente/API; sin él el flujo
  autoalojado sigue abierto hasta crear el primer `super_admin`.
  Scope Production cuando exista `027apps-prod`. Además, `PROVIDER_TOKEN_KEY` es opcional
  (cadena base64 de 32 bytes, *sensitive*, scope Preview/Production): habilita
  Ajustes → Consumo del proveedor, que cifra con ella el token de solo lectura de Vercel
  guardado desde el panel (`provider_credentials`, migración 0057); sin la clave la sección
  no escribe nada y lo indica. Dates Google Calendar usa
  `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (el secret como *sensitive*; scope Preview
  para staging y Production para producción, cuando el propietario cree el cliente OAuth
  en Google Cloud): tienen prioridad sobre los ajustes `integrations.google_*` de Panel
  y un par incompleto deja la integración no configurada (`google_oauth_client_partial` en
  health). Redirect URIs: `https://027apps-git-staging-eric-rf.vercel.app/api/v1/dates/google/callback`
  y `https://027apps.ericrf.com/api/v1/dates/google/callback` (detalle en
  `packages/dates/docs/settings.md`).
- **`SUPABASE_DB_URL` es obligatoria desde el sprint 06**: el Core habla Postgres directo, no solo la API
  REST. Estaba con scope Preview limitado a la rama `sprint/05-core-base`, lo que dejaba el resto de
  previews en 500 (`SUPABASE_DB_URL is not configured`). El 2026-11-08 se amplió a todas las ramas de
  Preview.

### Correo transaccional (Resend)

- **Proveedor**: Resend (free: 100 emails/día, 3.000/mes), elegido el 2026-10-31 frente a
  Brevo por simplicidad y documentación de SMTP para Supabase.
- **Dominio de envío**: `mail.ericrf.com` (subdominio dedicado; el raíz `ericrf.com` está
  comprado y gestionado en Vercel DNS). Registros en Vercel DNS: DKIM (TXT
  `resend._domainkey.mail`), Return-Path (CNAME `rsend.mail` → `rsend-euw1.forge.rmta.net`) y
  SPF/send (CNAME `send.mail` → `send.forge.rmta.net`).
- **SMTP en Supabase** (`027apps-dev` → Authentication → SMTP): host `smtp.resend.com`,
  puerto `465`, usuario `resend`, remitente `no-reply@mail.ericrf.com`, nombre `027Apps`.
  La contraseña es la API key de Resend: solo en el dashboard de Supabase y en el gestor de
  contraseñas del propietario; nunca en git ni en este documento.
- **Límite de Auth**: tras configurar SMTP propio, Supabase impone 30 mensajes/hora
  (ajustable en *Authentication → Rate Limits*).
- **Verificación**: invitación de Auth enviada por API a la cuenta del propietario
  (`HTTP 200`, usuario creado en `auth.users`); pendiente confirmar la entrega en bandeja y
  rotar la API key usada durante la configuración.

El titular de cada cuenta es el usuario (no un tercero). Las cuentas de un familiar que
monta su instancia son suyas: 027Apps no aloja datos de nadie.

## 2. Límites del free tier y mitigaciones

| Límite | Mitigación |
|---|---|
| Supabase pausa proyectos inactivos | `.github/workflows/keep-alive.yml` (ping diario a `/api/health`) |
| Sin backups ni PITR en Supabase | Backup propio diario cifrado fuera de Supabase (este documento) |
| 500 MB de BD / 1 GB de Storage en free | Uso familiar; si se acerca el límite, plan Pro o Supabase self-hosted (la migración ya está cubierta por el dump) |
| Emails de Auth limitados | SMTP propio (Resend) configurado en Auth; límite de 30 mensajes/hora ajustable |
| Storage y egress limitados | Uso familiar; los ficheros aún no se respaldan (§8) |

## 3. Variables y secretos

Nombres y propósito. La tabla completa de despliegue está en
[`cicd.md`](flows/cicd.md#secretos); estos son los del backup:

| Nombre | Dónde | Uso |
|---|---|---|
| `SUPABASE_DB_URL` | GitHub Secrets | Conexión a Postgres para `pg_dump` (**session pooler**, puerto 5432, IPv4) |
| `RESTIC_REPOSITORY` | GitHub Secrets | Repo restic, p. ej. `s3:https://<account>.r2.cloudflarestorage.com/<bucket>/027apps` |
| `RESTIC_PASSWORD` | GitHub Secrets + gestor de contraseñas + papel | Clave de cifrado del repo. **Sin ella no hay recuperación** |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | GitHub Secrets | Token S3 **con alcance a un solo bucket** |
| `BACKUP_S3_REGION` | GitHub Variables | Región de firma S3 (`auto` en R2; la real en B2). Por defecto `auto` |
| `HEALTHCHECK_URL` | GitHub Secrets | Ping de éxito/fallo (healthchecks.io). Opcional |

Copias de los valores en el gestor de contraseñas del usuario, no solo en GitHub: si se
pierde la cuenta de GitHub, los secretos deben seguir siendo recuperables.

## 4. Backups

### Qué, cuándo y dónde

- **Qué**: `pg_dump --format=custom --no-owner` (un `.dump`). Incluye el esquema de
  producto (`public`), usuarios de Auth (`auth`) y metadatos de Storage (`storage`).
  **No** incluye los bytes de los buckets.
- **Cuándo**: lo gobierna el panel (`backups.enabled/every/hour/hourly_mode`). Por defecto,
  cada hora; el tick de GitHub corre cada 15 min y el endpoint decide y reclama el run. El
  modo `slot` alinea la primera copia del día con `backups.hour`. Antes de cualquier cambio
  destructivo, lanza una desde `/panel/backups` (*Copiar ahora*).
- **Dónde**: repositorio restic cifrado en un bucket privado de **otro proveedor**
  (Cloudflare R2 por defecto). Nunca dentro de Supabase ni en artifacts de GitHub.
- **Retención**: `backups.retention` (`short` 6 h/7 d, `standard` 24 h/7 d/4 sem/12 meses,
  `long` 48 h/30 d/12 sem/24 meses, `last-n` N snapshots) traducida a `restic forget --prune`.
  Sin configuración, el script conserva 7 diarios / 4 semanales / 12 mensuales.
- **Cifrado**: restic (AES-256 + autenticación). El bucket, aunque se filtre, es ilegible.
- **Coste**: la BD son megas; la deduplicación de restic mantiene el repo muy por debajo
  de los 10 GB gratuitos.

### Activación (puerta de usuario)

Orden: **primero** las protecciones de `staging` y `main` (ver
[`cicd.md`, puerta de usuario (ejecutada)](flows/cicd.md#puerta-de-usuario-ejecutada)),
igual que con el keystore. Sin ellas, cualquiera con escritura puede modificar el workflow
y exfiltrar los secretos.

1. **Bucket privado** en Cloudflare R2 (recomendado) o Backblaze B2. No público, sin
   lifecycle que borre objetos (la retención la gestiona restic).
2. **Token S3 con alcance al bucket**: R2 → *Manage R2 API Tokens* → *Object Read & Write*,
   limitado a ese bucket. Guarda `Access Key ID` y `Secret Access Key`.
3. **Contraseña del repo**: `openssl rand -base64 48`. Al gestor de contraseñas **y** una
   copia impresa/offline. Es la llave de todos los backups.
4. **Conexión a la BD**: Dashboard de Supabase → *Connect* → **Session pooler**
   (`postgres.<ref>@aws-…pooler.supabase.com:5432`). Los runners de GitHub son IPv4-only y
   la conexión directa del plan free es IPv6. La cadena debe llevar la contraseña de la BD
   y `?sslmode=require`.
5. **Secretos** (repo `rferic/027apps`):
   ```bash
   gh secret set SUPABASE_DB_URL --repo rferic/027apps
   gh secret set RESTIC_REPOSITORY --repo rferic/027apps
   gh secret set RESTIC_PASSWORD --repo rferic/027apps
   gh secret set AWS_ACCESS_KEY_ID --repo rferic/027apps
   gh secret set AWS_SECRET_ACCESS_KEY --repo rferic/027apps
   gh variable set BACKUP_S3_REGION --repo rferic/027apps --body auto   # B2: región real
   gh secret set HEALTHCHECK_URL --repo rferic/027apps                  # opcional
   gh variable set BACKUP_URL_PRODUCTION --body https://<instancia>/api/v1/maintenance/backup
   gh variable set APP_URL_PRODUCTION --body https://<instancia>
   gh secret set CRON_SECRET_PRODUCTION --repo rferic/027apps
   gh secret set GITHUB_DISPATCH_TOKEN --repo rferic/027apps            # PAT Actions: write
   ```
   En Vercel, además de `GITHUB_DISPATCH_TOKEN`, define `BACKUP_PROTECTED_REFS` con el *ref* de
   producción (`pmsxqwcvsvtiipgfgwdt`) en Production y Preview: el guard de restauración compara
   ese ref, no solo el host, porque la misma base tiene tres cadenas distintas (directa y los dos
   poolers).
6. **Vigilancia** (opcional, recomendado): crear un check en healthchecks.io con periodo
   diario y gracia de 6 h; pegar su ping URL en `HEALTHCHECK_URL`. Si el backup no corre,
   el check se pone rojo aunque GitHub no ejecute nada.
7. **Verificar**: lanzar el workflow (*Actions → Backup → Run workflow*) y comprobar el
   snapshot. Después, hacer el simulacro (§6) al menos una vez antes de dar la tarea por
   terminada.

### Comprobaciones automáticas

- `pg_restore --list` valida que el archivo no está truncado.
- `restic check` valida la estructura e integridad del repo en cada ejecución.
- Un fallo del workflow llega por email de GitHub; el ping ausente lo detecta healthchecks.
- **Nada de esto demuestra que el backup se restaura**: eso es el simulacro.
- El destino de una restauración se cifra y se entrega una vez; el run lo borra al terminar (o al
  marcarse stale) y el panel exige una sesión: una clave de API con `settings:write` no puede
  restaurar.
- Las acciones de backup (copiar, simulacro, probar, restaurar) solo están en el despliegue de
  **producción**, y los workflows solo aceptan el ref `main`. Staging y los previews comparten los
  secretos de producción en GitHub, así que se bloquean en servidor; para probar acciones en
  staging harían falta secretos propios por entorno.

## 5. Recuperación

Requisitos en local: cliente PostgreSQL 17 (`pg_dump`, `pg_restore`, `psql`) y restic;
las variables de §3 exportadas. Todo el proceso está en `scripts/backup/`.

**Simulacro automatizado:** `.github/workflows/restore-drill.yml` (trimestral y desde el
panel) reclama una fila `drill`, restaura el último snapshot en un Postgres 17 desechable,
verifica tablas y ajustes y reporta el resultado; la cabecera de `/panel/backups` muestra la
edad y avisa cuando supera `backups.drill_stale_days`. El panel también genera el runbook de
un run con el snapshot ya rellenado (*Runbook*, copia al portapapeles). Antes de
`pg_restore` crea los roles de Supabase (`anon`, `authenticated`, `service_role`,
`supabase_admin`, `dashboard_user`…) y los que crean las migraciones (`core_cron`,
`module_installer`), y el esquema `auth`; el dump lo incluye con `auth.users`, así que la
restauración usa `--schema public,auth`. Evidencia del primer simulacro (2026-11-10):
19 tablas en `public`, 18 filas en `settings`, `restic check` sin errores.

### Escenario A — datos borrados o corruptos en producción

1. **Guardar el estado actual** antes de tocar nada (evidencia y opción de comparar):
   ```bash
   scripts/backup/backup.sh
   ```
2. Elegir snapshot y revisar qué contiene:
   ```bash
   restic snapshots --host 027apps-supabase
   restic ls <snapshot>
   ```
3. Restaurar solo el esquema de producto sobre el mismo proyecto:
   ```bash
   scripts/backup/restore.sh --target "$SUPABASE_DB_URL" --snapshot <snapshot>
   ```
4. Si lo perdido son usuarios de Auth, se restauran aparte con `--schema all` en un
   proyecto vacío (no sobre producción) y se importan las filas necesarias.
5. Verificar con la app (login, listado, escritura) y revisar `/api/health`.

### Escenario B — proyecto Supabase perdido o cuenta cerrada

1. Crear un **proyecto Supabase nuevo** (misma región; guardar la contraseña de la BD).
2. Anotar los nuevos `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y
   `SUPABASE_SERVICE_ROLE_KEY`; actualizarlos en Vercel (Preview y Production) y redesplegar.
   La app Android no cambia: apunta al admin, no a Supabase.
3a. **Crear los roles de las migraciones.** Un proyecto nuevo trae los roles de Supabase,
   pero no los que crean las migraciones (`core_cron`, `module_installer`); sin ellos fallan
   los `GRANT` y la política `core_cron_purge`:
   ```bash
   psql "$NEW_DB_URL" -c "create role core_cron nologin" \
                      -c "create role module_installer nologin"
   ```
3b. **Restaurar primero los datos de Auth.** `public.profiles` tiene FK a `auth.users`; si el
   proyecto nuevo no tiene usuarios, `pg_restore` falla al crear esa constraint. No uses
   `--clean --schema auth` en un proyecto gestionado (borraría objetos de GoTrue): restaura
   solo los datos.
   ```bash
   restic restore latest --host 027apps-supabase --target /tmp/drill
   pg_restore --no-owner --data-only --schema auth \
     --dbname "$NEW_DB_URL" "$(find /tmp/drill -name '*.dump' | head -1)"
   ```
3c. Restaurar `public` (crea las tablas y valida las FK contra los usuarios ya restaurados):
   ```bash
   scripts/backup/restore.sh --target "$NEW_DB_URL" --schema public
   ```
4. Si existe `supabase_migrations`, restaurarlo también para que `supabase db push` no
   reaplique migraciones ya aplicadas:
   ```bash
   scripts/backup/restore.sh --target "$NEW_DB_URL" --schema supabase_migrations
   ```
   Alternativa: `supabase migration repair --status applied <version>` por cada migración.
5. Revisar extensiones que use el producto (`pgcrypto`, `uuid-ossp`, `pg_net`…):
   crear las que falten en el proyecto nuevo (`create extension if not exists …`).
6. Recrear los buckets de Storage y volver a subir los ficheros (aún no respaldados, §8);
   el dump solo trae los metadatos.
7. Usuarios: intentar el dump `all` en una BD desechable e importar `auth.users`; si GoTrue
   no arranca o los hashes no son compatibles, invitar/restablecer contraseñas.
8. Verificar login, datos y `/api/health`; lanzar un backup y un simulacro.

### Escenario C — pérdida de acceso a GitHub

El repo y los workflows pueden desaparecer, pero los datos no:

1. Usar un clon local del repo (mantener al menos uno actualizado en otro disco).
2. Exportar `SUPABASE_DB_URL`, `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` y las credenciales
   S3 del gestor de contraseñas.
3. `scripts/backup/backup.sh` y `scripts/backup/restore.sh` funcionan igual en local.
4. Recrear el remoto (nuevo repo/organización) y volver a subir los secretos.

### Escenario D — bucket de backups perdido

Sin copia secundaria, los backups se pierden (§8). Acción inmediata: rotar el token S3,
crear un bucket nuevo, `restic init` (el script lo hace solo) y **empezar de cero**. Por eso
la copia secundaria está en pendientes.

## 6. Simulacro de restauración (trimestral)

Un backup que nunca se ha restaurado no es un backup. Cada trimestre, con el snapshot más
reciente:

1. Crear un **proyecto Supabase desechable** (free) o un Postgres local vacío.
2. Restaurar. El workflow `.github/workflows/restore-drill.yml` lo hace solo (roles de
   Supabase y de las migraciones, esquema `auth`, `--schema public,auth`). A mano, sobre un
   Postgres 17 desechable, usa la misma secuencia de la sección anterior.
3. Verificar la integridad de los datos guardados (no solo la estructura):
   ```bash
   restic check --read-data
   ```
4. Comparar tablas y filas con la base de origen:
   ```bash
   psql "$SUPABASE_DB_URL" -Atc "select relname, n_live_tup from pg_stat_user_tables order by 1"
   psql "$DRILL_DB_URL" -Atc "select relname, n_live_tup from pg_stat_user_tables order by 1"
   ```
   `n_live_tup` es una estimación; para las tablas clave, `select count(*)`.
5. Comprobar una lectura real de la app contra el proyecto de pruebas (o una consulta que
   reproduzca la pantalla principal).
6. Borrar el proyecto desechable y anotar el resultado:

| Fecha | Snapshot | Tablas / filas | Resultado | Notas |
|---|---|---|---|---|
| 2026-11-10 | `b9e91cbf` | 19 tablas en `public`, 18 filas en `settings` | OK | Automático con `restore-drill.yml` (runs `42852921573` y `42857478016`); restaura `public,auth` |

## 7. Operación

- **Rotación del token S3**: anual o ante sospecha. Crear token nuevo, actualizar secrets,
  lanzar el workflow y revocar el viejo.
- **Rotación de `RESTIC_PASSWORD`**: `restic key add` con la nueva, actualizar el secret,
  comprobar un backup, `restic key remove` de la vieja. Guardar la nueva en el gestor.
- **Repo bloqueado** por una ejecución interrumpida: comprobar que no hay otra en curso y
  `restic unlock`. El workflow no lo hace solo para no tapar una ejecución concurrente.
- **Migraciones**: el backup diario no sustituye a un backup previo en cambios destructivos;
  lanza `workflow_dispatch` antes del merge.
- **Rotación de `SETTINGS_ENCRYPTION_KEY`**: ventana de mantenimiento, porque no hay descifrado con
  dos claves a la vez. Leer y re-cifrar con la clave nueva `settings.value_encrypted` y
  `ai_connectors.api_key_encrypted` (AES-256-GCM `v1:`, AAD por ranura), desplegar solo la clave
  nueva, y verificar que cada conector descifra con Probar (`key_status = 'ok'`). Solo entonces
  retirar la clave vieja. Un conector que no descifre queda `key_status = 'unreadable'` y falla
  cerrado con `ai_key_unavailable`: no se llama a ningún proveedor con una clave vacía.
- **Bajas**: si se abandona una instancia, borrar bucket y secrets, y destruir las copias
  en papel de la contraseña.

### Conectores de IA

Ajustes → IA administra los conectores de instancia (Core). Cada conector tiene un `provider` de
esta lista cerrada y un **host fijo en código** (`AI_PROVIDER_HOSTS` en
`packages/core/src/ai/gateway.ts`): no existe `base_url` configurable, así que un conector no puede
apuntar la clave ni el extracto a otro host.

| `provider` | Host fijo | Dónde se obtiene la clave |
|---|---|---|
| `openai` | `api.openai.com` | <https://platform.openai.com/api-keys> |
| `gemini` | `generativelanguage.googleapis.com` | <https://aistudio.google.com/apikey> |
| `opencode_console` | `opencode.ai` | consola de OpenCode Console (<https://opencode.ai>) |
| `anthropic` | `api.anthropic.com` | <https://console.anthropic.com/settings/keys> (Claude) |
| `openrouter` | `openrouter.ai` | <https://openrouter.ai/keys> |

El conector es **proveedor + cuenta/credencial + ciclo de vida** (nombre, clave cifrada y
`last4`, estado, última prueba, tope mensual, moneda de facturación y archivado). No guarda modelo,
precios ni presupuestos de tokens: el modelo se elige **por módulo** en sus ajustes. En Finanzas es
`finances.ai` (en la página estándar de ajustes del módulo): el administrador elige el conector y
después el modelo, cargado del proveedor a través de ese conector con
`GET /api/v1/settings/ai/connectors/{id}/models`; precios y límites se auto-rellenan desde la
respuesta del proveedor o la lista curada en código, se pueden sobrescribir en avanzado, y hay
respaldos ordenados. Si un modelo no trae precio, el panel exige escribirlo antes de guardar: nunca
se asume un precio incorrecto.

La API de inferencia de OpenCode Console espera el id básico de la consola (`glm-5.3-flash`, el
modelo de prueba por defecto), sin el prefijo `opencode/` que usa la configuración del TUI: el
gateway quita ese prefijo solo al enviar la petición. OpenRouter espera `vendor/model`; OpenAI,
Gemini y Anthropic usan su id básico sin prefijo. El modelo, las cabeceras de inferencia y los
presupuestos usan la selección de la llamada, no el conector; `ai_usage` guarda conector + modelo +
tokens + coste y la reserva del tope usa los precios y máximos de esa selección.

Cada proveedor tiene un **modelo de prueba por defecto** en metadatos de código
(`AI_PROVIDER_PROBE_MODELS`, `packages/core/src/ai/models.ts`) y un presupuesto fijo de 512 tokens
de salida para dejar margen a modelos con razonamiento:

| `provider` | Modelo de prueba por defecto |
|---|---|
| `opencode_console` | `glm-5.3-flash` |
| `openai` | `gpt-5-nano` |
| `gemini` | `gemini-2.5-flash-lite` |
| `anthropic` | `claude-haiku-4-5` |
| `openrouter` | `openai/gpt-4.1-mini` |

El botón **Probar** hace una llamada mínima con ese modelo y presupuesto fijo. El resultado no
muestra ningún modelo. Solo cuenta el texto del asistente (`content`): si viene vacío y el
proveedor devuelve solo `reasoning_content`, la prueba falla con `ai_invalid_output`; nunca se usa
el razonamiento como respuesta. Un objeto JSON envuelto en texto o en un bloque de markdown también
se acepta si es JSON válido.

El endpoint de modelos usa siempre el **host fijo** del proveedor y nunca acepta URLs del usuario:
OpenCode Console `https://opencode.ai/inference/v1/models` (Bearer), OpenAI
`https://api.openai.com/v1/models` (Bearer), Anthropic `https://api.anthropic.com/v1/models`
(`x-api-key` + `anthropic-version`), Gemini
`https://generativelanguage.googleapis.com/v1beta/models` (`x-goog-api-key`, nunca la clave en la
URL ni en logs) y OpenRouter `https://openrouter.ai/api/v1/models` (Bearer; su precio por token se
convierte a micros por Mtok). Si el proveedor falla o devuelve vacío, responde la lista curada en
código por proveedor para que el select siga siendo usable; la clave descifrada nunca se registra
ni se devuelve.

En Ajustes → IA, tanto el formulario **Nuevo conector** como cada tarjeta de conector ofrecen la
guía **Cómo conectar** de su proveedor: pasos para crear la clave en su consola, enlace externo
**Abrir consola** y aviso cuando el proveedor necesita saldo. La guía solo muestra prefijos
(`sk-...`, `sk-ant-...`, `sk-or-v1-...`) y nunca una clave completa.

La clave se guarda cifrada (`ai_connectors.api_key_encrypted`) y nunca se muestra ni se registra:
las APIs solo devuelven `api_key_last4`. Las migraciones `0051`, `0052` y
`0053_ai_connector_model_selection.sql` mantienen la lista de proveedores permitida en la base de
datos, quitan del conector las columnas de modelo/precios/máximos y añaden `ai_usage.model`. En
staging (donde 0051/0052 ya existen pero `public.ai_connectors` no está en producción) la 0053 es
segura; Finanzas debe reinstalarse para sembrar el nuevo ajuste `finances.ai`.

## 8. Pendientes

| Pieza | Estado |
|---|---|
| Ficheros de Storage (bytes) | Pendiente: `rclone`/`aws s3 sync` contra `https://<ref>.storage.supabase.co/storage/v1/s3` con claves S3 del proyecto, dentro del mismo snapshot de restic |
| Copia secundaria (3-2-1) | Pendiente: `restic copy` a un bucket de otro proveedor |
| Simulacro automatizado | Hecho: `.github/workflows/restore-drill.yml` restaura el snapshot en un Postgres 17 desechable y verifica tablas y ajustes |
| Inventario completo de servicios y variables | Pendiente: tareas de despliegue |

## 9. Producción — activación (sprint 13)

**Estado 2026-11-10**: producción **activa**. `027apps-prod` (ref `pmsxqwcvsvtiipgfgwdt`,
eu-west-2) tiene las 19 migraciones aplicadas; Vercel Production tiene sus 5 variables; el Auth
usa SMTP de Resend con JWT de 900 s; el dominio `027apps.ericrf.com` sirve la app y
`/api/health` responde `ok`. Keep-alive y backup diario en verde.
El [ADR 0010](adr/0010-entornos-y-ramas.md) sustituye la pausa del 2026-10-25 (el Core ya
existe) por el modelo `staging`/`main`, y el sprint 13
([spec](superpowers/specs/2026-11-08-staging-production-design.md)) lo activa. Todo lo de este
apartado son **puertas de usuario** (Supabase, Vercel, GitHub); la checklist exacta por tarea
está en `docs/tasks/sprint-13-staging-prod/`.

Orden de activación:

0. **Verificar el nivel de migraciones de la base cloud** con `supabase migration list --linked`.
   `0018` y `0019` cierran una escalada de privilegios (cualquier miembro podía escribir su
   propio `role`), así que deben aplicarse antes de abrir producción.
   *Estado 2026-11-09*: `027apps-dev` estaba en `0013` y con las versiones registradas como
   timestamps (aplicadas con `apply_migration`, no con `db push`), lo que hace fallar al CLI y al
   workflow de migraciones. Se aplicaron `0014`–`0019` y se normalizaron las versiones a
   `0001`–`0019`; detalle y evidencia en `docs/tasks/sprint-13-staging-prod/task-06.md`. Una base
   nueva (prod) se provisiona ya con `supabase db push`, así que nace en el formato correcto.
   Residual abierto: los default privileges del rol `supabase_admin` siguen concediendo `EXECUTE`
   a `anon`/`authenticated` (0019 solo cubre `postgres`).
1. **Proteger `staging` y `main`** en GitHub (tarea 02) y crear el Environment `production`
   con *required reviewer* y *Deployment branches* limitado a `main` (tarea 04).
1b. **Migraciones automáticas** (tarea 04, `.github/workflows/migrations.yml`): crear primero los Environments `staging` (*Deployment branches* = `staging`) y `production` (*required reviewer* y *Deployment branches* = `main`) y **solo después** cargar `SUPABASE_ACCESS_TOKEN` y `SUPABASE_DB_PASSWORD` (verificado 2026-11-09: el token no sustituye a la contraseña, `db push` se queda esperando el prompt); la variable `SUPABASE_PROJECT_REF` de `production` cuando exista `027apps-prod`. Sin esa protección previa, un merge a `main` migraría producción sin aprobación.
2. **Preview y `staging`** (tarea 05): variables Preview en todas las ramas, rotar la contraseña
   de `027apps-dev`, Auth con el alias de rama y *Standard Protection*. **Plan B:** sin dominio
   custom para staging (Hobby no lo protege).
3. **Crear `027apps-prod`** (tarea 06) en Supabase con contraseña nueva generada en el dashboard
   (nunca por chat ni en git); anotar su project ref en este documento; aplicar las
   migraciones.
4. **Vercel Production** (tarea 06): las 5 variables con valores de prod
   (`SETTINGS_ENCRYPTION_KEY` **nueva**, distinta de la de dev); cambiar *Production Branch* a
   `main`, **borrar la rama placeholder `production`** de GitHub y asignar `027apps.ericrf.com`
   (DNS ya en Vercel; no usar el dominio raíz ni el de email).
5. **SMTP en `027apps-prod`** con Resend (mismo dominio `mail.ericrf.com`); probar invitación y
   reset reales.
6. **Primer backup** con el `SUPABASE_DB_URL` de producción (session pooler, IPv4) y simulacro de
   restauración (tarea 07).
7. **Verificar** `/api/health`, login por invitación, reset de contraseña y restore del backup.
8. **`PROD_URL`** (tarea 08): subir el secret con el dominio de producción para activar el
   keep-alive diario.

Riesgos asociados: rotar la contraseña de BD de `027apps-dev` (se compartió por chat el
2026-10-27; la rotación de la tarea 05 va **antes** de dar `staging` por operativo); no
reutilizar el proyecto dev como prod; ningún secreto se comparte entre dev y prod. Los previews
de PR y `staging` comparten `027apps-dev`: pueden pisarse datos (riesgo aceptado, son datos de
desarrollo) y `staging` puede divergir de `main` (se mitiga con el merge `main → staging`
tras cada release). `027apps-dev` contiene **solo datos de prueba**: nunca se cargan datos reales de la familia en `staging`. Los previews reciben las variables de dev (incluida la service-role de dev), así que tener escritura en el repo implica confianza sobre `027apps-dev`; no se da escritura a terceros.

## Datos de demo

El ajuste `demo.enabled` (apagado por defecto) habilita `POST/DELETE /api/v1/demo`. Además, un
build de producción (`NODE_ENV=production`) los rechaza salvo que la instancia declare
`ALLOW_DEMO_DATA=true`: esa variable se pone **solo** en staging para las capturas y la aceptación
del móvil, nunca en producción. Los usuarios de demo (`demo.*@example.test`) comparten la
contraseña que muestra el panel, la invitación de demo no se envía por correo y el borrado se
niega mientras un módulo declare datos enlazados (`demo_linked`).
