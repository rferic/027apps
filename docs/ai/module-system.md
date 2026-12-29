# Sistema de módulos — documentación canónica para IA

**Manifest version:** 1.2.0
**Estado:** Aprobado (sprint 12, 2026-10-31)
**Contrato base:** `docs/superpowers/specs/2026-10-26-modulo-system.md` §3
**Esquema:** `docs/ai/manifest.schema.json`
**Flujo de creación:** `docs/flows/new-module.md`

Este documento es la fuente única de verdad para agentes. Si algo contradice la spec del
sistema de módulos §3, gana la spec y este documento se corrige en el mismo PR.

## 1. Qué es un módulo

Un módulo es un paquete del monorepo en `packages/<key>/` con un `manifest.json` que declara
su DDL, settings, i18n, scopes, tools MCP, canales, eventos, hooks, páginas de admin y
documentación por capacidad. La instalación es global por instancia; la activación es por
usuario/grupo. El módulo no se sirve si no está `active`.

Un módulo **no declara rutas HTTP de `/api/v1` en el manifest**: los endpoints son parte de la
spec del módulo y se implementan en su capa de aplicación. El manifest solo declara DDL,
settings, tools/eventos/hooks y scopes para validación mecánica.

## 2. Contrato del manifest

El manifest vive en `packages/<key>/manifest.json` y se valida contra
`docs/ai/manifest.schema.json`.

Ejemplo completo:

```jsonc
{
  "key": "split-expenses",
  "name": "Split Expenses",
  "branding": {
    "description": "Shared family expenses with balances and settlement",
    "icon": "assets/icon.svg",
    "color": "teal"
  },
  "version": "1.0.0",
  "is_public": false,
  "migrations": [
    {
      "version": "1.0.0",
      "up": "./sql/1.0.0-up.sql",
      "down": "./sql/1.0.0-down.sql",
      "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000",
      "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000"
    }
  ],
  "settings": [
    {
      "category": "split_expenses",
      "label": "Split Expenses",
      "icon": "split-expenses",
      "sort_order": 10,
      "settings": [
        {
          "key": "default_currency",
          "type": "currency",
          "default": "EUR",
          "label": "Default currency",
          "help": "Currency used by default in this module",
          "is_public": true,
          "is_secret": false,
          "mcp_access": "read",
          "sort_order": 10
        }
      ]
    }
  ],
  "i18n": ["es", "ca", "en", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["expenses:read", "expenses:write", "balance:read"],
  "mcp_tools": [
    {
      "name": "expenses_list",
      "kind": "read",
      "description": "List group expenses",
      "scopes": ["expenses:read"]
    }
  ],
  "channels": [
    {
      "pattern": "expense-group-{id}",
      "members_fn": "split_expenses_expense_group_members"
    }
  ],
  "events": [
    {
      "type": "expense.created",
      "target": "channel:expense-group-{id}",
      "notify": ["push"]
    }
  ],
  "hooks": { "user.deactivated": "handle_user_deactivated" },
  "admin_pages": [
    {
      "route": "overview",
      "label": "Expenses overview",
      "icon": "chart",
      "group": "module",
      "role": "admin"
    }
  ],
  "admin_screens": [
    {
      "key": "overview",
      "title": "Expenses overview",
      "api_route": "/api/v1/split-expenses/groups"
    }
  ],
  "docs": {
    "readme": "README.md",
    "api": "docs/api.md",
    "mcp": "docs/mcp.md",
    "settings": "docs/settings.md",
    "events": "docs/events.md"
  }
}
```

### Invariantes

- `key` único, kebab-case; `name`/`label` en inglés; `version` semver. Palabras reservadas:
  `admin`, `mcp`, `api`, `core` no pueden ser `key`.
- **`key` es técnico y `name` es la marca**: la clave nombra cosas que no se renombran sin
  migración (esquema `module_<key>`, paquete `packages/<key>`, ajustes `<key>.*`,
  `/panel/<key>/...` y el `openModule` de la app); el nombre es solo lo que se muestra.
  Un cambio de marca actualiza `name` y las traducciones, nunca la `key`. Por eso NotNow vive en
  `key: "todo"` y su URL de panel es `/panel/todo`, decisión tomada el 2026-11-28: la URL puede
  ser técnica.
- **La API pública usa el slug público del módulo, no la `key`**: el slug es minúsculas y sin
  separadores. NotNow se sirve en `/api/v1/notnow` (`key: "todo"`) y OweNo en `/api/v1/oweno`
  (`key: "owe-no"`). `/api/v1/todo` quedó **deprecated** el 2026-12-08 y `/api/v1/owe-no` el
  2026-12-09 como alias: `apps/admin/next.config.ts` los reescribe al path canónico, **nunca**
  con un 30x —un redirect rompería los POST de la app Android, que no sigue redirecciones en
  métodos no seguros—. Los aliases se declaran en `API_PATH_ALIASES`
  (`packages/core/src/openapi/registry.ts`), se publican en el OpenAPI como `deprecated` con
  `x-027-alias-of`, y `scripts/check-openapi.mjs` rechaza un alias que no apunte a una operación
  con handler. El slug público tampoco renombra la `key` técnica: `packages/owe-no`, el esquema
  `module_owe_no`, los ajustes `owe_no.*` y `/panel/owe-no/settings` siguen en la `key`.
- **La instancia puede renombrar sin tocar el paquete**: `module_registry.public_names` es un
  mapa `idioma → nombre público` con los nueve locales soportados. `ModuleView.name` llega **ya
  resuelto** para el idioma de la petición: `public_names[idioma]` si existe y, si no, el `name`
  del manifest; **nunca** cae al nombre de otro idioma, así que lo no rellenado se ve de fábrica.
  La app resuelve con el idioma de la petición (`/api/v1/me/modules?locale=`, el mismo con el que
  pinta la interfaz: cookie o `Accept-Language`) y, sin parámetro, con el del perfil —así la app
  Android no cambia—; el panel pasa `?locale=` con el suyo. Un `public_names` sin entrada para ese
  idioma vuelve al `name` del manifest, nunca al nombre de otro idioma. El manifest sigue siendo la fuente
  del nombre de fábrica (`default_name`), que es el placeholder del panel y al que vuelve un
  idioma al vaciar su campo; un upgrade no pisa el mapa. El `key` no cambia. Al instalar, el
  instalador siembra `public_names` con la traducción del `name` del manifest en los
  `locales/<locale>.json` del paquete (Finanzas lo hace con los nueve valores de su spec).
