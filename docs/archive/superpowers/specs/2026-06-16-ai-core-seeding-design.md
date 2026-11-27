# AI Core (Seeding Service) — Design Spec

**Date:** 2026-06-16
**Status:** Approved design, pending implementation plan
**Phase:** 1 of 4 (AI Core) in the larger seeding-service program

---

## Background

We are moving all seeding work into the standalone `ops-runner/` worker (deployed
separately on Railway; **not** part of the Next.js/Vercel app). Today, seeding logic
is scattered across Next API routes (`pages/api/v2/admin/seed-*`) that each call an
LLM provider (Claude / GPT / Grok) directly, sometimes pulling prompt text from
Airtable. The worker already has scaffolding: an `LLMProvider` interface with stubbed
`complete()` methods, an `InMemoryQueue`, an API-key-authed Express layer, and
integration services (`supabase`, `slack`, `email`).

A new `ai_prompts` table (migration `20260616120000_create_ai_prompts.sql`) stores
versioned, admin-editable prompts (one active version per `key`).

### Program decomposition (for context — only Phase 1 is specced here)

The full request decomposes into four sequential sub-projects, **each shipped as its
own PR**:

1. **AI Core** (this spec) — provider SDK wrapper, prompt registry/assembly,
   structured-output validation, queued generation with durable status.
2. **Admin Write API** — `admin_actions`/write surface that inserts/updates/deletes
   into the seeded tables, validated by the same Zod schemas; reuses `background_jobs`.
3. **Seeding Orchestrator** — ties Phase 1 + 2: generate → validate →
   `autosave ? write : return-for-review`; shared save helpers for worker and app.
4. **Frontend wiring** — point the new `SeedingModal` / `AdminManageTrigger` at the
   worker; replace the legacy `SectionSeedDialog` seeding on the nomination page.

---

## Goals (Phase 1)

- A provider wrapper around Anthropic, OpenAI, and xAI (Grok) SDKs behind one
  interface, with a **middleware seam** so future tooling (LangChain, AI perf
  trackers) can be added without changing callers.
- Support **text completion + structured output + provider-native web search/tools**
  across all three providers (current seeding quality depends on web search).
- A **prompt registry + assembly helper** that resolves an `ai_prompts` key plus
  caller-supplied variables into a fully rendered request.
- A **structured-output helper** that enforces conformance to a Zod schema via
  prompt-and-parse + Zod validation, retrying at most 2 times, then giving up.
- **Prompt management helpers**: update the existing active row in place, and
  (internal-only) create a new prompt version.
- **Queued generation with durable, pollable status** via a generic
  `background_jobs` table that Phase 2 will reuse.

## Non-goals (Phase 1)

- The admin write API (insert/update/delete into seeded tables) — Phase 2.
- The autosave-vs-review orchestration — Phase 3.
- Frontend modal wiring and removal of legacy nomination seeding — Phase 4.
- Migrating **every** existing prompt into `ai_prompts` — Phase 1 seeds only 1–2
  representative prompts to exercise the pipeline end-to-end; the rest migrate as
  each section is wired in Phases 3–4.
- Admin-editable output structure — output shape lives in code (Zod) only; the
  `ai_prompts.output_structure` column stays unused.

---

## Key decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Schema sharing | **Plain Zod files under `schemas/seeding/`**, no npm package. Files import **only `zod`** so no worker deps leak into the Next app and vice-versa. |
| Registry location | **`constants/ai_prompt_registry.ts`** (alongside other app constants), importing the schemas from `schemas/seeding/`. |
| Request dedup | **Content-hash `dedupe_key`** + partial unique index on `background_jobs` for active jobs + the queue's in-memory coalesce. Concurrent identical requests collapse to one job. |
| Provider extensibility | Single **provider registry map** + a `register/unregister` seam so providers are added/removed/modified in one place. |
| Docs | Usage / deploy / manage / maintain guidance added to `ops-runner/README.md` and a pointer section in root `CLAUDE.md`. |
| Provider scope | Text + structured output + **web search**, all three providers. |
| Output enforcement | **Prompt-and-parse + Zod validate**, retry ≤ 2, then fail. |
| Generation delivery | **Queued + poll** (not synchronous). |
| Status persistence | **Generic `background_jobs` table**, reused by Phase 2. |
| `output_structure` column | Unused — Zod in code is the single source of truth. |
| Prompt edits from modal | **Update existing active row** (`updatePrompt`); never branch a version client-side. |
| New versions | `createPromptVersion` — **internal/admin helper only**, no client endpoint this phase. |
| Architecture | **Layered services + middleware-wrapped provider** (Approach A). |

