# Landing pública (contenido y estado de los módulos)

Documento canónico para quien toque `apps/admin/src/components/landing/app-landing.tsx` (la app) o
`self-host-landing.tsx` (el proyecto). La landing es **contenido estático**: no lee la base de
datos ni el estado de la instancia.

- Spec: [`docs/superpowers/specs/2026-11-10-public-landing-design.md`](../superpowers/specs/2026-11-10-public-landing-design.md)
- Mockups aprobados: [`docs/mockups/landing/`](../mockups/landing/README.md)
- Contrato de módulos: [`docs/ai/module-system.md`](module-system.md)

## Rutas

| Ruta | Contenido |
|---|---|
| `/` | La app para la familia (móvil). La misma landing en Android, iPhone y escritorio, con sesión o sin ella; solo cambia la llamada a la acción. |
| `/self-host` | El proyecto: panel de escritorio, API, MCP, tecnologías y montaje. |
| `/integrations/ai` | Cómo conectar un asistente: OAuth, permisos, desconexión y preguntas. |
| `/cookies` | Política de cookies, en el idioma de la petición. |
| `/app` | La app: la PWA instalable de iPhone y escritorio; en Android, la app nativa (el APK firmado) desde el proxy. |

El idioma **no va en la URL**: estas rutas se renderizan en el idioma de `027_locale`, o el
del navegador (`Accept-Language`) si no hay cookie, o inglés.

## SEO

- Una sola URL por página: `canonical` propio y sin `hreflang` (el idioma va por cookie).
- `src/app/sitemap.ts` lista `/`, `/self-host`, `/cookies` e `/integrations/ai`; `src/app/robots.ts` permite la
  landing y bloquea `/panel`, `/app`, `/api/`, `/setup` e `/invite/`.
- Open Graph y Twitter Card usan `apps/admin/public/og/landing.png` (1200×630).
- `NEXT_PUBLIC_SITE_URL` fija el origen canónico en una instancia autoalojada; sin ella se usa
  `https://027apps.ericrf.com`.
- Las páginas leen cookies/cabeceras, así que declaran `instant = false` y se sirven con
  `Cache-Control: no-store`; ninguna CDN las mezcla entre idiomas.

## Integración con IA

`/integrations/ai` explica cómo conectar un asistente por **OAuth**: lo que puede hacer, lo que
necesita, cómo se conecta en cada cliente, qué permisos concede (lectura o lectura y escritura por
módulo, con el techo de la instancia), cómo se desconecta y las preguntas frecuentes. El flujo de
usuario **no menciona claves API**; al final, un apartado pequeño «Para administradores» remite a
`/panel/keys`.

La sección «Conectar» son **siete tarjetas por cliente** —Claude, ChatGPT, Gemini, OpenCode, Cursor,
Orca y «Otro cliente MCP»— con icono, una línea de contexto y un chevron. Cada tarjeta abre un diálogo
accesible (`components/ui/dialog.tsx`: foco atrapado, ESC, `aria-modal`, cierre al hacer clic fuera y
apertura por teclado) con los pasos numerados, la dirección `mcpUrl` siempre visible con botón de
copiar y un enlace a «Ajustes → Conexiones» para desconectar. Los clientes con más de una forma de
uso llevan un **selector** que cambia el contenido sin cerrar el diálogo:

- **Claude**: «Web y escritorio» (Ajustes → Conectores → Añadir conector personalizado) y «Claude
  Code» (`claude mcp add --transport http 027apps <url>`, y `/mcp` para autenticar).
- **ChatGPT**: «ChatGPT web» (Ajustes → Conectores → Avanzado → Modo desarrollador → Crear → URL →
  OAuth; **funciona con OAuth**) y «Codex» (`codex mcp add 027apps --url <url>`).
- **Gemini**: solo «Gemini CLI»; la nota aclara que la app de Gemini todavía no admite conectores
  personalizados.
- **OpenCode**: `opencode.json` con `"type": "remote"`; Cursor: `~/.cursor/mcp.json` con `url`; y
  «Otro cliente MCP»: la dirección y la nota de OAuth 2.1 con Protected Resource Metadata.
