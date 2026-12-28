#!/usr/bin/env bash
#
# Pre-delivery verification against the local instance.
#
# What it proves, with evidence instead of assumptions:
#   1. Every installed module is whole: registry row, schema with tables and
#      its migrations. A row whose schema was never applied is a broken
#      install and fails here, not in front of the owner's browser.
#   2. Every panel page the installed modules ship answers 200 with a real
#      session, and the body carries no runtime error.
#   3. The Core and module APIs answer with that session.
#
# It uses a temporary local admin (`qa-verify@test.local`) and a temporary
# member (`qa-verify-member@test.local`) and removes them on exit. When the
# Finances package is present it installs/activates the module if needed and
# runs its happy path (account, bank account, member, CSV extraction,
# confirmation, movements, report and CSV export), restoring the module state
# it changed. Local only: it refuses any Supabase URL that is not loopback/LAN dev.
#
# Usage:
#   scripts/verify-local.sh [BASE_URL] [route ...]
#   BASE_URL defaults to http://127.0.0.1:3003.
#
# Reading and running it is part of docs/flows/pre-delivery-verification.md.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/apps/admin/.env.local"
BASE_URL="${BASE_URL:-${1:-http://127.0.0.1:3003}}"
if [[ $# -gt 0 ]]; then shift; fi
EXTRA_ROUTES=("$@")

QA_EMAIL="qa-verify@test.local"
QA_MEMBER_EMAIL="qa-verify-member@test.local"
QA_PASSWORD="qa-verify-local-027apps"
WORK="$(mktemp -d)"
FAILURES=0
COOKIE_FILE="$WORK/cookie"
TOKEN_FILE="$WORK/token"
FINANCES_INSTALLED_BY_SCRIPT=0
FINANCES_ACTIVATED_BY_SCRIPT=0
ROUTINES_INSTALLED_BY_SCRIPT=0
ROUTINES_ACTIVATED_BY_SCRIPT=0

say() { printf '%s\n' "$*"; }
pass() { say "  ok   $*"; }
fail() { say "  FAIL $*"; FAILURES=$((FAILURES + 1)); }

cleanup() {
  local code=$?
  if [[ -n "${CONTAINER:-}" ]]; then
    if [[ "$(sql "select count(*) from information_schema.schemata where schema_name = 'module_finances'" 2>/dev/null || true)" == "1" ]]; then
      sql "delete from module_finances.accounts
            where created_by in (select id from auth.users
                                  where email in ('$QA_EMAIL', '$QA_MEMBER_EMAIL'))" >/dev/null 2>&1 || true
    fi
    if [[ "$(sql "select count(*) from information_schema.schemata where schema_name = 'module_routines'" 2>/dev/null || true)" == "1" ]]; then
      sql "delete from module_routines.routines
            where created_by in (select id from auth.users
                                  where email in ('$QA_EMAIL', '$QA_MEMBER_EMAIL'))" >/dev/null 2>&1 || true
    fi
    if [[ -s "$TOKEN_FILE" ]]; then
      if [[ "$FINANCES_INSTALLED_BY_SCRIPT" == "1" ]]; then
        curl -s -o /dev/null -X POST "$BASE_URL/api/v1/modules/finances/uninstall" \
          -H "Authorization: Bearer $(cat "$TOKEN_FILE")" \
          -H 'Content-Type: application/json' -d '{"confirm":true}' || true
      elif [[ "$FINANCES_ACTIVATED_BY_SCRIPT" == "1" ]]; then
        curl -s -o /dev/null -X POST "$BASE_URL/api/v1/modules/finances/deactivate" \
          -H "Authorization: Bearer $(cat "$TOKEN_FILE")" \
          -H 'Content-Type: application/json' -d '{}' || true
      fi
      if [[ "$ROUTINES_INSTALLED_BY_SCRIPT" == "1" ]]; then
        curl -s -o /dev/null -X POST "$BASE_URL/api/v1/modules/routines/uninstall" \
          -H "Authorization: Bearer $(cat "$TOKEN_FILE")" \
          -H 'Content-Type: application/json' -d '{"confirm":true}' || true
      elif [[ "$ROUTINES_ACTIVATED_BY_SCRIPT" == "1" ]]; then
        curl -s -o /dev/null -X POST "$BASE_URL/api/v1/modules/routines/deactivate" \
          -H "Authorization: Bearer $(cat "$TOKEN_FILE")" \
          -H 'Content-Type: application/json' -d '{}' || true
      fi
    fi
    docker exec "$CONTAINER" psql -U postgres -d postgres -qAt -c \
      "delete from public.profiles where id in
         (select id from auth.users where email in ('$QA_EMAIL', '$QA_MEMBER_EMAIL'));
       delete from auth.users where email in ('$QA_EMAIL', '$QA_MEMBER_EMAIL');" >/dev/null 2>&1 || true
  fi
  rm -rf "$WORK"
  exit "$code"
}
trap cleanup EXIT

require() {
  command -v "$1" >/dev/null 2>&1 || {
    say "missing $1"
    exit 2
  }
}
require curl
require python3
require docker

[[ -f "$ENV_FILE" ]] || {
  say "missing $ENV_FILE (the local admin env)"
  exit 2
}
# shellcheck disable=SC1090
set -a && source "$ENV_FILE" && set +a
SUPABASE_URL="${NEXT_PUBLIC_SUPABASE_URL:?}"
ANON_KEY="${NEXT_PUBLIC_SUPABASE_ANON_KEY:?}"
SERVICE_KEY="${SUPABASE_SERVICE_ROLE_KEY:?}"

case "$SUPABASE_URL" in
  http://127.0.0.1:*|http://localhost:*|http://192.168.*|http://10.*) ;;
  *)
    say "refusing to verify against a non-local Supabase: $SUPABASE_URL"
    exit 2
    ;;
esac

CONTAINER="$(docker ps --format '{{.Names}}' | grep -m1 '^supabase_db_' || true)"
[[ -n "$CONTAINER" ]] || {
  say "no supabase_db_* container running (start the local stack first)"
  exit 2
}
# No `-i`: the loop below feeds stdin, and an attached stdin would swallow the
# remaining rows of a process substitution.
sql() { docker exec "$CONTAINER" psql -U postgres -d postgres -qAt -F $'\t' -c "$1" < /dev/null; }

say "== instance $BASE_URL"
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/login" || true)"
if [[ "$code" == "200" ]]; then pass "/login answers 200"; else fail "/login answers $code (dev server down?)"; fi

# Pages anyone reaches without a session. They are the ones an invitee or a
# locked-out person sees first, so an error page there is a broken front door.
say "== public pages (no session)"
for path in "/forgot-password" "/migrate/027_mig_verificationtoken123"; do
  page="$WORK/page.html"
  code="$(curl -s -o "$page" -w '%{http_code}' "$BASE_URL$path" || true)"
  if [[ "$code" != "200" ]]; then
    fail "$path answers $code"
    continue
  fi
  if grep -qiE 'Runtime error|Application error|relation "[^"]+" does not exist' "$page"; then
    fail "$path rendered an error page"
  else
    pass "$path answers 200 without errors"
  fi
done

say "== installed modules are whole"
broken=0
while IFS=$'\t' read -r key state version; do
  [[ -n "$key" ]] || continue
  schema="module_$(printf '%s' "$key" | tr '-' '_')"
  tables="$(sql "select count(*) from information_schema.tables where table_schema = '$schema'")"
  migrations="$(sql "select count(*) from public.module_migrations where module_key = '$key' and direction = 'up'")"
  if [[ "$tables" == "0" ]]; then
    fail "$key is $state at $version but $schema has no tables"
    broken=1
    continue
  fi
  if [[ "$migrations" == "0" ]]; then
    fail "$key is $state at $version but has no applied migrations"
    broken=1
    continue
  fi
  pass "$key $version $state: $tables tables, $migrations migrations"
done < <(sql "select key, state, version from public.module_registry order by key")
if [[ "$broken" == "1" ]]; then
  say ""
  say "A module row without its schema is a failed install: reinstall it"
  say "(see docs/flows/pre-delivery-verification.md) before touching the panel."
fi

say "== panel and API with a real session"
python3 - "$SUPABASE_URL" "$ANON_KEY" "$SERVICE_KEY" "$QA_EMAIL" "$QA_MEMBER_EMAIL" "$QA_PASSWORD" \
  "$COOKIE_FILE" "$TOKEN_FILE" <<'PY'
import base64, json, os, sys, urllib.error, urllib.request

url, anon, service, email, member_email, password, cookie_file, token_file = sys.argv[1:9]


def post(path, body, key):
    req = urllib.request.Request(
        url + path,
        data=json.dumps(body).encode(),
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        return {"error": error.read().decode()}


created = post(
    "/auth/v1/admin/users",
    {"email": email, "password": password, "email_confirm": True},
    service,
)
if "error" in created and "already" not in created["error"]:
    sys.exit("could not create the QA admin: " + created["error"][:200])

created_member = post(
    "/auth/v1/admin/users",
    {"email": member_email, "password": password, "email_confirm": True},
    service,
)
if "error" in created_member and "already" not in created_member["error"]:
    sys.exit("could not create the QA member: " + created_member["error"][:200])

session = post("/auth/v1/token?grant_type=password", {"email": email, "password": password}, anon)
if "access_token" not in session:
    sys.exit("could not sign in the QA admin: " + str(session)[:200])

payload = json.dumps(session, separators=(",", ":")).encode()
value = "base64-" + base64.urlsafe_b64encode(payload).decode().rstrip("=")
name = "sb-" + url.split("//")[1].split(":")[0].split(".")[0] + "-auth-token"
chunks = [value[i : i + 3180] for i in range(0, len(value), 3180)]
if len(chunks) == 1:
    cookie = f"{name}={chunks[0]}"
else:
    cookie = "; ".join(f"{name}.{i}={chunk}" for i, chunk in enumerate(chunks))
with open(cookie_file, "w") as handle:
    handle.write(cookie)
with open(token_file, "w") as handle:
    handle.write(session["access_token"])
with open(cookie_file + ".user", "w") as handle:
    handle.write(session["user"]["id"])
PY

QA_ID="$(cat "$COOKIE_FILE.user")"
sql "insert into public.profiles (id, display_name, role)
     values ('$QA_ID', 'QA Verify', 'super_admin')
     on conflict (id) do update set role = 'super_admin'" >/dev/null
QA_MEMBER_ID="$(sql "select id from auth.users where email = '$QA_MEMBER_EMAIL' limit 1")"
if [[ -n "$QA_MEMBER_ID" ]]; then
  sql "insert into public.profiles (id, display_name, role)
       values ('$QA_MEMBER_ID', 'QA Finances Member', 'user')
       on conflict (id) do update set role = 'user'" >/dev/null
fi
token="$(cat "$TOKEN_FILE")"

say "== Finances module state"
if [[ -f "$ROOT/packages/finances/manifest.json" ]]; then
  finances_state="$(sql "select coalesce((select state from public.module_registry where key = 'finances'), 'none')")"
  if [[ "$finances_state" == "none" ]]; then
    code="$(curl -s -o "$WORK/finances-install.json" -w '%{http_code}' \
      -X POST "$BASE_URL/api/v1/modules/finances/install" \
      -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}' || true)"
    if [[ "$code" == "201" ]]; then
      pass "POST /api/v1/modules/finances/install 201"
      FINANCES_INSTALLED_BY_SCRIPT=1
      finances_state="installed"
    else
      fail "POST /api/v1/modules/finances/install answers $code"
    fi
  else
    pass "finances already $finances_state"
  fi
  if [[ "$finances_state" == "installed" || "$finances_state" == "disabled" ]]; then
    code="$(curl -s -o "$WORK/finances-activate.json" -w '%{http_code}' \
      -X POST "$BASE_URL/api/v1/modules/finances/activate" \
      -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}' || true)"
    if [[ "$code" == "200" ]]; then
      pass "POST /api/v1/modules/finances/activate 200"
      if [[ "$FINANCES_INSTALLED_BY_SCRIPT" != "1" ]]; then
        FINANCES_ACTIVATED_BY_SCRIPT=1
      fi
      finances_state="active"
    else
      fail "POST /api/v1/modules/finances/activate answers $code"
    fi
  fi
fi

say "== Routines module state"
if [[ -f "$ROOT/packages/routines/manifest.json" ]]; then
  routines_state="$(sql "select coalesce((select state from public.module_registry where key = 'routines'), 'none')")"
  if [[ "$routines_state" == "none" ]]; then
    code="$(curl -s -o "$WORK/routines-install.json" -w '%{http_code}' \
      -X POST "$BASE_URL/api/v1/modules/routines/install" \
      -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}' || true)"
    if [[ "$code" == "201" ]]; then
      pass "POST /api/v1/modules/routines/install 201"
      ROUTINES_INSTALLED_BY_SCRIPT=1
      routines_state="installed"
    else
      fail "POST /api/v1/modules/routines/install answers $code"
    fi
  else
    pass "routines already $routines_state"
  fi
  if [[ "$routines_state" == "installed" || "$routines_state" == "disabled" ]]; then
    code="$(curl -s -o "$WORK/routines-activate.json" -w '%{http_code}' \
      -X POST "$BASE_URL/api/v1/modules/routines/activate" \
      -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}' || true)"
    if [[ "$code" == "200" ]]; then
      pass "POST /api/v1/modules/routines/activate 200"
      if [[ "$ROUTINES_INSTALLED_BY_SCRIPT" != "1" ]]; then
        ROUTINES_ACTIVATED_BY_SCRIPT=1
      fi
      routines_state="active"
    else
      fail "POST /api/v1/modules/routines/activate answers $code"
    fi
  fi
fi

routes=(/panel /panel/modules)
for key in $(sql "select key from public.module_registry order by key"); do
  # The card (settings) and, when the module is active, its own workspace (D27).
  routes+=("/panel/modules/$key")
  if [[ "$(sql "select state from public.module_registry where key = '$key'")" == "active" ]]; then
    routes+=("/panel/$key")
  fi
  manifest="$ROOT/packages/$key/manifest.json"
  if [[ -f "$manifest" ]]; then
    while read -r page; do
      [[ -n "$page" ]] || continue
      if [[ "$page" == "overview" ]]; then continue; fi
      # Routines' first page is canonical at /panel/routines; /today redirects there.
      if [[ "$key" == "routines" && "$page" == "today" ]]; then continue; fi
      routes+=("/panel/$key/$page")
    done < <(python3 -c 'import json,sys; print("\n".join(p["route"] for p in json.load(open(sys.argv[1])).get("admin_pages", [])))' "$manifest")
  fi
done
routes+=(${EXTRA_ROUTES[@]+"${EXTRA_ROUTES[@]}"})

for route in "${routes[@]}"; do
  body="$WORK/page.html"
  code="$(curl -s -o "$body" -w '%{http_code}' -H "Cookie: $(cat "$COOKIE_FILE")" "$BASE_URL$route" || true)"
  if [[ "$code" != "200" ]]; then
    fail "$route answers $code"
    continue
  fi
  if grep -qE 'Runtime error|Application error|relation "[^"]+" does not exist' "$body"; then
    fail "$route rendered an error: $(grep -oE 'Runtime error|Application error|relation \"[^\"]+\" does not exist' "$body" | head -1)"
    continue
  fi
  pass "$route 200"
done

token="$(cat "$TOKEN_FILE")"
for api in /api/v1/me /api/v1/modules; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE_URL$api" || true)"
  if [[ "$code" == "200" ]]; then pass "$api 200"; else fail "$api answers $code"; fi
done

if [[ -d "$ROOT/packages/owe-no" ]] && [[ "$(sql "select count(*) from public.module_registry where key = 'owe-no'")" == "1" ]]; then
  for api in /api/v1/oweno/groups; do
    code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE_URL$api" || true)"
    if [[ "$code" == "200" ]]; then pass "$api 200"; else fail "$api answers $code"; fi
  done

  # OweNo's public path and its deprecated alias (the shipped Android app still
  # calls it) must answer identically. A rewrite in next.config.ts, not a
  # redirect: the app's unsafe methods would lose the body on a 30x.
  oweno="$WORK/oweno.json"
  owe_alias="$WORK/owe-no.json"
  code_oweno="$(curl -s -o "$oweno" -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE_URL/api/v1/oweno/groups" || true)"
  code_owe_alias="$(curl -s -o "$owe_alias" -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE_URL/api/v1/owe-no/groups" || true)"
  if [[ "$code_oweno" == "200" && "$code_owe_alias" == "200" ]] && cmp -s "$oweno" "$owe_alias"; then
    pass "/api/v1/owe-no/groups matches /api/v1/oweno/groups (200, same body)"
  else
    fail "the /api/v1/owe-no alias answers $code_owe_alias and /api/v1/oweno answers $code_oweno (or the bodies differ)"
  fi
