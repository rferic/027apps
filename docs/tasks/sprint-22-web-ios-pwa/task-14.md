---
id: sprint-22-task-14
titulo: Actualización en vivo con SSE
area: web + core
estado: test 2026-12-07 · implementado y verificado en local; pendiente iPhone real y auditoría de seguridad
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que OweNo y NotNow se actualicen solos en la web, como en la app, sin meter el token de
sesión en JavaScript.

**Decisión del propietario (2026-12-07):** sí, con SSE, y se queda en el sprint.

**Alcance:** un canal propio `GET /app/api/stream` por pantalla abierta, autenticado por la misma
cookie y resuelto en servidor; el servidor vigila los cambios del recurso que esa pantalla mira y
empuja un evento cuando hay algo nuevo; el cliente revalida con lo que ya existe (`router.refresh()`
o revalidación de la ruta). Nada de websocket ni de cliente Supabase en el navegador.

**Restricciones medidas (Vercel Hobby):** una función puede vivir como máximo **300 s**, así que el
`EventSource` se reconecta cada cinco minutos — comportamiento nativo, sin código. La memoria
provisionada (2 GB por ejecución) cuenta mientras la conexión está abierta, aunque esperar E/S no
cuente como CPU. Por eso el canal **solo se abre con la pantalla visible** y se cierra al pasar a
segundo plano, al navegar fuera o al perder la sesión.

**Interruptor por instancia (decisión del propietario, 2026-12-07):** el vivo se activa o desactiva
desde los ajustes de la instancia, no desde el código. Clave nueva `app.live_updates` (booleana,
apagada por defecto: cada instalación decide si paga ese consumo). Con la clave apagada, `/app` no
abre el canal y se queda con la revalidación al volver el foco; el endpoint responde `404` en vez de
quedarse escuchando. La decisión se toma en servidor: el cliente no puede encenderlo.

**Tests:** el canal exige sesión y responde 401 sin ella; sin la pantalla visible no se abre; un
cambio ajeno llega como evento y refresca; cerrar la pantalla cierra la conexión; una reconexión no
duplica eventos ni pierde el último cambio.

**Hecho cuando:** dos sesiones reales, una en la web y otra en la app, ven el mismo movimiento sin
tocar nada, y el consumo de funciones del día sigue dentro de la cuota gratuita.

---

## Estado (2026-12-07): implementado

Un canal SSE propio por pantalla compartida. Nada de cliente Supabase ni websocket en el navegador:
la sesión sigue en cookie HttpOnly y el servidor decide.

**Qué pantallas lo abren.** Las dos pantallas de recurso compartido: el detalle de un grupo de OweNo
(`/app/owe-no/[id]`) y el detalle de una lista de NotNow (`/app/todo/groups/[id]`). Las pantallas
por usuario (índice de listas, mis tareas, bandeja de peticiones) mantienen la revalidación al volver
el foco: su marca cambia con cada lista que mira el usuario y abrir una conexión por pestaña para un
agregado no paga su coste. La decisión queda escrita aquí, no es un olvido.

**Interruptor.** Clave nueva `app.live_updates` (booleana, apagada por defecto) en el catálogo de
`packages/core`, categoría `instance` como `demo.enabled`, con su semilla en
`supabase/migrations/0046_app_live_updates.sql`. Se cambia desde `/panel/settings/instance`. La lee
el servidor (`loadLiveUpdatesEnabled`); el cliente no puede encenderla. Apagada: `/app/api/stream`
responde `404` y `LiveRefresh` ni crea el `EventSource`, solo conserva la revalidación al volver el
foco.

**Endpoint.** `GET /app/api/stream?screen=owe-no|todo&id=<uuid>`, en
`apps/admin/src/app/app/api/stream/route.ts`, `maxDuration = 300`. Sin sesión responde `401`
(el proxy deja de redirigir `/app/api/*` al login: es un handler, no una página). Sin la clave,
`404`. Pantalla desconocida, `400`; id inválido o ajeno, el mismo `404` que la página. La cookie es
la misma de `/app` y la resuelve `loadPanelIdentity`.

**Detección en servidor.** Una consulta barata por pantalla devuelve una revisión opaca: la marca
temporal del grupo/lista y de sus filas (movimientos con `deleted_at` incluido para el borrado
lógico, tareas, peticiones, miembros y categorías) más el número de filas para ver los borrados
duros. Se sondea cada 4 s y se emite cuando avanza. Sin LISTEN/NOTIFY ni infraestructura nueva.