---

## Architecture

Four isolated units plus a thin HTTP surface.

```
schemas/seeding/                 # SHARED, zero-dep-but-zod (app + worker import)
  index.ts                       # re-exports the section schemas
  whyThisMatters.ts              # WhyThisMattersSchema (+ inferred type)
  topicsQuestions.ts             # TopicsQuestionsSchema
  ...                            # one file per seeded section (added incrementally)
constants/
  ai_prompt_registry.ts          # promptRegistry: key -> { outputSchema, declaredVars }
                                 # imports schemas from schemas/seeding/ (also shared)

ops-runner/src/
  config.ts                      # + ANTHROPIC_API_KEY, OPENAI_API_KEY, XAI_API_KEY, grok base URL
  services/
    llm/
      types.ts                   # GenerateRequest, LLMResult, GenerateFn, Middleware, LLMProvider
      providers/
        claude.ts | openai.ts | grok.ts   # real SDK wiring, one file per provider
      providerRegistry.ts        # registerProvider/unregisterProvider/getLLM (the add/remove seam)
      middleware.ts              # withMiddleware composer + withTiming + withLogging
      index.ts                   # public surface (getLLM, registry, middleware)
    prompts/
      index.ts                   # getActivePrompt, assemblePrompt, updatePrompt, createPromptVersion
    structured/
      index.ts                   # generateStructured(...)
    jobs/
      backgroundJobs.ts          # CRUD helpers over background_jobs table (incl. dedup lookup)
      dedupe.ts                  # stableHash(promptKey, variables, providerOverride)
  queue/
    registry.ts                  # + register('ai-generate', ...)
    handlers/aiGenerate.ts       # queue handler: run generateStructured, persist status
  http/routes/
    ai.ts                        # POST /ai/generate, POST /ai/generate/batch,
                                 # GET /ai/generations/:id, PATCH /ai/prompts/:key
```

### Unit 1 — Shared Zod schemas (`schemas/seeding/`)

- Per-section schemas describe the **output row(s)** we intend to save (e.g.
  `WhyThisMattersSchema`, `TopicsQuestionsSchema`, `CatalystsSchema`). Exported with
  inferred TS types (`z.infer`).
- `constants/ai_prompt_registry.ts` exports `promptRegistry: Record<PromptKey,
  { outputSchema: ZodType; declaredVars: string[] }>`. `PromptKey` is the union of
  registered keys (e.g. `'nomination.why_this_matters'`), matching the `promptKey`s the
  app's section registry already uses. It imports the section schemas from
  `schemas/seeding/`; both `constants/ai_prompt_registry.ts` and `schemas/seeding/*`
  are part of the zero-dep-but-zod shared surface (importable from worker + app).
- **Constraint:** files here import only `zod`. They must not import express, the
  provider SDKs, `@supabase/supabase-js`, or any Next app module. This is what keeps
  the worker's dependency graph out of the Vercel bundle and keeps these files safe to
  import from `ops-runner` (CommonJS) and the Next app (bundler) alike.
- **Resolution wiring:** Next app imports via its existing `@/*` alias
  (e.g. `@/schemas/seeding`, `@/constants/ai_prompt_registry`); `ops-runner` imports
  via relative path and adds `schemas/seeding` and `constants/ai_prompt_registry.ts`
  to its `tsconfig` `include` (adjusting/removing `rootDir` so files outside `src`
  typecheck). `.vercelignore` must not exclude `schemas/` or `constants/`. (The Next
  `tsconfig` already excludes `ops-runner`, so the worker's deps cannot reach the app
  build.)

### Unit 2 — Provider wrapper (`ops-runner/src/services/llm/`)

- **Interface evolution.** Replace the string-returning `complete()` with:

  ```ts
  interface GenerateRequest {
    system?: string;
    user: string;
    model?: string;
    params?: Record<string, unknown>;   // temperature, max_tokens, top_p, ...
    tools?: ToolConfig;                  // web search / provider tools from the prompt row
  }
  interface LLMResult {
    text: string;
    usage: { tokens_in: number; tokens_out: number };
    raw: unknown;                        // provider-native response for debugging
  }
  type GenerateFn = (req: GenerateRequest) => Promise<LLMResult>;
  interface LLMProvider { readonly name: LLMProviderName; generate: GenerateFn; }
  ```

