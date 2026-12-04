---
id: sprint-19-task-12
titulo: Landing, auditoría y cierre
area: docs + web + app
estado: finalizada
plan: docs/superpowers/plans/2026-11-27-todo.md
spec: docs/superpowers/specs/2026-11-27-todo.md
fuente: docs/tasks/sprint-19-todo/README.md
---

**Objetivo:** Fichas públicas del módulo con estado real y captura de demo, auditoría OWASP por otro agente y cierre del sprint.

**Ficheros:** `docs/ai/landing.md` · `apps/admin/src/components/landing/{app,self-host}-landing.tsx` · `apps/admin/src/lib/landing/metadata.ts`

**Hecho cuando:** La landing no promete nada que no exista; sin hallazgos críticos/altos; checks de CI en verde.


**Hecho (2026-11-28):** NotNow está en `/` (fila «02 / NotNow», cuatro características, maqueta con
datos de demo y la marca `In development`) y en `/self-host` (tarjeta del panel, mismo estado), con
`docs/ai/landing.md` actualizado y las 31 cadenas nuevas traducidas a los 9 idiomas. Auditorías de
calidad, estilo y seguridad hechas; sus hallazgos altos y medios corregidos y re-verificados.

**Hecho también (2026-12-04):** el propietario aceptó NotNow sobre el APK de staging, así que la
píldora «In development» se retiró de `/` y `/self-host` y la tabla de `docs/ai/landing.md` pasa el
módulo a `available`. No queda nada pendiente de esta tarea.

**Cierre (2026-12-04):** aceptada por el propietario en staging y publicada en v0.23.0–v0.23.1.
