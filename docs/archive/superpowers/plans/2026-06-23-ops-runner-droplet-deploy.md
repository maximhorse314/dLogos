# ops-runner → DigitalOcean droplet deployment — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move `ops-runner` off Railway onto a single DigitalOcean droplet (production only), auto-deployed from `main`, with all deployment guidance consolidated into a repo-root `deploy.md`.

**Architecture:** One droplet runs one PM2 app (`ops-runner`, port 8080, fork mode) executing `tsx ops-runner/src/main.ts` from a full repo clone. GitHub Actions SSHes in on push to `main` and runs an idempotent `deploy.sh`. Secrets live in a root-owned env file above the clone. Railway config is deleted; the legacy `worker/` Railway service is untouched.

**Tech Stack:** Bash, PM2, Node 22+, `tsx`, GitHub Actions (`appleboy/ssh-action`), `ufw`, DigitalOcean droplet.

## Global Constraints

- Node version floor: **22+** (`@supabase/supabase-js` realtime needs native `WebSocket`).
- PM2 app runs **fork mode, single instance** — never cluster (`InMemoryQueue` dedup/concurrency is per-process).
- The droplet checks out the **whole repo**; only `ops-runner` deps are installed; repo-root `node_modules` is a **symlink → `ops-runner/node_modules`**.
- Port comes from the env file (`PORT=8080`); never hardcode it in committed config.
- Secrets live in `~/ops-runner/env` (`chmod 600`), one level **above** the clone; never committed.
- `worker/` and `worker/railway.json` are **untouched** (still on Railway).
- All shell scripts start with `#!/usr/bin/env bash` and `set -euo pipefail`.
- Repo remote for git operations in this worktree is `dLogos` (origin alias); on the droplet the clone's remote is `origin`.
- Commit trailer on every commit: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.

---

### Task 1: PM2 ecosystem config + env template

**Files:**
- Create: `ops-runner/ecosystem.config.cjs`
- Create: `ops-runner/deploy/env.example`

**Interfaces:**
- Produces: a PM2 ecosystem file whose single app is named `ops-runner`, with `cwd` = repo root (resolved from the file location), `script` = `ops-runner/src/main.ts`, `interpreter` = the bundled `tsx` binary. `deploy.sh` (Task 2) reloads it by path `ops-runner/ecosystem.config.cjs`.
- Produces: `env.example` listing every variable `ops-runner/src/config.ts` reads, copied to `~/ops-runner/env` by `provision.sh` (Task 3).

- [ ] **Step 1: Write `ops-runner/ecosystem.config.cjs`**

```js
// PM2 process definition for the ops-runner droplet.
// No secrets and no PORT here — those come from ~/ops-runner/env, sourced by
// deploy.sh and applied via `pm2 ... --update-env`. Fork mode, single instance:
// the in-memory dedup queue is per-process and must never be clustered.
const path = require("path");

// This file lives at <clone>/ops-runner/ecosystem.config.cjs.
// cwd must be the repo root so `import "zod"` from the repo-root shared contract
// files resolves via the root `node_modules` symlink that deploy.sh creates.
const repoRoot = path.resolve(__dirname, "..");

module.exports = {
  apps: [
    {
      name: "ops-runner",
      cwd: repoRoot,
      script: "ops-runner/src/main.ts",
      interpreter: path.join(__dirname, "node_modules/.bin/tsx"),
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      env: { NODE_ENV: "production" },
    },
  ],
};
```

- [ ] **Step 2: Verify the ecosystem file loads and is shaped correctly**

Run: `node -e "const c=require('./ops-runner/ecosystem.config.cjs'); const a=c.apps[0]; console.log(a.name, a.exec_mode, a.instances, a.script)"`
Expected: `ops-runner fork 1 ops-runner/src/main.ts`

- [ ] **Step 3: Write `ops-runner/deploy/env.example`**

```bash
# Template for ~/ops-runner/env on the droplet. Copy it there, fill in, chmod 600.
# Loaded by deploy.sh (`source`) and passed to PM2 via `--update-env`.
# NEVER commit the filled-in copy.

PORT=8080
RUN_MODE=http

# Must match the Next app's WORKER_API_KEY. Server fails closed without it.
WORKER_API_KEY=

QUEUE_CONCURRENCY=2

# Supabase — PRODUCTION project. Service-role key, never anon.
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# Slack
SLACK_WEBHOOK_URL=

# LLM providers — a provider registers only when its key is present.
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GROK_API_KEY=
# Optional: defaults to https://api.x.ai/v1 when unset (xAI is OpenAI-compatible).
GROK_BASE_URL=https://api.x.ai/v1
```

