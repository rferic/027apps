# Plan — NotNow: planificación/vencimiento y nombre público multidioma

**Fecha:** 2026-11-29
**Spec:** [`docs/superpowers/specs/2026-11-29-todo-planning.md`](../specs/2026-11-29-todo-planning.md) (aprobada 2026-11-29)
**Flujo:** [`docs/flows/feature.md`](../../flows/feature.md)
**Estado:** Borrador para aprobación del propietario

## 1. Objetivo

Entregar las dos features aprobadas en la misma spec, **en dos ramas y dos PRs independientes**:

- **A — Planificación y vencimiento** (`feat/todo-planning`): una tarea puntual puede llevar día
  o día+hora de planificación y de vencimiento, con dos avisos push y su orden/filtro.
- **B — Nombre público multidioma** (`feat/module-public-names`): el nombre público de cada
  módulo se fija por idioma desde el panel; lo no rellenado vuelve al nombre de fábrica. Sustituye
  el nombre único de #169 antes de promocionarlo.

B puede ir primero (rehace algo ya en staging y sin promocionar); A es más grande y termina en un
APK nuevo.

## 2. Precondiciones

- [x] Spec aprobada por el propietario (2026-11-29).
- [ ] Plan aprobado por el propietario (puerta de este documento).
- [x] Staging sano y NotNow instalado (sprint 19 cerrado).

## 3. Parte A — pasos

### A1. Migración del módulo `1.7.0` (`packages/todo/sql/007-planning.sql`)

- `planned_on date`, `planned_time time`, `due_time time`; `planned_notified_at timestamptz` y
  `due_notified_at timestamptz` para la idempotencia de los avisos con hora.
- `check (planned_time is null or planned_on is not null)`, ídem `due_time`/`due_on`.
- Extender el check de recurrencia: `recurrence = 'none' or (planned_on is null and due_on is
  null)`.
- `down` simétrico; digests recomputados con `sha256`.
- Manifest `1.7.0`: nueva migración, evento `todo.task_planned`, job `job_due`;
  `docs/events.md`, `docs/api.md` y `README.md` actualizados.

### A2. Dominio (`packages/todo/src/domain/`)

- `schemas.ts`: `planned_on`, `planned_time` (`^([01]\d|2[0-3]):[0-5]\d$`), `due_time`; hora sin
  fecha → `validation_failed` con `fieldErrors`.
- `tasks.ts`: crear/editar los cuatro campos (solo puntuales), orden por planificación y luego
  vencimiento, filtro `planned`.
- `overdue.ts` (o `reminders.ts` nuevo): vencida por instante (`(due_on + due_time) at time zone
  g.timezone`), aviso planificado una sola vez, dedupe planificado/vencido en el mismo instante.
- Tests unitarios de las reglas puras (fecha+hora local, orden, validaciones).

### A3. API (`apps/admin/src/app/api/v1/todo/**`)

- Los cuatro campos en create/patch y en el DTO; `planned=1` en el listado.
- OpenAPI (`packages/core/src/openapi/todo.ts` + regenerado) con los nuevos campos y el filtro.
- Tests de ruta: hora sin fecha 400, fecha real obligatoria, filtro y orden.

### A4. Avisos

- `job_due` en el manifest y su función SQL: barrido de planificaciones y vencimientos ya pasados
  sin avisar, idempotente.
- Workflow `module-jobs.yml`: cron cada 5 minutos (hoy horario), documentado en `docs/flows/` si
  cambia la cadencia.
- El barrido de lectura (`notifyOverdue`/`notifyPlanned` al abrir grupo o tarea) queda de red de
  seguridad.

### A5. App Android

- `TodoTaskSheet`: bloques «Planificar» y «Vence», cada uno fecha + interruptor de hora.
- `TodoGroupScreen`: etiquetas `Plan: …` / `Vence: …`, color vencida por instante, filtro
  «Planificadas».
