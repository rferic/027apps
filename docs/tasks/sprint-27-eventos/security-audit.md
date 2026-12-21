# Auditoría de seguridad — Sprint 27 Dates (cierre, tarea 14)

**Fecha:** 2026-12-21 · **Ámbito:** `packages/dates` (código, dominio, puerto `EventLinkPort`,
DDL 1.0.0–1.3.0 y panel), `apps/admin/src/app/api/v1/dates`, `apps/admin/src/lib/dates*`,
`apps/admin/src/lib/mcp/dates*`, `apps/admin/src/app/app/dates`, `apps/admin/src/components/dates`
y `apps/admin/src/components/app/dates`, acciones de panel/PWA, widgets y el camino de entrega de
`dates.reminder` de Core (`packages/core/src/realtime/service.ts`, `packages/core/src/modules/jobs.ts`).
**Guía:** `docs/tasks/sprint-27-eventos/spec.md` (§5, §7, §8, §9, §13), `docs/ai/module-system.md`,
`docs/conventions/client-parity.md`.

## Resumen

**Sin hallazgos críticos, altos ni medios abiertos.** Se cerró un hallazgo alto de privacidad y
semántica de borrado en la entrega de recordatorios de una proyección `source` descartada. No se
encontró ninguna ruta que evite la puerta de autorización (`moduleKey: "dates"` y scopes
`dates:read`/`dates:read_write`), ninguna fuga de `notes`/`participantes` por MCP, ningún cruce de
audiencia en los casos de uso, ni bytes de fichero o secretos en el módulo.

| Tipo | Hallazgo | Severidad | Resolución |
|---|---|---|---|
| **Cerrado en T14** | Una proyección `source` descartada podía seguir notificando: `deleteEvent` dejaba `reminder_spec` intacto, `job_reconcile` (1.0.0) volvía a materializar sus recordatorios futuros y `job_remind` los reclamaba sin mirar `dismissed_at`. Un evento que el usuario descartó podía recibir push más tarde, contradiciendo «el descarte no revive» y la cancelación de recordatorios al borrar. | **Alta** (corregida) | El servicio limpia `reminder_spec = '[]'::jsonb` al descartar (`packages/dates/src/service.ts`). La migración 1.3.0 (`sql/004-demo.sql`) reemplaza `job_remind` y `job_reconcile` para ignorar archivados y descartados en reclamo, avance, cancelación y materialización; `004-demo.down.sql` restaura los cuerpos 1.2.0. Pruebas: `packages/dates/src/service.test.ts` (descarte vacía `reminder_spec`), `packages/db-tests/src/modules/dates-jobs.test.ts` (el aviso de una proyección descartada se salta sin notificar y `reconcile` no le crea recordatorios). |
| Residual aceptado | El selector de participantes (`GET /api/v1/dates/participant-candidates` y el caso de uso del panel/PWA) devuelve `id` y `display_name` de toda persona con acceso activo al módulo (incluidos administradores) a cualquier llamante con `dates:read`, aunque no comparta evento. | Baja / informativa | Es el contrato del selector (§9.1, endpoint 08): solo expone nombre visible y uuid, nunca correo ni perfil; los candidatos se leen de concesiones en TS, no de endpoints de administración. Aceptado por diseño. |
| Residual aceptado | La RLS del módulo aplica la audiencia (creador o participante con `user_id`) y asume la puerta de acceso del módulo en API/MCP/PWA, como el resto de módulos: un `authenticated` con el grant revocado conserva la política de lectura de las filas donde sigue siendo creador/participante. | Baja / informativa | El esquema `module_dates` no está expuesto por la API REST de Supabase, y todas las rutas (door, MCP, panel, acciones PWA) y la entrega push filtran el acceso activo (`module_registry` + `user_modules`/admin). Endurecer la RLS con `user_modules` es un cambio de plataforma común, fuera de T14. |
| Residual aceptado | Ventana de carrera de la entrega: si un participante sale después de que `job_remind` reclame el recordatorio y encole el aviso en `event_outbox`, pero antes de que Core despache el push, el aviso ya encolado puede entregarse en ese tick. | Baja / informativa | La audiencia se lee en el momento del reclamo y el outbox es at-least-once; la salida posterior ya borra su fila de participante y no entra en futuros reclamos. Aceptado como semántica de outbox existente. |
| Residual desempeño | `GET /api/v1/dates?from&to` selecciona los eventos del llamante y filtra el rango en memoria (`overlapsRange`), sin límite de filas. | Baja / informativa | Solo afecta a datos propios del llamante y a un rango acotado en la práctica; no es una fuga ni una ruta de escalada. Anotado para paginación/índice futuro. |

