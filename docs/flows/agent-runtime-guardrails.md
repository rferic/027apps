# Guardrails de runtime del agente (lo que no vive en el repo)

Los guardrails **del repositorio** ya son mecánicos y se aplican solos: hooks de git
(`.githooks/pre-commit`, `.githooks/pre-push`), guards de CI (`scripts/check-secrets.sh`,
`scripts/check-destructive-db.sh`, `scripts/check-ai-docs.mjs`, `scripts/check-traceability.mjs`,
`scripts/check-docs-links.mjs`, `scripts/validation-plan.mjs`, `scripts/__tests__/*.test.mjs`),
verificación previa (`scripts/verify-local.sh`) y los rulesets de GitHub (protegen `main`,
`staging` y tags `v*`).

Lo siguiente **no se puede imponer desde el repo** (son permisos o sandbox del runtime del agente y
de la configuración personal de GitHub/Supabase). No se simula con documentación: es una propuesta
concreta con paths y comandos exactos para que la aplique el propietario. Mientras no se aplique,
la red de seguridad es la de CI, los hooks y las protecciones de GitHub.

## 1. Permisos preventivos de OpenCode (recomendado)

El runtime OpenCode lee `permission.bash`, `permission.edit` y `permission.read` de
`~/.config/opencode/opencode.json`. La configuración actual ya deniega leer/editar `.env*`,
`.pem`, `.key`, keystores y `git push --force` / `git reset --hard`. Faltan las acciones concretas
de este repo: pushes directos a `main`/`staging`, mutaciones de rulesets/secretos por `gh`, tags y
operaciones de Supabase contra remoto.

**Path exacto:** `~/.config/opencode/opencode.json` (configuración global del propietario; no está
en el repo a propósito).

**Cómo aplicarlo (haz copia antes):**

```bash
cp ~/.config/opencode/opencode.json ~/.config/opencode/opencode.json.bak-2026-12-28
node - <<'NODE'
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const file = path.join(os.homedir(), ".config/opencode/opencode.json");
const config = JSON.parse(fs.readFileSync(file, "utf8"));
config.permission ??= {};
config.permission.bash = {
  ...(config.permission.bash ?? {}),
  // Never push directly to the long-lived branches: they change only via PRs.
  "git push * main": "deny",
  "git push * main *": "deny",
  "git push * staging": "deny",
  "git push * staging *": "deny",
  "git push * HEAD:main*": "deny",
  "git push * HEAD:staging*": "deny",
  // Tags/releases publish binaries: owner's explicit order only.
  "git tag *": "ask",
  "git push origin v*": "deny",
  // GitHub admin mutations (rulesets, secrets, variables) are owner-only.
  "gh api -X PUT *": "ask",
  "gh api -X PATCH *": "ask",
  "gh api -X DELETE *": "deny",
  "gh api *--method PUT*": "ask",
  "gh api *--method DELETE*": "deny",
  "gh api *rulesets*": "ask",
  "gh secret *": "deny",
  "gh variable *": "deny",
  "gh pr merge * --admin*": "deny",
  "gh pr merge * main*": "ask",
  "gh pr merge * --merge*": "ask",
  "gh release create*": "ask",
  // Supabase: local resets are allowed, anything remote is blocked/asked.
  "supabase db reset --remote*": "deny",
  "supabase db reset * --remote*": "deny",
  "supabase db reset * --linked*": "deny",
  "supabase db reset * --db-url*": "deny",
  "supabase db push*": "ask",
  "supabase link*": "ask",
  "supabase migration up*--db-url*": "deny",
};
fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
NODE
node -e 'JSON.parse(require("node:fs").readFileSync(process.env.HOME + "/.config/opencode/opencode.json","utf8")); console.log("opencode.json OK")'
```

Reinicia las sesiones de OpenCode después de guardar. Si usas **Claude Code**, el equivalente vive
en `~/.claude/settings.json` (`permissions.deny` con patrones `Bash(git push * main*)`, etc.);
los hooks de `.githooks/` y el CI protegen igual a cualquier cliente porque viven en git.

## 2. Sandbox de credenciales (recomendado)

Los agentes no deben tener en el entorno credenciales de producción ni tokens de administración de
Supabase:

- `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` y `SUPABASE_PROJECT_REF` viven solo en los
  Environments de GitHub (`staging`, `production`) y los usa `migrations.yml`; nunca en un shell de
  agente ni en `~/.supabase/access-token`.
- El keystore y `google-services.json` viven en GitHub Secrets / gestor de contraseñas, nunca en el
  checkout ni en el entorno del agente.
- Comprobación en la máquina del propietario (debe salir vacío o "no existe"):

```bash
env | grep -E 'SUPABASE_ACCESS_TOKEN|SUPABASE_DB_PASSWORD|ANDROID_KEYSTORE|GOOGLE_CLIENT_SECRET|PROVIDER_TOKEN_KEY' || echo "entorno limpio"
ls -la ~/.supabase/access-token 2>/dev/null || echo "sin token de Supabase en la home"
```

Si `~/.supabase/access-token` existe, muévelo al gestor de contraseñas y cierra sesión (`supabase
logout`) antes de lanzar agentes; `migrations.yml` no lo necesita (usa el secret del Environment).

## 3. Hooks de git (se instalan una vez por checkout)

Están en el repo; no se activan solos para no tocar la configuración git del propietario sin su
orden. Instalación por checkout (los worktrees comparten la configuración del repo, así que basta
una vez por clon):

```bash
pnpm hooks:install
# equivalente: bash scripts/install-git-hooks.sh  (git config core.hooksPath .githooks)
```

Comprobación:

```bash
git config --get core.hooksPath   # -> .githooks
```

## 4. Qué queda cubierto por el repo (no requiere acción)

| Riesgo | Guardrail del repo | Dónde |
|---|---|---|
| Secreto o keystore versionado | `scripts/check-secrets.sh` (job `guard-secrets`) + `pnpm check:secrets` + test negativo | `.github/workflows/ci.yml`, `scripts/__tests__/guardrails.test.mjs` |
| `db reset --remote` / `--db-url` en automatización | `scripts/check-destructive-db.sh` (job `guard-secrets`) + test negativo | `scripts/__tests__/guardrails.test.mjs` |
| Spec viva sin trazabilidad | `scripts/check-traceability.mjs` (job `admin` y `ai-docs`) + test negativo | `docs/specs/README.md` |
| Documentación con enlaces/jobs/scripts inexistentes | `scripts/check-docs-links.mjs` | `docs/flows/agent-runtime-guardrails.md` no aplica; ver `scripts/` |
| Push directo a `main`/`staging`, force-push, borrado | Rulesets de GitHub `main-protection` y `protect-staging` | `docs/flows/git.md` §5 |
| Tags no autorizados | Ruleset `tags-v-protection` | `docs/flows/git.md` §5 |
| Migración productiva sin revisión | Environment `production` (required reviewer) en `migrations.yml` | `docs/flows/cicd.md` |