- `TodoDtos`/`ApiClient`: campos y `planned=1`.
- `Strings.kt`: textos nuevos en los 9 idiomas.
- Tests: helpers puros (formato/vencida/orden) y cliente (query).

### A6. Panel

- `packages/todo/admin/overview/page.tsx`: columnas de planificación y vencimiento (día u hora).

### A7. Demo

- `packages/todo/sql/005-demo.sql`: una tarea demo con día y otra con día+hora, para que la demo
  enseñe la feature. Sin migración nueva: actualizar el SQL y su digest si aplica.

### A8. Versión y docs

- Subir la app a `0.23.0` / `2300` con entrada de changelog en los 9 idiomas.
- `docs/tasks/` con la tarea nueva del sprint en curso, `estado: en curso` al arrancar.

### A9. Verificación

```bash
pnpm --filter @027apps/todo tsc
pnpm --filter @027apps/todo test
pnpm --filter admin tsc
pnpm --filter admin lint
pnpm --filter admin test
pnpm check:openapi
pnpm i18n:check
SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  pnpm --filter db-tests exec vitest run src/modules/todo-tasks.test.ts src/modules/todo-jobs.test.ts
cd apps/android && ./gradlew :app:testDebugUnitTest :app:assembleDebug
```

Criterios: los 10 de la parte A de la spec, con evidencia de la salida.

## 4. Parte B — pasos

### B1. Migración del Core (`supabase/migrations/0042_module_public_names.sql`)

- `alter table public.module_registry add column public_names jsonb not null default '{}'`.
- Copiar `public_name` (si existe) a **todos** los idiomas soportados; después `drop column
  public_name`.
- Sin cambios de RLS ni grants (misma tabla).

### B2. Servicio del Core (`packages/core/src/modules/`)

- `ModuleView`: `public_names: Record<locale, string>`, `default_name`, y `name` resuelto.
- `updateModule` + `moduleUpdateSchema`: `public_names` (mapa de los 9 idiomas, 1–60 recortado,
  `null`/vacío borra la entrada, idioma desconocido `validation_failed`).
- `toModuleView(row, branding, locale)`: `name = public_names[locale] ?? row.name`.
- Tests: resolución por idioma, sin fallback cruzado, upgrade conserva el mapa, validación.

### B3. Resolución por llamante

- `/api/v1/me/modules`: idioma del perfil del llamante (`profiles.locale`).
- `/api/v1/modules`: `?locale=` (el panel pasa el suyo); sin parámetro, el de la instalación.
- OpenAPI regenerado; tests de la resolución en cada ruta.

### B4. Panel

- `ModulePublicName`: lista de los 9 idiomas con input por fila, placeholder `default_name`,
  guardado con `public_names` y botón de volver al de fábrica por idioma.
- La ficha del módulo y el catálogo usan el nombre resuelto del idioma del panel.

### B5. Docs y verificación

- `docs/ai/module-system.md`: sección de nombre público → multidioma.
- Mismas suites que A9 sin Android (B no toca la app), más `db-tests` de módulos si aplica.

Criterios: los 6 de la parte B de la spec.

## 5. Orden y entrega

1. B primero: PR `feat/module-public-names` → staging; verifica el panel en staging.
2. A después: PR `feat/todo-planning` → staging; verifica app (build Dev) y panel.
3. Promoción a `main` de ambas con la versión que corresponda (A sube a 0.23.0; B no cambia la
   app). Tags y release con la puerta del propietario, como siempre.

## 6. Riesgos

- **Cadencia del job (A)**: pasar el workflow a `*/5` multiplica ejecuciones; medir minutos y, si
  molesta, dejar el cron horario y apoyarse en el barrido de lectura (peor precisión, documentada).
- **DST (A)**: probar el cambio de hora con una zona real (`Europe/Madrid`) en db-tests.
- **B toca datos existentes**: la copia a los nueve idiomas conserva lo que ya se ve; verificar en
  staging con un módulo renombrado antes del `drop`.
- **Dos PRs y una spec**: cada uno con su QA y auditoría; la spec es la referencia común.
