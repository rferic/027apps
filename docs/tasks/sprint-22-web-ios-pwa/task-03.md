---
id: sprint-22-task-03
titulo: Enrutado por plataforma
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que Android vaya siempre a la app y que iOS encuentre la PWA, sin que ninguno de los
dos vea una web que no le corresponde.

**Ficheros:** `apps/admin/src/lib/platform.ts` (o extensión de `src/lib/invite-variant.ts`) ·
`apps/admin/src/app/page.tsx` · `apps/admin/src/components/landing/download-button.tsx` ·
`apps/admin/src/app/download/android/route.ts`.

**Alcance:** Android en `/` recibe la app (deep link `zero27apps` y descarga del APK), sin opción
visible a la web; iOS recibe `/app` con la guía de «Añadir a pantalla de inicio»; escritorio sigue
en la landing. Se reutiliza la detección existente; no se añade librería.

**TDD:** UA de Android llega a la app; UA de iOS llega a `/app`; escritorio ve la landing; ninguna
respuesta de Android contiene un enlace a `/app`.

**Hecho cuando:** las tres rutas se prueban con agentes reales y la landing no cambia para
escritorio.
