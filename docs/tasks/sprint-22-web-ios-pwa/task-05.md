---
id: sprint-22-task-05
titulo: Inicio y módulos
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que la primera pantalla diga lo mismo que la app Android: quién eres, qué módulos
tienes y qué hay pendiente.

**Ficheros:** `apps/admin/src/app/app/page.tsx` · `apps/admin/src/app/app/modules/page.tsx` ·
`apps/admin/src/components/app/home/` · `apps/admin/src/components/app/modules/`.

**Alcance:** perfil y saludo desde `/me`, tarjetas de resumen de `/me/dashboard` y rejilla de
`/me/modules` con apertura por clave. Los «widgets» del servidor se muestran como tarjetas, no como
widgets de iOS. Estado vacío cuando no hay módulos instalados.

**TDD:** sin módulos muestra el vacío y no una rejilla vacía; un módulo desactivado no aparece; una
clave desconocida devuelve 404 con estado legible.

**Hecho cuando:** con una cuenta real se ven los dos módulos y el orden que fija el panel.