- **Orca**: «Ajustes → Servidores MCP», donde Orca lista los servidores que hereda de Claude Code y
  Codex; se registra con el comando de Claude Code (`claude mcp add --transport http 027apps <url>`)
  y aparece en `orca mcp list`. Orca no publica un vector: la tarjeta usa su icono de app
  (`public/landing/orca-logo.png`, 200×200) dibujado al tamaño de la ficha.

El diálogo es el único trozo cliente (`ai-clients.tsx`); la página sigue siendo un componente de
servidor para que el aviso de cookies lea la petición. El catálogo y los textos viven en
`ai-guide.ts`, que se construye ya traducido en el servidor (`Connect {client}` incluido), así que el
cliente no carga el diccionario.

La dirección MCP que muestra (`https://<host>/mcp`) sale de la petición —`x-forwarded-host`/`host`,
`MCP_PUBLIC_URL` o `NEXT_PUBLIC_SITE_URL` como último recurso—, nunca está fijada a producción: staging
enseña su dominio y una instancia autoalojada el suyo. La lógica vive en
`src/lib/request-origin.ts` y la página en `src/app/integrations/ai/page.tsx` +
`src/components/landing/ai-integration.tsx`.

Se enlaza desde el pie de `/` y `/self-host`, desde la tarjeta «API v1» de las capacidades de
`/self-host` (un enlace, no un bloque nuevo), desde Ajustes de la PWA y desde la pantalla **Soporte**
de la app Android (`Ajustes → Soporte`, con «Integrar con IA» y «Preguntas frecuentes»).

**Conexiones** ya está activa: `/app/settings/connections` lista las concesiones OAuth del usuario y
permite desconectarlas. Se enlaza desde Ajustes de la PWA; la app Android tiene su propia pantalla
nativa (`Ajustes → Conexiones`, sobre `/api/v1/me/oauth-grants`) y Soporte ya no la duplica. El gate
del MCP lee esa concesión en cada petición; ver [`docs/mcp.md`](../mcp.md) §10.4.

## Idiomas

- `requestLocale()` resuelve el idioma por petición: `027_locale` → primer idioma soportado de
  `Accept-Language` → inglés.
- Los dos componentes (`components/landing/app-landing.tsx` y `self-host-landing.tsx`) reciben
  `locale` y traducen cada cadena visible con `t("texto en inglés")`.
- El catálogo inglés vive en `packages/i18n/catalog.en.json`; las traducciones, en
  `packages/i18n/locales/<locale>.json`.
- Para añadir o cambiar copy: `pnpm i18n:scan`, traduce la clave en los 8 ficheros y
  `pnpm i18n:check`. El check falla si falta una clave, sobra o no coinciden los placeholders.
- El selector (`LanguageMenu`) escribe la cookie y refresca el servidor; la URL no cambia.
  `LocaleSync` corrige `<html lang>` y persiste el idioma detectado.
- No hay copy literal en el JSX salvo marcas, nombres de las maquetas y los importes de ejemplo.

## Cookies

- **Necesarias:** `sb-*` (sesión del panel).
- **Preferencia:** `027_locale`, `027_theme`, `027_cookie_notice`.
- Sin analítica, publicidad ni terceros. El aviso informativo se renderiza en servidor desde la
  cookie y enlaza a `/cookies`; no bloquea nada.

## Estados

Cada módulo declara uno:

- **`available`** — existe y se puede usar hoy.
- **`in-development`** — hay código, pero no está listo para la familia.
- **`planned`** — diseñado, sin implementar. Se muestra como *Coming soon*.

**Regla:** nada `planned` se presenta como disponible. Las tres páginas muestran capturas reales
(declaradas como tales en su README); la app publicada no se presenta como «en desarrollo».

## Catálogo actual (2026-12-28)

