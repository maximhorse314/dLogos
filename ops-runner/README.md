# dLogos ops-runner

A standalone backend service for mission-critical / long-running work the Next.js
serverless functions can't be trusted with: seeding, admin tasks, emails &
notifications, scraping, and LLM work. Deployed separately on a DigitalOcean droplet (see `deploy.md` at the repo root).

Sibling to `worker/` (the DB-polling episode pipeline). The HTTP app is
request-driven. A second app from the same code, started with `--run-mode=poll`,
is the **podcast index process** (see below); it has taken over transcription
and speaker naming from `worker/`, which now runs only `breakdown` and
`factcheck` and will be retired once those move here too.

## How it works

An Express server receives authenticated requests and drops them into in-memory
dedup queues that drain with bounded concurrency. Job handlers run the **app's own
services** (`@/services/<feature>`, through `callService`, on the app's Drizzle client) for
everything the app also knows (votes, people, catalysts, polls, milestones, episodes,
seeding data), and ops-runner's integration services (`src/services/`: LLM, Slack, X, Linear,
...) for the rest. See `docs/features/ops-runner/playbook.md`.

```
HTTP (x-api-key) -> POST /jobs/:type -> InMemoryQueue (dedup) -> handler -> Services
```

### In-memory queue tradeoff

Queues are in-memory only: **items are lost on restart/redeploy** and are not
shared across instances. Use this for fire-and-forget work whose source of truth
lives elsewhere (Postgres) and whose caller can retry. Durable, must-not-drop
work should use a DB-backed queue (e.g. `worker/`'s `episode_jobs`).

## Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | none | Liveness check |
| POST | `/jobs/:type` | `x-api-key` | Enqueue a job; `202 {success,data:{type,deduped}}`. `404` for unknown type. |
| POST | `/effects` | `x-api-key` | One side effect `{ key, payload }` (`constants/effect_registry.ts`; the app's `submitEffect`) as a `side-effect` job; `202 {jobId,deduped}`, `400` for a key or payload the registry refuses. Design: `docs/features/ops-runner/architecture.md`, "Side effects" |

Auth: send `x-api-key: <WORKER_API_KEY>`. The server fails closed — it refuses to
start if `WORKER_API_KEY` is unset.

## Adding a job

1. Build a handler and an `InMemoryQueue` for it.
2. `register({ type, queue, dedupeKeyOf })` in `src/queue/registry.ts`.

## Environment variables

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `WORKER_API_KEY` | yes | — | Operator-generated; server won't start without it |
| `PORT` | no | `8080` | Read from the droplet env file |
| `RUN_MODE` | no | `http` | `poll` starts the podcast index process instead of the HTTP server. A `--run-mode=` argument wins over the env var, which is how PM2 starts `<name>-index` from the shared env file |
| `QUEUE_CONCURRENCY` | no | `2` | Default per-queue concurrency |
| `DATABASE_URL_POOLER` | **yes** | — | The project's Supavisor **session-mode** URL (port 5432): the app's Drizzle client (`db/client.ts`). Unset, every job fails. Demo mode (`DEMO_MODE=1`) uses PGlite instead |
| `SUPABASE_URL` | for profile photos | — | Storage only (mapped to the app's `NEXT_PUBLIC_SUPABASE_URL` by `src/appEnv.ts`) |
| `SUPABASE_SERVICE_ROLE_KEY` | for profile photos | — | Service-role key, never anon (Storage uploads) |
| `APIFY_API_TOKEN` | for X profile lookups | — | Read by the app's `services/apify` |
| `ELASTICSEARCH_NODE` / `ELASTICSEARCH_API_KEY` | for podcast search + indexing | — | Read by the app's `services/search` |
| `SLACK_WEBHOOK_URL` | when used | — | Incoming webhook URL |
| `EFFECTS_EXTERNAL_SENDS` | no | production only | Side effects' external sends (Slack, X lookups): `true` / `false` override; unset = on only when `app_configs.environment` is `production`. In-app notifications are never gated (`deploy.md`, "Side effects' external sends") |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GROK_API_KEY` | per provider | — | A provider registers only when its key is present |
| `DEEPSEEK_API_KEY` | **yes** | — | DeepSeek is the default provider — a prompt naming no provider routes here |
| `DEEPSEEK_BASE_URL` | no | `https://api.deepseek.com` | OpenAI-compatible; no `/v1` (the SDK appends it) |
| `GEMINI_API_KEY` | per provider | — | Serves both the `google` provider and web-people search |
| `TWITTER_API_KEY` / `TWITTER_API_SECRET` / `TWITTER_ACCESS_TOKEN` / `TWITTER_ACCESS_SECRET` | for milestone posting | — | OAuth 1.0a user context for @dlogosxyz (the same four the legacy notifier Edge Function holds). All four or none: a partial set fails closed |
| `TWITTER_USER_ID` | no | — | The posting account's numeric id, used only by the reconcile sweep; unset falls back to `GET /2/users/me` |
| `DEEPGRAM_API_KEY` | index process | — | Transcription. Without it, audio-only episodes fail as `vendor_unconfigured` (publisher transcripts still work) |
| `OPS_RUNNER_PUBLIC_URL` / `WEBSUB_MASTER_SECRET` | no | — | WebSub push for feeds whose host offers it; without both, polling covers everything |
| `X_POSTING_ENABLED` | no | `false` | Deploy-level kill switch for posting to X, opt-in by the exact string `true`. Independent of the admin's `milestone_tweet_config.x_posting_enabled`; BOTH must be on |

## Develop

```bash
cd ops-runner
npm install
DEMO_MODE=1 WORKER_API_KEY=dev npm start   # tsx src/main.ts on the demo database (PGlite)
npm test                       # jest (transpile-only; no SQL: every getDb() refuses queries)
npm run test:pglite            # Drizzle code on PGlite (node:test)
npm run typecheck              # tsc --noEmit (needs the root install for the app's types)
```

## Deployment

Deployed to a single DigitalOcean droplet (production only), separate from the
Vercel/Next app and the `worker/` service. Full procedure — provisioning, the
`~/ops-runner` layout, the env file, the whole-repo-clone + `node_modules`-link
rationale (only ops-runner's own deps are installed; the app's code it runs resolves them), CI auto-deploy, and networking — lives in **`deploy.md`** at the repo root.
Scripts: `ops-runner/deploy/provision.sh` (one-time) and `ops-runner/deploy/deploy.sh`.

## Local run

```bash
cd ops-runner
npm install

# Minimum to boot (server refuses to start without WORKER_API_KEY):
WORKER_API_KEY=dev npm start

# On the demo database (PGlite + the demo fixtures), no real backend:
DEMO_MODE=1 WORKER_API_KEY=dev npm start

# Against a real (staging or preview) database, for exercising real jobs:
WORKER_API_KEY=dev \
DATABASE_URL_POOLER=<session-mode URL> \
ANTHROPIC_API_KEY=<key> \
npm start
```

There is no `.env` auto-loader, so pass variables inline (above) or source a file
first: `set -a; source .env; set +a; npm start` (or `npx tsx --env-file=.env
src/main.ts` on Node ≥ 20.6). Node ≥ 20 is required (ES2022 target).

### Connecting a local Next dev server

The Next app talks to this service only through `services/opsRunner/client.ts`,
which reads two **server-only** vars. Add them to the Next app's `.env.local`:

```
OPS_RUNNER_URL=http://localhost:8080
WORKER_API_KEY=dev          # must match the value ops-runner was started with
```

Restart `npm run dev` (env changes are not hot-reloaded). A mismatched
`WORKER_API_KEY` surfaces as an auth error from the seed API route.

## Podcast index process (`--run-mode=poll`)

Its own PM2 app (`<name>-index`) beside the HTTP app, sharing the code and the env
file. It serves no HTTP and never runs the HTTP app's reapers. Its database work is
the app's `services/podcastIndex` and `services/episodes`, run through `callService`;
`src/podcastIndex/` holds only the vendor HTTP, the prompts and the loops:

- **Feed checker** (`src/podcastIndex/feeds/`): claims the due shows in
  `podcast_tracking`, fetches with conditional GETs, ingests through the app's
  sync core (detection variant), renews WebSub leases. The HTTP app serves the
  WebSub callback.
- **Job runner** (`src/podcastIndex/jobs/`) over `episode_jobs`, claiming
  `transcript` (the publisher's transcript or Deepgram) and `speakers` (name every
  voice, link it to a profile only when confident, then queue `breakdown` for the
  worker when the job asks for it).
- **Identification loop** (`src/podcastIndex/speakers/identifyLoop.ts`) over
  `speaker_identify_queue`: web search, a pick by what the episode says about the
  guest, `mintPersonFromPick` (the app's `services/webPeopleSearch`). Daily caps; ships off.
- **Heartbeat** (`service_heartbeats`), read by `GET /health/index`.

Everything is switched in one row, `app_configs.podcast_index_settings`
(`schemas/podcast-index/settings.ts`); an unreadable row means off. Gate scripts
live in `src/scripts/podcast-index/`. Design and playbook:
`docs/features/podcast-index/`; the cutover runbook: `deploy.md`.

```bash
cd ops-runner
DATABASE_URL_POOLER=<session-mode URL> npx tsx src/main.ts --run-mode=poll
```

## Status

In production. Jobs run the app's services on its Drizzle client; ops-runner has no
Supabase client of its own. Durable jobs are declared with `defineBackgroundJob`.
The podcast index process is built and not yet deployed (see `deploy.md`).

## AI Core

The AI Core turns a registered prompt key + variables into schema-validated content,
runs it as a queued background job, and lets callers poll for the result.

### Endpoints (all require `x-api-key`)

- `POST /ai/generate` — body `{ promptKey, variables, providerOverride? }`.
  Returns `{ jobId, deduped }`. `202` for a newly queued job, `200` if an identical
  in-flight request already exists (same `jobId`, `deduped: true`).
- `POST /ai/generate/batch` — body `{ items: [{ promptKey, variables, providerOverride? }] }`.
  Returns `{ jobs: [{ jobId, deduped }] }`. If any item has an unknown prompt key the
  whole batch is rejected with `400` before anything is enqueued.
- `GET /ai/generations/:id` — returns `{ status, result, stats, error }`.
  Poll until `status` is `succeeded` or `failed`.
- `POST /admin/write` — body `{ operations: WriteOp[] }`. Validates synchronously; on
  failure returns `400` with `data.issues`. On success queues and returns
  `{ jobId, deduped }` (`202` new / `200` deduped).
- `GET /admin/writes/:id` — returns `{ status, result: { results: [{ table, action, items_affected, error? }] }, error }`.
  Poll until `status` is `succeeded` or `failed`.

All responses use the `{ success, error, data }` envelope.

### Request dedup

Each request hashes `promptKey + canonical(variables) + providerOverride` into a
`dedupe_key`. A partial unique index on `background_jobs` allows at most one active
(`queued`/`running`) job per `(type, dedupe_key)`, so two identical concurrent
requests collapse to one job. Finished jobs do not block fresh identical requests.

### Prompts

Prompt text/model/params/tools live in the `ai_prompts` table (one active row per
`key`). The code-side `constants/ai_prompt_registry.ts` binds each key to its Zod
output schema (`schemas/seeding/`) and declared variables. To add a prompt key:
1. add the output schema in `schemas/seeding/`,
2. add a registry entry in `constants/ai_prompt_registry.ts`,
3. insert an `ai_prompts` row (migration).
Prompt management (list / get / update) is owned by the Next admin API
(`services/seeding/prompts.ts`, through the hub's Server Actions); the worker only reads the active row at
generation time. There is no versioning — updates edit the active row in place.

Note: `schemas/seeding/` and `constants/ai_prompt_registry.ts` are imported by both the app
and ops-runner through `@/`; they stay on zod v3 (the one zod ops-runner installs).

### Providers

Providers are registered in `src/services/llm/providerRegistry.ts`. Add one by
creating a file under `src/services/llm/providers/` exporting an `LLMProvider`, then
`registerProvider(...)` in `src/services/llm/index.ts` (only when its API key is set).
Remove = delete the file + registration. The middleware seam (`withTiming`,
`withLogging`) wraps every provider; future tooling (LangChain, perf trackers) plugs
in here.

The `ai_prompts.provider` column may use either the code names (`claude`/`gpt`/`grok`)
or the column convention (`anthropic`/`openai`/`xai`); both are normalized to the
canonical `LLMProviderName` by `resolveProviderName`.

### Deploying

Required env: `WORKER_API_KEY`, `DATABASE_URL_POOLER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GROK_API_KEY`, `GROK_BASE_URL`. The in-memory
queue backlog is lost on restart; `background_jobs` is the durable record, so clients
re-poll/re-submit as needed.

### Maintaining

`cd ops-runner && npm test` / `npm run typecheck`. Job status + results (and raw
output on failure) live in `background_jobs` for debugging. New migrations must pass
`npm run migrations:check-order`.

### Admin Write API

Generic, queued writes to the seeded tables. `POST /admin/write` with
`{ operations: WriteOp[] }` where each op is one of:

- `{ table, action: 'insert', rows }`
- `{ table, action: 'upsert', rows, onConflict? }`
- `{ table, action: 'update', values, match }`
- `{ table, action: 'delete', match }`

Operations are validated synchronously against a per-table allowlist/policy
(`services/writes/policy.ts`) and hand-written Zod schemas (`schemas/admin-ops/`).
An invalid batch returns `400` with `data.issues` and nothing is enqueued. A valid
batch is queued (`type='admin-write'` in `background_jobs`) and returns
`{ jobId, deduped }` (202 new / 200 deduped). Operations run in array order; idempotent
re-seeding is expressed as an ordered `delete` + `insert` batch. Attribution
(`creator_id`/`author_id`/`created_by`) is supplied by the caller in the rows — the worker
performs no identity lookups.

Poll `GET /admin/writes/:id` → `{ status, result: { results: [{ table, action, items_affected, error? }] }, error }`.

Each validated op runs as one Drizzle statement (`services/writes/execute.ts`) over the
policy's table; a database error comes back as the op's `error` (the database's own message).

Adding a table: add its Zod schemas under `schemas/admin-ops/`, a `WRITE_TABLE_POLICY`
entry (allowed actions, schemas, updatable/matchable columns) and its Drizzle table in
`WRITE_TABLES` (`writesTables.test.ts` fails until both agree).

Both the `ai-generate` and `admin-write` job types are declared via the shared
`defineBackgroundJob({ type, work, concurrency })` factory (`queue/defineBackgroundJob.ts`),
which owns queue creation, registration, the `background_jobs` lifecycle, and `submit()`.
Callers depend only on that surface, so the queue transport can later be swapped for a
durable message queue without changing handlers or routes.

### Generic job status

`GET /jobs/:id` (requires `x-api-key`) → `{ success, data: { status, result, stats, error } }` for **any**
job type; reads `background_jobs` by id; `404` if unknown. This is the type-agnostic read counterpart to
`POST /jobs/:type`, so callers (the Next `admin/seed` API, future `admin/manage`, the harness) poll every
job the same way instead of via the per-type `GET /ai/generations/:id` / `GET /admin/writes/:id`.

## MCP Server

An [MCP](https://modelcontextprotocol.io) server runs in the same Express process as
every other route, behind the same `x-api-key` auth — there is no separate port,
process, or secret. It exists so an MCP client (Claude, or any other agent) can trigger
campaign activation directly instead of going through the Airtable automation.

`POST /mcp` — Streamable HTTP transport, **stateless** (`sessionIdGenerator: undefined`,
`enableJsonResponse: true`): a fresh `McpServer` + transport per request, torn down when
the response closes. No session to manage, no state to leak between requests. Clients
must send `Accept: application/json, text/event-stream` and `Content-Type: application/json`,
same as any Streamable HTTP MCP server.

Exactly one tool is registered, `activate_campaign` (`src/mcp/server.ts`):

- input: `{ recordId: string, mode?: "vote" | "vote-and-seed" | "full" }` — the Airtable
  NOMINATIONS record id, plus how much of the pipeline to run (see **Activation modes**
  below; omit for `full`)
- behavior: calls `campaignActivateJob.submit({recordId, mode}, recordId)` — the *exact same*
  call `POST /campaigns/activate` makes (`http/routes/campaigns.ts`). The tool carries
  **no business logic of its own**; it's a thin adapter onto the one already-existing
  campaign-activate job. All of the actual pipeline (vote resolution, Linear/Drive, AI
  content seeding, Airtable status write-back) lives in `runCampaignActivate`
  (`queue/jobs/campaignActivate.ts`) — see the "Adding a job" pattern above; the MCP tool
  and the HTTP route are just two doorways onto it.
- returns immediately once the job is *submitted* (fire-and-forget, matching how the
  Airtable automation already works) — it does not wait for the pipeline to finish. The
  Airtable Lifecycle field is the status surface for the run itself.

Adding a second tool later: register it in `src/mcp/server.ts` the same way, as a thin
call onto an existing job/service — don't grow logic inside `src/mcp/`.

## Activation modes

`POST /campaigns/activate` and the `activate_campaign` MCP tool both take an optional
`mode`. One trigger, three amounts of work — full design + rationale in
[`docs/features/campaign-ops/architecture.md`](../docs/features/campaign-ops/architecture.md).

Every campaign starts **Lite** — there is no "start as Simple" mode. Simple is reached only
by promoting an existing Lite campaign (not built yet — see
[`docs/features/campaign-ops/architecture.md`](../docs/features/campaign-ops/architecture.md#tiers-lite--simple)),
which adds the dedicated Slack channel and PostHog dashboard to the SAME Linear project.

| | `vote` | `vote-and-seed` | `full` (default) |
|---|---|---|---|
| Podcast + guest resolution, guest profile created if missing, nomination vote | ✅ | ✅ | ✅ |
| CONTACTS `dLogos URL` write-back | ✅ | ✅ | ✅ |
| NOMINATIONS `dLogos URL` + `Campaign Tier: Lite` write-back | ✅ | ✅ | ✅ |
| AI seeding of the nomination/podcast/guest pages | — | ✅ | ✅ |
| Airtable `Page Seeded` checkboxes | — | ✅ | ✅ |
| Shared `#page-seeding` channel notification (+ thread) | — | ✅ | ✅ |
| Linear (both milestones, Lite issues only) · Google Drive | — | — | ✅ |
| Drive folder attached as Linear project resource | — | — | ✅ |
| Airtable `Linear Project URL` · `Google Drive URL` · `Lifecycle` | — | — | ✅ |

- **Omitting `mode` is `full`** — byte-identical to the behaviour before modes existed.
- **An unknown mode is a 400**, never a silent fall-through to `full`: the Linear and Drive
  legs create real, non-idempotent objects, so a typo'd flag running the whole pipeline
  would cost money and leave duplicates behind.
- **`Lifecycle` is `full`-only** because it means "this campaign is live" — it would be
  false for a vote-and-seed run, which has no project or folder. A full-mode Lite
  activation does reach `Live`/`Live with Issues` — Lifecycle isn't reserved for Simple.
- **Dedupe is on the record id alone**, so two pipelines can never run against one record
  concurrently. Submitting a *different* mode while a run is active returns **409** rather
  than a misleading "deduped, success" — but a *completed* vote run never blocks a later
  full run (only `queued`/`running` jobs match).