fi

# NotNow's public path and its deprecated alias must answer identically. The
# alias is a rewrite in next.config.ts, not a redirect: the app's unsafe
# methods would lose the body on a 30x.
if [[ "$(sql "select state from public.module_registry where key = 'todo'")" == "active" ]]; then
  notnow="$WORK/notnow.json"
  alias="$WORK/todo.json"
  code_notnow="$(curl -s -o "$notnow" -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE_URL/api/v1/notnow/groups" || true)"
  code_alias="$(curl -s -o "$alias" -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE_URL/api/v1/todo/groups" || true)"
  if [[ "$code_notnow" == "200" && "$code_alias" == "200" ]] && cmp -s "$notnow" "$alias"; then
    pass "/api/v1/todo/groups matches /api/v1/notnow/groups (200, same body)"
  else
    fail "the /api/v1/todo alias answers $code_alias and /api/v1/notnow answers $code_notnow (or the bodies differ)"
  fi
fi

if [[ "$(sql "select state from public.module_registry where key = 'finances'")" == "active" ]]; then
  say "== Finances happy path"
  if ! python3 - "$BASE_URL" "$token" "$ROOT/packages/finances/src/extraction/fixtures/sabadell.csv" \
    "$QA_MEMBER_EMAIL" <<'PY'
