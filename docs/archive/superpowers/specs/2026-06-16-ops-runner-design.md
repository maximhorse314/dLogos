# ops-runner — design

**Date:** 2026-06-16
**Status:** Approved for planning
**Author:** brainstormed with Arnob

## Summary

`ops-runner` is a new standalone backend app at the repo root that runs
mission-critical and long-running work the Next.js serverless functions can't be
trusted with: seeding, admin tasks, emails/notifications, scraping, and LLM work.

It is HTTP-first: an Express server receives requests from the Next app (and
other internal callers), drops them into **in-memory dedup queues**, ACKs
immediately, and drains the queues with bounded-concurrency background workers.
Integrations (Supabase, Slack, email, LLM providers) are implemented as
**Service** modules and consumed by job handlers.

It is a sibling to the existing `worker/` app and does not modify it. `worker/`
is the DB-polling episode pipeline; `ops-runner` is the request-driven execution
tier. The intent is for `ops-runner` to eventually **absorb** `worker/`'s
polling loop and for `worker/` to be retired — so the scaffold reserves a slot
for that migration but does not implement it yet.

## Goals

- A reliable, separately-deployed (Railway) Node service for long-running/critical work.
- HTTP ingress with simple API-key auth (key generated and set by the operator).
- In-memory request queues that **dedupe** concurrent/duplicate requests.
- Integrations wired as Service modules: Supabase, Slack, Email, LLM (Claude, GPT, Grok).
- Tooling consistent with `worker/` (TypeScript, CommonJS, `tsx`, Jest).
- Structured so the `worker/` polling loop can be migrated in later.

## Non-goals (this scaffold)

- No real business jobs (seeding/email/scrape handlers) — scaffold only.
- No durable/cross-instance queue (Redis, DB-backed). In-memory only.
- No migration of `worker/` logic yet (slot reserved, not implemented).
- No changes to `worker/` or the Next app.

## Architecture

```
Next app / internal callers
        │  HTTP (x-api-key)
        ▼
┌─────────────────────────────────────────────┐
│ ops-runner (Railway, separate deploy)        │
│                                              │
│  Express server (http/)                      │
│    /health            (unauthenticated)      │
│    POST /jobs/:type   (api-key auth)         │
│        │ enqueue(dedupeKey, payload)         │
│        ▼                                     │
│  InMemoryQueue (queue/)  ── dedup + bounded  │
│        │ concurrency        concurrency      │
│        ▼                                     │
│  job handler (registry)                      │
│        │ uses                                │
│        ▼                                     │
│  Services (services/)                        │
│    supabase · slack · email · llm/{claude,   │
│    openai, grok}                             │
└─────────────────────────────────────────────┘
```

Request lifecycle: `POST /jobs/:type` → auth → look up handler for `:type` →
`enqueue(dedupeKey, payload)` → respond `202 {success, data:{deduped}}`. The
queue drains asynchronously; handler outcomes are logged, not returned to the
caller (fire-and-forget).

### Run mode

A `RUN_MODE` env (`http`, default) selects what `main.ts` boots. A `poll` value
is reserved for the future `worker/` migration; in this scaffold only `http` is
implemented and any other value logs a warning and falls back to `http`.

## Directory layout

```
ops-runner/
  package.json            # name: dlogos-ops-runner; start: tsx src/main.ts
  tsconfig.json           # CommonJS, ES2022, strict (mirrors worker/)
  jest.config.js
  railway.json            # NIXPACKS, npm start, restart ON_FAILURE
  README.md
  .env.example
  src/
    main.ts               # entrypoint: reads RUN_MODE, starts HTTP server
    config.ts             # env loader; required() + soft/optional keys
    log.ts                # structured logger (ported from worker/ pattern)
    http/
      server.ts           # express app factory + listen(PORT)
      auth.ts             # api-key middleware (constant-time compare)
      respond.ts          # successResponse/errorResponse {success,error,data}
      routes/
        health.ts         # GET /health
        jobs.ts           # POST /jobs/:type
    queue/
      InMemoryQueue.ts    # generic dedup queue + bounded concurrency
      registry.ts         # type -> {queue, handler}; wired at boot
    services/
      supabase.ts         # service-role client (worker/ pattern)
      slack.ts            # SlackService.postMessage()
      email.ts            # EmailService.send() — provider-agnostic stub
      llm/
        types.ts          # LLMProvider interface
        claude.ts         # Anthropic (@anthropic-ai/sdk)
        openai.ts         # GPT (openai)
        grok.ts           # xAI via OpenAI-compatible baseURL
        index.ts          # getLLM(provider) factory
    poll/                 # reserved for worker/ migration (empty placeholder)
    __tests__/
      InMemoryQueue.test.ts
      auth.test.ts
      llm.test.ts
```

## Components

### InMemoryQueue (`queue/InMemoryQueue.ts`)

Generic class `InMemoryQueue<T>`:

- `constructor({ name, concurrency, handler })` — `concurrency` default 2.
- `enqueue(dedupeKey: string, payload: T): { deduped: boolean }` — if `dedupeKey`
  is already pending or in-flight, **drop** the duplicate (coalesce-to-first) and
  return `{ deduped: true }`. Otherwise add to the FIFO backlog, track the key in
  a live `Set`, and return `{ deduped: false }`.