| Módulo | App | Panel | Estado |
|---|---|---|---|
| OweNo | Sí | Grupos, gastos, balances, liquidación e importador de Splitwise | app `available` (APK firmado), panel `available` |
| NotNow (`todo`) | Sí: listas, post-its, solicitudes, planificación, power y resultados | Resumen de listas y tareas | app `available` (APK firmado, aceptada por el propietario el 2026-12-04), panel `available` |
| Finanzas (`finances`) | Sí: grupos y cuentas bancarias; extractos CSV/XLSX/PDF interpretados por IA con parser determinista de respaldo; revisión por concepto en memoria (paso 1 bloqueantes, paso 2 confirmaciones y paso 3 opcional de movimientos sueltos) con edición en modal y progreso bloqueante a pantalla completa, ocultación de movimientos ya importados, comprobación del extracto y confirmación explícita; categorías y atributos automáticos con confianza por fila; reglas aprendidas, conceptos variables y reclasificación en lote de los movimientos filtrados; Movimientos con filtros y corrección; informe con porcentaje por categoría, evolución mensual de 12 meses, coste anual por sobre, desglose por atributos y exportación CSV; presupuestos mensuales por grupo de categorías con avisos al 80 %/100 %; borrado de los datos importados de un grupo; miembros (owner) | Cuentas, miembros, importaciones, importar, movimientos, reglas y conceptos variables, informe con filtros, presupuestos mensuales, desglose por categoría, coste anual y CSV; ajustes genéricos y widget. Sin selector de conectores: Ajustes → IA es del Core | app `available` (sin widgets ni FCM en la PWA), panel `available`; MCP `available` (tres tools de solo lectura: `finances_list_accounts`, `finances_list_movements`, `finances_report`) |
| Dates (`dates`) | Sí: calendario familiar con cumpleaños y aniversarios anuales, eventos de todo el día, a una hora o en rango, catálogo de 6 grupos y 18 categorías con color e icono, recordatorios push configurables, participantes con acceso y widget `dates.next`; capturas reales del emulador Android (próximos, calendario de diciembre y enero con evento enlazado, detalle de evento) | Calendario con leyenda de categorías, próximos, formulario con selector agrupado, las tres formas de tiempo, recordatorios y participantes; widget `dates.upcoming`, ajustes y demo | app `available` (código Android T11; el APK firmado pendiente de publicar con Dates), panel `available`; PWA `available`; MCP `available` (cuatro tools: `dates_list_upcoming`, `dates_create`, `dates_update`, `dates_delete`) |
| Papers (`papers`) | Sí: catálogo cerrado de 10 grupos y 39 categorías y documentos estrictamente privados de su propietario (sin visibilidad compartida ni titulares), vencimiento opcional con bandas 60/30/7, bloque «por vencer», interruptor de alertas opt-in a través de Dates y archivos locales cifrados solo en la app Android; capturas reales del emulador Android (lista con «por vencer», navegador por categoría, historial de renovaciones, vencimiento con alertas y QR de adjuntos cifrados) | Resumen, documentos, detalle, widget `papers.metric` y controles de metadatos (sin archivos) | app `available` (código Android con archivos cifrados locales y export/import; APK firmado pendiente de publicar con Papers), panel `available`; PWA `available`; MCP `available` (cinco tools: `papers_list`, `papers_get`, `papers_create`, `papers_update` y `papers_delete` opcional) |
| Routines (`routines`) | Sí: rutinas con varias horas al día y días de la semana, marcado compartido, historial con correcciones auditadas y alarma en Android; capturas reales listas en showcase (Android y panel) | Hoy, Todas, Detalle, Ajustes, widget | `in-development` (código en panel, PWA, Android y MCP; capturas reales tomadas en T08; sigue `in-development` hasta completar la prueba en dispositivo físico) |
| Categorías | Sí: lista, crear, renombrar y borrar, con miembros y sus módulos | Grupos y permisos | app `available` (Administración, 2026-12-06; APK 0.24.0 publicado), panel `available` |
| Miembros | Sí, en Administración: invitaciones, roles, analíticas de acceso, solicitudes de cupo | Roles, invitaciones, niveles, cuota, solicitudes, árbol | app `available` (Administración, 2026-12-06; APK 0.24.0 publicado), panel `available` |
| Módulos | Sí, en Administración: catálogo, activar/desactivar, ajustes y tareas | Activar y conceder | app `available` (Administración, 2026-12-06; APK 0.24.0 publicado), panel `available` |
| API v1 | — | Claves con permisos | `available` |
| MCP | — | Agentes con OAuth | `available` |
| App Android | Sí | — | `available` (APK firmado en GitHub Releases; push verificado el 2026-11-15) |
| Web de iPhone (PWA) | Sí (web): `/app`, instalable desde Safari | — | app web `available` (sprint 22; verificación en iPhone real pendiente, puerta de cierre) |
| Actualización en vivo (SSE) | Sí (web) | — | app web `available` (sprint 22, verificado en local; auditoría de seguridad pendiente) |
| Push web | — | — | `planned` (tarea 12, puerta aparte; no se anuncia en la landing) |
| Consumo del proveedor | — | Panel (solo `super_admin`) | `planned` (tarea 15; no se anuncia en la landing) |
| Copias y recuperación | — | Dump diario y simulacro | `available` |
| 9 idiomas | Sí | Sí | `available`; revisión nativa de las traducciones pendiente |

