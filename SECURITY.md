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

The Papers owner-only retention decision (F-04) is unchanged: purging a user
leaves `papers`, renewal and `paper_numbers` rows orphaned by design (D16), with
`owner_id` nulled and no RLS read path. The pre-purge hook removes the Google
credential; Papers PII retention is an explicit, documented privacy choice that
the operator should reflect in any backup-retention policy.

### Deployment follow-ups (F-11)

These are not code vulnerabilities; the named fact must be verified on each
deployment and corrected there if needed:

1. **Function `EXECUTE` ACLs** — confirm `pg_default_acl`/`pg_proc.proacl` do not
   leave `EXECUTE` granted to `PUBLIC` for future public functions; migration
   `0019` revokes it only from `anon, authenticated`.
2. **Bootstrap/signup** — verify production Auth settings so the first-run
   `/setup/super-admin` is protected until owner setup completes, and confirm
   self-signup does not create usable profiles.
3. **Proxy IP identity** — rate limiting trusts `x-real-ip` first; verify the
   edge strips client-supplied forwarded headers, or use the platform-owned
   header first.
4. **Content-Security-Policy** — production still allows `script-src 'unsafe-inline'`;
   the nonce policy is report-only. Move prerendered shells to a nonce-compatible
   design before removing `unsafe-inline`.

None of these requires a code change to the repository, and none is a
vulnerability on its own; they are operational checks.
