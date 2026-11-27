#!/usr/bin/env bash
# One-time bootstrap for ONE ops-runner app on the DigitalOcean droplet. Idempotent
# where practical: safe to re-run. Run it once per app on the shared droplet:
#   prod    :                                                              ./provision.sh
#   staging : OPS_RUNNER_BASE=$HOME/ops-runner-staging OPS_RUNNER_BRANCH=develop \
#             OPS_RUNNER_ENV_TEMPLATE=env.staging.example ./provision.sh
# After it finishes, fill in $BASE_DIR/env and re-run deploy.sh if secrets were unset.
set -euo pipefail

# Private repo: clone over SSH using a read-only GitHub Deploy Key (see deploy.md).
# Override OPS_RUNNER_REPO to use HTTPS+token instead. OPS_RUNNER_BRANCH lets you
# point at `develop` (staging) for testing; production tracks `main`.
REPO_URL="${OPS_RUNNER_REPO:-git@github.com:dLogosOrg/dLogos.git}"
BRANCH="${OPS_RUNNER_BRANCH:-main}"
BASE_DIR="${OPS_RUNNER_BASE:-$HOME/ops-runner}"
APP_DIR="$BASE_DIR/app"
ENV_FILE="$BASE_DIR/env"
# Which template seeds the env file. Prod: env.example. Staging: env.staging.example.
ENV_TEMPLATE="${OPS_RUNNER_ENV_TEMPLATE:-env.example}"

echo "==> Installing Node 22+ (NodeSource) and PM2 if needed"
if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
command -v pm2 >/dev/null 2>&1 || sudo npm install -g pm2

echo "==> Cloning repo into $APP_DIR (branch $BRANCH)"
mkdir -p "$BASE_DIR"
if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi

echo "==> Seeding env file from template $ENV_TEMPLATE (if absent)"
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$APP_DIR/ops-runner/deploy/$ENV_TEMPLATE" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "    -> Fill in secrets at $ENV_FILE before the service can serve real work."
fi

# Both app ports are opened on every provision (idempotent): prod 8080, staging 8081.
echo "==> Configuring firewall (OpenSSH + 8080 + 8081)"
sudo ufw allow OpenSSH
sudo ufw allow 8080/tcp
sudo ufw allow 8081/tcp
sudo ufw --force enable

echo "==> Enabling PM2 on boot (systemd)"
sudo env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$USER" --hp "$HOME"

# Only auto-deploy when secrets are actually present. On a brand-new droplet the env
# file was just seeded from the template (empty WORKER_API_KEY), and deploy.sh would
# fail the health gate because the server refuses to start without it.
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a
if [[ -n "${WORKER_API_KEY:-}" ]]; then
  echo "==> Running initial deploy"
  "$APP_DIR/ops-runner/deploy/deploy.sh"
  echo "==> Provision complete. Verify: curl http://localhost:${PORT:-8080}/health"
else
  echo "==> Provision complete, but the env file is not filled in yet. Next steps:"
  echo "    1. Edit $ENV_FILE — set WORKER_API_KEY and the Supabase/LLM secrets."
  echo "    2. Run: $APP_DIR/ops-runner/deploy/deploy.sh"
fi
