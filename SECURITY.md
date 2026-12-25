# Security Policy

027Apps is a **self-hosted** family platform: whoever installs an instance is its operator and owns its data. This document covers **the code in this repository**, not the infrastructure of any particular deployment.

## Reporting a vulnerability

**Do not open a public issue.** Please report privately, using either:

1. **GitHub Security Advisories** — *Security* tab → *Report a vulnerability* (preferred; keeps the report private and lets us coordinate a fix).
2. If that is unavailable, email the maintainer at the address listed on the repository profile.

Please include:

- a short description and **impact** (what an attacker gains),
- **steps to reproduce** (or a proof of concept),
- affected version/commit,
- whether the issue affects **any instance** or only a specific configuration.

**Never include real credentials, tokens, personal data or production data** in a report. Redact them; a `request_id` and a description are usually enough.

## What is in scope

- The application code: `apps/admin` (panel and `/api/v1`), `apps/android`, `packages/*`.
- **The Android APK signature and release artifacts.** A fake APK impersonating the official signature is a valid report.
- The module contract and module runtime installer.
- The CI/CD workflows and release process in this repository.

## What is out of scope

- **Your own instance's infrastructure** (Vercel/Supabase/Firebase configuration, SMTP provider, DNS, hosting account security). Report those to the respective provider.
- **Compromised credentials** of your instance: rotate them (see *If a credential leaks* below) and, if needed, report the underlying code flaw.
- Findings that require **physical access** to an unlocked device, or an already-compromised operator account.
- **Denial of service by volume** against your own instance (use the provider's protections).
- Reports from automated scanners without a reproducible impact.

## What to expect

- **Acknowledgement** within a reasonable time (best effort — this is a small project, not a company with an SLA).
- A **fix** and a coordinated **disclosure** once a patch is available. Please give us a reasonable window before publishing.
- **Credit** in the advisory if you want it.

## If a credential leaks

If a token, API key or secret of **your** instance is exposed:

1. **Revoke it immediately**: instance/delegated API keys from the panel, sessions from the device list, or rotate the secret in the corresponding settings.
2. Rotate the affected **environment variables** (Supabase keys, `SETTINGS_ENCRYPTION_KEY`) and re-deploy. For the master encryption key, follow the double-key rotation described in the *Secrets policy* (`docs/superpowers/specs/2026-10-26-seguridad.md` §4.2) — the operational runbook lives in the infrastructure sprint (in preparation).
3. Review `admin_actions` (mutations, correlated by `request_id`) and the per-key counters in `audit` (unexpected endpoint usage). `audit` is aggregated; only `admin_actions` carries the `request_id`.
4. If data may have been exposed, restore from the latest backup if needed and inform the affected members of your family group.

## Security model, in one line

Every instance is **private** and invite-only; the API is the only door to the data (`/api/v1`); RLS is the second barrier; tokens are opaque and revocable; and secrets are encrypted at rest with a master key held outside the database.

For the full threat model, secrets policy and the per-task OWASP checklist, see [`docs/superpowers/specs/2026-10-26-seguridad.md`](docs/superpowers/specs/2026-10-26-seguridad.md) and [`docs/conventions/security-checklist.md`](docs/conventions/security-checklist.md).

## Security hardening (audit v2, 2026-12-24)

The v2 audit (`security-audit-2026-12-24-v2.md`) is addressed by the following
code changes; a full description of each is in the PR that carries them.

- **Background Google sync** now only claims connections of an active profile
  with current Dates access, and the cron tick returns without work while Dates
  is inactive. The OAuth callback re-checks authorization before exchanging the
  code. Deactivation revokes the Google token and deletes the local connection.
- **MCP OAuth** requires an active (not deactivated) profile on every request,
  before grants are read or any tool dispatches.
- **Android Papers attachments** are namespaced by normalized instance+user, so
  two accounts on a shared phone never read, export or prune each other's scans;
  the unlock session is cleared on logout and instance change, and export only
  ships the current owner's visible documents. The one-time migration moves a
  pre-existing flat-layout store into the new per-account namespace.
- **Physical purge** revokes the Google refresh token and deletes the connection,
  its credentials and OAuth states before the Auth user is removed.
- **Financial import data** (statement bytes and review drafts) is cleared on
  logout/account change and dropped after a 24-hour TTL, on Android and the PWA.
- **Android deep links** are never persisted in plaintext: only `SHA-256(link)`
  plus a timestamp is stored for replay suppression, and the legacy plaintext
  entry is removed on upgrade.
- **Papers pending-removal drain** is scoped to the link owner, so one member
  listing their papers cannot execute or attribute another member's removal.
- **The Vercel protection-bypass token** is compiled into debug builds only;
  release builds force it to an empty string.
- **Invite switch confirmation** names the destination host before the
  destructive sign-out.
- **Dev fixture** `job_log` now has row-level security enabled.
- **Function privileges** (F-11): migration `0055_function_execute_privileges.sql`
  revokes `PUBLIC` `EXECUTE` from existing functions in `public` and module
  schemas, revokes client execution from the optional Supabase dashboard helper
  `public.rls_auto_enable()`, and removes `PUBLIC` from the global default
  privileges of `postgres` and `module_installer` so future functions cannot
  inherit it.
- **First-run setup** (F-11): once an active `super_admin` exists, the public
  `POST /setup/super-admin` answers `already_setup` before touching Supabase
  Auth (no user churn or email oracle). Deployments may set
  `SETUP_BOOTSTRAP_TOKEN`: while open, the wizard and API then require the same
  value in the `x-setup-token` header; leaving it unset keeps the open
  self-hosted first-run flow.
- **Proxy IP identity** (F-11): rate-limit buckets share one helper that
  prefers the platform-owned `x-vercel-forwarded-for` when `VERCEL=1`, while
  self-hosted deployments keep `x-real-ip` first and treat `x-forwarded-for`
  as the last resort.
- **Papers purge (D16 / F-04, option B)**: the pre-purge hook now physically
  deletes the purged user's Papers documents (active and archived), numbers,
  renewals and event links, removes the linked Dates projections through the
  event-link port, and rolls the purge back if that cleanup or the existing
  Google cleanup fails. Other users' papers and shared events are preserved.
  The decision record lives in `docs/security/papers-retention-d16.md`.

Backup copies of purged Papers rows remain until the configured backup
retention expires (`docs/infrastructure.md`); physical deletion does not
rewrite historical dumps. Purging also removes the Google credential and the
Dates Google connection, credentials and OAuth states in the same transaction.

### Deployment follow-ups (F-11)

Read-only checks against staging (`wrigkwhrihawvwiciouy`) and production
(`pmsxqwcvsvtiipgfgwdt`) on 2026-12-25 found no exploitable default function
`EXECUTE` and no self-signup path to a profile. None of these is a vulnerability
on its own; re-run them after promotion:

1. **Function `EXECUTE` ACLs** — staging and production have no application
   function in `public` executable by `PUBLIC` except `core_current_user_id()`
   (security invoker, reads JWT claims only; not exploitable). Staging also
   carries the Supabase dashboard helper `rls_auto_enable()` (security definer
   event-trigger function; it only enables RLS on new `public` tables and has
   no caller-controlled input), which is executable by `PUBLIC`. Migration
   `0055` closes both; production receives it only when the change is promoted
   from staging to `main`.
2. **Bootstrap and signup** — production has `disable_signup=true`; both
   environments allow only email/password (no phone or SAML providers), require
   email confirmation and have `security.jwt_expiry=900`. Staging has signup
   enabled and one auth user without a profile, which cannot open the panel or
   `/api/v1`. The first-run wizard is closed on both
   (`requires_setup=false`); set `SETUP_BOOTSTRAP_TOKEN` on fresh
   internet-facing deployments. Redirect URL allow-list and refresh-token
   rotation were verified on 2026-12-25: rotation is enabled on both
   environments (reuse interval 30 s on staging, 60 s on production); the
   allow-list holds only the project's own origins — staging:
   `staging.027apps.ericrf.com`, `localhost:3003`, `127.0.0.1:3003`,
   `027apps.local` and `https://027apps-git-staging-eric-rf.vercel.app/**`
   (matching its `site_url`); production: `https://027apps.ericrf.com`,
   `https://027apps.ericrf.com/login` and `https://027apps.ericrf.com/**`
   (matching its `site_url`), with no foreign origin or wildcard host.
3. **Proxy IP identity** — Vercel documents that it overwrites
   `x-forwarded-for` and derives `x-real-ip`/`x-vercel-forwarded-for` from the
   connection. The code now prefers `x-vercel-forwarded-for` on Vercel; a
   self-hosted reverse proxy must still own `x-real-ip` and strip incoming
   forwarding headers. No live header-echo test was performed.
4. **Content-Security-Policy** — production responses still enforce
   `script-src 'self' 'unsafe-inline'` and send the nonce policy as
   `Content-Security-Policy-Report-Only`. Moving to enforcement requires
   removing the prerendered shells' inline scripts (which cannot carry a
   per-request nonce); keep report-only telemetry until then, then enforce.