**La app ya no es solo Android.** En iPhone, el cliente web de `/app` se instala desde Safari
(Compartir → Añadir a pantalla de inicio) con la misma sesión y los mismos módulos; la landing lo
presenta en su sección iPhone y `/self-host` lo incluye en la instancia. **`/` es la web pública para
todos**, también en Android y también con sesión: la misma landing con hero, secciones y pie. En
**Android** la llamada a la acción instala la app nativa (APK firmado y deep link
`zero27apps://open`), y `/app` (con sus páginas) redirige al APK desde el proxy, así que el cliente
web no se sirve ni se ofrece instalar en Android y el visitante nunca vuelve a `/`. En **escritorio**
está la landing y `/app` no ofrece instalar nada: la única guía de instalación es la de Safari en
iOS. En iPhone la entrada a la app está en el hero y en la sección iPhone, y la guía de instalación
vive en `/app` y en `/login`, nunca en una barra fija sobre la landing.

**Push web y consumo del proveedor siguen `planned`** y no se presentan como disponibles. El push
web está implementado y depende de instalar la PWA en iPhone y conceder permiso después (iOS
16.4+); falta la verificación en un iPhone real. El consumo del proveedor es una sección del panel
para `super_admin` ya implementada, pendiente de la verificación con el token real del propietario.
La landing no promete ninguno de los dos hasta cerrar esas puertas.

**Las tres páginas usan capturas reales** de la app y el panel: veintisiete pantallas, cada
una en claro y oscuro (54 PNG), servidas desde `apps/admin/public/showcase/` (ver su `README.md`).
Las de OweNo, NotNow, Administración, Finanzas, Dates y Papers se tomaron del emulador con la app
ejecutándose contra un servidor local; las del panel, con Playwright sobre el panel local.
Ninguna maqueta HTML se mezcla con una captura. La sección Android ya no declara pantallas
simuladas. `admin-categories` y `admin-modules` siguen en la carpeta pero ya no se pintan: sus
filas se integraron en la de Members.

Las notificaciones push ya no son una promesa: viajan como notificación del sistema, sin importe
mientras el ojo está cerrado, y al tocarlas abren el grupo. La sección Android lo dice así; antes
avisaba de que eran «planned».

NotNow es **`available`** desde el 2026-12-04: el propietario lo aceptó sobre el APK de staging y
viajó a producción en la v0.23.0–v0.23.1. Su fila de la app lleva cuatro características (libre o
cogida, solicitudes, planificación/fecha límite/repetición y power por temporadas) y capturas reales
de la lista con post-its; su tarjeta de `/self-host` dice «Lists of shared tasks with planning,
deadlines, requests and power seasons». La píldora «In development» se retiró de las dos páginas en
el mismo cambio que esta tabla.

