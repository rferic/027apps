# Amenazas OAuth: riesgos de la auditoría del sprint 24

**Ámbito**: OAuth 2.1 del servidor MCP (`/mcp`, `/mcp/<módulo>`). La instancia es el **Resource
Server**; **Supabase Auth** es el **Authorization Server** (`/oauth/authorize`, `/oauth/token` con
PKCE y `/oauth/clients/register`). La pantalla de consentimiento vive en la instancia
(`/oauth/consent`) y la concesión propia, `public.oauth_grants`, es la fuente de verdad de lo que un
cliente puede hacer sobre MCP.

**Origen**: la auditoría de cierre del sprint 24 registró **0 fallos y 7 riesgos**. Dos se cerraron
antes de producción (validación de scopes del consentimiento y test de aislamiento REST/sesión), uno
se mitigó (phishing de DCR, mostrando al usuario los identificadores reales del cliente) y el resto
se aceptó. Este documento los enumera desde el código, no desde la memoria de la auditoría: cada
riesgo cita el fichero que lo demuestra y la decisión que tiene hoy.

Además de esos siete, al escribir este documento se encontró y se cerró en el mismo PR un hallazgo
adicional (un token OAuth se admitía como sesión en `/api/v1`): se detalla al final y no forma parte
del recuento del audit.

**Método**: lectura de `packages/core/src/mcp/oauth.ts`, `packages/core/src/mcp/grants.ts`,
`packages/core/src/mcp/auth.ts`, `apps/admin/src/lib/mcp/{oauth,handler}.ts`,
`apps/admin/src/app/oauth/consent/**`, `apps/admin/src/app/.well-known/oauth-protected-resource/**`,
`apps/admin/src/app/app/(tabs)/settings/{connections,actions}.ts` y la migración
`supabase/migrations/0049_oauth_grants.sql`. La cobertura citada se ejecuta en CI
(`pnpm --filter admin test`, `pnpm --filter admin e2e` y `pnpm --filter db-tests test`).

## Resumen

| # | Área | Riesgo | Decisión |
|---|---|---|---|
| 1 | DCR | Suplantación de un cliente por su nombre (phishing) | **Mitigado** |
| 2 | Consentimiento | Scope no mostrado que se cuela en la concesión | **Cerrado** |
| 3 | Aislamiento REST/sesión | Un token de sesión o un token OAuth cruzan de superficie | **Cerrado** |
| 4 | Resource metadata | El documento público revela el emisor y los scopes | **Aceptado** |
| 5 | Manejo del token | JWT sin introspección: sigue verificando hasta `exp` | **Aceptado** |
| 6 | Vida de la concesión | La concesión no caduca y no hay límite de clientes | **Aceptado** |
| 7 | Revocación | La revocación en Supabase es best-effort | **Aceptado** |

## 1. DCR: un cliente elige su propio nombre

- **Qué es.** El registro dinámico de clientes está abierto
  (`supabase/config.toml`, `[auth.oauth_server] allow_dynamic_registration = true`). Cualquiera puede
  registrar un cliente con el `client_name` y el `redirect_uri` que quiera; la instancia no tiene
  una lista blanca de clientes.
- **Impacto.** Un cliente malicioso puede llamarse como una aplicación de confianza. Si un miembro
  con sesión aprueba esa solicitud, la concesión queda ligada a un cliente que no es quien dice ser.
  Es phishing de consentimiento, no acceso anónimo.
- **Por qué no se explota sin una cuenta de la instancia.** Registrar el cliente no da ninguna
  concesión: para escribir en `oauth_grants` hace falta una persona con sesión que abra
  `/oauth/consent` y pulse Aceptar. Sin esa aprobación, el token del cliente no abre ningún módulo
  (§11.7 de `docs/mcp.md`).
- **Mitigación existente.** La pantalla de consentimiento no se fía del nombre: muestra el `Client
  ID`, el `Redirect URI` y el host de destino, y avisa en un `role="note"` de que la instancia **no
  ha verificado** al cliente (`apps/admin/src/app/oauth/consent/page.tsx`,
  `ConsentCard`). Es una decisión informada, no un bloqueo.
- **Decisión: mitigado.** El riesgo residual (un usuario que aprueba sin leer) se acepta; cerrarlo
  del todo exigiría una lista blanca de clientes, que hoy no existe.

## 2. Consentimiento: un scope que la pantalla no mostró

- **Qué es.** El formulario envía los scopes como campos `scope`. Un POST forjado podría intentar
  conceder un módulo, o un `read_write` que la instancia no expone, que el usuario nunca vio.