- `is_public` e `i18n` son obligatorios; `i18n` usa los locales soportados
  (`en`, `es`, `ca`, `it`, `fr`, `de`, `pt`, `gl`, `eu`) e **incluye `en` siempre**.
- Cada migración declara `up` y `down`, con `digest` y `down_digest`; cada
  `migrations[].version` es única en el manifest.
- `settings[].category` = `snake_case(key)` del módulo; `settings[].icon` es opcional; se
  respeta `is_public`.
- `scopes` siguen `recurso:acción`; viven en el manifest y el instalador los copia a
  `module_registry.scopes` para resolverlos por petición. **Un scope no es global**: dos módulos
  pueden declarar `expenses:read` y no se abren el uno al otro. La ruta de un módulo declara su
  `moduleKey`; el door comprueba que el módulo está `active`, que el llamante tiene acceso
  (`admin`/`super_admin`, módulo público o `user_modules` activo) y que el scope pedido está
  entre los declarados. Sin acceso, un módulo desconocido y un módulo desactivado responden el
  mismo `403 insufficient_scope`; `anon` recibe `401`. Un scope de Core nunca satisface una ruta
  de módulo.
- **Una clave delegada solo alcanza lo que sus propios scopes permiten**: además de lo anterior,
  una ruta `:read` exige `<key>:read` o `<key>:read_write` en la clave, y una de escritura exige
  `<key>:read_write`. El manifest dice qué ofrece el módulo; no dice qué puede hacer la clave.
- Las tools MCP referencian un scope declarado.
- Cada evento declara `type`, `target` (`admins`|`all`|`user`|`channel:<pattern>`) y
  opcionalmente `notify`; un target de canal exige un `channels[].pattern`.
- `branding`: `description` en inglés no vacía; `icon` SVG monocromo con `currentColor` y
  safe-zone 24/48 px; `color` entre los slots del DS (`teal`, `indigo`, `violet`, `amber`,
  `rose`, `emerald`, `sky`, `slate`, `graphite`, `fuchsia`, `cyan` — `graphite` añadido en la tarea 03
  del sprint 26 (`--module-graphite` usa `#334155` en claro y `#94A3B8` en oscuro), `fuchsia`
  en el sprint 27 para Dates (`--module-fuchsia` usa `#A21CAF` en claro y `#E879F9` en oscuro) y
  `cyan` en el sprint 28 para Papers (`--module-cyan` usa `#0E7490` en claro y `#22D3EE` en
  oscuro)), nunca hex libre. El icono se sirve en
  `GET /api/v1/modules/{key}/icon` (público y cacheable) y el listado de módulos expone
  `branding: { color, icon }` para que la app pinte cada módulo con su color y su logo; al
  entrar en un módulo, ese color tiñe botones, enlaces y el degradado de fondo.
- Los iconos de categoría y glifos propios de un módulo son nombres de la **paleta compartida**
  (`@027apps/core/icons`, fuente en `packages/core/src/icons/registry.json`), nunca listas de paths
  locales; `pnpm icons:check` falla si un catálogo referencia un icono fuera del registro o si queda
  un mapa de iconos en el módulo. El `branding.icon` sigue siendo el SVG propio del módulo
  (`assets/icon.svg`).
- Cada tool MCP declara `name`, `kind` (`read`|`write`), `description` en inglés y `scopes`;
  opcionalmente `audience` (`user`|`admin`, por defecto `user`), `exposure` (`default` u
  `optional`, por defecto `default`) y `examples` (preguntas reales; una lista vacía equivale a no
  declararlas y ninguna entrada puede quedar vacía).
  `mcp_exposed = read` oculta y bloquea las de `write`. Una tool `read` no puede exigir un scope
  de escritura: el schema lo rechaza salvo las excepciones auditadas y documentadas en
  `WRITE_SCOPED_READ_EXCEPTIONS`.
- Cada setting declara `key`, `type` (`string`|`int`|`bool`|`currency`|`locale`|`url`|`json`),
  `label` en inglés, `is_public`, `is_secret`, `mcp_access`, `sort_order`; `help` es
  opcional. Un setting con `is_secret: true` **no declara `default`** ni puede ser público:
  su valor llega por el gestor de secretos.
- Un setting `type: "string"` puede declarar `control: "select"` con `options`
  (`[{ "value": "compact", "label": "Compact" }]`): `value` no vacío y único, `label` en
  inglés; si declara `default`, debe ser uno de esos `value`. El panel lo pinta como selector
  y la API expone `control: "select"` con sus `options` ya localizadas; un valor guardado que
  ya no está en `options` se muestra tal cual y se corrige eligiendo uno. `control: "number"`
  o `"slider"` es solo para `int` y `slider` exige `min` y `max`; `control` y `options` no se
  mezclan con otros tipos.
- Cada canal declara `pattern` y `members_fn` (función SQL security definer que devuelve los
  `user_id` con acceso).
- Los `hooks` referencian eventos del Core o del propio módulo; el valor es el nombre de la
  función `snake_case` que los atiende.
- `contract`: entero obligatorio; debe **igualar** `CORE_CONTRACT`. Solo sube con cambios
  incompatibles del contrato (campos obligatorios, semántica); los aditivos no lo mueven. Un
  módulo de otra generación no instala ni actualiza, y el error dice cuál espera el Core.
- `app`: `{ "visible": boolean }`, por defecto `true`. Un módulo con `visible: false` es de
  **fondo**: no aparece en el lanzador de la app ni tiene pantallas móviles, pero conserva panel,
  ajustes, eventos y workers. `is_public` sigue siendo visibilidad de acceso, no de UI.