Dates es **`available`** en el código de esta rama (panel, PWA, Android y MCP): su ficha de la app
declara solo lo entregado —calendario familiar con cumpleaños y aniversarios anuales, eventos de
todo el día, a una hora concreta o en un rango, recordatorios push horas o días antes, cualquier
miembro de la audiencia edita/elimina/sale y el creador gestiona participantes, más panel, PWA, app
Android, widgets y herramientas MCP con `dates:read`/`dates:read_write`—. La tarjeta de
`/self-host` resume «Birthdays, anniversaries and events with push reminders and shared access.».
Su ficha y su pestaña del hero usan capturas reales del emulador Android en inglés, claro y oscuro,
con datos de demo: la lista de próximos, el calendario de diciembre de 2026, el de enero de 2027
con un evento enlazado desde Papers y el detalle de un evento con participantes, recordatorio y
notas.

Papers es **`available`** en el código de esta rama (panel, PWA, Android y MCP): su ficha de la app
declara solo lo entregado —catálogo cerrado de 10 grupos y 39 categorías y documentos
estrictamente privados de su propietario (migraciones 1.6.0, 1.7.0 y 1.8.0, sin visibilidad compartida ni
titulares), vencimiento
opcional con bandas 60/30/7 y bloque «por vencer», historial de renovaciones, alertas opt-in
creadas y borradas a través de un evento de Dates (los recordatorios son del evento enlazado), y
fotos/PDF cifrados solo en la app Android mientras el panel y la PWA conservan metadatos— más
panel, PWA, app Android, widgets y herramientas MCP con `papers:read`/`papers:read_write`. La
tarjeta de `/self-host` resume «Personal papers with closed categories, expiry dates,
opt-in alerts and files encrypted only on Android.». No promete
avisos propios, adjuntos en el servidor ni una transferencia directa entre teléfonos. Su ficha y su
pestaña del hero usan capturas reales del emulador Android en inglés, claro y oscuro, con datos de
demo: la lista con el bloque «Expiring soon», el navegador «By category», un detalle con historial
de renovaciones (Annual policy), un pasaporte por vencer con alertas opt-in enlazadas a Dates y el
visor del QR de un adjunto cifrado local (`passport-qr-code.png`). El QR de adjuntos vive solo en
la app Android (la PWA conserva metadatos) y la ficha ya lo incluye.

Routines es **`in-development`** en el código de esta rama (panel, PWA, Android y MCP): su ficha de la
app declara solo lo entregado —rutinas con varias horas al día y días de la semana, marcado
compartido hecho/no hecho para todos con posponer y cerrar aviso personales, historial con
correcciones auditadas y alarma en Android con push web *best-effort*, más panel, PWA, app Android,
widgets y herramientas MCP con `routines:read`/`routines:read_write`—. La tarjeta de `/self-host`
resume «Shared routines with several daily times, take history and Android alarms.». Su ficha se
presenta con el logo A1 teñido con `--module-amber` y el aviso «In development». No se presenta
`available` ni promete alarma en la PWA, widget nativo Android ni recurrencia fuera de los días de
la semana; pasará a `available` cuando T08 cierre (prueba en dispositivo físico). La
demo `1.1.0` siembra rutinas neutras en inglés y, desde T08, concede a las cuentas demo el acceso a
los módulos activos. Las capturas reales de T08 ya están en `docs/mockups/showcase/` y
`apps/admin/public/showcase/` (`routines-today`, `routines-detail`, `routines-form`,
`routines-alarm` y `panel-routines-*`), listas para añadir el bloque `showcase` al pasar a
`available`.

Los seis módulos —OweNo, NotNow, Finanzas, Dates, Papers y Routines— se presentan con **su propio logo**, no
con un icono de línea genérico: `packages/<key>/assets/logo.svg` o, cuando el paquete solo trae su
icono de branding, `assets/icon.svg` (Finanzas, Dates, Papers y Routines), leído en servidor y teñido con el
slot de color del manifest (`--module-emerald`, `--module-indigo`, `--module-graphite`,
`--module-fuchsia`, `--module-cyan` y `--module-amber`). La fila de la app lo lleva
delante del índice y la tarjeta de `/self-host` dentro de su recuadro. `ModuleLogo` vive en
`apps/admin/src/components/landing/module-logo.tsx`; si el fichero falta, la página no muestra logo
en vez de romperse.

