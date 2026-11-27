# Podcast Index P2: Transcription in ops-runner — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ops-runner's index process transcribes tracked shows' new episodes (feed transcript first, Deepgram otherwise) over `episode_jobs` with priorities, backoff, per-lane daily spend caps and versioned transcripts, and the Railway worker stops transcribing.

**Architecture:** One migration adds job priority/backoff, transcript versioning columns, `pipeline_spend`, a private raw-transcript bucket and two RPCs (atomic segment replace, today's spend). The index process (`RUN_MODE=poll`) gains a generic job runner (claim per type, settle, backoff, shutdown re-queue, reaper) and one handler, `transcript`. Feed ingest enqueues fresh episodes of `transcribe` shows; the app's generate button and partner API enqueue on the `on_demand` lane with `mode: full`. The worker keeps `speakers` (its LLM naming) until P3, and its speakers job — not the transcript job — enqueues breakdown, so breakdown always reads named segments.

**Tech Stack:** ops-runner (Node 22, TypeScript, tsx, Jest/ts-jest, supabase-js), Postgres/PostgREST (Supabase), Deepgram Nova-3 REST, Next.js Pages API routes, Railway worker (tsx, Jest), zod v3 shared contracts.

**Spec:** `docs/superpowers/specs/2026-10-07-podcast-index-design.md` (§4.2, §4.3, §4.8, §4.9, §4.10, §6.1, §7, §11 P2 row, §12). Architecture record: `docs/architecture/podcast-index.md`. P0+P1 plan and ledger: `docs/superpowers/plans/2026-10-07-podcast-index-p0-p1.md`, `.superpowers/sdd/2026-10-07-podcast-index-p0-p1/progress.md`.

**Branch:** `feature/podcast-index` (PR #2447), worktree `.claude/worktrees/podcast-index`. Every podcast index phase is built on this one branch.

## Deviations from the spec (for review before execution)

Each is argued from the spec's own goals; each is reversible.

1. **No Deepgram callback mode.** §6.1 step 3 sends episodes over 3 hours with `callback=`. P2 transcribes every episode synchronously with a 20-minute socket timeout. Nova-3 processes a 3-hour file in about a minute, and a callback needs a durable "awaiting vendor" state that collides with the 30-minute stuck-job reapers. A timeout fails as `vendor_failed` and retries with backoff. Logged in `docs/tech-debt.md`.
2. **The worker keeps `speakers` until P3.** §11 says the worker claims only `breakdown`/`factcheck` after cutover. Until P3 ships the resolution engine, the worker's existing LLM naming (`identifySpeakers`) stays the only thing that turns "Speaker 0" into a name, so the worker keeps claiming `speakers`. ops-runner's transcript job enqueues `speakers`; the worker's speakers job enqueues `breakdown` when `mode = full` (§6.1 step 5 enqueues breakdown at the transcript step, which would race naming).
3. **An `on_demand` lane with its own cap.** §4.8 names three lanes but §4.10 gives caps only for realtime and backfill. P2 adds `onDemandDailyBudgetUsd` (default $10) so partner and admin requests cannot starve realtime, and runs the `on_demand` lane whenever transcription is enabled, independent of the index master switch, so the generate button and partner API keep working while detection is off.
4. **Shutdown re-queues at once.** §7 leaves in-flight jobs `running` for the 30-minute reaper. P2 aborts them after a 20-second grace (PM2 kills at 30 s) and puts them back in the queue without spending an attempt, so a deploy adds seconds, not half an hour. The reaper stays for hard kills, and each process reaps only its own job types (the worker's reaper today requeues every type).
5. **Only the columns P2 writes.** Of §4.2's columns P2 adds `transcript_version`, `transcript_vendor`, `transcript_hash`, `transcript_raw_path`, `transcribed_at`, `pipeline_failure`. `speakers_resolved_at`, `subjects_tagged_at`, `indexed_at` and the `job_type` CHECK widening (`subjects`, `index`) arrive with P3/P6.
6. **`speaker` stays "Speaker N".** §4.3 sets `speaker` to the raw label until resolution. The worker's naming keys on `/^speaker[\s_-]*\d+$/i` and rewrites rows `WHERE speaker = label`, so Deepgram segments keep `speaker = "Speaker N"` and the raw label goes to `speaker_label = "S{N}"`.
7. **Keyterm sources.** §6.1 lists hosts, title and description names, and nominees with votes on the show. `<podcast:person>` tags are parsed but not stored by P1, so they join keyterms in P3 when the speakers job stores them.
8. **A job with no payload reads as `on_demand` + `full`.** Every job enqueued before P2 came from the generate button or the partner API, which always wanted a breakdown; an older app build still running during the rollout keeps that behavior.

## Global Constraints

- Migrations: never run against staging or production by hand; a Supabase preview branch first, and only after @arnob has reviewed the SQL (n13). `npm run migrations:check-order` after committing (it reads committed trees, g103).
- New tables are service-role only: `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT ... TO service_role`. New functions likewise (`REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role`).
- Shared contract files (`schemas/podcast-index/*`) import **only `zod`** (v3). ops-runner reaches them through `ops-runner/src/shared.ts` (already re-exports `schemas/podcast-index`), never `@/`.
- Settings fail closed: anything unreadable means off. A broken `transcription` section turns transcription off and must not turn detection off.
- PostgREST `select` strings carry no whitespace (g141); `profiles` has no `name` column (g131/g140): use `first_name`, `last_name`.
- `episode_jobs` is publicly readable (RLS `episode_jobs_public_read`): its `error` column holds a fixed failure code and a short message, never a vendor response body, URL with credentials, or stack.
- Audio and feed-transcript requests send the honest bot User-Agent `FEED_USER_AGENT` from `ops-runner/src/podcastIndex/feeds/fetchFeed.ts` (`dLogosIndexer/1.0 (+https://dlogos.xyz/bot)`).
- Audio never sits whole in memory: download streams to a temp file, upload streams from it with a `Content-Length`; the temp directory is removed on every path.
- Lanes and priorities: `realtime` 100, `on_demand` 80, `backfill` 10 (spec §4.9). Retry backoff `available_at = now + 2^attempts minutes`, at most 3 attempts.
- Transcript writes are atomic: the `replace_episode_transcript` RPC deletes and inserts segments and updates the episode in one transaction.
- Commits: the repo rule is no `git add`/`commit`/`push` without the user's explicit word. Commit steps below run only after the user authorizes commits for this execution; otherwise ledger `commit deferred` and continue.
- Run commands from the worktree with absolute paths (`/Users/ankit/code/dLogos/.claude/worktrees/podcast-index`); zsh does not word-split `$VAR` (g213), and never name a variable `path`.
- ops-runner CI is manual (g94): `cd ops-runner && npm test && npm run typecheck` locally. `podcastIndexGold.test.ts` stays red by design until the gold set is verified; `campaignLinearTemplate.test.ts` fails outside UTC (run with `TZ=UTC`).

## Review Focus

1. **A newly tracked show or a host migration must not enqueue its catalog.** A first sync or a bulk insert (>50 new rows) has `first_seen_at = null`; nothing older than 7 days is enqueued; a 2,500-episode feed costs zero transcript jobs. (Task 11 tests.)
2. **A job from an older app build (no payload) still gets its breakdown.** Read as `on_demand` + `full`, carried explicitly into the `speakers` payload, and the worker enqueues breakdown only on an explicit `mode: "full"`. (Task 2 and Task 14 tests.)
3. **A deploy in the middle of a transcription.** The job goes back to `queued` at once with its attempt refunded, the temp audio is removed, and no partial transcript is written. (Task 4 and Task 10 tests.)
4. **A CDN that refuses the bot User-Agent or a dead enclosure.** 403/404/410 fail the job permanently with `download_failed` (no retry storm, no Deepgram charge); 5xx and network errors retry. (Task 7 tests.)
5. **The daily cap is reached mid-day.** The job is postponed to the next UTC midnight without spending an attempt, `pipeline_failure = 'budget_exhausted'` is set, and on-demand spend never counts against the realtime cap. (Task 5 and Task 10 tests.)

## File Structure

| Path | Responsibility |
|---|---|
| `supabase/migrations/20261013100000_podcast_index_transcription.sql` | Job priority/backoff + claim v2, episode transcript columns, `speaker_label`, `pipeline_spend`, `pipeline_spend_today`, `replace_episode_transcript`, private bucket, settings `transcription` section (off) |
| `supabase/tests/database/podcast_index/transcription.test.sql` | pgTAP for the migration |
| `schemas/podcast-index/jobs.ts` | Lanes, priorities, job payload reader, on-demand job builder (shared contract) |
| `schemas/podcast-index/settings.ts` | + `transcription` section, `laneEnabled`, `laneBudgetUsd` |
| `ops-runner/src/podcastIndex/jobs/failure.ts` | `JobFailure` (code + permanent flag), `failureText` |
| `ops-runner/src/podcastIndex/jobs/backoff.ts` | `MAX_ATTEMPTS`, `retryAt`, `nextUtcMidnight` |
| `ops-runner/src/podcastIndex/jobs/repo.ts` | `episode_jobs` adapter: claim, complete, retry, fail, postpone, reap, enqueue |
| `ops-runner/src/podcastIndex/jobs/runner.ts` | Claim loop per handler type, `settleJob`, shutdown re-queue |
| `ops-runner/src/podcastIndex/jobs/transcriptJob.ts` | The `transcript` handler (pure orchestration over injected deps) |
| `ops-runner/src/podcastIndex/jobs/wiring.ts` | Production deps for the transcript handler |
| `ops-runner/src/podcastIndex/spend/budget.ts` | `transcriptionCostUsd` |
| `ops-runner/src/podcastIndex/spend/repo.ts` | `pipeline_spend` adapter |
| `ops-runner/src/podcastIndex/transcription/feedTranscript.ts` | Port of `worker/src/transcripts/parse.ts` + `StoredSegment` |
| `ops-runner/src/podcastIndex/transcription/audio.ts` | Stream audio to a temp file |
| `ops-runner/src/podcastIndex/transcription/deepgram.ts` | Listen URL, response mapper, streaming file POST, `transcribeAudio` |
| `ops-runner/src/podcastIndex/transcription/keyterms.ts` | Name candidates for Deepgram keyterm prompting |
| `ops-runner/src/podcastIndex/transcription/context.ts` | Episode + nominee reads for the job |
| `ops-runner/src/podcastIndex/transcription/store.ts` | Raw upload, atomic replace, failure marks, path + hash |
| `ops-runner/src/podcastIndex/feeds/ingest.ts`, `feeds/db.ts` | + fresh-episode enqueue |
| `ops-runner/src/podcastIndex/process.ts`, `src/main.ts`, `src/config.ts` | Runner + reaper wiring, `DEEPGRAM_API_KEY` |
| `ops-runner/src/scripts/podcast-index/transcriptionLatency.ts` | P2 gate numbers |
| `pages/api/v2/episodes/[id]/generate.ts`, `pages/api/v2/partner/episodes/process.ts` | On-demand lane |
| `worker/src/{index,queue,config}.ts`, `worker/src/jobs/speakers.ts` | Cutover: no transcript, speakers → breakdown on `full`, scoped reaper |
| Deleted: `worker/src/jobs/transcript.ts`, `worker/src/jobs/transcriptStrategy.ts`, `worker/src/transcripts/*`, their tests | One transcript implementation |

## Setup (before Task 1)

- [ ] **Install dependencies in the new worktree** (APFS clone, never a symlink, g28):

```bash
W=/Users/ankit/code/dLogos/.claude/worktrees/podcast-index
P1=/Users/ankit/code/dLogos/.claude/worktrees/podcast-index
cp -Rc $P1/node_modules $W/node_modules
cp -Rc $P1/ops-runner/node_modules $W/ops-runner/node_modules
cp $P1/.env.local $W/.env.local
cd $W/worker && npm ci 2>&1 | tail -2
```

Expected: `added N packages` from the worker install; `ls $W/ops-runner/node_modules/@supabase` lists `supabase-js`.

- [ ] **Baseline** (record in the ledger):

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && TZ=UTC npx jest 2>&1 | grep -E "^Tests:|^Test Suites:|FAIL"
```

Expected: only `podcastIndexGold.test.ts` fails.

---

### Task 1: Migration — job priority, transcript versioning, spend ledger, raw bucket

**Files:**
- Create: `supabase/migrations/20261013100000_podcast_index_transcription.sql`
- Test: `supabase/tests/database/podcast_index/transcription.test.sql`

**Interfaces:**
- Produces (SQL): columns `episode_jobs.priority smallint`, `episode_jobs.available_at timestamptz`; `episodes.transcript_version int`, `transcript_vendor`, `transcript_hash`, `transcript_raw_path`, `transcribed_at`, `pipeline_failure`; `episode_transcript_segments.speaker_label`; table `pipeline_spend`; `claim_episode_job(p_job_types text[])` (same signature, priority order, skips future `available_at`); `pipeline_spend_today(p_lane text) RETURNS numeric`; `replace_episode_transcript(p_episode_id uuid, p_version integer, p_segments jsonb, p_meta jsonb) RETURNS integer` (raises `version_conflict`, `no_segments`, `episode_not_found` with SQLSTATE P0001); bucket `episode-transcripts` (private); `app_configs.podcast_index_settings` gains a `transcription` section with `enabled: false`.

- [ ] **Step 1: Write the pgTAP test**

```sql
-- supabase/tests/database/podcast_index/transcription.test.sql
BEGIN;
SELECT plan(17);

SELECT has_column('public', 'episode_jobs', 'priority', 'episode_jobs.priority exists');
SELECT has_column('public', 'episode_jobs', 'available_at', 'episode_jobs.available_at exists');
SELECT has_column('public', 'episode_transcript_segments', 'speaker_label', 'segments carry the raw diarization label');
SELECT has_column('public', 'episodes', 'transcript_version', 'episodes.transcript_version exists');
SELECT has_table('public', 'pipeline_spend', 'pipeline_spend exists');

SELECT id AS pod FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
INSERT INTO public.episodes (podcast_id, guid, slug, title)
VALUES (:'pod', 'pgtap-p2-a', 'pgtap-p2-a', 'A'), (:'pod', 'pgtap-p2-b', 'pgtap-p2-b', 'B');
SELECT id AS ep_a FROM public.episodes WHERE podcast_id = :'pod' AND guid = 'pgtap-p2-a' \gset
SELECT id AS ep_b FROM public.episodes WHERE podcast_id = :'pod' AND guid = 'pgtap-p2-b' \gset

-- Claim order: isolate from any queued rows the branch already has.
UPDATE public.episode_jobs SET status = 'done' WHERE status = 'queued';
INSERT INTO public.episode_jobs (episode_id, job_type, priority)
VALUES (:'ep_a', 'transcript', 10), (:'ep_b', 'transcript', 100);
SELECT is(
  (SELECT episode_id FROM public.claim_episode_job(ARRAY['transcript'])),
  :'ep_b'::uuid, 'the higher priority job is claimed first');
UPDATE public.episode_jobs SET available_at = now() + interval '1 hour'
WHERE episode_id = :'ep_a' AND status = 'queued';
SELECT is(
  (SELECT count(*)::int FROM public.claim_episode_job(ARRAY['transcript'])),
  0, 'a job whose available_at is in the future is not claimed');

INSERT INTO public.episode_transcript_segments (episode_id, idx, start_ms, text) VALUES (:'ep_a', 0, 0, 'old');
SELECT is(
  public.replace_episode_transcript(
    :'ep_a', 1,
    '[{"idx":0,"start_ms":0,"end_ms":1000,"speaker":"Speaker 0","speaker_label":"S0","text":"hello"},
      {"idx":1,"start_ms":1000,"end_ms":null,"speaker":"Speaker 1","speaker_label":"S1","text":"hi"}]'::jsonb,
    '{"source":"asr","vendor":"deepgram:nova-3","hash":"h1","raw_path":"p/e/v1.json.gz"}'::jsonb),
  1, 'replace returns the new version');
SELECT is(
  (SELECT count(*)::int FROM public.episode_transcript_segments WHERE episode_id = :'ep_a'),
  2, 'old segments are replaced, not appended');
SELECT is(
  (SELECT transcript_status || '/' || transcript_version || '/' || transcript_vendor || '/' || transcript_source
     FROM public.episodes WHERE id = :'ep_a'),
  'ready/1/deepgram:nova-3/asr', 'the episode is marked ready with version, vendor and source');
SELECT throws_ok(
  format($$SELECT public.replace_episode_transcript(%L, 1, '[{"idx":0,"start_ms":0,"text":"x"}]'::jsonb, '{}'::jsonb)$$, :'ep_a'),
  'P0001', 'version_conflict', 'a stale version is refused');
SELECT throws_ok(
  format($$SELECT public.replace_episode_transcript(%L, 2, '[]'::jsonb, '{}'::jsonb)$$, :'ep_a'),
  'P0001', 'no_segments', 'an empty transcript is refused');

SELECT public.pipeline_spend_today('realtime') AS base \gset
INSERT INTO public.pipeline_spend (lane, vendor, operation, units, unit, cost_usd) VALUES
  ('realtime', 'deepgram', 'transcribe', 600, 'audio_seconds', 0.05),
  ('realtime', 'deepgram', 'transcribe', 600, 'audio_seconds', 0.05),
  ('backfill', 'deepgram', 'transcribe', 60, 'audio_seconds', 1);
SELECT is(public.pipeline_spend_today('realtime') - :'base'::numeric, 0.10::numeric, 'today''s spend is summed per lane');

SELECT is((SELECT public FROM storage.buckets WHERE id = 'episode-transcripts'), false, 'the raw transcript bucket is private');
SELECT ok(NOT has_table_privilege('anon', 'public.pipeline_spend', 'SELECT'), 'anon cannot read pipeline_spend');
SELECT ok(
  NOT has_function_privilege('anon', 'public.replace_episode_transcript(uuid, integer, jsonb, jsonb)', 'EXECUTE'),
  'anon cannot write transcripts');
SELECT is(
  (SELECT value::jsonb -> 'transcription' ->> 'enabled' FROM public.app_configs WHERE key = 'podcast_index_settings'),
  'false', 'transcription ships disabled');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration**

```sql
-- supabase/migrations/20261013100000_podcast_index_transcription.sql
-- ============================================================================
-- Podcast index P2 (spec docs/superpowers/specs/2026-10-07-podcast-index-design.md
-- §4.2, §4.3, §4.8, §4.9, §4.10): job priority and backoff, transcript
-- versioning, the spend ledger, the raw-transcript bucket, and the
-- settings' transcription section (shipped OFF).
-- Plan: docs/superpowers/plans/2026-10-08-podcast-index-p2-transcription.md
-- ============================================================================
BEGIN;

-- 1. episode_jobs: priority + backoff. The worker's claim call is unchanged.
ALTER TABLE public.episode_jobs
  ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS available_at timestamptz NOT NULL DEFAULT now();

DROP INDEX IF EXISTS public.idx_episode_jobs_claim;
CREATE INDEX IF NOT EXISTS idx_episode_jobs_claim_v2
  ON public.episode_jobs (priority DESC, available_at, created_at)
  WHERE status = 'queued';

CREATE OR REPLACE FUNCTION public.claim_episode_job(p_job_types text[])
RETURNS SETOF public.episode_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.episode_jobs j
  SET status = 'running',
      attempts = j.attempts + 1,
      started_at = timezone('utc', now())
  WHERE j.id = (
    SELECT id FROM public.episode_jobs
    WHERE status = 'queued'
      AND job_type = ANY(p_job_types)
      AND available_at <= now()
    ORDER BY priority DESC, available_at, created_at, id
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING j.*;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_episode_job(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_episode_job(text[]) TO service_role;

-- 2. episodes: transcript versioning (only the columns P2 writes; later phases add theirs).
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS transcript_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transcript_vendor text,
  ADD COLUMN IF NOT EXISTS transcript_hash text,
  ADD COLUMN IF NOT EXISTS transcript_raw_path text,
  ADD COLUMN IF NOT EXISTS transcribed_at timestamptz,
  ADD COLUMN IF NOT EXISTS pipeline_failure text;
COMMENT ON COLUMN public.episodes.pipeline_failure IS
  'Last pipeline failure code (download_failed, no_audio, vendor_failed, budget_exhausted, ...). Cleared when a transcript is written.';

-- 3. segments: the raw diarization label; `speaker` keeps the display name.
ALTER TABLE public.episode_transcript_segments
  ADD COLUMN IF NOT EXISTS speaker_label text;

-- 4. pipeline_spend: what we paid, per episode and lane (§4.8).
CREATE TABLE IF NOT EXISTS public.pipeline_spend (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  lane text NOT NULL CHECK (lane IN ('realtime', 'on_demand', 'backfill')),
  vendor text NOT NULL,
  operation text NOT NULL,
  units numeric NOT NULL,
  unit text NOT NULL,
  cost_usd numeric(10,4) NOT NULL,
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pipeline_spend_day ON public.pipeline_spend (day, lane);
ALTER TABLE public.pipeline_spend ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pipeline_spend FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pipeline_spend TO service_role;

CREATE OR REPLACE FUNCTION public.pipeline_spend_today(p_lane text)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(cost_usd), 0)
  FROM public.pipeline_spend
  WHERE day = (now() AT TIME ZONE 'utc')::date AND lane = p_lane;
$$;
REVOKE EXECUTE ON FUNCTION public.pipeline_spend_today(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pipeline_spend_today(text) TO service_role;

-- 5. Atomic transcript replace (§4.3): one transaction, version-checked.
CREATE OR REPLACE FUNCTION public.replace_episode_transcript(
  p_episode_id uuid, p_version integer, p_segments jsonb, p_meta jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current integer;
BEGIN
  SELECT transcript_version INTO v_current FROM public.episodes WHERE id = p_episode_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'episode_not_found';
  END IF;
  IF p_version <> v_current + 1 THEN
    RAISE EXCEPTION 'version_conflict';
  END IF;
  IF jsonb_typeof(p_segments) <> 'array' OR jsonb_array_length(p_segments) = 0 THEN
    RAISE EXCEPTION 'no_segments';
  END IF;

  DELETE FROM public.episode_transcript_segments WHERE episode_id = p_episode_id;
  INSERT INTO public.episode_transcript_segments (episode_id, idx, start_ms, end_ms, speaker, speaker_label, text)
  SELECT p_episode_id,
         (s->>'idx')::int,
         (s->>'start_ms')::int,
         (s->>'end_ms')::int,
         s->>'speaker',
         s->>'speaker_label',
         s->>'text'
  FROM jsonb_array_elements(p_segments) AS s;

  UPDATE public.episodes
  SET transcript_status = 'ready',
      transcript_source = p_meta->>'source',
      transcript_vendor = p_meta->>'vendor',
      transcript_version = p_version,
      transcript_hash = p_meta->>'hash',
      transcript_raw_path = p_meta->>'raw_path',
      transcribed_at = now(),
      pipeline_failure = NULL
  WHERE id = p_episode_id;
  RETURN p_version;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.replace_episode_transcript(uuid, integer, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_episode_transcript(uuid, integer, jsonb, jsonb) TO service_role;

-- 6. Private bucket for the vendor's raw output ({podcast_id}/{episode_id}/v{n}.json.gz).
INSERT INTO storage.buckets (id, name, public)
VALUES ('episode-transcripts', 'episode-transcripts', false)
ON CONFLICT (id) DO NOTHING;

-- 7. Settings: add the transcription section, OFF. Never overwrites an edited row.
UPDATE public.app_configs
SET value = (value::jsonb || jsonb_build_object('transcription', jsonb_build_object(
  'enabled', false,
  'vendor', 'deepgram',
  'model', 'nova-3',
  'keyterms', true,
  'concurrency', 4,
  'dailyBudgetUsd', 16,
  'onDemandDailyBudgetUsd', 10,
  'backfillEnabled', false,
  'backfillDailyBudgetUsd', 120,
  'ratesUsdPerMin', jsonb_build_object('deepgram', 0.0043, 'deepgramKeyterms', 0.0013)
)))::text
WHERE key = 'podcast_index_settings' AND NOT (value::jsonb ? 'transcription');

ANALYZE public.episode_jobs;

COMMIT;
```

- [ ] **Step 3: Check ordering and syntax locally**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && grep -c "REVOKE" supabase/migrations/20261013100000_podcast_index_transcription.sql`
Expected: `4`.

The pgTAP file runs for real only on a preview branch after @arnob's review (n13); record "pgTAP pending preview branch" in the ledger. Do NOT run it against staging.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261013100000_podcast_index_transcription.sql supabase/tests/database/podcast_index/transcription.test.sql
git commit -m "feat(podcast-index): migration for job priority, transcript versioning and spend"
```

Then: `npm run migrations:check-order` → Expected: `✅ ... new migration(s) all sort after base head`.

---

### Task 2: Shared contracts — lanes, job payload, transcription settings

**Files:**
- Create: `schemas/podcast-index/jobs.ts`, `schemas/podcast-index/__tests__/jobs.test.ts`
- Modify: `schemas/podcast-index/settings.ts`, `schemas/podcast-index/index.ts`, `schemas/podcast-index/__tests__/settings.test.ts`

**Interfaces:**
- Produces: `JOB_LANES`, `type JobLane = "realtime" | "on_demand" | "backfill"`, `JOB_MODES`, `type JobMode = "full" | "transcript_only"`, `LANE_PRIORITY: Record<JobLane, number>`, `interface EpisodeJobPayload { lane: JobLane; mode: JobMode }`, `readJobPayload(raw: unknown): EpisodeJobPayload`, `onDemandJob(episodeId: string, jobType: "transcript" | "breakdown"): { episode_id; job_type; priority; payload: EpisodeJobPayload }`; `TranscriptionSettingsSchema`, `type TranscriptionSettings`, `PodcastIndexSettings.transcription?: TranscriptionSettings`, `laneEnabled(s: PodcastIndexSettings, lane: JobLane): boolean`, `laneBudgetUsd(t: TranscriptionSettings, lane: JobLane): number`.

- [ ] **Step 1: Write the failing tests**

```ts
// schemas/podcast-index/__tests__/jobs.test.ts
import { LANE_PRIORITY, onDemandJob, readJobPayload } from "../jobs";

describe("readJobPayload", () => {
  it("reads an explicit lane and mode", () => {
    expect(readJobPayload({ lane: "realtime", mode: "transcript_only" })).toEqual({ lane: "realtime", mode: "transcript_only" });
  });

  it.each([
    ["null (a job enqueued before P2)", null],
    ["an empty object", {}],
    ["an unknown lane", { lane: "weekly", mode: "full" }],
    ["a string", "full"],
  ])("reads %s as an on-demand job that wants the breakdown", (_label, raw) => {
    expect(readJobPayload(raw)).toEqual({ lane: "on_demand", mode: "full" });
  });

  it("fills a missing mode with full and keeps the lane", () => {
    expect(readJobPayload({ lane: "backfill" })).toEqual({ lane: "backfill", mode: "full" });
  });
});

describe("onDemandJob", () => {
  it("builds the row the generate button and partner API insert", () => {
    expect(onDemandJob("ep-1", "transcript")).toEqual({
      episode_id: "ep-1",
      job_type: "transcript",
      priority: 80,
      payload: { lane: "on_demand", mode: "full" },
    });
  });

  it("orders lanes realtime > on_demand > backfill", () => {
    expect(LANE_PRIORITY.realtime).toBeGreaterThan(LANE_PRIORITY.on_demand);
    expect(LANE_PRIORITY.on_demand).toBeGreaterThan(LANE_PRIORITY.backfill);
  });
});
```

Append to `schemas/podcast-index/__tests__/settings.test.ts` (and change the existing "ignores keys later phases add" test's input from `transcription: { enabled: true }` to `speakers: { enabled: true }`, since `transcription` is now a known key):

```ts
import { laneBudgetUsd, laneEnabled } from "../settings";

const transcription = {
  enabled: true,
  vendor: "deepgram" as const,
  model: "nova-3",
  keyterms: true,
  concurrency: 4,
  dailyBudgetUsd: 16,
  onDemandDailyBudgetUsd: 10,
  backfillEnabled: false,
  backfillDailyBudgetUsd: 120,
  ratesUsdPerMin: { deepgram: 0.0043, deepgramKeyterms: 0.0013 },
};

describe("transcription settings", () => {
  it("parses a valid transcription section", () => {
    expect(parsePodcastIndexSettings({ ...valid, transcription }).transcription).toEqual(transcription);
  });

  it("a broken transcription section turns transcription off and leaves detection on", () => {
    const s = parsePodcastIndexSettings({ ...valid, transcription: { enabled: true } });
    expect(s.transcription).toBeUndefined();
    expect(detectionActive(s)).toBe(true);
  });

  it("on_demand runs with transcription enabled even when the index master switch is off", () => {
    const s = parsePodcastIndexSettings({ ...valid, enabled: false, transcription });
    expect(laneEnabled(s, "on_demand")).toBe(true);
    expect(laneEnabled(s, "realtime")).toBe(false);
  });

  it("backfill needs backfillEnabled; nothing runs with transcription off", () => {
    const on = parsePodcastIndexSettings({ ...valid, transcription });
    expect(laneEnabled(on, "realtime")).toBe(true);
    expect(laneEnabled(on, "backfill")).toBe(false);
    const off = parsePodcastIndexSettings({ ...valid, transcription: { ...transcription, enabled: false } });
    expect(laneEnabled(off, "on_demand")).toBe(false);
    expect(laneEnabled(DISABLED_PODCAST_INDEX_SETTINGS, "on_demand")).toBe(false);
  });

  it("each lane has its own cap", () => {
    expect(laneBudgetUsd(transcription, "realtime")).toBe(16);
    expect(laneBudgetUsd(transcription, "on_demand")).toBe(10);
    expect(laneBudgetUsd(transcription, "backfill")).toBe(120);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest schemas/podcast-index 2>&1 | tail -15`
Expected: FAIL — `Cannot find module '../jobs'` and `laneEnabled is not a function` (or a TS export error).

- [ ] **Step 3: Implement**

```ts
// schemas/podcast-index/jobs.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports zod only.
 *
 * episode_jobs lanes, priorities and payload (spec §4.8, §4.9). A job with no
 * payload predates P2: it came from the generate button or the partner API,
 * which always wanted the breakdown, so it reads as on_demand + full.
 */
import { z } from "zod";

export const JOB_LANES = ["realtime", "on_demand", "backfill"] as const;
export type JobLane = (typeof JOB_LANES)[number];

export const JOB_MODES = ["full", "transcript_only"] as const;
export type JobMode = (typeof JOB_MODES)[number];

export const LANE_PRIORITY: Record<JobLane, number> = { realtime: 100, on_demand: 80, backfill: 10 };

export interface EpisodeJobPayload {
  lane: JobLane;
  mode: JobMode;
}

const PayloadSchema = z.object({
  lane: z.enum(JOB_LANES).optional(),
  mode: z.enum(JOB_MODES).optional(),
});

export function readJobPayload(raw: unknown): EpisodeJobPayload {
  const parsed = PayloadSchema.safeParse(raw ?? {});
  const value = parsed.success ? parsed.data : {};
  return { lane: value.lane ?? "on_demand", mode: value.mode ?? "full" };
}

/** The row a fan-facing trigger (generate button, partner API) inserts. */
export function onDemandJob(episodeId: string, jobType: "transcript" | "breakdown") {
  return {
    episode_id: episodeId,
    job_type: jobType,
    priority: LANE_PRIORITY.on_demand,
    payload: { lane: "on_demand", mode: "full" } as EpisodeJobPayload,
  };
}
```

In `schemas/podcast-index/settings.ts`, add after the imports:

```ts
import type { JobLane } from "./jobs";

export const TranscriptionSettingsSchema = z.object({
  enabled: z.boolean(),
  vendor: z.literal("deepgram"),
  model: z.string().min(1).max(40),
  keyterms: z.boolean(),
  concurrency: z.number().int().min(1).max(16),
  dailyBudgetUsd: z.number().min(0).max(1000),
  onDemandDailyBudgetUsd: z.number().min(0).max(1000),
  backfillEnabled: z.boolean(),
  backfillDailyBudgetUsd: z.number().min(0).max(5000),
  ratesUsdPerMin: z.object({
    deepgram: z.number().min(0).max(1),
    deepgramKeyterms: z.number().min(0).max(1),
  }),
});
export type TranscriptionSettings = z.infer<typeof TranscriptionSettingsSchema>;
```

Add the key to `PodcastIndexSettingsSchema` (a broken section becomes `undefined`, so it cannot fail the whole row closed):

```ts
  transcription: TranscriptionSettingsSchema.optional().catch(undefined),
```

Update the file's docblock line "Later phases add sections (transcription, speakers, ...)" to "Later phases add sections (speakers, subjects, ...)". Append:

```ts
/**
 * on_demand (generate button, partner API) runs whenever transcription is on,
 * even with the index master switch off; realtime needs the index on; backfill
 * also needs backfillEnabled.
 */
export function laneEnabled(s: PodcastIndexSettings, lane: JobLane): boolean {
  const t = s.transcription;
  if (!t?.enabled) return false;
  if (lane === "on_demand") return true;
  if (lane === "realtime") return s.enabled;
  return s.enabled && t.backfillEnabled;
}

export function laneBudgetUsd(t: TranscriptionSettings, lane: JobLane): number {
  if (lane === "realtime") return t.dailyBudgetUsd;
  if (lane === "on_demand") return t.onDemandDailyBudgetUsd;
  return t.backfillDailyBudgetUsd;
}
```

`schemas/podcast-index/index.ts`:

```ts
// schemas/podcast-index/index.ts
export * from "./settings";
export * from "./jobs";
```

- [ ] **Step 4: Run them to see them pass, then typecheck both trees**

Run: `npx jest schemas/podcast-index 2>&1 | tail -6 && (cd ops-runner && npm run typecheck 2>&1 | tail -3)`
Expected: all suites PASS; ops-runner typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add schemas/podcast-index
git commit -m "feat(podcast-index): shared lanes, job payload and transcription settings"
```

---

### Task 3: Job primitives — failure, backoff, the episode_jobs adapter

**Files:**
- Create: `ops-runner/src/podcastIndex/jobs/failure.ts`, `ops-runner/src/podcastIndex/jobs/backoff.ts`, `ops-runner/src/podcastIndex/jobs/repo.ts`
- Test: `ops-runner/src/__tests__/podcastIndexJobRepo.test.ts`

**Interfaces:**
- Produces: `type FailureCode = "download_failed" | "no_audio" | "vendor_failed" | "vendor_unconfigured" | "write_failed" | "episode_missing"`; `class JobFailure extends Error { code: FailureCode; permanent: boolean }`; `failureText(err: unknown): string` (≤ 300 chars, `code: message`); `MAX_ATTEMPTS = 3`; `retryAt(attempts: number, now: Date): Date`; `nextUtcMidnight(now: Date): Date`; `interface EpisodeJobRow { id; episode_id; job_type; attempts: number; priority: number; payload: unknown }`; `interface NewEpisodeJob { episode_id; job_type; priority: number; payload: unknown }`; `interface JobRepo { claim(types: string[]): Promise<EpisodeJobRow | null>; complete(job): Promise<void>; retry(job, error: string, at: Date): Promise<void>; fail(job, error: string): Promise<void>; postpone(job, at: Date, reason: string): Promise<void>; reapStuck(types: string[], olderThanMinutes: number): Promise<number>; enqueue(job: NewEpisodeJob): Promise<"queued" | "already_live"> }`; `createJobRepo(client: SupabaseClient, now?: () => Date): JobRepo`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexJobRepo.test.ts
import { JobFailure, failureText } from "../podcastIndex/jobs/failure";
import { MAX_ATTEMPTS, nextUtcMidnight, retryAt } from "../podcastIndex/jobs/backoff";
import { createJobRepo, type EpisodeJobRow } from "../podcastIndex/jobs/repo";

type Call = { table?: string; rpc?: string; args?: unknown; update?: Record<string, unknown>; insert?: unknown; filters: unknown[][] };

function fakeClient(responses: { rpc?: unknown; select?: unknown; inserts?: Array<{ error: unknown }> } = {}) {
  const calls: Call[] = [];
  const client = {
    rpc: (name: string, args: unknown) => {
      calls.push({ rpc: name, args, filters: [] });
      return Promise.resolve(responses.rpc ?? { data: [], error: null });
    },
    from: (table: string) => {
      const call: Call = { table, filters: [] };
      calls.push(call);
      const chain: any = {
        update: (v: Record<string, unknown>) => ((call.update = v), chain),
        insert: (v: unknown) => ((call.insert = v), Promise.resolve(responses.inserts?.shift() ?? { error: null })),
        eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), chain),
        in: (c: string, v: unknown) => (call.filters.push(["in", c, v]), chain),
        lt: (c: string, v: unknown) => (call.filters.push(["lt", c, v]), chain),
        select: () => Promise.resolve(responses.select ?? { data: [], error: null }),
        then: (f: any, r: any) => Promise.resolve({ error: null }).then(f, r),
      };
      return chain;
    },
  };
  return { client: client as any, calls };
}

const NOW = new Date("2026-10-13T10:00:00Z");
const job: EpisodeJobRow = { id: "j1", episode_id: "e1", job_type: "transcript", attempts: 2, priority: 100, payload: null };

describe("backoff", () => {
  it("waits 2^attempts minutes", () => {
    expect(retryAt(1, NOW).toISOString()).toBe("2026-10-13T10:02:00.000Z");
    expect(retryAt(2, NOW).toISOString()).toBe("2026-10-13T10:04:00.000Z");
    expect(MAX_ATTEMPTS).toBe(3);
  });

  it("next UTC midnight is tomorrow at 00:00Z, even at 23:59", () => {
    expect(nextUtcMidnight(new Date("2026-10-13T23:59:00Z")).toISOString()).toBe("2026-10-14T00:00:00.000Z");
    expect(nextUtcMidnight(new Date("2026-10-31T10:00:00Z")).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("failureText", () => {
  it("keeps the code and caps the length", () => {
    expect(failureText(new JobFailure("vendor_failed", "deepgram HTTP 503"))).toBe("vendor_failed: deepgram HTTP 503");
    expect(failureText(new Error("x".repeat(1000))).length).toBeLessThanOrEqual(300);
  });
});

describe("createJobRepo", () => {
  it("claims through claim_episode_job and returns the first row or null", async () => {
    const { client, calls } = fakeClient({ rpc: { data: [job], error: null } });
    const repo = createJobRepo(client, () => NOW);
    expect(await repo.claim(["transcript"])).toEqual(job);
    expect(calls[0]).toMatchObject({ rpc: "claim_episode_job", args: { p_job_types: ["transcript"] } });
    const empty = createJobRepo(fakeClient().client, () => NOW);
    expect(await empty.claim(["transcript"])).toBeNull();
  });

  it("postpone refunds the attempt and sets available_at", async () => {
    const { client, calls } = fakeClient();
    await createJobRepo(client, () => NOW).postpone(job, new Date("2026-10-14T00:00:00Z"), "budget_exhausted");
    expect(calls[0].update).toEqual({
      status: "queued",
      attempts: 1,
      started_at: null,
      available_at: "2026-10-14T00:00:00.000Z",
      error: "budget_exhausted",
    });
    expect(calls[0].filters).toEqual([["eq", "id", "j1"]]);
  });

  it("retry re-queues with the given time; fail and complete stamp finished_at", async () => {
    const { client, calls } = fakeClient();
    const repo = createJobRepo(client, () => NOW);
    await repo.retry(job, "vendor_failed: x", retryAt(2, NOW));
    await repo.fail(job, "no_audio: none");
    await repo.complete(job);
    expect(calls[0].update).toEqual({ status: "queued", error: "vendor_failed: x", started_at: null, available_at: "2026-10-13T10:04:00.000Z" });
    expect(calls[1].update).toEqual({ status: "failed", error: "no_audio: none", finished_at: NOW.toISOString() });
    expect(calls[2].update).toEqual({ status: "done", error: null, finished_at: NOW.toISOString() });
  });

  it("reaps only its own job types", async () => {
    const { client, calls } = fakeClient({ select: { data: [{ id: "a" }, { id: "b" }], error: null } });
    expect(await createJobRepo(client, () => NOW).reapStuck(["transcript"], 30)).toBe(2);
    expect(calls[0].filters).toEqual([
      ["eq", "status", "running"],
      ["in", "job_type", ["transcript"]],
      ["lt", "started_at", "2026-10-13T09:30:00.000Z"],
    ]);
  });

  it("enqueue reports a live duplicate instead of failing", async () => {
    const { client } = fakeClient({ inserts: [{ error: null }, { error: { code: "23505" } }, { error: { code: "42501" } }] });
    const repo = createJobRepo(client, () => NOW);
    const row = { episode_id: "e1", job_type: "speakers", priority: 100, payload: { lane: "realtime", mode: "transcript_only" } };
    expect(await repo.enqueue(row)).toBe("queued");
    expect(await repo.enqueue(row)).toBe("already_live");
    await expect(repo.enqueue(row)).rejects.toThrow("42501");
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexJobRepo.test.ts 2>&1 | tail -8`
Expected: FAIL — `Cannot find module '../podcastIndex/jobs/failure'`.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/jobs/failure.ts
// A pipeline failure with a fixed code (stored on episodes.pipeline_failure and,
// with a short message, on the PUBLICLY readable episode_jobs.error). Never put
// a vendor response body, a signed URL or a stack in the message.
export type FailureCode =
  | "download_failed"
  | "no_audio"
  | "vendor_failed"
  | "vendor_unconfigured"
  | "write_failed"
  | "episode_missing";

export class JobFailure extends Error {
  constructor(
    readonly code: FailureCode,
    message: string,
    /** Retrying cannot help (a dead enclosure, a missing key): fail at once. */
    readonly permanent = false,
  ) {
    super(message);
    this.name = "JobFailure";
  }
}

const MAX_ERROR_CHARS = 300;

export function failureText(err: unknown): string {
  const text =
    err instanceof JobFailure ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err);
  return text.slice(0, MAX_ERROR_CHARS);
}
```

```ts
// ops-runner/src/podcastIndex/jobs/backoff.ts
// Retry timing for episode_jobs (spec §4.9).
export const MAX_ATTEMPTS = 3;

export function retryAt(attempts: number, now: Date): Date {
  return new Date(now.getTime() + 2 ** attempts * 60_000);
}

export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}
```

```ts
// ops-runner/src/podcastIndex/jobs/repo.ts
// Supabase adapter for episode_jobs. The worker shares this queue: claims go
// through claim_episode_job (SKIP LOCKED, priority order), and each process
// reaps only the job types it runs.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface EpisodeJobRow {
  id: string;
  episode_id: string;
  job_type: string;
  attempts: number;
  priority: number;
  payload: unknown;
}

