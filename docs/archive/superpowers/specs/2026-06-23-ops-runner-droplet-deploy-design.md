# ops-runner → DigitalOcean droplet deployment

**Date:** 2026-06-23
**Status:** Approved design, pre-implementation
**Scope:** Move the `ops-runner` service off Railway and onto a single DigitalOcean
droplet, decoupled from the Next/Vercel app, deploying directly from the repo on
merge to `main`.

---

## Goal

Run `ops-runner` (production only) on one DO droplet, auto-deployed from `main`,
with the simplest possible operational footprint. No coupling to the Next app at
runtime; the Next app reaches it only over HTTP via `OPS_RUNNER_URL` as it does today.

## Key constraint (non-negotiable, inherited from the code)

`ops-runner` is **not** code-isolated. `ops-runner/src/shared.ts` re-exports
repo-root contract files shared with the Next app:

- `constants/ai_prompt_registry.ts`
- `constants/providers.ts`
- `schemas/admin-ops/`

These are the single canonical source for the prompt registry, provider constants,
and admin-ops write schemas — imported by **both** the Next app and the worker so
they cannot drift (the DRY SOP). Seven worker files import them via `../../shared`.

Consequences that shape the deployment:

1. The droplet must check out the **whole repo**, not just `ops-runner/`.
2. The shared files run from their real location at repo root and `import "zod"`.
   Node resolves that by walking up from the *file's* directory, so the repo root
   needs a `node_modules` — provided by a **symlink `node_modules → ops-runner/node_modules`**.
   (Same fix as the old Railway `buildCommand`.)
3. `tsx` runs TypeScript directly and ignores `@/` path aliases, which is *why*
   `shared.ts` exists (one file owns the brittle repo-root relative paths). It stays.

Only `ops-runner` deps are ever installed; the Next app's deps are never installed
and the Next app never runs on the droplet.

## Topology

Single droplet, single PM2 app — production only.

| Item | Value |
|------|-------|
| PM2 app | `ops-runner` |
| Branch | `main` |
| Port | `8080` |
| Instances | 1 (no cluster — `InMemoryQueue` dedup/concurrency is per-process) |
| Process runner | PM2 → `tsx ops-runner/src/main.ts` |
| Node | 22+ (floor: `@supabase/supabase-js` realtime needs native `WebSocket`) |

No staging server. No Docker. No TLS. No build step.

## On-droplet layout

```
~/ops-runner/                 # single base dir (under the SSH login user)
  env                         # secrets + PORT=8080 — created once, never committed
  app/                        # repo clone on `main` → ops-runner :8080
    node_modules -> ops-runner/node_modules   # symlink (created by deploy.sh)
    ops-runner/node_modules                   # the only installed deps
```

`env` lives one level **above** the clone so `git reset --hard` / re-clone never
touches it. `PORT` lives in `env`, so the port is not hardcoded in any committed file.

## Committed artifacts (all under `ops-runner/`, plus one workflow + docs)

```
ops-runner/
  ecosystem.config.cjs        # PM2 app def: name "ops-runner", runs tsx; NO secrets, NO port
  deploy/
    provision.sh              # run ONCE per droplet (bootstrap)
    deploy.sh                 # idempotent deploy, invoked by CI and runnable by hand
    env.example               # template copied into ~/ops-runner/env
.github/workflows/
  deploy-ops-runner.yml       # push→main + workflow_dispatch, paths-filtered, SSH deploy
deploy.md                     # NEW repo-root doc: ALL deployment guidelines (see below)
```

### `ecosystem.config.cjs`

- One app, `name: "ops-runner"`.
- `cwd`: the clone root (`~/ops-runner/app`).
- `script`: the bundled `tsx` binary (`ops-runner/node_modules/.bin/tsx`),
  `args: "ops-runner/src/main.ts"` — avoids relying on `npm` for signal handling.