La ficha de Finanzas en la app usa **capturas reales** del emulador Android en inglés, claro y oscuro,
con datos de demo —presupuestos mensuales con avisos (portada), informe con evolución mensual,
Movimientos y las cuentas bancarias del grupo `Carter household`— además de su logo `graphite`.
Su fila declara solo lo entregado: grupos compartidos y
cuentas bancarias; extractos CSV/XLSX/PDF interpretados por IA con parser determinista de
respaldo; revisión por concepto en memoria con edición en modal de concepto/movimiento y
progreso bloqueante a pantalla completa, comprobación del extracto, ocultación de ya
importados y confirmación explícita; categorías y atributos automáticos con confianza, reglas
aprendidas y conceptos variables; reclasificación en lote, borrado de los datos importados de
un grupo; informe con porcentaje por categoría, evolución de 12 meses, sobres, exportación CSV;
presupuestos mensuales por grupo con avisos al 80 %/100 %; y superficies panel, app Android, PWA
y MCP de solo lectura. No promete sincronización bancaria automática. La tarjeta de `/self-host`
resume «Shared groups, AI-read statements, rules, reports and monthly budgets.».

La app muestra **seis módulos y el núcleo**: el índice de la sección es «01–07 / WHAT'S INSIDE»
(las seis filas de módulos y la de Members) y una nota aclara que categorías, miembros y gestión
de módulos son el núcleo, no módulos. Routines aparece como la sexta fila, en desarrollo: su ficha
lleva el logo A1 teñido con `--module-amber`, su copy y sus características, y el aviso «In
development»; sin pestaña de héroe todavía (sus capturas reales ya están en showcase, pendientes de
activar al cerrar T08). La barra de pestañas del hero lista «Overview, OweNo, NotNow, Finances,
Dates, Papers, Members» —siguen siendo siete mientras Routines siga en desarrollo—; las pestañas y filas sueltas de
Categories y Modules se
retiraron, y sus capacidades (categorías con sus miembros y permisos, módulos que se activan y
desactivan con solo los activos en la app) se integran como dos viñetas compactas en la fila de
Members (que pasa a ser la fila 07).

