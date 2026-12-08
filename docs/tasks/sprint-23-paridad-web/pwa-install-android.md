# Corrección del propietario — en Android se va siempre a la app, nunca a la PWA

**Fecha:** 2026-12-08 · **Rama:** `fix/android-force-app-entry` · **PR:** [#294](https://github.com/rferic/027apps/pull/294) contra `staging`

**Regla del propietario:** en Android **no** se le ofrece la web ni se le instala la PWA; se le
lleva a la app nativa. La dirección original de
[`2026-12-06-web-ios-pwa-design.md`](../../superpowers/specs/2026-12-06-web-ios-pwa-design.md) §8 ya
lo decía: en Android siempre se va a la app, sin opción visible a la web. La **PWA es de iOS**.

## Qué estaba mal (#290)

#290 se hizo con la lectura equivocada: trató como bug que Chrome en Android no ofreciera instalar
la PWA. No era un bug. Añadió una entrada de instalación con `beforeinstallprompt` que en Android
ofrece el cliente web, justo lo que la dirección prohíbe, y dejó `/app` accesible a pelo desde
Android porque `/` solo enrutaba la portada.

Lo que #290 sí arregló de verdad y **se queda**: el contrato del manifiesto y del service worker
(`scope`, `start_url` e `id` en `/app`, `Service-Worker-Allowed: /app`, retirada del registro
anterior con scope `/app/`). Sin eso, la app instalada en iPhone abría fuera del control del worker.

## Superficies

| Superficie | Cambio |
|---|---|
| PWA (`/app`) | Android no la recibe: el proxy redirige cualquier página bajo `/app` a la entrada de la app en `/`. La entrada de instalación se oculta en Android. El manifiesto y el worker siguen como en #290. |
| Landing (`/`) | Sin cambios: Android ya recibía la entrada con el deep link y el APK, y sigue sin enlazar a `/app`. |
| Panel (`/panel`) | No cambia. |
| App Android | No cambia: consume el mismo esquema `zero27apps://open` y el mismo APK. |
| Escritorio | Sin cambios: conserva la entrada de instalación de Chromium (decisión pendiente del propietario, ver abajo). |
| i18n (9 idiomas) | Sin cadenas nuevas: se reutilizan las de la entrada, que ya existían. |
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
2. **Entrada de instalación sin Android** (`apps/admin/src/lib/pwa/install.ts`,
   `components/pwa/install-entry.tsx`). `installEntryMode` recibe `isAndroid` y se oculta con él.
   La guía de Safari en iOS se queda, y `standalone` sigue ocultando todo en la app instalada.
3. **Tests**: redirección de `/app` y de sus páginas hijas con agente Android (307 a `/`, sin crear
   cliente de Supabase y sin enlace a `/app` en la respuesta); `/app/api/stream`, `/app/sw.js`,
   `/app/manifest.webmanifest` y `/app/offline` sin redirección; iOS y escritorio con el cliente;
   `installEntryMode` oculto en Android. El e2e navega `/app` con agente Android y comprueba que
   termina en la entrada de la app y que el worker sigue contestando sin redirección.

## Escritorio: pendiente de decisión

La entrada `beforeinstallprompt` sigue sirviendo a Chromium de escritorio. Hoy es la única rama viva
de esa entrada. El propietario pidió no quitarla por cuenta propia, así que se deja como está hasta
que decida si el cliente web debe instalarse también en escritorio. Si la PWA es solo de iOS, la
rama de escritorio y el script de captura pueden retirarse enteros sin tocar nada más.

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
- `src/lib/pwa/install.test.ts` — `installEntryMode` oculto en Android además de en iOS y en
  `standalone`; el resto de estados no cambia.
- `src/components/landing/android-entry.test.tsx` — la entrada de la app no enlaza a `/app`.
- `e2e/web-client.spec.ts` — con agente Android, `/app` acaba en la entrada de la app y `/app/sw.js`
  contesta 200 sin redirección.

## Verificación

| Comprobación | Resultado |
|---|---|
| `pnpm lint` | 0 errores (22 avisos, todos previos) |
| `pnpm tsc` | 8 proyectos en verde |
| `pnpm --filter admin test` | 2110 tests en verde |
| `pnpm --filter admin build` | compilado (`✓ Compiled successfully`) |
| `pnpm i18n:check` | OK (1512 cadenas, 9 idiomas) |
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

El e2e falló primero por un `.next-e2e` de otra rama (7 de diciembre): el servidor de pruebas
servía un build viejo y abortaba navegaciones. Se borró esa caché local (gitignored) y la suite
pasó entera; no era el cambio.