- [ ] **Step 4: Verify env.example covers every config key**

Run: `for k in PORT RUN_MODE WORKER_API_KEY QUEUE_CONCURRENCY SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY SLACK_WEBHOOK_URL ANTHROPIC_API_KEY OPENAI_API_KEY GROK_API_KEY GROK_BASE_URL; do grep -q "^$k\b\|^$k=" ops-runner/deploy/env.example && echo "ok $k" || echo "MISSING $k"; done`
Expected: every line prints `ok ...`, none `MISSING`.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/ecosystem.config.cjs ops-runner/deploy/env.example
git commit -m "feat(ops-runner): PM2 ecosystem config + env template for droplet deploy

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Deploy script

**Files:**
- Create: `ops-runner/deploy/deploy.sh`

**Interfaces:**
- Consumes: `ops-runner/ecosystem.config.cjs` (Task 1), `~/ops-runner/env` (created by Task 3), `pm2` on PATH.
- Produces: an idempotent deploy invoked by CI (Task 4) as `~/ops-runner/app/ops-runner/deploy/deploy.sh` and runnable by hand. Honors `OPS_RUNNER_BASE` (default `$HOME/ops-runner`). Exits non-zero if the health check fails.

- [ ] **Step 1: Write `ops-runner/deploy/deploy.sh`**

```bash
#!/usr/bin/env bash
# Idempotent ops-runner deploy on the DO droplet. Run by CI or by hand.
set -euo pipefail

BASE_DIR="${OPS_RUNNER_BASE:-$HOME/ops-runner}"
APP_DIR="$BASE_DIR/app"
ENV_FILE="$BASE_DIR/env"
BRANCH="main"

echo "==> Deploying ops-runner from $APP_DIR (branch $BRANCH)"
cd "$APP_DIR"

# 1. Sync source to the tip of main.
git fetch origin "$BRANCH"
git reset --hard "origin/$BRANCH"

# 2. Install ONLY ops-runner deps (the Next app is never installed here).
npm --prefix ops-runner ci

# 3. Repo-root shared contract files `import "zod"`; Node resolves that by walking
#    up from the file's dir, so the repo root needs node_modules. Point it at the
#    only installed deps.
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

# 5. Start or reload under PM2 with the freshly sourced env.
pm2 startOrReload ops-runner/ecosystem.config.cjs --update-env
pm2 save

# 6. Health gate — fail the deploy if the service isn't serving.
PORT="${PORT:-8080}"
echo "==> Health check on http://localhost:$PORT/health"
for i in $(seq 1 10); do
  if curl -fsS "http://localhost:$PORT/health" >/dev/null; then
    echo "==> ops-runner healthy"
    exit 0
  fi
  echo "   attempt $i failed, retrying in 2s..."
  sleep 2
done
echo "ERROR: health check failed after 10 attempts" >&2
exit 1
```

- [ ] **Step 2: Make it executable**

Run: `chmod +x ops-runner/deploy/deploy.sh`

- [ ] **Step 3: Verify bash syntax**

Run: `bash -n ops-runner/deploy/deploy.sh && echo SYNTAX_OK`
Expected: `SYNTAX_OK`

- [ ] **Step 4: Lint if shellcheck is available (non-fatal if absent)**

Run: `command -v shellcheck >/dev/null && shellcheck ops-runner/deploy/deploy.sh || echo "shellcheck not installed, skipping"`
Expected: either no shellcheck findings, or the skip message.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/deploy/deploy.sh
git commit -m "feat(ops-runner): idempotent droplet deploy script

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Provision script

**Files:**
- Create: `ops-runner/deploy/provision.sh`

**Interfaces:**
- Consumes: `ops-runner/deploy/env.example` (Task 1), `ops-runner/deploy/deploy.sh` (Task 2).
- Produces: one-time droplet bootstrap. Honors `OPS_RUNNER_BASE` (default `$HOME/ops-runner`), `OPS_RUNNER_REPO` (default the GitHub HTTPS URL). Installs Node 22+ + PM2, clones into `$BASE_DIR/app` on `main`, seeds the env file, configures `ufw`, enables PM2 on boot, runs the first deploy.

