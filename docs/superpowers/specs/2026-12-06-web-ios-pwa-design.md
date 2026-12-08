# Spec — Web de iPhone como PWA

- **Fecha:** 2026-12-06
- **Estado:** aprobada 2026-12-06 por el propietario
- **Ámbito:** un cliente web mobile-first para iPhone, instalable como PWA, que replica la app
  Android. La landing y el panel **no** son PWA y no cambian de naturaleza.
- **Base:** [`docs/tasks/README.md`](../../tasks/README.md) · ADR 0004 (bordes), 0005 (estado y
  fetch), 0007 (errores), 0008 (fechas y moneda), 0010 (entornos y ramas) ·
  [`2026-11-16-invitation-session-migration-design.md`](2026-11-16-invitation-session-migration-design.md)
  (alta y sesión)

## 1. Contexto (verificado el 2026-12-06)

- **Una sola app web.** `apps/admin` (Next 16.4.5, App Router) sirve la landing (`/`,
  `/self-host`, `/cookies`), el panel (`/panel`), el alta (`/invite/[token]`, `/join/[code]`) y la
  descarga (`/download/android`). Origen canónico `027apps.ericrf.com`.
- **La sesión es una cookie de servidor.** HttpOnly, `SameSite=lax`; el proxy refresca y reenvía el
  `Authorization: Bearer` en cada petición, y exige mismo origen en las mutaciones (CSRF).
- **CORS está implementado y sin usar.** El door lo soporta y ninguna ruta lo pasa: un cliente en
  otro origen no recibe `Access-Control-Allow-Origin` ni preflight.
- **No hay nada de PWA.** Sin manifest, sin service worker, sin VAPID. El push es solo FCM.
- **i18n:** 9 idiomas en `packages/i18n`, con el inglés como clave. El idioma viaja en cookie
  (`027_locale`), nunca en la URL.
- **La app Android** tiene tres pestañas (Inicio, Módulos, Ajustes) y dos módulos con pantalla
  propia (OweNo, NotNow, este con powers y temporadas). No son portables: widgets, FCM,
  auto-actualización del APK, migración por QR, cifrado del keystore y permisos de cámara/fotos.

## 2. Decisión de arquitectura

**El cliente web vive dentro de `apps/admin`, y la PWA está confinada a `/app`.**

El confinamiento no es una convención: lo impone la plataforma.

- El manifest se declara solo en las rutas de `/app`, con `scope: "/app"`, `start_url: "/app"` e
  `id: "/app"`. Sin barra final: Next responde `/app/` con un 308 a `/app`, así que un scope
  `/app/` dejaría fuera de su ámbito la página que abre la app instalada. Una instalación desde
  ahí no abre ni controla nada fuera de ese ámbito.
- El service worker se sirve en `/app/sw.js` y se registra con `scope: "/app"` (la cabecera
  `Service-Worker-Allowed: /app` lo permite): controla la página de arranque y todo su subárbol.
  Un registro anterior con el scope por defecto (`/app/`) se retira antes de registrar este.
- El registro del SW ocurre **solo** en el layout de `/app`. La landing y el panel no llevan
  `<link rel="manifest">`, no registran nada y no muestran prompt de instalación. Si un usuario
  instala desde `/`, no hay nada que instalar.
- La entrada de instalación vive en el layout de la app: escucha `beforeinstallprompt` (capturado
  en el primer HTML, antes de la hidratación) y muestra el botón; si el navegador no lo dispara,
  explica el menú del navegador. iOS conserva su guía de Safari.

Consecuencia buscada: landing y panel quedan exactamente como hoy, y el cliente web reutiliza la
cookie, el refresh del proxy y la protección CSRF sin abrir CORS ni tocar el control de mismo
origen. No hay segunda app, segundo despliegue, segundo dominio ni allowlist de orígenes.

## 3. Alcance funcional

Reproduce la app, no el panel.

| Pantalla | Entra | Nota |
|---|---|---|
| Inicio (perfil, módulos, widgets del servidor) | sí | tarjetas de módulo, no widgets de iOS |
| Módulos (rejilla desde `/me/modules`) | sí | |
| OweNo: grupos, detalle, movimientos, balances, realtime | sí | |
| OweNo: miembros, invitaciones, ajustes, orden, emoji | sí | |
| OweNo: import CSV | sí | selector de fichero del navegador |
| NotNow: listas, mis tareas, tarea (crear, editar, reclamar, completar) | sí | |
| NotNow: peticiones, powers y temporadas | sí | |
| Ajustes: idioma, tema, notificaciones, changelog, dispositivos, sesión | sí | |
| Alta por invitación | sí | reutiliza `/invite/[token]` |
| **Administración** (sprint 21) | **no** | un admin en iPhone usa el panel, que ya funciona en Safari |

**Fuera de alcance:** widgets de pantalla de inicio, auto-actualización del APK, migración por QR,
biometría, cámara para QR, base de datos offline y cualquier pantalla nueva de producto.