- **Quién puede usar el módulo** se cambia desde `/panel/<key>/settings` («Quién puede usarlo»,
  `PATCH /api/v1/modules/<key>` con `{ "is_public": true }`). Un módulo público y activo aparece en
  la app de **todos** los usuarios —listado, widgets y scopes de su API— sin concesión individual;
  uno privado necesita una concesión a un miembro o a una categoría. El valor del panel sobrevive a
  una actualización (`upgrade` no lo toca); una **reinstalación** vuelve a tomar el `is_public` del
  manifest, así que un módulo que nace público lo declara ahí.
- Mientras un módulo es **público**, las concesiones no cambian quién puede usarlo: se conservan
  para cuando vuelva a ser privado y porque las invitaciones las preseleccionan (el panel lo dice
  en la propia sección). Una **clave delegada** sí respeta la publicidad: sus scopes de módulo se
  validan contra las concesiones **o** contra los módulos activos públicos, igual que la sesión.
- `requires`: lista de `{ key, version }`; la versión es un **mínimo** (`1.2.0`, no rangos).
  Instalar exige que la dependencia esté **instalada** (y con versión suficiente); activar, que
  esté **activa**. Desactivar o desinstalar se niega mientras otro módulo instalado la requiera.
  Un módulo no puede requerirse a sí mismo y no se permiten duplicados; los ciclos se rechazan al
  instalar. Las reglas se resuelven contra `module_registry` (`app_visible`, `requires`), no
  leyendo paquetes en cada transición.
- `app_actions`: `[{ key, label, icon, screen }]`; solo en módulos con `app.visible: true`. `screen`
  es un identificador del registro de pantallas de la app (nunca una URL ni HTML) y `label` es la
  clave de traducción que la app resuelve en sus 9 idiomas. El catálogo del llamante
  (`GET /api/v1/me/modules`, tarea 01 del sprint 15) las devolverá solo para módulos `active` a
  los que tiene acceso; el FAB de la app se compone de ellas y no hay lista hardcodeada. Hoy el
  registry las guarda y la ficha del panel las muestra en solo lectura.
- **i18n del paquete**: `locales/<locale>.json` es un mapa plano `{ "texto en inglés":
  "texto traducido" }` para cada locale declarado en `i18n`. El instalador y la actualización los
  copian a `public.translations` con `source = 'module:<key>'`; el panel los superpone a su
  diccionario, así que las etiquetas y ayudas del manifest se ven en el idioma de la interfaz.
  Un fichero ausente o inválido solo deja ese texto en inglés (no rompe la instalación) y las
  filas `manual`, `import` y `code` **nunca** se sobrescriben. Al desinstalar se borran por
  `source`. La clave es el texto inglés exacto del manifest, no un identificador propio.
- `demo`: `{ seed_fn, clear_fn }` (objeto: ambas o ninguna). `seed_fn(ids jsonb) returns jsonb`
  recibe los ids del dataset del Core (`{ users: [{ email, id }], category_id, invitation_id,
  operator_id }`) y devuelve recuentos; `clear_fn() returns jsonb` borra solo lo que sembró. Los
  ids conservan `users`, `category_id` e `invitation_id`; `operator_id` es el uuid del
  administrador que instala el dataset desde una sesión (o `null` cuando llama una clave de
  servicio o un emisor antiguo), para que un módulo con datos por propietario pueda asignar sus
  filas de demo al administrador que las instaló. El Core las ejecuta en una transacción al
  sembrar y al borrar demo, y llama a `clear_fn` **antes** de borrar el esquema al desinstalar.
  Solo corren con `demo.enabled` y nunca en producción (`ALLOW_DEMO_DATA=true` es el opt-in
  explícito de staging); nunca reciben datos reales ni envían correo.
- `jobs`: `[{ key, schedule, fn, timeout_seconds? }]`. `schedule` es un cron de **5 campos**
  (`minuto hora día mes día_semana`), validado al instalar; `fn` es una función del esquema del
  módulo que se ejecuta **sin usuario** (el Core la llama como servicio, con timeout, y nunca le
  pasa datos de una sesión). Día del mes y día de la semana deben coincidir **ambos** cuando los
  dos están restringidos (simplificación deliberada del OR de cron). Los trabajos de un módulo
  inactivo no se ejecutan y se borran al desinstalar. El registro copia `jobs` para que el
  despachador no lea paquetes en cada minuto.
  El despachador evalúa el cron en **UTC**, ejecuta cada trabajo en una transacción con
  `statement_timeout` y `search_path` del esquema del módulo (las tablas se resuelven sin
  cualificar, igual que en las migraciones), y reclama la fila de `module_job_runs` antes de
  ejecutar: dos llamadas en el mismo minuto no duplican. Un fallo se registra y no aborta el lote.
  **Ajustes y zona horaria en el trabajo**: como el SQL del módulo no puede leer `public`, antes de
  llamar a `fn` el despachador publica en variables de sesión locales
  `app.module_settings` (jsonb con las claves completas y valores de los ajustes de la categoría
  del módulo, por ejemplo `{"finances.statement_reminder_days":14}`) y
  `app.instance_timezone` (la zona IANA de `localization.timezone`, `UTC` si falta). La función
  las lee con `current_setting('app.module_settings', true)` y
  `current_setting('app.instance_timezone', true)`; al terminar se restauran. Un valor ausente o
  mal formado es responsabilidad del módulo (conviene caer al valor por defecto).
  **Avisos desde un trabajo**: el SQL de un módulo no puede escribir el outbox del Core (el
  instalador prohíbe cualquier referencia a `public`). Un trabajo que debe avisar sin que nadie
  abra la app devuelve `{ "notices": [{ type, target, subject_id?, resource, payload?, notify? }] }`
  y el despachador los encola en la misma transacción, con dos reglas: el `type` empieza por
  `<key>.` (nadie habla por otro módulo) y cada aviso pasa la validación del outbox (`target`,
  `subject` en los de usuario, solo `push`). Lo que el trabajo marca antes de devolverlos es su
  propia idempotencia; el despachador no deduplica. El tick de `module-jobs` publica lo encolado
  al terminar, así que un aviso sale en el mismo tick y no espera a una escritura cualquiera.
