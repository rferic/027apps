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
technical key (`todo:read_write`, `owe-no:read_write`, `finances:read`), and the shipping modules
are user-scoped: the tool acts as the person the key belongs to. An instance key (`027_svc_`) may list the catalogue,
but every `tools/call` on user data answers `insufficient_scope` — exactly like REST. Use a
`027_usr_` key created for that person, and give the person access to the module.

## 3. Endpoints

| URL | What it exposes |
|---|---|
| `https://<instance>/mcp` | The **platform** plane: `me`, `list_modules`, `module_tools` and `module_call` |
| `https://<instance>/mcp/<module_slug>` | That module's curated tools, plus `<slug>_list_tools` |
| `https://<instance>/mcp/admin` | The 20 administration tools of §12, filtered to what the key role and scopes allow (service key with an admin role only) |

For example, the NotNow module connects at `https://<instance>/mcp/notnow`, OweNo at
`https://<instance>/mcp/oweno`, Finances at `https://<instance>/mcp/finances`, Dates at
`https://<instance>/mcp/dates` and Papers at `https://<instance>/mcp/papers`: the segment is the
module's public slug, not its technical key (`notnow`/`todo`, `oweno`/`owe-no`; for Finances, Dates
and Papers the slug and the technical key are both `finances`, `dates` and `papers`). OweNo's,
Finances', Dates' and Papers' tools are named `oweno_*`, `finances_*`, `dates_*` and `papers_*`
for the same reason.