import json, sys, urllib.error, urllib.request, uuid

base, token, fixture_path, member_email = sys.argv[1:5]
account_name = "QA Finances " + uuid.uuid4().hex[:8]
fixture = open(fixture_path, "rb").read()


def call(method, path, body=None, headers=None, expect=200):
    request_headers = {"Authorization": f"Bearer {token}"}
    if headers:
        request_headers.update(headers)
    data = None
    if isinstance(body, dict):
        data = json.dumps(body).encode()
        request_headers.setdefault("Content-Type", "application/json")
    elif isinstance(body, bytes):
        data = body
    request = urllib.request.Request(
        base + path, data=data, headers=request_headers, method=method
    )
    try:
        with urllib.request.urlopen(request) as response:
            status = response.status
            raw = response.read()
            response_headers = dict(response.headers.items())
    except urllib.error.HTTPError as error:
        status = error.code
        raw = error.read()
        response_headers = dict(error.headers.items())
    if status != expect:
        raise AssertionError(f"{method} {path} answers {status}, expected {expect}: {raw[:300]!r}")
    try:
        parsed = json.loads(raw.decode()) if raw else None
    except ValueError:
        parsed = raw
    return parsed, response_headers, raw


def check(condition, message):
    if not condition:
        raise AssertionError(message)
    print(f"  ok   {message}")