- [ ] **Step 1: Write `ops-runner/deploy/provision.sh`**

```bash
#!/usr/bin/env bash
# One-time bootstrap for the ops-runner DigitalOcean droplet. Idempotent where
# practical: safe to re-run. After it finishes, fill in ~/ops-runner/env and
# re-run deploy.sh if you had not yet set the secrets.
set -euo pipefail

REPO_URL="${OPS_RUNNER_REPO:-https://github.com/dLogosOrg/dLogos.git}"
BRANCH="main"
BASE_DIR="${OPS_RUNNER_BASE:-$HOME/ops-runner}"
APP_DIR="$BASE_DIR/app"
ENV_FILE="$BASE_DIR/env"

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

echo "==> Seeding env file from template (if absent)"
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$APP_DIR/ops-runner/deploy/env.example" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "    -> Fill in secrets at $ENV_FILE before the service can serve real work."
fi

echo "==> Configuring firewall (OpenSSH + 8080)"
sudo ufw allow OpenSSH
sudo ufw allow 8080/tcp
sudo ufw --force enable

echo "==> Enabling PM2 on boot (systemd)"
sudo env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$USER" --hp "$HOME"

echo "==> Running initial deploy"
"$APP_DIR/ops-runner/deploy/deploy.sh"

echo "==> Provision complete. Verify: curl http://localhost:8080/health"
```

- [ ] **Step 2: Make it executable**

Run: `chmod +x ops-runner/deploy/provision.sh`

- [ ] **Step 3: Verify bash syntax**

Run: `bash -n ops-runner/deploy/provision.sh && echo SYNTAX_OK`
Expected: `SYNTAX_OK`

- [ ] **Step 4: Lint if shellcheck is available (non-fatal if absent)**

Run: `command -v shellcheck >/dev/null && shellcheck ops-runner/deploy/provision.sh || echo "shellcheck not installed, skipping"`
Expected: no findings, or the skip message.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/deploy/provision.sh
git commit -m "feat(ops-runner): one-time droplet provision script

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: GitHub Actions deploy workflow

**Files:**
- Create: `.github/workflows/deploy-ops-runner.yml`

**Interfaces:**
- Consumes: `deploy.sh` on the droplet at `~/ops-runner/app/ops-runner/deploy/deploy.sh` (Task 2); repo secrets `OPS_RUNNER_SSH_HOST`, `OPS_RUNNER_SSH_USER`, `OPS_RUNNER_SSH_KEY`, optional `OPS_RUNNER_SSH_PORT`.
- Produces: auto-deploy on push to `main` (paths-filtered) and on manual `workflow_dispatch`.

- [ ] **Step 1: Write `.github/workflows/deploy-ops-runner.yml`**

```yaml
name: Deploy ops-runner to DigitalOcean

on:
  push:
    branches:
      - main
    paths:
      - 'ops-runner/**'
      - 'schemas/**'
      - 'constants/**'
      - '.github/workflows/deploy-ops-runner.yml'
  workflow_dispatch:

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Deploy over SSH
        uses: appleboy/ssh-action@v1.2.0
        with:
          host: ${{ secrets.OPS_RUNNER_SSH_HOST }}
          username: ${{ secrets.OPS_RUNNER_SSH_USER }}
          key: ${{ secrets.OPS_RUNNER_SSH_KEY }}
          port: ${{ secrets.OPS_RUNNER_SSH_PORT || 22 }}
          script_stop: true
          script: |
            ~/ops-runner/app/ops-runner/deploy/deploy.sh
```

- [ ] **Step 2: Verify the workflow is valid YAML with the expected trigger + paths**

Run:
```bash
python3 - <<'PY'
import yaml
d = yaml.safe_load(open(".github/workflows/deploy-ops-runner.yml"))
on = d[True] if True in d else d["on"]   # PyYAML parses bare `on:` as boolean True
assert on["push"]["branches"] == ["main"], on
assert "ops-runner/**" in on["push"]["paths"]
assert "schemas/**" in on["push"]["paths"]
assert "constants/**" in on["push"]["paths"]
assert "workflow_dispatch" in on
assert d["jobs"]["deploy"]["steps"][0]["uses"].startswith("appleboy/ssh-action")
print("WORKFLOW_OK")
PY
```
Expected: `WORKFLOW_OK`

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/deploy-ops-runner.yml
git commit -m "ci(ops-runner): deploy to DigitalOcean droplet on push to main

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: Remove Railway config and fix code/README references

