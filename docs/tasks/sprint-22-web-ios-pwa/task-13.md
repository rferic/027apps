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

## Reproducibilidad de los E2E (2026-12-07, revisión del coordinador)

El 18/18 no era reproducible con el comando crudo. Dos causas, ninguna de producto:

1. **Servidor ajeno en 3003.** `playwright.config.ts` reutilizaba cualquier servidor en 3003
   (`reuseExistingServer: true`). En este equipo 3003 lo ocupaba otro checkout del monorepo
   (`/Users/ericrf/Sites/027apps`, `main` en `26f11a7b`, anterior al sprint 21): su `/` trae la
   maqueta de panel hecha a mano (`window`/`topbar`/`kpis`) y no tiene `/app` (404). De ahí las 6
   caídas de `web-client` (offline, manifest, rutas iOS/Android y login) y las 3 de `landing`
   (a 320 px, cajas de 110/82/82 con scrollWidth 187/130/173; y seis pestañas contra cinco).
   El desbordamiento nació en `73377664` (2026-11-11, primera landing con la maqueta de panel) y
   **ya está corregido** en la rama por `597b7756` (2026-12-06, sprint 21: la captura real sustituye
   a la maqueta), también en `origin/main` (`57955aa0`). No se toca aquí: no es regresión del 22.
2. **`.next` de producción compartido con `next dev`.** Tras `pnpm --filter admin build`, el servidor
   de desarrollo arrancaba sobre los chunks de producción: el cliente no hidrataba, el formulario de
   invitación se enviaba de forma nativa en bucle y agotaba el límite de 60 páginas/2 min de
   `invite-page`; el login hacía lo mismo. El test offline no tenía nada que ver y pasa solo cuando
   apunta al servidor correcto.

**Arreglo del harness.** `playwright.config.ts` levanta su propio servidor en el puerto 3103 con
`NEXT_DIST_DIR=.next-e2e` (distinto de `.next`) y `reuseExistingServer: false`; `global-setup.ts`
comparte la URL con `e2e/target.ts` y limpia `rate_limit_counters` de `invite-page:%` al empezar;
`.next-e2e`, `test-results` y `playwright-report` quedan ignorados por git y eslint. En CI el
`E2E_BASE_URL` exportado sigue desactivando el `webServer`, así que el flujo de CI no cambia.

**Comando reproducible** (con el stack local en 54321/54322), desde la raíz:

```bash
pnpm --filter admin build
set -a; . apps/admin/.env.local; set +a
cd apps/admin && npx playwright test --reporter=line
```

Salida: `18 passed (41.9s)`. También funciona sin `cd`, desde la raíz, con
`pnpm --filter admin e2e` (misma suite). Para apuntar a un servidor ya levantado:
`E2E_BASE_URL=http://127.0.0.1:<puerto> pnpm --filter admin e2e`.

**Pendiente.** Auditoría de seguridad (la hace otro revisor) y la verificación manual en un iPhone
real: instalar desde `/app`, cerrar y abrir en standalone, iniciar sesión, OweNo, NotNow y el aviso
de actualización del service worker.

## Auditoría de seguridad: hallazgos de la PWA resueltos (2026-12-07)

La mitad PWA de la auditoría (H1, H2 y H9) se corrigió y verificó; el detalle está en
`task-02.md`. La caché ya no guarda documentos ni payloads: la navegación va a red y cae solo en
`/app/offline`, `cacheFirst` se limita a estáticos con hash y se purga toda `caches` al cerrar
sesión o cambiar de usuario. La segunda mitad del informe (H3 a H8: topes del SSE, guard de
escritura de `/app`, CSV por ruta propia, reintento del canal, revalidación de acceso y
`app.live_updates` solo para `super_admin`) se corrigió en `task-14.md` y `task-08.md`. Sigue
pendiente la revisión de seguridad de la cookie, el CSRF y la CSP y la verificación manual en un
iPhone real.

## Auditoría de seguridad (2026-12-07)

Independiente, sobre `git diff origin/main...HEAD`. Resultado inicial: **1 alto, 4 medios, 4 bajos**,
ningún crítico. Corregidos en `14d904c0` (H1, H2, H9) y `a7881633` (H3–H8); un segundo revisor
confirmó los nueve **cerrados** con evidencia y la suite en verde (1 960 tests).

| # | Severidad | Hallazgo | Cierre |
|---|---|---|---|
| H1 | alta | el service worker cacheaba HTML autenticado y la caché sobrevivía al logout | navegación solo a red, `/app/offline` único fallback, purga en logout y cambio de usuario |
| H2 | media | RSC y redirecciones cacheadas | `cacheFirst` limitado a estáticos con hash; RSC y 3xx excluidos |
| H3 | media | SSE sin tope por identidad | 3 por identidad, 30 por pantalla, 30 por IP, `429` con `retry-after` |
| H4 | media | mutaciones de `/app` fuera del door (sin `write_per_min` ni mantenimiento) | guard compartido `appWriteBlock` en todas |
| H5 | media | 3 MB para todas las server actions | vuelta a 1 MB; CSV en handler propio de 2 MB con mismo origen |
| H6 | baja | `EventSource` cerrado sin reintento | backoff y caída a revalidación por foco |
| H7 | baja | acceso al canal comprobado solo al conectar | revalidación cada 60 s con cierre |
| H8 | baja | `app.live_updates` no era `superAdminOnly` | marcado, con test |
| H9 | baja | `start_url` fuera del scope | `/app/` dentro de `/app/` |

**Conforme sin hallazgos:** gate de `/app`, cookies y sesión, CSRF, validación del CSV, deep link,
dependencias y CSP.

**Observaciones fuera de la tabla, anotadas no corregidas:** la caché `v2` de una instalación previa
sobrevive hasta la activación del worker nuevo o la primera purga; `/icons/` y `/brand/` se cachean
sin hash (activos públicos); y el importador Splitwise del **panel** anunciaba 2 MB bajo un límite de
1 MB, desajuste preexistente que pasa al backlog.