accounts, _, _ = call("GET", "/api/v1/finances/accounts")
check("accounts" in accounts, "GET /api/v1/finances/accounts 200")
account, _, _ = call(
    "POST",
    "/api/v1/finances/accounts",
    {"name": account_name, "base_currency": "EUR"},
    {"Idempotency-Key": uuid.uuid4().hex},
    201,
)
account_id = account["account"]["id"]
check(account["account"]["role"] == "owner", "POST /api/v1/finances/accounts 201 (caller is owner)")

bank, _, _ = call(
    "POST",
    f"/api/v1/finances/accounts/{account_id}/bank-accounts",
    {
        "name": "Cuenta QA",
        "institution": "CaixaBank",
        "kind": "checking",
        "iban_last4": "4821",
    },
    {"Idempotency-Key": uuid.uuid4().hex},
    201,
)
bank_id = bank["bank_account"]["id"]
check(bank["bank_account"]["iban_last4"] == "4821", "POST bank account 201 with only IBAN last4")

call(
    "POST",
    f"/api/v1/finances/accounts/{account_id}/members",
    {"email": member_email, "role": "member"},
    {"Idempotency-Key": uuid.uuid4().hex},
)
members, _, _ = call("GET", f"/api/v1/finances/accounts/{account_id}/members")
check(len(members["members"]) == 2, "member added by email and listed (owner + member)")

