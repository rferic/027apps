#!/usr/bin/env bash
# Points git at the repository hooks (.githooks/) for this checkout.
# Usage: bash scripts/install-git-hooks.sh [--uninstall]
set -euo pipefail

if [ "${1:-}" = "--uninstall" ]; then
  git config --unset core.hooksPath || true
  echo "Git hooks disabled (core.hooksPath unset)."
  exit 0
fi

root="$(git rev-parse --show-toplevel)"
cd "$root"
chmod +x .githooks/pre-commit .githooks/pre-push
git config core.hooksPath .githooks
echo "Git hooks enabled: core.hooksPath=.githooks"
echo "  pre-commit: bash scripts/validation-plan.mjs --staged --tier commit --run"
echo "  pre-push:   bash scripts/validation-plan.mjs --base origin/staging --tier push --run"
