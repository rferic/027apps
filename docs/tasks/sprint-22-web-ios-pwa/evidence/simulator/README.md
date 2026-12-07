# Verificación del cliente web `/app` en el simulador de iOS

**Sprint:** 22 · **Fecha:** 2026-12-07 · **Rama:** `sprint/22-web-ios-pwa`

Verificación manual del cliente web ya construido en un iPhone simulado. No se modificó código de
producto: los hallazgos se registran aquí y quedan para que los decida el propietario.

## Entorno

| Pieza | Valor |
|---|---|
| Runtime | iOS 27.2 (`xcrun simctl list runtimes`), Xcode 27.2 (27B52) |
| Dispositivo | iPhone 18 Pro, 402 × 874 pt (1206 × 2622 px a 3×) |
| Navegador | Safari 27.2 del simulador (UA `iPhone OS 18_7` por compatibilidad de WebKit) |
| Servidor | `apps/admin` en producción (`next build` + `next start -p 3105`) con las variables de `apps/admin/.env.local` |
| Supabase | stack local ya existente (`127.0.0.1:54321` / `54322`) |
| Gui del simulador | DeviceHub de Xcode 27 (`com.apple.dt.Devices`); la app `Simulator.app` no existe en esta instalación |

### HTTPS local (necesario para que Safari cargue la app)

`next start` responde con la CSP de producción, que incluye `upgrade-insecure-requests`
(`apps/admin/src/lib/content-security-policy.ts:48`). Servida por `http://localhost:3105`, Safari
27.2 sube a `https` las peticiones de CSS/JS y la página queda sin estilos (queda capturado en
[`http-sin-css.png`](http-sin-css.png); el propio comentario del código avisa de que el directivo
"would break every request" en local).

Para verificar el build de producción sin tocar código se puso un proxy TLS delante del mismo
puerto, con un certificado de `mkcert` para `localhost` y la CA raíz instalada en el simulador
(`simctl keychain booted add-root-cert`). El cliente se abrió en `https://localhost:3443/app`. En
producción esto no ocurre porque el sitio se sirve por HTTPS.

### Servicio

```sh
set -a; . apps/admin/.env.local; set +a
pnpm --filter admin build
cd apps/admin && npx next start -p 3105
```

`curl` confirmó `/` = 200 y `/app` = 307 (redirección a `/login` sin sesión), y `/login` = 200.

## Cuenta y datos de demo

Se creó una cuenta desechable en el stack local con la Admin API de Supabase y un perfil
`super_admin` (el panel y `/app` comparten el gate de instancia):

- **Correo:** `demo.ios@example.test`
- **Contraseña:** `ios-demo-2026!` (cuenta local y desechable, no es un secreto de producción)
- **Perfil:** `Ana iOS`, idioma `es`, tema `light` (después `dark` para la segunda pasada)

Se completó `instance.public_url` (`http://localhost:3105`) para que el login no acabe en el
asistente de instalación.

Los datos se sembraron por la **API pública v1** con un token de sesión (no con SQL directo), para
ejercitar los mismos caminos que el cliente:

| Qué | Cómo |
|---|---|
| Grupo de OweNo «Piso de Ana» (EUR) | `POST /api/v1/owe-no/groups` |
| Miembro «Luis» | `POST /api/v1/owe-no/groups/{id}/members` |
| 3 gastos: «Compra semanal» 42,30 €, «Cena de cumpleaños» 128,00 €, «Factura de la luz» 62,15 € | `POST /api/v1/owe-no/groups/{id}/movements` (con `Idempotency-Key`) |
| Lista de NotNow «Casa» | `POST /api/v1/todo/groups` |
| 3 tareas: «Cambiar la bombilla del pasillo», «Comprar pan», «Pagar la comunidad» (las dos últimas asignadas a Ana) | `POST /api/v1/todo/groups/{id}/tasks` |

Identificadores usados en las URL:

- OweNo: `4ee85595-0eea-47f7-acaf-6ca927e72c56`
- NotNow: `be4698cb-4b73-4dc5-9a76-efaa8532607c`
- Tarea: `9a390b71-796d-4922-a735-68e6e8aac288` («Cambiar la bombilla del pasillo»)

Sesión: se inició sesión en Safari en `https://localhost:3443/login` y después se abrió
`https://localhost:3443/app`.

## Instalación

1. En Safari, con la sesión iniciada, se abrió `/app`.
2. Menú de página de la barra inferior → **Compartir** → **Ver más** →
   **Añadir a pantalla de inicio**. La hoja de iOS mostró el icono, el nombre «027Apps», la URL
   `https://localhost:3443/app/` y **Abrir como app web** activado.
3. **Añadir** creó el icono `027Apps` en la pantalla de inicio.

Capturas: [`instalar-anadir-a-inicio.png`](instalar-anadir-a-inicio.png),
[`instalar-icono-inicio.png`](instalar-icono-inicio.png).