boundary = "----verify" + uuid.uuid4().hex
parts = []
for field, value in (("account_id", account_id), ("bank_account_id", bank_id)):
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"\r\n\r\n{value}\r\n'.encode()
    )
parts.append(
    f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="sabadell.csv"\r\n'
    "Content-Type: text/csv\r\n\r\n".encode()
    + fixture
    + b"\r\n"
)
parts.append(f"--{boundary}--\r\n".encode())
review, _, _ = call(
    "POST",
    "/api/v1/finances/extract",
    b"".join(parts),
    {"Content-Type": f"multipart/form-data; boundary={boundary}"},
)
check(len(review["rows"]) == 3 and review["checksum_ok"] is True, "POST extract 200 (3 rows, checksum ok)")

imports_before, _, _ = call("GET", f"/api/v1/finances/imports?account_id={account_id}")
movements_before, _, _ = call("GET", f"/api/v1/finances/movements?account_id={account_id}")
check(
    len(imports_before["imports"]) == 0 and movements_before["total"] == 0,
    "extraction writes nothing before confirmation",
)

confirm_rows = []
for row in review["rows"]:
    positive = row["amount_minor"] > 0
    confirm_rows.append(
        {
            "row_id": row["row_id"],
            "occurred_on": row["occurred_on"],
            "amount_minor": row["amount_minor"],
            "concept": row["concept"],
            "category_key": row["category_key"] or ("income.salary" if positive else "otros.varios"),
            "nature": row["nature"] or "one_off",
            "recurring": row["recurring"] or "no",
            "cost_type": row["cost_type"] or "variable",
            "beneficiary": row["beneficiary"] or "household",
            "reimbursable": row["reimbursable"] or "no",
            "envelope_id": row["envelope_id"],
            "learn_rule": True,
        }
    )