## Checklist OWASP (A01–A11)

| Control | Estado | Evidencia |
|---|---|---|
| **A01 · Autorización y RLS** | ✔ | Todas las rutas de `apps/admin/src/app/api/v1/dates/**` pasan por `handleEvents` (`withDoor` con `moduleKey: "dates"` y `dates:read`/`dates:read_write`); el MCP (`apps/admin/src/lib/mcp/dates.ts`) declara las cuatro tools del manifest con sus scopes y el Core valida la concesión contra ese mismo `moduleKey`. Los casos de uso (`packages/dates/src/service.ts`) filtran lectura, detalle, edición, borrado y salida por la audiencia (`created_by` o participante con `user_id`); solo el creador administra participantes; `leaveEvent` rechaza al creador con `owner_cannot_leave` y a un no participante con `not_found`. Las acciones de panel exigen `requirePanel("admin")`; las de `/app` exigen `requireAppSession`, `hasDatesAccess` y `appWriteBlock`. RLS activa en las cuatro tablas: tres políticas `SELECT` sobre la vista `dates_my_events` (creador/participantes, excluye archivados y descartados) y ninguna política de escritura; `dates_event_link_ops` queda sin políticas para `authenticated`. Pruebas: `packages/db-tests/src/rls/dates.test.ts` (aislamiento creador/participante/texto libre/ajeno, escritura denegada, traza oculta), `packages/dates/src/service.test.ts`, `apps/admin/src/app/api/v1/dates/routes.test.ts`, `apps/admin/src/lib/mcp/dates*.test.ts`. |
| **A01-RLS · Patrón canónico** | ✔ | Políticas con `using (id in (select event_id from dates_my_events))`; la vista filtra por `public.core_current_user_id()` y excluye `archived_at`/`dismissed_at`. El instalador revoca `EXECUTE` de todas las funciones del módulo a `authenticated` (solo quedan las `is_*` del patrón RLS); los widgets y hooks demo no son invocables directamente por sesión. `assertSafeModuleSql` valida cada SQL y los digests están fijados en `manifest.test.ts` y `dates.test.ts`. |
| **A02 · Criptografía y exposición de datos** | ✔ | El módulo no almacena ficheros, blobs, tokens ni secretos: solo título (≤120), notas (≤2000), formas de tiempo, zona, participantes (nombre ≤80 y `user_id` opcional), recordatorios y referencia de origen. Las respuestas MCP eliminan `notes` y `participants` (`publicEvent`), y `dates_list_upcoming`/`create`/`update` nunca los exponen; las pruebas de MCP comprueban que una nota secreta no sale y que las respuestas no contienen esas claves. El push `dates.reminder` solo lleva `resource_id`, `title` recortado a 80, `value`, `unit` y `starts_at`; nunca notas, participantes, correos ni tokens. Sin `console.log` en el código del módulo. |
| **A03 · Inyección y validación** | ✔ | `zod` estricto en bordes REST/MCP/PWA y validación temporal compartida (`resolveEventTime`, `armReminders`, `assertSourceDateUnchanged`) en los casos de uso; todas las consultas usan parámetros `$n`; el filtro `q` de candidatos escapa `%`, `_` y `\\` antes del `ILIKE` y limita a 100 resultados; el panel y la PWA pintan texto con React (sin `dangerouslySetInnerHTML`/`innerHTML` en componentes de Dates). `updateEvent` rechaza cualquier campo de fecha en una proyección `source` con `source_managed`; `create` no acepta `kind: source`; el puerto valida la terna y el formato de `startsAt`. |
| **A04 · Diseño inseguro y abuso** | ✔ | Límite de tasa por identidad en cada ruta (lecturas 120/min, escrituras 60/min) y por el `appWriteBlock` común en acciones PWA; idempotencia opcional (`Idempotency-Key` / `idempotency_key`) con payload distinto → `conflict`; topes de entrada zod (participantes ≤100, recordatorios ≤10 y ajuste `max_reminders` 1–10, título 120, notas 2000, `days` 1–365); el job de recordatorios reclama ≤200 filas y corta a ≤400 avisos contando destinatarios, sin duplicar por destinatario; `reconcile` avanza ocurrencias anuales y poda retención (365 días terminales, 30 días archivados). `dates_create/update/delete` son `write` y pasan por los mismos casos de uso que la API; `dates_delete` queda `exposure: optional`. |
| **A05 · Configuración segura** | ✔ | Ajustes `default_reminder_value`, `default_reminder_unit` y `max_reminders`: `is_public: false`, `is_secret: false`, `mcp_access: "read"`; sin conectores, almacenamiento ni secretos en el manifest. La zona horaria se toma de `localization.timezone` de la instancia y se congela en cada evento. Los hooks demo solo se ejecutan desde el dataset de Core con `demo.enabled` y se rechazan en producción salvo `ALLOW_DEMO_DATA=true`; siembran títulos fijos `Demo · …` y `clear_demo` borra solo esos títulos. |
| **A06 · Dependencias y suministro** | ✔ | T14 no añade dependencias ni cambia el lockfile. El paquete usa `zod` y el workspace Core/i18n ya fijados; sin binarios nativos ni scripts de instalación nuevos. |
| **A07 · Autenticación y tokens** | ✔ | El módulo no emite credenciales propias: reutiliza sesión Supabase, claves API con scopes y OAuth de Core. El deep link de push `dates.reminder` abre el evento por `resource_id` (uuid del evento) y no transporta tokens ni datos sensibles; el cliente Android/PWA resuelve el evento con su sesión y la API vuelve a comprobar audiencia. |
| **A08 · Integridad de datos** | ✔ | Manifest 1.3.0 con digests `up`/`down` comprobados en `manifest.test.ts`; migración 1.3.0 idempotente (`create or replace`) y `down` restaura los jobs 1.2.0 y elimina los hooks demo. La terna `(source_module_key, source_record_id, source_field)` es única incluso tras el descarte; editar un evento de origen no puede tocar su fecha; el borrado de un evento `source` no lo revive y `remove` libera la terna; los jobs ignoran archivados y descartados; la retención y los checks de las tres formas de tiempo siguen en sus migraciones originales. |
| **A09 · Registro y monitorización** | ✔ | Cada edición guarda `last_edited_by`/`last_edited_at`; la traza del puente registra actor, operación, resultado y código en `dates_event_link_ops` (no legible por `authenticated`); los errores de dominio se mapean al envelope ADR 0007 sin SQL ni valores de fila; no hay `console.log` ni logs de contenido de eventos/notas en el módulo. Las acciones de administración del panel siguen el patrón auditado de Core. |
| **A10 · SSRF** | ✔ | Dates no hace peticiones salientes ni acepta URLs: el puerto de eventos enlaza por claves dentro de la misma base, los widgets son SQL local y las notificaciones push salen por el camino FCM ya existente de Core (host fijo). No hay descargas ni renderizado de HTML aportado por usuario. |
| **A11 · Cliente Android y PWA** | ✔ | T14 no modifica código Android/PWA (solo textos de landing en i18n); la auditoría revisó que `DatesScreen`/`DatesModel` y `DateDtos` no registran tokens/notas ni abren WebViews, que las acciones PWA de `/app/dates` repiten sesión, acceso al módulo, presupuesto de escritura y casos de uso, y que el selector/referencia de origen se pinta como texto React. El APK firmado con Dates queda pendiente de publicación en la próxima release. |

