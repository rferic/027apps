# Flujo: desarrollo local

Cómo configurar, arrancar y verificar el entorno de desarrollo local en 027Apps utilizando un dominio custom (`027apps.local`) con OrbStack y el proxy Caddy.

## Principios

1. El navegador nunca habla con Supabase de forma directa (todo el acceso ocurre de forma server-side a través de `@supabase/ssr` en el admin), por lo que no existe contenido mixto aunque se use `http://027apps.local`.
2. Las cookies de sesión y de idioma están ligadas al host exacto (`localhost` ↔ `027apps.local` ↔ `127.0.0.1`). Cambiar de host durante la sesión implica volver a iniciar sesión y volver a elegir idioma; se recomienda fijar un único host para toda la sesión de trabajo.
3. El puerto `3003` es el puerto de desarrollo del admin web, mientras que los puertos `80` y `443` los gestiona de forma nativa el proxy de OrbStack en macOS.

---

## 1. Requisitos previos

- **macOS** con **OrbStack** instalado y configurado:
  - En los ajustes de red de OrbStack, comprobar que está marcada la opción **"Allow access to container domains & IPs"**. Esto permite resolver dominios `.local` de contenedores en el host.
- **Node.js** y **pnpm** (versión indicada en `package.json`).
- **Supabase CLI** instalada.

---

## 2. Configuración de Supabase local

Para que Supabase acepte redirecciones y peticiones desde el dominio local, la sección `[auth]` en `supabase/config.toml` debe incluir:

```toml
[auth]
site_url = "http://027apps.local"
additional_redirect_urls = ["http://027apps.local", "http://localhost:3003", "http://127.0.0.1:3003"]
```

Para aplicar los cambios sin perder datos de la base de datos (los volúmenes se conservan):

```bash
supabase stop && supabase start
```

### Servidor OAuth local (MCP)

El flujo OAuth del MCP se prueba en local con **Supabase Auth como servidor de autorización**.
`supabase/config.toml` lo activa solo para el stack local:

```toml
[auth.oauth_server]
enabled = true
authorization_url_path = "/oauth/consent"
allow_dynamic_registration = true
```