- Internal drain loop honors `concurrency`; each item runs in a try/catch that
  logs failures via `log` and always releases the live key when settled.
- `size()` / `inFlight()` accessors for tests and a future `/health` detail.

Tradeoff (accepted): items are **lost on process restart/redeploy** and are not
shared across instances. Suitable for fire-and-forget work whose source of truth
is elsewhere (Supabase) and whose caller can retry. Durable, must-not-drop work
should use a DB-backed queue (e.g. the existing `episode_jobs`) — documented in
the README.

### registry (`queue/registry.ts`)

Maps a job-type string to a queue instance + handler. Ships with **no business
handlers** (scaffold). `POST /jobs/:type` for an unknown type returns `404`.
Adding a job later = register `{ type, dedupeKeyOf(payload), handler }` here.

### HTTP server (`http/`)

- `server.ts` builds an Express app: JSON body parsing, request logging,
  `/health` (no auth), and the api-key-guarded `/jobs/:type`. `listen(PORT)`
  where `PORT` comes from env (Railway provides it; default 8080).
- `auth.ts`: middleware reading `x-api-key`; constant-time compare
  (`crypto.timingSafeEqual`) against `WORKER_API_KEY`. Missing/!match → `401` in
  the standard response shape.
- `respond.ts`: `successResponse(data)` / `errorResponse(msg)` returning
  `{ success, error, data }` to match the main app's API contract.

### Services (`services/`)

Each constructs without throwing; validates its own config **lazily** on first
use (so the server boots in any environment, and only an actually-used,
unconfigured service errors).

- **supabase** — service-role client, `auth.persistSession=false` (worker/ pattern).
- **slack** — `postMessage({ text, channel? })` via `SLACK_WEBHOOK_URL` (fetch,
  no extra dep) or bot token if provided.
- **email** — `send({ to, subject, html?/text? })`; provider-agnostic interface
  with a stub/no-op impl that logs until a provider (Resend/SES/etc.) is chosen.
- **llm — scaffolding only.** `LLMProvider` interface with `complete({ system?,
  prompt, model?, maxTokens? }) => Promise<string>`, a `getLLM('claude'|'gpt'|
  'grok')` factory, and three provider stub files (`claude.ts`, `openai.ts`,
  `grok.ts`). The stubs implement the interface and the factory wiring but their
  `complete()` bodies throw `Error('not implemented')` — **no SDK calls, no SDK
  deps added yet**. Real wiring (`@anthropic-ai/sdk`, `openai`, xAI via
  OpenAI-compatible `baseURL`, default Claude model `claude-opus-4-8`, confirmed
  against the `claude-api` skill) lands when the first real LLM job is built.

## Config & environment

`config.ts` exposes a typed config. Required vs optional:

| Var | Required | Default | Notes |
|-----|----------|---------|-------|
| `WORKER_API_KEY` | yes (http mode) | — | Operator-generated; server fails closed if unset |
| `PORT` | no | `8080` | Railway provides |
| `RUN_MODE` | no | `http` | `poll` reserved for future worker migration |
| `SUPABASE_URL` | lazy | — | required only when Supabase service is used |
| `SUPABASE_SERVICE_ROLE_KEY` | lazy | — | service-role key |
| `SLACK_WEBHOOK_URL` / `SLACK_BOT_TOKEN` | lazy | — | one required to use Slack |
| `ANTHROPIC_API_KEY` | lazy | — | Claude |
| `OPENAI_API_KEY` | lazy | — | GPT |
| `GROK_API_KEY` | lazy | — | Grok (xAI) |
| `QUEUE_CONCURRENCY` | no | `2` | default per-queue concurrency |
| email provider keys | lazy | — | added when a provider is chosen |

**Fail-closed:** in `http` mode the server refuses to start if `WORKER_API_KEY`
is unset.

## Dependencies

- Runtime: `express`, `@supabase/supabase-js`, `tsx`.
- Slack via `fetch` (no dep). Email stub: no dep. LLM stubs: no SDK dep yet
  (`@anthropic-ai/sdk` / `openai` added when LLM providers are implemented).
- Dev: `typescript`, `@types/node`, `@types/express`, `jest`, `ts-jest`, `@types/jest`.

## Deployment

New Railway service from the `dLogos` repo, root directory `ops-runner/`,
NIXPACKS builder, `npm start`, `restartPolicyType: ON_FAILURE`. Set
`WORKER_API_KEY` and any integration keys in the Railway service env. Separate
deploy from both the Next/Vercel app and the existing `worker/` service.

## Testing

Jest (mirrors `worker/`). No network calls — services mocked.

- `InMemoryQueue.test.ts` — dedup (drop duplicate live key), concurrency bound,
  handler-error isolation, key released after settle.
- `auth.test.ts` — missing key → 401, wrong key → 401, correct key → next().
- `llm.test.ts` — `getLLM()` returns the right provider stub for each key and
  throws on an unknown key; stub `complete()` throws `not implemented`.

## Future migration (out of scope now)

Port `worker/`'s `claim_episode_job` polling loop into `src/poll/`, gate it
behind `RUN_MODE=poll`, then retire `worker/`. The scaffold's `RUN_MODE` switch
and `poll/` directory exist to make that a drop-in addition.

## Open questions

None blocking. Email provider choice deferred to when an email job is built.
