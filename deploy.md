# Deployment

The single home for how this repo's services ship. Three deploy targets:

| Service | Target | Trigger | Config |
|---------|--------|---------|--------|
| Next app | Vercel | push to `main`/`develop`; any other branch on demand | Vercel project settings + `vercel.json` |
| `ops-runner` (prod) | DigitalOcean droplet | push to `main` | this doc + `ops-runner/deploy/` |
| `ops-runner` (staging) | same droplet, 2nd PM2 app | push to `develop` | this doc + `ops-runner/deploy/` |
| `worker/` | Railway (legacy: breakdown + fact check) | push to branch | `worker/railway.json` |
| Supabase (DB + functions) | Supabase staging/prod | push to `develop`/`main` | `.github/workflows/deploy-supabase-*` |

**Settings are changed by hand, never by an agent.** Hosting and infrastructure settings (Vercel's
function region, env vars, firewall and project settings; Supabase project settings; GitHub repo
and Actions settings; the droplet) change only through their dashboards, by an engineer, after
the lead's review, on previews as on production (CLAUDE.md §1 Safety). An agent recommends the
change and measures under the current settings.

**Vercel previews are on demand.** `vercel.json` `git.deploymentEnabled` deploys pushes to `main`
(prod) and `develop` (testnet) only; a push to any other branch, and so a PR, creates no
deployment (previews per PR cost too much). To preview a branch: Vercel dashboard → the project →
**Deployments** → **Create Deployment** → enter the branch name (or a commit SHA). It builds on
Vercel's runners with the Preview env vars and needs no token or secret. The rule is read from the
`vercel.json` of the commit being deployed, so a branch cut before this change keeps auto-deploying
until it merges `develop`.

---

## ops-runner → DigitalOcean droplet

### Why the whole repo must be checked out

`ops-runner` runs the app's own code: its jobs import the app's services and database layer
(`@/services/**`, `@/db/**`, `@/lib/errors`, `@/lib/services/callService`) and the contract files
(`@/constants/**`, `@/schemas/**`) straight from the repo root, through the `@/` alias (tsx reads it
from `ops-runner/tsconfig.json`, which PM2 names with `--tsconfig`). Consequences:

1. The droplet checks out the **whole repo**, not just `ops-runner/`.
2. **Only ops-runner's dependencies are installed; the Next app is never installed** (no root
   `npm ci`, no Next on the droplet). The app's code resolves its packages by walking up from its own
   directory, so the repo root's `node_modules` is a link to `ops-runner/node_modules` (`deploy.sh`
   creates it). Every package the app code ops-runner runs imports is therefore declared in
   `ops-runner/package.json` (drizzle-orm, postgres, zod, the SDKs, ...);
   `ops-runner/src/__tests__/ownDependencies.test.ts` fails when a service starts importing one that
   is not, and CI runs the tests and a boot smoke in exactly this layout (`CI.md`).
3. Services import no Next at runtime (the ESLint boundary rule); a Next-only helper stays behind a
   lazy `require` that only the Next app reaches.

### Topology

One droplet, **two** PM2 apps — production and staging side by side. No Docker, no TLS,
no build step. The apps are identical code from the same repo, separated only by their
**base dir**, **branch**, **port**, **PM2 name**, and **env file** (so each points at its
own Supabase project):

| Item | **prod** | **staging** |
|------|----------|-------------|
| PM2 app | `ops-runner` | `ops-runner-staging` |
| PM2 index app (`RUN_MODE=poll`) | `ops-runner-index` | `ops-runner-staging-index` |
| Base dir | `~/ops-runner` | `~/ops-runner-staging` |
| Branch | `main` | `develop` |
| Port | `8080` | `8081` |
| Supabase | production project | **staging** project |
| Consumer | prod Next app (Vercel) | **testnet** Next app |
| Auto-deploy on | push to `main` | push to `develop` |

Shared by both: fork mode, 1 instance (never cluster — `InMemoryQueue` dedup is
per-process); PM2 → `tsx --tsconfig ops-runner/tsconfig.json ops-runner/src/main.ts`; Node 22+
(floor: `@supabase/supabase-js` realtime needs native `WebSocket`).

**The index apps.** Each environment also runs `<name>-index`, the podcast index process
(started with `--run-mode=poll` by `ecosystem.config.cjs`, which wins over any `RUN_MODE` the
sourced env file sets): feed checker, transcription, speaker naming and identification, WebSub
renewal and a heartbeat, no HTTP. It runs the app's `services/podcastIndex` on the same
`DATABASE_URL_POOLER`, and idles while `app_configs.podcast_index_settings` is off. `deploy.sh`
restarts both apps. Its health: `GET /health/index` on the HTTP app (last heartbeat;
informational, never fails `/health`). Optional env for WebSub push: `OPS_RUNNER_PUBLIC_URL` (the
base URL hubs call back) and `WEBSUB_MASTER_SECRET` (`openssl rand -hex 32`). `DEEPGRAM_API_KEY`
goes in the env file (check presence only, never print the value, g35); without it, audio-only
episodes fail as `vendor_unconfigured` and publisher transcripts still work. See
[docs/features/podcast-index/architecture.md](docs/features/podcast-index/architecture.md).

> **Why separate Supabase projects (not optional).** `main.ts` runs a boot-time reaper
> that **fails every orphaned `background_jobs` row** in its project on each restart. If
> staging and prod shared one DB, every staging redeploy would cross-fail prod's
> in-flight jobs. Staging → staging project; prod → prod project.

### Podcast index cutover runbook

P1 (detection), P2 (transcription) and P3 (speakers) ship in one PR. Staging first, then
production on the owner's word. Do steps 1 to 4 together: between them a fan's Generate waits in
the queue.

1. **Deploy the worker first**, from a checkout of the PR's head:
   `railway up --service <episode-worker|episode-worker-staging> --detach`, linked inside `worker/`
   (a repo-root link breaks `npm ci`). It then claims only `breakdown` and `factcheck`; `transcript`
   and `speakers` jobs wait. Never the other way round: a `speakers` job the old worker wins renames
   the segments but writes no `episode_speakers` rows and queues no identification, and nothing runs
   it again; the old worker's reaper would also requeue the index app's long transcriptions.