- **Impacto.** Si se aceptara, el cliente obtendría más permisos de los que la persona aprobó.
- **Por qué no se explota sin una cuenta de la instancia.** La Server Action exige una sesión
  (`requireConsentIdentity`) y lee el `client.id` autoritativo de Supabase, nunca de un campo oculto
  (`readRequest`); sin sesión, redirige a `/login`.
- **Mitigación existente (cerrada).** `chosenScopes` rechaza la aprobación completa si algún valor
  no pertenece al conjunto que la pantalla renderizó (`presentedModuleScopes`, calculado de
  `loadGrantableModules`); un valor desconocido no se descarta en silencio
  (`apps/admin/src/app/oauth/consent/actions.ts`, `apps/admin/src/lib/oauth-consent.ts`). Está
  cubierto en `actions.test.ts` (scope desconocido, `read_write` por encima del techo, duplicados) y
  ahora de punta a punta en `apps/admin/e2e/oauth-consent.spec.ts`, que añade un campo `admin:write`
  al formulario real y comprueba que la acción responde `invalid_scope` sin escribir la fila.
- **Decisión: cerrado.**

## 3. Aislamiento entre REST, sesión y MCP

- **Qué es.** Tres credenciales conviven: la cookie de sesión del panel, las claves API
  (`027_svc_`/`027_usr_`) y el token OAuth. El riesgo es que una sirva en la superficie de otra.
- **Impacto.** Un JWT de sesión en `/mcp` daría acceso a MCP sin consentimiento; un token OAuth en
  `/api/v1` saltaría el modelo de scopes REST.
- **Por qué no se explota sin una cuenta de la instancia.** Ambas superficies exigen una credencial
  válida; el riesgo es de elevación entre superficies, no de acceso anónimo.
- **Mitigación existente (cerrada).** El verificador OAuth exige el claim `client_id`, que Supabase
  solo añade a un token emitido a un cliente; una sesión normal no lo lleva y se rechaza
  (`packages/core/src/mcp/oauth.ts`, `oauthCallerFromClaims`). `mcpCaller` responde 401/403 antes de
  tocar el resolvedor de claves o de sesión (`packages/core/src/mcp/auth.ts`). El test de regresión
  `packages/core/src/auth/rest-isolation.test.ts` fija que una sesión se resuelve como `session`,
  nunca como `oauth`, y que `/mcp` la rechaza; `oauth-gate.test.ts` añade que un token OAuth nunca
  alcanza `/mcp/admin`. El sentido contrario (un token OAuth en `/api/v1`) era un hallazgo abierto y
  se cerró en este PR: ver el hallazgo adicional al final.
- **Decisión: cerrado en ambos sentidos.** La sesión no entra en MCP y el token OAuth no entra en
  REST; las claves siguen siendo claves.

## 4. Resource metadata: un documento público

- **Qué es.** `/.well-known/oauth-protected-resource[/mcp[/<slug>]]` es público por diseño
  (RFC 9728): un cliente lo lee antes de tener credencial. Publica el `resource`, el emisor
  (`https://<proyecto>.supabase.co/auth/v1`) y los scopes OIDC que acepta el authorization server.
- **Impacto.** Revela que la instancia usa OAuth, cuál es su proyecto Supabase y qué scopes OIDC
  puede pedir un cliente. Es información de reconocimiento, no de datos.
- **Por qué no se explota sin una cuenta de la instancia.** No hay ningún secreto ni dato de usuario
  en el documento; con él solo no se obtiene token ni concesión. Los scopes anunciados son los OIDC
  del authorization server, nunca los scopes de módulo (`todo:read`), que viven en la concesión.
- **Mitigación existente.** Solo se anuncian los scopes OIDC (`OAUTH_SERVER_SCOPES`), `/mcp/admin`
  no tiene documento (404), un slug desconocido también responde 404 y la respuesta lleva
  `cache-control: public, max-age=300`
  (`apps/admin/src/app/.well-known/oauth-protected-resource/[[...path]]/route.ts`).
- **Decisión: aceptado.** Es el comportamiento que exige el protocolo; reducirlo más rompería el
  descubrimiento.

## 5. Manejo del token: JWT sin introspección

- **Qué es.** El resource server verifica la firma y los claims (`iss`, `aud`, `exp`, `nbf`, `sub`,
  `client_id`) contra el JWKS del proyecto. No hay introspección ni lista de revocación de tokens.
  El JWKS se cachea 10 minutos y se toleran 30 segundos de desfase de reloj
  (`packages/core/src/mcp/oauth.ts`, `createOauthTokenVerifier`). El claim `scope` del token se
  ignora a propósito: los permisos se leen de la concesión en cada petición
  (`apps/admin/src/lib/mcp/handler.ts`, `callerWithGrant`).