export interface NewEpisodeJob {
  episode_id: string;
  job_type: string;
  priority: number;
  payload: unknown;
}

export interface JobRepo {
  claim(types: string[]): Promise<EpisodeJobRow | null>;
  complete(job: EpisodeJobRow): Promise<void>;
  retry(job: EpisodeJobRow, error: string, at: Date): Promise<void>;
  fail(job: EpisodeJobRow, error: string): Promise<void>;
  /** Back to the queue without spending the attempt (budget wait, lane off, shutdown). */
  postpone(job: EpisodeJobRow, at: Date, reason: string): Promise<void>;
  reapStuck(types: string[], olderThanMinutes: number): Promise<number>;
  enqueue(job: NewEpisodeJob): Promise<"queued" | "already_live">;
}

export function createJobRepo(client: SupabaseClient, now: () => Date = () => new Date()): JobRepo {
  async function update(id: string, values: Record<string, unknown>): Promise<void> {
    const { error } = await client.from("episode_jobs").update(values).eq("id", id);
    if (error) throw new Error(`episode_jobs update failed: ${error.code}`);
  }

  return {
    async claim(types) {
      const { data, error } = await client.rpc("claim_episode_job", { p_job_types: types });
      if (error) throw new Error(`claim_episode_job failed: ${error.code}`);
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as EpisodeJobRow[];
      return rows[0] ?? null;
    },
    complete: (job) => update(job.id, { status: "done", error: null, finished_at: now().toISOString() }),
    retry: (job, error, at) => update(job.id, { status: "queued", error, started_at: null, available_at: at.toISOString() }),
    fail: (job, error) => update(job.id, { status: "failed", error, finished_at: now().toISOString() }),
    postpone: (job, at, reason) =>
      update(job.id, {
        status: "queued",
        attempts: Math.max(0, job.attempts - 1),
        started_at: null,
        available_at: at.toISOString(),
        error: reason,
      }),
    async reapStuck(types, olderThanMinutes) {
      const cutoff = new Date(now().getTime() - olderThanMinutes * 60_000).toISOString();
      const { data, error } = await client
        .from("episode_jobs")
        .update({ status: "queued", started_at: null })
        .eq("status", "running")
        .in("job_type", types)
        .lt("started_at", cutoff)
        .select("id");
      if (error) throw new Error(`episode_jobs reap failed: ${error.code}`);
      return (data ?? []).length;
    },
    async enqueue(job) {
      const { error } = await client.from("episode_jobs").insert(job);
      if (!error) return "queued";
      if (error.code === "23505") return "already_live";
      throw new Error(`episode_jobs insert failed: ${error.code}`);
    },
  };
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexJobRepo.test.ts 2>&1 | tail -5`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/jobs ops-runner/src/__tests__/podcastIndexJobRepo.test.ts
git commit -m "feat(podcast-index): episode_jobs adapter, failure codes and backoff"
```

---

### Task 4: The job runner

**Files:**
- Create: `ops-runner/src/podcastIndex/jobs/runner.ts`, `ops-runner/src/__tests__/helpers/indexSettings.ts`
- Test: `ops-runner/src/__tests__/podcastIndexJobRunner.test.ts`

**Interfaces:**
- Consumes: `JobRepo`, `EpisodeJobRow` (Task 3); `JobFailure`, `failureText`, `MAX_ATTEMPTS`, `retryAt`; `PodcastIndexSettings` (Task 2, via `../../shared`).
- Produces: `type JobOutcome = { kind: "done" } | { kind: "postpone"; until: Date; reason: string }`; `interface JobHandler { type: string; slots(settings: PodcastIndexSettings): number; run(job: EpisodeJobRow, signal: AbortSignal): Promise<JobOutcome>; onFinalFailure?(job: EpisodeJobRow, err: unknown): Promise<void> }`; `settleJob(repo: JobRepo, handler: JobHandler, job: EpisodeJobRow, signal: AbortSignal, now: () => Date): Promise<void>`; `startJobRunner(deps: { repo: JobRepo; handlers: JobHandler[]; getSettings: () => Promise<PodcastIndexSettings>; now?: () => Date; tickMs?: number }): { stop(graceMs?: number): Promise<void>; inFlight(): number }`; test helper `indexSettings(overrides?: Partial<TranscriptionSettings> & { enabled?: boolean }): PodcastIndexSettings`.

- [ ] **Step 1: Write the test helper and the failing tests**

```ts
// ops-runner/src/__tests__/helpers/indexSettings.ts
// Settings fixture for podcast-index tests (not a test file: testMatch needs *.test.ts).
// `enabled` sets the index MASTER switch; transcription stays on. To turn
// transcription off, spread the result with `transcription: undefined`.
import type { PodcastIndexSettings, TranscriptionSettings } from "../../shared";

export function indexSettings(overrides: Partial<TranscriptionSettings> & { enabled?: boolean } = {}): PodcastIndexSettings {
  const { enabled = true, ...t } = overrides;
  return {
    enabled,
    detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: false },
    transcription: {
      enabled: true,
      vendor: "deepgram",
      model: "nova-3",
      keyterms: true,
      concurrency: 2,
      dailyBudgetUsd: 16,
      onDemandDailyBudgetUsd: 10,
      backfillEnabled: false,
      backfillDailyBudgetUsd: 120,
      ratesUsdPerMin: { deepgram: 0.0043, deepgramKeyterms: 0.0013 },
      ...t,
    },
  };
}
```

```ts
// ops-runner/src/__tests__/podcastIndexJobRunner.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import type { EpisodeJobRow, JobRepo } from "../podcastIndex/jobs/repo";
import { settleJob, startJobRunner, type JobHandler } from "../podcastIndex/jobs/runner";
import { indexSettings } from "./helpers/indexSettings";

const NOW = new Date("2026-10-13T10:00:00Z");
const now = () => NOW;
const mkJob = (id: string, attempts = 1): EpisodeJobRow => ({ id, episode_id: `e-${id}`, job_type: "transcript", attempts, priority: 100, payload: null });

function fakeRepo(queue: EpisodeJobRow[] = []) {
  const events: string[] = [];
  const repo: JobRepo = {
    claim: jest.fn(async () => queue.shift() ?? null),
    complete: jest.fn(async (j) => void events.push(`complete:${j.id}`)),
    retry: jest.fn(async (j, _e, at) => void events.push(`retry:${j.id}:${at.toISOString()}`)),
    fail: jest.fn(async (j, e) => void events.push(`fail:${j.id}:${e}`)),
    postpone: jest.fn(async (j, _at, reason) => void events.push(`postpone:${j.id}:${reason}`)),
    reapStuck: jest.fn(async () => 0),
    enqueue: jest.fn(async () => "queued" as const),
  };
  return { repo, events };
}

const handler = (run: JobHandler["run"], extra: Partial<JobHandler> = {}): JobHandler => ({
  type: "transcript",
  slots: (s) => (s.transcription?.enabled ? s.transcription.concurrency : 0),
  run,
  ...extra,
});

const signal = () => new AbortController().signal;

describe("settleJob", () => {
  it("completes a done job and postpones a postponed one", async () => {
    const { repo, events } = fakeRepo();
    await settleJob(repo, handler(async () => ({ kind: "done" })), mkJob("a"), signal(), now);
    await settleJob(repo, handler(async () => ({ kind: "postpone", until: NOW, reason: "budget_exhausted" })), mkJob("b"), signal(), now);
    expect(events).toEqual(["complete:a", "postpone:b:budget_exhausted"]);
  });

  it("retries with backoff until the last attempt, then fails and calls onFinalFailure", async () => {
    const { repo, events } = fakeRepo();
    const onFinalFailure = jest.fn(async () => undefined);
    const h = handler(async () => { throw new JobFailure("vendor_failed", "deepgram HTTP 503"); }, { onFinalFailure });
    await settleJob(repo, h, mkJob("a", 1), signal(), now);
    await settleJob(repo, h, mkJob("b", 3), signal(), now);
    expect(events).toEqual(["retry:a:2026-10-13T10:02:00.000Z", "fail:b:vendor_failed: deepgram HTTP 503"]);
    expect(onFinalFailure).toHaveBeenCalledTimes(1);
  });

  it("fails a permanent failure on its first attempt", async () => {
    const { repo, events } = fakeRepo();
    await settleJob(repo, handler(async () => { throw new JobFailure("no_audio", "none", true); }), mkJob("a", 1), signal(), now);
    expect(events).toEqual(["fail:a:no_audio: none"]);
  });

  it("an aborted job goes back to the queue without spending its attempt", async () => {
    const { repo, events } = fakeRepo();
    const c = new AbortController();
    c.abort();
    await settleJob(repo, handler(async () => { throw new Error("aborted"); }), mkJob("a", 1), c.signal, now);
    expect(events).toEqual(["postpone:a:shutdown"]);
  });
});

describe("startJobRunner", () => {
  it("claims up to the handler's slots and re-queues in-flight jobs on stop", async () => {
    const { repo, events } = fakeRepo([mkJob("a"), mkJob("b"), mkJob("c")]);
    const hang = handler((_job, s) => new Promise((_, reject) => s.addEventListener("abort", () => reject(new Error("aborted")))));
    const runner = startJobRunner({ repo, handlers: [hang], getSettings: async () => indexSettings({ concurrency: 2 }), now, tickMs: 5 });
    await new Promise((r) => setTimeout(r, 50));
    expect(runner.inFlight()).toBe(2);
    expect(repo.claim).toHaveBeenCalledTimes(2);
    await runner.stop(10);
    expect(events.sort()).toEqual(["postpone:a:shutdown", "postpone:b:shutdown"]);
  });

  it("claims nothing while transcription is off", async () => {
    const { repo } = fakeRepo([mkJob("a")]);
    const runner = startJobRunner({
      repo,
      handlers: [handler(async () => ({ kind: "done" }))],
      getSettings: async () => ({ ...indexSettings(), transcription: undefined }),
      now,
      tickMs: 5,
    });
    await new Promise((r) => setTimeout(r, 30));
    await runner.stop(10);
    expect(repo.claim).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest src/__tests__/podcastIndexJobRunner.test.ts 2>&1 | tail -8`
Expected: FAIL — `Cannot find module '../podcastIndex/jobs/runner'`.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/jobs/runner.ts
// The index process's episode job runner (spec §6, §7): per handler type, keep
// up to slots(settings) jobs in flight; settle each one exactly once. On stop,
// in-flight jobs get a short grace, then are aborted and put back in the queue
// with their attempt refunded. The reaper (repo.reapStuck) covers hard kills.
import type { PodcastIndexSettings } from "../../shared";
import { log } from "../../log";
import { MAX_ATTEMPTS, retryAt } from "./backoff";
import { JobFailure, failureText } from "./failure";
import type { EpisodeJobRow, JobRepo } from "./repo";

export type JobOutcome = { kind: "done" } | { kind: "postpone"; until: Date; reason: string };

export interface JobHandler {
  type: string;
  /** How many of this type may run at once under these settings; 0 = do not claim. */
  slots(settings: PodcastIndexSettings): number;
  run(job: EpisodeJobRow, signal: AbortSignal): Promise<JobOutcome>;
  onFinalFailure?(job: EpisodeJobRow, err: unknown): Promise<void>;
}

export async function settleJob(
  repo: JobRepo,
  handler: JobHandler,
  job: EpisodeJobRow,
  signal: AbortSignal,
  now: () => Date,
): Promise<void> {
  try {
    const outcome = await handler.run(job, signal);
    if (outcome.kind === "done") await repo.complete(job);
    else await repo.postpone(job, outcome.until, outcome.reason);
    return;
  } catch (err) {
    if (signal.aborted) {
      await repo.postpone(job, now(), "shutdown");
      return;
    }
    const permanent = err instanceof JobFailure && err.permanent;
    if (permanent || job.attempts >= MAX_ATTEMPTS) {
      log.warn("podcast-index: job failed", { id: job.id, type: job.job_type, attempts: job.attempts, error: failureText(err) });
      await repo.fail(job, failureText(err));
      await handler.onFinalFailure?.(job, err).catch((e) =>
        log.error("podcast-index: onFinalFailure threw", { id: job.id, message: e instanceof Error ? e.message : String(e) }),
      );
    } else {
      await repo.retry(job, failureText(err), retryAt(job.attempts, now()));
    }
  }
}

interface Running {
  job: EpisodeJobRow;
  controller: AbortController;
  done: Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startJobRunner(deps: {
  repo: JobRepo;
  handlers: JobHandler[];
  getSettings: () => Promise<PodcastIndexSettings>;
  now?: () => Date;
  tickMs?: number;
}): { stop(graceMs?: number): Promise<void>; inFlight(): number } {
  const now = deps.now ?? (() => new Date());
  const running = new Map<string, Running>();
  let stopped = false;

  const countOf = (type: string) => Array.from(running.values()).filter((r) => r.job.job_type === type).length;

  function launch(handler: JobHandler, job: EpisodeJobRow): void {
    const controller = new AbortController();
    const done = settleJob(deps.repo, handler, job, controller.signal, now)
      .catch((err) => log.error("podcast-index: settle failed", { id: job.id, message: err instanceof Error ? err.message : String(err) }))
      .finally(() => running.delete(job.id));
    running.set(job.id, { job, controller, done });
  }

  const loop = (async () => {
    while (!stopped) {
      try {
        const settings = await deps.getSettings();
        for (const handler of deps.handlers) {
          const free = handler.slots(settings) - countOf(handler.type);
          for (let i = 0; i < free && !stopped; i++) {
            const job = await deps.repo.claim([handler.type]);
            if (!job) break;
            launch(handler, job);
          }
        }
      } catch (err) {
        log.error("podcast-index: job pass failed", { message: err instanceof Error ? err.message : String(err) });
      }
      await sleep(deps.tickMs ?? 2_000);
    }
  })();

  return {
    inFlight: () => running.size,
    async stop(graceMs = 20_000) {
      stopped = true;
      await loop;
      const pending = Array.from(running.values());
      await Promise.race([Promise.all(pending.map((r) => r.done)), sleep(graceMs)]);
      const left = Array.from(running.values());
      for (const r of left) r.controller.abort();
      await Promise.race([Promise.all(left.map((r) => r.done)), sleep(5_000)]);
    },
  };
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexJobRunner.test.ts 2>&1 | tail -5`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/jobs/runner.ts ops-runner/src/__tests__/podcastIndexJobRunner.test.ts ops-runner/src/__tests__/helpers/indexSettings.ts
git commit -m "feat(podcast-index): episode job runner with backoff and shutdown re-queue"
```

---

### Task 5: Spend — cost and the ledger adapter

**Files:**
- Create: `ops-runner/src/podcastIndex/spend/budget.ts`, `ops-runner/src/podcastIndex/spend/repo.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpend.test.ts`

**Interfaces:**
- Consumes: `TranscriptionSettings`, `JobLane` (Task 2).
- Produces: `transcriptionCostUsd(audioSeconds: number, t: TranscriptionSettings, keyterms: boolean): number`; `interface SpendRow { lane: JobLane; vendor: string; operation: "transcribe"; units: number; unit: "audio_seconds"; cost_usd: number; episode_id: string }`; `interface SpendRepo { spentTodayUsd(lane: JobLane): Promise<number>; record(row: SpendRow): Promise<void> }`; `createSpendRepo(client: SupabaseClient): SpendRepo`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpend.test.ts
import { transcriptionCostUsd } from "../podcastIndex/spend/budget";
import { createSpendRepo } from "../podcastIndex/spend/repo";
import { indexSettings } from "./helpers/indexSettings";

const t = indexSettings().transcription!;

describe("transcriptionCostUsd", () => {
  it("charges per minute, plus the keyterm rate only when keyterms were sent", () => {
    expect(transcriptionCostUsd(3600, t, false)).toBe(0.258);
    expect(transcriptionCostUsd(3600, t, true)).toBe(0.336);
    expect(transcriptionCostUsd(0, t, true)).toBe(0);
  });
});

describe("createSpendRepo", () => {
  it("reads today's lane spend through pipeline_spend_today (numeric arrives as a string)", async () => {
    const rpc = jest.fn(async () => ({ data: "1.2500", error: null }));
    expect(await createSpendRepo({ rpc } as any).spentTodayUsd("realtime")).toBe(1.25);
    expect(rpc).toHaveBeenCalledWith("pipeline_spend_today", { p_lane: "realtime" });
  });

  it("fails closed: an unreadable ledger throws instead of reading as zero", async () => {
    const rpc = jest.fn(async () => ({ data: null, error: { code: "57014" } }));
    await expect(createSpendRepo({ rpc } as any).spentTodayUsd("realtime")).rejects.toThrow("57014");
  });

  it("records a row", async () => {
    const insert = jest.fn(async () => ({ error: null }));
    const row = { lane: "on_demand" as const, vendor: "deepgram", operation: "transcribe" as const, units: 60, unit: "audio_seconds" as const, cost_usd: 0.0043, episode_id: "e1" };
    await createSpendRepo({ from: () => ({ insert }) } as any).record(row);
    expect(insert).toHaveBeenCalledWith(row);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest src/__tests__/podcastIndexSpend.test.ts 2>&1 | tail -8`
Expected: FAIL — `Cannot find module '../podcastIndex/spend/budget'`.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/spend/budget.ts
// What a transcription costs, from settings rates (spec §4.8: a price change is a settings edit).
import type { TranscriptionSettings } from "../../shared";

export function transcriptionCostUsd(audioSeconds: number, t: TranscriptionSettings, keyterms: boolean): number {
  const perMinute = t.ratesUsdPerMin.deepgram + (keyterms ? t.ratesUsdPerMin.deepgramKeyterms : 0);
  return Math.round((audioSeconds / 60) * perMinute * 10_000) / 10_000;
}
```

```ts
// ops-runner/src/podcastIndex/spend/repo.ts
// pipeline_spend adapter. Reads fail closed: when today's spend cannot be read,
// the job retries rather than spending blind.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobLane } from "../../shared";

export interface SpendRow {
  lane: JobLane;
  vendor: string;
  operation: "transcribe";
  units: number;
  unit: "audio_seconds";
  cost_usd: number;
  episode_id: string;
}

export interface SpendRepo {
  spentTodayUsd(lane: JobLane): Promise<number>;
  record(row: SpendRow): Promise<void>;
}

export function createSpendRepo(client: SupabaseClient): SpendRepo {
  return {
    async spentTodayUsd(lane) {
      const { data, error } = await client.rpc("pipeline_spend_today", { p_lane: lane });
      if (error) throw new Error(`pipeline_spend_today failed: ${error.code}`);
      return Number(data ?? 0);
    },
    async record(row) {
      const { error } = await client.from("pipeline_spend").insert(row);
      if (error) throw new Error(`pipeline_spend insert failed: ${error.code}`);
    },
  };
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexSpend.test.ts 2>&1 | tail -5`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/spend ops-runner/src/__tests__/podcastIndexSpend.test.ts
git commit -m "feat(podcast-index): transcription cost and spend ledger adapter"
```

---

### Task 6: Port the feed-transcript parser

**Files:**
- Create: `ops-runner/src/podcastIndex/transcription/feedTranscript.ts` (copy of `worker/src/transcripts/parse.ts` + additions)
- Test: `ops-runner/src/__tests__/podcastIndexFeedTranscript.test.ts` (copy of `worker/src/__tests__/parse.test.ts` + additions)

**Interfaces:**
- Produces: everything `worker/src/transcripts/parse.ts` exports (`TranscriptSegment`, `detectTranscriptFormat`, `parseSrt`, `parseVtt`, `parseTranscriptJson`, `parseTranscript(mime: string | null, content: string): TranscriptSegment[]`), plus `interface StoredSegment extends TranscriptSegment { speaker_label: string | null }` and `feedSegmentsToStored(segments: TranscriptSegment[]): StoredSegment[]`.

- [ ] **Step 1: Copy the worker's tests and add the new ones**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index
cp worker/src/__tests__/parse.test.ts ops-runner/src/__tests__/podcastIndexFeedTranscript.test.ts
sed -i '' 's#"../transcripts/parse"#"../podcastIndex/transcription/feedTranscript"#' ops-runner/src/__tests__/podcastIndexFeedTranscript.test.ts
grep -n "feedTranscript\|transcripts/parse" ops-runner/src/__tests__/podcastIndexFeedTranscript.test.ts
```

Expected: only `feedTranscript` paths print.

Append to the copied test file:

```ts
import { feedSegmentsToStored } from "../podcastIndex/transcription/feedTranscript";

describe("feedSegmentsToStored", () => {
  it("keeps the feed's speaker as the raw label and re-indexes contiguously", () => {
    expect(
      feedSegmentsToStored([
        { idx: 3, start_ms: 0, end_ms: 900, speaker: "Mike Israetel", text: "hi" },
        { idx: 7, start_ms: 900, end_ms: null, speaker: null, text: "there" },
      ]),
    ).toEqual([
      { idx: 0, start_ms: 0, end_ms: 900, speaker: "Mike Israetel", speaker_label: "Mike Israetel", text: "hi" },
      { idx: 1, start_ms: 900, end_ms: null, speaker: null, speaker_label: null, text: "there" },
    ]);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexFeedTranscript.test.ts 2>&1 | tail -6`
Expected: FAIL — `Cannot find module '../podcastIndex/transcription/feedTranscript'`.

- [ ] **Step 3: Copy the parser and add the stored shape**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index
mkdir -p ops-runner/src/podcastIndex/transcription
cp worker/src/transcripts/parse.ts ops-runner/src/podcastIndex/transcription/feedTranscript.ts
```

Replace the file's first docblock with:

```ts
/**
 * ops-runner/src/podcastIndex/transcription/feedTranscript.ts
 * Publisher transcripts from <podcast:transcript> (SRT, WebVTT, Podcasting 2.0
 * JSON). Ported unchanged from worker/src/transcripts/parse.ts when transcription
 * moved to ops-runner (podcast index P2); the worker copy is deleted.
 */
```

Append:

```ts
/** A segment as replace_episode_transcript stores it: `speaker` is the display name, `speaker_label` the raw label. */
export interface StoredSegment extends TranscriptSegment {
  speaker_label: string | null;
}

export function feedSegmentsToStored(segments: TranscriptSegment[]): StoredSegment[] {
  return segments.map((s, i) => ({ ...s, idx: i, speaker_label: s.speaker }));
}
```

- [ ] **Step 4: Run to see it pass**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexFeedTranscript.test.ts 2>&1 | tail -5`
Expected: PASS (the worker's cases plus 1).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/transcription/feedTranscript.ts ops-runner/src/__tests__/podcastIndexFeedTranscript.test.ts
git commit -m "feat(podcast-index): port the publisher transcript parser to ops-runner"
```

---

### Task 7: Audio download and the Deepgram client

**Files:**
- Create: `ops-runner/src/podcastIndex/transcription/audio.ts`, `ops-runner/src/podcastIndex/transcription/deepgram.ts`
- Test: `ops-runner/src/__tests__/podcastIndexAudio.test.ts`, `ops-runner/src/__tests__/podcastIndexDeepgram.test.ts`

**Interfaces:**
- Consumes: `JobFailure` (Task 3); `StoredSegment` (Task 6); `FEED_USER_AGENT` from `../feeds/fetchFeed`.
- Produces: `MAX_AUDIO_BYTES = 1_500_000_000`; `interface DownloadedAudio { path: string; bytes: number; contentType: string; cleanup(): Promise<void> }`; `downloadAudio(url: string, opts?: { fetchImpl?: typeof fetch; signal?: AbortSignal; maxBytes?: number; dir?: string }): Promise<DownloadedAudio>`; `MAX_KEYTERMS = 50`; `listenUrl(model: string, keyterms: string[]): string`; `interface DeepgramResult { segments: StoredSegment[]; durationSeconds: number; raw: unknown }`; `mapDeepgramResponse(body: unknown): DeepgramResult`; `type PostFile = (url: string, file: { path: string; bytes: number; contentType: string }, headers: Record<string, string>, opts: { timeoutMs: number; signal?: AbortSignal }) => Promise<{ status: number; body: string }>`; `postFile: PostFile`; `transcribeAudio(audio: DownloadedAudio, opts: { apiKey: string; model: string; keyterms: string[]; signal?: AbortSignal; postFileImpl?: PostFile }): Promise<DeepgramResult>`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexAudio.test.ts
import { mkdtempSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadAudio } from "../podcastIndex/transcription/audio";
import { postFile } from "../podcastIndex/transcription/deepgram";
import { JobFailure } from "../podcastIndex/jobs/failure";

let server: Server;
let base = "";
let lastUa = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    lastUa = String(req.headers["user-agent"] ?? "");
    if (req.url === "/ok.mp3") return void (res.writeHead(200, { "content-type": "audio/mpeg; charset=x" }), res.end(Buffer.alloc(5000, 7)));
    if (req.url === "/big.mp3") return void (res.writeHead(200, { "content-type": "audio/mpeg" }), res.end(Buffer.alloc(20_000, 1)));
    if (req.url === "/gone.mp3") return void (res.writeHead(404), res.end());
    if (req.url === "/oops.mp3") return void (res.writeHead(503), res.end());
    if (req.url === "/empty.mp3") return void (res.writeHead(200, { "content-type": "audio/mpeg" }), res.end());
    if (req.url?.startsWith("/upload")) {
      let n = 0;
      req.on("data", (c: Buffer) => (n += c.length));
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ received: n, length: req.headers["content-length"], type: req.headers["content-type"], auth: req.headers.authorization }));
      });
      return;
    }
    res.writeHead(500);
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("downloadAudio", () => {
  it("streams to a temp file with the bot User-Agent; cleanup removes it", async () => {
    const audio = await downloadAudio(`${base}/ok.mp3`);
    expect(lastUa).toMatch(/^dLogosIndexer\/1\.0/);
    expect(audio.bytes).toBe(5000);
    expect(audio.contentType).toBe("audio/mpeg");
    expect(readFileSync(audio.path).length).toBe(5000);
    await audio.cleanup();
    expect(existsSync(audio.path)).toBe(false);
  });

  it("a 404 fails permanently with download_failed", async () => {
    const err = await downloadAudio(`${base}/gone.mp3`).catch((e) => e);
    expect(err).toBeInstanceOf(JobFailure);
    expect(err).toMatchObject({ code: "download_failed", permanent: true });
  });

  it("a 503 fails retryably", async () => {
    await expect(downloadAudio(`${base}/oops.mp3`)).rejects.toMatchObject({ code: "download_failed", permanent: false });
  });

  it("over the size cap fails permanently and leaves no file behind", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dlg-cap-"));
    await expect(downloadAudio(`${base}/big.mp3`, { maxBytes: 10_000, dir })).rejects.toMatchObject({ code: "download_failed", permanent: true });
    expect(readdirSync(dir)).toEqual([]);
  });

  it("an empty body is no_audio", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dlg-empty-"));
    await expect(downloadAudio(`${base}/empty.mp3`, { dir })).rejects.toMatchObject({ code: "no_audio", permanent: true });
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("postFile", () => {
  it("streams the file with Content-Length and the caller's headers", async () => {
    const audio = await downloadAudio(`${base}/ok.mp3`);
    const res = await postFile(`${base}/upload?model=x`, audio, { Authorization: "Token k" }, { timeoutMs: 5_000 });
    await audio.cleanup();
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ received: 5000, length: "5000", type: "audio/mpeg", auth: "Token k" });
  });
});
```

```ts
// ops-runner/src/__tests__/podcastIndexDeepgram.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import { listenUrl, mapDeepgramResponse, transcribeAudio, MAX_KEYTERMS, type PostFile } from "../podcastIndex/transcription/deepgram";

const body = {
  metadata: { duration: 125.5 },
  results: {
    channels: [
      {
        alternatives: [
          {
            paragraphs: {
              paragraphs: [
                { start: 0, end: 4.2, speaker: 0, sentences: [{ text: "Welcome back." }, { text: "Today Mel is here." }] },
                { start: 4.2, end: 5, speaker: 1, sentences: [{ text: "  " }] },
                { start: 5, end: 9.9, speaker: 1, sentences: [{ text: "Glad to be here." }] },
              ],
            },
          },
        ],
      },
    ],
  },
};

describe("listenUrl", () => {
  it("asks for diarized paragraphs and utterances and sends one keyterm param per name, capped", () => {
    const url = new URL(listenUrl("nova-3", Array.from({ length: 60 }, (_, i) => `Name ${i}`)));
    expect(url.origin + url.pathname).toBe("https://api.deepgram.com/v1/listen");
    for (const k of ["diarize", "smart_format", "paragraphs", "utterances"]) expect(url.searchParams.get(k)).toBe("true");
    expect(url.searchParams.get("model")).toBe("nova-3");
    expect(url.searchParams.getAll("keyterm")).toHaveLength(MAX_KEYTERMS);
  });
});

describe("mapDeepgramResponse", () => {
  it("maps paragraphs to stored segments, drops empty text, re-indexes, reads the duration", () => {
    const r = mapDeepgramResponse(body);
    expect(r.durationSeconds).toBe(125.5);
    expect(r.raw).toBe(body);
    expect(r.segments).toEqual([
      { idx: 0, start_ms: 0, end_ms: 4200, speaker: "Speaker 0", speaker_label: "S0", text: "Welcome back. Today Mel is here." },
      { idx: 1, start_ms: 5000, end_ms: 9900, speaker: "Speaker 1", speaker_label: "S1", text: "Glad to be here." },
    ]);
  });

  it("an unexpected shape is a vendor failure", () => {
    expect(() => mapDeepgramResponse({ results: {} })).toThrow(JobFailure);
  });
});

describe("transcribeAudio", () => {
  const audio = { path: "/tmp/x", bytes: 10, contentType: "audio/mpeg", cleanup: async () => undefined };

  it("posts the file with the token and returns the mapped result", async () => {
    const post: PostFile = jest.fn(async () => ({ status: 200, body: JSON.stringify(body) }));
    const r = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: ["Mel Gibson"], postFileImpl: post });
    expect(r.segments).toHaveLength(2);
    const [url, file, headers] = (post as jest.Mock).mock.calls[0];
    expect(new URL(url).searchParams.getAll("keyterm")).toEqual(["Mel Gibson"]);
    expect(file).toBe(audio);
    expect(headers).toEqual({ Authorization: "Token k" });
  });

  it("a 5xx retries; a 400 is permanent; neither stores the vendor body", async () => {
    const e503 = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: [], postFileImpl: async () => ({ status: 503, body: "secret-ish body" }) }).catch((e) => e);
    expect(e503).toMatchObject({ code: "vendor_failed", permanent: false, message: "deepgram HTTP 503" });
    const e400 = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: [], postFileImpl: async () => ({ status: 400, body: "{}" }) }).catch((e) => e);
    expect(e400).toMatchObject({ code: "vendor_failed", permanent: true });
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest src/__tests__/podcastIndexAudio.test.ts src/__tests__/podcastIndexDeepgram.test.ts 2>&1 | tail -8`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/transcription/audio.ts
// Download an episode's audio to a temp file, streaming (spec §6.1: 3-hour
// episodes are ~200 MB; nothing buffers the whole file). Honest bot UA so hosts
// can drop us from download stats. The temp directory is removed on every
// failure path; the caller removes it after use via cleanup().
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { FEED_USER_AGENT } from "../feeds/fetchFeed";
import { JobFailure } from "../jobs/failure";

export const MAX_AUDIO_BYTES = 1_500_000_000;

export interface DownloadedAudio {
  path: string;
  bytes: number;
  contentType: string;
  cleanup(): Promise<void>;
}

export async function downloadAudio(
  url: string,
  opts: { fetchImpl?: typeof fetch; signal?: AbortSignal; maxBytes?: number; dir?: string } = {},
): Promise<DownloadedAudio> {
  const res = await (opts.fetchImpl ?? fetch)(url, {
    redirect: "follow",
    headers: { "User-Agent": FEED_USER_AGENT, Accept: "audio/*,*/*;q=0.9" },
    signal: opts.signal,
  }).catch((err: unknown) => {
    if (opts.signal?.aborted) throw err;
    throw new JobFailure("download_failed", "audio request failed");
  });
  if (!res.ok) {
    const permanent = res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410;
    throw new JobFailure("download_failed", `audio HTTP ${res.status}`, permanent);
  }
  if (!res.body) throw new JobFailure("no_audio", "audio response had no body", true);

  const dir = await mkdtemp(join(opts.dir ?? tmpdir(), "dlg-audio-"));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  const file = join(dir, "audio");
  const max = opts.maxBytes ?? MAX_AUDIO_BYTES;
  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      bytes += chunk.length;
      if (bytes > max) cb(new JobFailure("download_failed", "audio exceeds the size cap", true));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(res.body as unknown as WebReadableStream<Uint8Array>), counter, createWriteStream(file));
  } catch (err) {
    await cleanup();
    if (err instanceof JobFailure || opts.signal?.aborted) throw err;
    throw new JobFailure("download_failed", "audio stream failed");
  }
  if (bytes === 0) {
    await cleanup();
    throw new JobFailure("no_audio", "audio file is empty", true);
  }
  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mpeg";
  return { path: file, bytes, contentType, cleanup };
}
```

```ts
// ops-runner/src/podcastIndex/transcription/deepgram.ts
// Deepgram pre-recorded REST (spec §6.1). We upload the bytes ourselves: many
// podcast CDNs refuse Deepgram's own fetcher. The upload streams from the temp
// file with a Content-Length (node:http, no chunked encoding, no buffer).
// Synchronous for every length (plan deviation 1: no callback mode).
import { createReadStream } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { log } from "../../log";
import { JobFailure } from "../jobs/failure";
import type { DownloadedAudio } from "./audio";
import type { StoredSegment } from "./feedTranscript";

export const DEEPGRAM_LISTEN_URL = "https://api.deepgram.com/v1/listen";
export const MAX_KEYTERMS = 50;
const REQUEST_TIMEOUT_MS = 20 * 60_000;

export function listenUrl(model: string, keyterms: string[]): string {
  const params = new URLSearchParams({
    model,
    diarize: "true",
    smart_format: "true",
    paragraphs: "true",
    utterances: "true",
  });
  for (const k of keyterms.slice(0, MAX_KEYTERMS)) params.append("keyterm", k);
  return `${DEEPGRAM_LISTEN_URL}?${params}`;
}

export interface DeepgramResult {
  segments: StoredSegment[];
  durationSeconds: number;
  raw: unknown;
}

interface Paragraph {
  start?: number;
  end?: number;
  speaker?: number;
  sentences?: Array<{ text?: string }>;
}

export function mapDeepgramResponse(body: unknown): DeepgramResult {
  const b = body as { metadata?: { duration?: unknown }; results?: { channels?: Array<{ alternatives?: Array<{ paragraphs?: { paragraphs?: unknown } }> }> } };
  const paragraphs = b?.results?.channels?.[0]?.alternatives?.[0]?.paragraphs?.paragraphs;
  if (!Array.isArray(paragraphs)) throw new JobFailure("vendor_failed", "unexpected deepgram response shape");
  const segments: StoredSegment[] = [];
  for (const p of paragraphs as Paragraph[]) {
    const text = (p.sentences ?? []).map((s) => s.text ?? "").join(" ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const hasSpeaker = typeof p.speaker === "number";
    segments.push({
      idx: segments.length,
      start_ms: Math.round((p.start ?? 0) * 1000),
      end_ms: typeof p.end === "number" ? Math.round(p.end * 1000) : null,
      speaker: hasSpeaker ? `Speaker ${p.speaker}` : null,
      speaker_label: hasSpeaker ? `S${p.speaker}` : null,
      text,
    });
  }
  const duration = Number(b?.metadata?.duration);
  const last = segments[segments.length - 1];
  const durationSeconds = Number.isFinite(duration) && duration > 0 ? duration : (last?.end_ms ?? last?.start_ms ?? 0) / 1000;
  return { segments, durationSeconds, raw: body };
}

export type PostFile = (
  url: string,
  file: { path: string; bytes: number; contentType: string },
  headers: Record<string, string>,
  opts: { timeoutMs: number; signal?: AbortSignal },
) => Promise<{ status: number; body: string }>;

export const postFile: PostFile = (url, file, headers, opts) =>
  new Promise((resolve, reject) => {
    const u = new URL(url);
    const send = u.protocol === "http:" ? httpRequest : httpsRequest;
    const req = send(
      u,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": file.contentType, "Content-Length": String(file.bytes) },
        timeout: opts.timeoutMs,
        signal: opts.signal,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new JobFailure("vendor_failed", "deepgram request timed out")));
    req.on("error", reject);
    createReadStream(file.path)
      .on("error", (err) => req.destroy(err))
      .pipe(req);
  });

export async function transcribeAudio(
  audio: DownloadedAudio,
  opts: { apiKey: string; model: string; keyterms: string[]; signal?: AbortSignal; postFileImpl?: PostFile },
): Promise<DeepgramResult> {
  const res = await (opts.postFileImpl ?? postFile)(
    listenUrl(opts.model, opts.keyterms),
    audio,
    { Authorization: `Token ${opts.apiKey}` },
    { timeoutMs: REQUEST_TIMEOUT_MS, signal: opts.signal },
  );
  if (res.status < 200 || res.status >= 300) {
    log.warn("podcast-index: deepgram error", { status: res.status, body: res.body.slice(0, 500) });
    throw new JobFailure("vendor_failed", `deepgram HTTP ${res.status}`, res.status === 400);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw new JobFailure("vendor_failed", "deepgram returned non-JSON");
  }
  return mapDeepgramResponse(parsed);
}
```

- [ ] **Step 4: Run to see them pass**

Run: `npx jest src/__tests__/podcastIndexAudio.test.ts src/__tests__/podcastIndexDeepgram.test.ts 2>&1 | tail -6`
Expected: PASS, 12 tests.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/transcription/audio.ts ops-runner/src/podcastIndex/transcription/deepgram.ts ops-runner/src/__tests__/podcastIndexAudio.test.ts ops-runner/src/__tests__/podcastIndexDeepgram.test.ts
git commit -m "feat(podcast-index): streaming audio download and Deepgram client"
```

---

### Task 8: Keyterms

**Files:**
- Create: `ops-runner/src/podcastIndex/transcription/keyterms.ts`
- Test: `ops-runner/src/__tests__/podcastIndexKeyterms.test.ts`

**Interfaces:**
- Consumes: `MAX_KEYTERMS` (Task 7).
- Produces: `extractNameCandidates(text: string | null | undefined): string[]`; `looksLikePersonName(s: string | null | undefined): boolean`; `buildKeyterms(input: { host: string | null; nominees: string[]; title: string; description: string | null }): string[]`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexKeyterms.test.ts
import { MAX_KEYTERMS } from "../podcastIndex/transcription/deepgram";
import { buildKeyterms, extractNameCandidates, looksLikePersonName } from "../podcastIndex/transcription/keyterms";

describe("extractNameCandidates", () => {
  it("finds runs of 2-4 capitalized words and drops leading filler words", () => {
    expect(extractNameCandidates("#2201 - Mel Gibson")).toEqual(["Mel Gibson"]);
    expect(extractNameCandidates("Elon Musk on Mars, AI and The Future with Lex Fridman")).toEqual(["Elon Musk", "Lex Fridman"]);
    expect(extractNameCandidates("The Joe Rogan Experience")).toEqual(["Joe Rogan Experience"]);
    expect(extractNameCandidates(null)).toEqual([]);
  });
});

describe("looksLikePersonName", () => {
  it.each([
    ["Joe Rogan", true],
    ["lexfridman.com", false],
    ["substack.com", false],
    ["Joe", false],
    ["NPR", false],
    [null, false],
  ])("%s -> %s", (s, want) => expect(looksLikePersonName(s)).toBe(want));
});

describe("buildKeyterms", () => {
  it("puts the host first, then nominees, then title and description names; dedupes case-insensitively", () => {
    expect(
      buildKeyterms({
        host: "Joe Rogan",
        nominees: ["Mel Gibson", "Michael Saylor"],
        title: "#2201 - Mel Gibson",
        description: "Mel Gibson and joe rogan talk with Michael Saylor.",
      }),
    ).toEqual(["Joe Rogan", "Mel Gibson", "Michael Saylor"]);
  });

  it("skips a domain-shaped host and caps the list", () => {
    const nominees = Array.from({ length: 80 }, (_, i) => `Person Number${String.fromCharCode(65 + (i % 26))}${i}`);
    const out = buildKeyterms({ host: "lexfridman.com", nominees, title: "", description: null });
    expect(out[0]).toBe(nominees[0]);
    expect(out).toHaveLength(MAX_KEYTERMS);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest src/__tests__/podcastIndexKeyterms.test.ts 2>&1 | tail -6`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/transcription/keyterms.ts
// Names to send Deepgram as keyterms (spec §6.1): correctly spelled names are
// what speaker resolution needs. Sources in P2: the podcast host (when it reads
// as a person, not a domain), nominees with recent votes on this show, and
// capitalized name runs in the title and description. <podcast:person> tags
// join in P3 (plan deviation 7).
import { MAX_KEYTERMS } from "./deepgram";

const LEADING_FILLER = new Set([
  "The", "A", "An", "In", "On", "With", "And", "Episode", "Ep", "Part", "How", "Why", "What", "When", "Who",
  "Where", "This", "That", "Our", "My", "Your", "Live", "Special", "Bonus", "New", "Is", "Are", "Of", "For",
  "From", "To", "At", "By", "Inside", "Ask", "Show",
]);
const NAME_RUN = /\b([A-Z][a-z'’]+(?:\s+[A-Z][a-z'’]+){1,3})\b/g;

export function extractNameCandidates(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const match of text.matchAll(NAME_RUN)) {
    let words = match[1].split(/\s+/);
    while (words.length > 0 && LEADING_FILLER.has(words[0])) words = words.slice(1);
    if (words.length >= 2) out.push(words.join(" "));
  }
  return out;
}

export function looksLikePersonName(s: string | null | undefined): boolean {
  if (!s) return false;
  const words = s.trim().split(/\s+/);
  return words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Z][a-zA-Z'’-]+$/.test(w)) && !/[.@\d]/.test(s);
}

export function buildKeyterms(input: { host: string | null; nominees: string[]; title: string; description: string | null }): string[] {
  const ordered = [
    ...(looksLikePersonName(input.host) ? [input.host as string] : []),
    ...input.nominees,
    ...extractNameCandidates(input.title),
    ...extractNameCandidates(input.description),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ordered) {
    const term = raw.replace(/\s+/g, " ").trim();
    const key = term.toLowerCase();
    if (term.length < 3 || term.length > 50 || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
    if (out.length === MAX_KEYTERMS) break;
  }
  return out;
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexKeyterms.test.ts 2>&1 | tail -5`
Expected: PASS, 9 tests. If the `Number${letter}${i}` names trip `looksLikePersonName`, that is irrelevant: nominees are not filtered by it.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/transcription/keyterms.ts ops-runner/src/__tests__/podcastIndexKeyterms.test.ts
git commit -m "feat(podcast-index): keyterm candidates for Deepgram"
```

---

### Task 9: Transcript context reads and the transcript store

**Files:**
- Create: `ops-runner/src/podcastIndex/transcription/context.ts`, `ops-runner/src/podcastIndex/transcription/store.ts`
- Test: `ops-runner/src/__tests__/podcastIndexTranscriptStore.test.ts`

**Interfaces:**
- Consumes: `StoredSegment` (Task 6); `JobFailure`, `FailureCode` (Task 3).
- Produces: `interface EpisodeForTranscript { id; podcast_id; title: string; description: string | null; audio_url: string | null; transcript_url: string | null; transcript_mime: string | null; transcript_version: number; podcast_name: string | null; podcast_host: string | null }`; `interface TranscriptContextRepo { loadEpisode(id: string): Promise<EpisodeForTranscript | null>; loadNomineeNames(podcastId: string): Promise<string[]> }`; `createTranscriptContextRepo(client)`; `EPISODE_FOR_TRANSCRIPT_SELECT: string`; `TRANSCRIPTS_BUCKET = "episode-transcripts"`; `rawTranscriptPath(podcastId: string, episodeId: string, version: number): string`; `transcriptHash(segments: StoredSegment[]): string`; `interface ReplaceInput { episodeId: string; version: number; segments: StoredSegment[]; source: "rss" | "asr"; vendor: string; hash: string; rawPath: string }`; `interface TranscriptStore { uploadRaw(path: string, raw: unknown): Promise<void>; replace(input: ReplaceInput): Promise<void>; setFailure(episodeId: string, code: FailureCode | "budget_exhausted"): Promise<void>; markFailed(episodeId: string, code: FailureCode): Promise<void> }`; `createTranscriptStore(client)`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexTranscriptStore.test.ts
import { gunzipSync } from "node:zlib";
import { JobFailure } from "../podcastIndex/jobs/failure";
import {
  EPISODE_FOR_TRANSCRIPT_SELECT,
  createTranscriptContextRepo,
} from "../podcastIndex/transcription/context";
import {
  TRANSCRIPTS_BUCKET,
  createTranscriptStore,
  rawTranscriptPath,
  transcriptHash,
} from "../podcastIndex/transcription/store";

const seg = (i: number, text: string) => ({ idx: i, start_ms: i * 1000, end_ms: null, speaker: "Speaker 0", speaker_label: "S0", text });

describe("paths and hashes", () => {
  it("versions the raw path", () => {
    expect(rawTranscriptPath("pod", "ep", 3)).toBe("pod/ep/v3.json.gz");
  });

  it("the hash changes with the text and is stable for the same segments", () => {
    expect(transcriptHash([seg(0, "a")])).toBe(transcriptHash([seg(0, "a")]));
    expect(transcriptHash([seg(0, "a")])).not.toBe(transcriptHash([seg(0, "b")]));
    expect(transcriptHash([seg(0, "a")])).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("createTranscriptStore", () => {
  it("uploads gzipped JSON to the private bucket", async () => {
    const upload = jest.fn(async () => ({ error: null }));
    const from = jest.fn(() => ({ upload }));
    await createTranscriptStore({ storage: { from } } as any).uploadRaw("p/e/v1.json.gz", { a: 1 });
    expect(from).toHaveBeenCalledWith(TRANSCRIPTS_BUCKET);
    const [path, buf, opts] = (upload.mock.calls as any)[0];
    expect(path).toBe("p/e/v1.json.gz");
    expect(JSON.parse(gunzipSync(buf).toString("utf8"))).toEqual({ a: 1 });
    expect(opts).toEqual({ contentType: "application/gzip", upsert: true });
  });

  it("replace calls the atomic RPC; a refusal is a write failure", async () => {
    const rpc = jest.fn(async () => ({ data: 2, error: null }));
    const input = { episodeId: "e", version: 2, segments: [seg(0, "hi")], source: "asr" as const, vendor: "deepgram:nova-3", hash: "h", rawPath: "p/e/v2.json.gz" };
    await createTranscriptStore({ rpc } as any).replace(input);
    expect(rpc).toHaveBeenCalledWith("replace_episode_transcript", {
      p_episode_id: "e",
      p_version: 2,
      p_segments: input.segments,
      p_meta: { source: "asr", vendor: "deepgram:nova-3", hash: "h", raw_path: "p/e/v2.json.gz" },
    });
    const refused = createTranscriptStore({ rpc: async () => ({ data: null, error: { code: "P0001", message: "version_conflict" } }) } as any);
    await expect(refused.replace(input)).rejects.toBeInstanceOf(JobFailure);
  });

  it("markFailed sets the code and flips status to failed only when no transcript is ready", async () => {
    const updates: Array<{ v: unknown; f: unknown[][] }> = [];
    const client = {
      from: () => {
        const rec = { v: undefined as unknown, f: [] as unknown[][] };
        updates.push(rec);
        const chain: any = {
          update: (v: unknown) => ((rec.v = v), chain),
          eq: (c: string, x: unknown) => (rec.f.push(["eq", c, x]), chain),
          neq: (c: string, x: unknown) => (rec.f.push(["neq", c, x]), chain),
          then: (f: any, r: any) => Promise.resolve({ error: null }).then(f, r),
        };
        return chain;
      },
    };
    await createTranscriptStore(client as any).markFailed("e", "no_audio");
    expect(updates).toEqual([
      { v: { pipeline_failure: "no_audio" }, f: [["eq", "id", "e"]] },
      { v: { transcript_status: "failed" }, f: [["eq", "id", "e"], ["neq", "transcript_status", "ready"]] },
    ]);
  });
});

describe("createTranscriptContextRepo", () => {
  it("selects without whitespace (g141) and flattens the podcast", async () => {
    expect(EPISODE_FOR_TRANSCRIPT_SELECT).not.toMatch(/\s/);
    const row = {
      id: "e", podcast_id: "p", title: "T", description: null, audio_url: "a", transcript_url: null, transcript_mime: null,
      transcript_version: 0, podcast: { name: "Show", host: "Joe Rogan" },
    };
    const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row, error: null }) };
    const ep = await createTranscriptContextRepo({ from: () => chain } as any).loadEpisode("e");
    expect(ep).toMatchObject({ id: "e", podcast_name: "Show", podcast_host: "Joe Rogan", transcript_version: 0 });
  });

  it("names the most-voted nominees of the show from first_name + last_name", async () => {
    const sigs = [{ nominee_profile_id: "b" }, { nominee_profile_id: "a" }, { nominee_profile_id: "b" }, { nominee_profile_id: null }];
    const profiles = [
      { id: "a", first_name: "Mel", last_name: "Gibson" },
      { id: "b", first_name: "Michael", last_name: "Saylor" },
    ];
    const selects: string[] = [];
    const client = {
      from: (table: string) => {
        const chain: any = {
          select: (s: string) => (selects.push(`${table}:${s}`), chain),
          eq: () => chain,
          in: () => Promise.resolve({ data: profiles, error: null }),
          order: () => chain,
          limit: () => Promise.resolve({ data: sigs, error: null }),
        };
        return chain;
      },
    };
    expect(await createTranscriptContextRepo(client as any).loadNomineeNames("p")).toEqual(["Michael Saylor", "Mel Gibson"]);
    expect(selects).toContain("profiles:id,first_name,last_name");
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest src/__tests__/podcastIndexTranscriptStore.test.ts 2>&1 | tail -6`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/transcription/context.ts
// What the transcript job reads: the episode with its podcast, and the
// nominees fans have been voting onto this show (keyterm candidates).
import type { SupabaseClient } from "@supabase/supabase-js";

export interface EpisodeForTranscript {
  id: string;
  podcast_id: string;
  title: string;
  description: string | null;
  audio_url: string | null;
  transcript_url: string | null;
  transcript_mime: string | null;
  transcript_version: number;
  podcast_name: string | null;
  podcast_host: string | null;
}

export interface TranscriptContextRepo {
  loadEpisode(id: string): Promise<EpisodeForTranscript | null>;
  loadNomineeNames(podcastId: string): Promise<string[]>;
}

export const EPISODE_FOR_TRANSCRIPT_SELECT =
  "id,podcast_id,title,description,audio_url,transcript_url,transcript_mime,transcript_version,podcast:podcasts(name,host)";

const RECENT_SIGNATURES = 1000;
const TOP_NOMINEES = 25;

export function createTranscriptContextRepo(client: SupabaseClient): TranscriptContextRepo {
  return {
    async loadEpisode(id) {
      const { data, error } = await client.from("episodes").select(EPISODE_FOR_TRANSCRIPT_SELECT).eq("id", id).maybeSingle();
      if (error) throw new Error(`episode read failed: ${error.code}`);
      if (!data) return null;
      const row = data as Record<string, unknown> & { podcast?: { name?: string; host?: string } | Array<{ name?: string; host?: string }> };
      const podcast = Array.isArray(row.podcast) ? row.podcast[0] : row.podcast;
      return {
        id: row.id as string,
        podcast_id: row.podcast_id as string,
        title: row.title as string,
        description: (row.description as string | null) ?? null,
        audio_url: (row.audio_url as string | null) ?? null,
        transcript_url: (row.transcript_url as string | null) ?? null,
        transcript_mime: (row.transcript_mime as string | null) ?? null,
        transcript_version: Number(row.transcript_version ?? 0),
        podcast_name: podcast?.name ?? null,
        podcast_host: podcast?.host ?? null,
      };
    },

    async loadNomineeNames(podcastId) {
      const { data, error } = await client
        .from("nomination_signatures")
        .select("nominee_profile_id")
        .eq("podcast_id", podcastId)
        .order("created_at", { ascending: false })
        .limit(RECENT_SIGNATURES);
      if (error) throw new Error(`signatures read failed: ${error.code}`);
      const counts = new Map<string, number>();
      for (const r of (data ?? []) as Array<{ nominee_profile_id: string | null }>) {
        if (r.nominee_profile_id) counts.set(r.nominee_profile_id, (counts.get(r.nominee_profile_id) ?? 0) + 1);
      }
      const ids = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, TOP_NOMINEES).map(([id]) => id);
      if (ids.length === 0) return [];
      const { data: people, error: pErr } = await client.from("profiles").select("id,first_name,last_name").in("id", ids);
      if (pErr) throw new Error(`profiles read failed: ${pErr.code}`);
      const byId = new Map(((people ?? []) as Array<{ id: string; first_name: string | null; last_name: string | null }>).map((p) => [p.id, p]));
      return ids
        .map((id) => byId.get(id))
        .filter((p): p is { id: string; first_name: string; last_name: string } => Boolean(p?.first_name && p?.last_name))
        .map((p) => `${p.first_name} ${p.last_name}`);
    },
  };
}
```

```ts
// ops-runner/src/podcastIndex/transcription/store.ts
// Writes for the transcript job (spec §4.3): the vendor's raw output to a
// private bucket, then segments + episode columns in ONE transaction through
// replace_episode_transcript, version-checked.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { JobFailure, type FailureCode } from "../jobs/failure";
import type { StoredSegment } from "./feedTranscript";

export const TRANSCRIPTS_BUCKET = "episode-transcripts";

export function rawTranscriptPath(podcastId: string, episodeId: string, version: number): string {
  return `${podcastId}/${episodeId}/v${version}.json.gz`;
}

export function transcriptHash(segments: StoredSegment[]): string {
  const h = createHash("sha256");
  for (const s of segments) h.update(`${s.start_ms}|${s.speaker_label ?? ""}|${s.text}\n`);
  return h.digest("hex");
}

export interface ReplaceInput {
  episodeId: string;
  version: number;
  segments: StoredSegment[];
  source: "rss" | "asr";
  vendor: string;
  hash: string;
  rawPath: string;
}

export interface TranscriptStore {
  uploadRaw(path: string, raw: unknown): Promise<void>;
  replace(input: ReplaceInput): Promise<void>;
  /** pipeline_failure only (a budget wait keeps any ready transcript visible). */
  setFailure(episodeId: string, code: FailureCode | "budget_exhausted"): Promise<void>;
  /** The job gave up: record the code; status becomes failed unless a transcript is already ready. */
  markFailed(episodeId: string, code: FailureCode): Promise<void>;
}

export function createTranscriptStore(client: SupabaseClient): TranscriptStore {
  return {
    async uploadRaw(path, raw) {
      const { error } = await client.storage
        .from(TRANSCRIPTS_BUCKET)
        .upload(path, gzipSync(Buffer.from(JSON.stringify(raw), "utf8")), { contentType: "application/gzip", upsert: true });
      if (error) throw new JobFailure("write_failed", "raw transcript upload failed");
    },
    async replace(input) {
      const { error } = await client.rpc("replace_episode_transcript", {
        p_episode_id: input.episodeId,
        p_version: input.version,
        p_segments: input.segments,
        p_meta: { source: input.source, vendor: input.vendor, hash: input.hash, raw_path: input.rawPath },
      });
      if (error) throw new JobFailure("write_failed", `transcript replace refused (${error.message ?? error.code})`.slice(0, 120));
    },
    async setFailure(episodeId, code) {
      const { error } = await client.from("episodes").update({ pipeline_failure: code }).eq("id", episodeId);
      if (error) throw new Error(`episodes update failed: ${error.code}`);
    },
    async markFailed(episodeId, code) {
      const { error } = await client.from("episodes").update({ pipeline_failure: code }).eq("id", episodeId);
      if (error) throw new Error(`episodes update failed: ${error.code}`);
      const { error: sErr } = await client
        .from("episodes")
        .update({ transcript_status: "failed" })
        .eq("id", episodeId)
        .neq("transcript_status", "ready");
      if (sErr) throw new Error(`episodes update failed: ${sErr.code}`);
    },
  };
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexTranscriptStore.test.ts 2>&1 | tail -5`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/transcription/context.ts ops-runner/src/podcastIndex/transcription/store.ts ops-runner/src/__tests__/podcastIndexTranscriptStore.test.ts
git commit -m "feat(podcast-index): transcript context reads and atomic store"
```

---

### Task 10: The transcript job handler

**Files:**
- Create: `ops-runner/src/podcastIndex/jobs/transcriptJob.ts`
- Test: `ops-runner/src/__tests__/podcastIndexTranscriptJob.test.ts`

**Interfaces:**
- Consumes: `JobHandler`, `JobOutcome` (Task 4); `EpisodeJobRow`, `JobRepo` (Task 3); `JobFailure`; `nextUtcMidnight`; `readJobPayload`, `laneEnabled`, `laneBudgetUsd`, `PodcastIndexSettings` (Task 2); `SpendRepo`, `transcriptionCostUsd` (Task 5); `parseTranscript`, `feedSegmentsToStored`, `StoredSegment` (Task 6); `DownloadedAudio`, `DeepgramResult` (Task 7); `buildKeyterms` (Task 8); `TranscriptContextRepo`, `EpisodeForTranscript`, `TranscriptStore`, `rawTranscriptPath`, `transcriptHash` (Task 9).
- Produces: `interface TranscriptJobDeps { getSettings: () => Promise<PodcastIndexSettings>; context: TranscriptContextRepo; spend: SpendRepo; store: TranscriptStore; jobs: Pick<JobRepo, "enqueue">; fetchText(url: string, signal: AbortSignal): Promise<string | null>; downloadAudio(url: string, signal: AbortSignal): Promise<DownloadedAudio>; transcribe(audio: DownloadedAudio, opts: { model: string; keyterms: string[]; signal: AbortSignal }): Promise<DeepgramResult>; deepgramConfigured: boolean; now: () => Date }`; `runTranscript(deps, job, signal): Promise<JobOutcome>`; `createTranscriptHandler(deps): JobHandler`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexTranscriptJob.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import type { EpisodeJobRow } from "../podcastIndex/jobs/repo";
import { createTranscriptHandler, runTranscript, type TranscriptJobDeps } from "../podcastIndex/jobs/transcriptJob";
import { indexSettings } from "./helpers/indexSettings";

const NOW = new Date("2026-10-13T10:00:00Z");
const EP = {
  id: "ep1", podcast_id: "pod1", title: "#2201 - Mel Gibson", description: "Joe sits down with Mel Gibson.",
  audio_url: "https://cdn.example/a.mp3", transcript_url: null as string | null, transcript_mime: null as string | null,
  transcript_version: 2, podcast_name: "JRE", podcast_host: "Joe Rogan",
};
const VTT_WITH_SPEAKERS = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nJoe Rogan: Welcome back.\n\n00:00:02.000 --> 00:00:04.000\nMel Gibson: Thanks.\n";
const VTT_NO_SPEAKERS = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nWelcome back.\n";
const DG = {
  segments: [{ idx: 0, start_ms: 0, end_ms: 1000, speaker: "Speaker 0", speaker_label: "S0", text: "hello" }],
  durationSeconds: 3600,
  raw: { from: "deepgram" },
};

function deps(over: Partial<TranscriptJobDeps> & { settings?: ReturnType<typeof indexSettings>; ep?: typeof EP | null; spent?: number } = {}) {
  const events: string[] = [];
  const cleanup = jest.fn(async () => void events.push("cleanup"));
  const d: TranscriptJobDeps = {
    getSettings: async () => over.settings ?? indexSettings(),
    context: {
      loadEpisode: jest.fn(async () => (over.ep === undefined ? EP : over.ep)),
      loadNomineeNames: jest.fn(async () => ["Michael Saylor"]),
    },
    spend: {
      spentTodayUsd: jest.fn(async () => over.spent ?? 0),
      record: jest.fn(async (row) => void events.push(`spend:${row.vendor}:${row.cost_usd}`)),
    },
    store: {
      uploadRaw: jest.fn(async (p) => void events.push(`raw:${p}`)),
      replace: jest.fn(async (i) => void events.push(`replace:${i.source}:${i.vendor}:v${i.version}`)),
      setFailure: jest.fn(async (_e, c) => void events.push(`setFailure:${c}`)),
      markFailed: jest.fn(async (_e, c) => void events.push(`markFailed:${c}`)),
    },
    jobs: { enqueue: jest.fn(async (j) => (events.push(`enqueue:${j.job_type}:${JSON.stringify(j.payload)}`), "queued" as const)) },
    fetchText: jest.fn(async () => null),
    downloadAudio: jest.fn(async () => (events.push("download"), { path: "/tmp/a", bytes: 1, contentType: "audio/mpeg", cleanup })),
    transcribe: jest.fn(async () => (events.push("transcribe"), DG)),
    deepgramConfigured: true,
    now: () => NOW,
    ...over,
  };
  return { d, events, cleanup };
}

const job = (payload: unknown = { lane: "realtime", mode: "transcript_only" }): EpisodeJobRow => ({
  id: "j1", episode_id: "ep1", job_type: "transcript", attempts: 1, priority: 100, payload,
});
const sig = () => new AbortController().signal;

describe("runTranscript", () => {
  it("postpones an hour when the job's lane is off", async () => {
    const { d, events } = deps({ settings: indexSettings({ enabled: false }) });
    const out = await runTranscript(d, job(), sig());
    expect(out).toEqual({ kind: "postpone", until: new Date("2026-10-13T11:00:00Z"), reason: "lane_disabled" });
    expect(d.spend.spentTodayUsd).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("at the lane's cap: postpones to UTC midnight, marks budget_exhausted, downloads nothing", async () => {
    const { d, events } = deps({ spent: 16 });
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "postpone", until: new Date("2026-10-14T00:00:00Z"), reason: "budget_exhausted" });
    expect(events).toEqual(["setFailure:budget_exhausted"]);
    expect(d.spend.spentTodayUsd).toHaveBeenCalledWith("realtime");
  });

  it("uses a diarized feed transcript and never downloads audio", async () => {
    const { d, events } = deps({ ep: { ...EP, transcript_url: "https://t.example/a.vtt", transcript_mime: "text/vtt" }, fetchText: jest.fn(async () => VTT_WITH_SPEAKERS) });
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "done" });
    expect(events).toEqual([
      "spend:feed:0",
      "raw:pod1/ep1/v3.json.gz",
      "replace:rss:feed:v3",
      'enqueue:speakers:{"lane":"realtime","mode":"transcript_only"}',
    ]);
  });

  it("falls through to Deepgram when the feed transcript has no speakers or is unreachable", async () => {
    for (const fetchText of [jest.fn(async () => VTT_NO_SPEAKERS), jest.fn(async () => null)]) {
      const { d, events } = deps({ ep: { ...EP, transcript_url: "https://t.example/a.vtt", transcript_mime: "text/vtt" }, fetchText });
      await runTranscript(d, job(), sig());
      expect(events).toContain("transcribe");
    }
  });

  it("transcribes with keyterms, records spend before writing, and cleans up the audio", async () => {
    const { d, events, cleanup } = deps();
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "done" });
    expect(d.transcribe).toHaveBeenCalledWith(expect.anything(), { model: "nova-3", keyterms: ["Joe Rogan", "Michael Saylor", "Mel Gibson"], signal: expect.anything() });
    expect(events).toEqual([
      "download",
      "transcribe",
      "cleanup",
      "spend:deepgram:0.336",
      "raw:pod1/ep1/v3.json.gz",
      "replace:asr:deepgram:nova-3:v3",
      'enqueue:speakers:{"lane":"realtime","mode":"transcript_only"}',
    ]);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("sends no keyterms when the setting is off and charges the base rate", async () => {
    const { d, events } = deps({ settings: indexSettings({ keyterms: false }) });
    await runTranscript(d, job(), sig());
    expect((d.transcribe as jest.Mock).mock.calls[0][1].keyterms).toEqual([]);
    expect(events).toContain("spend:deepgram:0.258");
  });

  it("removes the audio even when Deepgram fails, and writes nothing", async () => {
    const { d, events, cleanup } = deps({ transcribe: jest.fn(async () => { throw new JobFailure("vendor_failed", "deepgram HTTP 503"); }) });
    await expect(runTranscript(d, job(), sig())).rejects.toMatchObject({ code: "vendor_failed" });
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(events.some((e) => e.startsWith("replace") || e.startsWith("spend"))).toBe(false);
  });

  it("no audio and no usable feed transcript fails permanently", async () => {
    const { d } = deps({ ep: { ...EP, audio_url: null } });
    await expect(runTranscript(d, job(), sig())).rejects.toMatchObject({ code: "no_audio", permanent: true });
  });

  it("a missing Deepgram key fails permanently", async () => {
    const { d } = deps({ deepgramConfigured: false });
    await expect(runTranscript(d, job(), sig())).rejects.toMatchObject({ code: "vendor_unconfigured", permanent: true });
  });

  it("a job from an older app build (no payload) runs on_demand and asks for the breakdown", async () => {
    const { d, events } = deps();
    await runTranscript(d, job(null), sig());
    expect(d.spend.spentTodayUsd).toHaveBeenCalledWith("on_demand");
    expect(events[events.length - 1]).toBe('enqueue:speakers:{"lane":"on_demand","mode":"full"}');
  });
});

describe("createTranscriptHandler", () => {
  it("claims only with transcription on, and records the failure code on final failure", async () => {
    const { d, events } = deps();
    const h = createTranscriptHandler(d);
    expect(h.slots(indexSettings({ concurrency: 3 }))).toBe(3);
    expect(h.slots({ ...indexSettings(), transcription: undefined })).toBe(0);
    await h.onFinalFailure!(job(), new JobFailure("download_failed", "audio HTTP 403", true));
    await h.onFinalFailure!(job(), new Error("boom"));
    expect(events).toEqual(["markFailed:download_failed", "markFailed:vendor_failed"]);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx jest src/__tests__/podcastIndexTranscriptJob.test.ts 2>&1 | tail -6`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// ops-runner/src/podcastIndex/jobs/transcriptJob.ts
// The `transcript` job (spec §6.1): lane gate, budget gate, the publisher's
// transcript when it names speakers, Deepgram otherwise; raw output to Storage;
// segments replaced atomically; spend recorded the moment a paid call returns
// (even if a later write fails, the money is spent); then `speakers`, carrying
// the lane and mode. Breakdown is enqueued by the speakers job (plan deviation 2).
import {
  laneBudgetUsd,
  laneEnabled,
  readJobPayload,
  type PodcastIndexSettings,
} from "../../shared";
import { log } from "../../log";
import { transcriptionCostUsd } from "../spend/budget";
import type { SpendRepo } from "../spend/repo";
import type { DownloadedAudio } from "../transcription/audio";
import type { DeepgramResult } from "../transcription/deepgram";
import { feedSegmentsToStored, parseTranscript, type StoredSegment } from "../transcription/feedTranscript";
import { buildKeyterms } from "../transcription/keyterms";
import type { EpisodeForTranscript, TranscriptContextRepo } from "../transcription/context";
import { rawTranscriptPath, transcriptHash, type TranscriptStore } from "../transcription/store";
import { nextUtcMidnight } from "./backoff";
import { JobFailure } from "./failure";
import type { EpisodeJobRow, JobRepo } from "./repo";
import type { JobHandler, JobOutcome } from "./runner";

export interface TranscriptJobDeps {
  getSettings: () => Promise<PodcastIndexSettings>;
  context: TranscriptContextRepo;
  spend: SpendRepo;
  store: TranscriptStore;
  jobs: Pick<JobRepo, "enqueue">;
  fetchText(url: string, signal: AbortSignal): Promise<string | null>;
  downloadAudio(url: string, signal: AbortSignal): Promise<DownloadedAudio>;
  transcribe(audio: DownloadedAudio, opts: { model: string; keyterms: string[]; signal: AbortSignal }): Promise<DeepgramResult>;
  deepgramConfigured: boolean;
  now: () => Date;
}

interface Transcribed {
  segments: StoredSegment[];
  source: "rss" | "asr";
  vendor: string;
  raw: unknown;
}

const LANE_OFF_WAIT_MS = 3_600_000;

async function feedTranscript(deps: TranscriptJobDeps, ep: EpisodeForTranscript, signal: AbortSignal): Promise<StoredSegment[] | null> {
  if (!ep.transcript_url) return null;
  try {
    const content = await deps.fetchText(ep.transcript_url, signal);
    if (!content) return null;
    const segments = feedSegmentsToStored(parseTranscript(ep.transcript_mime, content));
    return segments.length > 0 ? segments : null;
  } catch (err) {
    if (signal.aborted) throw err;
    log.warn("podcast-index: feed transcript unusable, falling through", { episode: ep.id });
    return null;
  }
}

export async function runTranscript(deps: TranscriptJobDeps, job: EpisodeJobRow, signal: AbortSignal): Promise<JobOutcome> {
  const settings = await deps.getSettings();
  const payload = readJobPayload(job.payload);
  const t = settings.transcription;
  if (!t || !laneEnabled(settings, payload.lane)) {
    return { kind: "postpone", until: new Date(deps.now().getTime() + LANE_OFF_WAIT_MS), reason: "lane_disabled" };
  }
  if ((await deps.spend.spentTodayUsd(payload.lane)) >= laneBudgetUsd(t, payload.lane)) {
    await deps.store.setFailure(job.episode_id, "budget_exhausted");
    return { kind: "postpone", until: nextUtcMidnight(deps.now()), reason: "budget_exhausted" };
  }

  const ep = await deps.context.loadEpisode(job.episode_id);
  if (!ep) throw new JobFailure("episode_missing", "episode not found", true);

  let result: Transcribed | null = null;
  const feed = await feedTranscript(deps, ep, signal);
  // Flightcast-style transcripts carry no speakers: diarize from audio when we can.
  if (feed && (feed.some((s) => s.speaker) || !ep.audio_url || !deps.deepgramConfigured)) {
    result = { segments: feed, source: "rss", vendor: "feed", raw: { mime: ep.transcript_mime, url: ep.transcript_url, segments: feed } };
    const last = feed[feed.length - 1];
    await deps.spend
      .record({ lane: payload.lane, vendor: "feed", operation: "transcribe", units: Math.round((last.end_ms ?? last.start_ms) / 1000), unit: "audio_seconds", cost_usd: 0, episode_id: ep.id })
      .catch((err) => log.error("podcast-index: spend record failed", { episode: ep.id, message: err instanceof Error ? err.message : String(err) }));
  }

  if (!result) {
    if (!ep.audio_url) throw new JobFailure("no_audio", "episode has no audio_url", true);
    if (!deps.deepgramConfigured) throw new JobFailure("vendor_unconfigured", "DEEPGRAM_API_KEY is not set", true);
    const keyterms = t.keyterms
      ? buildKeyterms({ host: ep.podcast_host, nominees: await deps.context.loadNomineeNames(ep.podcast_id), title: ep.title, description: ep.description })
      : [];
    const audio = await deps.downloadAudio(ep.audio_url, signal);
    let dg: DeepgramResult;
    try {
      dg = await deps.transcribe(audio, { model: t.model, keyterms, signal });
    } finally {
      await audio.cleanup();
    }
    await deps.spend
      .record({
        lane: payload.lane,
        vendor: "deepgram",
        operation: "transcribe",
        units: Math.round(dg.durationSeconds),
        unit: "audio_seconds",
        cost_usd: transcriptionCostUsd(dg.durationSeconds, t, keyterms.length > 0),
        episode_id: ep.id,
      })
      .catch((err) => log.error("podcast-index: spend record failed", { episode: ep.id, message: err instanceof Error ? err.message : String(err) }));
    if (dg.segments.length === 0) throw new JobFailure("vendor_failed", "deepgram found no speech", true);
    result = { segments: dg.segments, source: "asr", vendor: `deepgram:${t.model}`, raw: dg.raw };
  }

  const version = ep.transcript_version + 1;
  const rawPath = rawTranscriptPath(ep.podcast_id, ep.id, version);
  await deps.store.uploadRaw(rawPath, result.raw);
  await deps.store.replace({
    episodeId: ep.id,
    version,
    segments: result.segments,
    source: result.source,
    vendor: result.vendor,
    hash: transcriptHash(result.segments),
    rawPath,
  });
  await deps.jobs.enqueue({ episode_id: ep.id, job_type: "speakers", priority: job.priority, payload });
  return { kind: "done" };
}

export function createTranscriptHandler(deps: TranscriptJobDeps): JobHandler {
  return {
    type: "transcript",
    slots: (s) => (s.transcription?.enabled ? s.transcription.concurrency : 0),
    run: (job, signal) => runTranscript(deps, job, signal),
    onFinalFailure: (job, err) => deps.store.markFailed(job.episode_id, err instanceof JobFailure ? err.code : "vendor_failed"),
  };
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexTranscriptJob.test.ts 2>&1 | tail -6`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/jobs/transcriptJob.ts ops-runner/src/__tests__/podcastIndexTranscriptJob.test.ts
git commit -m "feat(podcast-index): transcript job (feed transcript first, Deepgram otherwise)"
```

---

### Task 11: Feed ingest enqueues fresh episodes of transcribed shows

**Files:**
- Modify: `ops-runner/src/podcastIndex/feeds/ingest.ts`, `ops-runner/src/podcastIndex/feeds/db.ts`
- Test: `ops-runner/src/__tests__/podcastIndexIngest.test.ts`, `ops-runner/src/__tests__/podcastIndexFeedDb.test.ts` (append), plus every `FeedDb` fake `tsc` names

**Interfaces:**
- Consumes: `LANE_PRIORITY`, `laneEnabled`, `PodcastIndexSettings` (Task 2); `createSettingsReader` (`../settings`, P1).
- Produces: `REALTIME_WINDOW_MS = 7 * 86_400_000`; `freshEpisodeIds(plan: IngestPlan, inserted: Array<{ id: string; guid: string }>, now: Date): string[]`; `FeedDb.applyPlan` now returns `{ insertedIds: string[]; inserted: Array<{ id: string; guid: string }> }`; `FeedDb.enqueueTranscripts(podcastId: string, episodeIds: string[]): Promise<number>`; `IngestResult.enqueued: number`; `createFeedDb(client, opts?: { getSettings?: () => Promise<PodcastIndexSettings> })`.

- [ ] **Step 1: Write the failing tests**

Append to `ops-runner/src/__tests__/podcastIndexIngest.test.ts`:

```ts
import { REALTIME_WINDOW_MS, freshEpisodeIds, ingestFeed, type FeedDb, type IngestPlan } from "../podcastIndex/feeds/ingest";

describe("freshEpisodeIds", () => {
  const now = new Date("2026-10-13T10:00:00Z");
  const insert = (guid: string, date: string | null, firstSeen: string | null) => ({
    podcast_id: "p", guid, slug: guid, title: guid, description: null, date_published: date, duration_seconds: null,
    audio_url: null, episode_url: null, image_url: null, transcript_url: null, transcript_mime: null, first_seen_at: firstSeen,
  });
  const plan = (inserts: ReturnType<typeof insert>[]): IngestPlan => ({ heals: [], updates: [], inserts, firstSync: false, bulk: false });

  it("keeps detected inserts published within the window; drops catalog and old rows", () => {
    const p = plan([
      insert("new", "2026-10-13T09:00:00Z", now.toISOString()),
      insert("undated", null, now.toISOString()),
      insert("old", new Date(now.getTime() - REALTIME_WINDOW_MS - 1).toISOString(), now.toISOString()),
      insert("catalog", "2026-10-13T09:00:00Z", null),
    ]);
    const inserted = ["new", "undated", "old", "catalog"].map((g) => ({ id: `id-${g}`, guid: g }));
    expect(freshEpisodeIds(p, inserted, now)).toEqual(["id-new", "id-undated"]);
  });

  it("ingestFeed hands only fresh ids to enqueueTranscripts and reports the count", async () => {
    const enqueueTranscripts = jest.fn(async (_p: string, ids: string[]) => ids.length);
    const db: FeedDb = {
      loadExisting: async () => [{ id: "x", guid: "g0", slug: "s", title: "t", description: null, date_published: null, duration_seconds: null, audio_url: null, transcript_url: null }],
      applyPlan: async (_p, pl) => ({ insertedIds: pl.inserts.map((i) => `id-${i.guid}`), inserted: pl.inserts.map((i) => ({ id: `id-${i.guid}`, guid: i.guid })) }),
      getPodcastFeed: async () => null,
      enqueueTranscripts,
    };
    const xml = `<rss><channel><title>S</title><item><guid>g1</guid><title>New one</title><pubDate>Mon, 13 Oct 2026 09:00:00 GMT</pubDate><enclosure url="https://a/1.mp3" type="audio/mpeg"/></item></channel></rss>`;
    const r = await ingestFeed(db, "p", xml, new Date("2026-10-13T10:00:00Z"));
    expect(enqueueTranscripts).toHaveBeenCalledWith("p", ["id-g1"]);
    expect(r.enqueued).toBe(1);
  });

  it("a first sync enqueues nothing", async () => {
    const enqueueTranscripts = jest.fn(async () => 0);
    const db: FeedDb = {
      loadExisting: async () => [],
      applyPlan: async (_p, pl) => ({ insertedIds: pl.inserts.map((i) => i.guid), inserted: pl.inserts.map((i) => ({ id: i.guid, guid: i.guid })) }),
      getPodcastFeed: async () => null,
      enqueueTranscripts,
    };
    const xml = `<rss><channel><title>S</title><item><guid>g1</guid><title>A</title><pubDate>Mon, 13 Oct 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
    await ingestFeed(db, "p", xml, new Date("2026-10-13T10:00:00Z"));
    expect(enqueueTranscripts).not.toHaveBeenCalled();
  });
});
```

Append to `ops-runner/src/__tests__/podcastIndexFeedDb.test.ts`:

```ts
import { indexSettings } from "./helpers/indexSettings";

function enqueueClient(opts: { tracking: unknown; insertErrors?: Array<{ code: string } | null> }) {
  const inserts: unknown[] = [];
  const updates: Array<{ v: unknown; f: unknown[][] }> = [];
  const errors = [...(opts.insertErrors ?? [])];
  const client = {
    from: (table: string) => {
      const rec = { v: undefined as unknown, f: [] as unknown[][] };
      const chain: any = {
        select: () => chain,
        eq: (c: string, x: unknown) => (rec.f.push(["eq", c, x]), chain),
        in: (c: string, x: unknown) => (rec.f.push(["in", c, x]), chain),
        maybeSingle: async () => ({ data: table === "podcast_tracking" ? opts.tracking : null, error: null }),
        insert: (rows: unknown) => (inserts.push(rows), Promise.resolve({ error: errors.shift() ?? null })),
        update: (v: unknown) => ((rec.v = v), updates.push(rec), chain),
        then: (f: any, r: any) => Promise.resolve({ error: null }).then(f, r),
      };
      return chain;
    },
  };
  return { client: client as any, inserts, updates };
}

describe("enqueueTranscripts", () => {
  it("enqueues realtime transcript jobs for a transcribed show and marks them queued", async () => {
    const { client, inserts, updates } = enqueueClient({ tracking: { transcribe: true, tier: "realtime" } });
    const n = await createFeedDb(client, { getSettings: async () => indexSettings() }).enqueueTranscripts("pod", ["e1", "e2"]);
    expect(n).toBe(2);
    expect(inserts[0]).toEqual([
      { episode_id: "e1", job_type: "transcript", priority: 100, payload: { lane: "realtime", mode: "transcript_only" } },
      { episode_id: "e2", job_type: "transcript", priority: 100, payload: { lane: "realtime", mode: "transcript_only" } },
    ]);
    expect(updates[0]).toEqual({ v: { transcript_status: "queued" }, f: [["in", "id", ["e1", "e2"]], ["eq", "transcript_status", "none"]] });
  });

  it("does nothing when realtime transcription is off, the show is not transcribed, or it is paused", async () => {
    for (const [settings, tracking] of [
      [indexSettings({ enabled: false }), { transcribe: true, tier: "realtime" }],
      [indexSettings(), { transcribe: false, tier: "realtime" }],
      [indexSettings(), { transcribe: true, tier: "paused" }],
      [indexSettings(), null],
    ] as const) {
      const { client, inserts } = enqueueClient({ tracking });
      expect(await createFeedDb(client, { getSettings: async () => settings }).enqueueTranscripts("pod", ["e1"])).toBe(0);
      expect(inserts).toEqual([]);
    }
  });

  it("a live duplicate in the batch falls back to row-by-row inserts", async () => {
    const { client, inserts } = enqueueClient({ tracking: { transcribe: true, tier: "standard" }, insertErrors: [{ code: "23505" }, null, { code: "23505" }] });
    expect(await createFeedDb(client, { getSettings: async () => indexSettings() }).enqueueTranscripts("pod", ["e1", "e2"])).toBe(1);
    expect(inserts).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx jest src/__tests__/podcastIndexIngest.test.ts src/__tests__/podcastIndexFeedDb.test.ts 2>&1 | tail -10`
Expected: FAIL — `freshEpisodeIds` / `enqueueTranscripts` not exported (TS errors).

- [ ] **Step 3: Implement**

In `ops-runner/src/podcastIndex/feeds/ingest.ts`:

```ts
import { log } from "../../log";

/** Spec §5.3 step 4: only episodes released in the last 7 days are news for the realtime lane. */
export const REALTIME_WINDOW_MS = 7 * 86_400_000;
```

Change the `FeedDb` interface and `IngestResult`:

```ts
export interface FeedDb {
  loadExisting(podcastId: string): Promise<ExistingEpisode[]>;
  applyPlan(podcastId: string, plan: IngestPlan, now: Date): Promise<{ insertedIds: string[]; inserted: Array<{ id: string; guid: string }> }>;
  getPodcastFeed(podcastId: string): Promise<{ id: string; feed_url: string | null } | null>;
  /** Realtime transcript jobs for fresh episodes of a transcribed show; returns how many were queued. */
  enqueueTranscripts(podcastId: string, episodeIds: string[]): Promise<number>;
}
```

Add `enqueued: number;` to `IngestResult`. Add:

```ts
export function freshEpisodeIds(plan: IngestPlan, inserted: Array<{ id: string; guid: string }>, now: Date): string[] {
  const byGuid = new Map(plan.inserts.map((i) => [i.guid, i]));
  return inserted
    .filter(({ guid }) => {
      const row = byGuid.get(guid);
      if (!row?.first_seen_at) return false;
      if (!row.date_published) return true;
      const published = Date.parse(row.date_published);
      return !Number.isFinite(published) || now.getTime() - published <= REALTIME_WINDOW_MS;
    })
    .map((r) => r.id);
}
```

In `ingestFeed`, replace `const { insertedIds } = await db.applyPlan(podcastId, plan, now);` with:

```ts
  const { insertedIds, inserted } = await db.applyPlan(podcastId, plan, now);
  const fresh = freshEpisodeIds(plan, inserted, now);
  let enqueued = 0;
  if (fresh.length > 0) {
    try {
      enqueued = await db.enqueueTranscripts(podcastId, fresh);
    } catch (err) {
      // The episodes are stored; a lost enqueue must not fail the feed check.
      log.error("podcast-index: transcript enqueue failed", { podcastId, count: fresh.length, message: err instanceof Error ? err.message : String(err) });
    }
  }
```

and add `enqueued,` to the returned object.

In `ops-runner/src/podcastIndex/feeds/db.ts`: make `insertRows` return `Array<{ id: string; guid: string }>` (map `data` to `{ id, guid }`; the per-row fallback concatenates), build both `insertedIds` and `inserted` in `applyPlan`, and change the factory signature and add the method:

```ts
import { LANE_PRIORITY, laneEnabled, type PodcastIndexSettings } from "../../shared";
import { createSettingsReader } from "../settings";

export function createFeedDb(
  client: SupabaseClient,
  opts: { getSettings?: () => Promise<PodcastIndexSettings> } = {},
): FeedDb {
  const getSettings = opts.getSettings ?? createSettingsReader(client);
```

```ts
    async enqueueTranscripts(podcastId, episodeIds) {
      if (!laneEnabled(await getSettings(), "realtime")) return 0;
      const { data, error } = await client.from("podcast_tracking").select("transcribe,tier").eq("podcast_id", podcastId).maybeSingle();
      if (error) throw new Error(`podcast_tracking read failed: ${error.code}`);
      const tracking = data as { transcribe: boolean; tier: string } | null;
      if (!tracking?.transcribe || tracking.tier === "paused") return 0;

      const rows = episodeIds.map((id) => ({
        episode_id: id,
        job_type: "transcript",
        priority: LANE_PRIORITY.realtime,
        payload: { lane: "realtime", mode: "transcript_only" },
      }));
      let queued = 0;
      const { error: batchErr } = await client.from("episode_jobs").insert(rows);
      if (!batchErr) queued = rows.length;
      else if (batchErr.code !== "23505") throw new Error(`episode_jobs insert failed: ${batchErr.code}`);
      else {
        // One live job in the batch voids the whole insert: retry row by row.
        for (const row of rows) {
          const { error: rowErr } = await client.from("episode_jobs").insert(row);
          if (!rowErr) queued++;
          else if (rowErr.code !== "23505") throw new Error(`episode_jobs insert failed: ${rowErr.code}`);
        }
      }
      const { error: sErr } = await client.from("episodes").update({ transcript_status: "queued" }).in("id", episodeIds).eq("transcript_status", "none");
      if (sErr) log.warn("podcast-index: transcript_status queued update failed", { podcastId, code: sErr.code });
      return queued;
    },
```

- [ ] **Step 4: Fix every other `FeedDb` and `applyPlan` fake the compiler names, then run**

Run: `cd ops-runner && npm run typecheck 2>&1 | grep "error TS" | head -20`
Expected: errors only in test fakes (`podcastIndexChecker.test.ts`, `podcastIndexSyncRoute.test.ts`, `podcastIndexWebsubRoute.test.ts`, the existing `podcastIndexIngest.test.ts` / `podcastIndexFeedDb.test.ts` cases). For each fake add `enqueueTranscripts: async () => 0` and return `inserted: []` (or the matching `{ id, guid }` list) beside `insertedIds`. Then:

Run: `npm run typecheck 2>&1 | tail -2 && npx jest src/__tests__/podcastIndex 2>&1 | grep -E "^Tests:|FAIL"`
Expected: typecheck exits 0; only `podcastIndexGold.test.ts` FAILs.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/feeds ops-runner/src/__tests__
git commit -m "feat(podcast-index): ingest queues fresh episodes of transcribed shows"
```

---

### Task 12: Wire the runner into the index process

**Files:**
- Create: `ops-runner/src/podcastIndex/jobs/wiring.ts`
- Modify: `ops-runner/src/config.ts`, `ops-runner/src/podcastIndex/process.ts`, `ops-runner/src/main.ts`, `ops-runner/deploy/env.example`, `ops-runner/deploy/env.staging.example`
- Test: `ops-runner/src/__tests__/podcastIndexProcess.test.ts` (append)

**Interfaces:**
- Consumes: everything from Tasks 3–11.
- Produces: `config.deepgramApiKey: string | null`; `IndexProcessDeps.startJobs?: () => { stop(): Promise<void> }`, `IndexProcessDeps.reapJobs?: () => Promise<number>`, `IndexProcessDeps.reapEveryMs?: number`; `realTranscriptDeps(client: SupabaseClient, getSettings): TranscriptJobDeps`; `INDEX_JOB_TYPES = ["transcript"]`; `STUCK_JOB_MINUTES = 30`.

- [ ] **Step 1: Write the failing test**

Append to `ops-runner/src/__tests__/podcastIndexProcess.test.ts`:

```ts
describe("startIndexProcess job runner", () => {
  it("reaps its stuck jobs at boot, starts the runner, and stops it on stop", async () => {
    const stopRunner = jest.fn(async () => undefined);
    const reapJobs = jest.fn(async () => 0);
    const proc = startIndexProcess({
      getSettings: async () => DISABLED_PODCAST_INDEX_SETTINGS,
      startChecker: () => ({ stop: async () => undefined }),
      beat: async () => undefined,
      startJobs: () => ({ stop: stopRunner }),
      reapJobs,
      beatEveryMs: 60_000,
      reapEveryMs: 60_000,
    });
    await new Promise((r) => setImmediate(r));
    expect(reapJobs).toHaveBeenCalledTimes(1);
    await proc.stop();
    expect(stopRunner).toHaveBeenCalledTimes(1);
  });
});
```

(Import `DISABLED_PODCAST_INDEX_SETTINGS` from `../shared` at the top if the file does not already.)

- [ ] **Step 2: Run to see it fail**

Run: `npx jest src/__tests__/podcastIndexProcess.test.ts 2>&1 | tail -6`
Expected: FAIL — TS error, `startJobs` does not exist in type `IndexProcessDeps`.

- [ ] **Step 3: Implement**

`ops-runner/src/config.ts`, next to the WebSub keys:

```ts
  // Podcast index transcription (index process only). Without it, the transcript
  // job uses publisher transcripts and fails audio-only episodes as vendor_unconfigured.
  deepgramApiKey: optional("DEEPGRAM_API_KEY"),
```

`ops-runner/src/podcastIndex/process.ts` — extend `IndexProcessDeps`:

```ts
  /** P2: the episode job runner. */
  startJobs?: () => { stop(): Promise<void> };
  /** Re-queue this process's jobs stranded in `running` by a hard kill. */
  reapJobs?: () => Promise<number>;
  reapEveryMs?: number;
```

and in `startIndexProcess`, after the checker starts:

```ts
  const jobs = deps.startJobs ? deps.startJobs() : null;
  const reap = deps.reapJobs
    ? () => {
        deps.reapJobs!()
          .then((n) => n > 0 && log.warn("podcast-index: requeued stuck jobs", { count: n }))
          .catch((err) => log.warn("podcast-index: job reap failed", { message: err instanceof Error ? err.message : String(err) }));
      }
    : null;
  if (reap) reap();
  const reapTimer = reap ? setInterval(reap, deps.reapEveryMs ?? 10 * 60_000) : null;
```

and in `stop()` before `await checker.stop()`:

```ts
      if (reapTimer) clearInterval(reapTimer);
      if (jobs) await jobs.stop();
```

`ops-runner/src/podcastIndex/jobs/wiring.ts`:

```ts
// ops-runner/src/podcastIndex/jobs/wiring.ts
// Production deps for the index process's job handlers.
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "../../config";
import type { PodcastIndexSettings } from "../../shared";
import { FEED_USER_AGENT } from "../feeds/fetchFeed";
import { createSpendRepo } from "../spend/repo";
import { downloadAudio } from "../transcription/audio";
import { createTranscriptContextRepo } from "../transcription/context";
import { transcribeAudio } from "../transcription/deepgram";
import { createTranscriptStore } from "../transcription/store";
import { createJobRepo } from "./repo";
import type { TranscriptJobDeps } from "./transcriptJob";

export const INDEX_JOB_TYPES = ["transcript"];
export const STUCK_JOB_MINUTES = 30;
const FEED_TRANSCRIPT_TIMEOUT_MS = 15_000;

export function realTranscriptDeps(client: SupabaseClient, getSettings: () => Promise<PodcastIndexSettings>): TranscriptJobDeps {
  return {
    getSettings,
    context: createTranscriptContextRepo(client),
    spend: createSpendRepo(client),
    store: createTranscriptStore(client),
    jobs: createJobRepo(client),
    fetchText: async (url, signal) => {
      const res = await fetch(url, {
        headers: { "User-Agent": FEED_USER_AGENT },
        signal: AbortSignal.any([signal, AbortSignal.timeout(FEED_TRANSCRIPT_TIMEOUT_MS)]),
      });
      return res.ok ? res.text() : null;
    },
    downloadAudio: (url, signal) => downloadAudio(url, { signal }),
    transcribe: (audio, opts) => transcribeAudio(audio, { apiKey: config.deepgramApiKey ?? "", ...opts }),
    deepgramConfigured: Boolean(config.deepgramApiKey),
    now: () => new Date(),
  };
}
```

`ops-runner/src/main.ts`, in the `poll` branch's `startIndexProcess({...})` call add:

```ts
      startJobs: () =>
        startJobRunner({
          repo: createJobRepo(db),
          handlers: [createTranscriptHandler(realTranscriptDeps(db, getSettings))],
          getSettings,
        }),
      reapJobs: () => createJobRepo(db).reapStuck(INDEX_JOB_TYPES, STUCK_JOB_MINUTES),
```

with imports:

```ts
import { startJobRunner } from "./podcastIndex/jobs/runner";
import { createJobRepo } from "./podcastIndex/jobs/repo";
import { createTranscriptHandler } from "./podcastIndex/jobs/transcriptJob";
import { INDEX_JOB_TYPES, STUCK_JOB_MINUTES, realTranscriptDeps } from "./podcastIndex/jobs/wiring";
```

`ops-runner/deploy/env.example` and `env.staging.example`, under the WebSub lines:

```
# Podcast index transcription (index app only; presence matters, value is secret)
DEEPGRAM_API_KEY=
```

- [ ] **Step 4: Run to see it pass, then the whole ops-runner suite and typecheck**

Run: `npx jest src/__tests__/podcastIndexProcess.test.ts 2>&1 | tail -4 && npm run typecheck 2>&1 | tail -2 && TZ=UTC npx jest 2>&1 | grep -E "^Tests:|FAIL"`
Expected: process test PASS; typecheck exits 0; only `podcastIndexGold.test.ts` FAILs.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src ops-runner/deploy
git commit -m "feat(podcast-index): run the transcript job in the index process"
```

---

### Task 13: App routes enqueue on the on-demand lane

**Files:**
- Modify: `pages/api/v2/partner/episodes/process.ts`, `pages/api/v2/episodes/[id]/generate.ts`, `__tests__/pages/api/v2/partner/episodes/process.test.ts`
- Create: `__tests__/pages/api/v2/episodes/generate.test.ts`

**Interfaces:**
- Consumes: `onDemandJob` (Task 2) via `@/schemas/podcast-index`.

- [ ] **Step 1: Write the failing tests**

In `__tests__/pages/api/v2/partner/episodes/process.test.ts`, change the expected insert values in "queues the transcript" to `{ episode_id: EPISODE.id, job_type: "transcript", priority: 80, payload: { lane: "on_demand", mode: "full" } }`, and in "enqueues ONLY the breakdown leg" add `expect(writes[0].values).toMatchObject({ priority: 80, payload: { lane: "on_demand", mode: "full" } });`.

```ts
// __tests__/pages/api/v2/episodes/generate.test.ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/pages/api/v2/episodes/[id]/generate";

/** Lives under __tests__/: a test under pages/ ships as a route (g148). */

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(async () => ({ success: true })),
  withPublicReadApi: jest.fn(async () => ({ success: true })),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));
jest.mock("@/utils/authServer", () => ({ getAllAuthUserProfileId: jest.fn(async () => "profile-1") }));
jest.mock("@/utils/utils", () => ({ isDLogosEmail: (e: string) => e.endsWith("@dlogos.xyz") }));

import { createBackendServiceRoleClient, getBackendSupabaseUser } from "@/services/backendAuthService";

const EPISODE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function makeClient(episode: { id: string; transcript_status: string } | null, insertError: unknown = null) {
  const writes: Array<{ table: string; values: unknown }> = [];
  const client = {
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        single: async () => ({ data: episode, error: null }),
        insert: (values: unknown) => (writes.push({ table, values }), Promise.resolve({ error: insertError })),
      };
      return chain;
    },
  };
  return { client, writes };
}

function post() {
  return createMocks<NextApiRequest, NextApiResponse>({ method: "POST", query: { id: EPISODE_ID } });
}

beforeEach(() => {
  jest.clearAllMocks();
  (getBackendSupabaseUser as jest.Mock).mockResolvedValue({ email: "admin@dlogos.xyz" });
});

describe("POST /api/v2/episodes/[id]/generate", () => {
  it("queues an on-demand transcript that asks for the breakdown", async () => {
    const { client, writes } = makeClient({ id: EPISODE_ID, transcript_status: "none" });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);
    const { req, res } = post();
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(writes).toEqual([
      { table: "episode_jobs", values: { episode_id: EPISODE_ID, job_type: "transcript", priority: 80, payload: { lane: "on_demand", mode: "full" } } },
    ]);
  });

  it("queues only the breakdown when the transcript is ready (never pays twice)", async () => {
    const { client, writes } = makeClient({ id: EPISODE_ID, transcript_status: "ready" });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);
    const { req, res } = post();
    await handler(req, res);
    expect(writes).toEqual([
      { table: "episode_jobs", values: { episode_id: EPISODE_ID, job_type: "breakdown", priority: 80, payload: { lane: "on_demand", mode: "full" } } },
    ]);
  });

  it("refuses a non-admin", async () => {
    (getBackendSupabaseUser as jest.Mock).mockResolvedValue({ email: "fan@example.com" });
    const { req, res } = post();
    await handler(req, res);
    expect(res._getStatusCode()).toBe(403);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest __tests__/pages/api/v2/episodes/generate.test.ts __tests__/pages/api/v2/partner/episodes/process.test.ts 2>&1 | tail -12`
Expected: FAIL — inserted values lack `priority`/`payload`; the ready case inserts `transcript`.

- [ ] **Step 3: Implement**

`pages/api/v2/partner/episodes/process.ts`: add `import { onDemandJob } from "@/schemas/podcast-index";` and replace `.insert({ episode_id: episode.id, job_type: jobType })` with `.insert(onDemandJob(episode.id, jobType))`.

`pages/api/v2/episodes/[id]/generate.ts`: add the same import; replace the enqueue block's comment and insert with:

```ts
    // A ready transcript only needs the breakdown leg: re-enqueueing `transcript`
    // would pay for transcription again. On-demand lane, mode full (the
    // breakdown follows). The partial unique index on (episode_id, job_type)
    // WHERE status IN ('queued','running') makes a repeat click a no-op ("23").
    const jobType = episode.transcript_status === "ready" ? "breakdown" : "transcript";
    const { error: jobError } = await supabase
      .from("episode_jobs")
      .insert(onDemandJob(episodeId, jobType));
```

- [ ] **Step 4: Run to see them pass, then app typecheck + lint on the two routes**

Run: `npx jest __tests__/pages/api/v2/episodes/generate.test.ts __tests__/pages/api/v2/partner/episodes 2>&1 | grep -E "^Tests:|FAIL"; npx tsc --noEmit 2>&1 | tail -2; ./node_modules/.bin/eslint pages/api/v2/episodes/\[id\]/generate.ts pages/api/v2/partner/episodes/process.ts; echo "eslint exit $?"`
Expected: all PASS; tsc exits 0 (no output); `eslint exit 0`.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/episodes pages/api/v2/partner/episodes/process.ts __tests__/pages/api/v2/episodes __tests__/pages/api/v2/partner/episodes/process.test.ts
git commit -m "feat(episodes): generate and partner process enqueue on the on-demand lane"
```

---

### Task 14: Worker cutover

**Files:**
- Modify: `worker/src/index.ts`, `worker/src/queue.ts`, `worker/src/jobs/speakers.ts`, `worker/src/config.ts`, `worker/src/__tests__/config.test.ts`, `worker/README.md`
- Delete: `worker/src/jobs/transcript.ts`, `worker/src/jobs/transcriptStrategy.ts`, `worker/src/transcripts/deepgram.ts`, `worker/src/transcripts/parse.ts`, `worker/src/__tests__/transcript.test.ts`, `worker/src/__tests__/deepgram.test.ts`, `worker/src/__tests__/parse.test.ts`
- Test: `worker/src/__tests__/speakersBreakdown.test.ts`

**Interfaces:**
- Produces (worker): `EpisodeJob.priority: number`; `enqueueJob(episodeId, jobType, opts?: { priority?: number; payload?: Record<string, unknown> | null })`; `wantsBreakdown(payload: unknown): boolean`; `HANDLERS = { breakdown, factcheck, speakers }`.

- [ ] **Step 1: Write the failing test**

```ts
// worker/src/__tests__/speakersBreakdown.test.ts
jest.mock("../jobs/segments", () => ({ loadSegments: jest.fn(async () => []) }));
jest.mock("../queue", () => ({ enqueueJob: jest.fn(async () => undefined) }));

import { enqueueJob } from "../queue";
import { runSpeakersJob, wantsBreakdown } from "../jobs/speakers";

const job = (payload: unknown) => ({ id: "j", episode_id: "e", job_type: "speakers" as const, attempts: 1, priority: 100, payload: payload as Record<string, unknown> | null });

describe("wantsBreakdown", () => {
  it("is true only for an explicit mode: full", () => {
    expect(wantsBreakdown({ lane: "on_demand", mode: "full" })).toBe(true);
    expect(wantsBreakdown({ lane: "realtime", mode: "transcript_only" })).toBe(false);
    expect(wantsBreakdown(null)).toBe(false);
    expect(wantsBreakdown({})).toBe(false);
  });
});

describe("runSpeakersJob", () => {
  beforeEach(() => jest.clearAllMocks());

  it("enqueues the breakdown, carrying priority and payload, when the job asks for it", async () => {
    await runSpeakersJob(job({ lane: "on_demand", mode: "full" }));
    expect(enqueueJob).toHaveBeenCalledWith("e", "breakdown", { priority: 100, payload: { lane: "on_demand", mode: "full" } });
  });

  it("never enqueues a breakdown for a realtime (sweep) job", async () => {
    await runSpeakersJob(job({ lane: "realtime", mode: "transcript_only" }));
    expect(enqueueJob).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/worker && npx jest src/__tests__/speakersBreakdown.test.ts 2>&1 | tail -8`
Expected: FAIL — `wantsBreakdown` is not exported; `priority` missing on `EpisodeJob`.

- [ ] **Step 3: Implement**

`worker/src/queue.ts`: in `EpisodeJob`, narrow `job_type` to `"breakdown" | "factcheck" | "speakers"` (the worker never claims `transcript` again, and `HANDLERS[job.job_type]` must type-check) and add `priority: number;`; replace `enqueueJob` with:

```ts
export async function enqueueJob(
  episodeId: string,
  jobType: "breakdown" | "factcheck" | "speakers",
  opts: { priority?: number; payload?: Record<string, unknown> | null } = {}
): Promise<void> {
  const { error } = await supabase.from("episode_jobs").insert({
    episode_id: episodeId,
    job_type: jobType,
    ...(opts.priority !== undefined ? { priority: opts.priority } : {}),
    ...(opts.payload ? { payload: opts.payload } : {}),
  });
  if (error && `${error.code}` !== "23505") {
    log.error("enqueue failed", { episodeId, jobType, error });
  }
}
```

In `failJob`, the transcript-specific branch (`if (status === "failed" && job.job_type === "transcript")`) is now dead: delete it (ops-runner's `onFinalFailure` owns that column).

`worker/src/jobs/speakers.ts`: add `import { enqueueJob } from "../queue";` (keep the existing `type EpisodeJob` import) and replace `runSpeakersJob`:

```ts
/** Only an explicit mode "full" (generate button, partner API) pays for the breakdown. */
export function wantsBreakdown(payload: unknown): boolean {
  return (payload as { mode?: unknown } | null)?.mode === "full";
}

/**
 * Names diarized speakers, then (for a fan-facing job) queues the breakdown so
 * it reads named segments. Transcription moved to ops-runner (podcast index
 * P2); this job stays here until P3's resolution engine replaces it. Naming
 * never blocks a requested breakdown.
 */
export async function runSpeakersJob(job: EpisodeJob): Promise<void> {
  const breakdown = wantsBreakdown(job.payload);
  try {
    await identifySpeakers(job.episode_id);
  } catch (err) {
    if (!breakdown) throw err;
    log.warn("speakers: identification failed, keeping diarization labels", { episode: job.episode_id, error: String(err) });
  }
  if (breakdown) {
    await enqueueJob(job.episode_id, "breakdown", { priority: job.priority, payload: job.payload });
  }
}
```

Update the file's docblock line "Runs best-effort at the end of the transcript job, and standalone via the 'speakers' job type" to "Runs as the 'speakers' job, enqueued by ops-runner's transcript job (and standalone for re-naming)."

`worker/src/index.ts`: remove `import { runTranscriptJob } from "./jobs/transcript";` and the `transcript:` entry from `HANDLERS`; in `reapStuckJobs` add `.in("job_type", Object.keys(HANDLERS))` after `.eq("status", "running")` and change its comment to "Requeue THIS worker's job types stranded in 'running' (ops-runner reaps its own)."; change the startup log to `log.info("episode worker up", { poll: config.pollIntervalMs, types: Object.keys(HANDLERS) });`.

`worker/src/config.ts`: delete the `deepgramApiKey` line. In `worker/src/__tests__/config.test.ts` delete the two `deepgramApiKey` assertions (lines ~66 and ~87) and any env setup used only by them.

Delete the dead transcript implementation:

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/worker
git rm -q src/jobs/transcript.ts src/jobs/transcriptStrategy.ts src/transcripts/deepgram.ts src/transcripts/parse.ts \
  src/__tests__/transcript.test.ts src/__tests__/deepgram.test.ts src/__tests__/parse.test.ts
grep -rn "transcripts/\|jobs/transcript\|deepgramApiKey\|runTranscriptJob" src || echo "no references left"
```

Expected: `no references left`.

`worker/README.md`: replace the description of the transcript job with: "Transcription moved to ops-runner's podcast index process in P2 (see `docs/architecture/podcast-index.md`). This worker claims `speakers` (LLM naming; enqueues `breakdown` when the job's payload says `mode: full`), `breakdown` and `factcheck`." Remove `DEEPGRAM_API_KEY` from its env list.

- [ ] **Step 4: Run the worker suite and typecheck**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/worker && npx jest 2>&1 | grep -E "^Tests:|FAIL"; npm run typecheck 2>&1 | tail -2`
Expected: no FAIL lines; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index
git add -A worker
git commit -m "feat(worker): hand transcription to ops-runner; speakers queues breakdown on mode full"
```

---

### Task 15: Gate script, docs and the cutover runbook

**Files:**
- Create: `ops-runner/src/scripts/podcast-index/transcriptionLatency.ts`
- Test: `ops-runner/src/__tests__/podcastIndexTranscriptionLatency.test.ts`
- Modify: `docs/architecture/podcast-index.md`, `docs/architecture/episodes.md`, `docs/architecture/partner-api.md`, `deploy.md`, `docs/tech-debt.md`, `CLAUDE.md`

**Interfaces:**
- Produces: `transcriptionGateStats(rows: Array<{ date_published: string | null; first_seen_at: string | null; transcribed_at: string | null }>): { n: number; transcribed: number; coverage: number | null; p50Seconds: number | null; p95Seconds: number | null }`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexTranscriptionLatency.test.ts
import { transcriptionGateStats } from "../scripts/podcast-index/transcriptionLatency";

describe("transcriptionGateStats", () => {
  it("coverage over detected episodes and p50/p95 of release -> transcribed", () => {
    const at = (m: number) => new Date(Date.UTC(2026, 9, 13, 0, m)).toISOString();
    expect(
      transcriptionGateStats([
        { date_published: at(0), first_seen_at: at(1), transcribed_at: at(5) },
        { date_published: at(0), first_seen_at: at(2), transcribed_at: at(10) },
        { date_published: at(0), first_seen_at: at(2), transcribed_at: null },
        { date_published: at(0), first_seen_at: null, transcribed_at: at(3) },
      ]),
    ).toEqual({ n: 3, transcribed: 2, coverage: 2 / 3, p50Seconds: 300, p95Seconds: 600 });
    expect(transcriptionGateStats([])).toEqual({ n: 0, transcribed: 0, coverage: null, p50Seconds: null, p95Seconds: null });
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexTranscriptionLatency.test.ts 2>&1 | tail -5`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the script**

```ts
// ops-runner/src/scripts/podcast-index/transcriptionLatency.ts
// P2 gate (spec §11): over the last N hours, for detected episodes of
// transcribed shows: coverage (>= 97%), release -> transcribed p50 (<= 8 min),
// today's spend per lane, and breakdown jobs from the sweep (must be 0).
//   cd ops-runner && SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx src/scripts/podcast-index/transcriptionLatency.ts [--hours 48]
import { getSupabase } from "../../services/supabase";

type Row = { date_published: string | null; first_seen_at: string | null; transcribed_at: string | null };

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export function transcriptionGateStats(rows: Row[]) {
  const detected = rows.filter((r) => r.first_seen_at);
  const done = detected.filter((r) => r.transcribed_at && r.date_published);
  const lags = done
    .map((r) => (Date.parse(r.transcribed_at!) - Date.parse(r.date_published!)) / 1000)
    .filter((s) => s >= 0)
    .sort((a, b) => a - b);
  return {
    n: detected.length,
    transcribed: detected.filter((r) => r.transcribed_at).length,
    coverage: detected.length ? detected.filter((r) => r.transcribed_at).length / detected.length : null,
    p50Seconds: lags.length ? percentile(lags, 0.5) : null,
    p95Seconds: lags.length ? percentile(lags, 0.95) : null,
  };
}

async function main(): Promise<void> {
  const i = process.argv.indexOf("--hours");
  const hours = i >= 0 ? Number(process.argv[i + 1]) : 48;
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const db = getSupabase();
  const { data: tracked, error } = await db.from("podcast_tracking").select("podcast_id").eq("transcribe", true).neq("tier", "paused");
  if (error) throw new Error(`podcast_tracking: ${error.code}`);
  const ids = (tracked ?? []).map((r) => r.podcast_id as string);
  const rows: Row[] = [];
  for (let j = 0; j < ids.length; j += 100) {
    const { data, error: e } = await db
      .from("episodes")
      .select("date_published,first_seen_at,transcribed_at")
      .in("podcast_id", ids.slice(j, j + 100))
      .gte("first_seen_at", since);
    if (e) throw new Error(`episodes: ${e.code}`);
    rows.push(...((data ?? []) as Row[]));
  }
  const spend: Record<string, number> = {};
  for (const lane of ["realtime", "on_demand", "backfill"]) {
    const { data, error: e } = await db.rpc("pipeline_spend_today", { p_lane: lane });
    if (e) throw new Error(`pipeline_spend_today: ${e.code}`);
    spend[lane] = Number(data ?? 0);
  }
  const { count, error: bErr } = await db
    .from("episode_jobs")
    .select("id", { count: "exact", head: true })
    .eq("job_type", "breakdown")
    .eq("payload->>lane", "realtime")
    .gte("created_at", since);
  if (bErr) throw new Error(`episode_jobs: ${bErr.code}`);
  console.log({ hours, ...transcriptionGateStats(rows), spendTodayUsd: spend, sweepBreakdownJobs: count ?? 0 });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
```

- [ ] **Step 4: Run to see it pass**

Run: `npx jest src/__tests__/podcastIndexTranscriptionLatency.test.ts 2>&1 | tail -4`
Expected: PASS.

- [ ] **Step 5: Docs**

`docs/architecture/podcast-index.md` — under the existing phases, add a "P2: transcription" section covering, briefly: the job runner (`jobs/runner.ts`, per-type slots from settings, `settleJob`, backoff `2^attempts` min, 3 attempts, shutdown re-queue, reaper per process); the transcript flow (lane gate → budget gate → feed transcript when diarized → Deepgram with keyterms → spend → raw to `episode-transcripts` → `replace_episode_transcript` → `speakers`); lanes table (realtime 100 / on_demand 80 / backfill 10 with their caps); the eight plan deviations in one line each; and update the Mermaid diagram so `transcript` reads from `episode_jobs` and `breakdown` hangs off `speakers` (worker) when `mode = full`. Add a "Lessons" line: the worker's reaper used to requeue every job type, so two processes on one queue each reap only their own types.

`docs/architecture/episodes.md` — job flow: transcript runs in ops-runner's index process; speakers/breakdown/factcheck in the worker; `transcript_version`/`transcript_vendor`/`transcribed_at` and `pipeline_failure` columns; segments carry `speaker_label`.

`docs/architecture/partner-api.md` — `process` queues on the `on_demand` lane (priority 80, `mode: full`) with its own daily spend cap; a transcript can wait for the next UTC day when the cap is reached (status stays `queued`).

`deploy.md` — under the index PM2 apps: `DEEPGRAM_API_KEY` goes in the env file of the index apps (presence check only, g35). Add **"Podcast index P2 cutover runbook"**, in this order:
1. Merge (migration applies through the deploy; @arnob reviewed it first, n13). The ops-runner deploy restarts the index app; transcription is off in settings, so nothing changes and the worker still transcribes.
2. Set `DEEPGRAM_API_KEY` on the index app env, restart it (`pm2 restart <name>-index --update-env`).
3. Turn on `transcription.enabled` in `app_configs.podcast_index_settings` (admin action, SQL editor on the environment's dashboard). Both ops-runner and the worker now claim `transcript` for a few minutes; both produce a breakdown for on-demand jobs, which is correct.
4. Deploy the worker without transcription (`cd worker && railway up --service <episode-worker|episode-worker-staging> --detach`, linked inside `worker/`).
5. Check: click generate on one episode; `transcript` is claimed by ops-runner (index app log `podcast-index: ...`), `speakers` and `breakdown` by the worker.
6. Realtime: set `enabled: true` in the settings row and `transcribe = true` on the tracked shows (staging: three shows only). Run `transcriptionLatency.ts --hours 48` after 48 hours for the gate.

`docs/tech-debt.md` — a 2026-10-13 "Podcast index P2" entry: no Deepgram callback mode (deviation 1); the worker's `speakers` job until P3; a lost enqueue from ingest is logged, not retried (no catch-up sweep); a failed spend insert is logged and under-counts the cap; `episode_jobs.error` is public (codes only by convention, not by schema).

`CLAUDE.md` — in the Standalone Backend Services list, change the `worker/` line to: "long-running poller of the `episode_jobs` table for `speakers`, `breakdown` and `factcheck` (transcription moved to ops-runner's podcast index process). See `worker/README.md`."

Run: `grep -n "P2" docs/architecture/podcast-index.md | head -3; grep -c "cutover runbook" deploy.md`
Expected: the P2 section is found; `1`.

- [ ] **Step 6: Full gates**

```bash
W=/Users/ankit/code/dLogos/.claude/worktrees/podcast-index
cd $W/ops-runner && npm run typecheck 2>&1 | tail -2 && TZ=UTC npx jest 2>&1 | grep -E "^Tests:|FAIL"
cd $W/worker && npm run typecheck 2>&1 | tail -2 && npx jest 2>&1 | grep -E "^Tests:|FAIL"
cd $W && npx tsc --noEmit 2>&1 | tail -2 && npx jest __tests__/pages/api/v2 schemas/podcast-index 2>&1 | grep -E "^Tests:|FAIL"
cd $W && NEXT_DIST_DIR=.next-p2 npx next build 2>&1 | grep -E "Generating static pages|Failed|error" | tail -3; git checkout -- tsconfig.json next-env.d.ts 2>/dev/null; rm -rf .next-p2
```

Expected: ops-runner typecheck 0, only `podcastIndexGold.test.ts` FAILs; worker clean; app tsc clean, route/schema tests pass; `✓ Generating static pages (N/N)`.

- [ ] **Step 7: Commit**

```bash
git add ops-runner/src/scripts/podcast-index/transcriptionLatency.ts ops-runner/src/__tests__/podcastIndexTranscriptionLatency.test.ts docs deploy.md CLAUDE.md
git commit -m "docs(podcast-index): P2 transcription, cutover runbook and gate script"
```

---

## Human gates after the code (not tasks)

- @arnob reviews `20261013100000_podcast_index_transcription.sql` (n13); then the PR's Supabase preview branch runs it and `transcription.test.sql` (plan 17) via `scripts/run-pgtap.sh`.
- P0's vendor pick: if the bake-off chooses AssemblyAI or ElevenLabs, only `transcription/deepgram.ts`, the settings `vendor` literal and the rates change.
- The cutover runbook in `deploy.md`, staging first, then production on the user's word.
- The P2 gate: 48 hours on production with the sweep on — coverage ≥ 97%, p50 release → transcribed ≤ 8 min, spend under cap, `sweepBreakdownJobs = 0`.
