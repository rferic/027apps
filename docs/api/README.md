# 027Apps API (v1)

Public guide for integrating with a 027Apps instance. This document is the **human entry point**; the normative contract is the generated **OpenAPI** document.

> **Status (2026-12-22): partial — 297 operations documented (239 canonical, 58 deprecated aliases).** The OpenAPI document is generated from the same zod schemas that validate requests and responses, and today it covers the Core routes in `apps/admin/src/app/api/v1/**`. Sections or endpoints marked **Previsto** describe the v1 target and are **not implemented yet**; the rest reflects the code that runs. If something here disagrees with the OpenAPI, **the OpenAPI wins**.

## Contents

1. [Quickstart](#1-quickstart)
2. [Authentication](#2-authentication)
3. [Versioning](#3-versioning)
4. [Errors](#4-errors)
5. [Pagination](#5-pagination)
6. [Rate limiting](#6-rate-limiting)
7. [Idempotency](#7-idempotency)
8. [Dates and money](#8-dates-and-money)
9. [Modules](#9-modules)
10. [MCP](#10-mcp)
11. [OpenAPI](#11-openapi)

---

## 1. Quickstart

Every instance is **private**: you talk to the URL of the instance you were invited to, and you need a credential.

```bash
# Health (public; 200 ok, 503 degraded). Every response carries X-Request-Id.
curl -sS -i "$INSTANCE_URL/api/v1/health"

# Instance metadata (public, non-sensitive): name, version, locales, default currency…
curl -sS "$INSTANCE_URL/api/v1/instance"
```

Every response includes:

| Header | Meaning |
|---|---|
| `X-Request-Id` | Correlation id for support. Quote it when reporting an issue. |
| `Retry-After` | On `429` (and on `409` when another maintenance run is in progress). |

## 2. Authentication

There are three credentials, for three different callers. All are **scoped and revocable instantly**; API keys are **opaque** (only a hash is stored), and the mobile uses the **Supabase session JWT**.

| Caller | Credential | Header |
|---|---|---|
| Mobile app | **Supabase JWT** (the user's session) | `Authorization: Bearer <jwt>` |
| Third-party tool acting as a user | **Delegated API key** (`027_usr_…`) | `Authorization: Bearer 027_usr_…` |
| Instance tooling / administration | **Instance API key** (`027_svc_…`) | `Authorization: Bearer 027_svc_…` |

- **Scopes per action.** Each endpoint declares the scopes it needs (`expenses:read`, `users:write`, `modules:grant`, …). A delegated key always acts as a **plain user**: its scopes are limited to the closed delegated allowlist plus the owner's live module grants, and any stored `role_cap` is ignored.
- **Instance keys** carry a `role_cap` (`admin` or `super_admin`): their effective power is `min(scopes, role_cap)`. An instance key **never** acts as a user and cannot use `profile:*`/`devices:*`.
- **Revocation is immediate**: a revoked or expired key fails on the very next request (no cache delay).
- **The mobile app uses only the Supabase JWT**; it never uses instance or delegated keys.
- **Never put a key in a browser** or in client-side code. Keys are for servers and local tools.
- **Secrets are shown once**, at creation. Only a hash is stored; if you lose it, create a new key.

```bash
# Any endpoint the credential is allowed to reach; this one needs users:read.
curl -sS "$INSTANCE_URL/api/v1/users" -H "Authorization: Bearer $DELEGATED_KEY"
```

## 3. Versioning

- The version is **in the URL**: `/api/v1/…`. There is no header negotiation.
- Incompatible changes (a resource shape, an error `code`) → new version `/v2`; `v1` keeps working for the agreed period.
- Additive changes (new optional fields, new endpoints, new error codes for new situations) are **not** breaking.

## 4. Errors

Every error from `/api/v1` uses the same envelope:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Validation failed",
    "request_id": "6f1c2a8e-…",
    "details": {
      "formErrors": [],
      "fieldErrors": { "email": ["must be a valid email"] }
    }
  }
}
```

- **`code` is the contract.** Branch on it, never on `message`. `message` is a default English text; the UI translates it locally.
- `details` is an **object** (never an array) that appears mainly for `validation_failed` (`formErrors`/`fieldErrors` from zod, as above); other codes may carry non-sensitive extra information when the client needs it.
- `request_id` identifies the exact request in the server logs; quote it in support requests.
- **No internals** are ever returned: no SQL, no stack traces, no internal paths — not even in development.

### Error catalogue

| `code` | HTTP | Meaning | Retry? |
|---|---|---|---|
| `validation_failed` | 400 | Malformed input; see `details` | No — fix the request |
| `unauthorized` | 401 | Missing, invalid, revoked or expired credential | No — re-authenticate |
| `insufficient_scope` | 403 | Authenticated but the credential lacks the scope (or the role). On a module route also means: no grant for that module, the module is not `active`, or the scope is not declared by it — indistinguishable on purpose. | No — request the scope |
| `forbidden` | 403 | The credential is valid but not for this surface: an OAuth client access token is accepted only on `/mcp`, never on `/api/v1` | No |
| `not_found` | 404 | Resource does not exist **or** you cannot see it (deliberately indistinguishable) | No |
| `conflict` | 409 | State conflict (already exists, already used, already installed) | Usually no — refresh and decide |
| `rate_limited` | 429 | Too many requests; see `Retry-After` | **Yes**, with backoff |
| `internal` | 500 | Unexpected server error (correlated by `request_id`) | **Yes**, with backoff |
| `invitation_expired` | 409 | The invitation is past `expires_at` | No — request a new invitation |
| `invitation_used` | 409 | The invitation was already redeemed (single use) | No |
| `currency_not_enabled` | 400 | The currency is not enabled on this instance | No — pick an enabled one |
| `locale_not_available` | 400 | The locale is not served by this instance | No — pick an enabled one |
| `currency_is_default` | 409 | The instance default currency cannot be disabled | No — choose another default first |
| `owner_cannot_leave` | 409 | The event owner tried to leave their own event (Dates module) | No — the creator can only delete it |
| `source_managed` | 409 | A local edit tried to change the date of a `source` projection (Dates module) | No — the origin module owns the date |
| `holder_has_documents` | 409 | A document holder that still has documents cannot be deleted (Papers module) | No — archive the holder instead |
| `expiry_not_advanced` | 400 | A renewal attempted to set an expiry equal to or earlier than the current one (Papers module) | No — pick a later date |
| `category_not_found` | 400 | The category key is not in the closed Papers catalogue | No — use a seeded category |
| `invalid_renewal_transition` | 409 | The requested renewal action is not valid from the document's current state (Papers module) | Usually no — refresh and decide |
| `document_archived` | 409 | An archived document cannot be renewed or have alerts enabled (Papers module) | No — unarchive it first |
| `private_requires_holder_user` | 400 | A private document requires a holder linked to a user, and such a holder cannot be unlinked or deleted away (Papers module) | No — link the holder to a user |
| `alerts_require_expiry` | 400 | The alerts switch was turned on for a document without an expiry date (Papers module) | No — set an expiry first |
| `event_link_unavailable` | 503 | The dates module is not installed, active or accessible to the caller, so its link cannot be used (Papers module) | No — the document still works without it |
| `event_link_no_access` | 403 | Reserved in the Papers/Dates port; not emitted in v1 | No |
| `event_link_invalid_input` | 400 | The event link request was rejected as invalid (Papers module) | No — fix the link input |
| `event_link_source_mismatch` | 400 | The event link source does not match the document (Papers module) | No |
| `event_link_sync_failed` | 409 | The linked event could not be created, updated or removed, so the document's link or switch was kept unchanged (Papers module) | Yes — retry when the dates module answers |
| `cors_origin_not_allowed` | 403 | The `Origin` is not in the instance allowlist | No |
| `payload_too_large` | 413 | The request body exceeds the 1 MB cap | No |
| `already_setup` | 409 | The instance already has a `super_admin`; `/setup` is closed | No |

> Error codes are part of the contract: changing one is a breaking change (see [Versioning](#3-versioning)).

## 5. Pagination

**Implemented: offset/limit.** Lists that need it return their own named collection plus the page metadata (the generated OpenAPI is authoritative per endpoint). For users:

```
GET /api/v1/users?q=&role=user&state=active&offset=0&limit=50
{
  "users": [ … ],
  "total": 128,
  "active_total": 120,
  "limit": 50,
  "offset": 0
}
```

`limit` is clamped to 1…100 and `offset` to ≥ 0. `/users` also accepts `q` (name or email),
`role` (`super_admin|admin|user`), `state` (`active|deactivated|all`) and `category` (a category
uuid); an unknown value is a `validation_failed` (400). **`state` defaults to `active`**: a request
without the parameter never lists deactivated profiles by accident. `state=all` removes the filter
explicitly. `category` keeps only the members of that category and combines with every other filter.
`total` counts every filter, while `active_total` counts active profiles matching `q` + `role` +
`category` and deliberately ignores `state`. Every user representation also carries
`categories: [{ "id": "…", "name": "…" }]`, ordered by name. There is no generic
`{ "data", "meta" }` envelope in v1.

`/api-keys` accepts three filters on top of `limit`/`offset`: `kind` (`all|service|delegated`,
omitted means `all`), `user` (the uuid of a delegated key's owner) and `state`
(`all|active|revoked|expired`, omitted means `all`; the panel always sends its own). `state`
is derived, not stored: `active` is a non-revoked key with no expiry or a future one, `expired`
is a non-revoked key with a past expiry, and `revoked` is `revoked_at is not null` — so a
revoked key never counts as expired. `user` only makes sense for delegated keys: combined with
`kind=service` it is a `validation_failed` (400) instead of an empty list. Only a `super_admin`
may filter by another owner; for any other caller `user` must be their own id, and another owner
is a `not_found` (404) so the list cannot be used to enumerate users. Every filter narrows
`total`.

`/modules` accepts `state` (`all|installed|active|disabled`, omitted means `all`) and `public`
(`all|yes|no`, omitted means `all`) on top of `limit`/`offset`; an unknown value is a
`validation_failed` (400). Both filters run in the same query as the count, so `total` is the
filtered total across every page, never the size of the page you received.

**Cursor pagination (Papers).** The Papers lists (`GET /papers`, `GET /papers/holders`) accept an opaque `cursor` plus `limit` (1..100, default 50) and answer `{ …, next_cursor }`; pass `next_cursor` back as `cursor` for the next page, and send no cursor for the first. A malformed cursor or one from another sort is a `validation_failed` (400).

## 6. Rate limiting

Limits are applied **per identity** (user or key) on authenticated surfaces, and **per IP** on the identity-less ones, in layers:

| Layer | Default |
|---|---|
| Mobile / panel session | 240 requests/minute |
| API key | 30 requests/minute |
| Writes (mutations) | 60 requests/minute |
| Public endpoints (no identity) | 30 requests/minute per IP |

*These are starting values and are **tuneable per instance**; do not hard-code them.*

On excess: `429` with `Retry-After` (seconds) and `{ "error": { "code": "rate_limited", … } }`. Implement **exponential backoff**; do not retry in a tight loop.

## 7. Idempotency

> **Partially implemented.** The module routes that create something read `Idempotency-Key`
> today: NotNow's create task, complete task and request task, OweNo's create movement and
> CSV import, Finances' import confirmation (where the header is mandatory) and the Papers
> writes (create, edit, delete, renewal, archive, event link and holders; optional header that
> replays the stored answer). The Core routes
> (invitations, API keys, admin writes) and the client-generated `id`
> below are **not** implemented: repeating those writes makes a second resource, so treat a network
> failure there as ambiguous. MCP writes follow the same contract (§10.5).

Retries are safe for writes:

- **Creates** accept a **client-generated `id` (UUID)**. The same `id` returns the same resource; the same `id` with different content returns `conflict`.
- **Repeatable actions** (settle up, send) accept an **`Idempotency-Key`** header (or `idempotency_key` in the MCP call's `_meta`). The same key with the **same payload** replays the stored result; a **different payload** returns `conflict`.
- Keys are remembered for **24 hours** (configurable) and are scoped to the **caller and the endpoint**, not to the route string. If the same key arrives while the first request is still **in flight**, the API answers `conflict` with `Retry-After`. The replay returns the result of *that* operation, not the current state of the resource.

```bash
curl -sS -X POST "$INSTANCE_URL/api/v1/invitations" \
  -H "Authorization: Bearer $SERVICE_KEY" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: 5f0a1c2e-…" \
  -d '{"email":"ana@example.com","name":"Ana","user_category_id":"…","modules":["split-expenses"]}'
```

## 8. Dates and money

- **Instants**: ISO 8601 in **UTC** with `Z` (`2026-10-27T09:15:00Z`).
- **Calendar dates**: `YYYY-MM-DD` (`date`), no time and no time zone — a birthday does not move with your time zone.
- **Money**: **integer minor units** plus ISO 4217 code — `{ "amount_minor": 1234, "currency": "EUR" }` (12.34 €). Never floats.
- **The server does not format** anything: you format with your own locale (`Intl.NumberFormat` in JS, `NumberFormat` on Android).

## 9. Modules

An instance has a **catalogue of modules** (e.g. Split Expenses). A module is installed **globally** on the instance and each user has access to it either because it is **public** or because it was **granted**.

| Endpoint | Status | What it returns |
|---|---|---|
| `GET /api/v1/modules` | **implemented** | Catalogue: `key`, `name`, `version`, `state`, `is_public` and `manifest_digest` (the list and the detail share the module schema); paginated and filterable by `state` and `public`, with `total` counting the filtered set |
| `GET /api/v1/modules/{key}` | **implemented** | Detail: state, version, `is_public`, `manifest_digest` and its **public settings** |
| `GET /api/v1/modules/{key}/grants` | **implemented** | Who has the module: active `users` (`id` + `display_name`) and assigned `categories` (`id` + `name`); admins only (`modules:manage`), empty arrays when there are no grants |
| `GET /api/v1/me/modules` | **implemented** | **Your** modules: active public plus the granted ones; admins see every module. Paginated like the catalogue |
| `PATCH /api/v1/modules/order` | **implemented** | Rewrites the instance catalogue **order** (admin, `modules:manage`): body `{ "keys": [...] }` naming every module exactly once, returns `{ modules }` already reordered. The order is global and it is what the app's home renders; a new install lands last |

**Module documentation is part of the module contract.** Each module ships, inside its package:

```
packages/<key>/
  README.md            # required: what it does, requirements, how to install/activate
  docs/api.md          # required if it declares `scopes` (i.e. adds endpoints)
  docs/mcp.md          # required if it exposes MCP tools
  docs/settings.md     # required if it declares settings
  docs/events.md       # required if it declares events or realtime channels
```

The CI **fails** if a declared capability is not documented, and checks that every tool, setting, event **and realtime channel** appears **by name** in the corresponding document (`docs.api` is required when the module declares `scopes`, which is the machine-checkable signal that it adds endpoints).

**Previsto:** `GET /modules/{key}` will return a **`docs`** block with the URLs of the documents **served by this instance** (`GET /api/v1/modules/{key}/docs/{readme|api|mcp|settings|events}`), so you always link to documentation that exists and belongs to the installed package. Those `docs` endpoints and the `docs` block are **not implemented**; today the package documents are validated by the manifest checks but not served over HTTP.

### Core endpoints (at a glance)

The table reflects the **297 operations currently documented** (the authoritative list and shapes are in §11). Endpoints marked **previsto** belong to the v1 target and are not implemented yet. The 58 `deprecated` operations are the `/api/v1/todo` aliases of NotNow's `/api/v1/notnow` routes: they are served by an internal rewrite, not a redirect, and exist only for the Android app already in production.

| Area | Endpoints | Notes |
|---|---|---|
| Health & instance | `GET /health`, `GET /instance`, `GET /openapi.json` | public, non-sensitive; `/health` answers 200 or 503; `/instance` carries an `auth` block with `supabase_url` and `supabase_anon_key` (public by design, `null` when unset) so a native client can sign in against this instance |
| Setup | `GET /setup/environment`, `POST /setup/super-admin`, `POST /setup/test-email` | public while uninstalled (environment/super-admin); test-email is **session-only** super_admin |
| Users (admin) | `GET /users`, `GET/PATCH /users/{id}`, `DELETE /users/{id}`, `POST /users/{id}/restore`, `DELETE /users/{id}/purge` | list defaults to `state=active`; `category` filters by category and every user carries `categories`; soft-deactivate and restore (**super-admin**); purge is **irreversible, super-admin only, and requires a deactivated profile**; root protected; restore is idempotent |
| Categories (admin) | `/user-categories`, `/{id}/members`, `/{id}/modules` | assign module ∈ category materializes access |
| Modules (admin) | `GET /modules`, `GET /modules/{key}`, `GET /modules/{key}/grants`, `GET/PATCH /modules/{key}/settings`, `POST /modules/{key}/install\|activate\|deactivate\|upgrade`, `POST /modules/{key}/uninstall`, `PATCH /modules/{key}`, `PATCH /modules/order` | install requires reviewing the schema changes; **uninstall is super-admin**; `upgrade` applies a newer package over the installed one without touching data or settings and never downgrades; `manifest_digest` is part of the module representation; grants need `modules:manage` (never `modules:read`, which delegated keys hold); `order` rewrites the global catalogue order the app's home follows |
| Module jobs | `GET /modules/{key}/jobs`, `POST /modules/{key}/jobs/{job}/run` | last runs of the module's scheduled jobs, and **run now** (`modules:manage`); the dispatcher itself is the platform cron |
| Module docs | `GET /modules/{key}/docs/{doc}` | **previsto** |
| You | `GET/PATCH /me` (**implemented**), `GET /me/modules` (**implemented**), `GET /me/dashboard` (**implemented**), `GET /me/oauth-grants` (**implemented**), `DELETE /me/oauth-grants/{clientId}` (**implemented**) | `/me` returns the caller's profile, now with `theme`; `PATCH /me` edits only `display_name`, `locale` and `theme` (never `role` or `timezone`); `/me/modules` lists what the caller can open; `/me/dashboard?surface=app\|panel` composes the module widgets the caller can use; `/me/oauth-grants` lists the assistants the member approved (client name, modules and access, approval date) and its `DELETE` disconnects one (idempotent, never another member's); both are **session-only** |
| Access (admin) | `GET /users/{id}/modules`, `POST/DELETE /users/{id}/modules/{key}` | per-user grants: `GET` lists the live grants on installed/active modules (`key` + `name`, empty list when none); grant/revoke |
| Invitations | `POST/GET /invitations`, `GET/DELETE /invitations/{id}`, `POST /invitations/{token}/redeem` | detail adds `created_by` (`null` when a key created it) and **never** the token or its hash; redeem is the public join step (single use) |
| API keys | `POST/GET /api-keys`, `GET/PATCH/DELETE /api-keys/{id}` | secret returned once; delegated keys act as a plain user; `user_id` optional for a super_admin; list filters `kind`, `user` and `state` (`all|active|revoked|expired`; a revoked key never counts as expired; `user` + `kind=service` → 400, another owner for a non-super_admin → 404); 5 active delegated keys per owner (409 `conflict`, `details.code = "key_limit"`); `PATCH` edits `name`, `scopes` and `expires_at` only (`expires_at: null` removes the expiry; `kind`/`role_cap`/`user_id` → 400), re-scopes inside the stored cap/owner grants and never resurrects a revoked key (409, `details.code = "revoked"`); `/keys` panel is super_admin only |
| Devices | `POST/GET /devices`, `DELETE /devices/{id}` | push registration and revocation |
| OweNo (module) | `GET/POST /oweno/groups`, `GET /oweno/groups/{id}`, `GET/POST /oweno/groups/{id}/members`, `POST /oweno/groups/{id}/members/accept` (also `/{memberId}/link` for admins), `GET/POST /oweno/groups/{id}/movements`, `DELETE .../movements/{movementId}`, `GET .../balances`, `GET .../settlement`, `POST .../imports/preview`, `POST/GET .../imports` | module endpoints gated by `moduleKey`: the scopes are checked against the module grant, not Core roles; amounts are integer minor units; an `invited` member sees the group without figures, a settlement has one receiver, and only the creator imports or edits members |
| Dates (module) | `GET/POST /dates`, `GET /dates/upcoming`, `GET /dates/participant-candidates`, `GET/PATCH/DELETE /dates/{id}`, `POST /dates/{id}/leave` | module endpoints gated by `moduleKey: "dates"` with `dates:read`/`dates:read_write`; reads filter by audience (creator or participant with `user_id`); any audience edits, deletes and leaves (the creator cannot leave: `409 owner_cannot_leave`); a `source` cannot be created by API and rejects local date edits (`409 source_managed`); `POST /dates` honours an optional `Idempotency-Key` |
| Finances (module) | `GET/POST /finances/accounts`, `POST /finances/accounts/{id}/archive`, `POST /finances/accounts/{id}/reset`, `POST /finances/accounts/{id}/owner`, `GET/POST /finances/accounts/{id}/bank-accounts`, `PATCH /finances/accounts/{id}/bank-accounts/{bankId}`, `GET/POST /finances/accounts/{id}/members`, `PATCH/DELETE /finances/accounts/{id}/members/{memberId}`, `POST /finances/accounts/{id}/leave`, `POST /finances/extract`, `GET/POST /finances/imports`, `GET /finances/imports/{id}`, `GET /finances/movements` (optional `account_id`/`bank_account_id` scope; the bank is validated against active membership and group ownership), `PATCH /finances/movements/{id}`, `POST /finances/movements/bulk` (same filters including optional `bank_account_id`), `GET /finances/budgets` (optional `month` and validated `bank_account_id` for progress), `PUT/DELETE /finances/budgets/{groupKey}`, `GET /finances/recurring` (optional `include_muted` and validated `bank_account_id`), `PUT/DELETE /finances/recurring/{seriesKey}`, `GET /finances/rules`, `PATCH/DELETE /finances/rules/{id}`, `GET /finances/concepts`, `PATCH /finances/concepts/{id}`, `GET /finances/catalogue` (and `/finances/categories`), `GET /finances/envelopes`, `GET /finances/report` (optional `account_id`/`bank_account_id` scope and all common filters), `GET /finances/report/export` (same query and scope) | module endpoints gated by `moduleKey: "finances"` with `finances:read` for reads and `finances:read_write` for writes and extraction; extraction is multipart, returns the client-side review with a signed 2 h review token, excludes already-imported movements before the review (`already_imported_count`/`already_imported_all`, empty rows + HTTP 200 when all exist) and writes only `ai_usage`; writes (`accounts`, `archive`, `reset`, `owner`, `bank-accounts`, `imports`, `movements`, `rules`) require `Idempotency-Key` (`PATCH /accounts/{id}/bank-accounts/{bankId}` toggles the per-bank missing-statement reminder with `{ statement_reminder_enabled }` and is naturally idempotent, no key required; the scheduled `statement_reminders` job sends one `finances.statement_missing` push per active owner when the previous month is uncovered, configured by `finances.statement_reminder_enabled` and `finances.statement_reminder_days` 1..31 default 14); `reset` clears only a group's movements, imports, movement decisions and recurring overrides after confirming the exact group name (`confirm_name`) and keeps the group, members, bank accounts (with their reminder switch), envelopes, rules, budgets and reminder dedupe log; confirmation returns `created`, `skipped` row ids, `import_id` and additive `budget_alerts` when the import worsens a monthly budget (`warning` >=80 %, `exceeded` >=100 %); budgets are read by any active member (`GET ?account_id&month?`) and upserted/deleted by owner/member for personal-spending groups only (`invalid_group` otherwise, `viewer` forbidden), without requiring an idempotency key; recurring expenses are derived deterministically from confirmed personal-spending movements (or marked recurring), read by any active member (`GET ?account_id&include_muted?`, muted hidden unless requested, totals exclude muted) and confirmed/muted/restored by owner/member via idempotent `PUT/DELETE /finances/recurring/{seriesKey}` overrides (`invalid_series_key`/`viewer` forbidden/non-member not found) that reset clears with the movements; a movement correction accepts only category, attributes and envelope and records an audited `override` decision; `POST /movements/bulk` previews (`dry_run`) or applies one partial classification to the movements matching the same filters as `GET /movements`, audits one `override` decision per changed row, optionally upserts the active exact account-scope rule when all affected movements share one normalized concept, caps at 5000 rows and rejects `viewer` callers; catalogue labels and attribute domains arrive localized in the request language; the report/export exclude `internal.*`, `trabajo.*`, `banca.*` and `income.*` from personal spending and expose work, banca, income and internal blocks; package details in `packages/finances/docs/api.md` |
| Papers (module) | `GET/POST /papers`, `GET/PATCH/DELETE /papers/{id}`, `GET /papers/{id}/number`, `POST /papers/{id}/renewal`, `POST /papers/{id}/archive`, `POST/DELETE /papers/{id}/event`, `GET /papers/categories`, `GET/POST /papers/holders`, `PATCH/DELETE /papers/holders/{id}` | module endpoints gated by `moduleKey: "papers"` with `papers:read` for reads and `papers:read_write` for writes; JSON only with no file routes, multipart or attachment fields; lists filter by holder, category, group, state, expiry band and text, sort by expiry or category and use cursor pagination; an optional `Idempotency-Key` replays writes; the full number is revealed only by `/papers/{id}/number` (`no-store`, 60 per user per hour) and lists/detail expose only `number_last4`; `alerts_enabled` travels in list/detail/create/edit and turning it on requires an expiry (`alerts_require_expiry`) and availability (`event_link_unavailable`); `event_link` is `null` when the dates module is unavailable; renewal refuses an expiry that does not advance (`expiry_not_advanced`) and holders with documents refuse deletion (`holder_has_documents`) |
| Demo data | `GET/POST/DELETE /demo` | sample members, one category and an invitation with `@example.test` addresses; **can only be seeded with `demo.enabled` and never in production** unless `ALLOW_DEMO_DATA=true`; clearing refuses while a module still holds demo rows |
| Settings & currency | `GET /settings`, `PATCH /settings`, `PATCH /settings/{category}/{key}`, `GET /settings-categories`, `GET /currencies`, `PATCH /currencies`, `PATCH /currencies/{code}` | `security.*`, `instance.public_url` and `cors_allowlist` are **super-admin** only |
| i18n | `GET /translations?locale=` | ETag-cached (304 on `If-None-Match`) |
| i18n admin | `GET /translations/status`, `POST /translations/import`, `PUT /translations/{locale}/{hash}` | **previsto** |
| Operations | `GET /maintenance/status` (**session-only**, super_admin); `POST /maintenance/run` (**service key**, `maintenance:run`); `GET /maintenance/module-jobs` (**cron secret**) | `maintenance/run` needs an instance key with `role_cap=super_admin`; `module-jobs` is what Vercel Cron calls and answers 503 while neither `CRON_SECRET` nor `MAINTENANCE_CRON_SECRET` is set |
| Audit | `GET /admin-actions`, `GET /audit` | **previsto** |

Full request/response shapes: the generated OpenAPI (§11) or the normative spec while it is not published.

### Server Actions audit (sprint 21)

The panel serves 15 `"use server"` files. Each one is a door: if it is the **only** way to reach a panel capability, the app can never use it. This audit maps every file to its `/api/v1` equivalent. All of them delegate to a use-case function already (`@027apps/core`, the module's `domain/*`, or an in-process `/api/v1` call); none reimplements a rule.

| Server Action file | Capability | API equivalent | Verdict |
|---|---|---|---|
| `app/(auth)/actions.ts` | Sign in / sign out | — (Supabase Auth SDK) | Not an administration capability; the app signs in with the same SDK. |
| `app/auth/confirm/actions.ts` | Consume the recovery token | — (Supabase `verifyOtp`) | Same: authentication is the Supabase contract. |
| `app/forgot-password/actions.ts` | Request a recovery email | — (Supabase recovery, IP-budgeted) | Same. |
| `app/reset-password/actions.ts` | Set a new password, revoke other sessions | — (Supabase Auth SDK) | Same. |
| `app/setup/actions.ts` | Setup wizard: confirm SMTP, reopen step, restart | `POST /setup/test-email` | The server action is `test-email`; the cookies are wizard state, web-only, and grant nothing. |
| `app/invite/[token]/actions.ts` | Redeem an invitation and sign the invitee in | `POST /invitations/{id}/redeem` (public) | Covered: redemption is the use case; signing in is the Supabase SDK. |
| `app/(panel)/panel/keys/new/actions.ts` | Modules granted to a key's owner | `GET /users/{id}/modules` (`users:read`) | Covered. |
| `app/(panel)/panel/keys/[id]/edit/actions.ts` | Edit name, scopes and expiry of a key | `PATCH /api-keys/{id}` | Covered: the action calls the endpoint in process. |
| `app/(panel)/panel/modules/install/actions.ts` | Install a trusted package | `POST /modules/{key}/install` | Covered. |
| `app/(panel)/panel/[module]/settings/demo-actions.ts` | Seed / clear the demo dataset | `POST /demo`, `DELETE /demo` | Covered. |
| `app/(panel)/panel/modules/order.ts` | Reorder the catalogue | `PATCH /modules/order` | Covered. |
| `lib/module-settings-actions.ts` | Write one module setting | `PATCH /modules/{key}/settings` | Covered. |
| `lib/todo-actions.ts` | Delete a pending task as an administrator | **gap** — `DELETE /todo/tasks/{id}` enforces the member rule, not `panelDeleteTask` | Missing admin endpoint. |
| `lib/owe-no-actions.ts` | Administer OweNo groups: create, archive, delete, add/remove member, settle, edit/delete movement | Partial: `POST /oweno/groups` and the member-side movement routes exist; the admin variants have none | **Gap**: `adminCreateGroup`, `adminSetArchived`, `adminDeleteGroup`, `adminAddMember`, `adminRemoveMember`, `adminUpdateMovement` and `adminDeleteMovement` have no endpoint. |
| `lib/owe-no-import-actions.ts` | Splitwise preview, identities and commit | `POST/GET /oweno/groups/{id}/imports*` | Covered. |

**Open gaps.** Two module-admin surfaces have no endpoint: the todo admin delete and the OweNo admin group management. Both already live in the use-case layer (`packages/todo/src/domain/panel.ts`, `packages/owe-no/src/admin.ts`), so nothing has to be extracted. Exposing them is a **module contract** change — new module routes plus the module's `docs/api.md` and, where a scope is added, its manifest — which belongs to the D1 decision and the module tasks (06/07), not to the Core task that produced this audit.

### Currency batch

`PATCH /api/v1/currencies` enables or disables up to **200** currencies in a **single transaction**
(`currencies:write`, one write slot):

```bash
curl -sS -X PATCH "$INSTANCE_URL/api/v1/currencies" \
  -H "Authorization: Bearer $CREDENTIAL" -H 'Content-Type: application/json' \
  -d '{"updates":[{"code":"USD","enabled":false},{"code":"JPY","enabled":false}]}'
```

- `updates` is required, has **1…200** entries, and each `code` may appear only once (duplicates are
  `400 validation_failed`).
- The default currency (`localization.default_currency`) **cannot be disabled**; a batch that tries
  returns `409 currency_is_default` and **applies nothing**.
- An unknown code returns `404 not_found` and also rolls the whole batch back.
- The response has the same shape as `GET /currencies`: `{ "default": "EUR", "currencies": [ … ] }`
  with the final state. Prefer this endpoint over one `PATCH /currencies/{code}` per currency.

Module endpoints and tools live in the module's own documentation, not here (the Core does not duplicate them).

## 10. MCP

The instance exposes its modules to AI agents over the **Model Context Protocol** (MCP): JSON-RPC
2.0 over HTTP, with its own authentication and its own module gate. Authorization is not relaxed: an
API key is worth the same over MCP as over `/api/v1`. Client setup lives in
[`docs/mcp.md`](../mcp.md).

### 10.1 Endpoints and credential

| Endpoint | What it exposes |
|---|---|
| `/mcp` | The **platform** plane: `me`, `list_modules`, `module_tools` and `module_call` — identity, discovery and dispatch, always registered |
| `/mcp/<module_slug>` | That module's **curated** tools (`exposure: default`, `audience: user`), plus `<slug>_list_tools` for discovery |
| `/mcp/admin` | The administration plane. Requires a `027_svc_` key with an administration role; publishes **zero tools** until the administration catalogue exists |

The path segment is the module's **public slug** (`notnow`, `oweno`, `finances`), not its technical
key (`todo`, `owe-no`; for Finances the slug and key are both `finances`). Both endpoints authenticate with an **API key** in `Authorization: Bearer 027_…` — the
same one `/api/v1` uses, issued and revoked with `POST /api/v1/api-keys` — or with an **OAuth 2.1
access token** issued by the instance's authorization server (§10.6). MCP never accepts the panel
session cookie: an agent always presents a key or a token.

A `027_svc_` key is instance administration: it is **not** bounded by `is_public` or
`user_modules` (it represents the instance, exactly as the door treats it on a module route), so it
reaches every active module with every scope that module declares. A delegated key acts as its user
and is narrowed by its own `<module>:read` / `<module>:read_write`. An OAuth token acts as its user
too and is narrowed the same way. Either way the module's `mcp_exposed` ceiling still applies.

### 10.2 Protocol

- `POST` only; the body is a JSON-RPC 2.0 message. `GET`/`DELETE` answer `405` with `Allow: POST`.
- `tools/list` returns the tools visible to that key on that endpoint: `name`, `description`,
  `inputSchema` and read/write `annotations`. On `/mcp` it always returns the four platform tools,
  even when the key reaches no module; `initialize` carries brief instructions for the flow.
- `tools/call` runs a tool with `params.name` and `params.arguments`, validated against the same
  schema as the equivalent REST route. A validation failure is a tool error, not a protocol error.
- `module_tools` returns each tool with `name`, `description`, `kind`, `audience`, `exposure`,
  `scopes` and the `inputSchema` derived from the same zod the tool validates with. `module_call`
  runs one by name through the same gate, schema, outbox and idempotency as a direct `tools/call`,
  and costs **one** rate-limit unit.
- No sessions, resources, prompts or sampling: `tools` is the only primitive. The endpoint is
  stateless, so a retry is a new request and only §10.5 makes it safe.

### 10.3 Module gate

`/mcp/<module_slug>` only publishes a module that is **active**, **exposed** (`mcp_exposed` other
than `none`) and **accessible to the key**. `mcp_exposed = read` hides and blocks the `write`
tools; `read_write` publishes them. `mcp_exposed` is the **ceiling, not the list**: the tools that
exist are the ones in the manifest's `mcp_tools`. A module endpoint publishes only the curated
`exposure: default` tools; `exposure: optional` tools stay out of `tools/list` and are discovered
(and called) through `module_tools` / `module_call`. A tool with `audience: admin` is never served
on `/mcp` or `/mcp/<module>`. Any reason the module is unavailable (unknown, disabled, not exposed,
no access) answers the same `404`; the real reason stays in the server logs. The same uniform `404`
answers `/mcp/admin` to a caller without an administration role.

The catalogue must be complete. A tool the manifest declares without an implementation in the
module's registry is a **broken deploy**: the endpoint answers `500` instead of advertising a
shorter tool list, because an agent cannot tell a missing tool from a tool the instance does not
have.

### 10.4 Errors, limits and maintenance

- Missing, invalid, revoked or expired key: `401` + `WWW-Authenticate`. The challenge names the
  endpoint's protected resource metadata
  (`Bearer resource_metadata="https://<instance>/.well-known/oauth-protected-resource/mcp"`), which
  is how an MCP client discovers where to authorize. The same `401` answers an OAuth token the
  resource refuses (bad signature, wrong `iss`/`aud`, expired, or a regular session token with no
  `client_id`). An unreadable key set is a `500`, never a `401`.
- Module unavailable for any reason, or `/mcp/admin` without an administration role: uniform `404`
  (§10.3).
- **There is no `403`.** A tool whose scopes the key does not hold is never advertised, and calling
  it anyway answers the standard unknown-tool error (`result.isError: true`), never a refusal that
  confirms it exists.
- `instance.maintenance_mode` on: `503` with the door's `maintenance` code. Every MCP request is a
  `POST`, so the whole endpoint is refused while the instance is read-only, reads included — the
  same rule that refuses every unsafe REST method.
- Too many requests: `429` + `Retry-After`. The budget is **`rate_limit.api_key_per_min`** (default
  30), applied **per credential**, never per endpoint or per tool: `/mcp` and every
  `/mcp/<module>` share one bucket, and a JSON-RPC batch is charged one unit per `tools/call` it
  carries (a request with no calls costs the minimum of one). An API key owns its bucket by key id;
  an OAuth token owns one by user, so two clients authorized by the same person share it. The
  accepted body is capped at **1 MiB**, the same as `/api/v1`. It is **not** shared with `/api/v1`:
  the door keys every REST route separately, so there is no per-key REST bucket to share.
- Tool errors travel in `result.isError: true` with the same code catalogue and `request_id` as §4;
  quote that `request_id` in support.
- A successful `write` tool publishes the outbox exactly like a REST write, so a task created over
  MCP notifies and moves widgets immediately.

### 10.5 Idempotency

A `tools/call` that writes accepts an **`Idempotency-Key` header**; clients that cannot set headers
may send `params._meta.idempotency_key` instead. The contract is §7's, with the same
caller-and-endpoint scope:

- The same key with the **same arguments** replays the first answer and runs nothing.
- The same key with **different arguments**, or for another tool, answers `conflict`.
- A retry that arrives while the first call is still running answers `conflict` (`in_flight`);
  after a minute a claim left by a crashed process can be taken over.
- Without a key the write runs again. It is optional, not required: only send it when you may retry.

```bash
curl -sS https://<instance>/mcp/notnow \
  -H "Authorization: Bearer $APPS_API_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: 5f0a1c2e-…" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"notnow_create_task","arguments":{…}}}'
```

### 10.6 OAuth 2.1 (Resource Server)

MCP is a **Resource Server**. The instance's **Authorization Server is Supabase Auth**, the same
service the panel signs users in with: it already publishes `/oauth/authorize`, `/oauth/token`
(authorization code with **PKCE**) and `/oauth/clients/register`. The instance issues no token and
renders no consent screen; it only proves one and accepts it. This is the credential for a
third-party MCP client whose users sign in with their own account: no manual key to copy.

**Discovery.** `GET /.well-known/oauth-protected-resource` publishes the metadata document
(RFC 9728):

```json
{
  "resource": "https://<instance>/mcp",
  "authorization_servers": ["https://<project>.supabase.co/auth/v1"],
  "scopes_supported": ["openid", "email", "profile", "offline_access"],
  "bearer_methods_supported": ["header"]
}
```

RFC 9728 forms the URL by inserting the well-known suffix between the host and the resource path, so
every MCP endpoint has its own document and all of them are built from one shape:

| Resource | Metadata URL |
|---|---|
| `/mcp` | `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp` |
| `/mcp/notnow` | `/.well-known/oauth-protected-resource/mcp/notnow` |
| `/mcp/oweno` | `/.well-known/oauth-protected-resource/mcp/oweno` |
| `/mcp/finances` | `/.well-known/oauth-protected-resource/mcp/finances` |

The root path answers the platform endpoint, which keeps clients that fetch only the host-level
document working. These routes are **public**: a client fetches them before it has any credential.
`/mcp/admin` has no document — it is service-key-only and OAuth never reaches it. An unknown slug
answers `404` instead of inventing a resource.

**Flow.** The client registers itself (`/oauth/clients/register`, or pre-registered by the owner),
sends the user to `/oauth/authorize` with PKCE, and exchanges the code at `/oauth/token`. It then
sends the access token exactly like a key:

```http
Authorization: Bearer <access_token>
```

**What the server verifies.** Signature (the project JWKS, cached per process, or the legacy HS256
secret), `iss`, `aud`, `exp` and `sub`. It also requires the **`client_id`** claim, which Supabase
adds only to a session granted to an OAuth client: a regular panel session JWT is valid but has no
`client_id`, so it is refused against MCP. A token that fails any check answers `401` with the
challenge from §10.4; a key set that cannot be read answers `500`.

MCP verifies the token itself because the REST door cannot: Supabase rejects an OAuth-client token
at `/auth/v1/user` (its own middleware does), so `resolveCaller` never sees one and the token is
accepted with a locally proven signature instead. The API path keeps resolving the session exactly
as before.

**Configuration.** Nothing is required: the issuer is derived from `NEXT_PUBLIC_SUPABASE_URL`
(`…/auth/v1`), the audience defaults to `authenticated` and the JWKS is read from
`<issuer>/.well-known/jwks.json`. Optional overrides exist for a custom domain or a legacy project:
`MCP_OAUTH_ISSUER`, `MCP_OAUTH_AUDIENCE`, `MCP_OAUTH_JWT_SECRET` (HS256 only; omit it on a project
with asymmetric signing keys) and `MCP_PUBLIC_URL` (the public base URL behind a proxy). The
authorization server itself is enabled at Supabase, not here.

**Scopes.** The token's `scope` claim carries only the **OIDC scopes** the authorization server
issues (`openid`, `email`, `profile`, `offline_access`); it is never authority. The module-level
scopes a delegated key carries (`<module>:read`, `<module>:read_write`) are the instance's own
grant: the consent screen writes them to `public.oauth_grants` and the gate reads them on every
request. They are applied verbatim — there is no mapping table — and the module gate applies
unchanged: an unknown scope is ignored, a module whose scope is absent publishes no tools, `read`
hides every write tool, and the instance's `mcp_exposed` ceiling still wins. An OAuth token is
**never** instance administration: `/mcp/admin` keeps requiring a `027_svc_` key.

**Difference from an API key.** A key is created by the instance owner in the panel and identifies
that account; it is meant for the owner's own agents. An OAuth token is granted by a user through
the authorization server, so each user connects their own account and revokes the grant at the
authorization server. Both reach the same modules with the same gate; neither reaches
administration. The API-key path is unchanged.

## 11. OpenAPI

- The **OpenAPI document is generated** from the same schemas that validate requests and responses — it cannot drift from the implementation (delta 2026-10-27 in the API spec). Generation uses zod 4's native `z.toJSONSchema()`; the registry in `packages/core/src/openapi/registry.ts` maps each route handler to its shared schemas and scopes.
- Each instance **serves it** at `GET /api/v1/openapi.json` (no auth needed to read the schema; the API itself still requires credentials).
- A copy is committed to the repository at `docs/api/openapi.json` for review (**297 operations** today); CI fails if it is out of date or if a route handler has no operation (and also if a `route.ts` exports no HTTP method).
- Every operation publishes the credentials it actually accepts: `session` routes list `sessionAuth` and `apiKeyAuth`; `/setup/test-email` and `/maintenance/status` are `sessionAuth` only; `/maintenance/run` is `apiKeyAuth` only.
- A browsable rendering is available in the admin panel at `/docs/api` (Scalar, bundled locally so the CSP needs no CDN; the client/agent/MCP toolbars are disabled).

```bash
# Regenerate the committed review copy after changing the registry.
pnpm --filter @027apps/core openapi:generate

# Verify the document is current and every route has an operation.
pnpm check:openapi
```

The served path and the committed review copy are both `docs/api/openapi.json` (JSON, not YAML: zod 4 emits JSON natively, so no extra serializer is needed).

The generated document is the **normative contract**; the design specs remain the rationale: [`docs/superpowers/specs/2026-10-25-api-v1.md`](../superpowers/specs/2026-10-25-api-v1.md) and the Core surface in [`2026-10-26-core-api.md`](../superpowers/specs/2026-10-26-core-api.md).

---

## Getting help

- Errors are correlated by `request_id`: include it, never paste tokens or personal data.
- Operational issues (instance down, degraded, notifications not arriving): see the debugging guide, [`docs/guia-debugging.md`](../guia-debugging.md).
- Security issues: **do not open a public issue** — see [`SECURITY.md`](../../SECURITY.md).