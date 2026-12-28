#!/usr/bin/env bash
#
# Fails when env/keystore files are tracked in git, or when tracked text
# contains a secret-like value. Prints only file names, never matched content.
#
# Usage: bash scripts/check-secrets.sh [repo-root]
#
# The patterns do not match their own source text (the bracket classes break
# the literal), so the script needs no exclusion and can be scanned safely.
# Synthetic values in tests are built at runtime, never committed.

set -euo pipefail

ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$ROOT"

fail=0

tracked=$(git ls-files | grep -E '(^|/)\.env($|\.)|\.(jks|keystore|p12|pem|key|p8)$|(^|/)google-services\.json$' | grep -vE '\.env(\.[^/]+)?\.example$|(^|/)\.env\.example$' || true)
if [ -n "$tracked" ]; then
  echo "::error::Tracked env/keystore files:"
  echo "$tracked"
  fail=1
fi

# Supabase personal access tokens and sb_secret_ keys, any JWT (anon/service
# keys), non-empty service-role assignments, PEM private key blocks (header +
# payload), 027Apps machine keys (027_svc_/027_usr_) and a hardcoded master key.
# PROVIDER_TOKEN_KEY encrypts the panel-saved Vercel token and VAPID_PRIVATE_KEY
# signs Web Push assertions; same rule.
# SERVICE_ROLE_KEY/SETTINGS_ENCRYPTION_KEY assignments must be a literal value:
# references like `process.env.SUPABASE_SERVICE_ROLE_KEY` contain a dot, which
# the value class excludes, so passing env vars is not flagged.
hits=$(git grep -I -l -i -E -e 'sbp_[A-Za-z0-9]{20,}' \
  -e 'sb_secret_[A-Za-z0-9_-]{20,}' \
  -e '-----BEGIN [A-Z ]*PRIVATE KEY-----[[:space:]]+[A-Za-z0-9+/=]{20,}' \
  -e 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}' \
  -e 'SERVICE_ROLE_KEY[[:space:]]*[=:][[:space:]]*["'"'"']?[A-Za-z0-9_-]{20,}' \
  -e '027_(svc|usr)_[A-Za-z0-9_-]{20,}' \
  -e '027_(inv|mig|join)_[A-Za-z0-9_-]{32,}' \
  -e '(SETTINGS_ENCRYPTION_KEY|PROVIDER_TOKEN_KEY|VAPID_PRIVATE_KEY)[[:space:]]*[=:][[:space:]]*["'"'"']?[A-Za-z0-9+/=_-]{20,}' || true)
if [ -n "$hits" ]; then
  echo "::error::Secret-like values found in:"
  echo "$hits"
  fail=1
fi

if [ "$fail" -ne 0 ]; then
  echo "Remove the files/values from git (see docs/flows/cicd.md). No secret value is printed here."
  exit 1
fi

echo "ok: no tracked env/keystore files or secret-like values"