## Pruebas y comandos observados

- `bash scripts/verify-local.sh` — **bloqueado por entorno**: `exit 2`, «missing
  /Users/ericrf/orca/workspaces/027apps/sprint-27-t14-landing-audit/apps/admin/.env.local (the
  local admin env)». No se ejecutó contra la instancia local del propietario ni se tocó su
  `.env.local`; se hicieron las comprobaciones equivalentes que sí pueden correr sin ese fichero.
- `SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm --filter db-tests
  test src/modules/dates-jobs.test.ts` — **10/10 en verde**, incluidas las pruebas nuevas de
  proyección descartada en `remind` y `reconcile`.
- `SUPABASE_DB_URL=... pnpm --filter db-tests test src/modules/dates.test.ts
  src/rls/dates.test.ts` — **4/4 en verde** (instalación 1.3.0, desinstalación limpia, migraciones
  y aislamiento RLS).
- `SUPABASE_DB_URL=... pnpm --filter db-tests test src/modules/dates-source.test.ts
  src/modules/dates-port.test.ts src/modules/dates-widgets.test.ts` — **18/18 en verde** (terna,
  descarte, puerto, widgets).
- `SUPABASE_DB_URL=... pnpm --filter db-tests test src/demo/service.test.ts -t "shipped Dates"` —
  **1/1 en verde** (siembra idempotente y limpieza de los cuatro eventos demo con sus cuatro
  recordatorios y cinco participantes).
