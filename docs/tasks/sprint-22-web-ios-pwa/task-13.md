---
id: sprint-22-task-13
titulo: Landing, documentación y cierre
area: web + docs
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que lo publicado diga la verdad, y que el sprint cierre con pruebas de verdad.

**Ficheros:** `apps/admin/src/components/landing/app-landing.tsx` ·
`apps/admin/src/components/landing/self-host-landing.tsx` · `docs/ai/landing.md` ·
`docs/self-hosting.md` · `apps/admin/e2e/`.

**Alcance:** la landing presenta la web de iPhone como app instalable y deja de ofrecer la web en
Android; la tabla de capacidades marca lo entregado y lo que sigue en `planned`; E2E con viewport de
iPhone (instalar, sesión, OweNo, NotNow, aviso de actualización) y auditoría de seguridad de la
cookie, el CSRF y la CSP con SW y manifest.

**TDD:** E2E en verde; una visita a `/panel` no ofrece instalación; la landing no menciona web en
Android.

**Hecho cuando:** todo lo anterior pasa en `pnpm --filter admin e2e` y la verificación manual en un
iPhone real queda registrada en el `README.md` del sprint.