Finances exposes three read-only tools, all requiring `finances:read`:
`finances_list_accounts` (the caller's shared groups and bank accounts),
`finances_list_movements` (confirmed movements filtered by date range, account, category, closed
attributes and envelope, paginated by cursor) and `finances_report` (totals by category, envelope
or beneficiary for a period, optionally scoped by `account_id`/`bank_account_id`; personal
spending excludes `internal.*`, `trabajo.*`, `banca.*` and
`income.*`, with work, banking, income and internal blocks reported separately). There is no
Finances write tool. The package's [`packages/finances/docs/mcp.md`](../packages/finances/docs/mcp.md)
documents every argument and answer.

Dates exposes four tools: one read (`dates_list_upcoming`, `dates:read`, curated) and three writes
(`dates_create`, `dates_update`, `dates:read_write`, curated; `dates_delete` is `optional` so it is
discovered with its schema instead of the curated context), all `audience: user`. The writes run
the same use cases as `/api/v1/dates`: the three time shapes are validated by the temporal domain,
an event's date on a `source` projection is rejected with `source_managed`, writes take an optional
`idempotency_key`, and responses omit `notes` and `participants`. The package's
[`packages/dates/docs/mcp.md`](../packages/dates/docs/mcp.md) documents every argument and answer.

Papers exposes two read tools (`papers_list`, `papers_get`) requiring `papers:read` and three
write tools (`papers_create`, `papers_update`, `papers_delete`) requiring `papers:read_write`;
`papers_delete` is `optional`, so it stays out of the curated list and is discovered with
`module_tools` or switched on per instance. Papers is metadata-only: no tool accepts or returns
files or attachments, and `papers_get` never returns the full document number. The package's
[`packages/papers/docs/mcp.md`](../packages/papers/docs/mcp.md) documents every argument, answer and
error.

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
instead of a key: see §11.

Clients that draw an icon read it from `serverInfo.icons` in the `initialize` answer: the 027apps
heartbeat, served from the instance's own origin (`/icon.svg` and `/icon.png`). Claude's custom
connectors still paint the favicon of the registrable domain, so a subdomain instance shows its
parent domain's mark until that client reads `serverInfo.icons`
([anthropics/claude-ai-mcp#152](https://github.com/anthropics/claude-ai-mcp/issues/152)).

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

## 6. Orca

Orca is a desktop IDE for coding agents that reads the MCP servers configured in Claude Code and
Codex. Open **Settings → MCP servers** to see the list it inherits. To add 027Apps, register it once
with Claude Code:

```bash
claude mcp add --transport http 027apps https://family.example.com/mcp
```

`orca mcp list` shows the server Orca picked up. The first time an agent uses it, the browser opens
to sign in and approve, the same OAuth flow the other clients use (§11).

## 7. Generic HTTP client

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

## 8. When something is not there

| Symptom | Cause | Fix |
|---|---|---|
| `401` with `WWW-Authenticate` | Missing, invalid, revoked or expired key; or an OAuth token that is invalid, expired, for another issuer/audience, or a panel session token with no `client_id` | Create a new key in **API keys**, or re-authorize through the OAuth flow (§11) |
| `405` whose body is the plain text `Method Not Allowed`, `content-type: text/plain` and `server: Vercel` | `vercel curl` mangled the probe: curl flags written **before** the URL (`-X POST`, `-d`) are parsed by the Vercel CLI and the edge answers this 405. The app's own 405 is **JSON** and carries `Allow: POST` and `x-matched-path: /mcp` | Put the URL **first** and let curl infer `POST` from `--data-binary @file` (§9), or use a real `curl` with the protection bypass |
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

## 9. Verify a deployment serves the endpoint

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

## 10. Verify an instance end to end (maintainers)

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
| The catalogue the server builds | `/mcp` lists exactly the four platform tools (never the 60 module tools aggregated); `module_tools` returns every declared tool per module (29 NotNow, 28 OweNo, 3 Finances), each with its `inputSchema` and an `enabled` flag; `/mcp/<slug>` lists only its curated set plus `<slug>_list_tools` (15 NotNow, 12 OweNo, 4 Finances) |
| Discovery and dispatch | `module_call` runs an optional tool the instance left off (a read) and answers `validation_failed` with the expected schema in `details.schema` for bad arguments |
| The instance ceiling | With `mcp_exposed = read`, `tools/list` carries only the curated reads and both a direct `tools/call` and `module_call` of a write answer `Tool … not found`; with `read_write` the curated writes appear |
| The key's scope | A `todo:read` delegated key sees the reads only even under `read_write`, and `module_call` of a write is an unknown tool |
| The optional switch | A tool the panel enables in `mcp_tools_optional_enabled` joins `/mcp/<slug>` on the next request, and `module_tools` flags it `enabled: true` |
| The admin plane | A delegated key gets the uniform 404 `-32601` on `/mcp/admin`; a service key with an administration role gets the tools its role and scopes allow in `tools/list`, and every call it makes lands in `admin_actions` |
| A real read per module | `notnow_list_groups`, `oweno_list_groups`, `oweno_list_members` (Finances has no write tool; its three reads are covered by `apps/admin/src/lib/mcp/finances.test.ts`) |
| A real write per module | `notnow_create_task` inside a fresh group, `oweno_create_movement` |
| Retries write once | The same `Idempotency-Key` header twice: same answer, one row, one `event_outbox` event |
| The outbox | One `todo.task_created` / `owe_no.movement_created` row after the write |
| A service key is catalogue-only | `/mcp` lists the modules; a user-scoped tool answers `insufficient_scope` |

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

## 11. OAuth instead of an API key

An API key is created by the instance owner for their own agents. A **third-party client** whose
users sign in with their own account uses **OAuth 2.1** instead: each user authorizes the client,
and the client presents the access token the device receives.

The instance is the **Resource Server**; **Supabase Auth** is the **Authorization Server**. It
already publishes `/oauth/authorize`, `/oauth/token` (authorization code with **PKCE** — required)
and `/oauth/clients/register`; the instance issues no token. It does host the consent screen at
`/oauth/consent`, which calls Supabase's consent endpoints with the user's existing session.

### 11.1 Discover the resource metadata

An MCP client starts by fetching the RFC 9728 document for the endpoint it wants:

```bash
curl -sS https://<instance>/.well-known/oauth-protected-resource/mcp/notnow
```

```json
{
  "resource": "https://<instance>/mcp/notnow",
  "authorization_servers": ["https://<project>.supabase.co/auth/v1"],
  "scopes_supported": ["openid", "email", "profile", "offline_access"],
  "bearer_methods_supported": ["header"]
}
```

Every MCP endpoint has its own document: `…/oauth-protected-resource` (and `…/mcp`) describe
`/mcp`; `…/mcp/notnow`, `…/mcp/oweno` and `…/mcp/finances` describe each module. They are public — a client fetches
them before it has any credential — and `/mcp/admin` has none, because it stays service-key-only.
That `scopes_supported` list is exactly the OIDC scopes the **authorization server** accepts at
`/oauth/authorize`, so a client may request them without being refused. Module scopes
(`todo:read`, `owe-no:read_write`, …) are deliberately **not** listed: they are not OAuth scopes,
they are the instance's grant, chosen on the consent screen (§11.3) and stored in
`public.oauth_grants`. Requesting one at `/oauth/authorize` is what produces
`unsupported scope` (§11.5).
The `401` challenge names the same URL, so a client that skips this step is told where to look:

```http
WWW-Authenticate: Bearer resource_metadata="https://<instance>/.well-known/oauth-protected-resource/mcp"
```

### 11.2 Authorize and call

1. Register the client (`POST /oauth/clients/register`, or the owner registers it for you).
2. Send the user to `https://<project>.supabase.co/auth/v1/oauth/authorize` with the `client_id`,
   a `redirect_uri`, PKCE `code_challenge`, and the **OIDC sign-in scopes**:
   `openid email profile` (add `offline_access` if the client refreshes tokens). Module scopes are
   not requested here: Supabase rejects them (see §11.5), and the instance does not need it to.
3. Supabase redirects the browser to the instance's consent screen, where the user picks the
   **module permissions** (next section).
4. Exchange the code at `…/oauth/token` with `code_verifier`.
5. Send the access token like a key:

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

The server verifies the signature (the project JWKS, cached), `iss`, `aud`, `exp` and `sub`, and
requires the **`client_id`** claim Supabase adds only to a token granted to an OAuth client. A
panel session JWT is a valid Supabase token but has no `client_id`, so it never opens MCP.

The token's **`scope` claim is never authority**: it only carries the OIDC scopes. On every
request the gate resolves the module scopes from the instance's own grant
(`public.oauth_grants`, by `user_id` + `client_id`) and applies exactly the same module gate,
ceiling, rate-limit budget and `Idempotency-Key` behaviour as an API key.

### 11.3 The consent screen

Supabase sends the user to `https://<instance>/oauth/consent?authorization_id=…`
(`[auth.oauth_server] authorization_url_path`). The screen:

- needs a panel session: without one it goes to `/login` and returns to the same authorization;
- reads the request from Supabase (`GET /oauth/authorizations/{id}`) and shows the client, the
  redirect host and the sign-in scopes it asked for;
- shows **module permissions**: the modules this account can use (active, exposed and reachable),
  each with the name the instance gives it in the reader's language (`module_registry.public_names`,
  falling back to the package's own name) and `Read` / `Read and write` checkboxes. The manifest's
  `mcp.description` is declared in English only, so the screen shows it to an English reader and
  keeps it out of every other language. The instance ceiling (`mcp_exposed`) decides whether
  read-and-write is offered. Nothing is preselected beyond read, so a writer is a deliberate
  choice;
- answers with a Server Action: it writes the chosen scopes to `public.oauth_grants` and then asks
  Supabase to issue the code (`POST /oauth/authorizations/{id}/consent`). Denial writes no grant.
  The action reads the authoritative `client.id` from Supabase, never from a hidden field, so a
  request cannot bind a grant to another client;
- keeps the same CSRF protection as every panel mutation (Next.js compares the request `Origin`
  with the host); no token or client secret touches the browser;
- follows Supabase's `redirect_url`: the client's `redirect_uri` with `code` and `state`, or
  `error=access_denied` when the user denies.

It needs JavaScript: the panel's CSP (`form-action 'self'`) blocks a native form submission whose
final redirect goes to the client's callback; with JavaScript the Server Action fetches and then
navigates.

If the user already approved that client for the OIDC scopes, Supabase auto-approves the
authorization and the screen forwards the browser without asking again. The grant from the first
approval stays in force; **Connections** is where it is reviewed and revoked.

### 11.4 Connections and revocation

The web app's **Ajustes → Conexiones** (`/app/settings/connections`) lists the active grants: client
name, when it was connected and the module permissions it holds.

The Android app ships its own native screen (**Ajustes → Conexiones**) over
`GET /api/v1/me/oauth-grants` and `DELETE /api/v1/me/oauth-grants/{clientId}`; it no longer opens
the PWA page, because the proxy sends every Android browser from `/app` to the APK download page.
**Soporte** keeps only the public pages (AI integration and FAQ).

**Disconnect** marks the grant revoked (`revoked_at`), and the MCP gate reads it on the very next
request: module tools disappear immediately, with the same access token. The action also asks
Supabase to revoke its grant, which ends the refresh tokens; if the authorization server is not
available, the instance gate still holds. The signed access token remains valid until `exp` (15
minutes locally), but it carries no permission.

### 11.5 Where the scopes live (and why)

Supabase Auth (v2.191, bundled with CLI 2.108; still the case on `master`) accepts only
`openid`, `email`, `profile`, `phone` and `offline_access` at `/oauth/authorize`; requesting a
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

That is why the design splits the two questions:

- **Who is this, and which client?** The authorization server. The token carries `sub` and
  `client_id`, verified by the resource server.
- **What may that client do here?** The instance. `public.oauth_grants` stores the module scopes
  the user approved (`todo:read`, `todo:read_write`, `owe-no:read`, `owe-no:read_write`), one row
  per `(user_id, client_id)`, with `revoked_at` as the off switch. The consent screen writes it;
  the gate reads it; Connections revokes it.
- **Where are module permissions chosen?** On the consent screen, never in the token. The RFC 9728
  document advertises only the OIDC sign-in scopes the authorization server accepts
  (`openid`, `email`, `profile`, `offline_access`), and `/oauth/authorize` is asked for those same
  scopes. Module permissions travel in the instance's grant; a client that requests `todo:read` at
  `/oauth/authorize` gets `unsupported scope`, which is harmless once it stops asking — the request
  only needs the OIDC scopes.

### 11.6 Verify the flow locally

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
supabase migration up --local        # 0049 creates public.oauth_grants
PORT=3003 pnpm --filter admin dev
pnpm oauth:smoke                     # or: node scripts/oauth-smoke.mjs (MCP_BASE_URL defaults to :3003)
```

It reads `apps/admin/.env.local` and refuses a non-local Supabase. It prints one row per check and
covers, in order: registration, the consent redirect, the details read, approve, the code exchange,
the `client_id`/`sub` claims; no grant → four platform tools and zero module tools; saving the
`todo:read` grant → `module_tools` lists the **ten declared reads and no write**, `/mcp/notnow`
serves its curated reads and a real read call works; `/mcp/admin` answers the uniform 404; deny
returns `access_denied`; revoking the grant with the same access token hides every module tool;
Supabase's revoke ends the refresh path; and a login session is refused as an MCP credential.

For the visual pass, the owner signs in through `/login` and approves the real form; the scripted
consent uses the same endpoints but does not click the page.

### 11.7 What OAuth never does

- It never reaches `/mcp/admin`: instance administration keeps requiring a `027_svc_` key.
- It never widens your access: the module must be active, exposed, and granted to that user; the
  `mcp_exposed` ceiling hides write tools even when the grant holds `read_write`.
- An unknown scope in the grant is ignored; a module whose scope is absent publishes no tools.
- Revoking the grant stops module access at once; the signed token stays valid until `exp` but
  carries no permission, and Supabase's own revoke also ends the refresh tokens.

The API-key path is unchanged, and both can be used at once by different clients.

## 12. Administration over MCP

`/mcp/admin` gives an agent the instance's own administration: reading what the instance holds and
changing a few reversible things, through the same use cases the panel and `/api/v1` call. It is a
different plane from the modules: an agent that administers is not acting as a person, and it never
reaches module data this way.

### 12.1 Who can use it

Only an **instance key** (`027_svc_`) whose role is `admin` or `super_admin`:

1. Create it in **API keys** (`/panel/keys`), pick the administration role, and grant the scopes of
   what it must do: `users:read`, `modules:read`, `modules:manage`, `modules:grant`,
   `invitations:read`, `invitations:write`, `settings:read`.
2. Point the client at `https://<instance>/mcp/admin` and send the key as
   `Authorization: Bearer 027_…`, exactly like §3.

A **delegated key** (`027_usr_`) and an **OAuth client** get the same uniform `404` an unknown
endpoint does: nobody who is not an administrator learns the plane exists. A panel session token
presented as `Bearer` answers `403` before it reaches the plane, and there is no
`/.well-known/oauth-protected-resource/mcp/admin` document to authorize against.

The catalogue is filtered twice. First by role: a `super_admin` key also sees
`admin_maintenance_status`; an `admin` key does not. Then by the key's scopes: remove
`modules:manage` and the five module-management tools disappear without a deploy. `tools/list` on
`/mcp/admin` is the truth; `docs/mcp/admin-catalogue.snapshot.json` is the committed memory of what
the server advertises, and its test fails when a published tool is renamed or removed.

### 12.2 What the 20 tools do

They are grouped, not one tool per page: nine reads and eleven writes.

**Reads (9)**

| Tools | What they answer |
|---|---|
| `admin_instance_status` | Version, whether the instance still needs setup, the public settings and the native auth coordinates |
| `admin_list_users`, `admin_get_user` | People, filterable by text, role, activation state, category or who invited them; never a credential |
| `admin_list_modules`, `admin_get_module` | Modules with their lifecycle state, visibility and MCP exposure, resolved for a language |
| `admin_list_invitations`, `admin_list_invitation_requests` | Invitations with their status and origin, and the seat requests people sent |
| `admin_list_settings` | Only the settings declared readable over MCP; a secret reports `configured`, never its value |
| `admin_maintenance_status` | The last run of each maintenance job and the outbox counters (`super_admin` only) |

**Writes (11)**

| Tools | What they change |
|---|---|
| `admin_update_module`, `admin_reorder_modules`, `admin_activate_module`, `admin_deactivate_module` | A module's visibility, MCP exposure, delegability and public names, its catalogue order, and whether its users can open it |
| `admin_install_module` | Installs the module package already shipped with this instance, by key: the manifest is loaded and its digests verified server-side, and a caller never sends one |
| `admin_grant_module`, `admin_revoke_module` | One person's access to one module |
| `admin_create_invitation`, `admin_revoke_invitation` | Invite a person by email, or revoke a pending invitation. The invitation link is delivered by email only: the tool never returns the token |
| `admin_approve_invitation_request`, `admin_reject_invitation_request` | Approve a seat request with the number of seats, or reject it with an optional reason |

Nothing here reimplements a rule: each tool requires the scope of the `/api/v1` operation it
declares, validates with the same schema and calls the same domain function, so the panel, the app
and the agent behave the same way. Raising `mcp_exposed` to `read_write`, or inviting a person with
an administration role, still needs a `super_admin` key inside the use case, whatever the catalogue
showed.

### 12.3 Every call is audited

Every call to `/mcp/admin` — a read included — lands in `public.admin_actions` before it runs, and
is closed with its outcome: `succeeded`, `failed` or `denied`. The row records **who** (`actor_id`
is the key id and `actor_role` its role, never the secret), **what** (`action`, one stable code such
as `user.list` or `module.update`), **on what** (`target_kind`/`target_id` when the call names a
person, module or invitation), **through which door** (`via = 'mcp'`) and the `request_id` that
crosses it with the server log. The payload is not stored, only its sha256.

The panel and the app write the same table when they write, so the record belongs to the instance,
not to MCP. Retention is **365 days**, the only record that can answer "who turned that module off"
months later; a row that stays unresolved is evidence, not noise.

### 12.4 Writes are idempotent

Every write tool is wrapped in the same idempotency store as `/api/v1`
(`public.api_idempotency`), with `endpoint = mcp/admin/<tool>`. Send an `Idempotency-Key` header (or
`params._meta.idempotency_key`): the same key with the same arguments replays the first answer
instead of writing twice, and the same key with different arguments answers `conflict`.

### 12.5 What it does not publish

Four tools the design names are deliberately absent:

| Not published | Why |
|---|---|
| `admin_upgrade_module`, `admin_uninstall_module` | Both are irreversible and execute only with a `confirm` from a `previewed` row, and the audit store exposes no read of a previewed row, so a confirmation could not be validated |
| `admin_resend_invitation`, `admin_renew_invitation` | Their cooldown and link-rotation orchestration lives in the invitations route, not in a domain function the tool could reuse |

Administration keeps its other boundaries too: no tool creates or manages API keys, restores a
backup, changes a person's role or deactivates anyone. An agent can read, invite and adjust a
module's exposure; it cannot take access away from a person, mint a credential or restore a
database. `scripts/mcp-smoke.mjs` (§10) exercises the gate and the audit row end to end against a
local instance.