- `SUPABASE_DB_URL=... pnpm --filter db-tests test src/demo/service.test.ts` completo — 2 fallos
  **preexistentes de la base local del propietario**, ajenos a T14: la suite asume una base limpia
  y en la instancia local hay módulos activos (`finances`, `owe-no`, `todo` además de `dates`) y
  un perfil `demo.%` extra (`expected 4 to be 3`). No se reseteó la base local; la prueba de Dates
  se ejecutó por nombre y pasó.
- `pnpm --filter @027apps/dates test` — **10 ficheros, 146 tests en verde** (manifest/digests/SQL,
  dominio, servicio, panel, puerto).
- `pnpm --filter admin test -- src/components/landing` — **344 ficheros, 2687 tests en verde**
  (incluye landing/logo nuevos y todas las suites de admin).
- `pnpm --filter @027apps/core test` — **70 ficheros, 1078 tests en verde**.
- `pnpm --filter @027apps/i18n test` — **4 ficheros, 26 tests en verde**.
- `pnpm tsc` — 9 proyectos en verde (Core, i18n, dates, finanzas, todo, owe-no, db-tests, admin y
  test-utils).
- `pnpm lint` — **0 errores**; 19 avisos preexistentes (ninguno en los ficheros nuevos tocados por
  T14; los de `self-host-landing.tsx` son `<img>` de las capturas ya existentes).
- `pnpm --filter admin build` — compilación de producción correcta (Next 16.4.5, 140 páginas).
- `pnpm check:openapi` — `openapi.json` al día, 196 operaciones de ruta y 254 documentadas
  coinciden (58 aliases deprecated).
- `pnpm check:ai-docs` — OK (manifest 1.2.0 del contrato de módulos, 5 punteros).
- `pnpm mcp:catalogue:check` — snapshot `docs/mcp/catalogue.snapshot.json` al día (cuatro tools de
  Dates).
- `pnpm i18n:scan` + `pnpm i18n:check` — 1898 cadenas en 9 locales, OK; las 12 claves nuevas de
  landing están traducidas en los nueve idiomas.
- `pnpm install --frozen-lockfile` — instalación limpia del worktree antes de las comprobaciones.

## Pendiente / notas para el cierre

- Ejecutar `scripts/verify-local.sh` en un entorno con `apps/admin/.env.local` y el dev server
  arrancado (y, si se quiere el camino feliz de Dates, añadir su recorrido al script en otra
  tarea; T14 no modificó el script).
- Capturas reales de Dates (panel/app/PWA) para `/`, `/self-host` y `docs/ai/landing.md`, anotadas
  en `docs/tasks/backlog.md`; la landing actual usa solo logo y texto para no fingir una captura.
- El APK firmado con Dates (T11) queda pendiente de su release; la landing enlaza la última
  release existente sin prometer una versión concreta.