La app **administra la instancia** desde la sección Administración (Ajustes → Administración),
visible solo para `admin` y `super_admin`: personas y roles, invitaciones, módulos, accesos y
categorías, claves API, copias, ajustes de la instancia y peticiones de invitación. La seguridad no
se apoya en ocultar pantallas: el servidor resuelve el rol y los scopes y devuelve `403` a un `user`.
La sección llegó a producción con el sprint 21 (PR #264, re-promovido en el #274) y **viaja en el
APK 0.24.0, publicado el 2026-12-06** y servido en `/download/android` (mismo sha256 que el asset del
release). La landing describe la capacidad ya implementada, verificada en emulador y descargable.

## Cuándo actualizar

**Regla:** implementar un módulo incluye actualizar la web pública en el mismo PR. Sin esa
actualización la tarea no está `finalizada` (ver `docs/ai/module-system.md`, «Landing
pública»).

- **Un módulo pasa a `available`**: cambia su estado en las dos páginas y en esta tabla,
  actualiza su ficha —logo incluido— y sus capturas, y actualiza el README. Las capturas de un
  módulo nuevo entran en la misma tanda que su ficha; si cambia el estilo o el juego completo de
  capturas, se cambian todas a la vez (ver «Capturas»).
- **Se crea un módulo**: rellena su ficha en `landing-content.ts` (abajo) y decide si va a la app,
  al panel o a ambos; el check falla hasta que esté.
- **Release del APK**: el botón «Descargar para Android» apunta a `/download/android`, una ruta
  de la instancia que resuelve la última release con APK en GitHub y **la sirve en streaming**,
  así que el visitante no sale de la web. No hay que tocar el botón al publicar una release: en
  cuanto el asset `.apk` existe, se descarga. El enlace secundario a GitHub no cambia.
- **Nuevo idioma**: añade la ruta y las traducciones; el selector ya lista los 9.
- **Cambia el stack o el precio**: actualiza `/self-host` y el README.

## Ficha de un módulo

Las fichas de los módulos viven en `apps/admin/src/lib/landing-content.ts` (`landingModules(t)`):
es la única fuente de `/` y `/self-host`, tipada, sin base de datos ni JavaScript de cliente. Cada
ficha declara:

```ts
{
  key: LandingModuleKey,                 // packages/<key>/manifest.json
  status: "available" | "in-development" | "planned",
  surface: "app" | "panel" | "both",
  order: number,                         // 1..n: orden de filas y pestañas del hero
  name: string,                          // t("…")
  heroTabId: string,                     // pestaña del hero (NotNow es "notnow")
  tagline: string,                       // t("…") — titular de la fila
  description: string,                   // t("…")
  features: string[],                    // t("…") — lista de 3–5 características
  showcase: {
    hero: { light, dark, alt, caption }, // capturas reales en /showcase/*.png
    shots: { light, dark, alt, label }[], // capturas secundarias (3–4)
  },
  selfHost: string,                      // t("…") — una línea en la tarjeta de /self-host
}
```

La app muestra la ficha como fila alterna (captura + descripción + **lista de 3–5
características**) y la tarjeta de `/self-host` como nombre y una línea con `selfHost`. El logo y
su slot de color salen del paquete del módulo (`ModuleLogo` y su manifest); la ficha no los
duplica y `Members`, que es núcleo, sigue en la página.

**Check:** `pnpm check:landing` (`node scripts/check-landing-content.mjs`, en CI tras
`i18n:check`) falla si un módulo empaquetado (sin `027apps.devOnly`) no tiene ficha, si una ficha
`available` está incompleta o le falta una captura en `apps/admin/public/showcase/`, o si una
clave usada por las fichas no está en `catalog.en.json` o en alguna de las 8 traducciones. Al
añadir o cambiar copy de una ficha: `pnpm i18n:scan`, traduce la clave en los 8 locales y ejecuta
`pnpm check:landing && pnpm i18n:check`.

## Capturas

- Datos de demo en inglés e impersonales, nunca de la familia: sin nombres, correos, importes ni tokens reales.
- Las tres páginas usan **capturas reales**: veintisiete pantallas en claro y oscuro (54 PNG),
  servidas desde `apps/admin/public/showcase/` y documentadas en su `README.md`. La fuente son las
  capturas de `docs/mockups/showcase/` (emulador para OweNo, NotNow, Administración, Finanzas,
  Dates y Papers; Playwright para el panel).
- Se cuantizan a 256 colores, con dimensiones fijas y `alt` traducido. Un módulo nuevo añade sus
  capturas con su ficha; un cambio de estilo o de juego de capturas se hace a la vez en app,
  panel y `/self-host`. Nunca una captura real junto a una maqueta.
- **Routines**: capturas reales ya tomadas en T08 (emulador Android y panel, claro/oscuro) y
  guardadas en el showcase; su ficha sigue `in-development` sin imágenes hasta que se cierre la
  prueba en dispositivo físico y se pase a `available`.

## Lo que no va en la landing

- Estado de la instancia (módulos activos, miembros, salud).
- Datos personales o cifras reales.
- Promesas de fechas o funciones no planificadas.
- Analítica de terceros (decisión del propietario: sin analítica por ahora).

## Pendiente

- Verificación en un iPhone real: instalar desde `/app`, cerrar y abrir en modo standalone,
  iniciar sesión, entrar en OweNo y NotNow y ver el aviso de actualización del service worker.
  Es la puerta de cierre del sprint 22 y hasta entonces la tabla dice «verificación pendiente».
- Push web (tarea 12) y consumo del proveedor (tarea 15): siguen `planned` y no se anuncian.
- Revisión nativa de las traducciones (hoy generadas y revisadas en bloque).
- Routines: prueba manual en dispositivo físico Android; paso de la ficha a `available` con las
  capturas reales ya guardadas; la revisión nativa de sus traducciones sigue pendiente, como la
  del resto. La auditoría de seguridad ya está mergeada (#656).