- **Impacto.** Un access token robado sigue siendo un JWT válido hasta `exp` (900 s en local,
  `supabase/config.toml`; el valor alojado lo fija Supabase). Rotar una clave de firma tarda hasta
  la caducidad de la caché del JWKS en dejar de confiar en la anterior.
- **Por qué no se explota sin una cuenta de la instancia.** Para tener un token hace falta que una
  persona haya autorizado un cliente. Además, el token por sí solo no concede módulos: sin una fila
  activa en `oauth_grants`, `module_tools` devuelve cero y las tools de módulo responden como
  inexistentes. El token robado solo abre el plano de plataforma (`me`, `list_modules`,
  `module_tools`), que no lee datos de módulos.
- **Mitigación existente.** La autoridad no viaja en el token: la concesión se consulta en cada
  petición, así que revocar corta el acceso sin esperar a `exp`. `oauth-gate.test.ts` prueba que un
  claim `todo:read_write` se ignora cuando la concesión es `todo:read`, y que un token de sesión, uno
  caducado, uno de otro emisor o de otra audiencia se rechazan.
- **Decisión: aceptado.** El residual es la ventana hasta `exp` para el plano de plataforma, sin
  acceso a datos de módulos. Cerrarla exigiría introspección por petición o tokens de vida más
  corta, a costa de latencia y de una dependencia del authorization server en cada llamada.

## 6. Vida de la concesión: sin caducidad y sin límite de clientes

- **Qué es.** `public.oauth_grants` guarda una fila por `(user_id, client_id)` con `created_at`,
  `scopes` jsonb y `revoked_at`. No hay `expires_at`, ni un máximo de clientes por usuario, ni
  rotación automática. Reaprobar actualiza `scopes`, limpia `revoked_at` y conserva `created_at`
  (`packages/core/src/mcp/grants.ts`, `saveOauthGrant`; migración `0049_oauth_grants.sql`).
- **Impacto.** Un cliente aprobado una vez mantiene el acceso indefinidamente hasta que el usuario
  lo desconecta, se borra la cuenta (la FK `on delete cascade`) o se revoca la fila. Un usuario
  puede acumular concesiones sin tope.
- **Por qué no se explota sin una cuenta de la instancia.** Crear una concesión exige la sesión del
  usuario y su aprobación en la pantalla; no hay forma anónima de insertar la fila (ver §7 y el test
  de RLS `packages/db-tests/src/rls/oauth-grants.test.ts`). Mantener el acceso requiere además el
  token del cliente, que solo se obtiene tras esa aprobación.
- **Mitigación existente.** La pantalla de Conexiones lista las concesiones activas con su fecha y
  permite desconectar (`apps/admin/src/app/app/(tabs)/settings/connections/page.tsx`); la
  desconexión surte efecto en la siguiente petición (§7).
- **Decisión: aceptado.** Un plazo de caducidad es una decisión de producto que hoy no está tomada;
  ver «Preguntas para el propietario».

## 7. Revocación: inmediata en MCP, best-effort en Supabase

- **Qué es.** Desconectar ejecuta dos revocaciones: `revokeOauthGrant` marca `revoked_at` en la
  instancia (obligatoria) y después pide a Supabase `revokeGrant` (best-effort). Si el authorization
  server no responde, el segundo paso se traga el error
  (`apps/admin/src/app/app/(tabs)/settings/actions.ts`, `revokeConnectionAction`).
- **Impacto.** Con la revocación de Supabase caída, el cliente conserva sus refresh tokens y puede
  seguir pidiendo access tokens al authorization server. Esos tokens siguen siendo válidos como
  identidad, pero la instancia ya no les da ningún módulo: el gate lee `revoked_at` en cada
  petición. Además, el access token ya emitido es un JWT y sigue verificando hasta `exp`.
- **Por qué no se explota sin una cuenta de la instancia.** La concesión que se revoca pertenece a
  un usuario y a un cliente que ese usuario aprobó; sin la cuenta no hay concesión ni token. La
  revocación no expone datos de otros miembros.