**Evento y datos.** Cada aviso es `id: <revisión>` + `data: changed`: la señal de «algo cambió», sin
importe, descripción ni miembro. El cliente revalida con `router.refresh()` sobre la ruta que ya
tiene. La revisión (epoch, sin espacios) es lo único que viaja y es lo que evita duplicados.

**Duración y reconexión.** El stream se cierra solo a los 290 s con `event: end`, antes del corte de
300 s de Vercel; el `EventSource` reconecta por su cuenta. Al reconectar manda `Last-Event-ID` (o
`since` en una reapertura explícita) y el servidor solo emite si la marca se movió: una reconexión
recupera el último cambio una vez y no repite el que ya se vio.

**Visibilidad.** El canal solo se abre con `document.visibilityState !== "hidden"`; al pasar a
segundo plano se cierra, al volver se reabre (con `since` si ya había una revisión) y al desmontar
la pantalla el efecto lo cierra. Si `visibilityState` no existe, se trata como visible y no rompe.

**Tests (33 nuevos).** `live-channel.test.ts`: abre con la pantalla visible, refresca con un cambio,
ignora la misma revisión dos veces, cierra al ocultar, reabre con la última revisión sin repetirla,
revalida una vez cuando no hay revisión que comparar, cierra al salir y no rompe sin
`visibilityState`. `live-stream.test.ts`: emite un único aviso sin datos cuando la marca avanza, no
anuncia la lectura base, anuncia el cambio perdido con `since`, calla si la revisión del cliente es
la actual, cierra sin evento de fin si el cliente corta y termina solo antes del corte de la
plataforma. `live-updates.test.ts`: lee el interruptor (sin fila = apagado), resuelve el acceso por
módulo y consulta la marca correcta de cada pantalla. `route.test.ts`: `401` sin sesión, `404` con
la clave apagada, `400` de pantalla, `404` de id y de recurso ajeno, y la revisión que llega por
cabecera o por query. Las pruebas de página comprueban que `LiveRefresh` recibe `enabled` del
servidor. También se excluye `/app/api/` del caché del service worker (una respuesta SSE no se
almacena ni se bufferiza) y se sube la versión del shell a `v2`.

Paridad declarada:

- Panel (`/panel`): no cambia ninguna pantalla; el interruptor se edita en los ajustes de instancia
  como cualquier otra clave.
- App Android: no cambia; ya usa su realtime propio.
- PWA (`/app`): cambia el detalle de grupo de OweNo y el de lista de NotNow.
- i18n: dos cadenas nuevas («Live updates» y su ayuda) en los nueve idiomas.
- Contrato/OpenAPI: no cambia (la ruta vive en `/app`, no en `/api/v1`).
- Landing: no cambia; no es un módulo nuevo.

**Verificación local (2026-12-07):** `pnpm lint` (0 errores; avisos previos), `pnpm tsc`,
`pnpm --filter admin test` (264 ficheros, 1 937 tests), `pnpm --filter admin build` (con
`/app/api/stream` como ruta dinámica, sin prerender) y `pnpm i18n:check` (1 462 cadenas × 9
idiomas). Commit de esta tarea: `1d730436`.

**Cómo se mide el consumo (para la tarea 15).** Cada pantalla visible con el vivo encendido es una
invocación de función de ~290 s con la memoria provisionada del plan (2 GB en Hobby) mientras dura:
el coste se lee en Vercel como *Function Duration* (GB-hora o GB-s) por día y *Invocaciones*, con el
proyecto y el rango en Observability → Functions (o `vercel logs`/la API de observabilidad con un
token de lectura). La cuenta es pantallas abiertas simultáneas × tiempo visible ÷ 290 s de
renovación. Con la clave apagada no hay invocaciones del canal: es el punto de comparación que la
tarea 15 debe mostrar junto a la factura del proveedor.

**Pendiente:** comprobación en un iPhone real (dos sesiones, una en web y otra en la app) y auditoría
de seguridad del DoD.

## Correcciones de la auditoría de seguridad (2026-12-07, segunda mitad)

Los hallazgos H3–H8 del informe (item 42) se corrigieron sobre el trabajo ya entregado. H1, H2 y
H9 quedaron en `14d904c0` y no se tocaron.

**H3 (media): tope de conexiones del canal.** Un almacén nuevo no hacía falta: se reutiliza
`rate_limit_counters` a través de `checkRateLimit`, el mismo contador que usa el door. La ventana es
de **300 s**, algo más que la vida de una conexión (290 s), así que cada ventana cuenta las
conexiones vivas y una reconexión dispone de una intento extra.

- **Por identidad: 3.** La PWA es una sola ventana en iOS; 3 da margen a una tableta con pestañas y
  queda muy por debajo del escenario «N pestañas = N funciones» del informe.
