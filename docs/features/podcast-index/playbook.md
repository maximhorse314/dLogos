# Playbook: podcast index

Scope: `services/podcastIndex`, the feed sync in `services/episodes`, ops-runner's index process
(`ops-runner/src/podcastIndex/`, `--run-mode=poll`), the lanes in `episode_jobs`, the /admin
"Podcast index" tab. Design: [architecture.md](architecture.md). Debt: [tech-debt.md](tech-debt.md).

## Rules (MUST FOLLOW)

1. **Database work is a service function.** A read or write of `podcast_tracking`,
   `service_heartbeats`, `pipeline_spend`, `episode_jobs`, `episode_speakers`, `profile_aliases` or
   `speaker_identify_queue` lives in `services/podcastIndex` (or `services/episodes` for episodes and
   their jobs) on Drizzle; ops-runner calls it through `callService` and holds no SQL
   ([ops-runner playbook](../ops-runner/playbook.md)). No RPC, view or index
   ([services.md](../../playbooks/services.md) §3).
2. **Claims are one transaction.** Select the next row `FOR UPDATE SKIP LOCKED` in the claim's order,
   mark it and return it in the same transaction (`claimEpisodeJob`: `priority DESC, available_at,
   created_at, id`, `available_at <= now()`; the identification claim: realtime, on-demand, backfill,
   then `available_at`). The legacy worker's `claim_episode_job` keeps the same order: change both or
   neither.
3. **Settle and hand on in one transaction.** `completeEpisodeJob` and `failEpisodeJob` lock the
   episode, then re-read the running job and queue its successor before committing its terminal
   status. `queueFullProcessing` takes the same episode lock. Handlers never queue their own next
   stage. A failed speakers job still queues a full request's breakdown. A claimed payload is only
   the handler's snapshot; the service's current row decides the handoff.
4. **Locked speaker decisions are never overwritten,** including segment names and `speaker_map`.
   The writer re-reads locked rows inside its episode transaction: a linked row keeps its saved map
   entry (falling back to the profile's display name); an unlinked row keeps its corrected name.
   Group links lock affected episodes in id order before changing speaker rows.
   One profile links at most once per episode; a stale plan trying to reuse a locked profile
   degrades to `needs_review`, never an error.
5. **People are profile ids** (CLAUDE.md §3 rule 17). A handle in show notes is evidence for scoring,
   never a key; a profile is created only from a web-search pick (`services/webPeopleSearch` `mintPersonFromPick`).
6. **Spend before the next paid call.** A paid call writes `pipeline_spend` (the service writes the UTC
   `day`; the column has no default) and the next one checks its lane's cap.
7. **Fan requests go through `queueFullProcessing`** (`services/episodes/processing.ts`), never a
   bare insert: it picks the leg and promotes live sweep work to `on_demand` + `full`, preserving a
   higher priority. Queued work becomes due now; the remaining stages of running work use that lane.
   Postponement passes the claimed lane, so an old lane's wait cannot delay a newly promoted request.
8. **Settings change by admin action only:** the SQL editor on that environment's dashboard, after
   the owner's word. Never from code or an agent.

## Settings

One row, `app_configs.podcast_index_settings`, parsed by `schemas/podcast-index/settings.ts`
(strips unknown keys, fails closed; a broken section turns only that section off).

| Key | Turns on | Ships |
|---|---|---|
| `enabled` | detection and the realtime lane | off |
| `detection.{enabled,maxChecksPerMinute,batchSize,websub}` | the feed checker, its rate, WebSub | off |
| `transcription.enabled`, `concurrency`, caps, `ratesUsdPerMin` | the transcript job (all lanes), its budgets | off |
| `transcription.backfillEnabled` | the backfill lane | off |
| `speakers.enabled`, `linkThreshold` 0.85, `linkMargin` 0.15 | the speakers job | on |
| `speakers.creation.enabled`, `dailyCap`, `minSpeakingMs` 120000 | profile creation from web search, any show's named guests | on |

Staging tracks three shows only. Creation ships on (the engineer, 2026-10-28): every named guest is
linked or created. Turn speakers on in staging first and spot-check the created profiles in the
review panes before production; `speakerIdentifyEval.ts` (20 same-name cases) and
`speakerGoldEval.ts` are quality checks to run once a person has written their inputs.

## How to add or change

- **A new read or write:** a function in the right `services/podcastIndex/<file>.ts`, exported from
  its block of `index.ts`, with a PGlite test; then the ops-runner door that calls it.
- **A new stage (`subjects`, `index`):** add the job type to the migration's check and to
  `EpisodeJobType`, a handler under `ops-runner/src/podcastIndex/jobs/`, queue it from the previous
  stage in the terminal service's transaction using the current row, and register the types the
  index process reaps.
- **A schema change:** a Supabase migration (order-checked, `npm run migrations:check-order`), then
  regenerate the Drizzle files without Docker: push the migration to a throwaway `scratch/<name>`
  branch; `db-schema.yml` commits the regenerated `db/schema.ts`, `db/relations.ts`,
  `db/demoSchema.generated.ts` and `db/schema.fingerprint` there (`gh run watch`); take the four
  files whole onto the feature branch (`git checkout scratch/<name> -- <the four files>`) and delete
  the scratch branch. Never edit them by hand. Pushing is the engineer's step.

## Checks

- App services: `npm run test:pglite` (`services/__tests__/pglite/podcastIndex*.pglite.ts`,
  `episodes.pglite.ts`, `episodeVideos.pglite.ts`): claim order and leases, version conflicts, locked
  rows, one profile per episode, segment renames, the on-demand lane and chain upgrades.
- ops-runner: `cd ops-runner && npm run typecheck && npm test && npm run test:pglite`; jest mocks the
  services and runs no SQL.
- The gates before each switch: `transcriptionLatency.ts --hours 48`, `detectionLatency.ts`,
  `speakerGoldEval.ts`, `speakerIdentifyEval.ts` (`ops-runner/src/scripts/podcast-index/`).
- Demo mode: the six index tables are ledgered in `mocks/demo/OUT_OF_DEMO_SCOPE.ts`.

## Traps

- **Cutover order:** deploy the worker without transcription and speakers before ops-runner claims
  them. A `speakers` job the old worker wins renames segments, writes no `episode_speakers` rows,
  queues no identification, and nothing runs it again ([deploy.md](../../../deploy.md)).
- **PGlite does not enforce `NULLS NOT DISTINCT`** on `uq_profile_aliases` (the generated schema
  drops it): a duplicate global alias passes a PGlite test. Check for it in the service.
- **Express 4 does not catch a rejected async route handler:** the process exits. Every async route
  catches its own errors ([ops-runner debt](../ops-runner/tech-debt.md)).
- **An MP3 can open with megabytes of ID3 tag:** a byte-range clip must start after it (`id3TagEnd`).
- **Production profile search returns duplicate hosts** (two Joe Rogans, three Shawn Ryans):
  resolution expects them.
- **Deadlines nest:** audio download 15 min, Deepgram 20 min, the stuck-job reaper 45 min. A test
  pins that the reaper waits longer than both.