Al abrir el icono arranca **la web app** (`com.apple.webapp`, WebClip con `FullScreen=true`), pero
con dos matices comprobados:

- **La web app tiene su propio almacén de cookies.** El WebClip nace con `Cookies/` vacío, así que
  la primera apertura pide iniciar sesión otra vez. Se inició y quedó guardada
  (`WebClips/…/Cookies/Cookies.binarycookies`, escritura a las 17:34; las peticiones del proceso
  van con `attributed bundle: com.apple.webapp`).
- **En iOS 27.2 la web app dibuja una barra compacta propia**: origen («localhost») con menú de
  sitio arriba, y compartir/recargar/abrir-en-Safari abajo. No es Safari (el menú es el del sitio y
  no hay pestañas ni edición de URL), pero **sí hay barras visibles**, al contrario de lo que dice
  el texto de la guía («Se abre sin las barras de Safari»,
  `apps/admin/src/app/app/(tabs)/layout.tsx:49`). Es comportamiento del sistema en esta versión; se
  anota como desviación a decidir, no como fallo de código.

Capturas: [`standalone-login.png`](standalone-login.png) (primer arranque, pide sesión) y
[`standalone-panel.png`](standalone-panel.png) (ya con sesión; se ve la barra compacta de la web
app).

## Pantallas comprobadas

Todas se abrieron desde la app en Safari y se capturaron en claro y en oscuro. En la pasada oscura
el tema se fijó en el perfil (`profiles.theme = 'dark'`, lo mismo que hace Ajustes → Tema) y se
recargó.

| Pantalla | Ruta | Claro | Oscuro | Resultado |
|---|---|---|---|---|
| Inicio | `/app` | [`inicio-light.png`](inicio-light.png) | [`inicio-dark.png`](inicio-dark.png) | Renderiza; saludo, widgets y FAB |
| Módulos | `/app/modules` | [`modulos-light.png`](modulos-light.png) | [`modulos-dark.png`](modulos-dark.png) | Rejilla 2×, OweNo y NotNow activos |
| OweNo · grupos | `/app/owe-no` | [`owe-grupos-light.png`](owe-grupos-light.png) | [`owe-grupos-dark.png`](owe-grupos-dark.png) | «Piso de Ana», 2 miembros, saldo |
| OweNo · detalle | `/app/owe-no/<id>` | [`owe-detalle-light.png`](owe-detalle-light.png) | [`owe-detalle-dark.png`](owe-detalle-dark.png) | Balance, tabs, 3 gastos |
| NotNow · listas | `/app/todo` | [`todo-listas-light.png`](todo-listas-light.png) | [`todo-listas-dark.png`](todo-listas-dark.png) | Mis tareas (2) y Casa (3) |
| NotNow · lista Casa | `/app/todo/groups/<id>` | [`todo-lista-casa-light.png`](todo-lista-casa-light.png) | [`todo-lista-casa-dark.png`](todo-lista-casa-dark.png) | 3 tareas, power y estado |
| NotNow · tarea | `/app/todo/<id>` | [`todo-tarea-light.png`](todo-tarea-light.png) | [`todo-tarea-dark.png`](todo-tarea-dark.png) | Título, lista, power, Reclamar/Cerrar |
| Ajustes | `/app/settings` | [`ajustes-light.png`](ajustes-light.png) | [`ajustes-dark.png`](ajustes-dark.png) | Perfil, instancia, idioma, tema, enlaces |

Notas de la pasada:

- La guía de instalación aparece en cada carga completa de Safari (estado local del componente); se
  descartó con «Entendido» antes de capturar.
- No se vio scroll horizontal en ninguna captura. La medición exacta a 390 px ya está cubierta por
  `apps/admin/e2e/web-client.spec.ts`; aquí no se repitió con instrumentación.
- El tema oscuro se propagó a todas las pantallas y a la hoja de instalación.

## Diferencias con el mockup aprobado

Comparado con `docs/mockups/sprint-22-web-ios-pwa/index.html` (capturado a 390 × 844 con Playwright
para esta revisión):

