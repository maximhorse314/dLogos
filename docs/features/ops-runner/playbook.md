# Playbook: ops-runner and worker

Two backend apps deployed separately: `ops-runner/` (DigitalOcean: the request-driven HTTP app,
and the podcast index process from the same code) and `worker/` (Railway: the episode breakdown and
fact check). Deploy: `deploy.md`; CI: `CI.md`. Side effects (Slack, in-app notifications, X lookups)
run here as one job (below); email is not an ops-runner concern (auth and welcome emails send from
`services/auth` on Vercel; Resend is deprecated and marked, see `docs/tech-debt.md`).

**The app reaches ops-runner through its ops-runner service** (`services/opsRunner/`), never
the ops-runner HTTP API or an admin API route directly: callers use its functions, and the
service decides whether work runs in process or is handed to ops-runner. Business logic both
sides need is one service, never two
([services.md §0](../../playbooks/services.md#0-services-own-the-business-logic)).

### ops-runner runs the app's services (since 2026-10-16)

- **Business logic is the app's.** A job imports `@/services/<feature>` (its `index.ts`) and runs it
  through `callService(service, input, effects)` (`@/lib/services/callService`): the database comes
  from `getDb()`, an unexpected error is reported and comes back as an `internal` AppError (log it
  with `errorMessage(err)`, `src/errorMessage.ts`, which prints the original), and side effects
  (search indexing, ...) go in `effects`. Never copy a service's rule into ops-runner; add the
  function to the service and call it.
- **Only ops-runner-only logic stays in `src/services`**: the LLM layer, structured generation and
  prompts assembly, the integrations (Slack, Linear, Attio, Airtable, PostHog, Drive, X, Podchaser,
  YouTube), the podcast index's vendor HTTP and loops (`src/podcastIndex/`: feeds, WebSub, Deepgram,
  the speaker prompts; its database work is `services/podcastIndex`, [playbook](../podcast-index/playbook.md)),
  the job store (`background_jobs`) and the Admin Write executor, the deprecated Resend sync. Its tables are read on Drizzle through `src/db.ts` (`getDb`), never supabase-js: ops-runner
  has no Supabase client (Storage goes through the app's `services/profilePhotoService`).
- **What ops-runner may import from the app:** `@/services`, `@/db`, `@/lib/errors`, `@/lib/services`,
  `@/constants`, `@/schemas`, `@/types`, `@/interfaces`; never `@/app`, `@/components`, `@/hooks`.
- **Dependencies:** every package the imported code needs at the top level is declared in
  `ops-runner/package.json` (the droplet installs nothing else). `src/__tests__/ownDependencies.test.ts`
  fails on an undeclared one or a forbidden import; CI runs the tests and a boot in the droplet's
  layout (`CI.md`).
- **Tests:** jest is transpile-only and runs no SQL (every `getDb()` refuses queries,
  `src/__tests__/setup/noDatabase.ts`; mock the service). Database code is tested on PGlite with
  node:test (`npm run test:pglite`, `src/__tests__/pglite/*.pglite.ts`; the app's own service tests
  are in `services/__tests__/pglite`). Every test starts with all live endpoints and keys cleared
  (`test-env.cjs`).
- **Environment:** `DATABASE_URL_POOLER` (the project's Supavisor session-mode URL, signed in as
  `dlogos_ops`: 60 s per statement, `deploy.md`, "The app's database roles") on each droplet app; `src/appEnv.ts` maps the droplet's names to the few app names services read
  (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED`).
- **Outside callers keep their contract** (CLAUDE.md §3 rule 14): ops-runner's HTTP API as the app's
  `services/opsRunner` client calls it (e.g. a seeding context may name the nominee by `x_handle`
  only) is resolved to profile ids at the edge, inside ops-runner.

### Side effects (MUST FOLLOW, since 2026-10-30)

A notification, a Slack post or an X lookup a write sets off is a **side effect**: the writer's
`effects` sends it, ops-runner's `side-effect` job runs it ([architecture](architecture.md#side-effects)).
No database trigger, `net.http_post` or edge function sends anything for new work.

- **Send:** `after(() => submitEffect(key, payload))` in the action's or route's `effects`
  (`services/opsRunner`; never throws, reports its own failure). Inside ops-runner:
  `submitSideEffect({ key, payload })` (`queue/jobs/sideEffect.ts`). The call site decides: a batch
  sends one effect for all its ids.
- **Add one:** (1) a key and a `.strict()` zod payload of ids in `constants/effect_registry.ts`
  (zod only; a person by profile id); (2) its database work as a service function with a PGlite test;
  (3) a handler in `ops-runner/src/services/effects/` with injected deps and a jest test, registered in
  `index.ts` `HANDLERS`; (4) an external call (Slack, X, any vendor) behind `externalSendsEnabled()`,
  recording `skipped` when off; our own rows are never gated; (5) every writer's `effects` sends it.
- **New writer of a table that has effects** (`nomination_signatures`, `profiles.x_handle`): send the
  effect, or say in the code why not (it read X itself). The trigger no longer covers you.

### Worker internals (`ops-runner/src/`)

`http/` (Express: `routes/`, `server.ts`, `respond.ts`), `queue/`
(`defineBackgroundJob`, `jobs/`, `registry.ts`), and `services/` (the same directory
pattern as app services). Durable, status-tracked jobs are declared through the
`defineBackgroundJob` factory; never construct `InMemoryQueue` in a route or handler.

### App ↔ worker boundary

The Next app calls `ops-runner` only through the server-side client in
`services/opsRunner/`. The worker is admin-only and authed with the shared API key;
no browser or frontend code calls it, and the key never enters the client bundle.

## Standalone Backend Services (`worker/`, `ops-runner/`)

Two backend apps live at the repo root and are deployed separately — `worker/` on **Railway**, `ops-runner` on a **DigitalOcean droplet** (see `deploy.md`) — they are **NOT** part of the Next.js/Vercel app. Each is its own npm project (own `package.json`, CommonJS + `tsx` + Jest) and is **excluded from the Next app's `tsconfig.json` and `.vercelignore`**. The Next app never imports them; ops-runner imports the app's services and database (above). Run/test/typecheck from **inside** the app directory.

- **`worker/`**: long-running poller of the `episode_jobs` table for `breakdown` and `factcheck` only (transcription and speaker naming moved to ops-runner's podcast index process). See `worker/README.md`.
- **`ops-runner/`**: request-driven tier for mission-critical / long-running work the Next serverless functions can't be trusted with: **seeding, admin tasks, notifications, scraping, LLM**. Started with `--run-mode=poll` (PM2 `<name>-index`) it is the **podcast index process** instead: feed detection, transcription, speaker naming and identification ([podcast index](../podcast-index/architecture.md)); it will absorb the worker's breakdown and fact check and retire `worker/`. **Side effects run here, email does not:** a write's Slack notices, in-app notifications and X lookups are ops-runner side effects (above); sign-in codes, email-change and welcome emails send from `services/auth` on Vercel; Resend is being removed (`docs/tech-debt.md`).

### Working in `ops-runner/`

```bash
cd ops-runner
npm install
DEMO_MODE=1 WORKER_API_KEY=dev npm start   # tsx src/main.ts on the demo database (PGlite)
npx tsx src/main.ts --run-mode=poll        # the podcast index process (idles while its settings row is off)
npm test                       # jest (transpile-only, no SQL)
npm run test:pglite            # the Drizzle code on PGlite (node:test)
npm run typecheck              # tsc --noEmit (needs the root install for the app's types)
```

- **Flow:** `POST /jobs/:type` → API-key auth (`x-api-key`, fail-closed) → `InMemoryQueue` (dedup + bounded concurrency) → handler → the app's services (`callService`) and ops-runner's integration services (`src/services/`: `slack`, `llm`, ...). `/health` is unauthenticated. Same `{success, error, data}` response shape as the Next API.
- **Add a durable, status-tracked job:** use the `defineBackgroundJob({ type, work, concurrency })` factory (`src/queue/defineBackgroundJob.ts`). It owns queue creation, registration, the `background_jobs` lifecycle, and `submit()`. Write a `work(payload) => JobOutcome` fn, declare the job in `src/queue/jobs/<name>.ts`, and call its `submit()` from the route. Callers depend only on the factory surface (`submit` + `getJob`) — never construct `InMemoryQueue` in a route/handler. (`src/queue/registry.ts` is just a pure Map; the generic `POST /jobs/:type` route still reads it.)
- **In-memory queues are not durable** — items are lost on restart/redeploy and not shared across instances. They are the *scheduler*; the `background_jobs` table is the durable *record* (status/result/error), so clients poll/re-submit. Durable delivery (a real message queue) is deferred — `defineBackgroundJob` is the single swap point.
- **LLM service** (`src/services/llm/`) is a typed `LLMProvider` (`generate(req) => {text, usage, raw}`) behind a pluggable provider registry + middleware seam (`withTiming`/`withLogging`); Claude/GPT/Grok wired to real SDKs. Add/remove a provider in `providers/` + `index.ts`.
- **AI Core** (generation) and **Admin Write API** (generic queued writes to seeded tables): see the "AI Core" and "Admin Write API" sections in `ops-runner/README.md`.

### Development guidelines (`ops-runner/`)

- **TDD.** Write the failing test first; keep `npm test` + `npm run typecheck` green before committing. Tests live in `ops-runner/src/__tests__/`.
- **Contract files** (`schemas/seeding/`, `schemas/admin-ops/`, `constants/*`) are imported by both through `@/`. `schemas/*` stays zod v3 (one copy of zod at runtime on the droplet).
- **Dependencies:** worker-only packages stay in `ops-runner/package.json`; so does every package the app code it runs needs (the droplet's only install). The Next `tsconfig.json`/`.vercelignore` exclude `ops-runner`.
- **Migrations:** new ones must pass `npm run migrations:check-order` (later than `main`/`develop` heads). New worker tables are **service-role only** (`REVOKE ... FROM public, anon, authenticated; GRANT ... TO service_role`).

### Deployment & maintenance (`ops-runner/`)

ops-runner runs as **two PM2 apps on one DigitalOcean droplet**: **prod**
(`ops-runner`, port 8080, tracks `main`, prod Supabase, used by the prod Next app) and
**staging** (`ops-runner-staging`, port 8081, tracks `develop`, **staging** Supabase, used
by **testnet**). Both deploy from the same scripts, selected by `OPS_RUNNER_BASE` /
`OPS_RUNNER_BRANCH`: prod auto-deploys on merge to `main`, staging on merge to `develop`;
a PR to `main` is gated on the staging app's `/health`. Staging **must** use the staging
Supabase project — the boot reaper fails in-flight jobs in whatever DB it points at. Full
procedure (incl. the single-app→two-app migration runbook), the whole-repo-clone +
`node_modules`-link rationale (ops-runner's install only, never the app's), the env
(`DATABASE_URL_POOLER`), networking, and job inspection all live in **`deploy.md`** at the repo root. Do not
duplicate deploy steps here.

### CI/CD (GitHub Actions)

All GitHub Actions workflows — their triggers, the required repo **secrets** (and how
to obtain each value), and when ops-runner CI runs (PRs into `main`; work into `develop` is checked by the local Claude Code Stop hook) — are
documented in **`CI.md`** at the repo root. When you add or
change anything under `.github/workflows/` (a trigger, path filter, secret, or job),
update `CI.md` in the **same** change so it never drifts from the workflows.

### Tech debt

Record tech debt **continually** — whenever you notice, defer, or knowingly take on debt while working, add a short entry to `docs/tech-debt.md` (the running log). Don't let it accumulate silently. (`docs/archive/legacy/tech-debt-2026-02-23-audit.md` is the historical 2026-02-23 audit.)