- **Middleware seam.** `type Middleware = (next: GenerateFn) => GenerateFn`. A
  `withMiddleware(provider, middlewares[])` composes them around `generate`. Ship
  `withTiming` (measures elapsed) and `withLogging` now. Future LangChain / perf
  trackers register here with no caller change.
- **Pluggable provider registry (add/remove/modify in one place).** Providers live in
  a single map in `providerRegistry.ts`:

  ```ts
  const providers = new Map<LLMProviderName, LLMProvider>();
  export function registerProvider(p: LLMProvider): void;   // add or override (modify)
  export function unregisterProvider(name: LLMProviderName): void;  // remove
  export function getLLM(name: LLMProviderName): LLMProvider;       // middleware-wrapped
  ```

  Each provider is one self-contained file under `providers/` exporting an
  `LLMProvider` (its `name` + `generate`). Adding a provider = drop a file + one
  `registerProvider(...)` line; removing = delete the file + its registration;
  modifying = edit only that file. Callers (`getLLM`) and the structured-output helper
  never change. `getLLM` applies the shared middleware chain so every provider gets
  timing/logging (and future tooling) uniformly. `LLMProviderName` stays a string-ish
  type so adding a name doesn't ripple.
- **SDK wiring (initial three).**
  - Claude → `@anthropic-ai/sdk`; web search via the Anthropic web-search tool.
  - GPT → `openai` SDK; web search tool.
  - Grok → `openai` SDK with custom `baseURL` (xAI), Live Search.
- **Config.** `config.ts` gains `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`,
  and the Grok base URL. Missing key → clear startup/usage error (fail-closed like the
  existing supabase/slack services). A provider whose key is absent is simply not
  registered (callers get a clear "provider not available" error).

### Unit 3 — Prompt service (`ops-runner/src/services/prompts/`)

- `getActivePrompt(key)` → reads the active `ai_prompts` row for the key (the partial
  unique index `idx_ai_prompts_active_per_key` guarantees ≤ 1). Missing/inactive →
  typed `PromptNotFoundError`.
- `assemblePrompt(key, vars)` → validates `vars` against `promptRegistry[key]
  .declaredVars`, interpolates `{{var}}` tokens into the row's `system_prompt` /
  `user_prompt`, and returns the rendered request plus the row's `provider` / `model`
  / `model_params` / `tools`. Unknown key (not in registry) or missing required var →
  typed error.
- `updatePrompt(key, patch)` → updates the **existing active row in place**. Editable
  fields: `system_prompt`, `user_prompt`, `provider`, `model`, `model_params`,
  `tools`, `description`. Bumps `updated_at`. **This is what the modal calls.**
- `createPromptVersion(key, fields)` → inserts a new row at `version = max(version)+1`
  for the key and atomically flips `is_active` (deactivate current, activate new).
  **Internal/admin helper only — no client endpoint this phase.**

### Unit 4 — Structured-output helper (`ops-runner/src/services/structured/`)

`generateStructured({ key, vars, providerOverride? })`:

1. `assemblePrompt(key, vars)` → rendered request.
2. Derive a JSON-shape instruction from the schema (`zod-to-json-schema`) and append
   it to the user prompt.
3. Resolve provider (`providerOverride ?? row.provider`) and call it through the
   middleware-wrapped wrapper.
4. Extract JSON from the text and `schema.safeParse`.
5. On parse/validation failure, **retry ≤ 2 times**, feeding the validation errors
   back into the prompt. After the 2nd failed retry, stop.
6. Return `{ data, renderedPrompt, stats: { provider, model, tokens_in, tokens_out,
   elapsed_ms, attempts } }`. On terminal failure, throw a typed error carrying the
   last validation errors and the raw output.

### Unit 5 — Persistence, queue, endpoints

