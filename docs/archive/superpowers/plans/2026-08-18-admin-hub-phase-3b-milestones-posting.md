# Admin Hub Phase 3b (milestones: detect → queue → post) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-wire milestone posting for real: the registry's 13 rules become DB rows, thresholds are detected in Postgres by CROSSING (statement-level trigger + baseline + nightly reconcile + hourly window sweep), events queue in `milestone_events`, a pg_cron dispatcher hands batches to ops-runner through an Edge-Function bridge, one `milestone-post` job posts to X as @dlogosxyz with a never-duplicating state machine and an operator-approved retry, and the hub's Milestones + Composer sections go live (per-entity view, overrides with token validation, Post now / Post test, history with the ambiguous state).

**Architecture:** Detection in pg (the counts already live there), posting in ops-runner (the sanctioned tier for external writes), the bridge pattern `polls-generate-trigger` already uses (pg_cron → `net.http_post` → Edge Function holding `OPS_RUNNER_URL`/`WORKER_API_KEY` → `POST /jobs/milestone-post`). The X write is not idempotent, so a `milestone_posts` row is written BEFORE the request, any failure after the request is issued becomes `ambiguous` (no auto-retry), a reconcile job matches the account timeline by content hash, and an operator approves any retry from the hub. Everything is env-gated (`X_POSTING_ENABLED` default off + the config row's `test_mode`).

**Tech Stack:** Supabase migrations + pg_cron + `net.http_post` + pgTAP; Deno Edge Function; ops-runner (Express + `defineBackgroundJob`, jest); Next admin routes; the phase-1 registry (`constants/milestone_registry.ts`, imported by ops-runner through `src/shared.ts`).

**Spec:** `docs/superpowers/specs/2026-08-17-admin-hub-design.md` §6 (all), §7, §11 (milestone tables), §14 O1, §16 carry-overs (override token validation; poster calls hydrate WITHOUT `allowEmpty`). Depends on phase 3a (`schemas/adminHub.ts`, `hubFetch`, `data/live.ts`).

## Global Constraints

- Same single branch `feature/admin-hub`, same worktree, no stacking (Ankit 2026-08-18); one final PR into develop after phase 4. Migrations only on the preview branch, arnob-reviewed (n13); new tables service-role only; `npm run migrations:check-order` after commit.
- `constants/milestone_registry.ts` stays ZERO-import; ops-runner imports it via `ops-runner/src/shared.ts` and adds the path to `ops-runner/tsconfig.json` `include` (both build-enforced). Never `@/` inside ops-runner.
- The poster job calls `hydrateMilestoneVariables(ruleKey, input)` WITHOUT `allowEmpty` (fails loudly); the hub preview keeps `{ allowEmpty: true }`.
- No automatic retry of a post whose request was issued: states are `posting → sent | failed | ambiguous`; only `failed` (pre-request) auto-retries; `ambiguous` waits for reconcile or an operator.
- Env gating: ops-runner env `X_POSTING_ENABLED` (default off) AND config `test_mode` (default true); the four `TWITTER_*` keys move to the droplet env; in test mode the job records `test_mode` and calls nothing.
- Copy register (d7) for every admin-facing message; API envelope on every route.
- Gates: pgTAP for every table/trigger/function on the preview branch; ops-runner `npm test` + `npm run typecheck` (g94: dispatch `ci-ops-runner.yml` by hand or run locally, it is not a PR check); Next route tests under `__tests__/pages/api/v2/admin/hub/`; a real TEST-MODE post on staging; one real post from testnet with `X_POSTING_ENABLED` on, watched by Ankit.

---

## File structure (locked)

| Path | Responsibility |
|---|---|
| `supabase/migrations/20260820100001_milestones_tables.sql` | `milestone_rules`, `milestone_templates`, `milestone_entity_overrides`, `milestone_events`, `milestone_posts`; `milestone_tweet_config` gains `x_posting_enabled`; seed rules + default templates FROM the registry (generated, see Task 1) |
| `…100002_milestones_migrate_legacy.sql` | `milestone_thresholds` → `milestone_rules.ladder` for `nomination.votes`; `milestone_tweet_templates` → `milestone_templates`; `milestone_tweet_history` → `milestone_posts`; drops the deprecated `podcast_nomination_votes_notifier_trigger` (a28) |
| `…100003_milestones_detection.sql` | statement-level trigger on `nomination_signatures` (crossing, transition table), event triggers for featured comment / catalyst / question upvotes, `detect_milestone_windows()`, `reconcile_milestone_events()`, `dispatch_milestone_events()`, pg_cron entries, LAUNCH BASELINE backfill (`status='baseline'`) |
| `supabase/functions/milestone-dispatch/index.ts` | the bridge (holds `OPS_RUNNER_URL` + `WORKER_API_KEY` as function secrets) |
| `ops-runner/src/services/x/{client.ts,oauth1.ts,index.ts}` | X API v2 create-tweet (+ v1.1 media upload) behind OAuth 1.0a; `listRecentTweets(userId)` for reconcile |
| `ops-runner/src/services/milestones/{load.ts,render.ts,post.ts,reconcile.ts}` | load event+rule+template+override, hydrate + resolve, the state machine, timeline match by content hash |
| `ops-runner/src/queue/jobs/milestonePost.ts`, `milestoneReconcile.ts`; `ops-runner/src/http/routes/milestones.ts` | `POST /jobs/milestone-post` (batch of event ids or a manual body), `POST /jobs/milestone-reconcile` |
| `pages/api/v2/admin/hub/{milestones,milestone-override,post,posts/[id]/mark-posted,posts/[id]/retry}.ts` | per-entity view; override save (validated); Post now / Post test / Composer post → ops-runner; operator actions |
| `pages/api/v2/admin/milestones/{config,rules,templates}.ts` + `components/admin/MilestonesAdminSection.tsx` | global settings (replaces Tweets → Podcasts sub-tab; the petition sub-tab stays) |
| `services/opsRunner/client.ts` | `submitMilestonePost`, `submitMilestoneReconcile` |
| `components/admin/hub/data/live.ts` | milestones()/saveMilestoneOverride()/post() go live; `constants/milestone_registry.ts` gains `validateTemplateTokens(ruleKey, template)` |
| `constants/milestone_registry.ts` | `validateTemplateTokens` (pure); ops-runner `src/shared.ts` re-export |
| Tests | pgTAP `supabase/tests/database/milestones/*.test.sql`; ops-runner `src/__tests__/milestone*.test.ts`; Next `__tests__/pages/api/v2/admin/hub/*`; registry test additions |

---

### Task 1: Tables + registry seed + config flag

Tables (all service-role only; typed refs `entity_type/podcast_id/profile_id` + CHECK as in 3a):
- `milestone_rules(rule_key text PK, entity_type, enabled boolean, ladder int[] NULL, cadence text NULL, updated_at)` seeded from the registry defaults (`enabledByDefault`, `trigger.defaults`) — generate the INSERT list with a small script that imports `constants/milestone_registry.ts` and prints SQL, then paste; a jest test asserts the seeded keys == `MILESTONE_RULES.map(r => r.key)`.
- `milestone_templates(id, rule_key FK, name, template, is_default, enabled, updated_at)` seeded with `DEFAULT_MILESTONE_TEMPLATES` (one default per rule).
- `milestone_entity_overrides(rule_key FK, entity_type, podcast_id, profile_id, template_override text NULL, muted boolean NOT NULL DEFAULT false, updated_at, updated_by)`, UNIQUE on the COALESCEd entity key + rule_key.
- `milestone_events(id, rule_key FK, entity_type, podcast_id, profile_id, threshold int NULL, metric_value numeric NULL, dedupe_key text UNIQUE, status text CHECK IN ('baseline','pending','claimed','done','failed'), created_at, claimed_at, done_at, error)`; `dedupe_key = rule_key || ':' || entity key || ':' || COALESCE(threshold::text, to_char(created_at,'IYYY-IW'))` (ladder events dedupe on threshold; cadence events on ISO week).
- `milestone_posts(id, event_id FK NULL, rule_key NULL, entity_type, podcast_id, profile_id, content text, content_hash text, card_url text NULL, tweet_id text NULL, status text CHECK IN ('posting','sent','failed','ambiguous','test_mode'), is_test boolean, source text CHECK IN ('auto','manual'), posted_by text NULL, error text NULL, created_at, updated_at)`.
- `ALTER TABLE milestone_tweet_config ADD COLUMN x_posting_enabled boolean NOT NULL DEFAULT false` (the singleton stays).
pgTAP: table shapes, the CHECKs, the seed parity with the registry (13 rule rows).

### Task 2: Legacy migration + drop the dead notifier

- Copy `milestone_thresholds` (enabled rows) into `milestone_rules.ladder` for `nomination.votes` (sorted, distinct); copy `milestone_tweet_templates` rows into `milestone_templates` with `rule_key='nomination.votes'`; copy `milestone_tweet_history` into `milestone_posts` (`rule_key='nomination.votes'`, entity from `podcast_id` + nominee profile via handle, status map `sent→sent, failed→failed, test_mode→test_mode, pending→failed` with error 'legacy pending', `source='auto'`).
- `DROP TRIGGER IF EXISTS podcast_nomination_votes_notifier_trigger ON public.podcast_nomination_votes;` and the function that called the Edge Function; leave the deprecated table itself (a28). Do NOT drop the old milestone tables yet (the old admin tab reads them until Task 8 replaces it); Task 8's migration drops them.
- pgTAP: counts match, dropped trigger absent.

### Task 3: Detection in pg (crossing, baseline, reconcile, windows, dispatch)

- `nomination_signatures` STATEMENT-level AFTER INSERT trigger `REFERENCING NEW TABLE AS ins`: per touched `(podcast_id, nominee_profile_id)`, `prev = count(*) − count(ins rows)`, `cur = count(*)`; enqueue every enabled ladder value `v` in `(prev, cur]` for `nomination.votes`; the same for the nominee's total (`speaker.votes`) and the podcast's total (`podcast.votes`); `podcast.new_nomination` when a nominee's count crosses 5 for the first time. `INSERT … ON CONFLICT (dedupe_key) DO NOTHING`.
- Row triggers: `nomination_signatures` UPDATE OF `is_featured` (false→true) → `nomination.comment_featured` event (dedupe on the signature id); `nomination_catalysts` INSERT → `nomination.catalyst_joined`; `topic_votes` INSERT → recount the topic's upvotes and enqueue `nomination.top_question` ladder crossings for the topic's nomination.
- `detect_milestone_windows()` (hourly pg_cron): 7-day counts per speaker/podcast → `speaker.momentum`/`podcast.momentum` ladder crossings (dedupe per threshold per ISO week); `speaker.new_show` shows-count crossings; `podcast.nominations` count crossings; `podcast.leaderboard` weekly cadence (dedupe on ISO week) or when the top-3 set differs from the last posted set (store the last set hash in `milestone_events.metric_value`/a companion column).
- `reconcile_milestone_events()` (nightly): insert any ladder threshold ≤ current count that has no event row.
- LAUNCH BASELINE in the migration: for every enabled ladder rule and every entity, insert events for thresholds already passed with `status='baseline'` (never dispatched).
- `dispatch_milestone_events()` (every 5 min): select up to 20 `pending` events, `UPDATE … SET status='claimed', claimed_at=now() WHERE status='pending' RETURNING id`, then `net.http_post` the ids to `https://<project_id>.supabase.co/functions/v1/milestone-dispatch` (project_id from `app_configs`, the same shape as `generate_polls_batch`); on the bridge being unconfigured the events stay `claimed` and a `reclaim_stale_claims()` (part of the nightly reconcile) puts anything claimed > 1h back to `pending`.
- pgTAP: bulk insert of 30 signatures in ONE statement enqueues 5,10,15,20,30 (crossing, not equality); baseline rows are `baseline`; a re-run of reconcile inserts nothing new; featured comment enqueues once.

### Task 4: Edge Function bridge

`supabase/functions/milestone-dispatch/index.ts`: copy `polls-generate-trigger`'s shape (secrets check → 503 with a message when unset; forwards `{ eventIds }` to `POST ${OPS_RUNNER_URL}/jobs/milestone-post` with `x-api-key`; returns the job envelope). `config.toml` entry with `verify_jwt = false`. Deploy needs `supabase secrets set OPS_RUNNER_URL=… WORKER_API_KEY=…` per project (documented in the migration header + `deploy.md`).

### Task 5: ops-runner: X client + milestone services + jobs + route

- `services/x/oauth1.ts` (HMAC-SHA1 header builder, ported from the Edge Function's `createOAuthSignature`/`percentEncode`, node `crypto`), `services/x/client.ts` (`createTweet(text, mediaId?)`, `uploadMedia(buffer)` v1.1, `listRecentTweets(userId, max=100)`), reads `TWITTER_*` from config; `X_POSTING_ENABLED` gate inside `createTweet` (throws a typed `PostingDisabledError` when off).
- `services/milestones/render.ts`: `renderPost(event | manual)` = load rule + template (+ entity override; honour `muted` → skip with reason), hydrate WITHOUT allowEmpty (a missing input FAILS the event with a clear error), `resolveMilestoneTemplate`; O1: auto-posts are text + link (no card) in this phase; manual/composer posts may carry `cardUrl` (browser-rendered, already hosted).
- `services/milestones/post.ts`: the state machine — insert `milestone_posts` row `status='posting'` + `content_hash=sha256(content)` FIRST; if `test_mode` → `status='test_mode'`, done; else `createTweet`; success → `sent`+`tweet_id`; failure BEFORE the request is issued (render/hydrate/config/`PostingDisabledError`) → `failed` (auto-retry allowed, event back to `pending` with attempts+1, cap 3); failure AFTER the request is issued (timeout, 5xx, network) → `ambiguous`, event `done` with error, NO retry.
- `services/milestones/reconcile.ts`: for `ambiguous` rows older than 2 min and younger than 24 h, fetch the account timeline, match `content_hash` against `sha256(tweet.text)` (X may rewrite URLs to t.co, so hash the text with URLs stripped on both sides) → `sent`+`tweet_id`; else leave.
- Jobs: `milestonePost` (`defineBackgroundJob`, concurrency 1, body `{ eventIds?: string[]; manual?: { entity, ruleKey|null, text, cardUrl|null, test, postedBy } }`), `milestoneReconcile` (concurrency 1). Boot reaper: mark `posting` rows older than 10 min `ambiguous` (extend the existing reaper in `services/jobs/backgroundJobs.ts` boot path).
- Route `http/routes/milestones.ts`: `POST /jobs/milestone-post`, `POST /jobs/milestone-reconcile`, mounted in `server.ts`.
- ops-runner tests: oauth1 header vector (a known RFC 5849 example), state machine transitions (mock client throwing before vs after "request issued" — model the client as `{ send(): Promise<Response> }` and throw from a pre-send hook vs from the awaited response), reconcile matching with t.co-stripped hashes, render fails loudly on a missing variable, test_mode never calls the client, `X_POSTING_ENABLED=false` → `failed` with `PostingDisabledError` (never ambiguous).
- `ops-runner/src/shared.ts` + `tsconfig.json include`: add `constants/milestone_registry.ts`.

### Task 6: Next admin routes + `services/opsRunner` client

- `submitMilestonePost(body)` / `submitMilestoneReconcile()` in `services/opsRunner/client.ts` (same `request()` helper).
- `GET /api/v2/admin/hub/milestones?kind&…` → `HubMilestoneView` (config from `milestone_tweet_config`; rules from `milestone_rules` joined with the registry labels, current metric values from `hub_overview_counts` + per-rule reads, fired thresholds from `milestone_events` (`done` or `baseline`), overrides; history from `milestone_posts` newest first 50).
- `PUT /api/v2/admin/hub/milestone-override` `{…entity, ruleKey, override|null, muted}` → validates `override` with `validateTemplateTokens(ruleKey, override)` (every `{{token}}` ∈ `rule.variables`; unknown token → 400 with message "Unknown token {{x}} for this rule."), upserts `milestone_entity_overrides` with `updated_by = adminEmail`.
- `POST /api/v2/admin/hub/post` `{…entity, ruleKey|null, text, cardUrl|null, test}` → `submitMilestonePost({ manual: {...} })`; response carries the ops-runner job id and message "Queued." (the hub polls `GET /api/v2/admin/hub/milestones` for the row).
- `POST /api/v2/admin/hub/posts/[id]/mark-posted` `{ tweetUrl }` → `ambiguous → sent` with the parsed tweet id, `posted_by=adminEmail`; `POST …/retry` → allowed ONLY when `status in ('failed','ambiguous')`, records an audit row and re-submits as manual with `source='manual'`.
- Route tests for each (validation, admin gate, envelope, the token validator).

### Task 7: Hub live source + registry validator + sections

- `constants/milestone_registry.ts`: `export function validateTemplateTokens(ruleKey, template): { ok: true } | { ok: false; unknown: string[] }` + tests.
- `data/live.ts`: `milestones()`, `saveMilestoneOverride()`, `post()` over the Task 6 routes; `post()` returns `{ post: <the queued row shape with status "posting">, message: "Queued." }` and the section invalidates; the Milestones section's "Mark posted" / "Retry" buttons become live (`HubDataSource` gains `markPosted(entity, postId, tweetUrl)` and `retryPost(entity, postId)`; the mock implements them as no-op announcements). The composer's `cardUrl` for an auto card: upload the rendered blob to `seo-images` via a new `POST /api/v2/admin/hub/card-upload` (multipart, returns a public URL) before posting.
- Copy: `HUB_COPY.milestones.queued: "Queued."`, `markPostedPrompt: "Paste the post URL"`.

### Task 8: Global settings tab + old tab retirement

- `components/admin/MilestonesAdminSection.tsx` replaces `MilestoneTweetsSection` under `/admin` → Tweets (BOTH tab bars, g144): config (enabled / test_mode / x_posting_enabled), per-rule enabled + ladder editor, default templates editor (validated tokens), recent posts (all entities). Routes `pages/api/v2/admin/milestones/{config,rules,templates}.ts`.
- Migration `…100004_milestones_drop_legacy.sql`: drop `milestone_thresholds`, `milestone_tweet_templates`, `milestone_tweet_history` (after Task 2's copy; keep the singleton config).
- Delete `components/admin/MilestoneTweetsSection.tsx` and its routes under `pages/api/v2/admin/milestone-tweets/*` once nothing imports them.

### Task 9: Env, docs, gates

- Droplet env additions documented in `deploy.md` (`TWITTER_*` ×4, `X_POSTING_ENABLED`), Supabase function secrets for `milestone-dispatch`; `CI.md` untouched (ops-runner deploy filter is broad).
- `docs/features/admin-hub/architecture.md`: pipeline section flipped to Active for phase 3b; mermaid updated; `docs/tech-debt.md`: server-side card render for auto-posts (O1 / 3b') owed; O2 colour axis; the drop of `nomination_custom_share_templates`.
- Gates as in Global Constraints; the last two are human-watched runs on staging/testnet.
