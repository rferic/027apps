# Spec — Backups configurables, visibles y verificados

- **Fecha:** 2026-12-04
- **Estado:** aprobada 2026-12-05 (el propietario pidió arrancar el sprint)
- **Ámbito:** programación y retención configurables del backup lógico, historial y acciones en el
  panel, simulacro programado, restauración a un destino no productivo y segunda copia
- **Base:** [`2026-10-26-backups.md`](2026-10-26-backups.md) (decisión de backup vigente) ·
  [`docs/infrastructure.md`](../../infrastructure.md) §4 y §5 (runbook) ·
  [`docs/flows/cicd.md`](../../flows/cicd.md) · ADR 0004 (bordes), 0007 (errores), 0010 (entornos)

## 1. Contexto

El sistema de backup ya existe y funciona: `pg_dump --format=custom` cifrado y deduplicado con
restic sobre Cloudflare R2, retención 7 diarias / 4 semanales / 12 mensuales, `pg_restore --list` +
`restic check` en cada ejecución, ping a healthchecks.io con ping de fallo, `restore.sh`, runbook y
`restore-drill.yml`. El último backup terminó en verde el 2026-12-04.

Los datos del último run mandan sobre cualquier discusión de coste o frecuencia:

| Dato | Valor |
|---|---|
| Dump (`pg_dump` custom) | **918 632 bytes** (~900 KB) |
| Almacenado por snapshot (restic, deduplicado) | **~426 KiB** |
| Repositorio completo (10 snapshots retenidos) | **~5 MB** |
| Duración del job | **1m20s – 1m53s** |

Con ese tamaño, un backup diario es una decisión pobre: acepta 24 h de pérdida cuando una copia
horaria cuesta 426 KiB y minuto y medio. El repositorio seguiría muy por debajo de los 10 GB
gratuitos de R2 durante años.

Lo que falta no es el motor, es gobernarlo y comprobarlo:

1. Nada de esto se ve desde el panel.
2. Frecuencia, hora y retención viven en el YAML y exigen un commit para cambiar.
3. El simulacro de restauración **no está programado**: última ejecución manual el 2026-11-10.
   Un backup que nadie ha restaurado es una hipótesis.
4. No existen guardas para restaurar sin escrituras concurrentes (no hay modo mantenimiento).
5. El bucket es un punto único: perderlo es perder todo (riesgo aceptado en la spec base).

## 2. Objetivos

- **Visibilidad.** Historial con fecha, trigger, estado, tamaño, duración y **versión de esquema
  del dump**; espacio usado frente al límite gratuito; edad del último simulacro.
- **Configuración.** Frecuencia (horaria por defecto), hora del slot diario/semanal en la zona del
  panel y retención, desde `/panel/settings` sin tocar YAML.
- **Acciones.** Backup ahora, simulacro, prueba de credenciales y restauración a un destino
  **no productivo**, desde `/panel/backups`.
- **Verificación.** Simulacro trimestral programado y visible, con aviso cuando envejece.
- **Guarda.** Modo mantenimiento que bloquea escrituras durante una restauración o una migración
  destructiva.
- **Resiliencia del destino.** Segunda copia del repositorio restic en otro proveedor (3-2-1).

## 3. No objetivos (decididos)

| Fuera de alcance | Motivo |
|---|---|
| **Restaurar producción desde el panel** | El panel vive en la BD que se restaura; el código sería no ejercitado; no hay marcha atrás a mitad; requiere Supabase y Vercel Management tokens. El panel **prepara** el destino nuevo y **rellena** el runbook; la conmutación es del propietario (patrón blue/green). |
| PITR / backups del plan Pro | La hora de frecuencia deja la ventana de pérdida en 1 h, sin coste. |
| Credenciales del backup editables en el panel | Guardarlas en la BD que se respalda crea un bucle: sin Supabase no habría credenciales para restaurar Supabase. Siguen en GitHub Secrets; el panel solo informa y prueba. |
| Restauración de ficheros de Storage | No hay buckets en uso. |
| Retención "últimos N" como único modo | Se ofrece como modo, pero la política por ventanas conserva la recuperación a un año. |

## 4. Modelo de amenaza (delta sobre la spec base)