- **`background_jobs` table** (new migration; service-role only like `ai_prompts`):

  ```sql
  CREATE TABLE public.background_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    type text NOT NULL,                 -- 'ai-generate' (Phase 2 adds more)
    status text NOT NULL DEFAULT 'queued',  -- queued | running | succeeded | failed
    dedupe_key text NOT NULL,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    result jsonb,
    error text,
    stats jsonb,
    created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
    started_at timestamptz,
    finished_at timestamptz
  );
  -- Durable dedup: at most one ACTIVE job per (type, dedupe_key).
  CREATE UNIQUE INDEX idx_background_jobs_active_dedupe
    ON public.background_jobs (type, dedupe_key)
    WHERE status IN ('queued', 'running');
  -- plus index on (type, status) and on created_at for polling/inspection
  ```

  The migration timestamp must pass `npm run migrations:check-order` (later than the
  current heads on `main` and `develop`).

- **Queue.** Register an `ai-generate` job on an `InMemoryQueue`. The handler:
  marks the row `running` (sets `started_at`), runs `generateStructured`, then writes
  `succeeded` with `result` + `stats` or `failed` with `error` (sets `finished_at`).
  The in-memory queue remains the *scheduler*; `background_jobs` is the durable
  *record*, so polling survives restarts. (In-memory backlog is still lost on restart;
  acceptable because the caller can re-enqueue and the source of truth is the table.)

- **Endpoints** (all under existing `x-api-key` auth):
  - `POST /ai/generate` `{ promptKey, variables, providerOverride? }` → validate
    `promptKey` against the registry (unknown → 400); compute `dedupe_key`; if an
    active job with that `(type, dedupe_key)` already exists return its
    `{ jobId, deduped: true }` (200), otherwise insert `background_jobs` (`queued`),
    enqueue, return `{ jobId, deduped: false }` (202). See **Request dedup** below.
  - `POST /ai/generate/batch` `{ items: [{ promptKey, variables, providerOverride? }] }`
    → dedup each item the same way, return `{ jobs: [{ jobId, deduped }] }`.
  - `GET /ai/generations/:id` → read the row; return `{ status, result, stats,
    error }`.
  - `PATCH /ai/prompts/:key` → `updatePrompt(key, patch)`; returns the updated row.

### Request dedup

Goal: if a client sends two requests with the same payload, only one job runs.

- `dedupe_key = stableHash(promptKey + canonicalJSON(variables) + (providerOverride ??
  ''))`, where `canonicalJSON` sorts object keys so equivalent payloads hash equally.
- **Durable layer (cross-instance, authoritative):** the partial unique index
  `idx_background_jobs_active_dedupe` guarantees at most one **active**
  (`queued`/`running`) job per `(type, dedupe_key)`. `POST /ai/generate` first looks up
  an active job with that key and returns it; the unique index closes the
  insert-race window (a losing concurrent insert hits the conflict and is resolved by
  re-reading the existing row). Same dedupe path is used inside `/batch`.
- **In-instance layer (fast):** `InMemoryQueue` already coalesces-to-first on its
  `dedupeKey`, so even within a single worker the handler runs once. We pass the
  same `dedupe_key` as the queue's dedupe key.
- **Scope:** dedup only collapses **active** (in-flight) identical requests. Once a job
  reaches `succeeded`/`failed`, the partial index no longer covers it, so a later
  identical request starts a fresh job — re-generation and force-regenerate keep
  working. (Result caching of finished jobs is intentionally out of scope.)

---

## Data flow

```
modal/client ──POST /ai/generate {promptKey, variables}──▶ worker
   worker: insert background_jobs(status=queued) ; queue.enqueue ; return {jobId}
   queue handler:
      background_jobs ▶ running
      assemblePrompt(key, vars)              (reads ai_prompts active row)
      generateStructured                     (provider + web search + Zod retry ≤2)
      background_jobs ▶ succeeded(result, stats) | failed(error)
modal/client ──GET /ai/generations/:id (poll)──▶ {status, result, stats, error}
```

Prompt editing: `modal ──PATCH /ai/prompts/:key {patch}──▶ updatePrompt` (mutates the
active row in place).

---

## Error handling

| Condition | Behavior |
|---|---|
| Unknown `promptKey` (not in code registry) | 400 at enqueue, no job created. |
| Missing/inactive `ai_prompts` row | Job `failed` fast with a clear message. |
| Missing required variable | Job `failed` with the variable name. |
| Provider/SDK error | Job `failed` with the provider error message. |
| Validation fails after 2 retries | Job `failed`; raw output retained in `result` for debugging. |
| Missing provider API key | Fail-closed typed error (consistent with supabase/slack services). |

---

## Testing strategy (TDD)

