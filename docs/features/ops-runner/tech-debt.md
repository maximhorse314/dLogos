# Tech debt: ops-runner

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S3][bug] Side effects are not durable (2026-10-30)

What: a `side-effect` job waits in the in-memory queue, so a restart loses it (the boot reaper fails
its `background_jobs` row), and an app `submitEffect` that cannot reach ops-runner is reported, not
retried. A lost `vote.recorded` means no Slack notice and no in-app rows for those votes. Fix: the
durable queue `defineBackgroundJob` is the swap point for, or a sweep that re-sends failed
`side-effect` rows ([architecture](architecture.md#side-effects)).

## [S3][cleanup] The retired trigger pipeline's pieces are still in place (2026-10-30)

What: nothing calls them since the side-effect job (2026-10-30), but by decision they stay: the SQL
functions `call_nomination_signature_notifications` and `update_profile_from_x_data`, the edge
functions `nomination-signatures-slack-notifier`, `nomination-milestone-inapp-fanout` and
`x-profile-fetcher` (now `verify_jwt = true`), and the unused scaffold
`utils/slackFormatters/nominationSignature.ts` (keyed by `x_handle`; ops-runner's
`services/effects/voteRecorded.ts` builds the message). Fix: remove each in its own PR once the
engineer agrees.

## [S4][gap] Some new profiles never get their X follower count (2026-10-30)

What: the trigger re-scraped X for every new handle under 10,000 followers. Now only the writers that
did not read X send `profile.xHandleSet`. Two paths read X, failed and kept the handle, so they stay
at 0 followers and node type `fan`: a catalyst taken from their post whose lookup failed
(`services/catalysts/profiles.ts`, `fromPost`), and a web pick whose X check was `unavailable`
(`services/profiles/people.ts`). Fix: those writers return "X unread" and their callers send the effect.

## [S2][bug] the generic /jobs/:type route silently shadows every dedicated job route (2026-08-27)

Express matches in mount order, and `jobRoutes` (the generic `POST /jobs/:type`)
was mounted before the dedicated routes. The generic route enqueues the RAW BODY
as the payload — no jobId minted, no `background_jobs` row — and
`defineBackgroundJob`'s wrapper opens with `markRunning(payload.jobId)`, which
dies on undefined. The caller still receives a 202, so the job silently never
runs. This is how the first prod episode-video sweep did nothing while reporting
accepted. The episode-video route now mounts above `jobRoutes` (hotfix), but
`pollsRoutes` and `milestoneRoutes` still mount BELOW it and carry the identical
latent bug: anything POSTing `/jobs/polls-generate` or the milestone job paths
hits the generic route, not the dedicated one — including the polls Edge
Function. Fix properly by mounting all dedicated job routes above `jobRoutes`
(or retiring the generic route, whose raw-body enqueue is incompatible with
`defineBackgroundJob` jobs by construction), and add a test that the dedicated
routes actually receive their requests.

## [S2][bug] Background-job durability — orphan reaping (undated)

- [ ] **Reaper is boot-only; no periodic stale sweep.** `reapOrphanedJobs()` runs
  once at startup and fails all non-terminal rows, which clears orphans left by a
  restart (the common case). It does NOT catch a job that gets stuck *without* a
  restart — e.g. if both `markSucceeded` and `markFailed` throw (a Postgres jsonb
  reject on a `\u0000` in the result would do this), the row sits `running` until
  the next boot. *Fix:* a periodic sweep that fails rows whose `started_at` is older
  than a max lifetime (> client timeout + SDK timeout), independent of restarts.
  — `ops-runner/src/services/jobs/backgroundJobs.ts`, `main.ts`.
- [ ] **Reaper assumes a single instance.** It fails *all* `queued`/`running` rows on
  boot, which is correct only because production is one droplet. Horizontal scaling
  would require scoping by an instance id / heartbeat column so a booting worker
  doesn't kill another's in-flight jobs. — same files.

## [S3][cleanup] Web-people search: AI Studio fallback and ops-runner's provider pin (2026-09-23, updated 2026-10-16)

- `services/webPeopleSearch/provider.ts` now calls Google Agent Platform whenever
  `GOOGLE_AGENT_PLATFORM_API_KEY` is set, keeping AI Studio (`GEMINI_API_KEY`) as a fallback.
  The AI Studio key is on depleted prepaid credit (HTTP 402 on every call since at least
  2026-09-22), so the fallback is dead weight: once the Agent Platform key is set in every
  Vercel environment, delete the AI Studio branch and the `GEMINI_API_KEY` env var.
- ops-runner's campaign person search (the app's `mintPersonByName` since 2026-10-16, one copy) is
  pinned to `anthropic` because AI Studio refused the droplet's IP. That reason was AI Studio's, not
  Google's in general: with `GOOGLE_AGENT_PLATFORM_API_KEY` on the droplet, drop the pin in
  `ops-runner/src/queue/jobs/personSearchAndCreate.ts`.
- A provider failure in the app route still only logs; `web_search_calls` records it, but
  nothing alerts. The 402 outage was found by a user noticing an empty lane.
- The 10-per-session budget is client-side (sessionStorage). A per-session limit enforced
  server-side needs a session identity for signed-out fans, which does not exist yet; the
  server's per-IP 15/min and daily caps are the real spam bound.

## [S3][bug] A rejected async Express route ends the process (2026-10-07)

What: ops-runner runs Express 4 and has no process-level `unhandledRejection` handler, so an async
route handler that rejects crashes the process (PM2 restarts it; the podcast index's WebSub callback
did, on a crafted lease). Fix: every async route catches its own errors (the index's routes do), or
add a deliberate log-and-continue guard in `main.ts` (it changes crash semantics for every route).

## [S3][cleanup] Provider identity duplicated across two constants (Phase C) (undated)

`constants/aiModels.ts` declares `type Provider = "claude"|"openai"|"grok"` while
`constants/providers.ts` already owns the same identity as `ProviderName`
(`PROVIDER_NAMES`, `PROVIDER_ALIASES`, `normalizeProviderName`). The two identical
unions force `as Provider` casts at call sites (`useSeedingFlow.ts`, `ConfigureStep.tsx`)
and risk silent drift if a provider is added to one file only — exactly the
single-canonical-source rule CLAUDE.md §1 warns against.

*Fix:* make `AI_MODELS` keyed by `ProviderName` (import/re-export it from
`constants/providers.ts`); drop `Provider` + the casts. Also add a thin
unknown-provider guard to `defaultModelFor`/`modelsForProvider` (fall back to a
default provider) since `stored.provider` is a free-text DB column. Rename/re-export
only — no behavior change.

## [S4][dx] The root `tsconfig.json` typechecks `worker/` (2026-10-13)

It excludes `ops-runner` but not `worker/`, so `npx tsc` at the root also checks the worker, while
the ops-runner playbook says both are excluded. Harmless today; add the exclude or fix the sentence.

---
