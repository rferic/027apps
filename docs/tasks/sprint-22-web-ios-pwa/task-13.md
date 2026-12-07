---
id: sprint-22-task-13
titulo: Landing, documentación y cierre
area: web + docs
estado: test 2026-12-07 · landing, docs y e2e entregados; auditoría de seguridad e iPhone real pendientes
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

## Cierre de implementación (2026-12-07)

**Landing y docs honestos.** `/` presenta la app de iPhone como instalable (sección iPhone: Safari
→ Compartir → Añadir a pantalla de inicio) y `/self-host` incluye la app web de iPhone en la
instancia. En Android `/` no ofrece la web: solo el deep link `zero27apps://open` y el APK. La
tabla de `docs/ai/landing.md` marca como `available` la PWA de iPhone y la actualización en vivo;
push web (tarea 12) y consumo del proveedor (tarea 15) siguen `planned` y no se anuncian.
`robots.txt` bloquea también `/app`.

**E2E (`apps/admin/e2e/web-client.spec.ts`).** `/` y `/panel` no emiten `<link rel="manifest">`;
`/app` sí, con `scope`/`start_url`/`id` en `/app/` y `Service-Worker-Allowed: /app/`; UA Android
recibe la entrada a la app y ningún enlace a `/app`; UA iOS con sesión acaba en `/app`; `/app/offline`
carga sin sesión; once vistas de `/app` no tienen scroll horizontal a 390 px. Se corrigió además
`requests.spec.ts`: esperaba `getByText("Approved")`, que también coincide con la pestaña de filtro,
y navegaba antes de que el POST de aprobación terminara (lo abortaba y dejaba la solicitud pendiente);
ahora espera la respuesta 200 real.

**Accesibilidad.** Objetivos táctiles de 44 px comprobados en e2e (pestañas, FAB, tarjetas, ajustes y
NotNow) y en el contrato CSS; foco visible en 31 reglas `:focus-visible`, sin `outline: none`, con una
comprobación de teclado en e2e. **Contraste conocido:** el acento sobre el lavado del gradiente baja a
~3,6:1 en claro; es el resultado del 24 % que aplica la app Android y se corrige bajando el gradiente
allí, no solo en el espejo web. Queda anotado en `app.css` y en el `README.md` del mockup; no se
corrige en esta tarea.

**Verificación.** `pnpm lint`, `pnpm tsc`, `pnpm --filter admin test` (1939), `pnpm --filter admin
build`, `pnpm i18n:check` y `pnpm --filter admin e2e` (18/18) en verde contra el stack local.

**Pendiente.** Auditoría de seguridad (la hace otro revisor) y la verificación manual en un iPhone
real: instalar desde `/app`, cerrar y abrir en standalone, iniciar sesión, OweNo, NotNow y el aviso
de actualización del service worker.