Unit tests (Jest, in `ops-runner/src/__tests__/` and a small set co-located with
shared schemas if needed):

- **Prompt assembly:** `{{var}}` interpolation, missing-var error, unknown-key error,
  passes through `provider/model/params/tools`.
- **Prompt management:** `updatePrompt` patches only editable fields; `createPromptVersion`
  increments version and flips `is_active` (mock Supabase).
- **Structured-output helper:** against a mock provider — success first try,
  retry-then-succeed, fail-twice-then-throw; asserts ≤ 2 retries and that validation
  errors are fed back.
- **Provider wrappers:** mock SDK clients; assert request shape (web-search/tools,
  model, params) and usage parsing.
- **Middleware:** ordering and that `withTiming` populates `elapsed_ms`.
- **background_jobs:** status transitions (`queued→running→succeeded/failed`) with
  timestamps (mock Supabase).
- **Lifecycle:** enqueue → handler runs (fake provider) → poll returns `succeeded`
  with result/stats.
- **Dedup:** two identical `POST /ai/generate` calls produce one job (second returns
  `deduped: true` with the same `jobId`); a differing payload produces a distinct job;
  a finished job does not block a fresh identical request.

---

## Documentation deliverable

`ops-runner/README.md` gains an **AI Core** section covering:

- **Using it** — request/response shapes for `POST /ai/generate`, `/batch`, `GET
  /ai/generations/:id`, `PATCH /ai/prompts/:key`; the `{success, error, data}`
  envelope; how dedup behaves; how to poll.
- **Prompts** — how `ai_prompts` rows + `constants/ai_prompt_registry.ts` relate; how
  to add a new prompt key (schema in `schemas/seeding/`, registry entry, DB row); the
  `updatePrompt` (modal, in-place) vs `createPromptVersion` (internal) distinction.
- **Providers** — how to add/remove/modify a provider via `providerRegistry.ts`;
  required env keys; the middleware seam for future tooling.
- **Deploying** — required env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
  `XAI_API_KEY`, Grok base URL, plus existing `WORKER_API_KEY`/Supabase); Railway
  notes; that in-memory queue backlog is lost on restart and the table is the record.
- **Maintaining** — running tests/typecheck, the migration-order rule, where job
  status/results live for debugging (`background_jobs`).

Root `CLAUDE.md` gets a short pointer in the existing `ops-runner/` section linking to
that README section (no duplication of detail).

---

## Migrations introduced this phase

1. `background_jobs` table (+ indexes), service-role only.
2. A seed migration inserting **1–2 representative `ai_prompts` rows**
   (e.g. `nomination.why_this_matters`, `nomination.topics_questions`) ported from the
   current code/Airtable prompts, sufficient to run the pipeline end-to-end.

Both must pass `npm run migrations:check-order` before any PR is opened/updated.

## Dependencies added to `ops-runner` only

`@anthropic-ai/sdk`, `openai`, `zod`, `zod-to-json-schema`. (Kept inside
`ops-runner/package.json`; the Next app is unaffected.)

---

## PR breakdown (this phase ships as 4 PRs)

1. **Shared schemas:** `schemas/seeding/` (schemas + `promptRegistry` + tsconfig/alias
   wiring for both projects); first 1–2 section schemas.
2. **Provider wrapper:** evolved `LLMProvider` interface, middleware composer +
   `withTiming`/`withLogging`, real Claude/GPT/Grok SDK wiring, config keys.
3. **Prompt service:** `getActivePrompt` / `assemblePrompt` / `updatePrompt` /
   `createPromptVersion` + `PATCH /ai/prompts/:key`.
4. **Generation pipeline:** `background_jobs` migration (incl. dedup index),
   `dedupe.ts`, `generateStructured`, `ai-generate` queue handler, `POST /ai/generate`
   + `/batch` + `GET /ai/generations/:id`, seed-prompts migration, **and the
   `ops-runner/README.md` + `CLAUDE.md` docs**.

---

## Open questions / deferred

- Exact `ToolConfig` shape per provider (web search) is resolved during PR 2 against
  each SDK's current API; the `ai_prompts.tools` column carries the persisted form.
- The `stableHash` algorithm (e.g. SHA-256 of canonical JSON) is an implementation
  detail finalized in PR 4; any stable, collision-resistant hash over canonical JSON
  satisfies the dedup contract.