- `instances: 1`, `autorestart: true`, `restart_delay` set; **no cluster mode**.
- Carries **no secrets and no `PORT`** — those come from the sourced `env` file via
  `pm2 ... --update-env` (PM2 inherits the deploy shell's environment).

### `deploy/deploy.sh`

Idempotent; safe to run repeatedly. Steps:

1. `cd ~/ops-runner/app`
2. `git fetch origin main && git reset --hard origin/main`
3. `npm --prefix ops-runner ci` (clean, lockfile-exact install)
4. `ln -sfn ops-runner/node_modules node_modules` (refresh the root symlink)
5. `set -a; source ~/ops-runner/env; set +a`
6. `pm2 startOrReload ops-runner/ecosystem.config.cjs --update-env`
7. `pm2 save`
8. Health gate: `curl -fsS "http://localhost:${PORT:-8080}/health"` — non-zero exit
   fails the deploy (and the CI job).

### `deploy/provision.sh`

Run once per droplet. Idempotent where practical. Steps:

1. Install Node 22+ (NodeSource) and PM2 (`npm i -g pm2`).
2. Clone the repo into `~/ops-runner/app` on `main`.
3. Create `~/ops-runner/env` from `env.example` if absent (operator fills in secrets).
4. `pm2 startup` (systemd integration for boot persistence).
5. First `deploy.sh` run.
6. `pm2 save`.
7. `ufw`: allow `OpenSSH` and `8080/tcp`, default-deny inbound, enable.

### `.github/workflows/deploy-ops-runner.yml`

Mirrors the existing `deploy-supabase-to-*.yaml` conventions.

- `on: push` to `main` with a **paths filter**: `ops-runner/**`, `schemas/**`,
  `constants/**`, and the workflow file itself; plus `workflow_dispatch`. (Lockfile
  changes are covered by `ops-runner/**`.)
- One job: `appleboy/ssh-action` into the droplet using repo **secrets**
  `OPS_RUNNER_SSH_HOST`, `OPS_RUNNER_SSH_USER`, `OPS_RUNNER_SSH_KEY` (and optional
  `OPS_RUNNER_SSH_PORT`), running `~/ops-runner/app/ops-runner/deploy/deploy.sh`.
- The deploy script's health gate makes a bad deploy fail the job.

No per-environment CI secrets beyond the single host — all environment config
(Supabase pair, API keys, port) lives in the on-droplet `env` file.

## Environment variables (`~/ops-runner/env`, from `env.example`)

Same set the service already reads (`ops-runner/src/config.ts`):

```
PORT=8080
RUN_MODE=http
WORKER_API_KEY=            # must match the Next app's WORKER_API_KEY
QUEUE_CONCURRENCY=2
SUPABASE_URL=             # production project
SUPABASE_SERVICE_ROLE_KEY=
SLACK_WEBHOOK_URL=
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GROK_API_KEY=
GROK_BASE_URL=https://api.x.ai/v1
```

File is `chmod 600`, owned by the SSH login user, never committed.

## Networking & security

- `ufw` allows only `OpenSSH` + `8080/tcp`.
- 8080 is open to `0.0.0.0` — Vercel egress IPs are dynamic and cannot be
  allowlisted, so the **`WORKER_API_KEY` is the only gate**, and traffic is
  **plaintext HTTP** (no TLS).
- Recommend a **DigitalOcean Reserved IP** so `OPS_RUNNER_URL` stays stable across
  droplet rebuilds.
- **Wire the Next app** (config, not code): set `OPS_RUNNER_URL=http://<reserved-ip>:8080`
  and a matching `WORKER_API_KEY` in Vercel (production) and local `.env.local`.

### Recorded tech debt

`WORKER_API_KEY` crosses the public internet in cleartext on every Vercel→droplet
call. Logged in `docs/tech-debt.md`: move to **HTTPS + asymmetric (RSA) request
signing** (or mTLS) so a shared symmetric secret never transits in clear and can't
be replayed if observed.

## Deployment documentation consolidation (`deploy.md`)

A single repo-root `deploy.md` becomes **the** home for all deployment guidance.
There is no separate `docs/architecture/ops-runner-droplet.md`; the deployment story
(including the Mermaid diagram below) lives in `deploy.md`.

**What `deploy.md` contains:**

1. **ops-runner → DO droplet** — the full procedure from this spec: provisioning,
   `~/ops-runner` layout, `env` file, the whole-repo-clone + `node_modules`-symlink
   rationale, the deploy flow (CI + manual), ufw/networking, the plaintext-HTTP
   security caveat (cross-linked to `docs/tech-debt.md`), and the architecture diagram.
2. **worker/ → Railway** — brief note that the legacy episode poller remains a
   separate Railway service (its `worker/railway.json` is unchanged).
3. **Database / Supabase deploy** — moved verbatim-in-substance from CLAUDE.md: the
   "Never apply changes directly to Staging or Production" rule, the
   `develop`→staging / `main`→production deploy workflows, and the
   `migrations:check-order` CI gate.

**What moves OUT of CLAUDE.md:** all of the above deployment/ops prose — the
ops-runner "Deployment & maintenance" / shared-monorepo / first-time-setup sections,
the worker Railway deploy note, and the DB deploy-workflow subsections. CLAUDE.md
keeps only a **one-line pointer** to `deploy.md` where each section was. Development
guidelines (TDD, code-organization SOP, how to run/test locally, the seeding recipe,
data-fetching standards) **stay** in CLAUDE.md — those are not deployment-specific.

## Railway removal (ops-runner only)

- **Delete** `ops-runner/railway.json` and repo-root `nixpacks.toml` (the latter is
  ops-runner-only per its own header comment; `worker/railway.json` does not
  reference it).
- **Rewrite to the DO model** (landing in `deploy.md`, not back into CLAUDE.md) the
  ops-runner deployment prose; and fix the in-code/in-README Railway references that
  stay near the code: `ops-runner/README.md`, `ops-runner/.env.example`, and the
  Railway comment in `ops-runner/src/services/supabase.ts`.
- **Leave untouched:** `worker/` and `worker/railway.json` — the legacy episode
  poller remains a separate Railway service. Historical `docs/superpowers/specs|plans/*`
  Railway mentions are frozen history and are not edited.

## Explicitly out of scope (YAGNI)

Docker, nginx/Caddy, TLS/certs, a staging server, cluster mode, a build/compile step,
vendoring the shared contracts to remove the repo-root coupling.

## Deploy & operate (end to end)

1. **Once:** SSH in → run `provision.sh` → fill `~/ops-runner/env` → confirm
   `curl http://<ip>:8080/health` returns the `{success,error,data}` envelope.
2. **Forever:** merge to `main` → `deploy-ops-runner.yml` SSHes in and runs
   `deploy.sh` → health-gated reload. Manual fallback: SSH in and run `deploy.sh`.
3. **Inspect/replay jobs:** unchanged — rows in `background_jobs`
   (`POST /ai/generate` → `GET /ai/generations/:id`; `POST /admin/write` →
   `GET /admin/writes/:id`).

## Architecture diagram (lands in `deploy.md`)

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