**Files:**
- Delete: `ops-runner/railway.json`
- Delete: `nixpacks.toml`
- Modify: `ops-runner/src/services/supabase.ts:4-8`
- Modify: `ops-runner/.env.example:2`
- Modify: `ops-runner/README.md:5`, `:48`, and the `## Railway setup` section (`:66-104`)

**Interfaces:**
- Consumes: nothing from prior tasks.
- Produces: a repo with no ops-runner Railway config and no Railway-specific prose near the code. `worker/railway.json` stays. `npm --prefix ops-runner run typecheck` still passes.

- [ ] **Step 1: Delete the Railway config files**

Run: `git rm ops-runner/railway.json nixpacks.toml`

- [ ] **Step 2: Verify worker's Railway config is untouched**

Run: `test -f worker/railway.json && echo "WORKER_RAILWAY_INTACT"`
Expected: `WORKER_RAILWAY_INTACT`

- [ ] **Step 3: Rewrite the Node-version comment in `supabase.ts`**

Replace lines 4–8 (the current `// NOTE: requires Node 22+ ... see CLAUDE.md "Variables".` block) with:

```ts
// NOTE: requires Node 22+ at runtime (the droplet runs Node 22+; see deploy.md).
// @supabase/realtime-js needs a global WebSocket (it builds the realtime client
// eagerly even though we never use it); Node < 22 has none and `createClient`
// throws. We run a recent Node on the droplet rather than shipping a `ws`
// polyfill — see deploy.md.
```

- [ ] **Step 4: Fix `ops-runner/.env.example` line 2**

Replace:
```
# RUN_MODE defaults to "http"; PORT is injected by the host (Railway) — do not set it there.
```
with:
```
# RUN_MODE defaults to "http"; PORT is read from the droplet env file (default 8080).
```

- [ ] **Step 5: Fix `ops-runner/README.md` line 5**

Replace `Deployed separately on Railway.` with `Deployed separately on a DigitalOcean droplet (see \`deploy.md\` at the repo root).`

- [ ] **Step 6: Fix `ops-runner/README.md` line 48 (env table)**

Replace the `PORT` row's note `Railway provides this` with `Read from the droplet env file`.

- [ ] **Step 7: Replace the entire `## Railway setup` section in `README.md`**

Delete everything from the `## Railway setup` heading (line 66) through the end of step 8 (line 104, the line ending `...and starts the HTTP server.`), and replace with:

```markdown
## Deployment

Deployed to a single DigitalOcean droplet (production only), separate from the
Vercel/Next app and the `worker/` service. Full procedure — provisioning, the
`~/ops-runner` layout, the env file, the whole-repo-clone + `node_modules`-symlink
rationale, CI auto-deploy, and networking — lives in **`deploy.md`** at the repo root.
Scripts: `ops-runner/deploy/provision.sh` (one-time) and `ops-runner/deploy/deploy.sh`.
```

- [ ] **Step 8: Verify no ops-runner Railway references remain**

Run: `grep -rni railway ops-runner/ ; echo "exit=$?"`
Expected: no matches and `exit=1` (grep exits 1 when nothing matches).

- [ ] **Step 9: Verify typecheck still passes**

Run: `cd ops-runner && npm run typecheck && cd ..`
Expected: no type errors (exit 0).

- [ ] **Step 10: Commit**

```bash
git add -A ops-runner/ nixpacks.toml
git commit -m "chore(ops-runner): remove Railway config; point docs at deploy.md

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: Tech-debt entry for plaintext-HTTP / symmetric-key auth

**Files:**
- Modify: `docs/tech-debt.md` (append under the `### Cross-cutting` section)

**Interfaces:**
- Produces: a recorded debt item that `deploy.md` (Task 7) cross-links.

- [ ] **Step 1: Append the entry under the `### Cross-cutting` heading in `docs/tech-debt.md`**

Add these lines as the last bullet(s) of the `### Cross-cutting` section:

```markdown
- [ ] **ops-runner droplet transport is plaintext HTTP + a shared symmetric key.**
  The DO droplet exposes port 8080 to `0.0.0.0` (Vercel egress IPs are dynamic and
  can't be ufw-allowlisted), with no TLS, so `WORKER_API_KEY` crosses the public
  internet in cleartext on every Vercel→droplet call and is replayable if observed.
  — `deploy.md`, `.github/workflows/deploy-ops-runner.yml`. *Fix:* terminate TLS
  (nginx/Caddy or a managed LB) and move to asymmetric (RSA) request signing or
  mTLS so no shared symmetric secret transits in clear.
```

- [ ] **Step 2: Verify the entry landed**

Run: `grep -q "droplet transport is plaintext HTTP" docs/tech-debt.md && echo TECHDEBT_OK`
Expected: `TECHDEBT_OK`

- [ ] **Step 3: Commit**

```bash
git add docs/tech-debt.md
git commit -m "docs(tech-debt): record ops-runner plaintext-HTTP transport debt

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: Create the consolidated `deploy.md`

**Files:**
- Create: `deploy.md` (repo root)
- Read for relocation source: `CLAUDE.md` (the DB deploy + ops-runner deploy sections — relocated here in Task 8)

**Interfaces:**
- Consumes: every artifact from Tasks 1–6 (scripts, workflow, env template, tech-debt item).
- Produces: the single home for all deployment guidance, cross-linked from CLAUDE.md (Task 8), `ops-runner/README.md` (Task 5), and `supabase.ts` (Task 5).

- [ ] **Step 1: Write `deploy.md`**

````markdown
# Deployment

The single home for how this repo's services ship. Three deploy targets:

| Service | Target | Trigger | Config |
|---------|--------|---------|--------|
| Next app | Vercel | push to `main`/`develop` | Vercel project settings |
| `ops-runner` | DigitalOcean droplet (prod only) | push to `main` | this doc + `ops-runner/deploy/` |
| `worker/` | Railway (legacy, unchanged) | push to branch | `worker/railway.json` |
| Supabase (DB + functions) | Supabase staging/prod | push to `develop`/`main` | `.github/workflows/deploy-supabase-*` |

---

## ops-runner → DigitalOcean droplet

### Why the whole repo must be checked out

`ops-runner` is **not** code-isolated. `ops-runner/src/shared.ts` re-exports
repo-root contract files shared with the Next app — `constants/ai_prompt_registry.ts`,
`constants/providers.ts`, `schemas/admin-ops/` — the single canonical source for the
prompt registry, provider constants, and admin-ops write schemas (the DRY SOP).
Consequences:

1. The droplet checks out the **whole repo**, not just `ops-runner/`.
2. Those shared files run from their real location at repo root and `import "zod"`.
   Node resolves that by walking up from the *file's* directory, so the repo root
   needs a `node_modules` — provided by a symlink `node_modules → ops-runner/node_modules`
   (created by `deploy.sh`). This installs nothing extra; it just relocates resolution.
3. `tsx` runs TypeScript directly and ignores `@/` path aliases, which is why
   `src/shared.ts` owns the repo-root relative paths.

Only `ops-runner` deps are ever installed; the Next app's deps are never installed
and the Next app never runs on the droplet.

### Topology

One droplet, one PM2 app — production only. No staging, no Docker, no TLS, no build step.

| Item | Value |
|------|-------|
| PM2 app | `ops-runner` |
| Branch | `main` |
| Port | `8080` |
| Mode | fork, 1 instance (never cluster — `InMemoryQueue` dedup is per-process) |
| Runner | PM2 → `tsx ops-runner/src/main.ts` |
| Node | 22+ (floor: `@supabase/supabase-js` realtime needs native `WebSocket`) |

### On-droplet layout

```
~/ops-runner/                 # base dir, under the SSH login user
  env                         # secrets + PORT=8080 — chmod 600, never committed
  app/                        # repo clone on `main`
    node_modules -> ops-runner/node_modules   # symlink (deploy.sh creates it)
    ops-runner/node_modules                   # the only installed deps
