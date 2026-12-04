---
id: sprint-19-todo
titulo: Módulo Tareas — post-its por grupo, solicitudes y power
area: producto
estado: cerrada 2026-12-04 · v0.23.0–v0.23.1 publicadas · PR #242
spec: docs/superpowers/specs/2026-11-27-todo.md
plan: docs/superpowers/plans/2026-11-27-todo.md
mockup: docs/mockups/todo/index.html
estado_modulo: docs/tasks/sprint-19-todo/state.md
---

# Sprint 19 — Módulo NotNow

Segundo módulo de la plataforma. Un post-it dentro de un grupo: está pendiente o hecho, se crea
libre o puesto a alguien, y el grupo puede activar **power** para repartir puntos por temporadas.
No es un kanban.

**Referencia funcional:** `~/Sites/027apps-legacy/apps/todo` (lo reutilizable y lo descartado está
en `state.md` §2). **Identidad:** `todo` / «Tareas» / indigo, logo *lista con checks*.

## Decisiones cerradas (propietario, 2026-11-27)

- **Los grupos son de NotNow, no de OweNo:** entidades, miembros y permisos separados, sin
  dependencia entre módulos. Nada de listas comunes.
- Grupos propios creados por los usuarios; cada usuario tiene su grupo personal (un solo miembro) y
  sin power. Power **por grupo y aislado**; el de un grupo no toca el de otro.
- Una sola persona por tarea. **Sin privilegios de creador:** libre la edita cualquiera del grupo;
  asignada, solo su dueño, que además es el único que la completa.
- Pedir una tarea ajena = solicitud con **botones en el push** y bandeja en la app; caduca a
  **24 h**; decide el dueño actual.
- Recurrencia: la **misma** tarea se reinicia, con historial por periodo.
- Power opcional: infinito (cierre manual) o temporada semanal/mensual/anual; al cerrar, ranking
  con puntos y tareas hechas, archivo y reset. **Contador, no libro de puntos.**
- Deshacer resta puntos (solo en la temporada abierta); una tarea hecha no se borra.
- Avisos: creación, asignación, devolución, vencimiento, completar (**al grupo**), solicitud y
  resolución. Nunca al actor. **Cuatro tipos** silenciables por móvil en el Core.

## Tareas

| # | Tarea | Área | Entregable | Depende |
|---|---|---|---|---|
| 01 | Contrato, paquete y base de datos | sql + core | manifest válido, DDL `up`/`down`, RLS, instalación limpia | — |
| 02 | Dominio: grupos, miembros y grupo personal | core | `groups.ts` + matriz de permisos | 01 |
| 03 | Dominio: tareas | core | `tasks.ts` (crear, editar, borrar, coger, soltar, completar) | 02 |
| 04 | Dominio: recurrencia y ocurrencias | core | `recurrence.ts` (periodos, historial, cierre) | 03 |
| 05 | Dominio: solicitudes, completar y deshacer | core | `requests.ts` + deshacer con resta | 03 |
| 06 | Dominio: power, temporadas y job | core + sql | `power.ts`, `job_hourly`, resultados archivados | 04, 05 |
| 07 | API `/api/v1/todo` | web | 26 operaciones con zod, scopes, idempotencia y rate limits | 06 |
| 08 | Eventos, avisos y push con acciones | core + app | 12 eventos, 4 tipos de aviso, botones en la notificación | 06 |
| 09 | Panel | web | `/panel/todo` y `/panel/todo/categories` | 07 |
| 10 | App Android | app | módulo, grupo, detalle, bandeja, power y resultados | 07, 08 |
| 11 | Widgets, demo, i18n y documentación | core + docs | widgets, `seed_demo`, 9 locales, docs por capacidad | 06 |
| 12 | Landing, auditoría y cierre | docs + web + app | fichas públicas, auditoría OWASP, PR | 09, 10, 11 |
| 13 | Planificación y vencimiento de tareas puntuales | módulo + panel + app | día en que se quiere y día límite con hora, aviso único | 10 |

Orden de ejecución: **01 → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 09 → 10 → 11 → 12 → 13**, con 08, 09 y
11 paralelizables tras 06.

## Puertas

- [x] Plan aprobado (2026-11-27).
- [x] UI aceptada en staging, sobre el APK de debug y con el propietario probándolo (2026-12-04).
- [x] Aceptación del resultado y orden de merge (2026-12-04).

## Cierre (2026-12-04)

**Publicado.** `staging → main` con el PR #242; releases **v0.23.0** (16:08) y **v0.23.1** (17:51),
ambas con el APK firmado. `main` en `1a90f428`. El módulo `todo` está **activo en producción**
(`public.module_registry`, 2 trabajos) y NotNow pasa a `available` en `/` y `/self-host`.

**Lo que cerró el sprint de verdad.** El propietario probó el módulo en staging y lo aceptó; las
auditorías de seguridad, calidad y estilo dejaron sus hallazgos corregidos, y la deuda que quedó
está aceptada con motivo en [`state.md`](state.md) §10.

**Hallazgo de cierre, ya corregido:** los trabajos programados del módulo **nunca se habían
ejecutado**, ni en staging ni en producción, desde que existe el despachador. Tres causas: la URL
del endpoint se leía de `secrets` cuando vive en `vars`, la ventana de reclamación (5 min) era menor
que la cadencia real de GitHub (unas 3 ejecuciones al día) y el alias de staging está tras Vercel
Authentication. Corregido en #245 (staging) y #247 (producción); `module_job_runs` de producción
tiene desde entonces `todo/hourly` y `todo/due` en `ok`.

**Seguimiento que no es de este sprint:** el cron de GitHub en este repositorio entrega entre una y
tres ejecuciones al día aunque se pida cada cinco minutos. Cualquier diseño que necesite puntualidad
—el tick de backups del sprint 20, por ejemplo— no puede colgar de él. Documentado en
[`docs/flows/cicd.md`](../../flows/cicd.md).