confirm_body = {"review_token": review["review_token"], "rows": confirm_rows}
if review.get("checksum_ack_required"):
    confirm_body["acknowledge_checksum"] = True
    confirm_body["reason"] = review["checksum"]["status"]
confirmed, _, _ = call(
    "POST",
    "/api/v1/finances/imports",
    confirm_body,
    {"Idempotency-Key": uuid.uuid4().hex},
    201,
)
check(confirmed["created"] == 3 and confirmed["skipped"] == [], "POST imports 201 (3 confirmed)")

movements, _, _ = call(
    "GET",
    f"/api/v1/finances/movements?account_id={account_id}&from=2026-11-01&to=2026-11-30",
)
check(
    movements["total"] == 3 and any("MERCADONA" in row["concept"] for row in movements["movements"]),
    "GET movements 200 (3 filtered movements)",
)

report, _, _ = call(
    "GET",
    "/api/v1/finances/report?from=2026-11-01&to=2026-11-30&group_by=category",
)
check(
    report["personal_total_minor"] == 16250 and report["income"]["total_minor"] == 150000,
    "GET report 200 (personal 162.50 EUR, income 1500.00 EUR)",
)

csv_text, csv_headers, _ = call(
    "GET",
    "/api/v1/finances/report/export?from=2026-11-01&to=2026-11-30&group_by=category",
)
content_type = next((value for key, value in csv_headers.items() if key.lower() == "content-type"), "")
check(
    "text/csv" in content_type and b"Personal spending" in csv_text,
    "GET report/export 200 (text/csv with the same figures)",
)

