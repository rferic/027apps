---
id: sprint-22-task-04
titulo: Cimiento del cliente
area: web
estado: test 2026-12-07 · verificado por el coordinador; falta la comprobación en iPhone real (puerta de cierre)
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

**Estado (2026-12-07):** implementado en `cca2c715`. Rutas reales `/app`, `/app/modules` y
`/app/settings`, barra M3 de 80 px, sesión por cookie reutilizada del panel, idioma por
`027_locale` y `Accept-Language`, tema desde perfil y cookie, y estados de carga, vacío, error y sin
red con cadenas en los nueve idiomas.

La sesión se resuelve **en el proxy** (`isAppPage` → 307 a `/login` sin sesión), no en el layout: un
`redirect()` de layout serviría el 200 con el cascarón primero. `/app/manifest.webmanifest`,
`/app/sw.js` y `/app/offline` quedan públicos porque se resuelven antes de ese gate, con su CSP
aplicada.

Verificado por el coordinador: lectura del cambio de `proxy.ts` y del early-return de rutas
públicas; 22 tests del cimiento y el shell ejecutados a mano. `pnpm lint` 0 errores, `tsc`, 1585
tests, build e `i18n:check` en verde según el worker.

**Corrección `ee682237`:** el aviso de actualización era `fixed bottom-0` y tapaba la barra de
pestañas; ahora flota en `calc(80px + env(safe-area-inset-bottom))`, con test que ata el desfase a la
altura real de la barra.

**Pendiente:** comprobación en un iPhone real de las tres pestañas, el gesto de atrás de Safari, el
tema y el aviso de actualización. Puerta de cierre (tarea 13).
