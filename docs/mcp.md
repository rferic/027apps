# Connecting an MCP client to 027Apps

027Apps exposes its data to AI agents over the **Model Context Protocol (MCP)**: JSON-RPC over
HTTP, authenticated with an API key or an OAuth 2.1 access token. This guide connects a client —
Claude Desktop, Cursor, or any HTTP client — to one instance. The normative endpoint contract is in
[`docs/api/README.md`](api/README.md#10-mcp).

> The MCP server ships with sprint 24. Until the instance you are using runs it, `/mcp` answers
> `404`.

## 1. What you need

- The **URL of your instance**, for example `https://family.example.com`.
- An **account with access** to the modules you want to use. MCP never widens what you can already
  do in the panel.
- An **API key** for that account.
- The modules you want must be **active and exposed** (`mcp_exposed` = `read` or `read_write`).
  The instance's superadmin sets that in the panel, on the module page, under **MCP**.

## 2. Create the API key

1. Sign in to the panel and open **API keys** (`/panel/keys`).
2. Create a key and grant the module scopes your agent needs: `<module>:read` to consult, or
   `<module>:read_write` to change data. A `read` tool only needs `<module>:read`.
3. Copy the key the moment it is shown: **the instance never shows it again**.

A module exposed as `read` hides its write tools even if the key carries `read_write`; the ceiling
the superadmin sets wins. `write` means the tool needs `<module>:read_write`: it changes data, **or**
it hands out something reserved to a writer — NotNow's member picker searches every account in the
instance, so it is declared `write` even though it changes nothing. See
[`docs/ai/module-system.md`](ai/module-system.md#71-cómo-declara-un-módulo-sus-tools-mcp).

**Delegated keys are the ones that reach module data.** A module scope is named after the module's
technical key (`todo:read_write`, `owe-no:read_write`), and both shipping modules are user-scoped:
the tool acts as the person the key belongs to. An instance key (`027_svc_`) may list the catalogue,
but every `tools/call` on user data answers `insufficient_scope` — exactly like REST. Use a
`027_usr_` key created for that person, and give the person access to the module.

## 3. Endpoints

| URL | What it exposes |
|---|---|
| `https://<instance>/mcp` | The **platform** plane: `me`, `list_modules`, `module_tools` and `module_call` |
| `https://<instance>/mcp/<module_slug>` | That module's curated tools, plus `<slug>_list_tools` |
| `https://<instance>/mcp/admin` | Administration tools (service key with an admin role; none published yet) |

For example, the NotNow module connects at `https://<instance>/mcp/notnow` and OweNo at
`https://<instance>/mcp/oweno`: the segment is the module's public slug, not its technical key
(`notnow`/`todo`, `oweno`/`owe-no`). OweNo's tools are named `oweno_*` for the same reason.

Start on `/mcp`: call `me` to identify yourself and see the modules your key can use, `list_modules`
for the catalogue alone, `module_tools` for one module's tools **with their argument schemas**, and
`module_call` to run one by name. `module_tools` also returns the `optional` tools that a module
endpoint does not advertise, each with an `enabled` flag: a `default` tool is always `enabled:
true`; an `optional` one is `enabled: false` until the superadmin switches it on for that instance.
`module_call` runs either kind. A module endpoint publishes only its curated catalogue and the
optional tools the instance enabled, plus `<slug>_list_tools` for the same discovery.

Every request carries the key as a Bearer credential:

```http
Authorization: Bearer 027_…
Content-Type: application/json
```

Use `POST` only. The panel session cookie is never accepted.

A third-party client whose users sign in with their own account can authenticate with **OAuth**
instead of a key: see §10.

## 4. Claude Desktop

Claude Desktop launches local (stdio) servers from `claude_desktop_config.json`. A remote MCP
endpoint connects through the `mcp-remote` bridge, which forwards the Authorization header:

```json
{
  "mcpServers": {
    "027apps": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://family.example.com/mcp",
        "--header",
        "Authorization: Bearer ${APPS_API_KEY}"
      ],
      "env": {
        "APPS_API_KEY": "027_…"
      }
    },
    "notnow": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://family.example.com/mcp/notnow",
        "--header",
        "Authorization: Bearer ${APPS_API_KEY}"
      ],
      "env": {
        "APPS_API_KEY": "027_…"
      }
    }
  }
}
```

Save the file, quit Claude Desktop completely and open it again. The servers appear in the tools
menu. Newer builds also accept a remote URL under **Settings → Connectors → Add custom
connector**, where the same URL and a header of your own work without the bridge.

## 5. Cursor

Cursor reads project (`.cursor/mcp.json`) or global MCP servers. Both entries point at the URL and
send the header; `${env:APPS_API_KEY}` is expanded from the environment Cursor runs with:

```json
{
  "mcpServers": {
    "027apps": {
      "url": "https://family.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${env:APPS_API_KEY}"
      }
    },
    "notnow": {
      "url": "https://family.example.com/mcp/notnow",
      "headers": {
        "Authorization": "Bearer ${env:APPS_API_KEY}"
      }
    }
  }
}
```

Export the key where Cursor starts (`export APPS_API_KEY=027_…`) rather than writing it into a file
you might commit. If your Cursor version has no HTTP transport, use the `mcp-remote` configuration
from §4.

## 6. Generic HTTP client

Any client that can POST JSON works. List the tools first:

```bash
curl -sS https://family.example.com/mcp/notnow \
  -H "Authorization: Bearer $APPS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Then call one by the `name` it returned:

```bash
curl -sS https://family.example.com/mcp/notnow \
  -H "Authorization: Bearer $APPS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"<tool_name>","arguments":{}}}'
```

`/mcp` answers `tools/list` with its four platform tools; run a module tool from there through
`module_call` with `{ module, tool, arguments }`.

## 7. When something is not there

| Symptom | Cause | Fix |
|---|---|---|
| `401` with `WWW-Authenticate` | Missing, invalid, revoked or expired key; or an OAuth token that is invalid, expired, for another issuer/audience, or a panel session token with no `client_id` | Create a new key in **API keys**, or re-authorize through the OAuth flow (§10) |
| `405` whose body is the plain text `Method Not Allowed`, `content-type: text/plain` and `server: Vercel` | `vercel curl` mangled the probe: curl flags written **before** the URL (`-X POST`, `-d`) are parsed by the Vercel CLI and the edge answers this 405. The app's own 405 is **JSON** and carries `Allow: POST` and `x-matched-path: /mcp` | Put the URL **first** and let curl infer `POST` from `--data-binary @file` (§8), or use a real `curl` with the protection bypass |
| `404` on `/mcp/<module>` | The module is unknown, inactive, not exposed, you have no access, or the URL is the old slug of a renamed module (`/mcp/owe-no` instead of `/mcp/oweno`) | Use the module's public slug (§2); else ask the superadmin to activate and expose it, and check your access |
| A tool does not appear | The module is exposed as `read` (writes hidden), your key lacks its scope, the tool is `optional` and the instance did not switch it on (not on the module endpoint), or it is an `admin` tool | Discover it with `module_tools` (its `enabled` flag says whether the instance switched it on); ask the superadmin for `read_write`, the module's scopes, or to enable the optional tool |
| `404` on `/mcp/admin` | The key is not a `027_svc_` instance key with an admin role | Use an instance key with `role_cap` admin or super_admin |
| `500` | A declared tool has no implementation: a broken deploy, logged on the instance | Not a client problem; report it with the `request_id` |
| `503` | The instance is in maintenance mode; MCP is refused entirely | Try again once the owner turns maintenance off |
| `429` with `Retry-After` | The key hit `rate_limit.api_key_per_min`: one bucket per key, shared by `/mcp` and every `/mcp/<module>`, charged one unit per `tools/call` | Wait and retry with backoff |

Tool execution errors arrive inside the result (`result.isError: true`) with the Core error
catalogue and a `request_id`; quote that id in support tickets. Never paste the API key itself.

To make a write safe to retry, send an `Idempotency-Key` header (or
`params._meta.idempotency_key`): the same key with the same arguments replays the first answer
instead of writing twice.

## 8. Verify a deployment serves the endpoint

Before pointing a client at an instance, prove the deployment serves `/mcp` and that your probe
reaches it. A `POST` with no key must answer the app's **JSON** 401, never a plain-text 405:

```bash
curl -sS -i -X POST https://<instance>/mcp \
  -H "Content-Type: application/json" \
  --data-binary '{"jsonrpc":"2.0","id":1,"method":"initialize"}'
```

- **Good**: `HTTP/2 401`, `content-type: application/json`, `www-authenticate: Bearer`,
  `x-matched-path: /mcp`, and a JSON-RPC body with `error.data.request_id`. The route and its
  authentication answered.
- **Wrong**: `HTTP/2 405` with `content-type: text/plain` and no `WWW-Authenticate`. That is not
  the deployment: the Vercel CLI emits it when curl flags sit **before** the URL. Re-run with the
  working form below; the app's own 405 is JSON with `Allow: POST`.

On a protected Vercel preview, use `vercel curl` with the **URL first**. Curl flags written before
the URL (`-X POST`, `-d`) are parsed by the CLI, and the edge answers a plain-text 405 instead of
reaching `/mcp`. Let curl infer `POST` from `--data-binary @file`:

```bash
printf '%s' '{"jsonrpc":"2.0","id":1,"method":"initialize"}' > body.json
vercel curl -s -i 'https://<deployment>/mcp' \
  -H 'Content-Type: application/json' \
  --data-binary @body.json
```

The equivalent real `curl` needs the automation bypass header:

```bash
curl -sS -i -X POST 'https://<deployment>/mcp' \
  -H 'Content-Type: application/json' \
  -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
  --data-binary @body.json
```

A `GET /mcp` is expected to answer the app's own `405` **in JSON** with `Allow: POST`: the
stateless server opens no standalone SSE stream.

## 9. Verify an instance end to end (maintainers)

`scripts/mcp-smoke.mjs` is the client an agent host would embed: it drives the endpoints with the
official `@modelcontextprotocol/sdk` client, not with `curl`. It runs against a **local** instance
and proves the whole path — key, gate, catalogue, read, write, idempotency and outbox — then removes
everything it created.

```bash
# Local stack plus the dev server; 0048 is the migration this check needs.
supabase start
supabase migration up --local
pnpm --filter admin dev          # listens on http://localhost:3000
pnpm mcp:smoke                   # MCP_BASE_URL=http://127.0.0.1:3003 for another port
```

It reads `apps/admin/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, the two keys, `SUPABASE_DB_URL`) and
refuses any Supabase URL that is not loopback or LAN. It prints one row per check and exits non-zero
on a failure:

| What it proves | How |
|---|---|
| The catalogue the server builds | `/mcp` lists exactly the four platform tools (never the 57 module tools aggregated); `module_tools` returns every declared tool per module (29 NotNow, 28 OweNo), each with its `inputSchema` and an `enabled` flag; `/mcp/<slug>` lists only its curated set plus `<slug>_list_tools` (15 NotNow, 12 OweNo) |
| Discovery and dispatch | `module_call` runs an optional tool the instance left off (a read) and answers `validation_failed` with the expected schema in `details.schema` for bad arguments |
| The instance ceiling | With `mcp_exposed = read`, `tools/list` carries only the curated reads and both a direct `tools/call` and `module_call` of a write answer `Tool … not found`; with `read_write` the curated writes appear |
| The key's scope | A `todo:read` delegated key sees the reads only even under `read_write`, and `module_call` of a write is an unknown tool |
| The optional switch | A tool the panel enables in `mcp_tools_optional_enabled` joins `/mcp/<slug>` on the next request, and `module_tools` flags it `enabled: true` |
| The admin plane | A delegated key gets the uniform 404 `-32601` on `/mcp/admin`; a service key with an administration role completes `initialize` (no administration tool published yet) |
| A real read per module | `notnow_list_groups`, `oweno_list_groups`, `oweno_list_members` |
| A real write per module | `notnow_create_task` inside a fresh group, `oweno_create_movement` |
| Retries write once | The same `Idempotency-Key` header twice: same answer, one row, one `event_outbox` event |
| The outbox | One `todo.task_created` / `owe_no.movement_created` row after the write |
| A service key is catalogue-only | `/mcp` lists both modules; a user-scoped tool answers `insufficient_scope` |

The script bootstraps what it needs through the app's own API: a disposable `qa-mcp-smoke@test.local`
superadmin, its OweNo grant, two delegated keys (`027_usr_`: one `read`, one `read_write`) and a
service key — and deletes them, the groups, the rows and the outbox events at the end, restoring
`mcp_exposed` and `mcp_tools_optional_enabled` to what it found. It also raises
`rate_limit.api_key_per_min` for its own run (to 240) and restores it before exiting: one key owns one
budget shared by every endpoint, and a full run makes about 30 calls in a minute.

The half that needs neither a server nor a database — the real manifests, the real registries, the
catalogue and the gate — runs in CI as `apps/admin/src/lib/mcp/catalogue.test.ts`:

```bash
pnpm --filter admin test src/lib/mcp/catalogue.test.ts
```

## 10. OAuth instead of an API key

An API key is created by the instance owner for their own agents. A **third-party client** whose
users sign in with their own account uses **OAuth 2.1** instead: each user authorizes the client,
and the client presents the access token the device receives.

The instance is the **Resource Server**; **Supabase Auth** is the **Authorization Server**. It
already publishes `/oauth/authorize`, `/oauth/token` (authorization code with **PKCE** — required)
and `/oauth/clients/register`; the instance issues no token. It does host the consent screen at
`/oauth/consent`, which calls Supabase's consent endpoints with the user's existing session.

### 10.1 Discover the resource metadata

An MCP client starts by fetching the RFC 9728 document for the endpoint it wants:

```bash
curl -sS https://<instance>/.well-known/oauth-protected-resource/mcp/notnow
```

```json
{
  "resource": "https://<instance>/mcp/notnow",
  "authorization_servers": ["https://<project>.supabase.co/auth/v1"],
  "scopes_supported": ["todo:read", "todo:read_write", "owe-no:read", "owe-no:read_write"],
  "bearer_methods_supported": ["header"]
}
```

Every MCP endpoint has its own document: `…/oauth-protected-resource` (and `…/mcp`) describe
`/mcp`; `…/mcp/notnow` and `…/mcp/oweno` describe each module. They are public — a client fetches
them before it has any credential — and `/mcp/admin` has none, because it stays service-key-only.
That `scopes_supported` list is what **this resource** would accept; it is not the authorization
server's own list, which today is narrower (see §10.5).
The `401` challenge names the same URL, so a client that skips this step is told where to look:

```http
WWW-Authenticate: Bearer resource_metadata="https://<instance>/.well-known/oauth-protected-resource/mcp"
```

### 10.2 Authorize and call

1. Register the client (`POST /oauth/clients/register`, or the owner registers it for you).
2. Send the user to `https://<project>.supabase.co/auth/v1/oauth/authorize` with the `client_id`,
   a `redirect_uri`, PKCE `code_challenge`, and the scopes the authorization server accepts:
   `openid email profile` (add `offline_access` if the client refreshes tokens). The OIDC scopes
   are not optional decoration: **module scopes are rejected today** — see §10.5.
3. Supabase redirects the browser to the instance's consent screen (next section). The user
   approves or denies.
4. Exchange the code at `…/oauth/token` with `code_verifier`.
5. Send the access token like a key:

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

The server verifies the signature (the project JWKS, cached), `iss`, `aud`, `exp` and `sub`, and
requires the **`client_id`** claim Supabase adds only to a token granted to an OAuth client. A
panel session JWT is a valid Supabase token but has no `client_id`, so it never opens MCP. Everything
after authentication is identical to the key path: the same module gate, the same ceiling, the same
tools, the same rate-limit budget (one per user, so two clients of one person share it), and the
same `Idempotency-Key` behaviour.

### 10.3 The consent screen

Supabase sends the user to `https://<instance>/oauth/consent?authorization_id=…`
(`[auth.oauth_server] authorization_url_path`). The screen:

- needs a panel session: without one it goes to `/login` and returns to the same authorization;
- reads the request from Supabase (`GET /oauth/authorizations/{id}`) and shows the client name and
  the requested scopes in the user's language — the sign-in scopes and, when the authorization
  server carries them, one group per module with its `manifest.mcp.description` and read versus
  read-and-write;
- answers with a Server Action (`POST /oauth/authorizations/{id}/consent`): the same CSRF
  protection as every other panel mutation (Next.js compares the request `Origin` with the host),
  no token and no client secret in the browser. It needs JavaScript: the panel's CSP
  (`form-action 'self'`) blocks a native form submission whose final redirect goes to the
  client's callback; with JavaScript the Server Action fetches and then navigates;
- follows Supabase's `redirect_url`: the client's `redirect_uri` with `code` and `state`, or
  `error=access_denied` when the user denies;
- if the user already approved that client for those scopes, the first read auto-approves inside
  Supabase and the screen forwards the browser without asking again.

### 10.4 Verify the flow locally

`scripts/oauth-smoke.mjs` is a real OAuth client with no browser: dynamic registration, PKCE S256,
the same two consent calls the screen makes with a fixture member's session, token exchange, and
`/mcp` with the issued token. It needs the local stack **with the OAuth server enabled**:

```toml
# supabase/config.toml — local only; hosted projects enable it in the dashboard
[auth.oauth_server]
enabled = true
authorization_url_path = "/oauth/consent"
allow_dynamic_registration = true
```

```bash
supabase stop && supabase start      # the running container keeps the old config
PORT=3003 pnpm --filter admin dev
pnpm oauth:smoke                     # or: node scripts/oauth-smoke.mjs (MCP_BASE_URL defaults to :3003)
```

It reads `apps/admin/.env.local` and refuses a non-local Supabase. A passing run prints one row per
check: registration, the consent redirect, the details read, approve, the code exchange, the
`client_id` and `sub` claims, the four platform tools, `me` answering `oauth`, the module endpoint
answering only its discovery tool, the uniform 404 on `/mcp/admin`, deny returning
`access_denied`, revocation killing the refresh path, and a login session being refused as an MCP
credential. It also records two facts instead of hiding them: module scopes are rejected by the
authorization server (§10.5), and an already-issued access token stays valid until `exp` after the
grant is revoked (a JWT is stateless).

For the visual pass, the owner signs in through `/login` and approves the real form; the scripted
consent uses the same endpoints but does not click the page.

### 10.5 The scope gap (verified 2026-12-09)

Supabase Auth (v2.191, bundled with CLI 2.108; still the case on `master`) accepts only
`openid`, `email`, `profile`, `phone` and `offline_access` at `/oauth/authorize`. Requesting a
module scope is refused before the consent screen:

```bash
# → 302 …/callback?error=invalid_request&error_description=unsupported+scope%3A+todo%3Aread
curl -sS -o /dev/null -D - -G "$SUPABASE_URL/auth/v1/oauth/authorize" \
  --data-urlencode response_type=code \
  --data-urlencode client_id=<client> \
  --data-urlencode redirect_uri=https://client.example/callback \
  --data-urlencode code_challenge=<43+ chars> \
  --data-urlencode code_challenge_method=S256 \
  --data-urlencode scope=todo:read
```

What that means today:

- An OAuth access token carries `client_id` and the OIDC scopes, so `/mcp` works (the four platform
  tools) and `me`/`list_modules` identify the caller. **No module tool is reachable**, because the
  module gate reads the module scope from the token and the authorization server cannot issue it.
- The RFC 9728 document still advertises the module scopes: they are what the resource would accept
  once the authorization server can carry them. A client that follows it and requests them gets
  `unsupported scope`; the API-key path is the one that operates module data today.
- Closing the gap needs one of: upstream custom-scope support, or a Custom Access Token Hook that
  maps `(user, client)` to module scopes — a decision and a spec of its own, because it is the
  authorization model, not a client detail. It is not implemented in this lot.

### 10.6 What OAuth never does

- It never reaches `/mcp/admin`: instance administration keeps requiring a `027_svc_` key.
- It never widens your access: the module must be active, exposed, and granted to that user; the
  `mcp_exposed` ceiling hides write tools even when the token was issued `read_write`.
- An unknown scope in the token is ignored; a module whose scope is absent publishes no tools.
- Revoking the grant stops new access and refresh tokens; an access token already issued keeps
  working until it expires (15 minutes locally), because the resource server validates a signed JWT,
  not a session.

The API-key path is unchanged, and both can be used at once by different clients.