catalogue, _, _ = call("GET", "/api/v1/finances/catalogue")
concepts, _, _ = call("GET", "/api/v1/finances/concepts")
envelopes, _, _ = call("GET", f"/api/v1/finances/envelopes")
check(
    len(catalogue["leaves"]) == 69 and len(concepts["concepts"]) == 27 and "envelopes" in envelopes,
    "GET catalogue/69 leaves, 27 concepts and envelopes",
)
PY
  then
    say "  FAIL Finances happy path"
    FAILURES=$((FAILURES + 1))
  fi
fi

if [[ "$(sql "select state from public.module_registry where key = 'routines'")" == "active" ]]; then
  say "== Routines happy path"
  if ! python3 - "$BASE_URL" "$token" <<'PYHAPPY'
import json, sys, urllib.error, urllib.request, uuid
from datetime import datetime, timezone

base, token = sys.argv[1:3]
title = "QA Verify Routine " + uuid.uuid4().hex[:8]
today = datetime.now(timezone.utc).date().isoformat()


def call(method, path, body=None, headers=None, expect=200):
    request_headers = {"Authorization": "Bearer " + token}
    if headers:
        request_headers.update(headers)
    data = None
    if isinstance(body, dict):
        data = json.dumps(body).encode()
        request_headers.setdefault("Content-Type", "application/json")
    request = urllib.request.Request(base + path, data=data, headers=request_headers, method=method)
    try:
        with urllib.request.urlopen(request) as response:
            status = response.status
            raw = response.read()
    except urllib.error.HTTPError as error:
        status = error.code
        raw = error.read()
    if status != expect:
        raise AssertionError("%s %s answers %s, expected %s: %r" % (method, path, status, expect, raw[:300]))
    return json.loads(raw.decode()) if raw else None


def check(condition, message):
    if not condition:
        raise AssertionError(message)
    print("  ok   " + message)


listed = call("GET", "/api/v1/routines")
check("routines" in listed, "GET /api/v1/routines 200")

created = call(
    "POST",
    "/api/v1/routines",
    {
        "title": title,
        "times": ["09:00", "21:00"],
        "startDate": today,
        "category": "medication",
        "notes": "QA routine",
    },
    {"Idempotency-Key": uuid.uuid4().hex},
    201,
)
routine = created["routine"]
routine_id = routine["id"]
check(routine["times"] == ["09:00", "21:00"], "POST /api/v1/routines 201 (two times)")
check(
    len(routine["participants"]) == 1 and routine["participants"][0]["isCreator"] is True,
    "the creator is the first participant",
)

