#!/usr/bin/env bash
# Idempotent ops-runner deploy on the DO droplet. Run by CI or by hand.
# One droplet runs two apps from this same script, selected by env:
#   prod    (default)                : ~/ops-runner       on `main`,    PORT 8080
#   staging : OPS_RUNNER_BASE=~/ops-runner-staging OPS_RUNNER_BRANCH=develop, PORT 8081
# The PM2 app name + PORT come from the sourced env file (step 4), so the same
# ecosystem.config.cjs yields a distinct process per app.
set -euo pipefail

BASE_DIR="${OPS_RUNNER_BASE:-$HOME/ops-runner}"
APP_DIR="$BASE_DIR/app"
ENV_FILE="$BASE_DIR/env"
# Production tracks `main`; export OPS_RUNNER_BRANCH=develop for the staging app.
BRANCH="${OPS_RUNNER_BRANCH:-main}"

echo "==> Deploying ops-runner from $APP_DIR (branch $BRANCH)"
cd "$APP_DIR"

# 1. Sync source to the tip of the target branch.
git fetch origin "$BRANCH"
git reset --hard "origin/$BRANCH"

# 2. Install ONLY ops-runner's deps (the Next app is never installed here). ops-runner runs the
#    app's services and db (`@/services/**`, `@/db/**`, ...); every package they import is declared
#    in ops-runner/package.json (enforced by src/__tests__/ownDependencies.test.ts).
npm --prefix ops-runner ci

# 3. The app's code lives at the repo root and resolves packages by walking up from its own
#    directory, so the repo root's node_modules is a link to the only install.
ln -sfn ops-runner/node_modules node_modules

# 4. Load secrets + PORT from the env file that lives ABOVE the clone (survives reset).
if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: env file not found at $ENV_FILE (run provision.sh first)" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

# 5. Start (first deploy) or RESTART (every redeploy) under PM2 with the freshly sourced env.
#    We RESTART rather than `startOrReload` on purpose: `pm2 reload --update-env` does NOT
#    reliably refresh environment variables (reload keeps the running process's env), so a
#    pure env-file change — e.g. flipping DEBUG_RESEND_SYNC or rotating a key — would
#    silently not take effect on deploy. The worker is fork-mode + single-instance, so a
#    restart is a ~sub-second blip (in-memory queue items are best-effort + reaper-recovered
#    on boot, same as any redeploy) — well worth avoiding the "env didn't apply" trap.
#    OPS_RUNNER_APP_NAME (from the env file) names the process: prod "ops-runner",
#    staging "ops-runner-staging".
APP_NAME="${OPS_RUNNER_APP_NAME:-ops-runner}"
for NAME in "$APP_NAME" "$APP_NAME-index"; do
  echo "==> PM2 app: $NAME"
  if pm2 describe "$NAME" > /dev/null 2>&1; then
    pm2 restart "$NAME" --update-env   # refreshes env (reload would not)
  else
    pm2 start ops-runner/ecosystem.config.cjs --only "$NAME" --update-env
  fi
done
pm2 save

# 5.5 Provision the Resend registry (PROD ONLY; best-effort, never fails the deploy).
#     Single shared Resend workspace → only the prod deploy provisions; staging is
#     provisioned manually. Uses RESEND_API_KEY + SUPABASE_* from the env sourced above.
if [[ "$BRANCH" == "main" ]]; then
  echo "==> Provisioning Resend registry (bootstrap-resend)"
  ( cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts ) \
    || echo "[deploy] bootstrap-resend failed (non-fatal) — Resend definitions may be stale until the next deploy or a manual run"
fi

# 6. Health gate — fail the deploy if the service isn't serving.
PORT="${PORT:-8080}"
echo "==> Health check on http://localhost:$PORT/health"
for i in $(seq 1 10); do
  if curl -fsS "http://localhost:$PORT/health" >/dev/null; then
    echo "==> ${OPS_RUNNER_APP_NAME:-ops-runner} healthy on :$PORT"
    exit 0
  fi
  echo "   attempt $i failed, retrying in 2s..."
  if [[ $i -lt 10 ]]; then sleep 2; fi
done
echo "ERROR: health check failed after 10 attempts" >&2
exit 1