- `dashboard_widgets`: cada widget declara `key` (`modulo.dato`, con guion permitido en el
  prefijo), `type` (`summary`|`metric`|`list`), `surface` (`app`|`panel`), `title`, `icon`,
  `order` y `data_fn`, una función del esquema del módulo `(user_id uuid) returns jsonb` que
  **filtra por ese usuario** (en `surface: panel` el panel es de administración y la función
  puede devolver datos de instancia, como hace OweNo). El Core la llama al componer `GET /api/v1/me/dashboard`; si la
  función falla, el widget se omite y el dashboard sigue. Sin HTML ni JS del módulo.
  La función devuelve `{ "value": string | number, "label"?: string, "detail"?: string,
  "params"?: Record<string, string | number> }`; el panel pinta `value` con `label` y `detail`
  como texto secundario, y nunca interpreta claves que no conozca. **`title`, `label` y `detail`
  son claves en inglés**: el panel los traduce con los `locales/*.json` del módulo y sustituye
  `params` en los placeholders `{nombre}`. Cada tarjeta muestra el logo del módulo y enlaza a
  `/panel/<key>`. Cualquier otro campo se ignora. **Los textos no se pluralizan en SQL**: el
  widget devuelve cifras y una clave con `params` (`"Members {members} · Movements {movements}"`),
  y el panel la traduce; evita `"1 groups"`.
- **Páginas de admin y acceso a datos**: el host solo renderiza una página de módulo tras
  comprobar sesión, rol del manifest y `active`, y le pasa un `ModulePageContext`
  (`@027apps/core/modules/pages.js`): `{ moduleKey, caller, db, locale, messages, searchParams,
  linkComponent }`. `linkComponent` es el enlace del panel (`next/link`) inyectado por el host:
  las páginas navegan sin recarga completa sin importar Next; si falta, usan `<a>`.
  `searchParams` es el mecanismo de detalle mientras no haya segmentos dinámicos
  (`?group=<id>`); la página valida el parámetro y el envoltorio resuelve el 404. La página usa
  el **servicio del módulo** (`packages/<key>/src/service.ts`), el mismo que su API, en vez de
  llamarse a sí misma por HTTP. Las reglas de quién ve qué viven en ese servicio, una sola vez;
  las páginas no las reimplementan. El panel es de administración: lee todo y **escribe con
  auditoría** cuando el módulo lo permite (D26).
- **Páginas que escriben**: el paquete no puede importar código del panel (alias `@/`) ni
  depender de Next. La página `packages/<key>/admin/<route>/page.tsx` es **presentacional** y
  recibe las acciones como props; `MODULE_PAGES` apunta a un **envoltorio** de la app
  (`apps/admin/src/components/...`) que las inyecta desde un fichero `"use server"`. El
  envoltorio no decide reglas ni permisos: el gate y la autorización viven en la acción y en el
  dominio. Así el paquete sigue sin Next y la sesión no sale de la app.
- **Páginas de admin en el idioma del panel**: `messages` es el mapa plano de
  `locales/<locale>.json` del módulo (con `en.json` como respaldo) y `locale` el idioma de la
  sesión. La página traduce con `t("English text", context.messages)`: **nunca** deja un literal
  inglés en el JSX. Las etiquetas de `admin_pages` se traducen con el mismo mapa. El host pinta la
  navegación del módulo (sus páginas + Ajustes) a partir del manifest, así que una ruta nueva no
  necesita enlace propio.
- **Claves reservadas**: la `key` del módulo se sirve en `/panel/<key>`, así que no puede
  coincidir con una ruta fija del panel (`admin`, `api`, `categories`, `core`, `docs`, `help`,
  `invitations`, `keys`, `mcp`, `members`, `modules`, `settings`). El manifest lo rechaza con
  «reserved».
- `admin_pages`: `route` de un solo segmento (`^[a-z0-9]+(-[a-z0-9]+)*$`, sin `/`, `..`,
  `%2e` ni rutas reservadas), `label` en inglés, `icon` del DS, `group` (`module`) y `role`
  (`admin`|`super_admin`). El componente vive en `packages/<key>/admin/<route>/page.tsx` y el
  CI del Core exigirá que exista; se sirve en **`/panel/<key>/<route>`** (y `overview` en
  `/panel/<key>`) solo si el módulo está `active`; un módulo no activo muestra una pantalla de
  «no disponible» con enlace a sus ajustes, sin cargar sus páginas. La ficha (ajustes,
  concesiones, demo, trabajos) vive en `/panel/<key>/settings`, dentro del espacio del módulo y
  con su pestaña **Ajustes**; sigue accesible aunque el módulo esté desactivado. Todo módulo
  instalado con páginas aparece en la barra lateral del panel, en el grupo **«Módulos»**, en el
  orden del catálogo y con su logo y su nombre: si está activo enlaza a `/panel/<key>`, y si está
  desactivado o instalado sin activar enlaza directamente a `/panel/<key>/settings` con una
  marca visual. Las URLs antiguas `/panel/modules/<key>` y `/panel/modules/<key>/settings`
  redirigen con 308 a `/panel/<key>/settings`, y `/panel/modules/<key>/<route>` a
  `/panel/<key>/<route>`.
- `admin_screens`: `[{ key, title, api_route? }]` declara las pantallas de administración que el
  módulo ofrece a la **app** (D1 del sprint 21), para que la sección Administración sepa qué
  entrada mostrar sin hardcodear. `key` es técnico y `snake_case` (único en el módulo); `title` es
  el **texto en inglés** que el módulo traduce con su `locales/<locale>.json`, igual que `label`
  en `admin_pages`; `api_route` es opcional y, si existe, es una ruta **relativa a esta
  instancia** que empieza por `/api/v1/` (nunca una URL absoluta ni `..`), el endpoint que la
  pantalla consume. No sustituye a `admin_pages`: una página es la vista del panel, una pantalla
  es la entrada de la app. `GET /api/v1/modules/{key}` las publica en `admin_screens` (y
  `[]` cuando el módulo no declara ninguna), para que la app no tenga que leer el paquete.