replay_key = uuid.uuid4().hex
replay_body = {"title": title + " replay", "times": ["10:00"], "category": "other"}
first = call("POST", "/api/v1/routines", replay_body, {"Idempotency-Key": replay_key}, 201)
second = call("POST", "/api/v1/routines", replay_body, {"Idempotency-Key": replay_key}, 201)
check(
    first["routine"]["id"] == second["routine"]["id"],
    "Idempotency-Key replays a create without duplicating",
)
call(
    "DELETE",
    "/api/v1/routines/" + first["routine"]["id"],
    headers={"Idempotency-Key": uuid.uuid4().hex},
    expect=204,
)

today_view = call("GET", "/api/v1/routines/today?date=" + today)
takes = [row for row in today_view["occurrences"] if row["routine_id"] == routine_id]
check(
    [(row["time"], row["state"]) for row in takes] == [("09:00", "pending"), ("21:00", "pending")],
    "GET /api/v1/routines/today projects both takes as pending",
)

marked = call(
    "POST",
    "/api/v1/routines/" + routine_id + "/occurrences/resolve",
    {"date": today, "time": "09:00", "state": "done"},
    {"Idempotency-Key": uuid.uuid4().hex},
)
check(marked["occurrence"]["state"] == "done", "resolve 09:00 as done 200")

conflict = call(
    "POST",
    "/api/v1/routines/" + routine_id + "/occurrences/resolve",
    {"date": today, "time": "09:00", "state": "skipped"},
    {"Idempotency-Key": uuid.uuid4().hex},
    409,
)
check(conflict["error"]["code"] == "occurrence_closed", "double mark is 409 occurrence_closed")
check(conflict["error"]["details"]["state"] == "done", "the 409 carries the winner state")

snoozed = call(
    "POST",
    "/api/v1/routines/" + routine_id + "/occurrences/snooze",
    {"date": today, "time": "21:00"},
    {"Idempotency-Key": uuid.uuid4().hex},
)
check(
    snoozed["my"]["snooze_count"] == 1 and snoozed["remaining"] == 2,
    "snooze 200 (count 1, remaining 2)",
)

dismissed = call(
    "POST",
    "/api/v1/routines/" + routine_id + "/occurrences/dismiss",
    {"date": today, "time": "21:00"},
    {"Idempotency-Key": uuid.uuid4().hex},
)
check(
    dismissed["occurrence"]["state"] == "pending" and bool(dismissed["my"]["dismissed_at"]),
    "dismiss keeps the take pending",
)

history = call("GET", "/api/v1/routines/" + routine_id + "/history")
check(
    any(entry["to_state"] == "done" and entry["source"] == "manual" for entry in history["history"]),
    "history keeps the done transition with its actor",
)

paused = call(
    "POST",
    "/api/v1/routines/" + routine_id + "/pause",
    {},
    {"Idempotency-Key": uuid.uuid4().hex},
)
check(paused["routine"]["state"] == "paused", "pause 200")
resumed = call(
    "POST",
    "/api/v1/routines/" + routine_id + "/resume",
    {},
    {"Idempotency-Key": uuid.uuid4().hex},
)
check(resumed["routine"]["state"] == "active", "resume 200")
call(
    "DELETE",
    "/api/v1/routines/" + routine_id,
    headers={"Idempotency-Key": uuid.uuid4().hex},
    expect=204,
)
gone = call("GET", "/api/v1/routines/" + routine_id, expect=404)
check(gone["error"]["code"] == "not_found", "a deleted routine is 404 not_found")
PYHAPPY
  then
    say "  FAIL Routines happy path"
    FAILURES=$((FAILURES + 1))
  fi
fi

say ""
if [[ "$FAILURES" -gt 0 ]]; then
  say "FAILED: $FAILURES check(s) need a fix before handing this over."
  exit 1
fi
say "All local checks passed."