2. **Merge.** The migrations (`20261028100000_podcast_index_tracking.sql`,
   `20261028110000_podcast_index_transcription.sql`, `20261028120000_podcast_index_speakers.sql`,
   reviewed by @arnob first, n13) apply through the deploy: `podcast_tracking` with the old
   `episode_watch` shows copied in, and the settings row (detection and transcription off, speakers
   on, profile creation on from two minutes spoken). The ops-runner deploy restarts both apps; the index app claims any
   waiting `speakers` jobs.
3. **Key.** Add `DEEPGRAM_API_KEY` to the env file and restart the index app:
   `pm2 restart <name>-index --update-env`.
4. **Turn on transcription:** `transcription.enabled = true` in
   `app_configs.podcast_index_settings` (admin action, SQL editor on that environment's dashboard).
5. **Check:** Generate one episode's breakdown in the Admin Hub. `transcript` and `speakers` are
   claimed by the index app (log `podcast-index: …`), `breakdown` by the worker;
   `episode_speakers` has rows for the episode and the transcript shows names.
6. **Detection and realtime.** Set `enabled: true` and `detection.enabled: true`, and
   `transcribe = true` on the tracked shows (staging: three shows only). Then the gates:
   `cd ops-runner && npx tsx src/scripts/podcast-index/detectionLatency.ts` (release →
   `first_seen_at` p50 ≤ 3 min over 3 days) and `transcriptionLatency.ts --hours 48` (coverage ≥ 97%,
   p50 release → transcribed ≤ 8 min, spend under cap, `sweepBreakdownJobs = 0`).
7. **Creation is on** (every named guest is linked or created by web search). On staging, spot-check
   the profiles it creates in `/admin` → Podcast index before turning speakers on in production; to
   pause it, set `speakers.creation.enabled = false` (admin action, SQL editor).
8. **Hosts registered before the surfaces go live.** A show's hosts are left out of its appearances only
   when they are in `podcast_hosts`: accept the host suggestions in `/admin` → Podcast index for each
   tracked show, or an unregistered co-host reads as a "Guest host" on their own show. Edit
   `app_configs.podcast_index_settings` as valid JSON: the public reads fall back on a non-number
   `publicMinConfidence`, but text that is not JSON fails the profile and podcast pages' reads.

Rollback: set `transcription.enabled = false` and `speakers.enabled = false` (the index app stops
claiming both) and redeploy the previous worker build, which transcribes and names speakers again.

### On-droplet layout

Two independent base dirs under the SSH login user — same shape, different env/branch:

```
~/ops-runner/                 # PROD base dir
  env                         # secrets + PORT=8080 — chmod 600, never committed
  app/                        # repo clone, tracks `main`
    node_modules -> ops-runner/node_modules   # symlink (deploy.sh creates it)
    ops-runner/node_modules                   # the only installed deps

~/ops-runner-staging/         # STAGING base dir
  env                         # secrets + PORT=8081 + OPS_RUNNER_APP_NAME=ops-runner-staging
  app/                        # repo clone, tracks `develop`
    node_modules -> ops-runner/node_modules
    ops-runner/node_modules
```

Each `env` lives one level **above** its clone, so `git reset --hard` never touches it.
`OPS_RUNNER_BASE` / `OPS_RUNNER_BRANCH` (set by the deploy workflow / your shell) pick
which base dir + branch a `deploy.sh` run targets; everything else (port, PM2 name,
Supabase target) comes from that base dir's `env` file.

### GitHub access — the repo is private (Deploy Key)

The droplet must authenticate to GitHub to clone/pull. Use a **read-only Deploy Key**
(an SSH key scoped to this one repo) — not a personal token. On the droplet, as the
deploy user:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "ops-runner-droplet"
cat ~/.ssh/github_deploy.pub        # add this to GitHub → repo → Settings → Deploy keys
                                    # (Add deploy key, leave "Allow write access" OFF)
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
ssh -T git@github.com               # expect: "Hi dLogosOrg/dLogos! You've successfully authenticated"
```

> If `ssh -T` greets you with `Hi <your-username>!` instead of `Hi dLogosOrg/dLogos!`,
> the public key was added to your **personal** GitHub account (Settings → SSH keys)
> rather than the **repo's Deploy keys**. It still works as long as that account can
> read the repo, but it grants the droplet your full account access instead of scoped
> read-only — prefer registering it under the repo's Deploy keys.

The provision/deploy scripts clone over **SSH** (`git@github.com:dLogosOrg/dLogos.git`)
by default, so once the Deploy Key is in place the clone just works. (To use HTTPS + a
token instead, set `OPS_RUNNER_REPO` to the HTTPS URL.)

### Two apps, selected by env

The same `provision.sh` / `deploy.sh` serve both apps. Three env vars pick which one a
run targets (defaults give prod):

| Var | prod (default) | staging |
|-----|----------------|---------|
| `OPS_RUNNER_BASE` | `$HOME/ops-runner` | `$HOME/ops-runner-staging` |
| `OPS_RUNNER_BRANCH` | `main` | `develop` |
| `OPS_RUNNER_ENV_TEMPLATE` (provision only) | `env.example` | `env.staging.example` |

The PM2 **name** (`OPS_RUNNER_APP_NAME`) and **port** are *not* passed on the command
line — they live in each base dir's `env` file (staging sets
`OPS_RUNNER_APP_NAME=ops-runner-staging` + `PORT=8081`), so `deploy.sh` (re)starts the right
PM2 process automatically. Auto-deploy: prod fires on push to `main`, staging on push to
`develop` (see *Continuous deploy*). To deploy either by hand, export its two vars and
run `deploy.sh`.

### First-time setup (run once)

**Three distinct SSH keys are involved — don't conflate them:**

| Key | Direction | Lives where |
|-----|-----------|-------------|
| Your personal key | you → droplet | added at droplet creation |
| **CI key** | GitHub Actions → droplet | private in GitHub secret `OPS_RUNNER_SSH_KEY`; public in the deploy user's `~/.ssh/authorized_keys` |
| **GitHub Deploy Key** | droplet → GitHub (pull repo) | on the droplet — see *GitHub access* above |

1. **Create the droplet + Reserved IP (DO console).** Ubuntu 22.04/24.04, add your
   personal SSH key. Assign a **DigitalOcean Reserved IP** and use it as `<DROPLET_IP>`
   everywhere below.

   > **Reserved IP — cost rule.** A Reserved IP is **free only while assigned to an
   > active droplet**. If you ever destroy or power off the droplet, you must also
   > **release the reservation** (DO console → Networking → Reserved IPs → Release) — an
   > unassigned-but-reserved IP is billed. Rule of thumb: tearing down the droplet means
   > releasing the Reserved IP in the same pass.

2. **Create the deploy login user** (recommended — smaller blast radius for the
   unattended CI key; or skip it and use `root`, setting `OPS_RUNNER_SSH_USER=root`).
   SSH in as root, then:
   ```bash
   adduser --disabled-password --gecos "" deploy && usermod -aG sudo deploy
   echo "deploy ALL=(ALL) NOPASSWD:ALL" | tee /etc/sudoers.d/deploy
   ```

3. **Install the CI key** so GitHub Actions can SSH in later. Generate it on your
   **local machine** (`ssh-keygen -t ed25519 -f ~/.ssh/ops_runner_ci -N ""`), then append
   the `.pub` to the deploy user's `authorized_keys` — from the **root** session, since
   `deploy` has no login yet:
   ```bash
   install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
   echo 'PASTE ops_runner_ci.pub HERE' >> /home/deploy/.ssh/authorized_keys
   chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys
   ```

4. **Set up GitHub access** as the deploy user — the read-only Deploy Key from
   *GitHub access* above (keygen → add to repo Deploy keys → `~/.ssh/config` →
   `ssh -T git@github.com`).

5. **Clone + provision the PROD app** as the deploy user:
   ```bash
   git clone --branch main git@github.com:dLogosOrg/dLogos.git ~/ops-runner/app
   ~/ops-runner/app/ops-runner/deploy/provision.sh
   ```
   Provision installs Node 22+/PM2, opens `ufw` for `8080` **and** `8081`, enables PM2
   on boot, and seeds an empty `~/ops-runner/env`. With no secrets yet it **stops before
   the first deploy** and prints the next steps — that is expected, not an error.

6. **Provision the STAGING app** (second base dir, `develop`, staging env template):
   ```bash
   export OPS_RUNNER_BASE=$HOME/ops-runner-staging
   export OPS_RUNNER_BRANCH=develop
   export OPS_RUNNER_ENV_TEMPLATE=env.staging.example
   git clone --branch develop git@github.com:dLogosOrg/dLogos.git "$OPS_RUNNER_BASE/app"
   "$OPS_RUNNER_BASE/app/ops-runner/deploy/provision.sh"
   unset OPS_RUNNER_BASE OPS_RUNNER_BRANCH OPS_RUNNER_ENV_TEMPLATE   # avoid leaking into the prod deploy below
   ```
   (Node/PM2/ufw are already done from step 5; this just clones `develop` and seeds
   `~/ops-runner-staging/env` from `env.staging.example`.)

7. **Fill secrets + deploy each app.** Edit each base dir's `env` (chmod 600):
   - **prod** `~/ops-runner/env` (template `env.example`): `WORKER_API_KEY`
     (`openssl rand -hex 32`), **`DATABASE_URL_POOLER`** = the **production** project's
     Supavisor **session-mode** URL (port 5432, see *Database* below), the **production**
     Supabase service-role pair (Storage: profile photos), LLM keys,
     and `RESEND_API_KEY` (full-access Resend key for contact sync). Do **not** set
     `DEBUG_RESEND_SYNC` here — prod sync is controlled by `RESEND_SYNC_ENABLED` in
     the Next app; leave the ops-runner default (off) unless explicitly debugging.
   - **staging** `~/ops-runner-staging/env` (template `env.staging.example`): a
     **distinct** `WORKER_API_KEY`, **`DATABASE_URL_POOLER`** = the **staging** project's
     session-mode URL (never production's: the boot reapers fail in-flight rows in whatever
     database it names), the **staging** Supabase service-role pair, LLM keys,
     and `RESEND_API_KEY` (same full-access key — Resend has one workspace). Set
     `DEBUG_RESEND_SYNC=true` here to enable contact sync on the testnet/staging droplet
     for debugging. It already pins `PORT=8081` + `OPS_RUNNER_APP_NAME=ops-runner-staging`.

   Milestone auto-posting also needs the five X vars — see *X (Twitter) posting
   credentials* below. They are optional: absent, the poster fails closed and posts
   nothing, which is the correct state until somebody deliberately turns it on.

   **Neither file holds a URL** — the droplet only listens on `PORT`; the URL is set on
   the Next-app side (step 9). Then deploy both:
   ```bash
   ~/ops-runner/app/ops-runner/deploy/deploy.sh                     # prod  → :8080
   curl -s http://localhost:8080/health                            # → {"success":true,...}

   OPS_RUNNER_BASE=$HOME/ops-runner-staging OPS_RUNNER_BRANCH=develop \
     ~/ops-runner-staging/app/ops-runner/deploy/deploy.sh           # staging → :8081
   curl -s http://localhost:8081/health                            # → {"success":true,...}
   pm2 status                                                       # both apps → online
   ```

8. **Add GitHub repo secrets** (turns on auto-deploy for **both** apps — same droplet,
   same key): `OPS_RUNNER_SSH_HOST=<DROPLET_IP>`, `OPS_RUNNER_SSH_USER=deploy` (or
   `root`), `OPS_RUNNER_SSH_KEY` = the **private** `ops_runner_ci` key (entire file, incl.
   the `BEGIN/END` lines), and optionally `OPS_RUNNER_SSH_PORT`.

9. **Wire the Next apps** — see *Networking & security* below. Prod Vercel →
   `http://<ip>:8080`; **testnet** Vercel → `http://<ip>:8081`, each with its matching
   `WORKER_API_KEY`.

10. **Make the staging checks required** (GitHub → repo Settings → Branches → branch
    protection for `main`): mark **`staging ops-runner health gate`** and **`ops-runner
    CI`** as required status checks so a PR to `main` can't merge unless staging is up and
    tests pass. (This is the one step that lives in GitHub settings, not in code.)

### Continuous deploy

Two deploy workflows, same droplet + same SSH secrets, no path filter (a deploy is
cheap/idempotent/near-zero-downtime, so this avoids any "keep a filter in sync with imports"
footgun; see `CI.md`):

- **`.github/workflows/deploy-ops-runner.yml`** — push to **`main`** → deploys **prod**
  (default base dir/branch).
- **`.github/workflows/deploy-ops-runner-staging.yml`** — push to **`develop`** → exports
  `OPS_RUNNER_BASE=$HOME/ops-runner-staging` + `OPS_RUNNER_BRANCH=develop` and deploys
  **staging**.

Both SSH in via `appleboy/ssh-action` and run `deploy.sh`, which: fetches + hard-resets
the target branch, `npm --prefix ops-runner ci` (ops-runner's deps only; never a root install),
refreshes the root `node_modules` link to them,
sources the base dir's `env`, **`pm2 restart <app> --update-env`** (first deploy: `pm2 start`
the ecosystem), `pm2 save`, then **health-gates** on that app's `/health` (a failing check
fails the job).