- Documentación por capacidad: `docs.readme` obligatorio; `docs.api` obligatorio si declara
  `scopes`; `docs.mcp` si declara `mcp_tools`; `docs.settings` si declara `settings`;
  `docs.events` si declara `events`/`channels`. El CI del Core exigirá el fichero y que cada
  nombre declarado aparezca en su documento. Un módulo sin `README.md` no instala.

El esquema JSON valida la forma; las referencias cruzadas (scopes de las tools, targets de
eventos contra `channels[].pattern`, `settings[].category` = `snake_case(key)` y la
documentación por capacidad) las validará el registry/CI del Core. Mientras no exista, el
agente debe comprobarlas manualmente.

## 3. Propiedades y requisitos

### Estructura del paquete

```text
packages/<key>/
  manifest.json
  README.md
  sql/
    1.0.0-up.sql
    1.0.0-down.sql
  docs/
    api.md
    mcp.md
    settings.md
    events.md
  admin/
    <route>/page.tsx
  locales/
    es.json
    ca.json
    en.json
  src/
    schemas/
    usecases/
    resources/
```

### Dónde se leen en producción

El runtime lee el paquete con `readFile`: en local, `MODULES_ROOT` o el `packages/` del monorepo
junto a `apps/admin`; en Vercel, el `packages/` que `outputFileTracingIncludes` copia junto al
root de la función (`apps/admin/next.config.ts`). Un manifiesto, SQL, docs, locales, iconos o
páginas de admin nuevos entran en `MODULE_PACKAGE_FILES`; si falta uno, el módulo instala en
local y falla en el preview. Nunca se copian `.env` ni secretos.

### Requisitos

- `README.md` obligatorio. Documenta el propósito, las capacidades y cómo se usa.
- `docs/api.md` obligatorio si el manifest declara `scopes`.
- `docs/mcp.md` obligatorio si declara `mcp_tools`.
- `docs/settings.md` obligatorio si declara `settings`.
- `docs/events.md` obligatorio si declara `events` o `channels`.
- DDL `up`/`down` reversible, con digests verificables.
- Settings completos y con `is_secret` cuando corresponda.
- i18n con claves en inglés como clave; el texto visible se traduce.
- Scopes en el manifest; el instalador los copia a `module_registry.scopes` para resolverlos
  por petición (ver §3bis).
- Páginas de admin con componente existente y ruta válida.
- Sin secretos en el paquete ni en el manifest.
- Un paquete de pruebas puede marcarse `027apps.devOnly: true` en su `package.json` (no en el
  manifest: el esquema es estricto). El catálogo del panel no lo ofrece con
  `NODE_ENV=production`; en local y staging sí, para poder ejercitar el runtime.

### 3bis. Esquema, privilegios y RLS

- El DDL corre como `module_installer`: crea el esquema `module_<key>` y sus objetos, y **no puede**
  tocar `public`, `auth` ni crear `security definer`. El guard de SQL (`assertSafeModuleSql`) solo
  permite dos referencias auditadas a `public`: `public.core_current_user_id()` en políticas y
  `references public.profiles(...)` como destino de FK (nunca como lectura).
- **Privilegios**: tras las migraciones el instalador concede `usage` del esquema y DML sobre
  tablas/secuencias a `authenticated` (siempre pasa por RLS) y todo a `service_role`; las
  migraciones futuras heredan con `alter default privileges`. Desinstalar borra el esquema y con
  él los privilegios.
- **Identidad**: `public.core_current_user_id()` (`security invoker`, `search_path` vacío) lee el
  `sub` de los claims. Es la única función que un módulo puede usar para saber quién llama.
- **FK a `profiles`**: obligatorio `on delete set null`, porque `purgeUser` borra `auth.users` y no
  limpia los esquemas de módulo. El instalador lo comprueba en el catálogo y falla con
  `fk_profiles_missing_set_null`; la fila del módulo sobrevive sin `user_id` (D16).
- **Ajustes y reinstalación**: el instalador escribe `settings_categories` y `settings` con
  `upsert` (`syncModuleSettings`). Viven en `public`, así que un intento fallido las deja escritas
  aunque el DDL de su esquema se revierta; reinstalar debe funcionar sin limpiar a mano.
- **Cambios de manifest sin subir la versión**: `manifest_digest` detecta que el paquete cambió
  aunque conserve `version`. Al leer o guardar ajustes (`GET`/`PATCH`
  `/api/v1/modules/{key}/settings`) y en un `upgrade` explícito con la misma versión y otro digest,
  `syncModuleManifest` reconcilia ajustes, traducciones, canales y metadatos del registry: los
  ajustes nuevos entran con su `default`, los existentes conservan su valor y los eliminados se
  borran como en un upgrade. Un cambio de versión sigue siendo lo que aporta migraciones de DDL.
  Un `POST /api/v1/modules/{key}/upgrade` repetido con la versión y el digest ya instalados es
  idempotente: responde 200 con el módulo actual sin migraciones, eventos ni cambios; solo una
  versión estrictamente anterior responde `409 conflict` (`details.code = not_newer`).
- **Scopes por ruta**: la ruta declara `moduleKey`; el door comprueba módulo `active`, acceso
  (admin, público o grant activo) y que el scope esté declarado. Sin acceso → `403` uniforme.

### RLS que necesita leer otra tabla del módulo

Una política no puede consultar la tabla que protege a través de una función del
propio esquema: la función vuelve a entrar en la política y PostgreSQL aborta por
recursión. El patrón que funciona, y que usa OweNo, es una **vista** del esquema
del módulo que ya filtra por el llamante:

```sql
create view owe_no_my_membership as
  select m.group_id, m.state
    from module_owe_no.owe_no_members m
   where m.user_id = public.core_current_user_id();
```

La vista pertenece al rol instalador (no entra en RLS) y la función de la política
la lee; como la vista solo devuelve filas del llamante, no hay escalada. `security
definer` sigue prohibido. El instalador concede `select` a `authenticated` sobre
las vistas junto con las tablas.