- **Mitigación existente.** El corte de módulos es inmediato y no depende de Supabase: la consulta
  filtra `revoked_at is null` (`packages/core/src/mcp/grants.ts`, `oauthGrantScopes`) y el handler la
  relee en cada petición. `oauth-gate.test.ts` y el smoke
  (`scripts/oauth-smoke.mjs`, paso 11) prueban que el mismo token deja de ver tools al revocar.
  `apps/admin/e2e/oauth-consent.spec.ts` recorre la desconexión real desde Conexiones y comprueba,
  contra la base, que `revoked_at` queda puesto y que la siguiente llamada MCP no descubre ninguna
  tool.
- **Decisión: aceptado.** El residual (refresh tokens vivos si Supabase falla) no da acceso a
  módulos; cerrarlo del todo exigiría reintentar la revocación upstream o alertar de su fallo, que
  hoy no existe. Queda como pregunta al propietario.

## Hallazgo adicional (no estaba en los 7 del audit): un token OAuth no autentica `/api/v1`

- **Qué era.** El access token OAuth es un JWT de Supabase. `resolveCaller` clasificaba cualquier
  `Bearer` que no empiece por `027_svc_`/`027_usr_` como una **sesión** y lo verificaba con
  `supabase.auth.getUser(token)` (`packages/core/src/auth/caller.ts`). GoTrue acepta el access token
  OAuth en `/auth/v1/user`, así que el door de `/api/v1` lo admitía como `session` con el rol del
  perfil: el claim `client_id` estaba en el token, pero nadie lo miraba.
- **Reproducción (antes del cambio).** Se registraba un cliente, se aprobaba el consentimiento y se
  canjeaba el código por un access token; después,
  `GET /api/v1/me` con `Authorization: Bearer <access token OAuth>` respondía **200** con el perfil
  del usuario. Sin token, 401.
- **Impacto.** La pantalla de consentimiento limita los **scopes de módulo sobre MCP**, pero por REST
  el mismo token obtenía todo lo que el rol del usuario alcanza, incluidos módulos que el usuario no
  concedió. Un cliente malicioso o comprometido que el usuario apruebe podría leer y escribir datos
  fuera de lo consentido. Afectaba a la cuenta que aprueba, no a otros miembros de la instancia.
- **Por qué no se explotaba sin una cuenta de la instancia.** Para obtener el token hacía falta que
  una persona con sesión aprobara el cliente; sin esa aprobación no hay token OAuth. El daño se
  limitaba a los datos de esa persona (y a lo que su rol permitiera), nunca a otra cuenta.
- **Mitigación (cerrada en PR #363).** `resolveCaller` lee el claim `client_id` del **mismo JWT que
  `getUser` ya verificó** (con `decodeJwt`, sin un segundo verificador) y, si está presente, rechaza
  la petición con **403 `forbidden`** y el mensaje canónico «This credential is only valid on the MCP
  endpoint» antes de leer el perfil. La sesión y las claves API conservan todo `/api/v1`; MCP no
  cambia y sigue aceptando el token, acotado por la concesión. Regla de superficie: **REST para
  sesiones de primera parte y claves; MCP para clientes OAuth**.
- **Cobertura.** `packages/core/src/auth/caller.test.ts` prueba el token con `client_id` → `forbidden`
  sin resolver sesión ni leer el perfil, la sesión sin `client_id` → 200 y la clave API intacta;
  `packages/core/src/errors.test.ts` fija el 403; `rest-isolation.test.ts` mantiene el otro sentido.
- **Decisión: cerrado.**

## Preguntas para el propietario

Lo que el código no permite decidir y no se ha inventado:

1. **¿Debe caducar una concesión?** Hoy no hay `expires_at` ni renovación periódica. Fijar un plazo
   (por ejemplo, revisar cada 90 días) es una decisión de producto, no un defecto demostrable.
2. **¿Quiere una lista blanca de clientes OAuth?** Cerraría del todo el phishing de DCR (§1), pero
   rompe el registro dinámico que usan los clientes MCP. Es una elección entre comodidad y control.
3. **¿Qué se hace si la revocación en Supabase falla?** Hoy se ignora en silencio porque el gate ya
   cortó MCP. Reintentar o avisar al usuario sería un cambio de comportamiento que nadie ha pedido.
4. **¿La vida del access token y de los refresh tokens es la deseada?** En local `jwt_expiry = 900`
   (`supabase/config.toml`); el proyecto alojado fija los suyos fuera del repositorio y no se puede
   verificar desde aquí.
5. **`phone` no se anuncia en el resource metadata.** `OAUTH_SERVER_SCOPES` lista `openid`, `email`,
   `profile` y `offline_access`, pero la pantalla reconoce `phone` como scope estándar. No es un
   riesgo de seguridad; se anota para confirmar si la omisión es intencionada.