> **Env changes apply on deploy — via restart, not reload.** `deploy.sh` deliberately
> **restarts** (not `pm2 reload`): `pm2 reload --update-env` does **not** reliably refresh
> env vars, so a pure env-file edit (e.g. flipping `DEBUG_RESEND_SYNC`, rotating a key) would
> silently not take effect. So: **edit the droplet's `env` file → trigger a deploy (or
> `pm2 restart <app> --update-env` by hand) → applied.** Editing the file alone does nothing
> to the running process. (Fork-mode single instance → the restart is a sub-second blip.)

**Resend registry provisioning (prod only).** After the PM2 restart, the prod `deploy.sh`
runs `bootstrap-resend` (best-effort, non-fatal) so the Resend registry self-provisions on
every merge to `main` — creating any properties, global segments, and event definitions
missing from the shared Resend workspace. Staging is **not** auto-provisioned (there is a
single shared Resend workspace; an auto-run on `develop` would duplicate segments in it and
needlessly populate staging's `resend_segments`). For testnet debugging, run
`cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts` manually with the staging env.

- **Go-live:** before the first prod `bootstrap-resend` run, delete any testnet debug
  segments created during testnet testing from the shared Resend workspace so prod's first
  provision creates the globals cleanly (no duplicates).
- **Adding a new global segment:** add it to `GLOBAL_SEGMENTS` in
  `constants/resend/segments.ts` (the registry — never a migration, never a manual
  dashboard create); the next merge to `main` provisions it automatically.

A third workflow, **`.github/workflows/staging-health-gate.yml`**, runs on every **PR to
`main`** and curls `http://<host>:8081/health` (reusing `OPS_RUNNER_SSH_HOST`) — it
blocks the promotion to prod if the staging app it was validated against is down.

Required GitHub repo secrets: `OPS_RUNNER_SSH_HOST`, `OPS_RUNNER_SSH_USER`,
`OPS_RUNNER_SSH_KEY`, and optionally `OPS_RUNNER_SSH_PORT` (default 22). The health gate
needs only `OPS_RUNNER_SSH_HOST`.

Manual fallback: SSH in and run the matching `deploy.sh` (staging needs its two
`OPS_RUNNER_*` vars exported first).

### Networking & security

`ufw` allows `OpenSSH` + `8080/tcp` (prod) + `8081/tcp` (staging). Both ports are open to
`0.0.0.0` because Vercel's egress IPs are dynamic and can't be allowlisted; the
**`WORKER_API_KEY` is the only gate**, and traffic is **plaintext HTTP**. This is a known
weakness, tracked in `docs/tech-debt.md` ("ops-runner droplet transport is plaintext HTTP
+ a shared symmetric key"): the target is HTTPS + asymmetric (RSA) request signing or
mTLS. With two apps there are now two open ports and two keys to rotate.

Wire the Next apps (config, not code) — the app calls ops-runner only through
`services/opsRunner/client.ts`:

| Next app | `OPS_RUNNER_URL` | `WORKER_API_KEY` |
|----------|------------------|------------------|
| Production (Vercel prod env) | `http://<reserved-ip>:8080` | the **prod** key |
| **testnet** (Vercel testnet/preview env) + local `.env.local` | `http://<reserved-ip>:8081` | the **staging** key |

A URL/key mismatch surfaces as an auth error from the seed route.

### Adding a new import from the app

Nothing to sync. ops-runner imports the app's code by the `@/` alias where it uses it (tsc follows
the imports; there is no include list or re-export bridge). Two guards hold the line, both in
`npm test`: a package the imported code needs must be in `ops-runner/package.json` `dependencies`
(`ownDependencies.test.ts`), and ops-runner's own files may import only `@/services`, `@/db`,
`@/lib/errors`, `@/lib/services`, `@/constants`, `@/schemas`, `@/types` and `@/interfaces`.

### Side effects' external sends (vote notices, X lookups)

A write's Slack notices and X profile lookups run in ops-runner's `side-effect` job
(`docs/features/ops-runner/architecture.md`, "Side effects"); since `20261030110000` /
`20261030110100` no database trigger calls an edge function for them. Set per base dir's `env`,
then `pm2 restart <app>`:

| Var | Notes |
|-----|-------|
| `EFFECTS_EXTERNAL_SENDS` | `true` / `false` overrides. **Unset = on only when `app_configs.environment` is `production`**, so staging (testnet) posts nothing to Slack and spends nothing on Apify. To rehearse on staging, set `true`: it posts to the real vote channel (`constants/slackChannels.ts`), so warn the channel first |
| `APIFY_API_TOKEN` | Already listed in the README; the X lookup (`profile.xHandleSet`) needs it on prod |

Vote notices post as the campaign-ops bot (`CAMPAIGN_OPS_SLACK_BOT_TOKEN`, already set) to
#podcast-votes-and-nominations, by the id in `constants/slackChannels.ts` (no env var). **Invite the bot to
that channel once** (`/invite @<bot>`), or every post fails `not_in_channel` (recorded on the job).

In-app notifications (NOMINATION_SIGNED, NOMINATION_MILESTONE) are our own rows and are never
gated. Every run is a `background_jobs` row of type `side-effect` with what it sent or skipped.

### X (Twitter) posting credentials

Milestone auto-posts (`docs/features/admin-hub/architecture.md`) go out from ops-runner as
@dlogosxyz, so the droplet needs OAuth 1.0a **user-context** credentials. Add these to
each base dir's `env` (`~/ops-runner/env`, `~/ops-runner-staging/env`), then
`pm2 restart <app>`:

| Var | Notes |
|-----|-------|
| `TWITTER_API_KEY` | Consumer key |
| `TWITTER_API_SECRET` | Consumer secret |
| `TWITTER_ACCESS_TOKEN` | Access token for the posting account |
| `TWITTER_ACCESS_SECRET` | Access token **secret**. **The name differs from the Supabase project secret**, which is `TWITTER_ACCESS_TOKEN_SECRET`. Same value, two names — copy the value, not the key |
| `X_POSTING_ENABLED` | `true` to arm the deploy. **Default off**, and opt-in by exact string, so a droplet that has never heard of it does not post |

**All four credentials or none.** A partial set fails closed inside
`services/x/client.ts` rather than producing a request X will reject.

**There are TWO kill switches and both must be on.** `X_POSTING_ENABLED` is the
deploy's (this file); `milestone_tweet_config.x_posting_enabled` is the admin's
(the hub's Settings tab, default false). Either one off means nothing goes out.
`milestone_tweet_config.test_mode` is a third, softer state: the poster records a
`test_mode` row and sends nothing.

**ARM THE DROPLET FIRST, THEN FLIP THE DB SWITCH.** Set `X_POSTING_ENABLED=true`
(plus the four credentials) and `pm2 restart` BEFORE an admin turns
`x_posting_enabled` on in the hub. In the other order the DB switch releases events
to a poster that cannot send: every one is requeued as `posting-disabled-env`, which
costs no attempt and is the right behaviour, but the events pile up `pending` and
the hub shows a live switch with nothing happening and no error anywhere. Flipping
the DB switch is also the moment the pending backlog is written off as history
(`flip_x_posting`), so the milestones detected while the droplet was unarmed are
spent whether or not anything was sent. Arming the droplet on its own posts nothing,
which is what makes it the safe half to do first.

**Staging and prod post as the SAME account** — there is no test X account — so an
armed staging droplet tweets from @dlogosxyz for real. Leave `X_POSTING_ENABLED`
unset on staging unless you are deliberately running a live rehearsal, and use
`test_mode` for anything that does not need a real tweet.

`TWITTER_USER_ID` is optional: the reconcile sweep reads the posting account's own
timeline and falls back to `GET /2/users/me` when it is unset.

### Inspect / replay jobs

Every generation + write job is a row in `background_jobs` (status, payload, result,
error, stats, timings). Generation: `POST /ai/generate` → poll `GET /ai/generations/:id`.
Writes: `POST /admin/write` → poll `GET /admin/writes/:id`.

### Architecture diagram

```mermaid
flowchart LR
  Main[merge to main] --> GHp[deploy-ops-runner.yml]
  Dev[merge to develop] --> GHs[deploy-ops-runner-staging.yml]
  GHp -- "ssh (appleboy)" --> Drop
  GHs -- "ssh (appleboy)" --> Drop

  subgraph Drop[DO droplet — one host, two PM2 apps]
    direction TB
    PM2p[(PM2: ops-runner :8080\nbase ~/ops-runner · main)]
    PM2s[(PM2: ops-runner-staging :8081\nbase ~/ops-runner-staging · develop)]
  end

  VercelP[Next app — prod] -- "http://ip:8080\nx-api-key: prod key" --> PM2p
  VercelT[Next app — testnet] -- "http://ip:8081\nx-api-key: staging key" --> PM2s
  PM2p --> SBp[(Supabase prod)]
  PM2s --> SBs[(Supabase staging)]

  PRmain[PR → main] -. "staging-health-gate.yml\ncurl :8081/health" .-> PM2s
```

---

## Migrating an existing single-app droplet to two apps

If your droplet already runs the **single** `ops-runner` app (port 8080) and you want to
add staging without rebuilding the box, do this **as the deploy user**. The prod app is
untouched the whole time.

1. **Pull the new deploy scripts into the prod clone** (they're branch content, so a
   normal deploy delivers them):
   ```bash
   ~/ops-runner/app/ops-runner/deploy/deploy.sh        # picks up env.staging.example, ufw 8081, etc.
   ```

2. **(Optional) Clean up any earlier ad-hoc `develop` experiment.** If you previously
   brought the *prod* clone up on `develop` via `OPS_RUNNER_BRANCH`, put it back on `main`
   so prod tracks prod again:
   ```bash
   unset OPS_RUNNER_BRANCH
   ~/ops-runner/app/ops-runner/deploy/deploy.sh        # resets ~/ops-runner/app to origin/main
   ```
   If you ever started a stray PM2 process under a different name, remove it so only the
   two canonical apps remain:
   ```bash
   pm2 list                                            # inspect
   pm2 delete <stray-name> && pm2 save                 # only if it isn't ops-runner / ops-runner-staging
   ```

3. **Provision the staging base dir** (clones `develop`, seeds `~/ops-runner-staging/env`
   from `env.staging.example`, opens ufw 8081 — Node/PM2 already present):
   ```bash
   export OPS_RUNNER_BASE=$HOME/ops-runner-staging
   export OPS_RUNNER_BRANCH=develop
   export OPS_RUNNER_ENV_TEMPLATE=env.staging.example
   git clone --branch develop git@github.com:dLogosOrg/dLogos.git "$OPS_RUNNER_BASE/app"
   "$OPS_RUNNER_BASE/app/ops-runner/deploy/provision.sh"
   ```

4. **Fill `~/ops-runner-staging/env`** — a distinct `WORKER_API_KEY` and the **staging**
   Supabase service-role pair (it already pins `PORT=8081` +
   `OPS_RUNNER_APP_NAME=ops-runner-staging`). Then bring staging up:
   ```bash
   "$OPS_RUNNER_BASE/app/ops-runner/deploy/deploy.sh"
   curl -s http://localhost:8081/health                # → {"success":true,...}
   unset OPS_RUNNER_BASE OPS_RUNNER_BRANCH OPS_RUNNER_ENV_TEMPLATE
   pm2 status                                          # expect BOTH ops-runner (8080) + ops-runner-staging (8081) online
   ```

5. **GitHub + Vercel.** The existing SSH secrets already cover the staging deploy
   workflow (same droplet). Mark the staging checks **required** on `main` (step 10 of
   first-time setup), and point the **testnet** Next app at `http://<ip>:8081` with the
   staging key.

> **Full teardown** (rare): `pm2 delete ops-runner ops-runner-staging && pm2 save`, then
> `rm -rf ~/ops-runner ~/ops-runner-staging`. If you also destroy the droplet, **release
> the Reserved IP** (see the cost rule above).

---

## Rebuilding both apps from a clean slate (wipe + reprovision)

When the droplet's apps need a from-scratch redo — corrupted clone, leftover stray PM2
processes, or you just want a clean rebuild — wipe both base dirs and reprovision. This
keeps the box itself (deploy user, **GitHub Deploy Key**, `~/.ssh/config`, Node/PM2,
ufw); only the two app dirs + PM2 processes are rebuilt. Run **as the deploy user**.

Have ready first: a prod and a **distinct** staging `WORKER_API_KEY` (`openssl rand -hex
32`), the **prod** and **staging** Supabase service-role pairs (staging MUST be the
staging project — the boot reaper fails in-flight jobs in whatever DB it points at), and
the LLM/Slack keys. The wipe deletes the filled-in `env` files, so you re-fill them.

1. **Tear down** the PM2 apps + base dirs, and persist the empty list so a reboot can't
   resurrect them:
   ```bash
   pm2 delete ops-runner ops-runner-staging 2>/dev/null || true
   pm2 list                                   # delete any other stray ops-runner process too
   pm2 save
   rm -rf ~/ops-runner ~/ops-runner-staging
   ```

2. **Reprovision PROD** (`~/ops-runner`, `main`, :8080). Seeds an empty `env` from
   `env.example` and **stops before deploy** (empty `WORKER_API_KEY`) — that's expected:
   ```bash
   git clone --branch main git@github.com:dLogosOrg/dLogos.git ~/ops-runner/app
   ~/ops-runner/app/ops-runner/deploy/provision.sh
   ```

3. **Reprovision STAGING** (`~/ops-runner-staging`, `develop`, :8081):
   ```bash
   export OPS_RUNNER_BASE=$HOME/ops-runner-staging
   export OPS_RUNNER_BRANCH=develop
   export OPS_RUNNER_ENV_TEMPLATE=env.staging.example
   git clone --branch develop git@github.com:dLogosOrg/dLogos.git "$OPS_RUNNER_BASE/app"
   "$OPS_RUNNER_BASE/app/ops-runner/deploy/provision.sh"
   unset OPS_RUNNER_BASE OPS_RUNNER_BRANCH OPS_RUNNER_ENV_TEMPLATE   # don't leak into the prod deploy
   ```

4. **Fill both `env` files** (`chmod 600`): `~/ops-runner/env` (prod key + **prod**
   Supabase pair + LLM keys) and `~/ops-runner-staging/env` (the **distinct** key +
   **staging** Supabase pair; it already pins `PORT=8081` +
   `OPS_RUNNER_APP_NAME=ops-runner-staging`). Neither file holds a URL.

5. **Deploy both + verify** — both apps online, list persisted across reboots:
   ```bash
   ~/ops-runner/app/ops-runner/deploy/deploy.sh
   curl -s http://localhost:8080/health                            # → {"success":true,...}

   OPS_RUNNER_BASE=$HOME/ops-runner-staging OPS_RUNNER_BRANCH=develop \
     ~/ops-runner-staging/app/ops-runner/deploy/deploy.sh
   curl -s http://localhost:8081/health                            # → {"success":true,...}

   pm2 status && pm2 save
   ```

GitHub repo secrets, `main` branch protection, and the Vercel `OPS_RUNNER_URL`/key wiring
are **unchanged** by a rebuild — re-verify them only if the droplet IP or the keys changed
(see *First-time setup* steps 8–10).

---

## worker/ → Railway (legacy: breakdown + fact check)

The `worker/` episode-pipeline poller remains a separate Railway service in
*isolated monorepo* mode (**Root Directory = `worker`**, config in
`worker/railway.json`). It is self-contained, so unlike `ops-runner` it does not need
the whole-repo checkout. Since the podcast index it claims only `breakdown` and `factcheck`;
transcription and speaker naming run in ops-runner's index app (see the podcast index cutover
runbook above).
Over time the rest of its loop is intended to move into `ops-runner` and `worker/` retired.

---

## Database / Supabase

### MUST FOLLOW: Never apply changes directly to Staging or Production

Do **not** run migrations, SQL, or any schema/data changes directly against the
Staging (`nlwezarmekvpiyifvudk`) or Production (`dicjduxihmitmrniptqe`) Supabase
projects. To test database changes, create a **Supabase preview branch** and point
the environment at the branch database. Staging/Production only ever receive changes
through the normal merge → deploy workflows (`develop` → staging, `main` → production).

### MUST FOLLOW: `DATABASE_URL_POOLER` is required in every environment

The Next app reads and writes Postgres only through Drizzle (`db/client.ts`, docs/playbooks/services.md
§3); since 2026-10-16 there is no supabase-js fallback and no `hasDb()`. Without
`DATABASE_URL_POOLER`, `getDb()` throws and every page read, Server Action and service-backed route
fails (cached reads degrade to their empty shapes and are held seconds). Set it, server-only, to the
environment's own Supabase **transaction pooler** URL (port 6543), signed in as `dlogos_web`
(user `dlogos_web.<project-ref>`; see "The app's database roles" below):

| Environment | Value |
|---|---|
| Vercel Production | the production project's pooler URL |
| Vercel Preview / testnet | the staging project's pooler URL (or a preview branch's) |
| Local dev (`.env.local`) | the staging project's pooler URL, or no database at all: demo mode (`DEMO_MODE=1 NEXT_PUBLIC_DEMO_MODE=1`, PGlite) |
| ops-runner droplet (prod and staging apps) | the matching project's Supavisor **session-mode** URL (port 5432), signed in as `dlogos_ops`: a long-lived process that keeps its pool of 5, with full Postgres semantics (session state, advisory locks); the direct `db.<ref>` host is IPv6-only without the add-on. Prod app → production project, staging app → staging project |
| CI builds (`aeo-audit.yml`, `perf-profile.yml`) | none: they build in demo mode |