## 4. Ciclo de vida

1. **Instalar:** validar manifest contra el esquema; verificar digests; aplicar migraciones `up`
   en orden dentro de una transacción; sembrar settings, i18n y traducciones; registrar en
   `module_registry` y `module_migrations`.
2. **Activar:** habilitar el módulo para el usuario/grupo; el módulo pasa a `active`.
3. **Desactivar:** ocultar el módulo sin borrar datos; pasa a `disabled`.
4. **Desinstalar:** ejecutar migraciones `down` en orden inverso; limpiar settings y datos
   según el contrato; borrar el registro. Los scopes no se siembran ni se borran de BD.

Si una migración falla, se revierte la transacción y no se aplica nada. Los efectos externos
se ejecutan después del commit.

### Actualizaciones en el panel

`/panel/modules` muestra cada actualización disponible —versión del paquete más nueva o manifest
cambiado con la misma versión— en la tabla de escritorio y en las tarjetas móviles; el botón
«Actualizar vX.Y.Z» llama a `POST /api/v1/modules/{key}/upgrade` y refresca la lista para que la
versión y el botón desaparezcan. La ficha `/panel/modules/{key}` ofrece la misma acción en
«Acciones». Ambas superficies son de administración y el Core comprueba `modules:manage` otra vez;
un `409 not_newer` de una página obsoleta se trata como ya actualizado y refresca, no como un
conflicto.

El catálogo de paquetes instalables (los directorios de `packages/` con `manifest.json`) lo
descubre un único caso de uso del Core y se comparte entre las dos superficies: el panel lo llama
en servidor para su página de instalación y la app Android lo consume a través de
`GET /api/v1/modules/packages` (admin, `modules:manage`) para ofrecer un selector de módulo en
lugar de teclear la clave.

### Orden del catálogo

El orden del catálogo es **global para la instancia** y es exactamente el que pinta la app en su
pantalla de inicio: `GET /api/v1/me/modules` lista los módulos con el mismo criterio
(`sort_order asc`, y la fecha de instalación y la clave solo como desempate). El panel lo cambia
con las flechas de `/panel/modules`, que leen el catálogo completo en proceso y llaman a
`PATCH /api/v1/modules/order` (solo admin, scope `modules:manage`; la lista debe nombrar todos
los módulos exactamente una vez, sin duplicados). Una instalación nueva aterriza **al final**
(`max(sort_order) + 1`), así que no reordena lo que el owner ya había colocado; desinstalar no
renumera el resto. Las flechas solo aparecen con el catálogo sin filtrar y en su primera página:
con filtros o en otra página el panel pide quitar los filtros en vez de enviar una lista parcial.

Ese mismo orden manda en la **portada de la app**: sus widgets de dashboard se ordenan primero
por el `sort_order` del módulo y solo después por el `order` propio del widget (que desempata
entre dos widgets del mismo módulo). Así la portada y la pestaña Módulos no pueden contarse
historias distintas.

### Landing pública

Implementar el módulo no termina en el panel. La web pública (`/` para la app, `/self-host`
para el proyecto) es la carta de presentación y debe decir la verdad sobre lo que la familia
puede usar hoy.

- Al cambiar el estado de un módulo, actualiza el catálogo de `docs/ai/landing.md` y las dos
  páginas: nombre, descripción, tres características y estado.
- Al pasar a `available`, sustituye la maqueta por una **captura real con datos de demo**;
  nunca datos de la familia.
- Traduce las claves nuevas en los 9 idiomas (`pnpm i18n:scan`, `pnpm i18n:check`).
- Un módulo `planned` o `in-development` se queda marcado como tal. Nunca se presenta como
  disponible.
- La actualización de la landing va en el mismo PR que implementa el módulo. Sin ella, la
  tarea no está `finalizada`.

## 5. Seguridad

Todo módulo debe documentar y cumplir:

- **Modelo de amenazas:** activos, actores, límites de confianza y casos de abuso.
- **Autenticación y autorización:** roles de familia, `admin`/`super_admin`, scopes y matriz
  de permisos.
- **RLS:** aislamiento entre familias/grupos; tests que intentan accesos cruzados.
- **Validación:** zod en los bordes de API; prevención de inyección; codificación de salida.
- **Secretos:** nunca en código; gestor de secretos; cifrado; rotación.
- **Datos personales/familiares:** cifrado en tránsito y reposo; retención; exportación;
  borrado; backups.
- **API:** JWT corto + refresh; scopes; rate limits; idempotencia; envelope de errores sin
  fugas; CORS/CSRF cuando aplique.
- **MCP:** autorización por herramienta, scopes, auditoría, límites, sin secretos en
  respuestas, efectos secundarios declarados.
- **Auditoría:** quién hizo qué y cuándo; logs inmutables; retención.
- **Dependencias:** versiones fijadas; sin vulnerabilidades conocidas.
- **Puerta de auditoría de seguridad** antes de implementar, por un agente distinto del autor.
  Hallazgos críticos/altos bloquean.

## 6. Testing

- **Dominio:** tests unitarios con TDD (rojo → verde → refactor).
- **API:** tests de contrato con zod, códigos de estado y envelope de errores.
- **RLS:** suite de aislamiento entre familias/grupos.
- **Integración:** límites con el Core, casos de uso y puertas delgadas.
- **MCP:** autorización, entrada/salida y efectos secundarios.
- **Migraciones:** `up` y `down`, idempotencia y rollback.
- **E2E:** flujos críticos de móvil y panel cuando exista UI.
- **Seguridad:** bypass de autorización, inyección, rate limits y fuga de datos.
- **Criterios de aceptación** y cobertura esperada.

## 7. API y MCP

- **API-first:** todo cliente habla con `/api/v1`; nunca con la BD.
- **Contrato de API:** endpoints, métodos, esquemas de entrada/salida, envelope de errores,
  paginación, filtros, idempotencia, versionado, scopes y rate limits.