- **Por par `(screen, id)`: 30.** Una instancia familiar comparte un grupo entre pocas personas, y
  30 canales ya son 7,5 lecturas del marcador por segundo sobre la misma fila. Al pasarse, el
  cliente conserva la revalidación por foco que ya existía.
- **En el proxy: 30 por IP.** Capa gruesa antes de arrancar la función; no sustituye a las dos
  anteriores. El proxy responde `429` con el sobre del door y `retry-after`. Una caída de la BD en
  esa comprobación no apaga el canal: la ruta sigue aplicando sus topes.
- La ruta responde `429` con `retry-after` al superar cualquiera de los dos. Tests:
  `live-limit.test.ts`, `route.test.ts` y `proxy.test.ts`.

**H4 (media): las mutaciones de `/app` pasan por el guard de escritura.** `appWriteBlock`
(`src/lib/app/write-guard.ts`) compone las mismas dos piezas del door, sin reimplementarlas:
`readMaintenanceMode` y `checkRateLimit`. Mantenimiento gana al presupuesto, y el presupuesto es
`rate_limit.write_per_min` (por usuario, defecto del catálogo). Lo llaman todas las server actions
de OweNo, NotNow, peticiones, poder y ajustes; `signOutAction` queda exento para que un miembro
siempre pueda salir. Una escritura en mantenimiento devuelve el código `maintenance` (503 en el
door) y no toca el dominio; los estados de error de cada formulario lo recogen.

Límite de transporte: una server action no puede fijar el código HTTP de la respuesta (Next la
resuelve como 200/500). Por eso el guard detiene la escritura con el mismo `DomainError` y el
formulario muestra su error; la ruta HTTP propia de H5 sí devuelve `503`/`429` literales. Tests:
`write-guard.test.ts` y la acción de completar tarea (mantenimiento y presupuesto gastado no llaman
al caso de uso).

**H5 (media): el CSV deja de subir por server action.** `serverActions.bodySizeLimit` vuelve a
**1 MB** (afectaba a todas las acciones). La subida vive en
`POST /app/api/owe-no/[id]/import`: tope de **2 MB** para el CSV (413 `payload_too_large`/código
`file_too_large`), comprobación de mismo origen con `isSameOriginMutation` (403), sesión (401), el
guard de escritura de H4 (503/429) y rate limit por minuto. La vista previa sigue sin escribir y el
commit mantiene la clave de idempotencia y la validación de dominio (`previewImport`/`commitImport`,
el mismo caso de uso que la API y el panel); el panel solo cambia el transporte. Tests:
`route.test.ts` y `import-panel.test.tsx`.

**H6 (baja): un canal cerrado ya no queda muerto.** `EventSource` solo avisa al canal cuando queda
`CLOSED` (401/404/503/429); un fallo de red transitorio lo reintenta el propio navegador. El canal
reintenta con retroceso exponencial (2 s, 4 s, 8 s… hasta 30 s); tras **3 intentos** cae a la
revalidación por foco que la app tenía antes del vivo, y al ocultar la pantalla se cancela el
reintento pendiente. Tests: `live-channel.test.ts` con temporizadores falsos.

**H7 (baja): el acceso se revalida durante el stream.** El canal vuelve a comprobar
`loadLiveScreenAccess` cada **60 s**; si el miembro perdió el acceso (o el recurso desapareció), el
stream termina con `event: end` y la reconexión recibe el `404` de la ruta. Así el `id` deja de
publicar épocas y recuentos a quien ya no puede ver el recurso. Un fallo de lectura de acceso no
corta el canal: el siguiente tick lo reintenta. Tests: `live-stream.test.ts`.

**H8 (baja): `app.live_updates` es `superAdminOnly`.** El interruptor factura a la instancia, así que
solo un `super_admin` lo cambia. Se marca en `packages/core/src/settings/catalog.ts`; la semilla de
`0046_app_live_updates.sql` no cambia porque `super_admin_only` es metadato del catálogo, no una
columna de `public.settings`. Tests: `catalog.test.ts` (metadato) y `service.test.ts` (un `admin`
recibe `insufficient_scope` y no escribe).

**Evidencia.** `pnpm lint` (0 errores; avisos previos), `pnpm tsc`, `pnpm --filter admin test`
(267 ficheros, 1 960 tests), `pnpm --filter admin build` (con `/app/api/owe-no/[id]/import` como
ruta dinámica) y `pnpm i18n:check` (1 471 cadenas × 9 idiomas). Paridad declarada: PWA y
panel/servidor; la app Android no cambia.