Un `supabase start` sobre el stack ya arrancado **no** recarga la configuración del contenedor de
Auth: hay que parar y arrancar, y aplicar la migración que crea las concesiones
(`supabase migration up --local`). La pantalla de consentimiento vive en `/oauth/consent` del admin,
las concesiones del usuario en `/app/settings/connections`, y el flujo completo sin interfaz se
comprueba con `node scripts/oauth-smoke.mjs` (ver
[`docs/mcp.md`](../mcp.md#106-verify-the-flow-locally)). En proyectos alojados el servidor OAuth se
activa desde el dashboard (Authentication → OAuth Server), no desde este fichero: el
`config.toml` del repo no cambia staging ni producción.

### Reset de la base local: siempre con copia

`supabase db reset` borra **todas** las cuentas locales, invitaciones, módulos y datos de demo. Es
la herramienta correcta para validar migraciones, pero cuesta una tarde si se lanza sin querer (ya
pasó: un watcher o un comando suelto dejó el stack vacío). Por eso el camino sancionado es:

```bash
pnpm db:reset      # copia primero (scripts/db-local-backup.sh) y después resetea
pnpm db:backup     # copia suelta, por si vas a hacer algo delicado
pnpm db:restore .local/db-backups/local-<fecha>.dump   # vuelve al estado anterior
```

- Las copias viven en `.local/db-backups/` (ignorado por git); se conservan las 20 últimas y cada
  una lleva la fecha en el nombre.
- La restauración vacía `public` y `auth` y carga el dump: es un punto en el tiempo, no una mezcla.
  El esquema de `public`/`auth` y su registro de migraciones vienen de las migraciones aplicadas.
  Los esquemas `module_*` no los crean las migraciones sino el instalador de módulos, así que se
  recrean desde el mismo dump con su DDL, sus datos, su dueño (`postgres`) y el permiso de
  `module_installer`; sin eso, restaurar tras un reset dejaba el módulo «instalado» sin sus tablas.
- **Tripwire**: `pnpm db:shim` instala `scripts/shims/supabase` delante del CLI real (en
  `~/.local/bin` y en `node_modules/.bin`, para cubrir también `npx`). Registra cada invocación
  (fecha, pid, padre, directorio y argumentos) en `~/.local/state/027apps/supabase-guard.log` y
  **bloquea `db reset`** salvo que lo pida el envoltorio con `SUPABASE_ALLOW_LOCAL_RESET=1`. Así,
  si un automatismo vuelve a intentarlo, falla en voz alta y deja su rastro en vez de borrar datos.
  Se quita con `scripts/install-supabase-guard.sh --remove`.
- Opcional, para que la pérdida máxima sea de una hora aunque el reset lo lance otra cosa: hay un
  LaunchAgent listo en `scripts/local-db-backup-agent.plist` (instrucciones en el propio fichero).
  Es un cambio en tu máquina y se desinstala con dos comandos.
- `db reset --remote` no se usa nunca desde un checkout: producción solo cambia por
  `.github/workflows/migrations.yml`. `pnpm check:destructive-db` lo comprueba en CI.

---

## 2.b Hooks de git y guardrails locales

Instala una vez por clon los hooks del repo (no se activan solos):

```bash
pnpm hooks:install     # bash scripts/install-git-hooks.sh; git config core.hooksPath .githooks
```

- `pre-commit`: solo checks baratos aplicables a lo que preparas (`pre-commit` tier del planner).
- `pre-push`: checks del tier push aplicables al diff contra `origin/staging` (`pnpm validation:plan`).
- No bloquean por checks de áreas que no tocaste; el build de admin, Android y `db-tests` quedan
  para CI. Detalle en [`cicd.md`](cicd.md#guardrails-locales-y-planner-de-validación) y
  [`pre-delivery-verification.md`](pre-delivery-verification.md). Los permisos y el sandbox del
  runtime OpenCode que no viven en el repo están en
  [`agent-runtime-guardrails.md`](agent-runtime-guardrails.md).

## 3. Arranque del servidor de desarrollo

El admin web de 027Apps se ejecuta por defecto en el puerto `3003`:

```bash
PORT=3003 pnpm --filter admin dev
```

> **Nota sobre puertos únicos:** dos worktrees distintos no pueden utilizar el puerto `3003` simultáneamente. Si se ejecuta más de un entorno a la vez, cada uno debe asignar un puerto diferente (p. ej. `PORT=3004`) y su propio proxy asociado.

---

## 4. Arranque y parada del proxy de desarrollo (Caddy + OrbStack)

Dado que en macOS el puerto `80` está ocupado por el runtime de OrbStack, se levanta un contenedor ligero de Caddy que actúa como reverse proxy hacia el puerto `3003` de la máquina anfitriona.

### Por qué la URL no lleva puerto
El contenedor de Caddy escucha en el puerto `80` (el puerto estándar por defecto para HTTP) y redirige de forma transparente todo el tráfico recibido hacia `host.docker.internal:3003`, donde opera el servidor de desarrollo de Next.js. Debido a esto, el navegador visualiza y solicita limpiamente `http://027apps.local`, sin necesidad de especificar `:3003` en la URL. Por esta misma razón, al configurar la `public_url` en el asistente de instalación utilizando este proxy, la dirección correcta a introducir es `http://027apps.local` y no `http://027apps.local:3003` (aunque sintácticamente ambos formatos sean aceptados por la validación de orígenes locales).

### Arranque
```bash
docker run -d --name 027apps-dev-proxy --restart unless-stopped \
  -l dev.orbstack.domains=027apps.local \
  -l dev.orbstack.http-port=80 \
  caddy:2-alpine caddy reverse-proxy --from :80 --to host.docker.internal:3003
```

> *Si `host.docker.internal` no resuelve en tu entorno Linux/macOS según la configuración de red, añade el flag `--add-host host.docker.internal:host-gateway` al comando anterior.*

### Parada y limpieza
```bash
docker rm -f 027apps-dev-proxy
```

---

## 5. Verificación

Comprobar que el proxy responde correctamente con un código `200` en la ruta de instalación:

```bash
curl -s -o /dev/null -w "%{http_code}" http://027apps.local/setup
```

Si el comando devuelve `200`, el flujo de desarrollo local está operativo. Si devuelve error de resolución (`Could not resolve host: 027apps.local`), verificar que OrbStack está activo y la opción de red de dominios permitidos está habilitada, y recrear el contenedor del proxy.

---

## 6. Solución de problemas comunes

| Incidencia | Causa probable | Solución |
|---|---|---|
| La página no hidrata (el selector de idioma o los botones no responden) | Bloqueo de assets estáticos o HMR de Next.js por origen desconocido. | Comprobar que `allowedDevOrigins` en `next.config.ts` incluye `027apps.local`, y recargar con `Cmd + Shift + R`. |
| Error `Could not resolve host: 027apps.local` | OrbStack no tiene habilitado el acceso a dominios de contenedores o el proxy no arrancó. | Revisar ajustes de red de OrbStack y relanzar el comando `docker run` de Caddy. |
| Sesión o idioma "perdidos" al abrir la app | Cambio de host (ej. de `localhost:3003` a `027apps.local`). | Las cookies están asociadas al dominio. Trabajar siempre sobre el mismo dominio (`http://027apps.local`). |
| Tras iniciar sesión con la contraseña correcta siempre aparece el asistente (`/setup`) | `instance.public_url` está vacío: el login manda al asistente mientras el alta esté incompleta. | Rellenar **Public URL** con el origen real (con este proxy, `http://027apps.local`; con el servidor de desarrollo directo, `http://localhost:3003`) desde el asistente o en Ajustes → Instancia. Sin barra final y sin ruta. |
| El correo de prueba del asistente falla | Configuración SMTP o validación de Supabase. | El asistente usa `POST /api/v1/setup/test-email` llamando a `resetPasswordForEmail` sin `redirectTo`, por lo que Supabase recurre a `site_url`. El panel solo dispone de `/login` (no existe ruta `/recover`): el correo valida el funcionamiento SMTP, no un enlace de recuperación. |

---

## 7. Por qué `.local` y no `.test`

OrbStack resuelve dominios personalizados automáticamente **únicamente bajo la extensión `.local`**, utilizando sus labels de integración (`dev.orbstack.domains`). Por esta razón:
- Los dominios `.local` se emplean para el proxy web de desarrollo local con OrbStack.
- Los dominios `.test` (y otros dominios locales estándar) son perfectamente válidos y aceptados por la política estricta de `public_url` en `packages/core/src/settings/catalog.ts`, pero no pueden ser enrutados automáticamente por el proxy DNS de OrbStack en el puerto 80/443.

---

## Referencias

- Spec de diseño: `docs/superpowers/specs/2026-11-06-local-dev-domain-design.md` (archivo histórico)
- Plan de implementación: `docs/superpowers/plans/2026-11-06-local-dev-domain.md` (archivo histórico)
- Spec viva y flujos: `docs/specs/README.md`, `docs/flows/agent-runtime-guardrails.md`
- Flujos relacionados: `docs/flows/cicd.md`, `docs/flows/i18n.md`

## Nunca ejecutes `next build` con el dev server levantado

`pnpm --filter admin build` escribe en `apps/admin/.next`, el mismo directorio que usa `next dev`.
Si el dev server está corriendo, el build lo deja en un estado inconsistente: el proceso sigue vivo y
acepta conexiones, pero **no responde** (ni por `localhost` ni por la IP de la LAN), y al intentar
relanzarlo Next avisa de que ya hay un servidor en ese puerto.

Síntoma típico: el móvil se queda cargando y `curl http://<ip>:3003/login` se agota sin respuesta.

Secuencia correcta:

1. Para el dev server: `lsof -nP -iTCP:3003 -sTCP:LISTEN -t` y `kill <pid>`.
2. `pnpm --filter admin build`.
3. Relanza: `PORT=3003 pnpm --filter admin dev`.

Si ya se ha roto: `pkill -9 -f "next dev"` y `rm -rf apps/admin/.next`, y vuelve a arrancar.