- **MCP:** el spec define si el módulo expone tools/resources; nombre, descripción, esquema de
  entrada/salida, scopes, efectos secundarios, idempotencia y límites. El manifest declara las
  tools; la documentación por capacidad las describe. MCP es opt-in y respeta permisos.
- **Seguridad MCP:** autorización por herramienta, auditoría, sin secretos en respuestas,
  límites de uso.

### 7.1 Cómo declara un módulo sus tools MCP

Un módulo que quiere ofrecer tools a clientes MCP las declara en el manifest, en `mcp_tools`, y
documenta cada una en el fichero que apunta `docs.mcp` (obligatorio en cuanto `mcp_tools` no está
vacío). El Core **no** deduce tools de los endpoints REST: publica exactamente lo que el manifest
declara, así que una capacidad sin entrada en `mcp_tools` no existe para un agente.

```json
{
  "mcp": {
    "description": "Shared expenses between friends and family.",
    "questions": ["How much does someone owe me across every group?", "Who paid what?"]
  },
  "mcp_tools": [
    {
      "name": "expenses_list",
      "kind": "read",
      "audience": "user",
      "exposure": "default",
      "description": "List group expenses",
      "scopes": ["expenses:read"],
      "examples": ["What did we spend on the trip?"]
    }
  ],
  "docs": {
    "mcp": "docs/mcp.md"
  }
}
```

- `mcp`: opcional; `description` (una línea, inglés) y `questions` (no vacías) son lo que la
  herramienta de descubrimiento devuelve para que el modelo sepa a qué módulo preguntar.
- `name`: identificador estable de la tool (`snake_case`); es lo que el cliente envía en
  `tools/call`.
- `kind`: `read` o `write`. Una `read` solo lee datos que su propia lectura ya expone y no pide
  permisos de escritura; una `write` cambia estado **o** entrega datos reservados a quien escribe
  (el buscador de personas de NotNow es `write` aunque no cambie nada), y en ambos casos exige una
  clave con `<módulo>:read_write`. Es lo que el Core usa para ocultar y bloquear las tools de
  escritura cuando el módulo está expuesto como `read` (ver abajo), y por eso la anotación
  `readOnlyHint` de una tool así es `false`: se declara no inocua a propósito.
- `audience`: `user` (por defecto) o `admin`. El plano de administración se sirve aparte y exige
  rol; hoy ningún módulo declara tools `admin`.
- `exposure`: `default` (por defecto) es la lista curada del endpoint del módulo; `optional`
  declara la tool pero la deja fuera del contexto del modelo, que la descubre con su esquema. Las
  curadas son una decisión de producto: un test fija el nombre y el número exactos de cada módulo.
- `examples`: preguntas reales que la tool resuelve. Documentación para `tools/list` y corpus de
  pruebas; la lista puede ir vacía o no declararse, pero ninguna entrada puede quedar vacía.
- `description`: inglés, es lo que lee el agente en `tools/list`. `scopes`: los scopes que la tool
  exige, todos declarados en `scopes` del manifest.
- `docs.mcp`: entrada, salida, errores y scopes de cada tool. Se publica con el módulo y es lo que
  lee quien integra.

**Coherencia `kind`/`scopes`.** Una tool `read` no puede exigir un scope de escritura
(`:write` o `:read_write`): un lector que solo tiene `<módulo>:read` la vería sin poder ejecutarla.
El schema lo rechaza y solo acepta las excepciones auditadas, con su motivo, en
`WRITE_SCOPED_READ_EXCEPTIONS` (`packages/core/src/modules/manifest.ts`). Hoy son las tres lecturas
del flujo de importación de OweNo: su única superficie es importar (detrás de
`expenses:read_write`), las rutas REST que las respaldan exigen el mismo scope y no revelan nada
que `expenses:read` no entregue ya. Añadir una excepción es una decisión revisada, no una forma de
que pase el test.

### Checklist para declarar o cambiar tools MCP

Se sigue sin abrir el código del servidor. Si un paso no se puede responder, falta una decisión del
propietario, no un detalle de implementación.

1. **Dónde se declara.** En `packages/<módulo>/manifest.json`: el bloque `mcp` (una `description` y
   las `questions` que responde) y cada tool en `mcp_tools`. El Core no deduce tools de las rutas
   REST: publica exactamente lo declarado, así que una capacidad sin entrada en `mcp_tools` no
   existe para un agente.
2. **Una tool = una operación, un esquema sin uniones.** Cada entrada envuelve un caso de uso con
   su `zod` real; no hay tools «que hacen varias cosas». El esquema de argumentos no lleva uniones
   (`anyOf`/`oneOf`): el modelo elige mal entre dos formas y el error llega como validación tardía.
   Si hay dos formas de invocar, son dos tools.
3. **Una `read` no exige scope de escritura.** Ni `:write` ni `:read_write`; si hace falta de
   verdad, se documenta la excepción con su motivo en `WRITE_SCOPED_READ_EXCEPTIONS` (ver abajo).
4. **`audience` y `exposure` son producto, no adorno.** `audience`: `user` (por defecto) se sirve
   en el endpoint del módulo; `admin` exige rol y se sirve aparte. `exposure`: `default` entra en
   la lista curada que el modelo ve por defecto; `optional` se declara y se descubre con su
   esquema. Marcar todo `default` llena el contexto y es una decisión consciente.
5. **`description` y `examples` en inglés.** `description` es lo que lee el agente en
   `tools/list`; `examples` son preguntas reales que la tool resuelve, sin entradas vacías (una
   lista vacía equivale a no declararlas).
6. **`docs/mcp.md` del paquete.** `docs.mcp` apunta a ese fichero y cada tool tiene **su** sección
   `### \`<nombre>\`` con `kind` · scope, argumentos, retorno y errores. Una mención en prosa no
   documenta: el test del contrato busca la sección.
7. **Snapshot del catálogo.** `pnpm mcp:catalogue` y commitear
   `docs/mcp/catalogue.snapshot.json` en el mismo PR. Añadir, renombrar o quitar una tool sin
   regenerarlo falla en CI; es lo que impide romper el catálogo sin querer. Una tool publicada no
   se renombra: se añade la nueva y la vieja queda marcada como deprecada en su descripción durante
   un ciclo.