| Zona | Mockup | Cliente | Juicio |
|---|---|---|---|
| Inicio · tarjeta OweNo | «Te deben 12,00 € / Debes 8,40 €», filas de grupo y última actividad | Solo «1 grupo» y una etiqueta `WIDGET` | Divergencia de contenido. El cliente usa el widget del servidor (`/me/dashboard`), que devuelve un número; el mockup promete más. Decidir si se acepta o se amplía el widget |
| Inicio · tarjeta NotNow | «6 pendientes», «3 son para ti · 2 listas» | «2 tareas» y el detalle del servidor | Misma observación; el detalle está mal traducido (ver fallo 1) |
| Inicio · cabecera | Ojo de privacidad junto al saludo | No existe | Diferencia visual menor; no estaba en el alcance de la tarea 05 |
| Inicio · fila de actualización | «Versión nueva · v0.24.1 / Instalar» | No aparece | Esperado: no había un service worker en espera durante la prueba. No verificable aquí |
| OweNo · detalle | 4 pestañas (Actividad, Saldos, Miembros, Resumen), buscador, «Este mes: 948,20 €», lápiz de edición, ojo de privacidad, importes con signo y color | 3 pestañas (Actividad, Saldos, Miembros), sin buscador, sin total mensual, sin lápiz/ojo, importes sin badge | Divergencias visibles. La tarea 06 solo pedía «Actividad y Saldos»; el cliente añade Miembros. Faltan piezas que el mockup sí fija (Resumen, búsqueda, total). Decidir si el mockup se ajusta o se implementan |
| OweNo · botón «Añadir gasto» | Fondo negro | Fondo acento (verde) | Diferencia de color; el resto de botones M3 del cliente siguen el acento. Revisar con el mockup |
| NotNow · tarea | Hoja modal (`TodoTaskDetailSheet`) | Página completa con cabecera y acciones | Decisión de navegación web (URL propia); aceptable si el propietario la aprueba |
| Módulos | Sin versión | «v1.9.0» por módulo | Extra informativo; aceptable |
| Ajustes | Tarjetas equivalentes | Añade tarjeta «Instancia» y «Versión» | Aceptable; la instancia es información real de la PWA |

En general el **lenguaje visual** (gradiente, radios, tipografía, densidad, barra inferior, FAB)
coincide; las diferencias son de **contenido y piezas de pantalla**, no de tokens.

## Fallos y observaciones

1. **Texto sin traducir en Inicio (fallo claro).** Con la app en español, la tarjeta de NotNow
   muestra «Nothing pending» en lugar de «Nada pendiente». El widget devuelve la clave inglesa
   (`packages/todo/sql/003-widgets.sql:18`) y el cliente solo traduce `"With a date"`
   (`apps/admin/src/components/app/home/widget-cards.tsx:13`, usado en `:33`). El diccionario
   español sí tiene la traducción (`packages/i18n/locales/es.json:617`), así que es un caso sin
   cubrir, no una falta de traducción. Visible en [`inicio-light.png`](inicio-light.png) y
   [`inicio-dark.png`](inicio-dark.png).
2. **Barras en la web app instalada.** El texto de la guía promete abrirse «sin las barras de
   Safari» (`apps/admin/src/app/app/(tabs)/layout.tsx:49`); en iOS 27.2 la web app muestra su propia
   barra compacta (origen + menú, y compartir/recargar/abrir-en-Safari). Es del sistema, no del
   cliente; conviene matizar la copia o aceptarlo. Evidencia: [`standalone-panel.png`](standalone-panel.png).
3. **La guía de instalación reaparece en cada carga completa.** El descarte es estado de React
   (`apps/admin/src/components/app/install-guide.tsx:93`), no persistente. En Safari se ve en cada
   recarga; en la web app instalada no debería mostrarse (la detección de standalone la oculta),
   pero eso no se pudo comprobar porque el arranque de la web app restauró `/panel` y no `/app`.
4. **La web app no comparte la sesión de Safari.** Al instalar, el WebClip crea su propio almacén de
   cookies y pide login otra vez. Es comportamiento esperado de iOS, pero conviene saberlo al
   documentar la instalación.

## Lo que no se pudo verificar

- **Safe areas reales:** el simulador dibuja el notch y el indicador de inicio, pero no equivalen a
  un iPhone físico (ni a sus recortes, ni a la barra de estado real).
- **Gestos:** no se probaron swipe-atrás, pull-to-refresh, long-press ni arrastre para reordenar;
  el recorrido se hizo con enlaces/botones y navegación por URL.
- **Push:** la tarea 12 está pendiente y no se suscribió ningún dispositivo; no se probó.
- **Aviso de actualización del service worker:** no había una versión nueva en espera, así que la
  fila «Instalar/Actualizar» no apareció. No se forzó.
- **Instalación real y arranque desde cero:** se usó un proxy TLS local con CA instalada en el
  simulador; en un iPhone real el certificado, el dominio y la red son distintos.
- **Persistencia offline y cuota de almacenamiento:** el cascarón cacheado no se probó sin red.
- **Accesibilidad con VoiceOver y tamaño de texto dinámico:** no se recorrió con esas opciones.

## Reproducir

```sh
# 1. Servir el build con el entorno local
set -a; . apps/admin/.env.local; set +a
pnpm --filter admin build
cd apps/admin && npx next start -p 3105

# 2. (Local) proxy TLS con mkcert y CA en el simulador, o servir por HTTPS equivalente
# 3. Abrir en Safari del simulador https://localhost:3443/login, iniciar sesión,
#    ir a /app y capturar con:
xcrun simctl io booted screenshot <nombre>.png
```

Las credenciales y los identificadores de las filas de demo están arriba; no se incluyen claves de
servicio ni tokens.