| Riesgo | Consecuencia | Mitigación |
|---|---|---|
| Credenciales del backup dentro de la BD | Sin instancia no hay llaves para restaurar | Nunca se guardan en la BD. GitHub Secrets + gestor de contraseñas |
| Token de GitHub con exceso de permisos | Un fallo del panel permite escribir en el repo | PAT fine-grained: solo `rferic/027apps`, solo `Actions: write`, caducidad de 1 año |
| URL de destino de una restauración en claro | Credencial de una BD filtrada en logs o historial | Se cifra con el puerto de `crypto`, se entrega una vez al job y se borra al terminar |
| Modo mantenimiento incompleto | Escrituras durante un restore | Se bloquea en el door, antes del handler, para todo método no seguro |
| Simulacro que deja de correr | Backups "verdes" sin restauración demostrada | `schedule` trimestral + edad en el panel con umbral configurable |
| Segunda copia con la misma contraseña | Perder `RESTIC_PASSWORD` pierde ambas copias | La contraseña sigue siendo una sola y vive en el gestor (sin cambios) |
| Cron de GitHub impuntual | Hora configurada no exacta | Se documenta la precisión real (±15 min con tick de 15 min); el slot diario es una ventana |

## 5. Arquitectura

La ejecución pesada **no** puede vivir en Vercel: no hay `pg_dump`, ni `restic`, ni `psql`. El panel
no ejecuta; **dispara** workflows y lee estado. El tick lo pone GitHub Actions, que en un repo
público no consume cuota.

```text
GitHub Actions (cron */15)
        │  GET /api/v1/maintenance/backup   (Bearer CRON_SECRET)
        ▼
   endpoint: ¿toca? ──no──▶ {due:false, next_due_at}
        │ sí
        ▼
   claim en public.backup_runs (status=running)  ──▶ run_id, retención
        │
        ▼
   pg_dump + restic backup + forget(prune) + check
        │
        ▼
   POST /api/v1/maintenance/backups/{run_id}   (status, snapshot, tamaño, esquema)

Panel ──POST /api/v1/backups/{acción}──▶ GitHub workflow_dispatch (PAT Actions:write)
```

Decisiones de arquitectura:

- **Programación híbrida.** El cron del YAML es fijo (`*/15 * * * *`); la decisión de "toca o no"
  es del servidor, con la misma forma que `module-jobs` (ventana de retraso + claim idempotente).
  Reprogramar el cron por API exigiría un PAT con escritura de contenidos; se descarta.
- **Configuración como settings.** Las claves nuevas viven en el catálogo (`backups.*`), se siembran
  por migración y aparecen solas en `/panel/settings`. Una sola fuente de verdad, auditoría y
  validación zod ya existentes.
- **Zona horaria prestada.** Se usa `localization.timezone` (ya existe, IANA, validada); no se
  duplica la clave.
- **Estado en `public.backup_runs`.** Historial consultable por el panel y por el job, con RLS de
  lectura para administradores y escritura solo por el door.
- **Restauración a destino.** `restore.sh` ya acepta `--target`; el job recibe la URL cifrada desde
  el endpoint, restaura, cuenta filas por tabla y las reporta para comparar con producción.

## 6. Requisitos

- **R1 — Frecuencia.** `backups.every` ∈ `hourly` (por defecto) | `daily` | `weekly`. El backup se
  reclama cuando ha pasado un intervalo completo desde el último run programado con éxito.
- **R2 — Hora, zona y modo horario.** `backups.hour` (0–23, por defecto 3) fija el slot de
  `daily` y `weekly`, interpretado en `localization.timezone`. Con `hourly`,
  `backups.hourly_mode` decide (decisión del propietario, 2026-12-05):
  - `interval` (por defecto): una copia cada 60 minutos, sin esperar a ninguna hora. Mantiene la
    ventana de pérdida en 1 h.
  - `slot`: la primera copia del día espera a `backups.hour` y después va cada hora. Alinea las
    copias con una hora concreta, a costa de una ventana mayor entre la última copia del día
    anterior y el slot (por ejemplo, 23:00 → 03:00 = 4 h).
- **R3 — Retención.** `backups.retention` ∈ `short` | `standard` (por defecto) | `long` | `last-n`.
  `backups.keep_last` (1–60) solo aplica a `last-n`:

  | Modo | Política `restic forget` |
  |---|---|
  | `short` | `--keep-hourly 6 --keep-daily 7` |
  | `standard` | `--keep-hourly 24 --keep-daily 7 --keep-weekly 4 --keep-monthly 12` |
  | `long` | `--keep-hourly 48 --keep-daily 30 --keep-weekly 12 --keep-monthly 24` |
  | `last-n` | `--keep-last <keep_last>` |

  La coherencia (`keep_last` obligatorio solo en `last-n`) se valida en el catálogo.
- **R4 — Historial.** Cada ejecución deja una fila con trigger (`schedule`, `manual`, `drill`,
  `restore`), estado (`running`, `success`, `failed`), snapshot, bytes, duración, versión de esquema,
  quién la pidió y el error si lo hubo. La versión de esquema es la del dump
  (`max(version)` de `supabase_migrations.schema_migrations`), no la del código.