8. **Verde antes de entregar.** `pnpm --filter @027apps/core test` (incluye
   `mcp-contract.test.ts`) y `pnpm --filter admin test`.

### Ejemplo mínimo completo

Un módulo `recipes` con una lectura curada y una opcional. El resto del manifest (branding,
migraciones, settings) se omite; `docs.readme` y `docs.api` son obligatorios en cuanto hay scopes.

```json
{
  "mcp": {
    "description": "Family recipes with their ingredients and steps.",
    "questions": ["What can I cook with what is in the fridge?", "How long does the stew take?"]
  },
  "mcp_tools": [
    {
      "name": "recipes_search",
      "kind": "read",
      "audience": "user",
      "exposure": "default",
      "description": "Search the family recipes by name, tag or ingredient.",
      "scopes": ["recipes:read"],
      "examples": ["Which recipes use chickpeas?"]
    },
    {
      "name": "recipes_get",
      "kind": "read",
      "audience": "user",
      "exposure": "optional",
      "description": "Read one recipe with its ingredients and steps.",
      "scopes": ["recipes:read"],
      "examples": ["How do I make the lentil stew?"]
    }
  ],
  "docs": {
    "readme": "docs/readme.md",
    "api": "docs/api.md",
    "mcp": "docs/mcp.md"
  }
}
```

Y su `packages/recipes/docs/mcp.md`, una sección por tool:

```md
### `recipes_search`

Search the family recipes by name, tag or ingredient.

- Kind: `read` · Scope: `recipes:read`
- Arguments: `query` (1..80), `tag` (optional).
- Returns: `{ recipes: RecipeSummary[] }` (`GET /recipes`).
- Errors: `validation_failed`.
```

### El error que ya nos costó un PR

Una tool `read` declarada con un scope de escritura (`expenses:read_write`). Su `kind` la deja
fuera de lo que oculta el techo `mcp_exposed = read` — el techo solo esconde `write` — pero al
exigir `:read_write` una clave con solo `:read` no la ve ni la ejecuta: una lectura invisible para
quien solo lee, justo lo que el techo promete que no pasa. Se arregla bajando el scope o
declarando la excepción con su motivo en `WRITE_SCOPED_READ_EXCEPTIONS`; el manifest rechaza
cualquier otra lectura con scope de escritura. Las únicas tres excepciones son las lecturas del
flujo de importación de OweNo, explicadas arriba.

**Snapshot del catálogo.** `docs/mcp/catalogue.snapshot.json` es una copia determinista de lo que
los módulos empaquetados publican (módulo y, por tool, nombre, `kind`, `audience`, `exposure` y
`scopes`, todo ordenado). Se genera desde los manifests y un test la compara: añadir, renombrar o
quitar una tool falla hasta regenerarla en el mismo PR, así que el catálogo no cambia por
accidente. Regenerar con `pnpm mcp:catalogue` (raíz) o
`pnpm --filter @027apps/core catalogue:generate`.

**`mcp_exposed` es el techo, no la lista.** `mcp_exposed` (`none` | `read` | `read_write`) es el
máximo que una clave puede hacer con el módulo sobre MCP: no enumera tools ni sustituye
`mcp_tools`. Un módulo puede declarar tools y estar a `none`; entonces queda fuera de MCP aunque
las tools existan. Con `read`, las tools `write` no se publican ni se ejecutan: `tools/list` no
las lista y `tools/call` las rechaza. Con `read_write` se publican las que el manifest declare.
Cambiar el techo no modifica el manifest, y un módulo no puede ofrecer por MCP una tool que no
esté en `mcp_tools`. La conexión de clientes (Claude Desktop, Cursor, HTTP) se explica en
[`docs/mcp.md`](../mcp.md); el contrato de los endpoints, en
[`docs/api/README.md` §10](../api/README.md#10-mcp).

**El registry tiene que cubrir el manifest.** La implementación de cada tool vive en el registry del
módulo (`apps/admin/src/lib/mcp/<módulo>.ts`), no en el manifest. Si una tool declarada no tiene
entrada ahí, el servidor **no** publica una lista más corta: responde `500` y lo registra en el log,
porque un agente no puede distinguir una tool que falta de una que la instancia no tiene. La
comprobación es `registryCoversTools` / `unimplementedTools` en
`packages/core/src/mcp/catalog.ts`, y el test del registry debe cubrir la igualdad completa en
ambos sentidos (ninguna tool declarada sin implementación, ninguna implementación sin declarar).

## 8. Regla de actualización

Cualquier cambio en el contrato del manifest, el ciclo de vida o el flujo de creación debe
actualizar, en el mismo PR:

- `docs/ai/module-system.md`
- `docs/ai/manifest.schema.json` (si cambia el esquema)
- la sección de módulos de `AGENTS.md` y el puntero de `CLAUDE.md`
- los envoltorios de proveedor
- los ejemplos si cambia la forma

Un cambio solo de código que deje esta documentación desactualizada está incompleto.

> **Deuda registrada:** las claves de nivel superior de `docs/ai/manifest.schema.json` se
> comparan automáticamente con `manifestSchema` en
> `packages/core/src/modules/manifest.test.ts` (`pnpm --filter core test`).

## 9. Dependencias del Core y stop conditions

El Core debe aportar: script de registry, suite RLS, componentes del DS, pipeline i18n e
instalador en runtime. Si falta una pieza al ejecutar un módulo real, el agente **para y
reporta**; no inventa stubs ni contratos provisionales. La documentación y la skill pueden
trabajar sin esas piezas; la implementación del módulo no.

## 10. Referencias

- `docs/superpowers/specs/2026-10-26-modulo-system.md` §3–§4 y §10
- `docs/superpowers/specs/2026-10-24-027apps-design.md` §4 y §9/§11
- `docs/ai/manifest.schema.json`
- `docs/flows/new-module.md`
- `docs/conventions/security-checklist.md`
- `docs/conventions/testing-strategy.md`
- ADRs 0004, 0007, 0008