## 4. Sesión y autorización

El cliente web usa `@supabase/ssr` (ya en `apps/admin`) y **no transporta tokens en JavaScript**:
la cookie HttpOnly manda, el proxy refresca y el door resuelve rol y scopes en servidor. Un
`user` sigue recibiendo `403` en lo administrativo, y la web no intenta ocultar permisos por UI.

El alta usa el flujo existente: `/invite/[token]` ya distingue iOS, Android y escritorio, y el canje
es una acción de servidor. La PWA no inventa un registro nuevo.

## 5. Idioma, tema y marca

Se reutilizan `packages/i18n` (9 idiomas, inglés como clave), `design-tokens.css` y los activos de
`public/brand`. El idioma se resuelve por cookie y `Accept-Language`, como hoy: la PWA no introduce
idioma en la URL. Tema claro y oscuro siguen el perfil, con `prefers-color-scheme` como defecto.

**El cliente se ve como la app.** No hay una estética web propia: el lenguaje visual es el de la app
Android (Material 3, paleta de identidad D, barra inferior de tres pestañas, mismos radios, densidad
y patrones de lista y tarjeta). `Tokens.kt` y `Theme.kt` son la referencia; `apps/admin/tokens.json`
y `design-tokens.css` son su espejo en web, y el test de paridad ya los vigila.

## 6. Caché y comportamiento sin red

- El SW cachea **solo el cascarón**: HTML de `/app`, JS, CSS, fuentes e iconos, en una caché
  versionada.
- **Nunca** cachea respuestas de `/api/**`, ni `/panel/**`, ni la landing.
- Sin red se ve el cascarón con un aviso claro y sin datos inventados; los datos siempre vienen de
  la API.
- Actualización: el SW nuevo espera y la app ofrece «Actualizar», sin recargar a espaldas del
  usuario.
- iOS puede desalojar cachés tras días sin uso: por eso ninguna decisión de producto depende de la
  caché.

## 7. Push

Hoy solo existe FCM, que no sirve a un navegador. Web Push exige VAPID, un handler en el SW y, en
iOS, **la PWA instalada en la pantalla de inicio** con permiso concedido después de instalar
(iOS 16.4+). Por eso el push es una **puerta aparte**, no un requisito de la paridad: el sprint
entrega notificaciones dentro de la app y deja el push web como última tarea, con su propia
verificación en un iPhone real.

## 8. Enrutado por plataforma

- **Android:** `/` no ofrece la web. Ofrece la app: deep link al esquema `zero27apps` y la descarga
  del APK, como hoy en `/download/android`. **`/app` y cualquier página bajo `/app` tampoco se
  sirven a Android**: el proxy redirige (307) a la entrada de `/` antes de verificar la sesión, así
  que no hay parpadeo ni viaje a Supabase, y `/` nunca devuelve a Android a `/app`. Los puntos de
  entrada estáticos que la PWA pide sin agente de página (`/app/api/*`, `/app/sw.js`,
  `/app/manifest.webmanifest`, `/app/offline`) no se redirigen. La PWA es de iOS: Chrome en Android
  no ofrece instalar el cliente web.
- **iOS:** `/` lleva a `/app` y, si no está instalada, explica cómo añadirla a la pantalla de
  inicio. Safari no tiene prompt automático de instalación.
- **Escritorio:** la landing, sin cambios y **sin entrada de instalación**: la PWA es de iOS. `/app`
  se sirve a quien tiene sesión y no ofrece instalar nada; el `beforeinstallprompt` de Chromium se
  retiró con su script de captura.

Se reutiliza la detección de agente que ya usa `invite-variant.ts`; no se añade una librería.

## 9. Riesgos aceptados

| Riesgo | Mitigación |
|---|---|
| El cliente comparte bundle con panel y landing | route group propio, layout propio, sin importar componentes de panel; el build por ruta de Next ya separa |
| Safari no ofrece `beforeinstallprompt` | guía explícita de instalación, sin promesas que no podemos cumplir |
| Service worker sirviendo una versión vieja | caché versionada y aviso de actualización |
| Un fallo del cliente web tumba landing y panel (mismo despliegue) | aceptado por el propietario: la separación de despliegue no le importa |
| Safe areas, `100dvh` y barras de Safari | verificación en iPhone real, no solo en emulador |
| La landing afirma cosas que aún no son verdad | la tarea de cierre solo publica lo entregado y verificado |

## 10. Puertas

- [ ] Mockup navegable aprobado (marcos de 390 px, claro y oscuro, revisable desde el móvil).
- [ ] Spec aprobada por el propietario.
- [ ] Plan aprobado.
- [ ] Verificación en un iPhone real: instalación, sesión, los dos módulos y actualización del SW.
- [ ] Landing y documentación solo afirman lo entregado.

## 11. Lo que este sprint no decide

Push en la primera entrega, offline de datos, Administración en la web y cualquier rediseño de
landing o panel. Se anotan en el backlog si el propietario los quiere.