```

`env` lives one level **above** the clone, so `git reset --hard` never touches it.

### First-time setup (run once)

1. Create the droplet (Ubuntu) and a non-root SSH login user. Recommended: attach a
   **DigitalOcean Reserved IP** so `OPS_RUNNER_URL` stays stable across rebuilds.
2. SSH in and run the provisioner (clones the repo, installs Node 22+ + PM2, seeds the
   env file, configures `ufw`, enables PM2 on boot, runs the first deploy):
   ```bash
   git clone --branch main https://github.com/dLogosOrg/dLogos.git ~/ops-runner/app
   ~/ops-runner/app/ops-runner/deploy/provision.sh
   ```
3. Fill in `~/ops-runner/env` (template: `ops-runner/deploy/env.example`) with the
   **production** Supabase service-role pair, `WORKER_API_KEY`, and LLM keys. Then:
   ```bash
   ~/ops-runner/app/ops-runner/deploy/deploy.sh
   ```
4. Verify: `curl http://localhost:8080/health` returns the `{success,error,data}`
   envelope (no key needed for `/health`).

### Continuous deploy

`.github/workflows/deploy-ops-runner.yml` runs on push to `main` (paths-filtered to
`ops-runner/**`, `schemas/**`, `constants/**`, and the workflow file) and on manual
`workflow_dispatch`. It SSHes in via `appleboy/ssh-action` and runs `deploy.sh`,
which: fetches + hard-resets `main`, `npm --prefix ops-runner ci`, refreshes the
`node_modules` symlink, sources `~/ops-runner/env`, `pm2 startOrReload ... --update-env`,
`pm2 save`, then **health-gates** on `/health` (a failing check fails the job).

Required GitHub repo secrets: `OPS_RUNNER_SSH_HOST`, `OPS_RUNNER_SSH_USER`,
`OPS_RUNNER_SSH_KEY`, and optionally `OPS_RUNNER_SSH_PORT` (default 22).

Manual fallback: SSH in and run `~/ops-runner/app/ops-runner/deploy/deploy.sh`.

### Networking & security

`ufw` allows only `OpenSSH` + `8080/tcp`. Port 8080 is open to `0.0.0.0` because
Vercel's egress IPs are dynamic and can't be allowlisted; the **`WORKER_API_KEY` is
the only gate**, and traffic is **plaintext HTTP**. This is a known weakness, tracked
in `docs/tech-debt.md` ("ops-runner droplet transport is plaintext HTTP"): the target
is HTTPS + asymmetric (RSA) request signing or mTLS.

Wire the Next app (config, not code): set `OPS_RUNNER_URL=http://<reserved-ip>:8080`
and a matching `WORKER_API_KEY` in Vercel (production) and local `.env.local`. A
mismatch surfaces as an auth error from the seed route. The app calls ops-runner only
through `services/opsRunner/client.ts`.

### Adding a new repo-root import (keep these in sync)

When `ops-runner` begins importing a repo-root path it didn't before (a new
`schemas/<x>/` dir or a shared `constants/*.ts`), update all three so the running
service can't silently lag source:

1. Add the path to the **paths filter** in `.github/workflows/deploy-ops-runner.yml`
   (so edits to it trigger a redeploy).