- **R5 — Backup ahora.** Cualquier administrador puede lanzar un run manual desde el panel. Si ya
  hay un run en curso, se rechaza con 409.
- **R6 — Simulacro.** `restore-drill.yml` gana un `schedule` trimestral y reporta su resultado al
  panel. El panel muestra la edad del último simulacro correcto y avisa cuando supera
  `backups.drill_stale_days` (por defecto 90).
- **R7 — Prueba de credenciales.** Acción de solo lectura (`restic snapshots` + `restic check
  --read-data-subset=1%`) que confirma que el repositorio es legible sin escribir nada.
- **R8 — Restaurar a un destino no productivo.** Se elige snapshot y se escribe una URL de destino
  (nunca se persiste en claro ni se registra). El job restaura, cuenta filas por tabla de `public` y
  reporta `target_counts`; el panel compara con los recuentos vivos y muestra el diff. El destino
  **no puede ser** la URL de producción: se compara contra `SUPABASE_DB_URL` normalizada y se
  rechaza.
- **R9 — Runbook generado.** El panel genera el markdown del runbook con el id de snapshot ya
  rellenado, listo para copiar. No ejecuta nada.
- **R10 — Modo mantenimiento.** `instance.maintenance_mode` bloquea en el door todo método distinto
  de `GET`/`HEAD`/`OPTIONS` con `503` y código `maintenance`; las rutas `/api/v1/maintenance/*` y el
  login quedan exentas. El panel lo muestra y permite activarlo solo a `super_admin`.
- **R11 — Segunda copia.** Copia semanal del repositorio restic a un segundo bucket
  (`restic copy`) con credenciales propias; el threat model de `docs/infrastructure.md` deja de
  aceptar "pierdo el bucket, pierdo todo".
- **R12 — Autonomía sin la app.** `scripts/backup/*.sh` siguen funcionando con variables de entorno,
  sin panel ni workflows: la recuperación no depende de la instancia.
- **R13 — Nunca al actor, nunca secretos.** Las respuestas del panel enmascaran secretos, no
  devuelven URLs de destino y no reflejan el `CRON_SECRET`.

## 7. Datos

Migración `supabase/migrations/0044_backups.sql`:

```sql
create table public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('schedule','manual','drill','restore')),
  status text not null check (status in ('running','success','failed')),
  claimed_at timestamptz not null,
  finished_at timestamptz,
  requested_by uuid references auth.users (id),
  snapshot_id text,
  size_bytes bigint,
  duration_ms int,
  schema_version bigint,
  retention jsonb,
  target_url_encrypted text,
  target_counts jsonb,
  source_counts jsonb,
  error text,
  created_at timestamptz not null default now()
);

create index backup_runs_recent_idx on public.backup_runs (claimed_at desc);
alter table public.backup_runs enable row level security;
-- select: administradores; insert/update: solo el door (rol de servicio)
```

`retention` guarda la política resuelta en el claim, para que un cambio de ajuste a mitad de run no
produzca una poda distinta de la que se reportó.

Claves nuevas del catálogo (`packages/core/src/settings/catalog.ts` + seed en la misma migración):
`backups.enabled`, `backups.every`, `backups.hour`, `backups.hourly_mode`,
`backups.retention`, `backups.keep_last`, `backups.drill_stale_days`, y
`instance.maintenance_mode` (categoría `instance`).

## 8. API

| Método y ruta | Auth | Cuerpo | Respuesta |
|---|---|---|---|
| `GET /api/v1/maintenance/backup` | `Bearer CRON_SECRET` | — | `{due:false, next_due_at}` o `{due:true, run_id, retention, every, lookback_minutes}`; `409` si hay otro run en curso; `503` sin secreto |
| `POST /api/v1/maintenance/backups/{id}` | `Bearer CRON_SECRET` | `{status, snapshot_id?, size_bytes?, duration_ms?, schema_version?, error?}` | `204`; `404` desconocido; `409` ya terminado |
| `GET /api/v1/maintenance/backups/{id}/target` | `Bearer CRON_SECRET` | — | la URL una vez y se borra; `404` si no hay |
| `GET /api/v1/backups` | sesión admin | — | runs recientes, último simulacro, espacio usado, ajustes efectivos |
| `POST /api/v1/backups/run` | sesión admin | `{trigger:'manual'}` | `202` con run id; `409` en curso |
| `POST /api/v1/backups/drill` | sesión admin | `{snapshot:'latest'|id}` | `202` |
| `POST /api/v1/backups/verify` | sesión admin | — | `202` |
| `POST /api/v1/backups/restore` | sesión admin | `{snapshot, target_url}` | `202`; `400` si `target_url` es producción |
| `GET /api/v1/backups/{id}/runbook` | sesión admin | — | `200 text/markdown` |

