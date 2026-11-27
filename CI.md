# CI/CD

Repo-root reference for the GitHub Actions workflows: what triggers them, the secrets
they need (and how to get each value), and which workflows have path filters and why. For
droplet provisioning and the on-server
runbook, see **`deploy.md`**.

> **Keep this in sync.** When you add or change a workflow under `.github/workflows/`
> (a trigger, path filter, secret, or job), update this file in the same change.

## Workflows

| Workflow | Trigger | Does |
|----------|---------|------|
| `ci-ops-runner.yml` | **PR** to `main` (releases from `develop`, hotfixes; no `paths:` filter); + `workflow_dispatch`. Work into `develop` is checked by the local Stop hook (see *Path filtering*) | In the droplet's layout (only `ops-runner/node_modules`, linked at the root): Jest (transpile-only, about a minute, includes `ownDependencies.test.ts` and the Resend registry test) + `npm run test:pglite` + a boot smoke (`/health` on the demo database). Then a root `npm ci` and the ops-runner typecheck. See *ops-runner CI* below |
| `deploy-ops-runner.yml` | **push** to `main` (every merge); + `workflow_dispatch` | SSH-deploys the **prod** `ops-runner` app (`:8080`) |
| `deploy-ops-runner-staging.yml` | **push** to `develop` (every merge); + `workflow_dispatch` | SSH-deploys the **staging** `ops-runner-staging` app (`:8081`) |
| `staging-health-gate.yml` | **PR** to `main` (no filter) | Curls staging `:8081/health`; blocks promotion if staging is down |
| `check-migrations.yml` | PR to `main`/`develop` touching `supabase/migrations/**`, `scripts/check-migration-order/**` or the workflow | Migration timestamp-order gate (a PR with no migration can't fail it, so it doesn't run) |
| `db-schema.yml` | **Push** to any branch (`main` and `develop` included) whose pushed commits touch `supabase/migrations/**`, `db/**`, `drizzle.config.ts`, `scripts/db-schema*.mjs`, `package-lock.json` or the workflow (GitHub matches a push's `paths` against only that push's commits; a new branch from the parent of its first new commit), so a push touching none of them starts nothing | First `scripts/db-schema-fingerprint.mjs check` (seconds, no install, no database): when `db/schema.fingerprint`'s input hash (every migration, the generator scripts and config, the drizzle-kit and drizzle-orm versions) and output hash (the three generated files) still match, it stops. Otherwise it starts a local Supabase database (the Supabase CLI applies every migration), runs `npm run db:schema` (drizzle-kit `pull` + `export`, then `scripts/db-schema-fix.mjs`'s fix-ups for open drizzle-kit bugs), compares with `scripts/db-schema-compare.mjs` (order ignored), rewrites the fingerprint and, when anything under `db/` changed, **commits it to the pushed branch** as `github-actions[bot]`. On `main`/`develop` (rulesets, no bot pushes) it pushes a `schema-regen/<branch>-<sha>` branch, opens a PR when the repo allows GitHub Actions to create PRs, and fails the run either way. Uploads the files as the `drizzle-schema` artifact whenever it regenerates. Needs `contents` + `pull-requests: write`; no secrets. Cost: about 1 billed Linux minute when the fingerprint matches, about 4 for a regeneration. A commit pushed with `GITHUB_TOKEN` starts no other workflow. Forks are not covered (we use none). |
| `deploy-supabase-to-staging.yaml` | push to `develop`; + `workflow_dispatch` | `supabase db push` + functions → staging |
| `deploy-supabase-to-production.yaml` | push to `main`; + `workflow_dispatch` | `supabase db push` + functions → production |
| `perf-profile.yml` | ⚠️ **MANUAL ONLY** (`workflow_dispatch`), non-blocking | Builds the app in `DEMO_MODE`, runs the headless CDP performance profiler (`scripts/perf-profiler`) over the home→"See Nomination"→nomination-page flow, uploads a `perf-report` artifact. To make it a PR gate, record a baseline in CI and add `--strict` (CI machine perf differs from a laptop, so a locally recorded baseline won't match). |
| `aeo-audit.yml` | ⚠️ **MANUAL ONLY** (`workflow_dispatch`), non-blocking | Builds and starts the app in `DEMO_MODE` (PGlite + demo fixtures: the app needs `DATABASE_URL_POOLER` otherwise, see `deploy.md`) and runs the AEO audit against it |
| `claude.yml` | (see the file) | Claude Code action |

**CI checks vs. deployment:** checks (`staging-health-gate.yml`, `check-migrations.yml`, `db-schema.yml`)
and `ci-ops-runner.yml` run on the **PR** to verify code *before* merge. Deployment runs on **merge** (a merge to a branch is a push
to it) to ship *already-reviewed* code — never on PR-open.

## ops-runner — deployment model

One droplet, **two PM2 apps** deployed from the same scripts (see `deploy.md` →
*Topology*):

- **prod** — `deploy-ops-runner.yml` auto-deploys on **every merge to `main`** → base dir
  `~/ops-runner`, port `8080`, prod Supabase.
- **staging** — `deploy-ops-runner-staging.yml` auto-deploys on **every merge to
  `develop`** → base dir `~/ops-runner-staging`, port `8081`, staging Supabase; it's the
  backend **testnet** points at. The workflow exports `OPS_RUNNER_BASE` +
  `OPS_RUNNER_BRANCH` over SSH; the rest (PM2 name, port) comes from the staging `env`.

Neither deploy workflow uses a path filter (see *Path filtering* below for why).

**Promotion gate.** A PR to `main` runs `staging-health-gate.yml` (curls staging
`:8081/health`). Mark it and `ci-ops-runner.yml` (`test`) as **required** status checks on
`main` so prod can't be promoted unless staging is healthy and ops-runner's tests pass (both run
on every PR into `main`). `check-migrations.yml` is path-filtered, and GitHub leaves a required
check from a workflow that didn't run "Expected" forever, blocking the merge: to make it
required, move its filter from `on.pull_request.paths` into the job (a job skipped by `if:`
reports success). No check is required today.

## ops-runner — required GitHub secrets

Set these in **repo → Settings → Secrets and variables → Actions**. Without them the
deploy workflows fail at the SSH step. The **same** secrets serve both the prod and
staging deploy workflows (same droplet, same login).

| Secret | Purpose | How to get the value |
|--------|---------|----------------------|
| `OPS_RUNNER_SSH_HOST` | Droplet address | The droplet's **Reserved IP** (DO console → Networking → Reserved IPs). |
| `OPS_RUNNER_SSH_USER` | SSH login user | `deploy` (or `root` if you didn't make a deploy user). |
| `OPS_RUNNER_SSH_KEY` | Private key CI logs in with | See **Getting `OPS_RUNNER_SSH_KEY`** below. |
| `OPS_RUNNER_SSH_PORT` | SSH port (optional) | Omit unless SSH isn't on `22`. |

`ci-ops-runner.yml` needs **no** secrets (it installs deps, runs tests and boots the server on
the demo database; every live endpoint and key is cleared in its tests).
`staging-health-gate.yml` needs only `OPS_RUNNER_SSH_HOST` (it curls `:8081/health`, which
is unauthenticated — no SSH, no key).

### Getting `OPS_RUNNER_SSH_KEY`

This is the **private** half of a dedicated CI keypair — the droplet holds the public
half, GitHub holds the private half.

1. Generate the keypair once, on any machine (no passphrase — CI can't type one):
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/ops_runner_ci -N "" -C "ops-runner-ci"
   ```
   This writes `~/.ssh/ops_runner_ci` (private) and `~/.ssh/ops_runner_ci.pub` (public).
2. Put the **public** half on the droplet so it accepts this key — append
   `ops_runner_ci.pub` to the deploy user's `~/.ssh/authorized_keys` (see `deploy.md`).
3. Put the **private** half in the secret. Print it and copy the **entire** output,
   including the `-----BEGIN…-----` and `-----END…-----` lines:
   ```bash
   cat ~/.ssh/ops_runner_ci
   ```
   Paste that as the value of `OPS_RUNNER_SSH_KEY`.

If a deploy fails with `Permission denied (publickey)`, the public half isn't in the
droplet's `authorized_keys`, or the private half in the secret doesn't match it.

## Path filtering

A hand-maintained path filter on ops-runner's code is a silent footgun: forget a new import and a
change to it skips the workflow. So ops-runner's workflows have none; CI is limited by branch
instead, and work headed to `develop` is checked locally.

- **Deploy (`deploy-ops-runner.yml` / `deploy-ops-runner-staging.yml`): no path filter.**
  They run on **every merge to `main` / `develop`** respectively. A deploy is cheap,
  idempotent, and near-zero-downtime (`git reset` + `npm ci` + `pm2 restart` + health gate), so
  an occasional redeploy when nothing ops-runner-related changed is harmless — and there
  is nothing to keep in sync. Same reasoning for the staging app's `develop` trigger.
- **CI (`ci-ops-runner.yml`): PRs into `main` only, no path filter.** Every release
  (`develop` → `main`) and every hotfix into `main` runs it in full before prod. Feature PRs into
  `develop` don't run it.
- **Local: the Claude Code Stop hook** (`.claude/hooks/ops-runner-check.mjs`, registered in
  `.claude/settings.json`). When a turn ends and the branch (working tree against its merge-base
  with `origin/develop`, untracked files included) changes a file ops-runner loads, it runs
  `npm test`, `npm run test:pglite` and `npm run typecheck` in `ops-runner/` (about 1.5 minutes) and
  hands a failure back to Claude. "A file ops-runner loads" is `ops-runner/**`, `supabase/migrations/**`
  (a PGlite test reads one) and every file reached by following imports from `ops-runner/src`,
  computed on each run, so there is no list to maintain. A run is keyed on a hash of those files'
  contents (stored in the worktree's git dir): unchanged content is never re-checked, so a
  failure is reported once and a fix re-runs it. Needs `npm ci` at the root and in `ops-runner/`;
  without them it asks once, then lets the turn end. It runs the suites against the root's
  install, not the droplet layout or the boot smoke: CI on the `main` PR covers those.
- **`check-migrations.yml`: filtered to migrations and the check itself.** It only validates
  migrations a PR adds, so a PR without one can't fail it.

### ops-runner CI

Runs on every PR into `main`, in the droplet's layout first: `npm ci` in `ops-runner/`
only, the root `node_modules` linked to it (as `deploy.sh` does), then `npm test`,
`npm run test:pglite` and a boot smoke (the server started exactly as PM2 starts it, with
`DEMO_MODE=1`, until `/health` answers). A package the app code needs that ops-runner does not
declare fails twice: in `ownDependencies.test.ts` (the static import graph) and in the boot (the
real one). Only then does it install the root (`npm ci`) for the typecheck, which reads the app's
own type packages. Jest is transpile-only (`ops-runner/tsconfig.jest.json`, `isolatedModules`),
so the suite takes about a minute; `npm run typecheck` is the type gate (with a 6 GB heap: it type-checks the app's services and db too, and ran out at Node's 2 GB default).

### ops-runner test memory (why `NODE_OPTIONS` and the jest worker limits exist)

The Test step sets `NODE_OPTIONS: --max-old-space-size=4096`, and `ops-runner/jest.config.js`
sets `maxWorkers: 2` + `workerIdleMemoryLimit: "768MB"`. The suite once died at ~2 GB
(`Ineffective mark-compacts near heap limit`, exit 134) while a type-checking `ts-jest` compiled
every file; transpile-only removed the cause (a type-checking ts-jest runs out of memory at 4 GB
on the app's Drizzle schema alone). The limits stay as the bound. `maxWorkers: 2` is
load-bearing: with the runner's 2 cores, jest's default (`cpus - 1` = 1) can run in-band, and
`workerIdleMemoryLimit` has no worker to recycle.

### Gap: the Next app's test suite does not run in CI at all

Of the workflows above, **only `ci-ops-runner.yml` runs tests**, and it runs ops-runner's
(which reach the app's services through ops-runner's jobs, but not the app's own suites). `claude.yml` is the mention-bot, not a gate. So every
test under `app/`, `components/`, `services/`, `constants/`, and `hooks/` is
unguarded — which is why known failures can sit on `develop` unnoticed. Migrations
(`check-migrations.yml`) and staging health (`staging-health-gate.yml`) are gated;
app tests are the hole. Tracked in `docs/tech-debt.md`.

## Checks that are NOT workflows

Not everything worth gating belongs in Actions. `npm run build` runs a `prebuild`
step, `scripts/check-app-css-coverage.mjs`, which guards the App Router tree's
narrowed Tailwind `content` set (`tailwind.app.config.js` generates utilities from
only the ~546 files an import walk reaches, not the 2,436 the base config scans —
62% less CSS on the render-blocking path).

It lives in the build rather than a workflow because **the bundler cannot catch this
itself**: Tailwind's content scanning is a text scan, so a file it never reads simply
produces no utilities, and nothing downstream knows a class in the HTML has no rule.
CSS is not checked against markup by anything. Putting the check in `prebuild` means
every build is covered — local, preview and production — instead of only PRs, it costs
about 9s, and it needs no runner minutes.

## Notes

- `ci-ops-runner.yml` recreates `deploy.sh`'s root `node_modules → ops-runner/node_modules`
  link for its tests and boot smoke, so the app's code ops-runner runs resolves its packages
  from ops-runner's install exactly as on the droplet.
- Dependabot (`.github/dependabot.yml`) opens its npm bumps against `develop`
  (`target-branch`), so they reach `main` with a release like any other change. It reads that
  file from `main`, so a change to it takes effect after the next release.
- ops-runner uses Node 22+ (its `@supabase/supabase-js` realtime client needs native
  `WebSocket`); the CI workflow pins `node-version: 22`.

## The retired Pages Router code (`legacy/`)

`legacy/pages-router/` holds the retired Pages pages, routes and their tests. No workflow builds,
lints or tests it: it is excluded from `tsconfig.json`, `eslint.config.mjs`, `jest.config.js` and
`.vercelignore`, and `__tests__/legacyBoundary.test.ts` fails if anything imports it. A workflow
`paths:` filter never needs `legacy/` (docs/playbooks/page.md §17).
