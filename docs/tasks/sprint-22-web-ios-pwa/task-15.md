---
id: sprint-22-task-15
titulo: Consumo del proveedor en el panel
area: web + core
estado: parcial · implementación mergeada en staging (PR #609); pendiente validar con token real de Vercel y confirmar asunciones del propietario
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que el propietario de la instancia vea en el panel cuánto consume el servidor —y con
eso decida si deja el vivo de la tarea 14 encendido— con el proveedor y sus credenciales
configurables desde el panel, sin tocar código.

**Por qué ahora.** El vivo con SSE gasta tiempo de función: 300 s por conexión y memoria provisionada
mientras dura. Hoy esa decisión se toma a ciegas. Sin datos, el interruptor `app.live_updates` es una
apuesta.

**Alcance.**

- Sección nueva en `/panel/settings`, visible solo para `super_admin`, con tres partes: estado (qué
  proveedor está configurado, si responde y cuándo se leyó), credenciales y gráficas.
- Adaptador de proveedor con una sola implementación: **Vercel**. La interfaz existe para que la
  instancia que no vive en Vercel no quede sin salida; no se escriben adaptadores que nadie usa.
- Datos: `GET /v1/billing/charges` (FOCUS v1.3, por día, hasta un año) y la API de observabilidad
  para las métricas que el plan exponga. Se guarda una caché de la última lectura para no golpear la
  API en cada visita y se muestra su antigüedad.
- Estados obligatorios: sin credenciales, credenciales inválidas, plan sin facturación (Hobby), sin
  datos en el rango y error del proveedor. Los cuatro se ven distintos y dicen qué hacer.

**Decisiones que tomo yo (revisables en la revisión de la tarea).**

1. **El token vive cifrado en la base de datos**, no en una variable de entorno: se configura desde
   el panel, que es lo que se ha pedido, y una variable de entorno no se puede cambiar desde ahí.
   Cifrado AES-GCM con clave en `PROVIDER_TOKEN_KEY` (entorno); sin la clave, la sección no escribe
   nada y lo dice.
2. **Token de solo lectura**, y el panel comprueba el alcance al guardarlo con una llamada real: no
   se acepta un token que no responda.
3. **Nunca se devuelve el token al cliente**, ni enmascarado: solo se muestra el sufijo y la fecha
   del último cambio, con quién lo cambió.
4. En Hobby no hay cargos: si la API devuelve vacío, la pantalla lo dice y muestra métricas de uso
   en lugar de una gráfica de euros a cero, que sería mentira.

**Decisiones pendientes del propietario.**

- Si el alcance mínimo del token le vale con rol de lectura de equipo, o prefiere un token de
  proyecto.
- Si quiere la sección en `super_admin` (mi propuesta) o solo en el propietario de la instancia.

**Antes de escribir código:** una llamada real con un token válido para saber qué devuelve el plan
Hobby de verdad. Si no devuelve nada útil, la tarea se replantea antes de construir gráficas vacías.

**Tests:** sin credenciales, la sección pide configurarlas y no llama al proveedor; un token inválido
no se guarda; la respuesta se cachea con su antigüedad; Hobby muestra «sin facturación» y no una
gráfica a cero; solo `super_admin` entra; el token nunca aparece en la respuesta ni en los logs.

**Hecho cuando:** el propietario ve en el panel el consumo del día y decide con eso si el vivo sigue
encendido, sin salir de la app.

## Implementación (2026-12-26)

- **Sección** `/panel/settings/provider` (entrada «Provider usage» en Ajustes, solo `super_admin`):
  estado del proveedor, credenciales y gráficas; tres tarjetas sobre superficie del panel y copy en
  los 9 idiomas.
- **Núcleo** (`packages/core/src/provider/`): `adapter.ts` (puerto), `vercel.ts` (única
  implementación: FOCUS `GET /v1/billing/charges` + métricas `POST /v1/usage-metrics/query`, las
  que expone el plan), `usage.ts` (servicio, estados `unconfigured`, `invalid_credentials`,
  `no_billing`, `no_data`, `provider_error`, `ok`; verificación real al guardar; caché de la última
  lectura), `store.ts` + migración `0057_provider_consumption.sql` (`provider_credentials`,
  `provider_usage_cache`; RLS cerrada, solo service_role) y `api.ts`
  (`GET /api/v1/settings/provider`, `PUT`/`DELETE /api/v1/settings/provider/credentials`, sesión
  `super_admin`, auditoría en `admin_actions`, nunca devuelve el token).
- **Cifrado**: AES-256-GCM de `crypto.ts` con `PROVIDER_TOKEN_KEY` (32 bytes base64) y AAD
  `provider_tokens.vercel`; sin clave válida la sección se abre en solo lectura y lo dice. El
  token no se devuelve ni enmascarado: solo sufijo de 4 caracteres, fecha y autor.
- **Caché**: 60 min para lecturas con éxito (`ok`, `no_billing`, `no_data`) y 5 min para fallos,
  con `readAt` visible en la interfaz; guardar o borrar credencial la invalida.
- **Hobby**: cargos vacíos con métricas de uso se muestran como «sin facturación» con las métricas
  en lugar de una gráfica de euros a cero. `no_data` se distingue cuando tampoco hay uso. La API
  real de Hobby contesta `404` con `error.code = "costs_not_found"` a `GET /v1/billing/charges`;
  el adaptador lo trata igual que `402`/cuerpo vacío (`no_billing`, token válido en `verify()`), y
  cualquier otro `404` sigue siendo `provider_error` sin echar el cuerpo atrás.
- **Tests**: `packages/core/src/provider/{usage,api,vercel}.test.ts`,
  `apps/admin/src/components/provider-consumption-panel.test.tsx`,
  `apps/admin/src/app/(panel)/panel/settings/provider/page.test.tsx`,
  `apps/admin/src/lib/provider-credentials.test.ts` y
  `packages/db-tests/src/rls/provider-consumption.test.ts`.
- **Asunciones para que el propietario confirme**:
  - La sección queda para `super_admin` (propuesta de la tarea), no para un «propietario de
    instancia» separado: hoy ese rol no existe en el modelo.
  - Token de solo lectura de Vercel con alcance de equipo/proyecto; la petición no envía `teamId`
    (la API lo infiere del token si aplica). Un token de proyecto puede no ver facturación.
  - La llamada real con el token del propietario (cuenta `eric-rf`, plan Hobby, 2026-12-26) devolvió
    `GET /v1/billing/charges` → `404` `{"error":{"code":"costs_not_found","message":"Costs not found"}}`
    (también con `teamId`) y `POST /v1/usage-metrics/query` → `200` con `results.totalValue`
    numérico (probado `function_invocations` → `470`), forma compatible con el parser. El
    adaptador ya mapea `404 costs_not_found` a `no_billing`; los tests usan esas respuestas como
    fixtures sin token real.

**Estado en staging (PR #609, sprint 29).** Mergeada en `staging` el 2026-12-26. Queda **parcial**:
sin un token real de Vercel no se validó la respuesta real del plan Hobby ni la forma exacta de
`POST /v1/usage-metrics/query`, y las asunciones de arriba siguen pendientes de confirmación del
propietario (sección solo `super_admin`; token de solo lectura de equipo/proyecto sin `teamId`). La
landing y `docs/ai/landing.md` mantienen el consumo del proveedor como `planned` y no lo anuncian;
el seguimiento queda en el [sprint 29](../sprint-29-finanzas-y-landing/README.md).

**Corrección Hobby (2026-12-26).** El adaptador trata `404` con `error.code = "costs_not_found"`
como `no_billing` (leyendo el cuerpo de forma segura, sin eco) y conserva `402`, `401`/`403`, `5xx`
y el resto de estados; `verify()` acepta el token de Hobby y `read()` devuelve `no_billing` con las
métricas de uso. Tests con fixtures de las respuestas reales en `vercel.test.ts`.