`next build` reads it too (the `"use cache"` lists and saved pages are built from Postgres). A
build without it, outside demo mode, ships empty lists held for seconds.

### The app's database roles

Each caller signs in as its own role, which carries its statement and lock limits
(`20261029180000_app_database_roles.sql`, docs/playbooks/services.md §3): the Next app as `dlogos_web`
(8 s), ops-runner as `dlogos_ops` (60 s). The migration creates them without a password, so nothing
changes until an engineer switches an environment by hand, Staging first:

1. In that project's SQL editor: `ALTER ROLE dlogos_web WITH PASSWORD '<new secret>';` and the same
   for `dlogos_ops` (a password manager's random value; never in a file, a log or a chat).
2. Check the role signs in through the pooler, before any app uses it:
   `psql "postgresql://dlogos_web.<project-ref>:<secret>@<pooler-host>:6543/postgres" -c "select current_user, current_setting('statement_timeout')"`
   reads `dlogos_web | 8s`.
3. Vercel: `DATABASE_URL_POOLER` (Production, or Preview for Staging) takes that URL; redeploy. The
   droplet: ops-runner's `DATABASE_URL_POOLER` takes the session-mode URL as `dlogos_ops.<project-ref>`
   (port 5432); restart the app.
4. Check: `select usename, count(*) from pg_stat_activity group by 1` shows `dlogos_web` and
   `dlogos_ops`; a page loads, a Server Action writes, an ops-runner job runs.

Rollback: the old `postgres` URL back in the env var and a redeploy (or restart). The roles stay.

### Deploy workflows

`.github/workflows/deploy-supabase-to-staging.yaml` (on push to `develop`) and
`deploy-supabase-to-production.yaml` (on push to `main`) run `supabase db push
--include-all` plus changed-function deploys against that environment's project.

### The search sync's switch

`scripts/search-sync/run.mjs` (the Elasticsearch sync, run by a timer outside CI) reads
`app_configs.search_sync_mode` before every run: `on`, `incremental` (no full rebuild; a running one
stops within ~10 s) or `off`. It is seeded `off` (`20261029170000_search_sync_mode_off.sql`), so after
that release the sync stays paused until an engineer sets it to `on` in that environment's SQL editor.
Set it to `off` before a release that builds an index on `podcasts` or `profiles`, and whenever the
database is under disk pressure. The machine running the timer must run this repo's script at
`main` (older copies ignore the switch). Details: `scripts/search-sync/README.md`.

### The episode catalog sync's switch

`app_configs.episode_catalog_sync_mode` gates the catalog sync a podcast or episode page visit starts
(`services/episodes` `refreshEpisodeCatalog`): `on` (a missing row too) or `off` (a visit writes
nothing; an unknown value or a failed read is `off`). Every migrated database starts `off`, local
resets and preview branches included; turn it `on` there to test the sync. It is seeded `off`
(`20261030100000_episode_catalog_sync_mode_off.sql`) after the sync was ~15 % of production database
time on 2026-10-30. The podcast index and the `sync-watched` cron are not gated. Turn it on in that
environment's SQL editor once the fixes in Linear BLD-2597 ship:
`update public.app_configs set value = 'on', updated_at = now() where key = 'episode_catalog_sync_mode';`

### Storage

Bucket settings and `storage.objects` policies are migrations like any other schema change
(`20261020110000_storage_uploads_config.sql`: the private `uploads-pending` staging bucket, size and
MIME limits on `uploads-pending` / `feedback-attachments` / `avatars`, the open `feedback-attachments`
policies dropped). Design and the path-by-path policy table: `docs/features/uploads/architecture.md` §4.

Not settable in SQL, so set it by hand on every project (staging and production): **the project-wide
upload limit must be ≥ 25 MB** (dashboard: Storage → Settings, or the Management API
`PATCH /v1/projects/{ref}/config/storage` with `fileSizeLimit`; default 50 MB). `supabase config push`
would carry `config.toml`'s `[storage] file_size_limit`, but that step fails on the `[remotes.*]`
blocks today (it is `continue-on-error`), so do not rely on it.

### Edge Function secrets for the pg_cron → ops-runner bridges

`pg_cron` cannot hold a secret, so a handful of Edge Functions exist purely to bridge a
scheduled `net.http_post` (SQL) into an authenticated call to ops-runner. Each one reads
`OPS_RUNNER_URL` + `WORKER_API_KEY` from `Deno.env` and 503s (loudly, in its own logs) if
either is missing, rather than posting nowhere. Set them per project:

```
supabase secrets set OPS_RUNNER_URL=... WORKER_API_KEY=... --project-ref <ref>
```

Current bridges: `polls-generate-trigger` (`generate_polls_batch()`, see
`docs/features/polls/architecture.md`) and `milestone-dispatch`, which serves **two** schedules
off one function and one pair of secrets:

| SQL function | Body | ops-runner route | Cadence |
|---|---|---|---|
| `dispatch_milestone_events()` (`…/20260820100003_milestone_detection.sql`) | `{eventIds: […]}` | `/jobs/milestone-post` | every 5 min |
| `dispatch_milestone_reconcile()` (`…/20260820100005_milestone_reconcile_cron.sql`) | `{reconcile: true}` | `/jobs/milestone-reconcile` | every 30 min |

One function rather than two so there is one place to set the secrets; a project where
only one of a pair was set would half-work. See `docs/features/admin-hub/architecture.md`.

Without the secrets set, all of these fail closed — the scheduled sweeps still run and
still claim/accumulate their queues, they just can't reach ops-runner yet. For the
reconcile bridge specifically, failing closed means `ambiguous` posts stay ambiguous:
nothing is lost, but nothing is resolved either, and the 24-hour matching window passes.

**Owed manual step (phase 3b):** `podcast-nomination-votes-notifier` was deleted from
this repo — its trigger went in `20260820100002` and its tables in `20260820100004`, so
it now reads dropped tables. The deploy workflow skips deleted functions rather than
removing them, so the already-deployed copy is still live and unauthenticated on both
projects until somebody runs
`supabase functions delete podcast-nomination-votes-notifier --project-ref <ref>`.
Its Supabase secrets (`TWITTER_*`, `SLACK_PODCAST_NOMINATION_VOTES_WEBHOOK_URL`) are
shared with other functions — `nomination-signatures-slack-notifier` reads the same
Slack webhook — so do NOT unset them. (Since 2026-10-30 that notifier has no caller, and the webhook's
value also goes on the prod droplet: "Side effects' external sends" above.)

### Auth emails: switching the Send Email hook off (owed manual step)

Since `20261030120000` the auth emails (the sign-in code, the email-change link, the welcome) are
sent by `services/auth` on Vercel through Resend; Supabase Auth still mints and verifies the codes
(`auth.admin.generateLink`). Before the release, check on Vercel that `RESEND_API_KEY` (the
newsletter's) can send from `updates.dlogos.xyz` and that `SUPABASE_SERVICE_ROLE_KEY` is set. Then
the engineer, in the dashboard (no agent; the lead's review):

1. **Staging:** Authentication → Hooks → Send Email hook → disable. Walk a new-address sign-in, an
   existing-address sign-in and an email change: each email arrives once, from our templates.
2. **Production:** the same, after the release that carries `20261030120000` is live.
3. Set `[functions.auth-send-email] verify_jwt = true` in `supabase/config.toml` (a PR; the deploy
   workflow pushes it), like `deep-login-email-sender` already is. Never delete either function.

Until step 1 the hook stays on and harmless: nothing in the app calls `signInWithOtp` or
`updateUser({ email })` any more, so it receives nothing. `docs/features/auth/architecture.md`
("The auth emails").

### Migration timestamp ordering (CI-gated)

Migrations apply in **timestamp order** (`supabase/migrations/<14-digit-timestamp>_name.sql`),
and deploys use `supabase db push --include-all`, which applies *every* pending
migration regardless of order — so an out-of-order file silently runs behind already
-applied migrations. Before opening/updating any PR that adds a migration, run
`npm run migrations:check-order` (set `MIGRATION_BASE=<remote>` if your local remote
isn't `origin`; in this repo it is `dLogos`). The CI workflow
`.github/workflows/check-migrations.yml` runs the same check on every PR that touches a migration, to
`main`/`develop` and **blocks merge** on failure. Fix timestamps; never merge around it.

## Stripe — the webhook endpoint's `enabled_events` (PRE-MERGE STEP)

**P4 changed which Stripe events pledging listens to, and a Stripe endpoint only
delivers the events it is subscribed to.** If the production endpoint carries a curated
`enabled_events` list rather than "all events", the new listeners are DARK on deploy and
nothing errors — Stripe never sends the event, so there is no log line, no failed
delivery and no alert. Update the endpoint in the Stripe dashboard (Developers →
Webhooks → the dLogos endpoint → *Update details* → *Select events*) **in the same
change window as the merge**, for BOTH the live and test endpoints.

| Event | Added / removed | What breaks if it is missing |
|---|---|---|
| `refund.created` | **added** | R6's refund ledger. No refund is recorded at all. |
| `refund.updated` | **added** | A pending refund never settles in our ledger, so a refunded pledge never transitions. |
| `refund.failed` | **added** | A refund rejected by the bank is never recorded, and a settled refund reversed afterwards leaves the pledge claiming money was returned. |
| `charge.refunded` | **removed** | Nothing — it is no longer handled. But see the row below before removing it from the endpoint. |
| `payment_method.automatically_updated` | **added** | R3's card-brand change. A brand change silently keeps charging under a cardholder agreement it voided. |
| `setup_intent.setup_failed` | **added** | A card that fails to save leaves the pledge with no arming refusal recorded, so the fan is told nothing. |

**`charge.refunded` was the ONLY handler for boost refunds.** Boosts are a live
production feature and their refunds ride the same events as pledges, so removing
`charge.refunded` from the endpoint without adding the three `refund.*` events stops
boost refunds being handled altogether. Add the new events BEFORE removing the old one,
and note that a boost is marked refunded only on a `refund.*` event whose status is
`succeeded` and whose charge is fully refunded — the semantics `charge.refunded` used to
imply on its own.

**Verify after deploying**, because a missing subscription is invisible from our side:
in the Stripe dashboard the endpoint's event list is authoritative; issue a test-mode
refund and confirm a `podcast_pledge_transactions` row appears for it.