2. Confirm it is covered by `ops-runner/tsconfig.json`'s `include`.
3. Confirm it is re-exported through `ops-runner/src/shared.ts` (never via the `@/`
   alias — `tsx` won't resolve it at runtime).

### Inspect / replay jobs

Every generation + write job is a row in `background_jobs` (status, payload, result,
error, stats, timings). Generation: `POST /ai/generate` → poll `GET /ai/generations/:id`.
Writes: `POST /admin/write` → poll `GET /admin/writes/:id`.

### Architecture diagram

```mermaid
flowchart LR
  Dev[merge to main] --> GH[GitHub Actions\ndeploy-ops-runner.yml]
  GH -- "ssh (appleboy)" --> Drop

  subgraph Drop[DO droplet]
    direction TB
    DS[deploy.sh\nfetch+reset · npm ci · symlink\nsource env · pm2 reload · health]
    PM2[(PM2: ops-runner :8080)]
    APP[tsx ops-runner/src/main.ts\n+ repo-root shared contracts]
    ENV[(~/ops-runner/env\nchmod 600)]
    DS --> PM2 --> APP
    ENV -. --update-env .-> PM2
  end

  Vercel[Next app on Vercel] -- "http://ip:8080\nx-api-key: WORKER_API_KEY" --> PM2
  APP --> SB[(Supabase prod\nservice role)]
  APP --> LLM[Anthropic / OpenAI / Grok]
```

---

## worker/ → Railway (legacy, unchanged)

The `worker/` episode-pipeline poller remains a separate Railway service in
*isolated monorepo* mode (**Root Directory = `worker`**, config in
`worker/railway.json`). It is self-contained, so unlike `ops-runner` it does not need
the whole-repo checkout. Nothing in this migration changes it. Over time its polling
loop is intended to move into `ops-runner` (gated behind `RUN_MODE`) and `worker/` retired.

---

## Database / Supabase

### MUST FOLLOW: Never apply changes directly to Staging or Production

Do **not** run migrations, SQL, or any schema/data changes directly against the
Staging (`nlwezarmekvpiyifvudk`) or Production (`dicjduxihmitmrniptqe`) Supabase
projects. To test database changes, create a **Supabase preview branch** and point
the environment at the branch database. Staging/Production only ever receive changes
through the normal merge → deploy workflows (`develop` → staging, `main` → production).

### Deploy workflows

`.github/workflows/deploy-supabase-to-staging.yaml` (on push to `develop`) and
`deploy-supabase-to-production.yaml` (on push to `main`) run `supabase db push
--include-all` plus changed-function deploys against that environment's project.

### Migration timestamp ordering (CI-gated)

Migrations apply in **timestamp order** (`supabase/migrations/<14-digit-timestamp>_name.sql`),
and deploys use `supabase db push --include-all`, which applies *every* pending
migration regardless of order — so an out-of-order file silently runs behind already
-applied migrations. Before opening/updating any PR that adds a migration, run
`npm run migrations:check-order` (set `MIGRATION_BASE=<remote>` if your local remote
isn't `origin`; in this repo it is `dLogos`). The CI workflow
`.github/workflows/check-migrations.yml` runs the same check on every PR to
`main`/`develop` and **blocks merge** on failure. Fix timestamps; never merge around it.
````

- [ ] **Step 2: Verify Mermaid + key sections are present**

Run:
```bash
grep -q '```mermaid' deploy.md \
  && grep -q "ops-runner → DigitalOcean droplet" deploy.md \
  && grep -q "worker/ → Railway" deploy.md \
  && grep -q "Database / Supabase" deploy.md \
  && echo DEPLOY_MD_OK
```
Expected: `DEPLOY_MD_OK`

- [ ] **Step 3: Commit**

```bash
git add deploy.md
git commit -m "docs: add consolidated deploy.md (ops-runner DO, worker, supabase)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: Strip deployment prose from CLAUDE.md, leave pointers

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: `deploy.md` (Task 7) as the relocation target.
- Produces: a CLAUDE.md whose deployment/ops sections are replaced by one-line pointers to `deploy.md`; development guidelines remain.

The content being removed has already been relocated (and rewritten Railway→DO) into
`deploy.md` in Task 7. This task only deletes it from CLAUDE.md and inserts pointers.

- [ ] **Step 1: Replace the ops-runner "Deployment & maintenance" section**

In `CLAUDE.md`, delete the entire `### Deployment & maintenance (\`ops-runner/\`)`
section — including all of its `####` subsections (`Why this is a SHARED-monorepo
deploy`, `SOP — first-time service setup`, `SOP — adding a NEW repo-root import`,
`Operating the service`) — from that `###` heading up to (but not including) the next
`###`/`##` heading that follows it. Replace the whole removed block with:

```markdown
### Deployment & maintenance (`ops-runner/`)

ops-runner is deployed to a **DigitalOcean droplet** (production only), auto-deployed
from `main`. Full procedure, the whole-repo-clone + `node_modules`-symlink rationale,
the "adding a new repo-root import" sync checklist, networking, and job inspection
all live in **`deploy.md`** at the repo root. Do not duplicate deploy steps here.
```

- [ ] **Step 2: Update the Railway mentions in the "Standalone Backend Services" intro**

In `CLAUDE.md`, find the `## Standalone Backend Services (\`worker/\`, \`ops-runner/\`)`
section intro. Change the sentence that says the two apps are "**deployed separately on
Railway**" to: "deployed separately — `worker/` on **Railway**, `ops-runner` on a
**DigitalOcean droplet** (see `deploy.md`)." Leave the rest of that paragraph (npm
project / tsconfig exclusion notes) intact.

- [ ] **Step 3: Trim the Railway "deploy recipe" cross-references in the ops-runner dev sections**

In `CLAUDE.md`, in the `### Working in \`ops-runner/\`` and `### Development guidelines
(\`ops-runner/\`)` sections, the dev/test/typecheck guidance **stays**. Only remove
phrases that point at the Railway deploy recipe specifically: replace any
"(deploy recipe under \"Working in \`ops-runner/\`\")" and "see the deploy recipe
below" parentheticals with "(see `deploy.md`)". For the **Shared contract files**
bullet that says "**Any repo-root path `ops-runner` imports must also be in the Railway
watch list — see the deploy recipe below.**", replace it with: "**Any repo-root path
`ops-runner` imports must also be added to the deploy workflow's paths filter — see the
'adding a new repo-root import' checklist in `deploy.md`.**"

- [ ] **Step 4: Relocate the two Database deploy subsections**

In `CLAUDE.md` under `## Database`, replace the body of
`### MUST FOLLOW: Never apply changes directly to Staging or Production` and
`### MUST FOLLOW: Migration timestamp ordering` with pointers, keeping the headings so
the MUST-FOLLOW rules are still discoverable:

For the first, replace its body paragraph with:
```markdown
Never run migrations/SQL/schema/data changes directly against Staging or Production.
Use a Supabase preview branch; Staging/Prod change only via merge → deploy. Full rule
and project IDs: see **`deploy.md` → Database / Supabase**.
```

For the second, replace its body with:
```markdown
Migrations apply in timestamp order and deploys use `--include-all`, so out-of-order
files silently misapply. Before any PR that adds a migration, run
`npm run migrations:check-order` (CI gate: `.github/workflows/check-migrations.yml`).
Full explanation: see **`deploy.md` → Database / Supabase**.
```

- [ ] **Step 5: Verify the Railway deploy prose is gone and pointers exist**

Run:
```bash
grep -c -i "railway" CLAUDE.md; \
grep -q "deploy.md" CLAUDE.md && echo "POINTERS_OK"; \
grep -q "SOP — first-time service setup" CLAUDE.md && echo "LEFTOVER_FOUND" || echo "NO_LEFTOVER"
```
Expected: the railway count is low (only the allowed `worker/` Railway mention(s)), `POINTERS_OK`, and `NO_LEFTOVER`.

- [ ] **Step 6: Verify no broken structure (headings still balanced)**

Run: `grep -nE "^#{2,4} " CLAUDE.md | grep -i "deploy\|railway\|migration\|staging"`
Expected: shows the retained headings (Deployment & maintenance pointer, the two MUST-FOLLOW DB headings) and no orphaned Railway `####` subsection headings.

- [ ] **Step 7: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: move deployment guidelines from CLAUDE.md to deploy.md

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:**
- PM2 app / ecosystem → Task 1 ✓
- env template + env file model → Task 1 (template), Task 3 (seeds it), `deploy.md` (documents it) ✓
- deploy.sh (fetch+reset, npm ci, symlink, source env, pm2 reload, health) → Task 2 ✓
- provision.sh (node+pm2, clone, env, ufw, pm2 startup, first deploy) → Task 3 ✓
- GitHub Actions push→main + workflow_dispatch + paths filter + appleboy → Task 4 ✓
- Delete railway.json + nixpacks.toml; fix README/.env.example/supabase.ts; worker untouched; typecheck → Task 5 ✓
- Tech-debt entry (plaintext HTTP + symmetric key) → Task 6 ✓
- deploy.md consolidation (ops-runner DO + worker note + DB/Supabase) + Mermaid → Task 7 ✓
- Move deployment prose out of CLAUDE.md → pointers → Task 8 ✓
- src/shared.ts kept; whole-repo clone + symlink retained → reflected in deploy.md + deploy.sh, nothing deletes shared.ts ✓
- Next app wiring (OPS_RUNNER_URL/WORKER_API_KEY) → documented in deploy.md (config, not code) ✓

**Placeholder scan:** No TBD/TODO; every code/doc step shows full content. ✓

**Type/name consistency:** `OPS_RUNNER_BASE`, `~/ops-runner`, `app/`, `env`, app name `ops-runner`, port 8080, secret names `OPS_RUNNER_SSH_*`, deploy path `~/ops-runner/app/ops-runner/deploy/deploy.sh` are used identically across Tasks 1–8 and `deploy.md`. ✓

**Note on the PyYAML `on:` quirk (Task 4):** YAML parses a bare `on:` key as boolean
`True`; the verification script handles both `d[True]` and `d["on"]`. This is expected,
not a bug in the workflow file.
