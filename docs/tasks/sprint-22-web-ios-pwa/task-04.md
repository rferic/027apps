---
id: sprint-22-task-04
titulo: Cimiento del cliente
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** tener el esqueleto navegable del cliente web con sesión, idioma, tema y estados, sin
pantallas de negocio.

**Ficheros:** `apps/admin/src/app/app/layout.tsx` · `apps/admin/src/app/app/(tabs)/layout.tsx` ·
`apps/admin/src/components/app/{shell.tsx,tabs.tsx,states.tsx,providers.tsx}` ·
`apps/admin/src/lib/app/session.ts`.

**Alcance:** tres pestañas (Inicio, Módulos, Ajustes) con el botón atrás del navegador funcionando;
sesión por cookie con `@supabase/ssr`, sin token en JavaScript; idioma por cookie y
`Accept-Language`; tema claro/oscuro y `prefers-color-scheme`; estados de carga, vacío, error y sin
red; `100dvh` y `env(safe-area-inset-*)`.

**TDD:** sin sesión redirige al alta; `user` y `admin` ven lo mismo (no hay UI administrativa); el
idioma de la cookie manda sobre `Accept-Language`; el estado sin red no muestra datos inventados.

**Hecho cuando:** se navega entre las tres pestañas en un marco de 390 px, en claro y oscuro, y
`pnpm i18n:check` pasa con las cadenas nuevas.
