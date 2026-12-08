# Corrección del propietario — en Android se va siempre a la app, nunca a la PWA

**Fecha:** 2026-12-08 · **Rama:** `fix/android-force-app-entry` · **PR:** [#294](https://github.com/rferic/027apps/pull/294) contra `staging`

**Regla del propietario:** en Android **no** se le ofrece la web ni se le instala la PWA; se le
lleva a la app nativa. La dirección original de
[`2026-12-06-web-ios-pwa-design.md`](../../superpowers/specs/2026-12-06-web-ios-pwa-design.md) §8 ya
lo decía: en Android siempre se va a la app, sin opción visible a la web. La **PWA es de iOS**:
en escritorio está la landing y no se ofrece instalar nada.

## Qué estaba mal (#290)

#290 se hizo con la lectura equivocada: trató como bug que Chrome en Android no ofreciera instalar
la PWA. No era un bug. Añadió una entrada de instalación con `beforeinstallprompt` que en Android
ofrece el cliente web, justo lo que la dirección prohíbe, y dejó `/app` accesible a pelo desde
Android porque `/` solo enrutaba la portada. La entrada tampoco tenía sentido en escritorio: la PWA
es de iOS y allí la vía es la guía de Safari.

Lo que #290 sí arregló de verdad y **se queda**: el contrato del manifiesto y del service worker
(`scope`, `start_url` e `id` en `/app`, `Service-Worker-Allowed: /app`, retirada del registro
anterior con scope `/app/`). Sin eso, la app instalada en iPhone abría fuera del control del worker.

## Superficies

| Superficie | Cambio |
|---|---|
| PWA (`/app`) | Android no la recibe: el proxy redirige cualquier página bajo `/app` a la entrada de la app en `/`. La entrada de instalación de Chromium se retira entera: la única guía es la de Safari en iOS. El manifiesto y el worker siguen como en #290. |
| Landing (`/`) | Sin cambios: Android ya recibía la entrada con el deep link y el APK, y sigue sin enlazar a `/app`. |
| Panel (`/panel`) | No cambia. |
| App Android | No cambia: consume el mismo esquema `zero27apps://open` y el mismo APK. |
| Escritorio | Sin cambios en la landing y sin entrada de instalación: `/app` se sirve a quien tiene sesión y no ofrece instalar nada. |
| i18n (9 idiomas) | Se retiran 3 cadenas que solo usaba la entrada retirada. Sin cadenas nuevas. |
| Contrato/OpenAPI | No cambia. |

## Qué se hizo

1. **Redirección en el proxy** (`apps/admin/src/proxy.ts`). Un `GET`/`HEAD` cuyo agente es Android y
   cuya ruta es una página bajo `/app` recibe un **307** a `/` antes de verificar la sesión:
   - **sin parpadeo**: no se transmite la cáscara del cliente; la decisión es del borde;
   - **sin coste**: no hay viaje a Supabase para una página que no se va a servir;
   - **sin bucles**: `/` en Android pinta `AndroidEntry`, que nunca redirige a `/app`;
   - **sin romper lo que no es una página**: `/app/api/*` queda fuera por `isAppPage` (el canal SSE
     contesta 401 por sí mismo), y `/app/manifest.webmanifest`, `/app/sw.js` y `/app/offline` son
     públicos y ya se devuelven antes. El navegador y el worker los piden sin agente de página.
2. **Fuera la entrada de instalación de Chromium** (`apps/admin/src/lib/pwa/install.ts`,
   `components/pwa/install-entry.tsx` y sus tests, el script inline de captura del layout de
   `/app`, el montaje en el layout de pestañas y el CSS de sus acciones). La PWA es de iOS: la
   única guía es la de Safari, que se queda, y `standalone` sigue ocultándola en la app instalada.
   Se retiran también las 3 cadenas que solo usaba esa entrada, en los 8 catálogos de idioma.
3. **Tests**: redirección de `/app` y de sus páginas hijas con agente Android (307 a `/`, sin crear
   cliente de Supabase y sin enlace a `/app` en la respuesta); `/app/api/stream`, `/app/sw.js`,
   `/app/manifest.webmanifest` y `/app/offline` sin redirección; iOS y escritorio con el cliente.
   `pwa-confinement.test.ts` prohíbe `beforeinstallprompt` y cualquier entrada de instalación en
   `src/`; el e2e navega `/app` con agente Android, comprueba que termina en la entrada de la app y
   que el worker sigue contestando, y que un escritorio con sesión no ve ninguna entrada.

## Escritorio: decidido, no se ofrece instalar nada

El propietario cerró el alcance el 2026-12-08: la PWA es **solo iOS**, en Android se va a la app y
en escritorio está la landing. La entrada `beforeinstallprompt`, su script de captura y sus cadenas
se retiraron enteros. En escritorio, `/app` se sirve a quien tiene sesión y no ofrece instalar nada.

## Evidencia de la causa raíz (la de #290, sigue vigente para manifiesto y worker)

Probado en local con el stack de Supabase, Chromium 159 emulando un Pixel 8 (`Pixel 8` de
Playwright) y sesión real:

| Comprobación | Antes |
|---|---|
| `GET /app/` | **308** `location: /app` (también en producción, `server: Vercel`) |
| Manifest | `scope: "/app/"`, `start_url: "/app/"`, `id: "/app/"` |
| Registro del worker | `scope: "http://…/app/"`, activo |
| `navigator.serviceWorker.controller` en `/app` | **`null`** (página fuera del scope) |
| `navigator.serviceWorker.controller` en `/app/settings` | `/app/sw.js` |

## Pruebas

- `src/proxy.test.ts` — `proxy Android app entry`: `/app` y `/app/owe-no/<id>` con agente Android dan
  307 a `/` sin crear cliente de Supabase y el cuerpo no lleva `/app`; los puntos de entrada
  estáticos y el canal SSE no se redirigen; iOS y escritorio siguen recibiendo el cliente.
- `src/app/pwa-confinement.test.ts` — ningún fichero de `src/` captura `beforeinstallprompt` ni
  monta una entrada de instalación.
- `src/components/landing/android-entry.test.tsx` — la entrada de la app no enlaza a `/app`.
- `e2e/web-client.spec.ts` — con agente Android, `/app` acaba en la entrada de la app y `/app/sw.js`
  contesta 200 sin redirección; un escritorio con sesión no ve ninguna entrada de instalación.

## Verificación

| Comprobación | Resultado |
|---|---|
| `pnpm lint` | 0 errores (22 avisos, todos previos) |
| `pnpm tsc` | 8 proyectos en verde |
| `pnpm --filter admin test` | 2096 tests en verde |
| `pnpm --filter admin build` | compilado (`✓ Compiled successfully`) |
| `pnpm i18n:check` | OK (1509 cadenas, 9 idiomas) |
| `scripts/verify-local.sh` | todo en verde contra el dev server de esta rama |
| `pnpm exec playwright test e2e/web-client.spec.ts` | 8 tests en verde |

Comprobación real con `curl` contra el dev server de esta rama (agente Chrome en Android):

| Petición | Respuesta |
|---|---|
| `GET /app` | 307 `location: /` |
| `GET /app/modules` | 307 `location: /` |
| `GET /app/sw.js` | 200 |
| `GET /app/manifest.webmanifest` | 200 |
| `GET /app/offline` | 200 |
| `GET /` | 200, deep link `zero27apps://open`, sin enlaces a `/app` |

En el e2e, un escritorio con sesión abre `/app` sin `[data-pwa-install-entry]`, sin
`.app-install-guide` y sin `__027appsInstallPrompt` en `window`; el manifiesto sigue enlazado.

El e2e falló primero por un `.next-e2e` de otra rama (7 de diciembre): el servidor de pruebas
servía un build viejo y abortaba navegaciones. Se borró esa caché local (gitignored) y la suite
pasó entera; no era el cambio.