Todas las rutas del panel son `admin`, pasan por el door (rate limit, auditoría) y usan zod estricto
en el borde. Las de `maintenance` no pasan por el door: el llamante es un cron con secreto, igual que
`module-jobs`.

## 9. Interfaz

**`/panel/settings` → sección «Backups»**: frecuencia, hora, retención y umbral del simulacro. Es la
página genérica del catálogo: sin UI nueva salvo las etiquetas de la categoría.

**`/panel/backups`** (nueva entrada de navegación):

1. Cabecera de estado: último backup (hace X, tamaño), último simulacro (edad y badge rojo si supera
   el umbral), espacio usado de 10 GB, modo mantenimiento activo o no.
2. Acciones: *Backup ahora*, *Simulacro*, *Probar credenciales*.
3. Tabla de runs: fecha, trigger, estado, tamaño, versión de esquema, duración, quién.
4. Por fila: *Runbook* (copia el markdown con el snapshot rellenado) y *Restaurar en un destino…*
   (pide URL, confirma escribiendo el id del snapshot).

Todo el panel se localiza en los nueve idiomas, como el resto.

## 10. Operación y free tier

| Pieza | Consumo | Límite gratuito |
|---|---|---|
| GitHub Actions (repo público) | 96 ticks/día de ~5 s + 24 backups de ~1m30s | Minutos ilimitados |
| R2 | Repositorio de ~5 MB; horario durante un año ≈ 150 MB | 10 GB, egress gratis |
| B2 (segunda copia) | Otros ~5 MB | 10 GB |
| Supabase | Sin cambios | — |

Precisión real: el cron de GitHub no es puntual (pedido 03:42, iniciado 04:46). Con tick de 15 min
la hora configurada es una ventana de ±15 min; se documenta así y no se promete exactitud.

## 11. Criterios de aceptación

- [ ] Con `backups.every=hourly`, dos ticks consecutivos dentro de la misma hora producen **un solo**
      run; pasada la hora, el siguiente tick lo reclama.
- [ ] Cambiar la hora en `/panel/settings` mueve el slot del backup diario sin tocar el YAML.
- [ ] La retención `last-n` con `keep_last=2` deja exactamente dos snapshots tras la poda.
- [ ] El historial muestra la versión de esquema del dump y el run manual aparece con su autor.
- [ ] Un run manual con otro en curso responde `409` y no crea fila.
- [ ] El simulacro programado restaura el último snapshot en el Postgres efímero y su resultado
      aparece en el panel; con el umbral superado, el badge pasa a rojo.
- [ ] *Probar credenciales* termina en verde y no escribe en el repositorio.
- [ ] Restaurar a un destino de staging devuelve el diff de filas por tabla; la misma acción contra
      la URL de producción responde `400` y no lanza nada.
- [ ] La URL de destino no aparece en ningún log, respuesta ni fila después de terminar.
- [ ] Con `instance.maintenance_mode` activo, un `POST` de producto responde `503 maintenance` y un
      `GET` sigue sirviendo; el cron de backups sigue funcionando.
- [ ] El runbook generado contiene el id de snapshot elegido y ninguno de los secretos.
- [ ] Con el segundo bucket configurado, `restic snapshots --repo2` lista la última copia semanal.
- [ ] `scripts/backup/backup.sh` sigue funcionando con variables de entorno, sin la app.

## 12. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un bug del tick duplica runs | Claim en una transacción con índice parcial sobre `status='running'`; el test lo fija |
| Un cambio de retención poda de más | El claim guarda la política resuelta; la poda usa la del run; `--prune` es lo último |
| El PAT caduca y el panel deja de lanzar | El backup programado no depende del PAT; la prueba de credenciales y el badge lo delatan |
| Restaurar a un destino con la app en marcha | El panel exige escribir el id del snapshot y ofrece activar mantenimiento antes |
| La segunda copia comparte credencial | Misma contraseña restic (en el gestor); buckets y claves S3 distintos |

## 13. Puertas

- [ ] Spec aprobada (este documento).
- [ ] Plan aprobado (`docs/superpowers/plans/2026-12-04-backups-config.md`).
- [ ] PAT fine-grained creado y `GITHUB_DISPATCH_TOKEN` en Vercel.
- [ ] Segundo bucket y sus secretos.
- [ ] Aceptación del propietario en staging.
