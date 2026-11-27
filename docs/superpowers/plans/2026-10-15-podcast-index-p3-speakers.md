# Podcast Index P3: Speakers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ops-runner's index process names every speaker in a transcribed episode, links each one to a dLogos profile only when the evidence is strong, identifies real guests we have no profile for through the internal web search, and gives admins three review panes; the Railway worker stops naming speakers.

**Architecture:** One migration adds `episode_speakers`, `profile_aliases`, the `profile_appearances` view, a durable `speaker_identify_queue`, four RPCs and three `ai_prompts` rows, all service-role only. ops-runner gains a `speakers/` module: pure text, label and scoring cores; a candidate builder over the show's hosts, nominees, prior speakers, aliases and show notes; one naming LLM call whose names must carry a verbatim quote found in the transcript; deterministic scoring with hard rules and an LLM tiebreak; a planner that turns all of that into rows; and a `speakers` job handler that writes them atomically and hands on to `breakdown` for fan requests. A second loop in the index process works the identification queue (web search, a context pick, `createProfileFromWebPerson`). The app gets a review service, five admin routes and a "Podcast index" admin tab.

**Tech Stack:** ops-runner (Node 22, TypeScript, tsx, Jest/ts-jest, supabase-js), Postgres/PostgREST (Supabase, pgTAP), Next.js Pages API routes + the Pages-router `/admin` page, TanStack Query, Railway worker (tsx, Jest), zod v3 shared contracts.

**Spec:** `docs/superpowers/specs/2026-10-07-podcast-index-design.md` (§4.4, §4.5, §4.6, §4.10, §6.2, §7, §8.5, §11 P3 row, §12). Architecture record: `docs/architecture/podcast-index.md`. Earlier phases: `docs/superpowers/plans/2026-10-07-podcast-index-p0-p1.md`, `docs/superpowers/plans/2026-10-08-podcast-index-p2-transcription.md` and their ledgers under `.superpowers/sdd/`.

**Branch:** `feature/podcast-index` (PR #2447), worktree `.claude/worktrees/podcast-index`. Every podcast index phase is built on this one branch. P2 is committed locally (`ddf026b19`) and `origin/develop` was merged in (`1b63cad3b`); neither is pushed (see "Before the next push").

## Deviations from the spec (for review before execution)

Each is argued from the spec's own goals; each is reversible.

1. **Candidate search reads Postgres, not Elasticsearch; the ES `aliases` field moves to P6.** §6.2 Step 3 adds an Elasticsearch speakers-index query. The ops-runner droplets still read the Elastic Cloud index (t161), which no longer gets the six-hourly rebuilds, so it misses recently created profiles. P3 reads exact folded names from `profiles` and alias matches from `profile_aliases`, which is exactly what the hard rules allow to link. Fuzzy surname search only adds recall: a misspelled ASR name finds no candidate and goes to identification, where `createProfileFromWebPerson` dedupes by X handle and Wikidata id. The ES `aliases` field lands with P6, after the droplets are repointed.
2. **Identification is a durable queue table, not a `defineBackgroundJob`.** §6.2 Step 5 makes `speaker-identify` an ops-runner background job. The HTTP app's boot reaper fails every queued or running `background_jobs` row when it restarts, and the index process is a separate PM2 app, so an in-memory job queued in the index process would be failed by the other process's deploy. `speaker_identify_queue` (primary key show + folded name, the spec's dedupe key) is claimed by a loop in the index process (concurrency 2) and survives restarts.
3. **`episodes.speakers_identified_at` is the stage timestamp.** It exists since `20260703110000` and means the same thing; no `speakers_resolved_at`.
4. **Transcript segments carry every verified name.** §6.2 Step 4 rewrites `segments.speaker` to display names. A label the naming step named with a verified quote shows that name in the transcript whether or not it linked to a profile, as the worker does today; an unnamed label keeps "Speaker N". R9 governs the appearance surfaces P5 builds from `episode_speakers`; the transcript is the episode's own words, and showing "Speaker 1" where the episode names its guest would be a regression.
5. **Host suggestions are computed on read.** §6.2's weekly hardening pass becomes an RPC the Hosts pane calls (same rule: at least 5 minutes in at least 60% of a tracked show's last 20 processed episodes, not already in `podcast_hosts`, at least 5 episodes processed). Nothing is stored, so nothing goes stale.
6. **Naming is not budget-gated.** It runs once per transcript for about a cent and its spend is recorded under the job's lane. Identification, the expensive part, has its own count caps (`creation.dailyCap`, `creation.backfillDailyCap`).
7. **`<podcast:person>` stays unstored** (P2 deviation 7 carried). P3 candidates come from hosts, show-note handles and dlogos.xyz links, nominees, prior speakers, identified profiles, show aliases and capitalized names in the title and description. Logged in `docs/tech-debt.md`.
8. **Credited-only rows (`label IS NULL`) are not written in P3.** The speakers job runs after a transcript exists, so every row has a label. Metadata-only appearances for shows that are synced but not transcribed need their own trigger at ingest; the table and its unique index are ready for it. Logged in `docs/tech-debt.md`.
9. **Two vocabulary additions.** `resolution_method` gains `notes_link` (a dlogos.xyz profile link in the show notes) and `profile_aliases.kind` gains `confirmed` (an admin said this exact name on this show is this person). `profile_aliases` uniqueness is `NULLS NOT DISTINCT`, so a global alias cannot be stored twice.
10. **The single-token rule applies to what the episode said.** §6.2: "A single-token name never resolves except through a show-scoped alias." The naming step can return a candidate's full name ("Jamie Vernon") from a quote that only says "Jamie". The scorer therefore uses the spoken form: unless the full name appears in the quote, the title, the description or the publisher's label, the name counts as one token.
11. **The index process's LLM calls ignore seeding debug mode.** `ops_runner_seeding_debug` gates admin seeding; it does not apply here. The three prompts still get debug fixtures (build-enforced). The prompt rows ship on `claude` / `claude-haiku-4-5` because the Anthropic key is on both droplets and the Agent Platform key is not yet on staging (t221); the rows are admin-editable.
12. **Gates are measured by scripts, not tests.** The gold set is still an unverified draft and the 20 same-name identification cases do not exist yet; both are authored by a person. `speakerGoldEval.ts` and `speakerIdentifyEval.ts` print the gate numbers and exit non-zero below the bar.
13. **The P3 admin tab carries three panes.** §8.5 lists seven. P3 builds Review: speakers, Review: identities and Review: hosts; Health, Tracked shows, Review: appearances and Settings arrive with the phases that need them.

## Global Constraints

- Migrations: never run against staging or production by hand; a Supabase preview branch first, and only after @arnob has reviewed the SQL (n13). `npm run migrations:check-order` after committing (it reads committed trees, g103).
- Nothing in P3 is public: `episode_speakers`, `profile_aliases`, `speaker_identify_queue` and `profile_appearances` are service-role only (`REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT ... TO service_role`). New functions likewise (`REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role`).
- Shared contract files (`schemas/podcast-index/*`, `constants/ai_prompt_registry.ts`) import **only `zod`** (v3) and each other. ops-runner reaches them through `ops-runner/src/shared.ts` (already re-exports `schemas/podcast-index` and the registry), never `@/`.
- Settings fail closed: anything unreadable means off. A broken `speakers` section turns speakers off and must not turn detection or transcription off.
- Hard rules (spec §6.2), each pinned by a test that fails when the rule is removed: a single-token name resolves only through a show-scoped alias; a signed-up fan is never matched on name alone; one profile per episode; link only at `score >= linkThreshold` with a lead of at least `linkMargin`.
- A name is kept only when the model's quote is found verbatim (after folding) in the transcript, title or description, and the quote contains the name. Anything else becomes "unnamed".
- Resolution never calls the app's HTTP profile search (it can create profiles). Profiles are created only by `createProfileFromWebPerson`, only for eligible rows, only under the daily caps.
- PostgREST `select` strings carry no whitespace (g141); `profiles` has no `name` column (g131/g140): use `first_name`, `last_name`. Page every segment read in 1,000-row ranges (g13).
- `episode_jobs.error` and `speaker_identify_queue.error` hold a fixed code and a short message, never a vendor body, URL with credentials or stack.
- Lanes and priorities: `realtime` 100, `on_demand` 80, `backfill` 10. Retry backoff `2^attempts` minutes, at most 3 attempts (P2's `retryAt`, `MAX_ATTEMPTS`).
- Admin routes use `requireAdmin` and the standard envelope: `message` for the admin, `error` a stable code, never a driver string. New app reads of a table or RPC are listed in `mocks/demo/OUT_OF_DEMO_SCOPE.ts` (the demo coverage test fails otherwise; write `.from("table")` literally, g247).
- New data fetching uses TanStack Query with keys in `lib/queryKeys.ts`; mutations are optimistic with rollback (CLAUDE.md). Admin fetches go through `hubFetch` / `hubFetchEnvelope`.
- User-facing copy follows `docs/german-copy.md`: no em dashes, no exclamation marks, no hype words.
- Commits: the repo rule is no `git add`/`commit`/`push` without the user's explicit word. Commit steps below run only after the user authorizes commits for this execution; otherwise ledger `commit deferred` and continue.
- Run commands from the worktree with absolute paths (`/Users/ankit/code/dLogos/.claude/worktrees/podcast-index`); zsh does not word-split `$VAR` (g213); never name a variable `path`; `echo` lines must not start with `=`.
- ops-runner CI is manual (g94): `cd ops-runner && npm test && npm run typecheck` locally. `podcastIndexGold.test.ts` stays red by design until the gold set is verified; `campaignLinearTemplate.test.ts` fails outside UTC (run with `TZ=UTC`).

## Review Focus

1. **"Jamie, pull that up."** A label addressed only by a first name, on a show where a nominee shares that first name, must not link to the nominee, even when the model returns the nominee's candidate key. It links only through a show-scoped alias. (Task 7 naming tests, Task 8 scorer tests.)
2. **A signed-up fan who shares a guest's exact name.** Name-only matching never picks a `profile_type='user'`, `node_type='fan'` profile; a public figure with the name wins, or the row stays unmatched and goes to identification. A fan can still link through a show-note handle or an admin alias. (Task 8.)
3. **A made-up or misattributed quote.** A quote that is not in the transcript, title or description, or that does not contain the name, turns the label "unnamed"; it is never linked and never sent to identification. (Task 7.)
4. **A re-run after an admin correction or a re-transcription.** Locked rows are never overwritten and their profile stays taken (one profile per episode); labels that vanished from the new transcript lose their unlocked rows; segments keep the admin's name. (Task 1 pgTAP, Task 10 planner tests.)
5. **The famous namesake.** The web search returns the famous John Smith and the guest; the pick follows the episode's descriptor and must quote the chosen headline; a missing or invented phrase means `not_found`; existing profiles with the exact name mean `needs_review`, never a blind link; a created profile still has to clear the link threshold. (Task 12.)

## Before the next push (not a task; for the session that pushes)

- `origin/develop` now carries `20261012120000_nomination_pledge_totals_by_cause.sql`, which sorts after P1's `20261012100000_podcast_index_tracking.sql`. `check-migration-order` fails until P1's file is renamed to a later timestamp before P2's (`20261012130000`). P1 already ran on the PR's preview branch, so the rename drifts it ("Remote migration versions not found"); the fix is close/reopen the PR, which rebuilds the branch and runs every migration. Do that only after @arnob has reviewed all three (P1 m25, P2 m26, P3 to send).
- The P3 migration timestamp `20261015100000` sorts after develop's head and after #2451's pending `20261014100000`.

## File Structure

| Path | Responsibility |
|---|---|
| `supabase/migrations/20261015100000_podcast_index_speakers.sql` | `episode_speakers`, `profile_aliases`, `profile_appearances`, `speaker_identify_queue`; RPCs `claim_speaker_identification`, `write_episode_speakers`, `link_speaker_group`, `podcast_index_host_suggestions`; three `ai_prompts` rows; settings `speakers` section |
| `supabase/tests/database/podcast_index/speakers.test.sql` | pgTAP for the migration |
| `schemas/podcast-index/speakers.ts` | Roles, resolutions, methods, name sources; the three prompt output schemas |
| `schemas/podcast-index/settings.ts` | + `speakers` section, `DEFAULT_SPEAKER_SETTINGS`, `speakersLaneEnabled`, `identifyDailyCap` |
| `constants/ai_prompt_registry.ts` | + `episode.speakers`, `speakers.resolve_tiebreak`, `speakers.identify_pick` |
| `ops-runner/src/podcastIndex/speakers/text.ts` | fold, squash, `nameNorm`, junk names, quote checks, show-note handles and links |
| `ops-runner/src/podcastIndex/speakers/labels.ts` | Label stats, opening window, late-label samples |
| `ops-runner/src/podcastIndex/speakers/profiles.ts` | `ResolverProfile`, its columns, display name, public-figure test |
| `ops-runner/src/podcastIndex/nominees.ts` | Top nominees on a show (shared with transcript keyterms) |
| `ops-runner/src/podcastIndex/speakers/candidates.ts` | The candidate list the naming prompt sees |
| `ops-runner/src/podcastIndex/speakers/repo.ts` | Every read the planner needs |
| `ops-runner/src/podcastIndex/speakers/llm.ts` | `Generate`, `LlmUsage`, `llmCostUsd` |
| `ops-runner/src/podcastIndex/speakers/naming.ts` | Prompt variables, quote verification, `nameLabels` |
| `ops-runner/src/podcastIndex/speakers/score.ts` | Features, weights, hard rules, `decide` |
| `ops-runner/src/podcastIndex/speakers/tiebreak.ts` | The tiebreak LLM call |
| `ops-runner/src/podcastIndex/speakers/resolve.ts` | One profile per episode, tiebreak integration |
| `ops-runner/src/podcastIndex/speakers/eligibility.ts` | Who may be sent to identification |
| `ops-runner/src/podcastIndex/speakers/plan.ts` | Steps 1–3 + eligibility → an `EpisodeSpeakerPlan` (no writes) |
| `ops-runner/src/podcastIndex/speakers/write.ts` | The atomic write RPC and the identification enqueue |
| `ops-runner/src/podcastIndex/jobs/speakersJob.ts` | The `speakers` handler |
| `ops-runner/src/podcastIndex/speakers/identify.ts` | Same-name filter, the context pick, its verification |
| `ops-runner/src/podcastIndex/speakers/identifyRepo.ts` | `speaker_identify_queue` adapter |
| `ops-runner/src/podcastIndex/speakers/identifyLoop.ts` | One identification, and the loop |
| `ops-runner/src/podcastIndex/speakers/identifyCases.ts` | Same-name case file schema + scoring for the gate script |
| `ops-runner/src/podcastIndex/spend/repo.ts` | + `speakers`/`identify` operations, `countToday` |
| `ops-runner/src/podcastIndex/jobs/wiring.ts`, `process.ts`, `src/main.ts` | Handler, identify loop, reaper wiring |
| `ops-runner/src/scripts/podcast-index/speakerGoldEval.ts`, `speakerIdentifyEval.ts` | P3 gate numbers |
| `worker/src/handlers.ts`, `worker/src/index.ts`, `worker/src/queue.ts` | Cutover: breakdown and factcheck only |
| Deleted: `worker/src/jobs/speakers.ts`, `worker/src/__tests__/speakerId.test.ts`, `worker/src/__tests__/speakersBreakdown.test.ts` | One naming implementation |
| `schemas/podcastIndexReview.ts` | Admin action bodies (app-only zod) |
| `services/podcastIndexReview/{index,types,db}.ts` | Review reads and actions |
| `pages/api/v2/admin/podcast-index/{speakers,speakers/[id],identities,identities/[id],hosts}.ts` | Admin routes |
| `hooks/queries/usePodcastIndexReview.ts`, `lib/queryKeys.ts` | TanStack hooks + keys |
| `components/admin/podcastIndex/*.tsx`, `pages/admin/index.tsx` | The "Podcast index" admin tab |

---

### Task 1: Migration — speakers, aliases, appearances, the identification queue

**Files:**
- Create: `supabase/migrations/20261015100000_podcast_index_speakers.sql`
- Create: `supabase/tests/database/podcast_index/speakers.test.sql`

**Interfaces:**
- Produces (SQL): tables `public.episode_speakers`, `public.profile_aliases`, `public.speaker_identify_queue`; view `public.profile_appearances`; functions `public.claim_speaker_identification() RETURNS SETOF speaker_identify_queue`, `public.write_episode_speakers(p_episode_id uuid, p_rows jsonb, p_map jsonb) RETURNS integer`, `public.link_speaker_group(p_podcast_id uuid, p_name_norm text, p_profile_id uuid, p_display text) RETURNS integer`, `public.podcast_index_host_suggestions(p_limit integer) RETURNS TABLE (podcast_id uuid, profile_id uuid, episodes_with integer, episodes_checked integer)`; `ai_prompts` keys `episode.speakers`, `speakers.resolve_tiebreak`, `speakers.identify_pick` (version 1, active); `app_configs.podcast_index_settings.speakers`.
- `uq_episode_speakers_episode_profile`: a second row with the same profile in one episode fails with 23505 (Task 12's identification and Task 15's admin link rely on it).
- `write_episode_speakers` row JSON keys (Task 11 sends exactly these): `label, name, name_norm, role, speaking_ms, turns, first_spoken_ms, name_source, profile_id, resolution, resolution_method, confidence, candidates, evidence, descriptor, identity`.

- [ ] **Step 1: Write the pgTAP test (it is the failing test; it runs on the preview branch after review)**

```sql
-- supabase/tests/database/podcast_index/speakers.test.sql
BEGIN;
SELECT plan(26);

SELECT has_table('public', 'episode_speakers', 'episode_speakers exists');
SELECT has_table('public', 'profile_aliases', 'profile_aliases exists');
SELECT has_table('public', 'speaker_identify_queue', 'speaker_identify_queue exists');
SELECT has_view('public', 'profile_appearances', 'profile_appearances exists');
SELECT ok(NOT has_table_privilege('anon', 'public.episode_speakers', 'SELECT'), 'anon cannot read episode_speakers');
SELECT ok(NOT has_table_privilege('authenticated', 'public.profile_aliases', 'SELECT'), 'signed-in users cannot read aliases');
SELECT ok(NOT has_function_privilege('anon', 'public.write_episode_speakers(uuid, jsonb, jsonb)', 'EXECUTE'), 'anon cannot write speakers');

SELECT id AS pod FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS prof FROM public.profiles ORDER BY created_at LIMIT 1 \gset
INSERT INTO public.episodes (podcast_id, guid, slug, title, date_published)
VALUES (:'pod', 'pgtap-p3-a', 'pgtap-p3-a', 'A', now());
SELECT id AS ep FROM public.episodes WHERE podcast_id = :'pod' AND guid = 'pgtap-p3-a' \gset
INSERT INTO public.episode_transcript_segments (episode_id, idx, start_ms, end_ms, speaker, speaker_label, text) VALUES
  (:'ep', 0, 0, 1000, 'Speaker 0', 'S0', 'hello'),
  (:'ep', 1, 1000, 2000, 'Speaker 1', 'S1', 'hi'),
  (:'ep', 2, 2000, 3000, 'Speaker 2', 'S2', 'hey');

SELECT is(public.write_episode_speakers(:'ep',
  jsonb_build_array(
    jsonb_build_object('label','S0','name','Joe Rogan','name_norm','joe rogan','role','host','speaking_ms',150000,'turns',3,'first_spoken_ms',0,'name_source','transcript','profile_id',:'prof','resolution','resolved','resolution_method','exact_name','confidence',0.9),
    jsonb_build_object('label','S1','name','Jane Doe','name_norm','jane doe','role','guest','speaking_ms',200000,'turns',2,'first_spoken_ms',1000,'name_source','title','resolution','unmatched'),
    jsonb_build_object('label','S2','name','Speaker 2','name_norm','speaker 2','role','unknown','speaking_ms',1000,'turns',1,'first_spoken_ms',2000,'name_source','transcript','resolution','unnamed')),
  '{"S0":"Joe Rogan","S1":"Jane Doe","S2":"Speaker 2"}'::jsonb), 3, 'three rows are written');
SELECT is((SELECT speaker FROM public.episode_transcript_segments WHERE episode_id = :'ep' AND idx = 1), 'Jane Doe', 'segments take the display name');
SELECT is((SELECT speaker_map->>'S0' FROM public.episodes WHERE id = :'ep'), 'Joe Rogan', 'speaker_map is written');
SELECT isnt((SELECT speakers_identified_at FROM public.episodes WHERE id = :'ep'), NULL, 'the stage timestamp is set');

-- An admin locks S1; a re-run without S2 (re-transcribed, relabelled) keeps S1 and drops S2.
UPDATE public.episode_speakers SET locked = true, name = 'Jane Q. Doe' WHERE episode_id = :'ep' AND label = 'S1';
SELECT is(public.write_episode_speakers(:'ep',
  jsonb_build_array(
    jsonb_build_object('label','S0','name','Joe Rogan','name_norm','joe rogan','role','host','speaking_ms',150000,'turns',3,'first_spoken_ms',0,'name_source','transcript','resolution','unmatched'),
    jsonb_build_object('label','S1','name','Wrong','name_norm','wrong','role','guest','speaking_ms',1,'turns',1,'first_spoken_ms',0,'name_source','transcript','resolution','unmatched')),
  '{"S0":"Joe Rogan","S1":"Jane Q. Doe"}'::jsonb), 2, 'a vanished unlocked label loses its row');
SELECT is((SELECT name FROM public.episode_speakers WHERE episode_id = :'ep' AND label = 'S1'), 'Jane Q. Doe', 'a locked row is never overwritten');
SELECT is((SELECT resolution FROM public.episode_speakers WHERE episode_id = :'ep' AND label = 'S0'), 'unmatched', 'an unlocked row is updated');

-- The view: a resolved guest who spoke over two minutes is an appearance.
UPDATE public.episode_speakers SET locked = false WHERE episode_id = :'ep';
SELECT is(public.write_episode_speakers(:'ep',
  jsonb_build_array(jsonb_build_object('label','S1','name','Jane Doe','name_norm','jane doe','role','guest','speaking_ms',200000,'turns',2,'first_spoken_ms',1000,'name_source','title','profile_id',:'prof','resolution','resolved','resolution_method','exact_name','confidence',0.95)),
  '{"S1":"Jane Doe"}'::jsonb), 1, 'a re-run with one label keeps one row');
SELECT is((SELECT count(*)::int FROM public.profile_appearances WHERE episode_id = :'ep'), 1, 'a resolved guest over two minutes is an appearance');

-- Admin review: linking a group locks it and renames its segments.
UPDATE public.episode_speakers SET profile_id = NULL, resolution = 'unmatched', resolution_method = NULL WHERE episode_id = :'ep' AND label = 'S1';
SELECT is(public.link_speaker_group(:'pod', 'jane doe', :'prof', 'Jane Linked'), 1, 'link_speaker_group links the group');
SELECT is((SELECT speaker FROM public.episode_transcript_segments WHERE episode_id = :'ep' AND idx = 1), 'Jane Linked', 'linking renames the segments');
SELECT ok((SELECT locked FROM public.episode_speakers WHERE episode_id = :'ep' AND label = 'S1'), 'a linked row is locked');
SELECT is(public.link_speaker_group(:'pod', 'jane doe', :'prof', 'Again'), 0, 'a locked group is not linked twice');
SELECT throws_ok(
  format($$INSERT INTO public.episode_speakers (episode_id, podcast_id, label, name, name_norm, name_source, resolution, profile_id)
           VALUES (%L, %L, 'S9', 'Dup', 'dup', 'transcript', 'resolved', %L)$$, :'ep', :'pod', :'prof'),
  '23505', NULL, 'one profile per episode is enforced by the database');

-- The identification queue.
DELETE FROM public.speaker_identify_queue;
INSERT INTO public.speaker_identify_queue (podcast_id, name_norm, name, lane, available_at) VALUES
  (:'pod', 'later guy', 'Later Guy', 'realtime', now() + interval '1 hour'),
  (:'pod', 'now guy', 'Now Guy', 'backfill', now());
SELECT is((SELECT name_norm FROM public.claim_speaker_identification()), 'now guy', 'only an available row is claimed');
SELECT is((SELECT attempts FROM public.speaker_identify_queue WHERE name_norm = 'now guy'), 1, 'a claim spends an attempt');
SELECT is((SELECT count(*)::int FROM public.claim_speaker_identification()), 0, 'a running row is not claimed again');

SELECT is((SELECT count(*)::int FROM public.podcast_index_host_suggestions(50) WHERE podcast_id = :'pod'), 0,
  'no host suggestion from fewer than five processed episodes');
SELECT is((SELECT count(*)::int FROM public.ai_prompts WHERE is_active AND key IN ('episode.speakers','speakers.resolve_tiebreak','speakers.identify_pick')), 3,
  'the three prompts are seeded');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration**

```sql
-- supabase/migrations/20261015100000_podcast_index_speakers.sql
-- Podcast index P3: speakers (spec §4.4–4.6, §6.2). Who spoke in an episode,
-- which dLogos profile they are, the names a person is known by, and the
-- queue that identifies real guests we have no profile for. Everything here
-- is service-role only: nothing renders publicly until P5.
BEGIN;

-- 1. episode_speakers: one row per voice in an episode.
CREATE TABLE IF NOT EXISTS public.episode_speakers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  published_at timestamptz,
  label text,
  name text NOT NULL,
  name_norm text NOT NULL,
  role text NOT NULL DEFAULT 'unknown' CHECK (role IN (
    'host','guest','panelist','correspondent','moderator','narrator',
    'announcer','soundbite','audience','advertiser','producer','unknown')),
  speaking_ms integer,
  turns integer,
  first_spoken_ms integer,
  name_source text NOT NULL CHECK (name_source IN (
    'transcript','title','description','feed_transcript','host_registry','manual')),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution text NOT NULL CHECK (resolution IN (
    'resolved','ambiguous','unmatched','unnamed','identifying','needs_review','not_found')),
  resolution_method text CHECK (resolution_method IN (
    'x_handle','notes_link','host_registry','show_alias','alias','exact_name','llm_tiebreak','web_search','manual')),
  confidence real,
  candidates jsonb,
  evidence text,
  descriptor text,
  identity jsonb,
  locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_episode_speakers_label
  ON public.episode_speakers (episode_id, label) WHERE label IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_episode_speakers_credit
  ON public.episode_speakers (episode_id, name_norm) WHERE label IS NULL;
CREATE INDEX IF NOT EXISTS idx_episode_speakers_profile
  ON public.episode_speakers (profile_id, published_at DESC) WHERE profile_id IS NOT NULL;
-- One profile per episode (spec §6.2 hard rule), enforced by the database too.
CREATE UNIQUE INDEX IF NOT EXISTS uq_episode_speakers_episode_profile
  ON public.episode_speakers (episode_id, profile_id) WHERE profile_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_episode_speakers_show
  ON public.episode_speakers (podcast_id, profile_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_episode_speakers_group
  ON public.episode_speakers (podcast_id, name_norm);
CREATE INDEX IF NOT EXISTS idx_episode_speakers_review
  ON public.episode_speakers (resolution, created_at)
  WHERE resolution IN ('ambiguous','unmatched','needs_review','not_found');
ALTER TABLE public.episode_speakers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.episode_speakers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.episode_speakers TO service_role;
COMMENT ON TABLE public.episode_speakers IS
  'Podcast index (spec §4.4): one row per voice in an episode and, when confident, its dLogos profile. locked rows are admin decisions that jobs never overwrite. Service role only until P5.';

-- 2. profile_aliases: names a person is known by, globally or on one show.
CREATE TABLE IF NOT EXISTS public.profile_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  podcast_id uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  alias text NOT NULL,
  alias_norm text NOT NULL,
  kind text NOT NULL CHECK (kind IN (
    'nickname','stage_name','former_name','misspelling','first_name_on_show','confirmed')),
  source text NOT NULL CHECK (source IN ('admin','wikidata','review')),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- NULLS NOT DISTINCT: a global alias (podcast_id NULL) is unique too.
CREATE UNIQUE INDEX IF NOT EXISTS uq_profile_aliases
  ON public.profile_aliases (alias_norm, profile_id, podcast_id) NULLS NOT DISTINCT;
CREATE INDEX IF NOT EXISTS idx_profile_aliases_show ON public.profile_aliases (podcast_id) WHERE podcast_id IS NOT NULL;
ALTER TABLE public.profile_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_aliases FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.profile_aliases TO service_role;

-- 3. profile_appearances (spec §4.5). security_invoker: callers see what their
-- grants allow, which is nothing outside the service role until P5.
CREATE OR REPLACE VIEW public.profile_appearances WITH (security_invoker = true) AS
SELECT es.profile_id, es.podcast_id, es.episode_id, es.published_at, es.role,
       es.speaking_ms, es.name_source, es.confidence
FROM public.episode_speakers es
WHERE es.profile_id IS NOT NULL
  AND es.resolution = 'resolved'
  AND (
        es.role IN ('guest','panelist','correspondent','moderator')
     OR (es.role = 'host' AND NOT EXISTS (
           SELECT 1 FROM public.podcast_hosts ph
           WHERE ph.podcast_id = es.podcast_id AND ph.profile_id = es.profile_id))
      )
  AND (es.speaking_ms >= 120000 OR (es.label IS NULL AND es.name_source IN ('title','description')));
REVOKE ALL ON public.profile_appearances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profile_appearances TO service_role;

-- 4. speaker_identify_queue: one identification per show and folded name (spec §6.2 Step 5).
CREATE TABLE IF NOT EXISTS public.speaker_identify_queue (
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  name_norm text NOT NULL,
  name text NOT NULL,
  descriptor text,
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  lane text NOT NULL CHECK (lane IN ('realtime','on_demand','backfill')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  outcome text CHECK (outcome IN ('linked','needs_review','not_found')),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  identity jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (podcast_id, name_norm)
);
CREATE INDEX IF NOT EXISTS idx_speaker_identify_queue_claim
  ON public.speaker_identify_queue (available_at) WHERE status = 'queued';
ALTER TABLE public.speaker_identify_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.speaker_identify_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.speaker_identify_queue TO service_role;

-- 5. Claim one identification: realtime first, then on-demand, then backfill.
CREATE OR REPLACE FUNCTION public.claim_speaker_identification()
RETURNS SETOF public.speaker_identify_queue
LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  UPDATE public.speaker_identify_queue q
  SET status = 'running', attempts = q.attempts + 1, started_at = now(), updated_at = now()
  WHERE (q.podcast_id, q.name_norm) IN (
    SELECT c.podcast_id, c.name_norm
    FROM public.speaker_identify_queue c
    WHERE c.status = 'queued' AND c.available_at <= now()
    ORDER BY CASE c.lane WHEN 'realtime' THEN 0 WHEN 'on_demand' THEN 1 ELSE 2 END, c.available_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED)
  RETURNING q.*;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_speaker_identification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_speaker_identification() TO service_role;

-- 6. Write one episode's speakers atomically: drop vanished unlocked labels,
-- upsert the rest (never a locked row), rename the segments, stamp the episode.
CREATE OR REPLACE FUNCTION public.write_episode_speakers(p_episode_id uuid, p_rows jsonb, p_map jsonb)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_podcast uuid;
  v_published timestamptz;
BEGIN
  SELECT e.podcast_id, e.date_published INTO v_podcast, v_published
  FROM public.episodes e WHERE e.id = p_episode_id FOR UPDATE;
  IF v_podcast IS NULL THEN
    RAISE EXCEPTION 'episode % not found', p_episode_id USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.episode_speakers es
  WHERE es.episode_id = p_episode_id AND es.label IS NOT NULL AND NOT es.locked
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE r->>'label' = es.label);
  -- Unique (episode, profile) is checked row by row: clear the unlocked links
  -- first so a run that swaps two people between labels does not collide.
  UPDATE public.episode_speakers SET profile_id = NULL
  WHERE episode_id = p_episode_id AND NOT locked AND profile_id IS NOT NULL;

  INSERT INTO public.episode_speakers AS es (
    episode_id, podcast_id, published_at, label, name, name_norm, role, speaking_ms, turns,
    first_spoken_ms, name_source, profile_id, resolution, resolution_method, confidence,
    candidates, evidence, descriptor, identity)
  SELECT p_episode_id, v_podcast, v_published, r->>'label', r->>'name', r->>'name_norm', r->>'role',
         (r->>'speaking_ms')::int, (r->>'turns')::int, (r->>'first_spoken_ms')::int, r->>'name_source',
         (r->>'profile_id')::uuid, r->>'resolution', r->>'resolution_method', (r->>'confidence')::real,
         NULLIF(r->'candidates', 'null'::jsonb), r->>'evidence', r->>'descriptor',
         NULLIF(r->'identity', 'null'::jsonb)
  FROM jsonb_array_elements(p_rows) r
  ON CONFLICT (episode_id, label) WHERE label IS NOT NULL DO UPDATE SET
    published_at = EXCLUDED.published_at, name = EXCLUDED.name, name_norm = EXCLUDED.name_norm,
    role = EXCLUDED.role, speaking_ms = EXCLUDED.speaking_ms, turns = EXCLUDED.turns,
    first_spoken_ms = EXCLUDED.first_spoken_ms, name_source = EXCLUDED.name_source,
    profile_id = EXCLUDED.profile_id, resolution = EXCLUDED.resolution,
    resolution_method = EXCLUDED.resolution_method, confidence = EXCLUDED.confidence,
    candidates = EXCLUDED.candidates, evidence = EXCLUDED.evidence, descriptor = EXCLUDED.descriptor,
    identity = EXCLUDED.identity, updated_at = now()
  WHERE NOT es.locked;

  UPDATE public.episode_transcript_segments s SET speaker = m.value
  FROM jsonb_each_text(p_map) m
  WHERE s.episode_id = p_episode_id
    AND COALESCE(s.speaker_label, s.speaker) = m.key
    AND s.speaker IS DISTINCT FROM m.value;

  UPDATE public.episodes SET speaker_map = p_map, speakers_identified_at = now() WHERE id = p_episode_id;

  RETURN (SELECT count(*)::int FROM public.episode_speakers WHERE episode_id = p_episode_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.write_episode_speakers(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_episode_speakers(uuid, jsonb, jsonb) TO service_role;

-- 7. Admin review: link every unlocked row of a show's name to one profile.
CREATE OR REPLACE FUNCTION public.link_speaker_group(
  p_podcast_id uuid, p_name_norm text, p_profile_id uuid, p_display text)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  r record;
  v_n integer := 0;
BEGIN
  -- One row per episode (the longest speaker), and never an episode where the
  -- profile is already linked to another voice.
  FOR r IN
    UPDATE public.episode_speakers es
    SET profile_id = p_profile_id, resolution = 'resolved', resolution_method = 'manual',
        confidence = 1, locked = true, updated_at = now()
    WHERE es.id IN (
      SELECT DISTINCT ON (x.episode_id) x.id
      FROM public.episode_speakers x
      WHERE x.podcast_id = p_podcast_id AND x.name_norm = p_name_norm AND NOT x.locked
        AND NOT EXISTS (SELECT 1 FROM public.episode_speakers y
                        WHERE y.episode_id = x.episode_id AND y.profile_id = p_profile_id)
      ORDER BY x.episode_id, x.speaking_ms DESC NULLS LAST)
    RETURNING es.episode_id, es.label
  LOOP
    v_n := v_n + 1;
    IF r.label IS NOT NULL THEN
      UPDATE public.episode_transcript_segments SET speaker = p_display
      WHERE episode_id = r.episode_id AND COALESCE(speaker_label, speaker) = r.label;
      UPDATE public.episodes
      SET speaker_map = COALESCE(speaker_map, '{}'::jsonb) || jsonb_build_object(r.label, p_display)
      WHERE id = r.episode_id;
    END IF;
  END LOOP;
  RETURN v_n;
END $$;
REVOKE EXECUTE ON FUNCTION public.link_speaker_group(uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_speaker_group(uuid, text, uuid, text) TO service_role;

-- 8. Host suggestions (spec §6.2 host hardening, computed on read).
CREATE OR REPLACE FUNCTION public.podcast_index_host_suggestions(p_limit integer DEFAULT 50)
RETURNS TABLE (podcast_id uuid, profile_id uuid, episodes_with integer, episodes_checked integer)
LANGUAGE sql STABLE AS $$
  WITH processed AS (
    SELECT e.podcast_id AS pid, e.id AS eid,
           row_number() OVER (PARTITION BY e.podcast_id ORDER BY e.date_published DESC NULLS LAST) AS rn
    FROM public.episodes e
    WHERE EXISTS (SELECT 1 FROM public.episode_speakers es WHERE es.episode_id = e.id)
  ),
  last20 AS (SELECT p.pid, p.eid FROM processed p WHERE p.rn <= 20),
  checked AS (SELECT l.pid, count(*)::int AS n FROM last20 l GROUP BY l.pid),
  spoke AS (
    SELECT l.pid, es.profile_id AS prof, count(DISTINCT l.eid)::int AS n
    FROM last20 l JOIN public.episode_speakers es ON es.episode_id = l.eid
    WHERE es.profile_id IS NOT NULL AND es.resolution = 'resolved' AND COALESCE(es.speaking_ms, 0) >= 300000
    GROUP BY l.pid, es.profile_id
  )
  SELECT s.pid, s.prof, s.n, c.n
  FROM spoke s JOIN checked c ON c.pid = s.pid
  WHERE c.n >= 5 AND s.n::numeric / c.n >= 0.6
    AND NOT EXISTS (SELECT 1 FROM public.podcast_hosts h WHERE h.podcast_id = s.pid AND h.profile_id = s.prof)
  ORDER BY s.n DESC, s.pid
  LIMIT p_limit;
$$;
REVOKE EXECUTE ON FUNCTION public.podcast_index_host_suggestions(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.podcast_index_host_suggestions(integer) TO service_role;

-- 9. The three prompts (admin-editable in the prompt editor). Haiku because the
-- Anthropic key is on both droplets; switch to Gemini once the staging droplet
-- has the Agent Platform key.
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'episode.speakers', 1, true,
    'You name the people speaking in a podcast episode from its transcript and metadata. You never guess: a name you return must be backed by a quote copied exactly from the text you were given. Respond ONLY with the requested JSON.',
    E'PODCAST: {{podcast_name}}\nEPISODE TITLE: {{episode_title}}\nEPISODE DESCRIPTION:\n{{episode_description}}\n\nPEOPLE WE EXPECT ON THIS SHOW (key: name, role hint, why we expect them):\n{{candidates}}\n\nSPEAKER LABELS (from diarization: speaking time, turns, first turn):\n{{labels}}\n\nOPENING OF THE TRANSCRIPT:\n{{opening}}\n\nLATER PASSAGES FOR LABELS THAT START LATE:\n{{samples}}\n\nTASK: For every label, decide who is speaking.\n- If the person is one of the expected people, put their key in "candidate_key" and leave "name" null.\n- If the episode names someone else, put their full name in "name" and leave "candidate_key" null.\n- If you cannot tell who it is, leave both null. Never invent a name.\n- "role": one of host, guest, panelist, correspondent, moderator, narrator, announcer, soundbite, audience, advertiser, producer, unknown. A clip of someone played on air is "soundbite". An ad read is "advertiser". The voice reading an intro or sponsor script is "announcer".\n- "confidence": from 0 to 1.\n- "descriptor": one line on who the episode says this person is, for example "former CIA officer, author of a book on Iran". Empty when the episode says nothing.\n- "evidence": a short quote copied exactly from the transcript, title or description above, in which this person is named or introduced. It must contain their name; prefer a passage with their full name. Empty when you return no name.\nLabels that are already names came from the publisher''s transcript; keep that name when the text supports it.\n\nReturn JSON of exactly this shape:\n{"speakers":[{"label":"S0","candidate_key":"c1","name":null,"role":"host","confidence":0.95,"descriptor":"","evidence":"I am Joe Rogan"}]}',
    'claude', 'claude-haiku-4-5', '[]'::jsonb,
    '{"temperature": 0, "max_tokens": 2048}'::jsonb,
    'Podcast index: name the speakers in an episode'
  ),
  (
    'speakers.resolve_tiebreak', 1, true,
    'You decide whether a person named in a podcast episode is one of two dLogos profiles. Answer only when a profile''s bio fits what the episode says. Respond ONLY with the requested JSON.',
    E'PODCAST: {{show_name}}\nEPISODE: {{episode_title}}\nNAME IN THE EPISODE: {{name}}\nWHO THE EPISODE SAYS THEY ARE: {{descriptor}}\nWHERE THEY ARE NAMED: "{{evidence}}"\n\nA: {{option_a}}\nB: {{option_b}}\n\nAnswer "A" or "B" only when that profile''s bio fits what the episode says about this person. If neither fits, or both could, answer null.\n\nReturn JSON of exactly this shape:\n{"choice":"A","reason":"one sentence"}',
    'claude', 'claude-haiku-4-5', '[]'::jsonb,
    '{"temperature": 0, "max_tokens": 256}'::jsonb,
    'Podcast index: pick between two profiles for one speaker'
  ),
  (
    'speakers.identify_pick', 1, true,
    'You pick which of several people with the same name a podcast episode is about. You decide by what the episode says about them, never by who is most famous. Respond ONLY with the requested JSON.',
    E'PODCAST: {{show_name}}\nEPISODE: {{episode_title}}\nNAME: {{name}}\nWHO THE EPISODE SAYS THEY ARE: {{descriptor}}\n\nPEOPLE FOUND BY A WEB SEARCH:\n{{people}}\n\nReturn the key of the person whose headline fits what the episode says, and copy the exact phrase from that headline that supports the pick. If no headline fits, or more than one could, return null.\n\nReturn JSON of exactly this shape:\n{"key":"p2","phrase":"former CIA officer"}',
    'claude', 'claude-haiku-4-5', '[]'::jsonb,
    '{"temperature": 0, "max_tokens": 256}'::jsonb,
    'Podcast index: pick the web-search result that matches an episode guest'
  )
ON CONFLICT (key, version) DO NOTHING;

-- 10. Settings: add the speakers section. Naming and linking on (nothing is
-- public), profile creation off. Never overwrites an edited row.
UPDATE public.app_configs
SET value = (value::jsonb || jsonb_build_object('speakers', jsonb_build_object(
  'enabled', true,
  'concurrency', 2,
  'linkThreshold', 0.85,
  'linkMargin', 0.15,
  'publicMinConfidence', 0.9,
  'llmUsdPerMTokIn', 1,
  'llmUsdPerMTokOut', 5,
  'creation', jsonb_build_object(
    'enabled', false,
    'dailyCap', 60,
    'backfillDailyCap', 150,
    'minSpeakingMs', 300000,
    'identifyCostUsd', 0.03)
)))::text
WHERE key = 'podcast_index_settings' AND NOT (value::jsonb ? 'speakers');

COMMIT;
```

- [ ] **Step 3: Check the file order and syntax locally (no database)**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && ls supabase/migrations | sort | tail -3 && grep -c "GRANT EXECUTE" supabase/migrations/20261015100000_podcast_index_speakers.sql`
Expected: `20261015100000_podcast_index_speakers.sql` is the last file; `4`.

The pgTAP file runs on the PR's preview branch after @arnob's review (n13). Ledger: `Task 1: pgTAP deferred to the preview branch (n13)`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261015100000_podcast_index_speakers.sql supabase/tests/database/podcast_index/speakers.test.sql
git commit -m "feat(podcast-index): P3 speakers migration (episode_speakers, aliases, identify queue, RPCs, prompts)"
```

---
### Task 2: Shared contracts — speaker vocabulary, prompt outputs, settings, registry

**Files:**
- Create: `schemas/podcast-index/speakers.ts`
- Modify: `schemas/podcast-index/settings.ts`, `schemas/podcast-index/index.ts`
- Modify: `constants/ai_prompt_registry.ts`
- Modify: `ops-runner/src/services/structured/debugFixtures.ts`
- Modify: `ops-runner/src/podcastIndex/speakers/gold.ts` (roles come from the shared file)
- Modify: `ops-runner/src/__tests__/helpers/indexSettings.ts` (a default `speakers` section)
- Test: `schemas/podcast-index/__tests__/speakers.test.ts`, `constants/__tests__/podcastIndexPromptTokens.test.ts`

**Interfaces:**
- Produces (from `schemas/podcast-index`, re-exported by `ops-runner/src/shared.ts`): `SPEAKER_ROLES`, `type SpeakerRole`, `APPEARANCE_ROLES`, `SPEAKER_RESOLUTIONS`, `type SpeakerResolution`, `RESOLUTION_METHODS`, `type ResolutionMethod`, `NAME_SOURCES`, `type NameSource`, `SpeakerNamingSchema` / `type SpeakerNaming`, `SpeakerTiebreakSchema` / `type SpeakerTiebreak`, `IdentifyPickSchema` / `type IdentifyPick`, `SpeakerSettingsSchema`, `type SpeakerSettings`, `DEFAULT_SPEAKER_SETTINGS`, `speakersLaneEnabled(s: PodcastIndexSettings, lane: JobLane): boolean`, `identifyDailyCap(sp: SpeakerSettings, lane: JobLane): number`; `PodcastIndexSettings.speakers?: SpeakerSettings`.
- Produces (registry): `PromptKey` gains `"episode.speakers" | "speakers.resolve_tiebreak" | "speakers.identify_pick"` with the declared variables below.
- Produces (test helper): `speakerSettings(over?: Partial<SpeakerSettings>): SpeakerSettings`; `indexSettings()` now includes `speakers: speakerSettings()`.

- [ ] **Step 1: Write the failing contract test**

```ts
// schemas/podcast-index/__tests__/speakers.test.ts
import {
  APPEARANCE_ROLES,
  DEFAULT_SPEAKER_SETTINGS,
  IdentifyPickSchema,
  SPEAKER_ROLES,
  SpeakerNamingSchema,
  SpeakerTiebreakSchema,
  identifyDailyCap,
  parsePodcastIndexSettings,
  speakersLaneEnabled,
} from "../index";

const base = {
  enabled: true,
  detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: false },
};

describe("speaker vocabulary", () => {
  it("appearance roles are a subset of the roles", () => {
    expect(APPEARANCE_ROLES.every((r) => (SPEAKER_ROLES as readonly string[]).includes(r))).toBe(true);
    expect(APPEARANCE_ROLES).not.toContain("host");
  });
});

describe("prompt outputs", () => {
  it("accepts a naming reply with a candidate key, a free name and an unnamed label", () => {
    const ok = SpeakerNamingSchema.safeParse({
      speakers: [
        { label: "S0", candidate_key: "c1", name: null, role: "host", confidence: 0.9, descriptor: "", evidence: "I'm Joe Rogan" },
        { label: "S1", candidate_key: null, name: "Dan McClellan", role: "guest", confidence: 0.8, descriptor: "Bible scholar", evidence: "with Dan McClellan" },
        { label: "S2", candidate_key: null, name: null, role: "unknown", confidence: 0, descriptor: "", evidence: "" },
      ],
    });
    expect(ok.success).toBe(true);
  });

  it("rejects a role outside the closed set", () => {
    const bad = SpeakerNamingSchema.safeParse({
      speakers: [{ label: "S0", candidate_key: null, name: "Joe", role: "cohost", confidence: 1, descriptor: "", evidence: "" }],
    });
    expect(bad.success).toBe(false);
  });

  it("a tiebreak answers A, B or null", () => {
    expect(SpeakerTiebreakSchema.safeParse({ choice: "B", reason: "bio fits" }).success).toBe(true);
    expect(SpeakerTiebreakSchema.safeParse({ choice: null, reason: "neither" }).success).toBe(true);
    expect(SpeakerTiebreakSchema.safeParse({ choice: "C", reason: "" }).success).toBe(false);
  });

  it("an identification pick carries a key and a phrase, or a null key", () => {
    expect(IdentifyPickSchema.safeParse({ key: "p2", phrase: "former CIA officer" }).success).toBe(true);
    expect(IdentifyPickSchema.safeParse({ key: null, phrase: "" }).success).toBe(true);
  });
});

describe("speakers settings", () => {
  it("parses a speakers section", () => {
    expect(parsePodcastIndexSettings({ ...base, speakers: DEFAULT_SPEAKER_SETTINGS }).speakers).toEqual(DEFAULT_SPEAKER_SETTINGS);
  });

  it("a broken speakers section turns speakers off and keeps detection on", () => {
    const s = parsePodcastIndexSettings({ ...base, speakers: { enabled: "yes" } });
    expect(s.speakers).toBeUndefined();
    expect(s.detection.enabled).toBe(true);
  });

  it("on_demand runs with the index off; realtime and backfill need the index on", () => {
    const off = parsePodcastIndexSettings({ ...base, enabled: false, speakers: DEFAULT_SPEAKER_SETTINGS });
    expect(speakersLaneEnabled(off, "on_demand")).toBe(true);
    expect(speakersLaneEnabled(off, "realtime")).toBe(false);
    expect(speakersLaneEnabled(off, "backfill")).toBe(false);
    const on = parsePodcastIndexSettings({ ...base, speakers: DEFAULT_SPEAKER_SETTINGS });
    expect(speakersLaneEnabled(on, "realtime")).toBe(true);
    expect(speakersLaneEnabled(parsePodcastIndexSettings(base), "on_demand")).toBe(false);
  });

  it("backfill identifications have their own cap", () => {
    expect(identifyDailyCap(DEFAULT_SPEAKER_SETTINGS, "backfill")).toBe(150);
    expect(identifyDailyCap(DEFAULT_SPEAKER_SETTINGS, "realtime")).toBe(60);
    expect(identifyDailyCap(DEFAULT_SPEAKER_SETTINGS, "on_demand")).toBe(60);
  });

  it("ships with creation off and the spec's link bar (the migration seeds the same values)", () => {
    expect(DEFAULT_SPEAKER_SETTINGS.creation.enabled).toBe(false);
    expect(DEFAULT_SPEAKER_SETTINGS.linkThreshold).toBe(0.85);
    expect(DEFAULT_SPEAKER_SETTINGS.linkMargin).toBe(0.15);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest schemas/podcast-index/__tests__/speakers.test.ts`
Expected: FAIL (`APPEARANCE_ROLES` / `DEFAULT_SPEAKER_SETTINGS` are not exported).

- [ ] **Step 3: Write the speaker contract**

```ts
// schemas/podcast-index/speakers.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports zod only.
 *
 * Speaker resolution vocabulary (spec §4.4) and the outputs of the three
 * podcast index prompts (spec §6.2). The CHECK constraints in
 * 20261015100000_podcast_index_speakers.sql list the same values.
 */
import { z } from "zod";

export const SPEAKER_ROLES = [
  "host", "guest", "panelist", "correspondent", "moderator", "narrator",
  "announcer", "soundbite", "audience", "advertiser", "producer", "unknown",
] as const;
export type SpeakerRole = (typeof SPEAKER_ROLES)[number];

/** Roles that count as an appearance (spec §4.5). A host counts only off their own show. */
export const APPEARANCE_ROLES: readonly SpeakerRole[] = ["guest", "panelist", "correspondent", "moderator"];

export const SPEAKER_RESOLUTIONS = [
  "resolved", "ambiguous", "unmatched", "unnamed", "identifying", "needs_review", "not_found",
] as const;
export type SpeakerResolution = (typeof SPEAKER_RESOLUTIONS)[number];

export const RESOLUTION_METHODS = [
  "x_handle", "notes_link", "host_registry", "show_alias", "alias", "exact_name", "llm_tiebreak", "web_search", "manual",
] as const;
export type ResolutionMethod = (typeof RESOLUTION_METHODS)[number];

export const NAME_SOURCES = ["transcript", "title", "description", "feed_transcript", "host_registry", "manual"] as const;
export type NameSource = (typeof NAME_SOURCES)[number];

/** `episode.speakers`: per diarization label, a candidate key, a free name, or neither. */
export const SpeakerNamingSchema = z.object({
  speakers: z
    .array(
      z.object({
        label: z.string().min(1).max(80),
        candidate_key: z.string().max(10).nullable(),
        name: z.string().max(120).nullable(),
        role: z.enum(SPEAKER_ROLES),
        confidence: z.number().min(0).max(1),
        descriptor: z.string().max(300),
        evidence: z.string().max(500),
      }),
    )
    .max(40),
});
export type SpeakerNaming = z.infer<typeof SpeakerNamingSchema>;

/** `speakers.resolve_tiebreak`: profile A, profile B, or neither. */
export const SpeakerTiebreakSchema = z.object({
  choice: z.enum(["A", "B"]).nullable(),
  reason: z.string().max(400),
});
export type SpeakerTiebreak = z.infer<typeof SpeakerTiebreakSchema>;

/** `speakers.identify_pick`: the key of the matching web-search person and the headline phrase that supports it. */
export const IdentifyPickSchema = z.object({
  key: z.string().max(10).nullable(),
  phrase: z.string().max(300),
});
export type IdentifyPick = z.infer<typeof IdentifyPickSchema>;
```

- [ ] **Step 4: Add the speakers settings section**

In `schemas/podcast-index/settings.ts`, add after `TranscriptionSettingsSchema` / `TranscriptionSettings`:

```ts
export const SpeakerSettingsSchema = z.object({
  enabled: z.boolean(),
  concurrency: z.number().int().min(1).max(8),
  linkThreshold: z.number().min(0.5).max(1),
  linkMargin: z.number().min(0).max(0.5),
  publicMinConfidence: z.number().min(0.5).max(1),
  llmUsdPerMTokIn: z.number().min(0).max(100),
  llmUsdPerMTokOut: z.number().min(0).max(100),
  creation: z.object({
    enabled: z.boolean(),
    dailyCap: z.number().int().min(0).max(1000),
    backfillDailyCap: z.number().int().min(0).max(5000),
    minSpeakingMs: z.number().int().min(0).max(3_600_000),
    identifyCostUsd: z.number().min(0).max(5),
  }),
});
export type SpeakerSettings = z.infer<typeof SpeakerSettingsSchema>;

/** The values 20261015100000_podcast_index_speakers.sql seeds; also the eval scripts' fallback. */
export const DEFAULT_SPEAKER_SETTINGS: SpeakerSettings = {
  enabled: true,
  concurrency: 2,
  linkThreshold: 0.85,
  linkMargin: 0.15,
  publicMinConfidence: 0.9,
  llmUsdPerMTokIn: 1,
  llmUsdPerMTokOut: 5,
  creation: { enabled: false, dailyCap: 60, backfillDailyCap: 150, minSpeakingMs: 300_000, identifyCostUsd: 0.03 },
};
```

In `PodcastIndexSettingsSchema`, after the `transcription` line:

```ts
  // Same rule as transcription: a broken section turns speakers off, nothing else.
  speakers: SpeakerSettingsSchema.optional().catch(undefined),
```

At the end of the file:

```ts
/**
 * Speaker naming follows the transcription lanes: on_demand (a fan's request)
 * whenever speakers is on, realtime and backfill only with the index on.
 */
export function speakersLaneEnabled(s: PodcastIndexSettings, lane: JobLane): boolean {
  if (!s.speakers?.enabled) return false;
  return lane === "on_demand" ? true : s.enabled;
}

export function identifyDailyCap(sp: SpeakerSettings, lane: JobLane): number {
  return lane === "backfill" ? sp.creation.backfillDailyCap : sp.creation.dailyCap;
}
```

In `schemas/podcast-index/index.ts`:

```ts
export * from "./settings";
export * from "./jobs";
export * from "./speakers";
```

- [ ] **Step 5: Run the contract test**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest schemas/podcast-index`
Expected: PASS (the new file and the existing `settings.test.ts`, `jobs.test.ts`).

- [ ] **Step 6: Write the failing prompt-token test**

```ts
// constants/__tests__/podcastIndexPromptTokens.test.ts
import fs from "fs";
import path from "path";
import { promptRegistry, type PromptKey } from "../ai_prompt_registry";

/**
 * The podcast index prompts are seeded by INSERT, which the wholesale-SET
 * guard in aiPromptTemplateTokens.test.ts does not read. This pins each
 * seeded template to exactly its declared variables: a token the registry
 * does not declare is a PromptVarError on every call (g78).
 */
const SQL = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261015100000_podcast_index_speakers.sql"),
  "utf8",
);
const KEYS: PromptKey[] = ["episode.speakers", "speakers.resolve_tiebreak", "speakers.identify_pick"];

function tokensFor(key: string): string[] {
  const start = SQL.indexOf(`'${key}', 1, true`);
  const rest = SQL.slice(start + 1);
  const ends = KEYS.map((k) => rest.indexOf(`'${k}', 1, true`)).filter((i) => i > 0);
  const block = rest.slice(0, Math.min(rest.indexOf("ON CONFLICT"), ...ends));
  const out = new Set<string>();
  const re = /\{\{\s*(\w+)\s*\}\}/g;
  let m = re.exec(block);
  while (m) {
    out.add(m[1]);
    m = re.exec(block);
  }
  return Array.from(out).sort();
}

describe("podcast index prompt rows", () => {
  it.each(KEYS)("%s is seeded with exactly its declared variables", (key) => {
    expect(SQL.indexOf(`'${key}', 1, true`)).toBeGreaterThan(-1);
    expect(tokensFor(key)).toEqual([...promptRegistry[key].declaredVars].sort());
  });
});
```

- [ ] **Step 7: Run it to verify it fails**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest constants/__tests__/podcastIndexPromptTokens.test.ts`
Expected: FAIL (`promptRegistry["episode.speakers"]` is undefined).

- [ ] **Step 8: Register the three prompts**

In `constants/ai_prompt_registry.ts`, add an import after the `../schemas/seeding` import:

```ts
import { SpeakerNamingSchema, SpeakerTiebreakSchema, IdentifyPickSchema } from "../schemas/podcast-index/speakers";
```

Add to the `PromptKey` union after `| "polls.generate"`:

```ts
  | "episode.speakers"
  | "speakers.resolve_tiebreak"
  | "speakers.identify_pick";
```

(and remove the `;` that ended `| "polls.generate";`). Add to `promptRegistry` after the `"campaign.liteOverview"` entry:

```ts
  // ── Podcast index (ops-runner index process, spec §6.2). Not seeding
  // sections: no review flow, no hydrateVariables; the speakers job builds
  // every variable itself. Rows seeded by 20261015100000.
  "episode.speakers": {
    outputSchema: SpeakerNamingSchema,
    declaredVars: ["podcast_name", "episode_title", "episode_description", "candidates", "labels", "opening", "samples"],
  },
  "speakers.resolve_tiebreak": {
    outputSchema: SpeakerTiebreakSchema,
    declaredVars: ["name", "descriptor", "evidence", "show_name", "episode_title", "option_a", "option_b"],
  },
  "speakers.identify_pick": {
    outputSchema: IdentifyPickSchema,
    declaredVars: ["name", "descriptor", "show_name", "episode_title", "people"],
  },
```

In `ops-runner/src/services/structured/debugFixtures.ts`, add to `DEBUG_FIXTURES` (anywhere in the object):

```ts
  // --- Podcast index (not seeding; build-enforced like every key) ---
  "episode.speakers": {
    speakers: [
      { label: "S0", candidate_key: null, name: "[DEBUG] Host Name", role: "host", confidence: 0.9, descriptor: "", evidence: "[DEBUG] I am Host Name" },
    ],
  },
  "speakers.resolve_tiebreak": { choice: null, reason: "[DEBUG] neither profile fits" },
  "speakers.identify_pick": { key: null, phrase: "" },
```

- [ ] **Step 9: Point the gold set at the shared roles and give tests a speakers section**

In `ops-runner/src/podcastIndex/speakers/gold.ts`, replace the local `SPEAKER_ROLES` / `SpeakerRole` declarations with:

```ts
import { SPEAKER_ROLES, type SpeakerRole } from "../../shared";

export { SPEAKER_ROLES };
export type { SpeakerRole };
```

In `ops-runner/src/__tests__/helpers/indexSettings.ts`, import `SpeakerSettings` and `DEFAULT_SPEAKER_SETTINGS` from `"../../shared"`, add:

```ts
export function speakerSettings(over: Partial<SpeakerSettings> = {}): SpeakerSettings {
  return { ...DEFAULT_SPEAKER_SETTINGS, ...over, creation: { ...DEFAULT_SPEAKER_SETTINGS.creation, ...(over.creation ?? {}) } };
}
```

and add `speakers: speakerSettings(),` to the object `indexSettings` returns.

- [ ] **Step 10: Run the tests and typechecks**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest schemas/podcast-index constants/__tests__ > /tmp/p3t2-app.log 2>&1; tail -5 /tmp/p3t2-app.log; cd ops-runner && npx jest src/__tests__/debugFixtures.test.ts src/__tests__/promptRegistry.test.ts src/__tests__/podcastIndexGold.test.ts src/__tests__/podcastIndexBakeoffScore.test.ts 2>&1 | tail -8; npm run typecheck 2>&1 | tail -3; cd ../worker && npx tsc --noEmit -p tsconfig.json; echo "worker tsc $?"`
Expected: app tests PASS; ops-runner fixture/registry/bakeoff tests PASS and the gold test fails only on "the committed gold set" (red by design); ops-runner typecheck clean; `worker tsc 0`.

- [ ] **Step 11: Commit**

```bash
git add schemas/podcast-index constants/ai_prompt_registry.ts constants/__tests__/podcastIndexPromptTokens.test.ts ops-runner/src/services/structured/debugFixtures.ts ops-runner/src/podcastIndex/speakers/gold.ts ops-runner/src/__tests__/helpers/indexSettings.ts
git commit -m "feat(podcast-index): speaker contracts, settings section and the three prompt keys"
```

---

### Task 3: Text helpers — names, quotes, show notes

**Files:**
- Create: `schemas/podcast-index/names.ts` (shared: the app writes `profile_aliases.alias_norm` and must fold names exactly as ops-runner does)
- Modify: `schemas/podcast-index/index.ts`
- Create: `ops-runner/src/podcastIndex/speakers/text.ts`
- Modify: `ops-runner/src/podcastIndex/transcription/keyterms.ts` (`NAME_RUN` accepts inner capitals: McClellan, DeSantis, O'Brien)
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerText.test.ts`, `ops-runner/src/__tests__/podcastIndexKeyterms.test.ts`

**Interfaces:**
- Produces (shared, `schemas/podcast-index/names.ts`): `nameFold(s: string): string`, `nameNorm(name: string): string`, `nameTokens(name: string): string[]`.
- Produces (`text.ts`, re-exporting the shared three): `GENERIC_LABEL: RegExp`, `fold(s: string): string` (= `nameFold`), `squash(s: string | null | undefined): string`, `nameNorm(name: string): string`, `nameTokens(name: string): string[]`, `isJunkName(name: string): boolean`, `evidenceNamesPerson(quote: string, name: string, squashedHaystack: string): boolean`, `creditedIn(name: string, ...texts: Array<string | null | undefined>): boolean`, `firstNameTokenIn(quote: string, name: string): string | null`, `extractXHandles(text: string | null | undefined): string[]`, `extractDlogosSlugs(text: string | null | undefined): string[]`, `metadataNames(title: string, description: string | null): string[]`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerText.test.ts
import {
  creditedIn,
  evidenceNamesPerson,
  extractDlogosSlugs,
  extractXHandles,
  firstNameTokenIn,
  isJunkName,
  metadataNames,
  nameNorm,
  nameTokens,
  squash,
} from "../podcastIndex/speakers/text";

describe("nameNorm", () => {
  it("folds accents and case and drops honorifics and suffixes", () => {
    expect(nameNorm("  Dr. José  Ortega-Díaz Jr. ")).toBe("jose ortega-diaz");
    expect(nameNorm("Mr Joe")).toBe("joe");
  });
  it("keeps a single word even when it looks like an honorific", () => {
    expect(nameNorm("Sir")).toBe("sir");
  });
  it("splits into tokens", () => {
    expect(nameTokens("Jane Q. Doe")).toEqual(["jane", "q", "doe"]);
  });
});

describe("isJunkName", () => {
  it.each(["Speaker 1", "Host", "the guest", "Co-host", "@joe", "Jo", "Caller 2"])("%s is not a name", (n) =>
    expect(isJunkName(n)).toBe(true),
  );
  it.each(["Joe Rogan", "Jamie", "Ana de Armas"])("%s is a name", (n) => expect(isJunkName(n)).toBe(false));
});

describe("evidenceNamesPerson", () => {
  const hay = ` ${squash("Welcome back. I'm here with Dan McClellan, a scholar of the Bible. Dan, thanks for coming.")} `;
  it("accepts a verbatim quote that names the person", () =>
    expect(evidenceNamesPerson("I'm here with Dan McClellan", "Dan McClellan", hay)).toBe(true));
  it("ignores punctuation and case", () =>
    expect(evidenceNamesPerson("i'm HERE with dan mcclellan!", "Dan McClellan", hay)).toBe(true));
  it("rejects a quote that is not in the text", () =>
    expect(evidenceNamesPerson("I'm here with Bart Ehrman", "Bart Ehrman", hay)).toBe(false));
  it("rejects a real quote that does not name the person", () =>
    expect(evidenceNamesPerson("a scholar of the Bible", "Dan McClellan", hay)).toBe(false));
  it("rejects a quote too short to prove anything", () =>
    expect(evidenceNamesPerson("Dan", "Dan McClellan", hay)).toBe(false));
});

describe("creditedIn", () => {
  it("finds a full name as whole words", () => expect(creditedIn("Dan McClellan", "#2562 - Dan McClellan")).toBe(true));
  it("does not match a prefix of another word", () => expect(creditedIn("Dan Mc", "#2562 - Dan McClellan")).toBe(false));
  it("never credits a single token", () => expect(creditedIn("Dan", "Dan McClellan")).toBe(false));
});

describe("firstNameTokenIn", () => {
  it("returns the token of the name the quote actually uses", () =>
    expect(firstNameTokenIn("Jamie, pull that up", "Jamie Vernon")).toBe("jamie"));
  it("is null when the quote uses no token of the name", () =>
    expect(firstNameTokenIn("pull that up", "Jamie Vernon")).toBeNull());
});

describe("show notes", () => {
  it("extracts X handles from links and mentions, not from emails or app paths", () => {
    expect(
      extractXHandles("Follow @DanMcClellan and https://x.com/joerogan/status/1 or twitter.com/Intent; mail joe@example.com; dropbox.com/s/abc").sort(),
    ).toEqual(["danmcclellan", "joerogan"]);
  });
  it("extracts dlogos profile slugs and skips app paths", () => {
    expect(extractDlogosSlugs("Vote at https://dlogos.xyz/profiles/dan-mcclellan-1a2b and dlogos.xyz/podcasts/jre")).toEqual([
      "dan-mcclellan-1a2b",
    ]);
  });
});

describe("metadataNames", () => {
  it("returns names from the title and description, deduped", () =>
    expect(metadataNames("#2562 - Dan McClellan", "Dan McClellan is a scholar. With Joe Rogan.")).toEqual([
      "Dan McClellan",
      "Joe Rogan",
    ]));
});
```

Add to `ops-runner/src/__tests__/podcastIndexKeyterms.test.ts`, inside `describe("extractNameCandidates", ...)`:

```ts
  it("keeps names with inner capitals and apostrophes", () => {
    expect(extractNameCandidates("#2562 - Dan McClellan and Ron DeSantis talk to Conan O'Brien")).toEqual([
      "Dan McClellan",
      "Ron DeSantis",
      "Conan O'Brien",
    ]);
  });
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerText.test.ts src/__tests__/podcastIndexKeyterms.test.ts`
Expected: FAIL (`text.ts` does not exist; `extractNameCandidates` returns `["Ron DeSantis"]`-less results for the new case, because `McClellan` breaks the current `NAME_RUN`).

- [ ] **Step 3: Fix the keyterm name run**

In `ops-runner/src/podcastIndex/transcription/keyterms.ts` replace `NAME_RUN`:

```ts
// A capitalized word may carry inner capitals or an apostrophe: McClellan, DeSantis, O'Brien.
const WORD = "[A-Z][a-z'’]*(?:[A-Z][a-z'’]+)*";
const NAME_RUN = new RegExp(`\\b(${WORD}(?:\\s+${WORD}){1,3})\\b`, "g");
```

- [ ] **Step 4: Write the shared name normalizer**

```ts
// schemas/podcast-index/names.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports nothing.
 *
 * The one way a person's name is folded into a grouping key. ops-runner
 * writes episode_speakers.name_norm with it and the admin review routes write
 * profile_aliases.alias_norm with it; an alias only ever matches when both
 * sides fold identically, so there is exactly one implementation.
 */
const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "prof", "sir", "dame", "rev"]);
const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "md"]);

/** Lowercase, accents folded, curly apostrophes straightened, whitespace collapsed. */
export function nameFold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** A person's grouping key: folded, punctuation dropped (hyphens and apostrophes kept), honorifics and suffixes removed. */
export function nameNorm(name: string): string {
  const words = nameFold(name)
    .replace(/[^a-z0-9'\- ]+/g, " ")
    .split(" ")
    .map((w) => w.replace(/^[-']+|[-']+$/g, ""))
    .filter(Boolean);
  while (words.length > 1 && HONORIFICS.has(words[0])) words.shift();
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
  return words.join(" ");
}

export function nameTokens(name: string): string[] {
  const n = nameNorm(name);
  return n ? n.split(" ") : [];
}
```

Add `export * from "./names";` to `schemas/podcast-index/index.ts`.

- [ ] **Step 5: Write the text helpers**

```ts
// ops-runner/src/podcastIndex/speakers/text.ts
// Names, quotes and show notes for speaker resolution (spec §6.2). Pure.
import { nameFold, nameNorm, nameTokens } from "../../shared";
import { extractNameCandidates } from "../transcription/keyterms";

export { nameNorm, nameTokens };
export const fold = nameFold;

/** A raw diarization label ("Speaker 0"), never a person's name. */
export const GENERIC_LABEL = /^speaker[\s_-]*\d+$/i;
const JUNK_NAME =
  /^(the\s+)?(host|guest|speaker|interviewer|co-?host|narrator|announcer|unknown|caller|producer|audience|man|woman|voice|sponsor)\b/i;

/** Letters and digits only, single-spaced: the form quotes and transcripts are compared in. */
export function squash(s: string | null | undefined): string {
  return s ? fold(s).replace(/[^a-z0-9]+/g, " ").trim() : "";
}

/** Not a person's name: a role word, a diarization label, digits, a handle, or too short or long. */
export function isJunkName(name: string): boolean {
  const n = name.trim();
  return n.length < 3 || n.length > 80 || GENERIC_LABEL.test(n) || JUNK_NAME.test(n) || /[0-9@#/]/.test(n);
}

const tokenSet = (s: string) => new Set(s.split(" ").filter(Boolean));

/**
 * The quote occurs in the (already squashed, space-padded) haystack and
 * contains a token of the name. A real line that does not name anyone proves
 * nothing about who is speaking.
 */
export function evidenceNamesPerson(quote: string, name: string, squashedHaystack: string): boolean {
  const q = squash(quote);
  if (q.length < 8 || !squashedHaystack.includes(q)) return false;
  const words = tokenSet(q);
  return nameTokens(name).some((t) => t.length >= 3 && squash(t).split(" ").every((part) => words.has(part)));
}

/** The full name (two tokens or more) appears as whole words in one of the texts. */
export function creditedIn(name: string, ...texts: Array<string | null | undefined>): boolean {
  const needle = squash(nameNorm(name));
  if (needle.split(" ").length < 2) return false;
  return texts.some((t) => ` ${squash(t)} `.includes(` ${needle} `));
}

/** The first token of the name (3+ letters) that the quote uses as a whole word. */
export function firstNameTokenIn(quote: string, name: string): string | null {
  const words = tokenSet(squash(quote));
  return nameTokens(name).find((t) => t.length >= 3 && squash(t).split(" ").every((part) => words.has(part))) ?? null;
}

const NON_PROFILE_PATHS = new Set(["i", "intent", "search", "home", "hashtag", "explore", "share", "status"]);
// Not preceded by a host character: "dropbox.com/s/abc" is not x.com/s.
const X_URL = /(?<![A-Za-z0-9_-])(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/gi;
const AT_HANDLE = /(^|[^A-Za-z0-9_@.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g;

/** X handles named in show notes, lowercased, without the "@". */
export function extractXHandles(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(X_URL)) out.add(m[1].toLowerCase());
  for (const m of text.matchAll(AT_HANDLE)) out.add(m[2].toLowerCase());
  return Array.from(out).filter((h) => !NON_PROFILE_PATHS.has(h));
}

const DLOGOS_APP_PATHS = new Set([
  "podcasts", "explore", "speakers", "blog", "about", "about-us", "faq", "links", "sponsors", "nominate", "spin",
  "swipe", "topics", "polls", "d", "api", "terms", "privacy", "podcasters", "for-fans", "for-beneficiaries",
  "pledges", "notifications", "profiles", "prototypes", "admin",
]);
const DLOGOS_LINK = /dlogos\.xyz\/(?:profiles\/)?([a-z0-9][a-z0-9-]{1,80})(?![a-z0-9-])/gi;

/** dlogos.xyz profile slugs linked from show notes (bare or /profiles/ form), app paths skipped. */
export function extractDlogosSlugs(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(DLOGOS_LINK)) out.add(m[1].toLowerCase());
  return Array.from(out).filter((s) => !DLOGOS_APP_PATHS.has(s));
}

/** Capitalized name runs in the title, then the description (the keyterm extractor), deduped by nameNorm. */
export function metadataNames(title: string, description: string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of [...extractNameCandidates(title), ...extractNameCandidates(description)]) {
    const key = nameNorm(n);
    if (!key || seen.has(key) || isJunkName(n)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}
```

- [ ] **Step 6: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerText.test.ts src/__tests__/podcastIndexKeyterms.test.ts src/__tests__/podcastIndexTranscriptJob.test.ts`
Expected: PASS (the transcript job test pins the keyterm list for "#2201 - Mel Gibson" and must not change).

- [ ] **Step 7: Commit**

```bash
git add schemas/podcast-index/names.ts schemas/podcast-index/index.ts ops-runner/src/podcastIndex/speakers/text.ts ops-runner/src/podcastIndex/transcription/keyterms.ts ops-runner/src/__tests__/podcastIndexSpeakerText.test.ts ops-runner/src/__tests__/podcastIndexKeyterms.test.ts
git commit -m "feat(podcast-index): name, quote and show-note helpers for speaker resolution"
```

---

### Task 4: Label stats and the naming prompt's transcript context

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/labels.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerLabels.test.ts`

**Interfaces:**
- Consumes: `GENERIC_LABEL` (Task 3).
- Produces: `interface SpeakerSegment { idx: number; start_ms: number; end_ms: number | null; speaker: string | null; speaker_label: string | null; text: string }`; `interface LabelStat { label: string; display: string; speakingMs: number; turns: number; firstSpokenMs: number; generic: boolean }`; `labelOf(s: SpeakerSegment): string | null`; `labelStats(segments: SpeakerSegment[]): LabelStat[]` (sorted by first turn); `formatHms(ms: number): string`; `OPENING_MS`, `WIDE_OPENING_MS`, `MAX_OPENING_CHARS`, `SAMPLE_CHARS`; `openingWindow(segments, stats): { text: string; endMs: number }`; `labelSamples(segments, stats, afterMs: number): string`; `renderLabels(stats: LabelStat[]): string`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerLabels.test.ts
import {
  MAX_OPENING_CHARS,
  formatHms,
  labelSamples,
  labelStats,
  openingWindow,
  renderLabels,
  type SpeakerSegment,
} from "../podcastIndex/speakers/labels";

const MIN = 60_000;
const seg = (idx: number, start: number, end: number | null, label: string | null, text: string, speaker?: string | null): SpeakerSegment => ({
  idx,
  start_ms: start,
  end_ms: end,
  speaker: speaker === undefined ? (label ? `Speaker ${label.slice(1)}` : null) : speaker,
  speaker_label: label,
  text,
});

describe("labelStats", () => {
  const segs = [
    seg(0, 0, MIN, "S0", "Welcome, I'm Joe Rogan."),
    seg(1, MIN, 2 * MIN, "S1", "Thanks Joe."),
    seg(2, 2 * MIN, 3 * MIN, "S0", "So, Dan."),
    seg(3, 3 * MIN, 3 * MIN + 30_000, "S0", "Tell me."),
    seg(4, 4 * MIN, null, "S1", "Sure."),
  ];

  it("sums speaking time, counts turns (not segments) and records the first turn", () => {
    const [s0, s1] = labelStats(segs);
    expect(s0).toMatchObject({ label: "S0", display: "Speaker 0", speakingMs: 2.5 * MIN, turns: 2, firstSpokenMs: 0, generic: true });
    expect(s1).toMatchObject({ label: "S1", speakingMs: MIN, turns: 2, firstSpokenMs: MIN });
  });

  it("uses the publisher's name as the label of a feed transcript", () => {
    const [st] = labelStats([seg(0, 0, 1000, null, "hi", "Joe Rogan")]);
    expect(st).toMatchObject({ label: "Joe Rogan", generic: false });
  });

  it("ignores segments with no speaker at all", () => {
    expect(labelStats([seg(0, 0, 1000, null, "hi", null)])).toEqual([]);
  });
});

describe("openingWindow", () => {
  it("covers ten minutes for two voices who both speak early", () => {
    const segs = [seg(0, 0, MIN, "S0", "a"), seg(1, MIN, 2 * MIN, "S1", "b"), seg(2, 11 * MIN, 12 * MIN, "S0", "late")];
    const w = openingWindow(segs, labelStats(segs));
    expect(w.text).toBe("[00:00:00] (S0) a\n[00:01:00] (S1) b");
    expect(w.endMs).toBe(2 * MIN);
  });

  it("widens to twenty minutes when a voice first speaks late or there are three", () => {
    const segs = [seg(0, 0, MIN, "S0", "a"), seg(1, 12 * MIN, 13 * MIN, "S1", "b")];
    expect(openingWindow(segs, labelStats(segs)).text).toContain("(S1) b");
  });

  it("stops at the character cap", () => {
    const long = "x".repeat(1000);
    const segs = Array.from({ length: 60 }, (_, i) => seg(i, i * 1000, i * 1000 + 1000, `S${i % 2}`, long));
    expect(openingWindow(segs, labelStats(segs)).text.length).toBeLessThanOrEqual(MAX_OPENING_CHARS);
  });
});

describe("labelSamples", () => {
  it("shows a late voice's first two turns with the line before each", () => {
    const segs = [
      seg(0, 0, MIN, "S0", "a"),
      seg(1, 25 * MIN, 26 * MIN, "S0", "Joining us now, Jane Doe."),
      seg(2, 26 * MIN, 27 * MIN, "S2", "Thanks for having me."),
      seg(3, 27 * MIN, 28 * MIN, "S2", "Still me."),
      seg(4, 28 * MIN, 29 * MIN, "S0", "Jane, what happened?"),
      seg(5, 29 * MIN, 30 * MIN, "S2", "Well."),
    ];
    const out = labelSamples(segs, labelStats(segs), 20 * MIN);
    expect(out).toBe(
      "S2:\n[00:26:00] (S0) Joining us now, Jane Doe. / (S2) Thanks for having me.\n[00:29:00] (S0) Jane, what happened? / (S2) Well.",
    );
  });

  it("says (none) when every voice spoke in the opening", () => {
    const segs = [seg(0, 0, MIN, "S0", "a")];
    expect(labelSamples(segs, labelStats(segs), 20 * MIN)).toBe("(none)");
  });
});

describe("renderLabels and formatHms", () => {
  it("formats times and lines", () => {
    expect(formatHms(3_725_000)).toBe("01:02:05");
    const segs = [seg(0, 0, 2 * MIN, "S0", "a", "Joe Rogan")];
    expect(renderLabels(labelStats(segs))).toBe('S0 (currently "Joe Rogan"): 2 min speaking, 1 turns, first at 00:00:00');
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerLabels.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Write the label module**

```ts
// ops-runner/src/podcastIndex/speakers/labels.ts
// Per-label statistics and the transcript context the naming prompt sees
// (spec §6.2 Step 2): speaking time, turns, first turn, the opening 10-20
// minutes, and the first turns of voices that start late. Pure.
import { GENERIC_LABEL } from "./text";

export interface SpeakerSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  speaker_label: string | null;
  text: string;
}

export interface LabelStat {
  label: string;
  /** What the transcript shows today ("Speaker 0", or a name from an earlier run or the publisher). */
  display: string;
  speakingMs: number;
  turns: number;
  firstSpokenMs: number;
  /** The label is raw diarization output, not a name. */
  generic: boolean;
}

export const OPENING_MS = 10 * 60_000;
export const WIDE_OPENING_MS = 20 * 60_000;
export const MAX_OPENING_CHARS = 25_000;
export const SAMPLE_CHARS = 600;

/** A voice's stable key: the raw diarization label, or the publisher's name in a feed transcript. */
export function labelOf(s: SpeakerSegment): string | null {
  return s.speaker_label ?? s.speaker ?? null;
}

export function labelStats(segments: SpeakerSegment[]): LabelStat[] {
  const stats = new Map<string, LabelStat>();
  let previous: string | null = null;
  segments.forEach((s, i) => {
    const label = labelOf(s);
    if (!label) {
      previous = null;
      return;
    }
    const end = s.end_ms ?? segments[i + 1]?.start_ms ?? s.start_ms;
    let st = stats.get(label);
    if (!st) {
      const display = s.speaker ?? label;
      st = { label, display, speakingMs: 0, turns: 0, firstSpokenMs: s.start_ms, generic: GENERIC_LABEL.test(display.trim()) };
      stats.set(label, st);
    }
    st.speakingMs += Math.max(0, end - s.start_ms);
    if (label !== previous) st.turns++;
    previous = label;
  });
  return Array.from(stats.values()).sort((a, b) => a.firstSpokenMs - b.firstSpokenMs);
}

export function formatHms(ms: number): string {
  const t = Math.floor(ms / 1000);
  return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/** The first 10 minutes; 20 when there are more than two voices or one starts late. */
export function openingWindow(segments: SpeakerSegment[], stats: LabelStat[]): { text: string; endMs: number } {
  const late = stats.some((s) => s.firstSpokenMs >= OPENING_MS);
  const capMs = stats.length > 2 || late ? WIDE_OPENING_MS : OPENING_MS;
  const lines: string[] = [];
  let used = 0;
  let endMs = 0;
  for (const s of segments) {
    if (s.start_ms >= capMs) break;
    const line = `[${formatHms(s.start_ms)}] (${labelOf(s) ?? "?"}) ${s.text}`;
    const cost = line.length + (lines.length > 0 ? 1 : 0);
    if (used + cost > MAX_OPENING_CHARS) break;
    lines.push(line);
    used += cost;
    endMs = s.end_ms ?? s.start_ms;
  }
  return { text: lines.join("\n"), endMs };
}

/**
 * For each voice that first speaks after the opening: the first two times it
 * takes a turn, each with the line before it (where people are introduced or
 * addressed by name).
 */
export function labelSamples(segments: SpeakerSegment[], stats: LabelStat[], afterMs: number): string {
  const blocks: string[] = [];
  for (const st of stats) {
    if (st.firstSpokenMs < afterMs) continue;
    const passages: string[] = [];
    for (let i = 0; i < segments.length && passages.length < 2; i++) {
      const s = segments[i];
      if (labelOf(s) !== st.label) continue;
      const before = i > 0 ? segments[i - 1] : null;
      if (before && labelOf(before) === st.label) continue;
      const text = [before ? `(${labelOf(before) ?? "?"}) ${before.text}` : "", `(${st.label}) ${s.text}`].filter(Boolean).join(" / ");
      passages.push(`[${formatHms(s.start_ms)}] ${text.slice(0, SAMPLE_CHARS)}`);
    }
    blocks.push(`${st.label}:\n${passages.join("\n")}`);
  }
  return blocks.length > 0 ? blocks.join("\n\n") : "(none)";
}

export function renderLabels(stats: LabelStat[]): string {
  return stats
    .map((s) => {
      const current = !s.generic && s.display !== s.label ? ` (currently "${s.display}")` : "";
      return `${s.label}${current}: ${Math.round(s.speakingMs / 60_000)} min speaking, ${s.turns} turns, first at ${formatHms(s.firstSpokenMs)}`;
    })
    .join("\n");
}
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerLabels.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/labels.ts ops-runner/src/__tests__/podcastIndexSpeakerLabels.test.ts
git commit -m "feat(podcast-index): label stats and transcript context for speaker naming"
```

---

### Task 5: Profiles, nominees and the candidate list

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/profiles.ts`
- Create: `ops-runner/src/podcastIndex/nominees.ts`
- Create: `ops-runner/src/podcastIndex/speakers/candidates.ts`
- Modify: `ops-runner/src/podcastIndex/transcription/context.ts` (`loadNomineeNames` uses `topNomineeIds`)
- Create: `ops-runner/src/__tests__/helpers/speakerProfiles.ts` (test helper)
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerCandidates.test.ts`

**Interfaces:**
- Produces (test helper): `prof(id: string, first: string | null, last: string | null, over?: Partial<ResolverProfile>): ResolverProfile` (a reserved KOL unless `over` says otherwise).
- Consumes: `nameNorm`, `metadataNames` (Task 3); `SpeakerRole` (Task 2); `NomineeProfile`, `PROFILE_COLUMNS` (`ops-runner/src/people/types.ts`).
- Produces: `interface ResolverProfile extends NomineeProfile { categories?: string[] | null }`; `RESOLVER_PROFILE_COLUMNS: string`; `profileName(p): string`; `isPublicFigure(p): boolean`; `topNomineeIds(client: SupabaseClient, podcastId: string): Promise<string[]>`, `TOP_NOMINEES = 25`; `type CandidateSource = "host" | "notes_handle" | "notes_link" | "nominee" | "prior" | "identified" | "show_alias" | "metadata"`; `interface SpeakerCandidate { key: string; name: string; profileId: string | null; roleHint: SpeakerRole; sources: CandidateSource[]; aliases: string[] }`; `interface CandidateInput { hosts, noteHandles, noteLinks, nominees, prior, identified: ResolverProfile[]; showAliases: Array<{ alias: string; profile: ResolverProfile }>; title: string; description: string | null }`; `MAX_CANDIDATES = 40`; `buildCandidates(input: CandidateInput): SpeakerCandidate[]`; `renderCandidates(c: SpeakerCandidate[]): string`.

- [ ] **Step 1: Write the test helper and the failing tests**

```ts
// ops-runner/src/__tests__/helpers/speakerProfiles.ts
// Profile fixtures for speaker-resolution tests (not a test file).
import type { ResolverProfile } from "../../podcastIndex/speakers/profiles";

export const prof = (id: string, first: string | null, last: string | null, over: Partial<ResolverProfile> = {}): ResolverProfile => ({
  id,
  slug: id,
  first_name: first,
  last_name: last,
  x_handle: null,
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
  categories: null,
  ...over,
});
```

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerCandidates.test.ts
import { MAX_CANDIDATES, buildCandidates, renderCandidates, type CandidateInput } from "../podcastIndex/speakers/candidates";
import { isPublicFigure, profileName } from "../podcastIndex/speakers/profiles";
import { prof } from "./helpers/speakerProfiles";

const joe = prof("p-joe", "Joe", "Rogan");
const dan = prof("p-dan", "Dan", "McClellan", { x_handle: "@danmcclellan" });
const saylor = prof("p-saylor", "Michael", "Saylor");
const jamie = prof("p-jamie", "Jamie", "Vernon");

const input = (over: Partial<CandidateInput> = {}): CandidateInput => ({
  hosts: [joe],
  noteHandles: [dan],
  noteLinks: [],
  nominees: [dan, saylor],
  prior: [jamie],
  identified: [],
  showAliases: [{ alias: "Jamie", profile: jamie }],
  title: "#2562 - Dan McClellan",
  description: "Dan McClellan talks scripture. With Bart Ehrman.",
  ...over,
});

describe("profiles", () => {
  it("names a profile from first and last name", () => expect(profileName(dan)).toBe("Dan McClellan"));
  it("a reserved profile or a KOL is a public figure; a signed-up fan is not", () => {
    expect(isPublicFigure(saylor)).toBe(true);
    expect(isPublicFigure(prof("f", "A", "B", { profile_type: "user", node_type: "kol" }))).toBe(true);
    expect(isPublicFigure(prof("f", "A", "B", { profile_type: "user", node_type: "fan" }))).toBe(false);
  });
});

describe("buildCandidates", () => {
  it("merges sources per profile, keeps hosts as hosts, adds unknown names from the metadata", () => {
    const c = buildCandidates(input());
    expect(c.map((x) => [x.key, x.name, x.profileId, x.roleHint, x.sources, x.aliases])).toEqual([
      ["c1", "Joe Rogan", "p-joe", "host", ["host"], []],
      ["c2", "Dan McClellan", "p-dan", "guest", ["notes_handle", "nominee"], []],
      ["c3", "Michael Saylor", "p-saylor", "guest", ["nominee"], []],
      ["c4", "Jamie Vernon", "p-jamie", "unknown", ["prior", "show_alias"], ["Jamie"]],
      ["c5", "Bart Ehrman", null, "guest", ["metadata"], []],
    ]);
  });

  it("caps the list", () => {
    const many = Array.from({ length: 60 }, (_, i) => prof(`n${i}`, "Person", `Number${String.fromCharCode(65 + (i % 26))}${i}`));
    expect(buildCandidates(input({ nominees: many })).length).toBe(MAX_CANDIDATES);
  });

  it("skips a profile with no name", () => {
    expect(buildCandidates(input({ hosts: [prof("p-x", null, null)], noteHandles: [], nominees: [], prior: [], showAliases: [], title: "", description: null }))).toEqual([]);
  });
});

describe("renderCandidates", () => {
  it("lists key, name, aliases, role hint and why", () => {
    expect(renderCandidates(buildCandidates(input())).split("\n")[3]).toBe(
      'c4: Jamie Vernon (on this show also called "Jamie"); role hint: unknown; why: prior, show_alias',
    );
    expect(renderCandidates([])).toBe("(none)");
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerCandidates.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Write the profile helpers and the shared nominee read**

```ts
// ops-runner/src/podcastIndex/speakers/profiles.ts
// The profile shape speaker resolution reads: NomineeProfile plus categories
// (the category-overlap feature). categories is optional so a profile that
// createProfileFromWebPerson returns fits without another read.
import { PROFILE_COLUMNS, type NomineeProfile } from "../../people/types";

export interface ResolverProfile extends NomineeProfile {
  categories?: string[] | null;
}

export const RESOLVER_PROFILE_COLUMNS = `${PROFILE_COLUMNS},categories`.replace(/\s+/g, "");

export function profileName(p: Pick<NomineeProfile, "first_name" | "last_name">): string {
  return [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
}

/** Reserved (imported) profiles and KOLs are public figures; a signed-up fan is not. */
export function isPublicFigure(p: Pick<NomineeProfile, "profile_type" | "node_type">): boolean {
  return p.profile_type === "reserved" || p.node_type === "kol";
}
```

```ts
// ops-runner/src/podcastIndex/nominees.ts
// The people fans vote onto a show, most-voted first over the most recent
// signatures. Shared by Deepgram keyterms (P2) and speaker candidates (P3).
import type { SupabaseClient } from "@supabase/supabase-js";

const RECENT_SIGNATURES = 1000;
export const TOP_NOMINEES = 25;

export async function topNomineeIds(client: SupabaseClient, podcastId: string): Promise<string[]> {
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
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_NOMINEES)
    .map(([id]) => id);
}
```

In `ops-runner/src/podcastIndex/transcription/context.ts`, delete `RECENT_SIGNATURES` and `TOP_NOMINEES`, import `topNomineeIds` from `"../nominees"`, and replace the first half of `loadNomineeNames` (the signatures read through the `ids` constant) with:

```ts
    async loadNomineeNames(podcastId) {
      const ids = await topNomineeIds(client, podcastId);
      if (ids.length === 0) return [];
```

(the profiles read and the mapping below it stay as they are).

- [ ] **Step 4: Write the candidate builder**

```ts
// ops-runner/src/podcastIndex/speakers/candidates.ts
// The people this episode is likely to contain (spec §6.2 Step 1), as the
// naming prompt sees them. Order is strength: hosts, people the show notes
// identify, nominees, recent speakers, identified guests, show aliases, then
// names in the title and description that match no profile above.
import type { SpeakerRole } from "../../shared";
import { profileName, type ResolverProfile } from "./profiles";
import { metadataNames, nameNorm } from "./text";

export type CandidateSource =
  | "host" | "notes_handle" | "notes_link" | "nominee" | "prior" | "identified" | "show_alias" | "metadata";

export interface SpeakerCandidate {
  key: string;
  name: string;
  profileId: string | null;
  roleHint: SpeakerRole;
  sources: CandidateSource[];
  /** Names this person goes by on this show (show-scoped aliases). */
  aliases: string[];
}

export interface CandidateInput {
  hosts: ResolverProfile[];
  noteHandles: ResolverProfile[];
  noteLinks: ResolverProfile[];
  nominees: ResolverProfile[];
  prior: ResolverProfile[];
  identified: ResolverProfile[];
  showAliases: Array<{ alias: string; profile: ResolverProfile }>;
  title: string;
  description: string | null;
}

export const MAX_CANDIDATES = 40;

export function buildCandidates(input: CandidateInput): SpeakerCandidate[] {
  const byProfile = new Map<string, SpeakerCandidate>();
  const out: SpeakerCandidate[] = [];

  const add = (p: ResolverProfile, source: CandidateSource, roleHint: SpeakerRole): SpeakerCandidate | null => {
    const existing = byProfile.get(p.id);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (roleHint === "host") existing.roleHint = "host";
      return existing;
    }
    const name = profileName(p);
    if (!name) return null;
    const c: SpeakerCandidate = { key: "", name, profileId: p.id, roleHint, sources: [source], aliases: [] };
    byProfile.set(p.id, c);
    out.push(c);
    return c;
  };

  input.hosts.forEach((p) => add(p, "host", "host"));
  input.noteHandles.forEach((p) => add(p, "notes_handle", "guest"));
  input.noteLinks.forEach((p) => add(p, "notes_link", "guest"));
  input.nominees.forEach((p) => add(p, "nominee", "guest"));
  input.prior.forEach((p) => add(p, "prior", "unknown"));
  input.identified.forEach((p) => add(p, "identified", "guest"));
  for (const a of input.showAliases) {
    const c = add(a.profile, "show_alias", "unknown");
    if (c && !c.aliases.includes(a.alias)) c.aliases.push(a.alias);
  }

  const known = new Set(out.map((c) => nameNorm(c.name)));
  for (const name of metadataNames(input.title, input.description)) {
    if (known.has(nameNorm(name))) continue;
    known.add(nameNorm(name));
    out.push({ key: "", name, profileId: null, roleHint: "guest", sources: ["metadata"], aliases: [] });
  }

  return out.slice(0, MAX_CANDIDATES).map((c, i) => ({ ...c, key: `c${i + 1}` }));
}

export function renderCandidates(candidates: SpeakerCandidate[]): string {
  if (candidates.length === 0) return "(none)";
  return candidates
    .map((c) => {
      const aliases = c.aliases.length ? ` (on this show also called ${c.aliases.map((a) => `"${a}"`).join(", ")})` : "";
      return `${c.key}: ${c.name}${aliases}; role hint: ${c.roleHint}; why: ${c.sources.join(", ")}`;
    })
    .join("\n");
}
```

- [ ] **Step 5: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerCandidates.test.ts src/__tests__/podcastIndexTranscriptStore.test.ts`
Expected: PASS (the context repo's `loadNomineeNames` test still returns `["Michael Saylor", "Mel Gibson"]`).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/profiles.ts ops-runner/src/podcastIndex/nominees.ts ops-runner/src/podcastIndex/speakers/candidates.ts ops-runner/src/podcastIndex/transcription/context.ts ops-runner/src/__tests__/helpers/speakerProfiles.ts ops-runner/src/__tests__/podcastIndexSpeakerCandidates.test.ts
git commit -m "feat(podcast-index): speaker candidates from hosts, notes, nominees, prior speakers and aliases"
```

---

### Task 6: The read repo for speaker resolution

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/repo.ts`
- Create: `ops-runner/src/__tests__/helpers/fakeSupabase.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerRepo.test.ts`

**Interfaces:**
- Consumes: `ResolverProfile`, `RESOLVER_PROFILE_COLUMNS`, `profileName` (Task 5); `topNomineeIds` (Task 5); `SpeakerSegment` (Task 4); `nameNorm`, `nameTokens` (Task 3).
- Produces: `interface SpeakerEpisode { id; podcast_id; title: string; description: string | null; date_published: string | null; podcast_name: string | null; podcast_categories: string[] }`; `interface ExistingSpeakerRow { id: string; label: string | null; name: string; profile_id: string | null; locked: boolean }`; `interface AliasMatch { alias: string; alias_norm: string; profile: ResolverProfile }`; `interface IdentifyState { name_norm: string; status: "queued" | "running" | "done" | "failed"; outcome: "linked" | "needs_review" | "not_found" | null; profile_id: string | null; identity: unknown }`; `interface SpeakerRepo { loadEpisode(id): Promise<SpeakerEpisode | null>; loadSegments(episodeId): Promise<SpeakerSegment[]>; loadHosts(podcastId): Promise<ResolverProfile[]>; loadPriorProfiles(podcastId, excludeEpisodeId): Promise<ResolverProfile[]>; loadNominees(podcastId): Promise<ResolverProfile[]>; loadShowAliases(podcastId): Promise<AliasMatch[]>; loadGlobalAliases(aliasNorms: string[]): Promise<AliasMatch[]>; loadIdentifyStates(podcastId): Promise<IdentifyState[]>; loadProfiles(ids: string[]): Promise<ResolverProfile[]>; findProfilesByName(names: string[]): Promise<ResolverProfile[]>; findProfilesByHandles(handles: string[]): Promise<ResolverProfile[]>; findProfilesBySlugs(slugs: string[]): Promise<ResolverProfile[]>; loadExistingRows(episodeId): Promise<ExistingSpeakerRow[]>; isTracked(podcastId): Promise<boolean> }`; `createSpeakerRepo(client: SupabaseClient): SpeakerRepo`; `PRIOR_EPISODES = 50`.
- Produces (test helper): `fakeSupabase(tables?: Record<string, Scripted[]>, rpcs?: Record<string, Scripted[]>): { client: any; calls: FakeCall[] }`, `interface FakeCall { table: string; ops: Array<[string, ...unknown[]]> }`, `interface Scripted { data?: unknown; error?: unknown; count?: number | null }`.

- [ ] **Step 1: Write the test helper**

```ts
// ops-runner/src/__tests__/helpers/fakeSupabase.ts
// A recording stand-in for the supabase-js query builder (not a test file:
// testMatch needs *.test.ts). Each from(table) takes the next scripted
// response for that table when it is awaited; every chained call is recorded
// so a test can assert filters, ranges and payloads. rpc(name) likewise.
export type Op = [string, ...unknown[]];
export interface FakeCall {
  table: string;
  ops: Op[];
}
export interface Scripted {
  data?: unknown;
  error?: unknown;
  count?: number | null;
}

export function fakeSupabase(tables: Record<string, Scripted[]> = {}, rpcs: Record<string, Scripted[]> = {}) {
  const calls: FakeCall[] = [];
  const next = (store: Record<string, Scripted[]>, key: string, empty: Scripted): Scripted => store[key]?.shift() ?? empty;

  const client = {
    from(table: string) {
      const call: FakeCall = { table, ops: [] };
      calls.push(call);
      let taken: Scripted | null = null;
      const take = (empty: Scripted) => (taken ??= next(tables, table, empty));
      const proxy: unknown = new Proxy(
        {},
        {
          get(_t, prop) {
            if (prop === "then") {
              const r = take({ data: [], error: null });
              return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) =>
                Promise.resolve({ error: null, ...r }).then(ok, bad);
            }
            if (prop === "maybeSingle" || prop === "single") {
              return () => {
                call.ops.push([prop]);
                return Promise.resolve({ error: null, ...take({ data: null, error: null }) });
              };
            }
            return (...args: unknown[]) => {
              call.ops.push([String(prop), ...args]);
              return proxy;
            };
          },
        },
      );
      return proxy;
    },
    rpc(name: string, args: unknown) {
      calls.push({ table: `rpc:${name}`, ops: [["args", args]] });
      return Promise.resolve({ error: null, ...next(rpcs, name, { data: null, error: null }) });
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { client: client as any, calls };
}
```

- [ ] **Step 2: Write the failing repo tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerRepo.test.ts
import { PRIOR_EPISODES, createSpeakerRepo } from "../podcastIndex/speakers/repo";
import { fakeSupabase } from "./helpers/fakeSupabase";

const row = (id: string, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, slug: id, first_name: first, last_name: last, x_handle: null, bio: null, image_url: null,
  profile_type: "reserved", node_type: "kol", x_follower_count: null, categories: null, ...over,
});

describe("createSpeakerRepo", () => {
  it("reads the episode with its show's name and categories", async () => {
    const { client } = fakeSupabase({
      episodes: [{ data: { id: "e", podcast_id: "p", title: "T", description: null, date_published: null, podcast: [{ name: "JRE", categories: ["comedy"] }] } }],
    });
    expect(await createSpeakerRepo(client).loadEpisode("e")).toEqual({
      id: "e", podcast_id: "p", title: "T", description: null, date_published: null, podcast_name: "JRE", podcast_categories: ["comedy"],
    });
  });

  it("pages segments in 1,000-row ranges", async () => {
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ idx: from + i, start_ms: 0, end_ms: null, speaker: null, speaker_label: "S0", text: "x" }));
    const { client, calls } = fakeSupabase({ episode_transcript_segments: [{ data: page(1000, 0) }, { data: page(3, 1000) }] });
    expect(await createSpeakerRepo(client).loadSegments("e")).toHaveLength(1003);
    expect(calls.map((c) => c.ops.find((o) => o[0] === "range"))).toEqual([["range", 0, 999], ["range", 1000, 1999]]);
  });

  it("finds exact folded full names only and never queries a single token", async () => {
    const { client, calls } = fakeSupabase({
      profiles: [{ data: [row("a", "Dan", "McClellan"), row("b", "Dan", "McClellan-Smith")] }],
    });
    const found = await createSpeakerRepo(client).findProfilesByName(["Dr. Dan McClellan", "Jamie"]);
    expect(found.map((p) => p.id)).toEqual(["a"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].ops).toContainEqual(["ilike", "first_name", "dan"]);
    expect(calls[0].ops).toContainEqual(["ilike", "last_name", "mcclellan"]);
  });

  it("takes prior speakers from the most recent episodes only, excluding this one", async () => {
    const rows = Array.from({ length: PRIOR_EPISODES + 5 }, (_, i) => ({ episode_id: `e${i}`, profile_id: `p${i}` }));
    const { client, calls } = fakeSupabase({ episode_speakers: [{ data: rows }], profiles: [{ data: [] }] });
    await createSpeakerRepo(client).loadPriorProfiles("pod", "current");
    expect(calls[0].ops).toContainEqual(["neq", "episode_id", "current"]);
    const inOp = calls[1].ops.find((o) => o[0] === "in");
    expect((inOp?.[2] as string[]).length).toBe(PRIOR_EPISODES);
  });

  it("drops alias rows whose profile was deleted", async () => {
    const { client } = fakeSupabase({
      profile_aliases: [{ data: [{ alias: "Jamie", alias_norm: "jamie", profile: row("j", "Jamie", "Vernon") }, { alias: "X", alias_norm: "x", profile: null }] }],
    });
    expect((await createSpeakerRepo(client).loadShowAliases("pod")).map((a) => a.alias)).toEqual(["Jamie"]);
  });

  it("looks handles up in canonical form", async () => {
    const { client, calls } = fakeSupabase({ profiles: [{ data: [] }] });
    await createSpeakerRepo(client).findProfilesByHandles(["DanMcClellan"]);
    expect(calls[0].ops).toContainEqual(["in", "x_handle", ["@danmcclellan"]]);
  });

  it("a show is tracked when a non-paused tracking row exists", async () => {
    const { client } = fakeSupabase({ podcast_tracking: [{ data: { podcast_id: "pod" } }, { data: null }] });
    const repo = createSpeakerRepo(client);
    expect(await repo.isTracked("pod")).toBe(true);
    expect(await repo.isTracked("pod")).toBe(false);
  });

  it("names the failing read by its error code, not the driver message", async () => {
    const { client } = fakeSupabase({ episode_speakers: [{ data: null, error: { code: "42P01", message: "secret detail" } }] });
    await expect(createSpeakerRepo(client).loadExistingRows("e")).rejects.toThrow("episode speakers read failed: 42P01");
  });
});
```

- [ ] **Step 3: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerRepo.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 4: Write the repo**

```ts
// ops-runner/src/podcastIndex/speakers/repo.ts
// Every read speaker resolution needs (spec §6.2 Steps 1 and 3). Reads only;
// writes go through write.ts. Nothing here calls the app's HTTP profile
// search, which can create profiles.
import type { SupabaseClient } from "@supabase/supabase-js";
import { topNomineeIds } from "../nominees";
import type { SpeakerSegment } from "./labels";
import { RESOLVER_PROFILE_COLUMNS, profileName, type ResolverProfile } from "./profiles";
import { nameNorm, nameTokens } from "./text";

export interface SpeakerEpisode {
  id: string;
  podcast_id: string;
  title: string;
  description: string | null;
  date_published: string | null;
  podcast_name: string | null;
  podcast_categories: string[];
}

export interface ExistingSpeakerRow {
  id: string;
  label: string | null;
  name: string;
  profile_id: string | null;
  locked: boolean;
}

export interface AliasMatch {
  alias: string;
  alias_norm: string;
  profile: ResolverProfile;
}

export interface IdentifyState {
  name_norm: string;
  status: "queued" | "running" | "done" | "failed";
  outcome: "linked" | "needs_review" | "not_found" | null;
  profile_id: string | null;
  identity: unknown;
}

export interface SpeakerRepo {
  loadEpisode(id: string): Promise<SpeakerEpisode | null>;
  loadSegments(episodeId: string): Promise<SpeakerSegment[]>;
  loadHosts(podcastId: string): Promise<ResolverProfile[]>;
  loadPriorProfiles(podcastId: string, excludeEpisodeId: string): Promise<ResolverProfile[]>;
  loadNominees(podcastId: string): Promise<ResolverProfile[]>;
  loadShowAliases(podcastId: string): Promise<AliasMatch[]>;
  loadGlobalAliases(aliasNorms: string[]): Promise<AliasMatch[]>;
  loadIdentifyStates(podcastId: string): Promise<IdentifyState[]>;
  loadProfiles(ids: string[]): Promise<ResolverProfile[]>;
  findProfilesByName(names: string[]): Promise<ResolverProfile[]>;
  findProfilesByHandles(handles: string[]): Promise<ResolverProfile[]>;
  findProfilesBySlugs(slugs: string[]): Promise<ResolverProfile[]>;
  loadExistingRows(episodeId: string): Promise<ExistingSpeakerRow[]>;
  isTracked(podcastId: string): Promise<boolean>;
}

const SEGMENT_PAGE = 1000;
const PRIOR_ROWS = 500;
export const PRIOR_EPISODES = 50;
const IN_CHUNK = 200;

const SEGMENT_SELECT = "idx,start_ms,end_ms,speaker,speaker_label,text";
const EPISODE_SELECT = "id,podcast_id,title,description,date_published,podcast:podcasts(name,categories)";
const ALIAS_SELECT = `alias,alias_norm,profile:profiles(${RESOLVER_PROFILE_COLUMNS})`;
const HOST_SELECT = `position,profile:profiles(${RESOLVER_PROFILE_COLUMNS})`;

type Embedded<T> = T | T[] | null | undefined;
const one = <T>(v: Embedded<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

function fail(what: string, error: unknown): never {
  throw new Error(`${what} failed: ${(error as { code?: string } | null)?.code ?? "unknown"}`);
}

export function createSpeakerRepo(client: SupabaseClient): SpeakerRepo {
  async function profilesIn(column: "id" | "slug" | "x_handle", values: string[]): Promise<ResolverProfile[]> {
    const out: ResolverProfile[] = [];
    for (let i = 0; i < values.length; i += IN_CHUNK) {
      const { data, error } = await client.from("profiles").select(RESOLVER_PROFILE_COLUMNS).in(column, values.slice(i, i + IN_CHUNK));
      if (error) fail("profiles read", error);
      out.push(...((data ?? []) as unknown as ResolverProfile[]));
    }
    return out;
  }

  const toAliases = (rows: unknown): AliasMatch[] =>
    ((rows ?? []) as Array<{ alias: string; alias_norm: string; profile: Embedded<ResolverProfile> }>)
      .map((r) => ({ alias: r.alias, alias_norm: r.alias_norm, profile: one(r.profile) }))
      .filter((r): r is AliasMatch => r.profile !== null);

  return {
    async loadEpisode(id) {
      const { data, error } = await client.from("episodes").select(EPISODE_SELECT).eq("id", id).maybeSingle();
      if (error) fail("episode read", error);
      if (!data) return null;
      const row = data as Record<string, unknown>;
      const podcast = one(row.podcast as Embedded<{ name?: string | null; categories?: string[] | null }>);
      return {
        id: row.id as string,
        podcast_id: row.podcast_id as string,
        title: (row.title as string | null) ?? "",
        description: (row.description as string | null) ?? null,
        date_published: (row.date_published as string | null) ?? null,
        podcast_name: podcast?.name ?? null,
        podcast_categories: podcast?.categories ?? [],
      };
    },

    async loadSegments(episodeId) {
      const all: SpeakerSegment[] = [];
      for (let from = 0; ; from += SEGMENT_PAGE) {
        const { data, error } = await client
          .from("episode_transcript_segments")
          .select(SEGMENT_SELECT)
          .eq("episode_id", episodeId)
          .order("idx", { ascending: true })
          .range(from, from + SEGMENT_PAGE - 1);
        if (error) fail("segments read", error);
        const rows = (data ?? []) as SpeakerSegment[];
        all.push(...rows);
        if (rows.length < SEGMENT_PAGE) return all;
      }
    },

    async loadHosts(podcastId) {
      const { data, error } = await client.from("podcast_hosts").select(HOST_SELECT).eq("podcast_id", podcastId).order("position", { ascending: true });
      if (error) fail("hosts read", error);
      return ((data ?? []) as Array<{ profile: Embedded<ResolverProfile> }>)
        .map((r) => one(r.profile))
        .filter((p): p is ResolverProfile => p !== null);
    },

    async loadPriorProfiles(podcastId, excludeEpisodeId) {
      const { data, error } = await client
        .from("episode_speakers")
        .select("episode_id,profile_id")
        .eq("podcast_id", podcastId)
        .eq("resolution", "resolved")
        .not("profile_id", "is", null)
        .neq("episode_id", excludeEpisodeId)
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(PRIOR_ROWS);
      if (error) fail("prior speakers read", error);
      const episodes = new Set<string>();
      const ids = new Set<string>();
      for (const r of (data ?? []) as Array<{ episode_id: string; profile_id: string }>) {
        if (!episodes.has(r.episode_id)) {
          if (episodes.size >= PRIOR_EPISODES) break;
          episodes.add(r.episode_id);
        }
        ids.add(r.profile_id);
      }
      return ids.size > 0 ? profilesIn("id", Array.from(ids)) : [];
    },

    async loadNominees(podcastId) {
      const ids = await topNomineeIds(client, podcastId);
      if (ids.length === 0) return [];
      const byId = new Map((await profilesIn("id", ids)).map((p) => [p.id, p]));
      return ids.map((id) => byId.get(id)).filter((p): p is ResolverProfile => Boolean(p));
    },

    async loadShowAliases(podcastId) {
      const { data, error } = await client.from("profile_aliases").select(ALIAS_SELECT).eq("podcast_id", podcastId);
      if (error) fail("show aliases read", error);
      return toAliases(data);
    },

    async loadGlobalAliases(aliasNorms) {
      if (aliasNorms.length === 0) return [];
      const { data, error } = await client.from("profile_aliases").select(ALIAS_SELECT).is("podcast_id", null).in("alias_norm", aliasNorms);
      if (error) fail("global aliases read", error);
      return toAliases(data);
    },

    async loadIdentifyStates(podcastId) {
      const { data, error } = await client
        .from("speaker_identify_queue")
        .select("name_norm,status,outcome,profile_id,identity")
        .eq("podcast_id", podcastId);
      if (error) fail("identify queue read", error);
      return (data ?? []) as IdentifyState[];
    },

    loadProfiles: (ids) => (ids.length > 0 ? profilesIn("id", ids) : Promise.resolve([])),

    async findProfilesByName(names) {
      const out = new Map<string, ResolverProfile>();
      for (const name of names) {
        const tokens = nameTokens(name);
        if (tokens.length < 2) continue;
        const { data, error } = await client
          .from("profiles")
          .select(RESOLVER_PROFILE_COLUMNS)
          .ilike("first_name", likeEscape(tokens[0]))
          .ilike("last_name", likeEscape(tokens.slice(1).join(" ")))
          .limit(10);
        if (error) fail("profiles name read", error);
        for (const p of (data ?? []) as unknown as ResolverProfile[]) {
          if (nameNorm(profileName(p)) === nameNorm(name)) out.set(p.id, p);
        }
      }
      return Array.from(out.values());
    },

    findProfilesByHandles: (handles) =>
      handles.length > 0
        ? profilesIn("x_handle", handles.map((h) => `@${h.replace(/^@/, "").toLowerCase()}`))
        : Promise.resolve([]),

    findProfilesBySlugs: (slugs) => (slugs.length > 0 ? profilesIn("slug", slugs) : Promise.resolve([])),

    async loadExistingRows(episodeId) {
      const { data, error } = await client.from("episode_speakers").select("id,label,name,profile_id,locked").eq("episode_id", episodeId);
      if (error) fail("episode speakers read", error);
      return (data ?? []) as ExistingSpeakerRow[];
    },

    async isTracked(podcastId) {
      const { data, error } = await client.from("podcast_tracking").select("podcast_id").eq("podcast_id", podcastId).neq("tier", "paused").maybeSingle();
      if (error) fail("tracking read", error);
      return Boolean(data);
    },
  };
}
```

- [ ] **Step 5: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerRepo.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/repo.ts ops-runner/src/__tests__/helpers/fakeSupabase.ts ops-runner/src/__tests__/podcastIndexSpeakerRepo.test.ts
git commit -m "feat(podcast-index): read repo for speaker resolution"
```

---

### Task 7: Naming — the prompt, and verifying every name against the text

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/llm.ts`
- Create: `ops-runner/src/podcastIndex/speakers/naming.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerNaming.test.ts`

**Interfaces:**
- Consumes: `SpeakerCandidate`, `renderCandidates` (Task 5); `SpeakerSegment`, `LabelStat`, `labelStats`, `openingWindow`, `labelSamples`, `renderLabels` (Task 4); text helpers (Task 3); `SpeakerNamingSchema`, `promptRegistry` (Task 2).
- Produces (`llm.ts`): `interface LlmUsage { provider: string; model: string | null; tokensIn: number; tokensOut: number }`; `type Generate = <T>(args: { promptKey: PromptKey; variables: Record<string, string>; schema: ZodType<T> }) => Promise<{ data: T; usage: LlmUsage }>`; `llmCostUsd(usage: LlmUsage[], sp: Pick<SpeakerSettings, "llmUsdPerMTokIn" | "llmUsdPerMTokOut">): number`.
- Produces (`naming.ts`): a label named by one token only carries that token as `name` ("Jamie"), never the model's full-name guess; `DESCRIPTION_CHARS = 2000`; `MIN_NAME_CONFIDENCE = 0.5`; `interface NamingContext { podcastName: string; title: string; description: string | null; candidates: SpeakerCandidate[]; stats: LabelStat[] /* the labels to name */; segments: SpeakerSegment[] }`; `interface NamedLabel { label: string; name: string | null; spokenNorm: string | null; fullName: boolean; candidateKey: string | null; role: SpeakerRole; confidence: number; descriptor: string; evidence: string | null; nameSource: NameSource }`; `namingVariables(ctx): Record<string, string>`; `transcriptHaystack(segments): string`; `verifyNaming(out: SpeakerNaming, ctx: NamingContext, haystack: string): NamedLabel[]`; `nameLabels(generate: Generate, ctx: NamingContext): Promise<{ named: NamedLabel[]; usage: LlmUsage }>`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerNaming.test.ts
import { promptRegistry, type SpeakerNaming } from "../shared";
import type { SpeakerCandidate } from "../podcastIndex/speakers/candidates";
import { labelStats, type SpeakerSegment } from "../podcastIndex/speakers/labels";
import { llmCostUsd, type Generate } from "../podcastIndex/speakers/llm";
import {
  DESCRIPTION_CHARS,
  nameLabels,
  namingVariables,
  transcriptHaystack,
  verifyNaming,
  type NamingContext,
} from "../podcastIndex/speakers/naming";

const seg = (idx: number, label: string, text: string, speaker = `Speaker ${label.slice(1)}`): SpeakerSegment => ({
  idx, start_ms: idx * 60_000, end_ms: idx * 60_000 + 60_000, speaker, speaker_label: label, text,
});
const SEGS = [
  seg(0, "S0", "Welcome back to the show. I'm Joe Rogan, and I'm here with Dan McClellan."),
  seg(1, "S1", "Thanks for having me, Joe."),
  seg(2, "S0", "Jamie, pull that up."),
  seg(3, "S2", "Pulling it up now."),
];
const CANDIDATES: SpeakerCandidate[] = [
  { key: "c1", name: "Joe Rogan", profileId: "p-joe", roleHint: "host", sources: ["host"], aliases: [] },
  { key: "c2", name: "Jamie Dimon", profileId: "p-dimon", roleHint: "guest", sources: ["nominee"], aliases: [] },
];
const ctx = (over: Partial<NamingContext> = {}): NamingContext => ({
  podcastName: "The Joe Rogan Experience",
  title: "#2562 - Dan McClellan",
  description: "Dan McClellan is a scholar of the Bible.",
  candidates: CANDIDATES,
  stats: labelStats(SEGS),
  segments: SEGS,
  ...over,
});
type Item = SpeakerNaming["speakers"][number];
const item = (over: Partial<Item>): Item => ({ label: "S0", candidate_key: null, name: null, role: "unknown", confidence: 0.9, descriptor: "", evidence: "", ...over });
const run = (items: Item[], c = ctx()) => verifyNaming({ speakers: items }, c, transcriptHaystack(c.segments));

describe("verifyNaming", () => {
  it("keeps a candidate pick whose quote names them in full", () => {
    const [s0] = run([item({ label: "S0", candidate_key: "c1", role: "host", evidence: "I'm Joe Rogan" })]);
    expect(s0).toMatchObject({ name: "Joe Rogan", candidateKey: "c1", fullName: true, spokenNorm: "joe rogan", nameSource: "transcript", role: "host" });
  });

  it("keeps a free name and records that the title credits it", () => {
    const [, s1] = run([item({ label: "S1", name: "Dan McClellan", role: "guest", evidence: "I'm here with Dan McClellan", descriptor: "Bible scholar" })]);
    expect(s1).toMatchObject({ name: "Dan McClellan", fullName: true, nameSource: "title", descriptor: "Bible scholar" });
  });

  it("a first-name quote never carries the full name: 'Jamie' stays one token", () => {
    const [, , s2] = run([item({ label: "S2", candidate_key: "c2", role: "producer", evidence: "Jamie, pull that up." })]);
    expect(s2).toMatchObject({ name: "Jamie", candidateKey: "c2", fullName: false, spokenNorm: "jamie" });
  });

  it("a quote that is not in the text makes the label unnamed", () => {
    const [, s1] = run([item({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "I'm here with Bart Ehrman" })]);
    expect(s1).toMatchObject({ name: null, role: "guest" });
  });

  it("a real quote that does not contain the name makes the label unnamed", () => {
    const [, s1] = run([item({ label: "S1", name: "Dan McClellan", evidence: "Thanks for having me, Joe." })]);
    expect(s1.name).toBeNull();
  });

  it("a low-confidence or junk name is unnamed", () => {
    const out = run([
      item({ label: "S0", candidate_key: "c1", evidence: "I'm Joe Rogan", confidence: 0.3 }),
      item({ label: "S1", name: "Guest", evidence: "Thanks for having me, Joe." }),
    ]);
    expect(out.map((n) => n.name)).toEqual([null, null, null]);
  });

  it("a label the model skipped is unnamed", () => {
    expect(run([]).map((n) => [n.label, n.name, n.role])).toEqual([["S0", null, "unknown"], ["S1", null, "unknown"], ["S2", null, "unknown"]]);
  });

  it("a publisher's labelled voice keeps its name when the model skips it", () => {
    const segs = [seg(0, "Joe Rogan", "Welcome back.", "Joe Rogan")];
    const [n] = run([], ctx({ segments: segs, stats: labelStats(segs) }));
    expect(n).toMatchObject({ name: "Joe Rogan", nameSource: "feed_transcript", fullName: true, spokenNorm: "joe rogan" });
  });
});

describe("namingVariables", () => {
  it("fills exactly the prompt's declared variables and truncates the description", () => {
    const vars = namingVariables(ctx({ description: "x".repeat(5000) }));
    expect(Object.keys(vars).sort()).toEqual([...promptRegistry["episode.speakers"].declaredVars].sort());
    expect(vars.episode_description).toHaveLength(DESCRIPTION_CHARS);
    expect(vars.candidates.split("\n")[0]).toBe("c1: Joe Rogan; role hint: host; why: host");
  });
});

describe("nameLabels", () => {
  it("calls episode.speakers once and returns the verified names with the usage", async () => {
    const generate = jest.fn(async () => ({
      data: { speakers: [item({ label: "S0", candidate_key: "c1", evidence: "I'm Joe Rogan", role: "host" })] },
      usage: { provider: "claude", model: "claude-haiku-4-5", tokensIn: 1000, tokensOut: 100 },
    }));
    const out = await nameLabels(generate as unknown as Generate, ctx());
    expect(generate).toHaveBeenCalledTimes(1);
    expect((generate.mock.calls[0] as unknown as [{ promptKey: string }])[0].promptKey).toBe("episode.speakers");
    expect(out.named[0].name).toBe("Joe Rogan");
    expect(llmCostUsd([out.usage], { llmUsdPerMTokIn: 1, llmUsdPerMTokOut: 5 })).toBe(0.0015);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerNaming.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Write the LLM door**

```ts
// ops-runner/src/podcastIndex/speakers/llm.ts
// The one LLM door speaker resolution uses: generateStructured over the
// ai_prompts registry, injected so tests never call a provider.
import type { ZodType } from "zod";
import type { PromptKey, SpeakerSettings } from "../../shared";

export interface LlmUsage {
  provider: string;
  model: string | null;
  tokensIn: number;
  tokensOut: number;
}

export type Generate = <T>(args: {
  promptKey: PromptKey;
  variables: Record<string, string>;
  schema: ZodType<T>;
}) => Promise<{ data: T; usage: LlmUsage }>;

/** Settings rates per million tokens; a price change is a settings edit (spec §4.8). */
export function llmCostUsd(usage: LlmUsage[], sp: Pick<SpeakerSettings, "llmUsdPerMTokIn" | "llmUsdPerMTokOut">): number {
  const usd = usage.reduce((sum, u) => sum + (u.tokensIn * sp.llmUsdPerMTokIn + u.tokensOut * sp.llmUsdPerMTokOut) / 1_000_000, 0);
  return Math.round(usd * 10_000) / 10_000;
}
```

- [ ] **Step 4: Write the naming step**

```ts
// ops-runner/src/podcastIndex/speakers/naming.ts
// Spec §6.2 Step 2: one LLM call names every label. A name survives only when
// its quote is found in the transcript, title or description AND contains the
// name; otherwise the label is "unnamed". That turns a hallucinated name into
// no name instead of a wrong one. The quote also tells us how the episode
// said the name: "Jamie" is one token even if the model returned "Jamie Dimon".
import { SpeakerNamingSchema, type NameSource, type SpeakerNaming, type SpeakerRole } from "../../shared";
import { renderCandidates, type SpeakerCandidate } from "./candidates";
import { labelSamples, labelStats, openingWindow, renderLabels, type LabelStat, type SpeakerSegment } from "./labels";
import type { Generate, LlmUsage } from "./llm";
import { creditedIn, evidenceNamesPerson, firstNameTokenIn, isJunkName, nameNorm, squash } from "./text";

export const DESCRIPTION_CHARS = 2_000;
export const MIN_NAME_CONFIDENCE = 0.5;
const PUBLISHER_LABEL_CONFIDENCE = 0.6;

export interface NamingContext {
  podcastName: string;
  title: string;
  description: string | null;
  candidates: SpeakerCandidate[];
  /** The labels to name (locked labels are left out by the caller). */
  stats: LabelStat[];
  segments: SpeakerSegment[];
}

export interface NamedLabel {
  label: string;
  /** null = unnamed. */
  name: string | null;
  /** How the episode said it: the full name, or the one token it used. */
  spokenNorm: string | null;
  /** The title, description, quote or publisher label carries the full name. */
  fullName: boolean;
  candidateKey: string | null;
  role: SpeakerRole;
  confidence: number;
  descriptor: string;
  evidence: string | null;
  nameSource: NameSource;
}

export function namingVariables(ctx: NamingContext): Record<string, string> {
  const opening = openingWindow(ctx.segments, labelStats(ctx.segments));
  return {
    podcast_name: ctx.podcastName || "(unknown)",
    episode_title: ctx.title || "(untitled)",
    episode_description: (ctx.description ?? "").slice(0, DESCRIPTION_CHARS) || "(none)",
    candidates: renderCandidates(ctx.candidates),
    labels: renderLabels(ctx.stats),
    opening: opening.text || "(empty)",
    samples: labelSamples(ctx.segments, ctx.stats, opening.endMs),
  };
}

/** The whole transcript, squashed once and space-padded, for quote checks. */
export function transcriptHaystack(segments: SpeakerSegment[]): string {
  return ` ${segments.map((s) => squash(s.text)).join(" ")} `;
}

export function verifyNaming(out: SpeakerNaming, ctx: NamingContext, haystack: string): NamedLabel[] {
  const meta = ` ${squash(ctx.title)} ${squash(ctx.description)} `;
  const byLabel = new Map<string, SpeakerNaming["speakers"][number]>();
  for (const s of out.speakers) if (!byLabel.has(s.label)) byLabel.set(s.label, s);
  const byKey = new Map(ctx.candidates.map((c) => [c.key, c]));

  return ctx.stats.map((st): NamedLabel => {
    const item = byLabel.get(st.label);
    const unnamed: NamedLabel = {
      label: st.label, name: null, spokenNorm: null, fullName: false, candidateKey: null,
      role: item?.role ?? "unknown", confidence: item?.confidence ?? 0, descriptor: "", evidence: null, nameSource: "transcript",
    };
    // A feed transcript labels voices with names: the publisher's label is the evidence.
    const publisherName = !st.generic && !isJunkName(st.label) ? st.label : null;

    if (!item) {
      if (!publisherName) return unnamed;
      const norm = nameNorm(publisherName);
      return { ...unnamed, name: publisherName, spokenNorm: norm, fullName: norm.includes(" "), confidence: PUBLISHER_LABEL_CONFIDENCE, evidence: publisherName, nameSource: "feed_transcript" };
    }

    const cand = item.candidate_key ? byKey.get(item.candidate_key) ?? null : null;
    const name = (cand?.name ?? item.name ?? "").trim();
    if (!name || isJunkName(name) || item.confidence < MIN_NAME_CONFIDENCE) return unnamed;
    const norm = nameNorm(name);
    const descriptor = item.descriptor.trim();

    if (publisherName && nameNorm(publisherName) === norm) {
      return { ...unnamed, name, spokenNorm: norm, fullName: norm.includes(" "), candidateKey: cand?.key ?? null, descriptor, evidence: publisherName, nameSource: "feed_transcript" };
    }
    if (!evidenceNamesPerson(item.evidence, name, haystack) && !evidenceNamesPerson(item.evidence, name, meta)) return unnamed;

    const fullName = creditedIn(name, ctx.title, ctx.description) || creditedIn(name, item.evidence);
    const spokenNorm = fullName ? norm : firstNameTokenIn(item.evidence, name) ?? norm.split(" ")[0];
    // When the episode only said "Jamie", the transcript says "Jamie", not the
    // model's guess at a surname: show the word the episode used.
    const shown = fullName ? name : name.split(/\s+/).find((w) => nameNorm(w) === spokenNorm) ?? name;
    const nameSource: NameSource = creditedIn(name, ctx.title) ? "title" : creditedIn(name, ctx.description) ? "description" : "transcript";
    return {
      label: st.label, name: shown, spokenNorm, fullName, candidateKey: cand?.key ?? null,
      role: item.role, confidence: item.confidence, descriptor, evidence: item.evidence, nameSource,
    };
  });
}

export async function nameLabels(generate: Generate, ctx: NamingContext): Promise<{ named: NamedLabel[]; usage: LlmUsage }> {
  const { data, usage } = await generate({ promptKey: "episode.speakers", variables: namingVariables(ctx), schema: SpeakerNamingSchema });
  return { named: verifyNaming(data, ctx, transcriptHaystack(ctx.segments)), usage };
}
```

- [ ] **Step 5: Run the tests and the ops-runner typecheck**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerNaming.test.ts && npm run typecheck 2>&1 | tail -3`
Expected: PASS; typecheck clean. If `generate({ ... schema: SpeakerNamingSchema })` raises TS2589 (two zod installs, g54), cast only the schema argument (`schema: SpeakerNamingSchema as unknown as ZodType<SpeakerNaming>`) and ledger the ruling.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/llm.ts ops-runner/src/podcastIndex/speakers/naming.ts ops-runner/src/__tests__/podcastIndexSpeakerNaming.test.ts
git commit -m "feat(podcast-index): speaker naming with verified quotes"
```

---

### Task 8: The scorer and its hard rules

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/score.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerScore.test.ts`

**Interfaces:**
- Consumes: `ResolverProfile`, `profileName`, `isPublicFigure` (Task 5); `fold`, `nameNorm` (Task 3); `ResolutionMethod` (Task 2).
- Produces: `WEIGHTS` (const), `type Feature = keyof typeof WEIGHTS`; `interface ScoreContext { nameNorm: string; spokenNorm: string; fullName: boolean; descriptor: string; credited: boolean; showCategories: string[]; hostIds: Set<string>; nomineeIds: Set<string>; priorIds: Set<string>; identifiedIds: Set<string>; noteHandleIds: Set<string>; noteLinkIds: Set<string>; showAliasIds: Set<string>; globalAliasIds: Set<string>; publicExactCount: number }`; `interface ScoredProfile { profile: ResolverProfile; score: number; method: ResolutionMethod | null; features: Feature[] }`; `scoreProfile(p: ResolverProfile, ctx: ScoreContext): ScoredProfile`; `type Decision = { kind: "link"; top: ScoredProfile; lead: number } | { kind: "tiebreak"; top: ScoredProfile; second: ScoredProfile } | { kind: "none" }`; `decide(scored: ScoredProfile[], threshold: number, margin: number): Decision`; `interface CandidateScore { profile_id: string; score: number; features: Feature[] }`; `topCandidates(scored: ScoredProfile[], n?: number): CandidateScore[]`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerScore.test.ts
import { decide, scoreProfile, topCandidates, type ScoreContext, type ScoredProfile } from "../podcastIndex/speakers/score";
import { prof } from "./helpers/speakerProfiles";

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  nameNorm: "dan mcclellan",
  spokenNorm: "dan mcclellan",
  fullName: true,
  descriptor: "",
  credited: false,
  showCategories: [],
  hostIds: new Set(),
  nomineeIds: new Set(),
  priorIds: new Set(),
  identifiedIds: new Set(),
  noteHandleIds: new Set(),
  noteLinkIds: new Set(),
  showAliasIds: new Set(),
  globalAliasIds: new Set(),
  publicExactCount: 1,
  ...over,
});
const dan = prof("p-dan", "Dan", "McClellan");
const fanDan = prof("p-fan", "Dan", "McClellan", { profile_type: "user", node_type: "fan" });
const dimon = prof("p-dimon", "Jamie", "Dimon");
const vernon = prof("p-vernon", "Jamie", "Vernon", { profile_type: "user", node_type: "fan" });

describe("scoreProfile", () => {
  it("a credited, unique public figure clears the bar by exact name", () => {
    const s = scoreProfile(dan, ctx({ credited: true }));
    expect(s.score).toBe(0.85);
    expect(s.method).toBe("exact_name");
    expect([...s.features].sort()).toEqual(["credited", "exactName", "publicFigure", "uniqueName"]);
  });

  it("HARD RULE single-token: a first name never resolves without a show alias, even to a nominee", () => {
    const s = scoreProfile(dimon, ctx({ nameNorm: "jamie dimon", spokenNorm: "jamie", fullName: false, nomineeIds: new Set(["p-dimon"]) }));
    expect(s.score).toBe(0);
  });

  it("a first name resolves through a show-scoped alias", () => {
    const s = scoreProfile(vernon, ctx({ nameNorm: "jamie", spokenNorm: "jamie", fullName: false, showAliasIds: new Set(["p-vernon"]), priorIds: new Set(["p-vernon"]) }));
    expect(s.score).toBe(0.85);
    expect(s.method).toBe("show_alias");
  });

  it("HARD RULE fan: a signed-up fan is never matched on name alone", () => {
    expect(scoreProfile(fanDan, ctx({ credited: true, publicExactCount: 0 })).score).toBe(0);
  });

  it("a fan named by a show-note handle can link", () => {
    const s = scoreProfile(fanDan, ctx({ noteHandleIds: new Set(["p-fan"]) }));
    expect(s.score).toBe(0.95);
    expect(s.method).toBe("x_handle");
  });

  it("a show-note handle counts only for a profile with that surname", () => {
    expect(scoreProfile(prof("p-bob", "Bob", "Roe"), ctx({ noteHandleIds: new Set(["p-bob"]) })).score).toBe(0);
  });

  it("a host on their own show is a strong name match", () => {
    const s = scoreProfile(prof("p-joe", "Joe", "Rogan"), ctx({ nameNorm: "joe rogan", spokenNorm: "joe rogan", hostIds: new Set(["p-joe"]) }));
    expect(s.method).toBe("host_registry");
    expect(s.score).toBe(0.95);
  });

  it("two public figures with one name lose the unique-name weight", () => {
    expect(scoreProfile(dan, ctx({ credited: true, publicExactCount: 2 })).score).toBe(0.7);
  });

  it("a profile the web search identified for this show links as web_search", () => {
    const s = scoreProfile(dan, ctx({ identifiedIds: new Set(["p-dan"]), publicExactCount: 0 }));
    expect(s.score).toBe(0.85);
    expect(s.method).toBe("web_search");
  });

  it("never exceeds 1", () => {
    const all = new Set(["p-dan"]);
    expect(scoreProfile(dan, ctx({ credited: true, noteHandleIds: all, hostIds: all, nomineeIds: all })).score).toBe(1);
  });
});

const sp = (id: string, score: number): ScoredProfile => ({ profile: prof(id, "A", "B"), score, method: "exact_name", features: ["exactName"] });

describe("decide", () => {
  it("links the leader when it clears the bar by the margin", () => {
    expect(decide([sp("b", 0.7), sp("a", 0.9)], 0.85, 0.15)).toMatchObject({ kind: "link", top: { profile: { id: "a" } } });
  });
  it("HARD RULE threshold: below the threshold nothing links", () => {
    expect(decide([sp("a", 0.84)], 0.85, 0.15).kind).toBe("none");
  });
  it("HARD RULE margin: too close to the runner-up goes to a tiebreak", () => {
    expect(decide([sp("a", 0.95), sp("b", 0.81)], 0.85, 0.15).kind).toBe("tiebreak");
  });
  it("a lead of exactly the margin links (no floating-point drift)", () => {
    expect(decide([sp("a", 0.95), sp("b", 0.8)], 0.85, 0.15).kind).toBe("link");
  });
  it("a zero score is not a runner-up", () => {
    expect(decide([sp("a", 0.85), sp("b", 0)], 0.85, 0.15).kind).toBe("link");
  });
});

describe("topCandidates", () => {
  it("keeps the three best non-zero scores for review", () => {
    expect(topCandidates([sp("a", 0.5), sp("b", 0), sp("c", 0.9), sp("d", 0.7), sp("e", 0.6)]).map((c) => c.profile_id)).toEqual(["c", "d", "e"]);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerScore.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Write the scorer**

```ts
// ops-runner/src/podcastIndex/speakers/score.ts
// Deterministic speaker-to-profile scoring (spec §6.2 Step 3). Pure. The
// WEIGHTS are initial values, tuned on the gold set. The HARD RULES are not
// weights: each line tagged "rule:" is removed by the mutation check in the
// plan and a named test fails when it is gone.
import type { ResolutionMethod } from "../../shared";
import { isPublicFigure, profileName, type ResolverProfile } from "./profiles";
import { fold, nameNorm } from "./text";

export const WEIGHTS = {
  handle: 0.95,
  link: 0.95,
  showAlias: 0.7,
  exactName: 0.45,
  globalAlias: 0.4,
  identified: 0.35,
  host: 0.3,
  nominee: 0.2,
  credited: 0.2,
  prior: 0.15,
  uniqueName: 0.15,
  publicFigure: 0.05,
  categoryOverlap: 0.05,
  bioOverlap: 0.05,
} as const;
export type Feature = keyof typeof WEIGHTS;

/** Identity features: something that says this profile IS this name. The strongest one is the base. */
const IDENTITY: Feature[] = ["handle", "link", "showAlias", "exactName", "globalAlias"];
const BONUS: Feature[] = ["identified", "host", "nominee", "credited", "prior", "uniqueName", "publicFigure", "categoryOverlap", "bioOverlap"];

export interface ScoreContext {
  /** nameNorm of the verified name. */
  nameNorm: string;
  /** What the episode actually said: the full name, or the one token it used. */
  spokenNorm: string;
  fullName: boolean;
  descriptor: string;
  /** The full name appears in the title or description. */
  credited: boolean;
  showCategories: string[];
  hostIds: Set<string>;
  nomineeIds: Set<string>;
  priorIds: Set<string>;
  identifiedIds: Set<string>;
  noteHandleIds: Set<string>;
  noteLinkIds: Set<string>;
  showAliasIds: Set<string>;
  globalAliasIds: Set<string>;
  /** Public figures whose name equals nameNorm. */
  publicExactCount: number;
}

export interface ScoredProfile {
  profile: ResolverProfile;
  score: number;
  method: ResolutionMethod | null;
  features: Feature[];
}

export interface CandidateScore {
  profile_id: string;
  score: number;
  features: Feature[];
}

const words4 = (s: string) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
const lastToken = (s: string) => s.split(" ").filter(Boolean).pop() ?? "";
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function scoreProfile(p: ResolverProfile, ctx: ScoreContext): ScoredProfile {
  const pNorm = nameNorm(profileName(p));
  // A handle or link in the notes says this person is in the episode, not
  // that they are THIS voice: it counts only when the surname matches too.
  const sameSurname = pNorm !== "" && lastToken(pNorm) === lastToken(ctx.nameNorm);
  const exactName = ctx.fullName && pNorm === ctx.nameNorm;
  const f: Record<Feature, boolean> = {
    handle: ctx.noteHandleIds.has(p.id) && sameSurname,
    link: ctx.noteLinkIds.has(p.id) && sameSurname,
    showAlias: ctx.showAliasIds.has(p.id),
    exactName,
    globalAlias: ctx.globalAliasIds.has(p.id),
    identified: ctx.identifiedIds.has(p.id),
    host: ctx.hostIds.has(p.id),
    nominee: ctx.nomineeIds.has(p.id),
    credited: ctx.credited && exactName,
    prior: ctx.priorIds.has(p.id),
    uniqueName: exactName && ctx.publicExactCount === 1 && isPublicFigure(p),
    publicFigure: isPublicFigure(p),
    categoryOverlap: (p.categories ?? []).some((c) => ctx.showCategories.includes(c)),
    bioOverlap: words4(ctx.descriptor).some((w) => words4(p.bio ?? "").includes(w)),
  };
  const none: ScoredProfile = { profile: p, score: 0, method: null, features: [] };
  const tokens = ctx.spokenNorm.split(" ").filter(Boolean).length;

  if (!(f.handle || f.link || f.showAlias || f.exactName || (f.globalAlias && tokens >= 2))) return none;
  if (tokens < 2 && !f.showAlias) return none; // rule:single-token
  if (!f.handle && !f.link && !f.showAlias && !(f.host || f.nominee || f.publicFigure)) return none; // rule:fan

  const base = Math.max(...IDENTITY.map((k) => (f[k] ? WEIGHTS[k] : 0)));
  const bonus = BONUS.reduce((sum, k) => sum + (f[k] ? WEIGHTS[k] : 0), 0);
  const method: ResolutionMethod = f.handle
    ? "x_handle"
    : f.link
      ? "notes_link"
      : f.showAlias
        ? "show_alias"
        : f.identified
          ? "web_search"
          : f.host && f.exactName
            ? "host_registry"
            : f.exactName
              ? "exact_name"
              : "alias";
  return {
    profile: p,
    score: Math.min(1, round3(base + bonus)),
    method,
    features: (Object.keys(f) as Feature[]).filter((k) => f[k]),
  };
}

export type Decision =
  | { kind: "link"; top: ScoredProfile; lead: number }
  | { kind: "tiebreak"; top: ScoredProfile; second: ScoredProfile }
  | { kind: "none" };

export function decide(scored: ScoredProfile[], threshold: number, margin: number): Decision {
  const ranked = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.profile.id.localeCompare(b.profile.id));
  const [top, second] = ranked;
  if (!top) return { kind: "none" };
  if (top.score < threshold) return { kind: "none" }; // rule:threshold
  const lead = round3(top.score - (second?.score ?? 0));
  if (second && lead < margin) return { kind: "tiebreak", top, second }; // rule:margin
  return { kind: "link", top, lead };
}

export function topCandidates(scored: ScoredProfile[], n = 3): CandidateScore[] {
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.profile.id.localeCompare(b.profile.id))
    .slice(0, n)
    .map((s) => ({ profile_id: s.profile.id, score: s.score, features: s.features }));
}
```

- [ ] **Step 4: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerScore.test.ts`
Expected: PASS.

- [ ] **Step 5: Mutation-check every hard rule**

Each tagged line is removed in turn; the score tests must fail, and fail on the rule's own test (an assertion, not a compile error). The file is restored with `cp`, never `git checkout` (g93).

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner
M=../.superpowers/sdd/2026-10-15-podcast-index-p3-speakers/mut; mkdir -p "$M"
F=src/podcastIndex/speakers/score.ts
for tag in single-token fan threshold margin; do
  cp "$F" "$M/score.ts.bak"
  sed -i '' "/rule:$tag/d" "$F"
  npx jest src/__tests__/podcastIndexSpeakerScore.test.ts > "$M/$tag.log" 2>&1; echo "$tag exit $?"
  grep "✕" "$M/$tag.log" | head -3
  cp "$M/score.ts.bak" "$F"
done
grep -c "rule:" "$F"
```

Expected: every tag prints `exit 1` with its own test among the failures (`single-token` → "HARD RULE single-token…"; `fan` → "HARD RULE fan…"; `threshold` → "HARD RULE threshold…"; `margin` → "HARD RULE margin…"); the final count is `4`. Ledger the four results.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/score.ts ops-runner/src/__tests__/podcastIndexSpeakerScore.test.ts
git commit -m "feat(podcast-index): speaker scoring with mutation-checked hard rules"
```

---

### Task 9: Resolution — one profile per episode, and the tiebreak

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/tiebreak.ts`
- Create: `ops-runner/src/podcastIndex/speakers/resolve.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerResolve.test.ts`

**Interfaces:**
- Consumes: `scoreProfile`, `decide`, `topCandidates`, `ScoreContext`, `CandidateScore` (Task 8); `Generate`, `LlmUsage` (Task 7); `SpeakerTiebreakSchema` (Task 2).
- Produces (`tiebreak.ts`): `interface TiebreakInput { name: string; descriptor: string; evidence: string; showName: string; episodeTitle: string }`; `breakTie(generate: Generate, input: TiebreakInput, a: ResolverProfile, b: ResolverProfile): Promise<{ profileId: string | null; usage: LlmUsage }>`.
- Produces (`resolve.ts`): `interface LabelToResolve { label: string; ctx: ScoreContext; pool: ResolverProfile[]; tiebreakInput: TiebreakInput }`; `interface Resolved { label: string; profileId: string | null; resolution: "resolved" | "ambiguous" | "unmatched"; method: ResolutionMethod | null; confidence: number | null; candidates: CandidateScore[] }`; `type Tiebreak = (input: TiebreakInput, a: ResolverProfile, b: ResolverProfile) => Promise<string | null>`; `resolveLabels(items: LabelToResolve[], opts: { threshold: number; margin: number; taken: Set<string> }, tiebreak: Tiebreak): Promise<Resolved[]>` (same order as `items`).

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerResolve.test.ts
import type { Generate } from "../podcastIndex/speakers/llm";
import { resolveLabels, type LabelToResolve } from "../podcastIndex/speakers/resolve";
import type { ScoreContext } from "../podcastIndex/speakers/score";
import { breakTie } from "../podcastIndex/speakers/tiebreak";
import { prof } from "./helpers/speakerProfiles";

const dan = prof("p-dan", "Dan", "McClellan", { bio: "Bible scholar" });
const otherDan = prof("p-dan2", "Dan", "McClellan", { bio: "Baseball coach" });

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  nameNorm: "dan mcclellan", spokenNorm: "dan mcclellan", fullName: true, descriptor: "", credited: true, showCategories: [],
  hostIds: new Set(), nomineeIds: new Set(), priorIds: new Set(), identifiedIds: new Set(),
  noteHandleIds: new Set(), noteLinkIds: new Set(), showAliasIds: new Set(), globalAliasIds: new Set(), publicExactCount: 1,
  ...over,
});
const item = (label: string, pool = [dan], over: Partial<ScoreContext> = {}): LabelToResolve => ({
  label, ctx: ctx(over), pool,
  tiebreakInput: { name: "Dan McClellan", descriptor: "Bible scholar", evidence: "with Dan McClellan", showName: "JRE", episodeTitle: "#2562" },
});
const OPTS = { threshold: 0.85, margin: 0.15 };

describe("resolveLabels", () => {
  it("HARD RULE one-per-episode: a profile links to one label; the other stays unmatched", async () => {
    const out = await resolveLabels([item("S1"), item("S2")], { ...OPTS, taken: new Set() }, jest.fn());
    expect(out.map((r) => [r.label, r.resolution, r.profileId])).toEqual([["S1", "resolved", "p-dan"], ["S2", "unmatched", null]]);
  });

  it("a locked row's profile is already taken", async () => {
    const [r] = await resolveLabels([item("S1")], { ...OPTS, taken: new Set(["p-dan"]) }, jest.fn());
    expect(r.resolution).toBe("unmatched");
    expect(r.candidates.map((c) => c.profile_id)).toEqual(["p-dan"]);
  });

  it("a close call goes to the tiebreak and links its pick", async () => {
    const tiebreak = jest.fn(async () => "p-dan2");
    // Two public Dan McClellans: one a host (0.8), one a nominee seen before (0.85). Lead 0.05.
    const [r] = await resolveLabels(
      [item("S1", [dan, otherDan], { credited: false, publicExactCount: 2, hostIds: new Set(["p-dan"]), nomineeIds: new Set(["p-dan2"]), priorIds: new Set(["p-dan2"]) })],
      { ...OPTS, taken: new Set() },
      tiebreak,
    );
    expect(tiebreak).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ resolution: "resolved", profileId: "p-dan2", method: "llm_tiebreak", confidence: 0.85 });
  });

  it("a tiebreak answer of neither makes the row ambiguous, with both candidates for review", async () => {
    const [r] = await resolveLabels(
      [item("S1", [dan, otherDan], { credited: false, publicExactCount: 2, hostIds: new Set(["p-dan"]), nomineeIds: new Set(["p-dan2"]), priorIds: new Set(["p-dan2"]) })],
      { ...OPTS, taken: new Set() },
      async () => null,
    );
    expect(r).toMatchObject({ resolution: "ambiguous", profileId: null });
    expect(r.candidates.map((c) => c.profile_id)).toEqual(["p-dan2", "p-dan"]);
  });

  it("returns results in the order the labels were given", async () => {
    const strong = item("S9", [dan], { hostIds: new Set(["p-dan"]) });
    const out = await resolveLabels([item("S1", []), strong], { ...OPTS, taken: new Set() }, jest.fn());
    expect(out.map((r) => r.label)).toEqual(["S1", "S9"]);
  });
});

describe("breakTie", () => {
  it("maps A and B to profile ids and null to neither", async () => {
    const usage = { provider: "claude", model: "m", tokensIn: 10, tokensOut: 2 };
    const g = (choice: "A" | "B" | null) => (async () => ({ data: { choice, reason: "" }, usage })) as unknown as Generate;
    const input = item("S1").tiebreakInput;
    expect((await breakTie(g("A"), input, dan, otherDan)).profileId).toBe("p-dan");
    expect((await breakTie(g("B"), input, dan, otherDan)).profileId).toBe("p-dan2");
    expect((await breakTie(g(null), input, dan, otherDan)).profileId).toBeNull();
  });

  it("sends each option's name, handle and bio", async () => {
    const generate = jest.fn(async () => ({ data: { choice: null, reason: "" }, usage: { provider: "c", model: null, tokensIn: 0, tokensOut: 0 } }));
    await breakTie(generate as unknown as Generate, item("S1").tiebreakInput, prof("a", "Dan", "McClellan", { x_handle: "@dan", bio: "Bible scholar" }), otherDan);
    const vars = (generate.mock.calls[0] as unknown as [{ promptKey: string; variables: Record<string, string> }])[0];
    expect(vars.promptKey).toBe("speakers.resolve_tiebreak");
    expect(vars.variables.option_a).toBe("Dan McClellan (@dan): Bible scholar");
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerResolve.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Write the tiebreak**

```ts
// ops-runner/src/podcastIndex/speakers/tiebreak.ts
// Spec §6.2 Step 3: two candidates over the threshold but too close. One LLM
// call sees both bios and the episode's quote and returns one profile or
// neither. "Neither" leaves the row ambiguous for an admin.
import { SpeakerTiebreakSchema } from "../../shared";
import type { Generate, LlmUsage } from "./llm";
import { profileName, type ResolverProfile } from "./profiles";

export interface TiebreakInput {
  name: string;
  descriptor: string;
  evidence: string;
  showName: string;
  episodeTitle: string;
}

const BIO_CHARS = 400;
const option = (p: ResolverProfile) =>
  `${profileName(p)}${p.x_handle ? ` (${p.x_handle})` : ""}: ${(p.bio ?? "no bio").slice(0, BIO_CHARS)}`;

export async function breakTie(
  generate: Generate,
  input: TiebreakInput,
  a: ResolverProfile,
  b: ResolverProfile,
): Promise<{ profileId: string | null; usage: LlmUsage }> {
  const { data, usage } = await generate({
    promptKey: "speakers.resolve_tiebreak",
    schema: SpeakerTiebreakSchema,
    variables: {
      name: input.name,
      descriptor: input.descriptor || "(nothing)",
      evidence: input.evidence,
      show_name: input.showName,
      episode_title: input.episodeTitle,
      option_a: option(a),
      option_b: option(b),
    },
  });
  return { profileId: data.choice === "A" ? a.id : data.choice === "B" ? b.id : null, usage };
}
```

- [ ] **Step 4: Write the resolver**

```ts
// ops-runner/src/podcastIndex/speakers/resolve.ts
// Spec §6.2 Step 3: score every label's pool, then assign by score, highest
// first, so a profile can belong to only one voice per episode. Locked rows'
// profiles arrive already taken.
import type { ResolutionMethod } from "../../shared";
import type { ResolverProfile } from "./profiles";
import { decide, scoreProfile, topCandidates, type CandidateScore, type ScoreContext, type ScoredProfile } from "./score";
import type { TiebreakInput } from "./tiebreak";

export interface LabelToResolve {
  label: string;
  ctx: ScoreContext;
  pool: ResolverProfile[];
  tiebreakInput: TiebreakInput;
}

export interface Resolved {
  label: string;
  profileId: string | null;
  resolution: "resolved" | "ambiguous" | "unmatched";
  method: ResolutionMethod | null;
  confidence: number | null;
  candidates: CandidateScore[];
}

export type Tiebreak = (input: TiebreakInput, a: ResolverProfile, b: ResolverProfile) => Promise<string | null>;

const best = (scored: ScoredProfile[]) => scored.reduce((m, s) => Math.max(m, s.score), 0);

function uniqueById(pool: ResolverProfile[]): ResolverProfile[] {
  const seen = new Map<string, ResolverProfile>();
  for (const p of pool) if (!seen.has(p.id)) seen.set(p.id, p);
  return Array.from(seen.values());
}

export async function resolveLabels(
  items: LabelToResolve[],
  opts: { threshold: number; margin: number; taken: Set<string> },
  tiebreak: Tiebreak,
): Promise<Resolved[]> {
  const scoredItems = items
    .map((it) => ({ it, scored: uniqueById(it.pool).map((p) => scoreProfile(p, it.ctx)) }))
    .sort((a, b) => best(b.scored) - best(a.scored) || a.it.label.localeCompare(b.it.label));
  const taken = new Set(opts.taken);
  const out = new Map<string, Resolved>();

  for (const { it, scored } of scoredItems) {
    const candidates = topCandidates(scored);
    const unresolved = (resolution: "ambiguous" | "unmatched"): Resolved => ({ label: it.label, profileId: null, resolution, method: null, confidence: null, candidates });
    let open = scored;
    open = open.filter((s) => !taken.has(s.profile.id)); // rule:one-per-episode
    const d = decide(open, opts.threshold, opts.margin);

    if (d.kind === "link") {
      taken.add(d.top.profile.id);
      out.set(it.label, { label: it.label, profileId: d.top.profile.id, resolution: "resolved", method: d.top.method, confidence: d.top.score, candidates });
    } else if (d.kind === "tiebreak") {
      const pick = await tiebreak(it.tiebreakInput, d.top.profile, d.second.profile);
      const chosen = pick === d.top.profile.id ? d.top : pick === d.second.profile.id ? d.second : null;
      if (chosen && !taken.has(chosen.profile.id)) {
        taken.add(chosen.profile.id);
        out.set(it.label, { label: it.label, profileId: chosen.profile.id, resolution: "resolved", method: "llm_tiebreak", confidence: chosen.score, candidates });
      } else {
        out.set(it.label, unresolved("ambiguous"));
      }
    } else {
      out.set(it.label, unresolved("unmatched"));
    }
  }
  return items.map((it) => out.get(it.label) as Resolved);
}
```

- [ ] **Step 5: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerResolve.test.ts`
Expected: PASS.

- [ ] **Step 6: Mutation-check one profile per episode**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner
M=../.superpowers/sdd/2026-10-15-podcast-index-p3-speakers/mut; mkdir -p "$M"
F=src/podcastIndex/speakers/resolve.ts
cp "$F" "$M/resolve.ts.bak"
sed -i '' "/rule:one-per-episode/d" "$F"
npx jest src/__tests__/podcastIndexSpeakerResolve.test.ts > "$M/one-per-episode.log" 2>&1; echo "one-per-episode exit $?"
grep "✕" "$M/one-per-episode.log" | head -3
cp "$M/resolve.ts.bak" "$F"
grep -c "rule:one-per-episode" "$F"
```

Expected: `exit 1` with "HARD RULE one-per-episode…" and "a locked row's profile is already taken" among the failures; the final count is `1`.

- [ ] **Step 7: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/tiebreak.ts ops-runner/src/podcastIndex/speakers/resolve.ts ops-runner/src/__tests__/podcastIndexSpeakerResolve.test.ts
git commit -m "feat(podcast-index): one profile per episode and the LLM tiebreak"
```

---

### Task 10: The planner — from transcript to rows, with eligibility

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/eligibility.ts`
- Create: `ops-runner/src/podcastIndex/speakers/plan.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerPlan.test.ts`

**Interfaces:**
- Consumes: `SpeakerRepo`, `IdentifyState` (Task 6); `buildCandidates` (Task 5); `labelStats` (Task 4); `nameLabels` (Task 7); `resolveLabels`, `LabelToResolve`, `breakTie` (Task 9); `ScoreContext`, `CandidateScore` (Task 8); text helpers (Task 3); `JobFailure` (`ops-runner/src/podcastIndex/jobs/failure.ts`).
- Produces (`eligibility.ts`): `interface EligibilityInput { role: SpeakerRole; name: string | null; spokenNorm: string | null; fullName: boolean; speakingMs: number; credited: boolean }`; `identifyEligible(row: EligibilityInput, minSpeakingMs: number, tracked: boolean): boolean`.
- Produces (`plan.ts`): `interface PlannedRow { label: string; name: string; name_norm: string; role: SpeakerRole; speaking_ms: number; turns: number; first_spoken_ms: number; name_source: NameSource; profile_id: string | null; resolution: SpeakerResolution; resolution_method: ResolutionMethod | null; confidence: number | null; candidates: CandidateScore[] | null; evidence: string | null; descriptor: string | null; identity: unknown }` (exactly the `write_episode_speakers` row keys); `interface IdentifyRequest { podcast_id: string; name_norm: string; name: string; descriptor: string | null; episode_id: string }`; `interface EpisodeSpeakerPlan { episodeId: string; podcastId: string; rows: PlannedRow[]; speakerMap: Record<string, string>; identify: IdentifyRequest[]; usage: LlmUsage[]; skipped: "no_segments" | "all_locked" | null }`; `interface PlanDeps { repo: SpeakerRepo; generate: Generate; settings: SpeakerSettings; warn?: (message: string, data: Record<string, unknown>) => void }`; `planEpisodeSpeakers(deps: PlanDeps, episodeId: string): Promise<EpisodeSpeakerPlan>`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerPlan.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import { identifyEligible } from "../podcastIndex/speakers/eligibility";
import type { SpeakerSegment } from "../podcastIndex/speakers/labels";
import type { Generate } from "../podcastIndex/speakers/llm";
import { planEpisodeSpeakers, type PlanDeps } from "../podcastIndex/speakers/plan";
import type { ResolverProfile } from "../podcastIndex/speakers/profiles";
import type { IdentifyState, SpeakerEpisode, SpeakerRepo } from "../podcastIndex/speakers/repo";
import type { SpeakerNaming } from "../shared";
import { speakerSettings } from "./helpers/indexSettings";
import { prof } from "./helpers/speakerProfiles";

const MIN = 60_000;
const joe = prof("p-joe", "Joe", "Rogan");
const dan = prof("p-dan", "Dan", "McClellan", { x_handle: "@danmcclellan" });
const EP: SpeakerEpisode = {
  id: "e1", podcast_id: "pod", title: "#2562 - Dan McClellan", description: "Dan McClellan is a scholar. Follow @danmcclellan",
  date_published: "2026-10-07T17:00:00Z", podcast_name: "The Joe Rogan Experience", podcast_categories: [],
};
const seg = (idx: number, start: number, end: number, label: string, text: string): SpeakerSegment => ({
  idx, start_ms: start, end_ms: end, speaker: `Speaker ${label.slice(1)}`, speaker_label: label, text,
});
const SEGS = [
  seg(0, 0, MIN, "S0", "Welcome back. I'm Joe Rogan, and I'm here with Dan McClellan."),
  seg(1, MIN, 11 * MIN, "S1", "Thanks for having me, Joe."),
  seg(2, 11 * MIN, 12 * MIN, "S0", "Jamie, pull that up."),
  seg(3, 12 * MIN, 13 * MIN, "S2", "Pulling it up now."),
];
type Item = SpeakerNaming["speakers"][number];
const it_ = (over: Partial<Item>): Item => ({ label: "S0", candidate_key: null, name: null, role: "unknown", confidence: 0.9, descriptor: "", evidence: "", ...over });
const DEFAULT_REPLY: Item[] = [
  it_({ label: "S0", candidate_key: "c1", role: "host", evidence: "I'm Joe Rogan" }),
  it_({ label: "S1", candidate_key: "c2", role: "guest", evidence: "I'm here with Dan McClellan", descriptor: "Bible scholar" }),
  it_({ label: "S2", name: "Jamie", role: "producer", evidence: "Jamie, pull that up." }),
];

function repo(over: Partial<SpeakerRepo> & { states?: IdentifyState[]; byName?: Record<string, ResolverProfile[]> } = {}): SpeakerRepo {
  const byName = over.byName ?? { "Joe Rogan": [joe], "Dan McClellan": [dan] };
  return {
    loadEpisode: jest.fn(async () => EP),
    loadSegments: jest.fn(async () => SEGS),
    loadHosts: jest.fn(async () => [joe]),
    loadPriorProfiles: jest.fn(async () => []),
    loadNominees: jest.fn(async () => []),
    loadShowAliases: jest.fn(async () => []),
    loadGlobalAliases: jest.fn(async () => []),
    loadIdentifyStates: jest.fn(async () => over.states ?? []),
    loadProfiles: jest.fn(async () => []),
    findProfilesByName: jest.fn(async (names: string[]) => names.flatMap((n) => byName[n] ?? [])),
    findProfilesByHandles: jest.fn(async (h: string[]) => (h.includes("danmcclellan") ? [dan] : [])),
    findProfilesBySlugs: jest.fn(async () => []),
    loadExistingRows: jest.fn(async () => []),
    isTracked: jest.fn(async () => true),
    ...over,
  };
}
const usage = { provider: "claude", model: "claude-haiku-4-5", tokensIn: 100, tokensOut: 10 };
const gen = (items: Item[] = DEFAULT_REPLY, tiebreak: unknown = { choice: null, reason: "" }) =>
  jest.fn(async (args: { promptKey: string }) =>
    args.promptKey === "episode.speakers" ? { data: { speakers: items }, usage } : { data: tiebreak, usage },
  ) as unknown as Generate & jest.Mock;
const deps = (r: SpeakerRepo, g: Generate = gen(), over: Partial<PlanDeps> = {}): PlanDeps => ({ repo: r, generate: g, settings: speakerSettings(), ...over });

describe("identifyEligible", () => {
  const base = { role: "guest" as const, name: "Bart Ehrman", spokenNorm: "bart ehrman", fullName: true, speakingMs: 10 * MIN, credited: false };
  it("a named guest who spoke five minutes on a tracked show is eligible", () => expect(identifyEligible(base, 5 * MIN, true)).toBe(true));
  it("a credited guest is eligible even when brief", () => expect(identifyEligible({ ...base, speakingMs: MIN, credited: true }, 5 * MIN, true)).toBe(true));
  it.each([
    ["untracked show", { ...base }, false],
    ["a host", { ...base, role: "host" as const }, true],
    ["a first name only", { ...base, fullName: false, spokenNorm: "bart" }, true],
    ["a brief uncredited voice", { ...base, speakingMs: MIN }, true],
  ])("%s is not eligible", (_l, row, tracked) => expect(identifyEligible(row, 5 * MIN, tracked as boolean)).toBe(false));
});

describe("planEpisodeSpeakers", () => {
  it("links the host and the noted guest, keeps a first name unlinked, and maps every label", async () => {
    const plan = await planEpisodeSpeakers(deps(repo()), "e1");
    expect(plan.rows.map((r) => [r.label, r.name, r.resolution, r.profile_id, r.resolution_method])).toEqual([
      ["S0", "Joe Rogan", "resolved", "p-joe", "host_registry"],
      ["S1", "Dan McClellan", "resolved", "p-dan", "x_handle"],
      ["S2", "Jamie", "unmatched", null, null],
    ]);
    expect(plan.speakerMap).toEqual({ S0: "Joe Rogan", S1: "Dan McClellan", S2: "Jamie" });
    expect(plan.rows[1]).toMatchObject({ speaking_ms: 10 * MIN, turns: 1, name_source: "title", descriptor: "Bible scholar" });
    expect(plan.identify).toEqual([]);
    expect(plan.usage).toHaveLength(1);
  });

  it("queues an eligible unknown guest once and marks the row identifying", async () => {
    const r = repo({ byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const reply = [it_({ label: "S0", candidate_key: "c1", role: "host", evidence: "I'm Joe Rogan" }), it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman", descriptor: "New Testament scholar" })];
    const plan = await planEpisodeSpeakers(deps(r, gen(reply)), "e1");
    expect(plan.rows.find((x) => x.label === "S1")).toMatchObject({ resolution: "identifying", profile_id: null });
    expect(plan.identify).toEqual([{ podcast_id: "pod", name_norm: "bart ehrman", name: "Bart Ehrman", descriptor: "New Testament scholar", episode_id: "e1" }]);
  });

  it.each([
    ["not_found", { status: "done", outcome: "not_found" }, "not_found"],
    ["needs_review", { status: "done", outcome: "needs_review", identity: { person: { name: "Bart Ehrman" } } }, "needs_review"],
    ["in flight", { status: "running", outcome: null }, "identifying"],
    ["failed", { status: "failed", outcome: null }, "unmatched"],
  ])("reuses an earlier identification (%s) instead of queueing again", async (_l, state, want) => {
    const states = [{ name_norm: "bart ehrman", profile_id: null, identity: null, ...state } as IdentifyState];
    const r = repo({ states, byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const reply = [it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman" })];
    const plan = await planEpisodeSpeakers(deps(r, gen(reply)), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe(want);
    expect(plan.identify).toEqual([]);
    if (want === "needs_review") expect(plan.rows.find((x) => x.label === "S1")?.identity).toEqual({ person: { name: "Bart Ehrman" } });
  });

  it("never queues a guest on an untracked show", async () => {
    const r = repo({ isTracked: jest.fn(async () => false), byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const plan = await planEpisodeSpeakers(deps(r, gen([it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman" })])), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe("unmatched");
    expect(plan.identify).toEqual([]);
  });

  it("leaves a locked label alone, keeps its name in the map and its profile taken", async () => {
    const r = repo({ loadExistingRows: jest.fn(async () => [{ id: "r1", label: "S1", name: "Dan McClellan (admin)", profile_id: "p-dan", locked: true }]) });
    const g = gen([it_({ label: "S0", candidate_key: "c2", role: "guest", evidence: "I'm here with Dan McClellan" })]);
    const plan = await planEpisodeSpeakers(deps(r, g), "e1");
    expect(plan.rows.map((x) => x.label)).toEqual(["S0", "S2"]);
    expect(plan.rows[0]).toMatchObject({ resolution: "unmatched", profile_id: null });
    expect(plan.speakerMap.S1).toBe("Dan McClellan (admin)");
    const labelsVar = (g.mock.calls[0] as unknown as [{ variables: Record<string, string> }])[0].variables.labels;
    expect(labelsVar).not.toContain("S1");
  });

  it("an unnamed label keeps its diarization name", async () => {
    const plan = await planEpisodeSpeakers(deps(repo(), gen([])), "e1");
    expect(plan.rows[2]).toMatchObject({ label: "S2", name: "Speaker 2", name_norm: "speaker 2", resolution: "unnamed", name_source: "transcript" });
    expect(plan.speakerMap.S2).toBe("Speaker 2");
  });

  it("a failed tiebreak leaves the row ambiguous and says so", async () => {
    const dan2 = prof("p-dan2", "Dan", "McClellan");
    const warn = jest.fn();
    const g = jest.fn(async (args: { promptKey: string }) => {
      if (args.promptKey === "speakers.resolve_tiebreak") throw new Error("provider down");
      return { data: { speakers: [it_({ label: "S1", name: "Dan McClellan", role: "guest", evidence: "I'm here with Dan McClellan" })] }, usage };
    }) as unknown as Generate;
    const r = repo({
      byName: { "Dan McClellan": [dan, dan2] },
      findProfilesByHandles: jest.fn(async () => []),
      loadHosts: jest.fn(async () => [dan]),
      loadNominees: jest.fn(async () => [dan2]),
      loadPriorProfiles: jest.fn(async () => [dan2]),
      loadEpisode: jest.fn(async () => ({ ...EP, title: "Episode 9", description: null })),
    });
    const plan = await planEpisodeSpeakers(deps(r, g, { warn }), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe("ambiguous");
    expect(warn).toHaveBeenCalledWith("podcast-index: tiebreak failed, leaving the row ambiguous", expect.objectContaining({ episode: "e1" }));
  });

  it("skips an episode with no segments and fails permanently on a missing episode", async () => {
    expect((await planEpisodeSpeakers(deps(repo({ loadSegments: jest.fn(async () => []) })), "e1")).skipped).toBe("no_segments");
    await expect(planEpisodeSpeakers(deps(repo({ loadEpisode: jest.fn(async () => null) })), "e1")).rejects.toBeInstanceOf(JobFailure);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerPlan.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Write the eligibility rule**

```ts
// ops-runner/src/podcastIndex/speakers/eligibility.ts
// Spec §6.2 Step 5: who may be sent to the web search and, through it, become
// a new profile. The evidence quote is verified for every named label by
// construction (naming.ts), so it is not re-checked here.
import { APPEARANCE_ROLES, type SpeakerRole } from "../../shared";
import { isJunkName } from "./text";

export interface EligibilityInput {
  role: SpeakerRole;
  name: string | null;
  spokenNorm: string | null;
  fullName: boolean;
  speakingMs: number;
  /** The full name appears in the title or description. */
  credited: boolean;
}

export function identifyEligible(row: EligibilityInput, minSpeakingMs: number, tracked: boolean): boolean {
  if (!tracked || !row.name || !row.spokenNorm) return false;
  if (!APPEARANCE_ROLES.includes(row.role)) return false;
  if (!row.fullName || row.spokenNorm.split(" ").length < 2 || isJunkName(row.name)) return false;
  return row.speakingMs >= minSpeakingMs || row.credited;
}
```

- [ ] **Step 4: Write the planner**

```ts
// ops-runner/src/podcastIndex/speakers/plan.ts
// Spec §6.2 Steps 1–3 and the Step 5 eligibility check for one episode, with
// no writes. The speakers job writes the plan (write.ts); the gold evaluation
// script only reads it.
import type { NameSource, ResolutionMethod, SpeakerResolution, SpeakerRole, SpeakerSettings } from "../../shared";
import { JobFailure } from "../jobs/failure";
import { buildCandidates } from "./candidates";
import { identifyEligible } from "./eligibility";
import { labelStats, type LabelStat } from "./labels";
import type { Generate, LlmUsage } from "./llm";
import { nameLabels } from "./naming";
import { isPublicFigure, profileName, type ResolverProfile } from "./profiles";
import type { IdentifyState, SpeakerRepo } from "./repo";
import { resolveLabels, type LabelToResolve, type Resolved, type Tiebreak } from "./resolve";
import type { CandidateScore, ScoreContext } from "./score";
import { breakTie } from "./tiebreak";
import { creditedIn, extractDlogosSlugs, extractXHandles, nameNorm } from "./text";

/** One row for write_episode_speakers: the keys are its JSON contract. */
export interface PlannedRow {
  label: string;
  name: string;
  name_norm: string;
  role: SpeakerRole;
  speaking_ms: number;
  turns: number;
  first_spoken_ms: number;
  name_source: NameSource;
  profile_id: string | null;
  resolution: SpeakerResolution;
  resolution_method: ResolutionMethod | null;
  confidence: number | null;
  candidates: CandidateScore[] | null;
  evidence: string | null;
  descriptor: string | null;
  identity: unknown;
}

export interface IdentifyRequest {
  podcast_id: string;
  name_norm: string;
  name: string;
  descriptor: string | null;
  episode_id: string;
}

export interface EpisodeSpeakerPlan {
  episodeId: string;
  podcastId: string;
  rows: PlannedRow[];
  speakerMap: Record<string, string>;
  identify: IdentifyRequest[];
  usage: LlmUsage[];
  skipped: "no_segments" | "all_locked" | null;
}

export interface PlanDeps {
  repo: SpeakerRepo;
  generate: Generate;
  settings: SpeakerSettings;
  warn?: (message: string, data: Record<string, unknown>) => void;
}

const idSet = (profiles: ResolverProfile[]) => new Set(profiles.map((p) => p.id));

export async function planEpisodeSpeakers(deps: PlanDeps, episodeId: string): Promise<EpisodeSpeakerPlan> {
  const { repo, settings } = deps;
  const ep = await repo.loadEpisode(episodeId);
  if (!ep) throw new JobFailure("episode_missing", "episode not found", true);
  const plan: EpisodeSpeakerPlan = { episodeId, podcastId: ep.podcast_id, rows: [], speakerMap: {}, identify: [], usage: [], skipped: null };

  const segments = await repo.loadSegments(episodeId);
  const stats = labelStats(segments);
  if (stats.length === 0) return { ...plan, skipped: "no_segments" };

  // Admin decisions stand: a locked row keeps its name, and its profile is taken.
  const locked = (await repo.loadExistingRows(episodeId)).filter((r) => r.locked && r.label);
  for (const r of locked) plan.speakerMap[r.label as string] = r.name;
  const lockedLabels = new Set(locked.map((r) => r.label as string));
  const open = stats.filter((s) => !lockedLabels.has(s.label));
  if (open.length === 0) return { ...plan, skipped: "all_locked" };

  const [hosts, prior, nominees, showAliases, states, noteHandles, noteLinks, tracked] = await Promise.all([
    repo.loadHosts(ep.podcast_id),
    repo.loadPriorProfiles(ep.podcast_id, ep.id),
    repo.loadNominees(ep.podcast_id),
    repo.loadShowAliases(ep.podcast_id),
    repo.loadIdentifyStates(ep.podcast_id),
    repo.findProfilesByHandles(extractXHandles(ep.description)),
    repo.findProfilesBySlugs(extractDlogosSlugs(ep.description)),
    repo.isTracked(ep.podcast_id),
  ]);
  const identifiedIds = states
    .filter((s) => s.status === "done" && s.outcome === "linked" && s.profile_id)
    .map((s) => s.profile_id as string);
  const identified = await repo.loadProfiles(identifiedIds);

  const candidates = buildCandidates({ hosts, noteHandles, noteLinks, nominees, prior, identified, showAliases, title: ep.title, description: ep.description });
  const naming = await nameLabels(deps.generate, {
    podcastName: ep.podcast_name ?? "",
    title: ep.title,
    description: ep.description,
    candidates,
    stats: open,
    segments,
  });
  plan.usage.push(naming.usage);

  const named = naming.named.filter((n) => n.name);
  const [byName, globalAliases] = await Promise.all([
    repo.findProfilesByName(Array.from(new Set(named.filter((n) => n.fullName).map((n) => n.name as string)))),
    repo.loadGlobalAliases(Array.from(new Set(named.flatMap((n) => [nameNorm(n.name as string), n.spokenNorm as string])))),
  ]);
  const profiles = new Map<string, ResolverProfile>();
  for (const p of [...hosts, ...noteHandles, ...noteLinks, ...nominees, ...prior, ...identified, ...showAliases.map((a) => a.profile), ...byName, ...globalAliases.map((a) => a.profile)]) {
    if (!profiles.has(p.id)) profiles.set(p.id, p);
  }
  const pool = Array.from(profiles.values());
  const sets = {
    hostIds: idSet(hosts),
    nomineeIds: idSet(nominees),
    priorIds: idSet(prior),
    identifiedIds: new Set(identifiedIds),
    noteHandleIds: idSet(noteHandles),
    noteLinkIds: idSet(noteLinks),
  };

  const items: LabelToResolve[] = named.map((n) => {
    const name = n.name as string;
    const norm = nameNorm(name);
    const spoken = n.spokenNorm as string;
    const hit = (a: { alias_norm: string }) => a.alias_norm === norm || a.alias_norm === spoken;
    const ctx: ScoreContext = {
      nameNorm: norm,
      spokenNorm: spoken,
      fullName: n.fullName,
      descriptor: n.descriptor,
      credited: creditedIn(name, ep.title, ep.description),
      showCategories: ep.podcast_categories,
      ...sets,
      showAliasIds: idSet(showAliases.filter(hit).map((a) => a.profile)),
      globalAliasIds: idSet(globalAliases.filter(hit).map((a) => a.profile)),
      publicExactCount: byName.filter((p) => nameNorm(profileName(p)) === norm && isPublicFigure(p)).length,
    };
    return {
      label: n.label,
      ctx,
      pool,
      tiebreakInput: { name, descriptor: n.descriptor, evidence: n.evidence ?? "", showName: ep.podcast_name ?? "", episodeTitle: ep.title },
    };
  });

  const tiebreak: Tiebreak = async (input, a, b) => {
    try {
      const r = await breakTie(deps.generate, input, a, b);
      plan.usage.push(r.usage);
      return r.profileId;
    } catch (err) {
      deps.warn?.("podcast-index: tiebreak failed, leaving the row ambiguous", { episode: episodeId, error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  };
  const taken = new Set(locked.map((r) => r.profile_id).filter((id): id is string => Boolean(id)));
  const resolved = new Map(
    (await resolveLabels(items, { threshold: settings.linkThreshold, margin: settings.linkMargin, taken }, tiebreak)).map((r) => [r.label, r]),
  );

  const stateByNorm = new Map<string, IdentifyState | "queued_now">(states.map((s) => [s.name_norm, s]));
  const statByLabel = new Map<string, LabelStat>(open.map((s) => [s.label, s]));
  // Profiles this episode already uses: a voice whose best match is one of
  // them is a duplicate (a split diarization label), not a new person.
  const usedHere = new Set(taken);
  for (const r of resolved.values()) if (r.resolution === "resolved" && r.profileId) usedHere.add(r.profileId);

  for (const n of naming.named) {
    const st = statByLabel.get(n.label) as LabelStat;
    const base = {
      label: n.label,
      role: n.role,
      speaking_ms: st.speakingMs,
      turns: st.turns,
      first_spoken_ms: st.firstSpokenMs,
      evidence: n.evidence,
      descriptor: n.descriptor || null,
    };
    if (!n.name) {
      plan.rows.push({ ...base, name: st.display, name_norm: nameNorm(st.display) || st.label.toLowerCase(), name_source: "transcript", profile_id: null, resolution: "unnamed", resolution_method: null, confidence: null, candidates: null, identity: null });
      plan.speakerMap[n.label] = st.display;
      continue;
    }
    const r = resolved.get(n.label) as Resolved;
    const norm = nameNorm(n.name);
    const row = { ...base, name: n.name, name_norm: norm, name_source: n.nameSource, candidates: r.candidates.length > 0 ? r.candidates : null };

    if (r.resolution === "resolved" && r.profileId) {
      const p = profiles.get(r.profileId);
      plan.rows.push({ ...row, profile_id: r.profileId, resolution: "resolved", resolution_method: r.method, confidence: r.confidence, identity: null });
      plan.speakerMap[n.label] = (p && profileName(p)) || n.name;
      continue;
    }

    plan.speakerMap[n.label] = n.name;
    let resolution: SpeakerResolution = r.resolution;
    let identity: unknown = null;
    const eligible =
      r.resolution === "unmatched" &&
      !r.candidates.some((c) => usedHere.has(c.profile_id)) &&
      identifyEligible(
        { role: n.role, name: n.name, spokenNorm: n.spokenNorm, fullName: n.fullName, speakingMs: st.speakingMs, credited: creditedIn(n.name, ep.title, ep.description) },
        settings.creation.minSpeakingMs,
        tracked,
      );
    if (eligible) {
      const state = stateByNorm.get(norm);
      if (state === undefined) {
        resolution = "identifying";
        plan.identify.push({ podcast_id: ep.podcast_id, name_norm: norm, name: n.name, descriptor: n.descriptor || null, episode_id: ep.id });
        stateByNorm.set(norm, "queued_now");
      } else if (state === "queued_now" || state.status === "queued" || state.status === "running") {
        resolution = "identifying";
      } else if (state.status === "done" && state.outcome === "not_found") {
        resolution = "not_found";
      } else if (state.status === "done" && state.outcome === "needs_review") {
        resolution = "needs_review";
        identity = state.identity;
      }
      // failed, or identified as a profile that did not clear the bar here: stays unmatched for review.
    }
    plan.rows.push({ ...row, profile_id: null, resolution, resolution_method: null, confidence: null, identity });
  }
  return plan;
}
```

- [ ] **Step 5: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeaker`
Expected: PASS (all speaker suites so far).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/eligibility.ts ops-runner/src/podcastIndex/speakers/plan.ts ops-runner/src/__tests__/podcastIndexSpeakerPlan.test.ts
git commit -m "feat(podcast-index): plan an episode's speakers without writing"
```

---

### Task 11: The speakers job — write atomically, queue identification, hand on the breakdown

**Files:**
- Modify: `ops-runner/src/podcastIndex/spend/repo.ts` (operations, units, `countToday`, a clock)
- Create: `ops-runner/src/podcastIndex/speakers/write.ts`
- Create: `ops-runner/src/podcastIndex/jobs/speakersJob.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakersJob.test.ts`, `ops-runner/src/__tests__/podcastIndexSpend.test.ts` (one new case)

**Interfaces:**
- Consumes: `EpisodeSpeakerPlan`, `IdentifyRequest` (Task 10); `llmCostUsd` (Task 7); `speakersLaneEnabled`, `readJobPayload`, `SpeakerSettings` (Task 2); `JobHandler`, `JobOutcome` (`jobs/runner.ts`), `EpisodeJobRow`, `JobRepo` (`jobs/repo.ts`), `JobFailure` (`jobs/failure.ts`).
- Produces (`spend/repo.ts`): `SpendRow.operation: "transcribe" | "speakers" | "identify"`, `SpendRow.unit: "audio_seconds" | "tokens" | "searches"`, `SpendRow.episode_id: string | null`; `SpendRepo.countToday(lane: JobLane, operation: SpendRow["operation"]): Promise<number>`; `createSpendRepo(client, now?: () => Date)`.
- Produces (`write.ts`): `interface SpeakerWriter { writeEpisode(plan: EpisodeSpeakerPlan): Promise<void>; enqueueIdentify(requests: IdentifyRequest[], lane: JobLane): Promise<void> }`; `createSpeakerWriter(client: SupabaseClient): SpeakerWriter`.
- Produces (`speakersJob.ts`): `interface SpeakersJobDeps { getSettings: () => Promise<PodcastIndexSettings>; plan(episodeId: string, settings: SpeakerSettings): Promise<EpisodeSpeakerPlan>; writer: SpeakerWriter; spend: Pick<SpendRepo, "record">; jobs: Pick<JobRepo, "enqueue" | "currentPayload">; now: () => Date }`; `runSpeakers(deps, job: EpisodeJobRow): Promise<JobOutcome>`; `createSpeakersHandler(deps): JobHandler` (type `"speakers"`).

- [ ] **Step 1: Write the failing tests**

Add to `ops-runner/src/__tests__/podcastIndexSpend.test.ts`:

```ts
import { createSpendRepo } from "../podcastIndex/spend/repo";
import { fakeSupabase } from "./helpers/fakeSupabase";

describe("SpendRepo.countToday", () => {
  it("counts today's rows for one lane and operation", async () => {
    const { client, calls } = fakeSupabase({ pipeline_spend: [{ data: null, count: 3 }] });
    const repo = createSpendRepo(client, () => new Date("2026-10-15T23:59:00Z"));
    expect(await repo.countToday("backfill", "identify")).toBe(3);
    expect(calls[0].ops).toEqual(expect.arrayContaining([
      ["eq", "day", "2026-10-15"], ["eq", "lane", "backfill"], ["eq", "operation", "identify"],
    ]));
  });
});
```

(merge the imports with the file's existing ones if `createSpendRepo` is already imported).

```ts
// ops-runner/src/__tests__/podcastIndexSpeakersJob.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import type { EpisodeJobRow } from "../podcastIndex/jobs/repo";
import { createSpeakersHandler, runSpeakers, type SpeakersJobDeps } from "../podcastIndex/jobs/speakersJob";
import type { EpisodeSpeakerPlan } from "../podcastIndex/speakers/plan";
import { createSpeakerWriter } from "../podcastIndex/speakers/write";
import { fakeSupabase } from "./helpers/fakeSupabase";
import { indexSettings, speakerSettings } from "./helpers/indexSettings";

const NOW = new Date("2026-10-15T10:00:00Z");
const job = (payload: unknown, over: Partial<EpisodeJobRow> = {}): EpisodeJobRow => ({
  id: "j1", episode_id: "e1", job_type: "speakers", attempts: 1, priority: 80, payload, created_at: "2026-10-15T09:00:00Z", ...over,
});
const PLAN: EpisodeSpeakerPlan = {
  episodeId: "e1", podcastId: "pod",
  rows: [{ label: "S0", name: "Joe Rogan", name_norm: "joe rogan", role: "host", speaking_ms: 1, turns: 1, first_spoken_ms: 0, name_source: "transcript", profile_id: "p-joe", resolution: "resolved", resolution_method: "host_registry", confidence: 0.95, candidates: null, evidence: "I'm Joe Rogan", descriptor: null, identity: null }],
  speakerMap: { S0: "Joe Rogan" },
  identify: [{ podcast_id: "pod", name_norm: "bart ehrman", name: "Bart Ehrman", descriptor: null, episode_id: "e1" }],
  usage: [{ provider: "claude", model: "claude-haiku-4-5", tokensIn: 10_000, tokensOut: 1_000 }],
  skipped: null,
};

function deps(over: Partial<SpeakersJobDeps> & { settings?: ReturnType<typeof indexSettings>; plan?: EpisodeSpeakerPlan; current?: unknown } = {}) {
  const d: SpeakersJobDeps = {
    getSettings: async () => over.settings ?? indexSettings(),
    plan: jest.fn(async () => over.plan ?? PLAN),
    writer: { writeEpisode: jest.fn(async () => undefined), enqueueIdentify: jest.fn(async () => undefined) },
    spend: { record: jest.fn(async () => undefined) },
    jobs: { enqueue: jest.fn(async () => "queued" as const), currentPayload: jest.fn(async () => over.current) },
    now: () => NOW,
    ...over,
  };
  return d;
}

describe("runSpeakers", () => {
  it("writes the plan, queues identification on the job's lane, records the LLM cost and hands a fan's request on to breakdown", async () => {
    const d = deps();
    expect(await runSpeakers(d, job({ lane: "on_demand", mode: "full" }))).toEqual({ kind: "done" });
    expect(d.writer.writeEpisode).toHaveBeenCalledWith(PLAN);
    expect(d.writer.enqueueIdentify).toHaveBeenCalledWith(PLAN.identify, "on_demand");
    expect(d.spend.record).toHaveBeenCalledWith({ lane: "on_demand", vendor: "claude", operation: "speakers", units: 11_000, unit: "tokens", cost_usd: 0.015, episode_id: "e1" });
    expect(d.jobs.enqueue).toHaveBeenCalledWith({ episode_id: "e1", job_type: "breakdown", priority: 80, payload: { lane: "on_demand", mode: "full" } });
  });

  it("a sweep (transcript_only) episode gets no breakdown", async () => {
    const d = deps();
    await runSpeakers(d, job({ lane: "realtime", mode: "transcript_only" }));
    expect(d.jobs.enqueue).not.toHaveBeenCalled();
  });

  it("a job upgraded to full while it ran gets its breakdown (the row is re-read)", async () => {
    const d = deps({ current: { lane: "realtime", mode: "full" } });
    await runSpeakers(d, job({ lane: "realtime", mode: "transcript_only" }, { priority: 100 }));
    expect(d.jobs.enqueue).toHaveBeenCalledWith({ episode_id: "e1", job_type: "breakdown", priority: 100, payload: { lane: "realtime", mode: "full" } });
  });

  it("a job from an older build (no payload) still gets its breakdown", async () => {
    const d = deps();
    await runSpeakers(d, job(null));
    expect(d.jobs.enqueue).toHaveBeenCalledWith(expect.objectContaining({ job_type: "breakdown", payload: { lane: "on_demand", mode: "full" } }));
  });

  it("an episode with no transcript segments writes nothing but still hands on", async () => {
    const d = deps({ plan: { ...PLAN, rows: [], identify: [], usage: [], skipped: "no_segments" } });
    await runSpeakers(d, job({ lane: "on_demand", mode: "full" }));
    expect(d.writer.writeEpisode).not.toHaveBeenCalled();
    expect(d.spend.record).not.toHaveBeenCalled();
    expect(d.jobs.enqueue).toHaveBeenCalled();
  });

  it("a failed spend record does not fail the job", async () => {
    const d = deps();
    (d.spend.record as jest.Mock).mockRejectedValueOnce(new Error("db"));
    expect(await runSpeakers(d, job({ lane: "on_demand", mode: "full" }))).toEqual({ kind: "done" });
  });

  it("waits while speakers is off for the lane, without planning", async () => {
    const d = deps({ settings: { ...indexSettings({ enabled: false }), speakers: speakerSettings() } });
    const out = await runSpeakers(d, job({ lane: "realtime", mode: "transcript_only" }));
    expect(out).toEqual({ kind: "postpone", until: new Date(NOW.getTime() + 3_600_000), reason: "lane_disabled" });
    expect(d.plan).not.toHaveBeenCalled();
  });
});

describe("createSpeakersHandler", () => {
  it("claims only while speakers is on, up to its concurrency", () => {
    const h = createSpeakersHandler(deps());
    expect(h.type).toBe("speakers");
    expect(h.slots(indexSettings())).toBe(2);
    expect(h.slots({ ...indexSettings(), speakers: undefined })).toBe(0);
  });

  it("after the last attempt, a fan's breakdown is still queued; a sweep's is not", async () => {
    const d = deps();
    const h = createSpeakersHandler(d);
    await h.onFinalFailure?.(job({ lane: "on_demand", mode: "full" }), new Error("llm down"));
    await h.onFinalFailure?.(job({ lane: "realtime", mode: "transcript_only" }), new Error("llm down"));
    expect(d.jobs.enqueue).toHaveBeenCalledTimes(1);
  });
});

describe("createSpeakerWriter", () => {
  it("writes through the atomic RPC and fails retryably", async () => {
    const { client, calls } = fakeSupabase({}, { write_episode_speakers: [{ data: 1 }, { data: null, error: { code: "40P01" } }] });
    const w = createSpeakerWriter(client);
    await w.writeEpisode(PLAN);
    expect(calls[0]).toEqual({ table: "rpc:write_episode_speakers", ops: [["args", { p_episode_id: "e1", p_rows: PLAN.rows, p_map: PLAN.speakerMap }]] });
    const err = await w.writeEpisode(PLAN).catch((e) => e);
    expect(err).toBeInstanceOf(JobFailure);
    expect(err.permanent).toBe(false);
  });

  it("queues each name once per show and skips an empty list", async () => {
    const { client, calls } = fakeSupabase({ speaker_identify_queue: [{ data: null }] });
    const w = createSpeakerWriter(client);
    await w.enqueueIdentify([], "realtime");
    await w.enqueueIdentify(PLAN.identify, "realtime");
    expect(calls).toHaveLength(1);
    expect(calls[0].ops[0]).toEqual(["upsert", [{ ...PLAN.identify[0], lane: "realtime" }], { onConflict: "podcast_id,name_norm", ignoreDuplicates: true }]);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakersJob.test.ts src/__tests__/podcastIndexSpend.test.ts`
Expected: FAIL (`speakersJob.ts`, `write.ts` not found; `countToday` is not a function).

- [ ] **Step 3: Widen the spend ledger**

In `ops-runner/src/podcastIndex/spend/repo.ts`:

```ts
export interface SpendRow {
  lane: JobLane;
  vendor: string;
  operation: "transcribe" | "speakers" | "identify";
  units: number;
  unit: "audio_seconds" | "tokens" | "searches";
  cost_usd: number;
  episode_id: string | null;
}

export interface SpendRepo {
  spentTodayUsd(lane: JobLane): Promise<number>;
  record(row: SpendRow): Promise<void>;
  /** Rows recorded today (UTC) for one lane and operation: the identification cap counts searches. */
  countToday(lane: JobLane, operation: SpendRow["operation"]): Promise<number>;
}

export function createSpendRepo(client: SupabaseClient, now: () => Date = () => new Date()): SpendRepo {
```

and add to the returned object:

```ts
    async countToday(lane, operation) {
      const day = now().toISOString().slice(0, 10);
      const { count, error } = await client
        .from("pipeline_spend")
        .select("id", { count: "exact", head: true })
        .eq("day", day)
        .eq("lane", lane)
        .eq("operation", operation);
      if (error) throw new Error(`pipeline_spend count failed: ${error.code}`);
      return count ?? 0;
    },
```

- [ ] **Step 4: Write the writer**

```ts
// ops-runner/src/podcastIndex/speakers/write.ts
// The speakers job's two writes: the episode's rows, segments, speaker_map
// and stage timestamp in one transaction (write_episode_speakers), and the
// identification queue (one row per show and folded name; an existing row
// wins, so a name is never searched twice).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobLane } from "../../shared";
import { JobFailure } from "../jobs/failure";
import type { EpisodeSpeakerPlan, IdentifyRequest } from "./plan";

export interface SpeakerWriter {
  writeEpisode(plan: EpisodeSpeakerPlan): Promise<void>;
  enqueueIdentify(requests: IdentifyRequest[], lane: JobLane): Promise<void>;
}

export function createSpeakerWriter(client: SupabaseClient): SpeakerWriter {
  return {
    async writeEpisode(plan) {
      const { error } = await client.rpc("write_episode_speakers", {
        p_episode_id: plan.episodeId,
        p_rows: plan.rows,
        p_map: plan.speakerMap,
      });
      if (error) throw new JobFailure("write_failed", `write_episode_speakers failed: ${(error as { code?: string }).code ?? "unknown"}`);
    },
    async enqueueIdentify(requests, lane) {
      if (requests.length === 0) return;
      const { error } = await client
        .from("speaker_identify_queue")
        .upsert(requests.map((r) => ({ ...r, lane })), { onConflict: "podcast_id,name_norm", ignoreDuplicates: true });
      if (error) throw new Error(`speaker_identify_queue upsert failed: ${(error as { code?: string }).code ?? "unknown"}`);
    },
  };
}
```

- [ ] **Step 5: Write the handler**

```ts
// ops-runner/src/podcastIndex/jobs/speakersJob.ts
// The `speakers` job (spec §6.2): plan the episode's speakers, write them in
// one transaction, queue unknown guests for identification, record what the
// LLM calls cost, then hand a fan's request on to `breakdown`, which reads the
// named segments. Naming never blocks a requested breakdown: after the last
// attempt, onFinalFailure still queues it, over diarization labels (the
// worker's old behavior).
import {
  readJobPayload,
  speakersLaneEnabled,
  type PodcastIndexSettings,
  type SpeakerSettings,
} from "../../shared";
import { log } from "../../log";
import { llmCostUsd } from "../speakers/llm";
import type { EpisodeSpeakerPlan } from "../speakers/plan";
import type { SpeakerWriter } from "../speakers/write";
import type { SpendRepo } from "../spend/repo";
import type { EpisodeJobRow, JobRepo } from "./repo";
import type { JobHandler, JobOutcome } from "./runner";

export interface SpeakersJobDeps {
  getSettings: () => Promise<PodcastIndexSettings>;
  plan(episodeId: string, settings: SpeakerSettings): Promise<EpisodeSpeakerPlan>;
  writer: SpeakerWriter;
  spend: Pick<SpendRepo, "record">;
  jobs: Pick<JobRepo, "enqueue" | "currentPayload">;
  now: () => Date;
}

const LANE_OFF_WAIT_MS = 3_600_000;

export async function runSpeakers(deps: SpeakersJobDeps, job: EpisodeJobRow): Promise<JobOutcome> {
  const settings = await deps.getSettings();
  const { lane } = readJobPayload(job.payload);
  const sp = settings.speakers;
  if (!sp || !speakersLaneEnabled(settings, lane)) {
    return { kind: "postpone", until: new Date(deps.now().getTime() + LANE_OFF_WAIT_MS), reason: "lane_disabled" };
  }

  const plan = await deps.plan(job.episode_id, sp);
  if (plan.skipped !== "no_segments") await deps.writer.writeEpisode(plan);
  await deps.writer.enqueueIdentify(plan.identify, lane);

  if (plan.usage.length > 0) {
    await deps.spend
      .record({
        lane,
        vendor: plan.usage[0].provider,
        operation: "speakers",
        units: plan.usage.reduce((n, u) => n + u.tokensIn + u.tokensOut, 0),
        unit: "tokens",
        cost_usd: llmCostUsd(plan.usage, sp),
        episode_id: job.episode_id,
      })
      .catch((err) => log.error("podcast-index: spend record failed", { episode: job.episode_id, message: err instanceof Error ? err.message : String(err) }));
  }

  await handOnBreakdown(deps, job);
  return { kind: "done" };
}

/** The row's payload as it is now: a fan's request can upgrade a sweep job to mode "full" mid-run. */
async function handOnBreakdown(deps: Pick<SpeakersJobDeps, "jobs">, job: EpisodeJobRow): Promise<void> {
  const current = await deps.jobs.currentPayload(job.id).catch((err) => {
    log.warn("podcast-index: payload re-read failed, using the claimed payload", { id: job.id, message: err instanceof Error ? err.message : String(err) });
    return undefined;
  });
  const payload = readJobPayload(current ?? job.payload);
  if (payload.mode !== "full") return;
  await deps.jobs.enqueue({ episode_id: job.episode_id, job_type: "breakdown", priority: job.priority, payload });
}

export function createSpeakersHandler(deps: SpeakersJobDeps): JobHandler {
  return {
    type: "speakers",
    slots: (s) => (s.speakers?.enabled ? s.speakers.concurrency : 0),
    run: (job) => runSpeakers(deps, job),
    onFinalFailure: (job) => handOnBreakdown(deps, job),
  };
}
```

- [ ] **Step 6: Run the tests and the P2 suites that use the spend repo**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakersJob.test.ts src/__tests__/podcastIndexSpend.test.ts src/__tests__/podcastIndexTranscriptJob.test.ts && npm run typecheck 2>&1 | tail -3`
Expected: PASS; typecheck clean (the transcript job's `record` calls still satisfy the widened `SpendRow`).

- [ ] **Step 7: Commit**

```bash
git add ops-runner/src/podcastIndex/spend/repo.ts ops-runner/src/podcastIndex/speakers/write.ts ops-runner/src/podcastIndex/jobs/speakersJob.ts ops-runner/src/__tests__/podcastIndexSpeakersJob.test.ts ops-runner/src/__tests__/podcastIndexSpend.test.ts
git commit -m "feat(podcast-index): the speakers job writes speakers and hands fan requests on to breakdown"
```

---

### Task 12: Identification — search, pick by context, create, re-score

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/identify.ts`
- Create: `ops-runner/src/podcastIndex/speakers/identifyRepo.ts`
- Create: `ops-runner/src/podcastIndex/speakers/identifyLoop.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSpeakerIdentify.test.ts`

**Interfaces:**
- Consumes: `IdentifyPickSchema`, `identifyDailyCap` (Task 2); `squash`, `nameNorm` (Task 3); `ResolverProfile` (Task 5); `Generate`, `LlmUsage`, `llmCostUsd` (Task 7); `scoreProfile` (Task 8); `SpendRepo.countToday` (Task 11); `MAX_ATTEMPTS`, `retryAt`, `nextUtcMidnight` (`jobs/backoff.ts`); `CachedWebPerson` (`services/webPeopleSearch`).
- Produces (`identify.ts`): `sameNamePeople(people: CachedWebPerson[], nameNorm: string): CachedWebPerson[]`; `renderPeople(people): string`; `verifyPick(out: IdentifyPick, people: CachedWebPerson[]): CachedWebPerson | null`; `pickPerson(generate, input: { name: string; descriptor: string; showName: string; episodeTitle: string; people: CachedWebPerson[] }): Promise<{ person: CachedWebPerson | null; usage: LlmUsage | null }>`.
- Produces (`identifyRepo.ts`): `interface IdentifyItem { podcast_id: string; name_norm: string; name: string; descriptor: string | null; episode_id: string | null; lane: JobLane; attempts: number }`; `interface IdentifyGroupRow { id: string; episode_id: string; name: string; name_source: NameSource; descriptor: string | null }`; `interface IdentifyRowUpdate { id: string; profile_id: string | null; resolution: SpeakerResolution; resolution_method: ResolutionMethod | null; confidence: number | null; identity: unknown }`; `type IdentifyOutcome = "linked" | "needs_review" | "not_found"`; `interface IdentifyRepo { claim(); finish(item, { outcome, profileId, identity }); retry(item, error, at); postpone(item, at, reason); fail(item, error); reapStuck(minutes); context(item): Promise<{ showName: string; episodeTitle: string }>; groupRows(podcastId, nameNorm); updateRow(u): Promise<"ok" | "conflict"> }`; `createIdentifyRepo(client, now?)`.
- Produces (`identifyLoop.ts`): `interface WebSearchResult { people: CachedWebPerson[]; query: string; provider: string; searchId: string | null }`; `interface CreatedProfile { created: boolean; profile: ResolverProfile | null; existing_candidates?: ResolverProfile[] }`; `interface IdentifyDeps { repo; getSettings; search(query): Promise<WebSearchResult>; generate: Generate; create(person, provenance: { query: string; provider: string }): Promise<CreatedProfile>; spend: Pick<SpendRepo, "record" | "countToday">; now }`; `IDENTIFY_CONCURRENCY = 2`; `IDENTIFY_STUCK_MINUTES = 30`; `scoreIdentified(row: IdentifyGroupRow, profile: ResolverProfile): ScoredProfile`; `runIdentifyItem(deps, item): Promise<void>`; `startIdentifyLoop(deps & { tickMs?: number; reapEveryMs?: number }): { stop(graceMs?: number): Promise<void> }`.

- [ ] **Step 1: Write the failing tests**

```ts
// ops-runner/src/__tests__/podcastIndexSpeakerIdentify.test.ts
import type { CachedWebPerson } from "../services/webPeopleSearch";
import { pickPerson, renderPeople, sameNamePeople, verifyPick } from "../podcastIndex/speakers/identify";
import type { IdentifyGroupRow, IdentifyItem, IdentifyRepo, IdentifyRowUpdate } from "../podcastIndex/speakers/identifyRepo";
import { runIdentifyItem, startIdentifyLoop, type IdentifyDeps } from "../podcastIndex/speakers/identifyLoop";
import type { Generate } from "../podcastIndex/speakers/llm";
import { indexSettings, speakerSettings } from "./helpers/indexSettings";
import { prof } from "./helpers/speakerProfiles";

const person = (key: string, name: string, headline: string): CachedWebPerson => ({ name, headline, profiles: [], person_key: key });
const ACTOR = person("k-actor", "John Smith", "Actor in the film Example");
const SPY = person("k-spy", "John Smith", "Former CIA officer and author of a book on Iran");
const JOHNNY = person("k-johnny", "Johnny Smith", "Musician");
const NOW = new Date("2026-10-15T10:00:00Z");
const usage = { provider: "claude", model: "m", tokensIn: 100, tokensOut: 10 };
const ITEM: IdentifyItem = { podcast_id: "pod", name_norm: "john smith", name: "John Smith", descriptor: "former CIA officer", episode_id: "e1", lane: "realtime", attempts: 1 };
const ROWS: IdentifyGroupRow[] = [{ id: "r1", episode_id: "e1", name: "John Smith", name_source: "title", descriptor: "former CIA officer" }];

describe("picking a person", () => {
  it("keeps only results with the exact folded name", () => {
    expect(sameNamePeople([ACTOR, SPY, JOHNNY], "john smith")).toEqual([ACTOR, SPY]);
  });

  it("renders people with keys the pick refers to", () => {
    expect(renderPeople([ACTOR, SPY])).toBe("p1: John Smith: Actor in the film Example\np2: John Smith: Former CIA officer and author of a book on Iran");
  });

  it("accepts a pick only when its phrase is in that person's headline", () => {
    expect(verifyPick({ key: "p2", phrase: "former CIA officer" }, [ACTOR, SPY])).toBe(SPY);
    expect(verifyPick({ key: "p2", phrase: "Actor in the film" }, [ACTOR, SPY])).toBeNull();
    expect(verifyPick({ key: "p9", phrase: "former CIA officer" }, [ACTOR, SPY])).toBeNull();
    expect(verifyPick({ key: null, phrase: "" }, [ACTOR, SPY])).toBeNull();
    expect(verifyPick({ key: "p2", phrase: "CIA" }, [ACTOR, SPY])).toBeNull();
  });

  it("makes no LLM call when nobody has the name", async () => {
    const generate = jest.fn();
    expect(await pickPerson(generate as unknown as Generate, { name: "John Smith", descriptor: "", showName: "S", episodeTitle: "E", people: [] })).toEqual({ person: null, usage: null });
    expect(generate).not.toHaveBeenCalled();
  });
});

function repo(over: Partial<IdentifyRepo> = {}): IdentifyRepo & { updates: IdentifyRowUpdate[] } {
  const updates: IdentifyRowUpdate[] = [];
  return {
    updates,
    claim: jest.fn(async () => null),
    finish: jest.fn(async () => undefined),
    retry: jest.fn(async () => undefined),
    postpone: jest.fn(async () => undefined),
    fail: jest.fn(async () => undefined),
    reapStuck: jest.fn(async () => 0),
    context: jest.fn(async () => ({ showName: "The Show", episodeTitle: "#12 - John Smith" })),
    groupRows: jest.fn(async () => ROWS),
    updateRow: jest.fn(async (u: IdentifyRowUpdate) => {
      updates.push(u);
      return "ok" as const;
    }),
    ...over,
  };
}
const pickReply = (key: string | null, phrase: string) => jest.fn(async () => ({ data: { key, phrase }, usage })) as unknown as Generate;
function deps(over: Partial<IdentifyDeps> = {}, creation = { enabled: true }): IdentifyDeps {
  return {
    repo: repo(),
    getSettings: async () => ({ ...indexSettings(), speakers: speakerSettings({ creation: { ...speakerSettings().creation, ...creation } }) }),
    search: jest.fn(async () => ({ people: [ACTOR, SPY, JOHNNY], query: "john smith", provider: "anthropic", searchId: "s1" })),
    generate: pickReply("p2", "Former CIA officer"),
    create: jest.fn(async () => ({ created: true, profile: prof("p-new", "John", "Smith") })),
    spend: { record: jest.fn(async () => undefined), countToday: jest.fn(async () => 0) },
    now: () => NOW,
    ...over,
  };
}

describe("runIdentifyItem", () => {
  it("picks the namesake the episode describes, creates the profile and links the waiting rows", async () => {
    const d = deps();
    await runIdentifyItem(d, ITEM);
    const gen = d.generate as unknown as jest.Mock;
    expect((gen.mock.calls[0] as unknown as [{ variables: Record<string, string> }])[0].variables.people).not.toContain("Johnny");
    expect(d.create).toHaveBeenCalledWith(SPY, { query: "john smith", provider: "anthropic" });
    const r = d.repo as ReturnType<typeof repo>;
    expect(r.updates).toEqual([expect.objectContaining({ id: "r1", profile_id: "p-new", resolution: "resolved", resolution_method: "web_search" })]);
    expect(r.finish).toHaveBeenCalledWith(ITEM, expect.objectContaining({ outcome: "linked", profileId: "p-new" }));
    expect(d.spend.record).toHaveBeenCalledWith(expect.objectContaining({ vendor: "web_search", operation: "identify", unit: "searches", cost_usd: 0.03, lane: "realtime" }));
  });

  it("a phrase that is not in the headline means not_found, and nothing is created", async () => {
    const d = deps({ generate: pickReply("p2", "Actor in the film") });
    await runIdentifyItem(d, ITEM);
    expect(d.create).not.toHaveBeenCalled();
    expect((d.repo as ReturnType<typeof repo>).updates).toEqual([expect.objectContaining({ id: "r1", resolution: "not_found", profile_id: null })]);
    expect(d.repo.finish).toHaveBeenCalledWith(ITEM, { outcome: "not_found", profileId: null, identity: null });
  });

  it("existing profiles with the exact name send the rows to review, never a blind link", async () => {
    const d = deps({ create: jest.fn(async () => ({ created: false, profile: null, existing_candidates: [prof("p-a", "John", "Smith"), prof("p-b", "John", "Smith")] })) });
    await runIdentifyItem(d, ITEM);
    const [u] = (d.repo as ReturnType<typeof repo>).updates;
    expect(u).toMatchObject({ resolution: "needs_review", profile_id: null });
    expect((u.identity as { existing_profile_ids: string[] }).existing_profile_ids).toEqual(["p-a", "p-b"]);
  });

  it("a found profile under another name does not clear the bar: review, not a link", async () => {
    const d = deps({ create: jest.fn(async () => ({ created: false, profile: prof("p-w", "William", "Smith") })) });
    await runIdentifyItem(d, ITEM);
    expect((d.repo as ReturnType<typeof repo>).updates[0]).toMatchObject({ resolution: "needs_review", profile_id: null });
  });

  it("a row whose episode already links that profile to another voice goes to review", async () => {
    const updateRow = jest.fn(async (u: IdentifyRowUpdate) => (u.resolution === "resolved" ? ("conflict" as const) : ("ok" as const)));
    const d = deps({ repo: repo({ updateRow }) });
    await runIdentifyItem(d, ITEM);
    expect(updateRow).toHaveBeenLastCalledWith(expect.objectContaining({ id: "r1", resolution: "needs_review" }));
  });

  it("waits while creation is off, and until midnight once the lane's cap is reached", async () => {
    const off = deps({}, { enabled: false });
    await runIdentifyItem(off, ITEM);
    expect(off.repo.postpone).toHaveBeenCalledWith(ITEM, new Date(NOW.getTime() + 3_600_000), "creation_disabled");
    const capped = deps({ spend: { record: jest.fn(), countToday: jest.fn(async () => 60) } });
    await runIdentifyItem(capped, ITEM);
    expect(capped.repo.postpone).toHaveBeenCalledWith(ITEM, new Date("2026-10-16T00:00:00Z"), "cap_reached");
    expect(capped.search).not.toHaveBeenCalled();
  });

  it("retries a failed search with backoff and gives up after the last attempt", async () => {
    const failing = jest.fn(async () => {
      throw new Error("web search cap");
    });
    const d1 = deps({ search: failing });
    await runIdentifyItem(d1, ITEM);
    expect(d1.repo.retry).toHaveBeenCalledWith(ITEM, "web search cap", new Date("2026-10-15T10:02:00Z"));
    const d3 = deps({ search: failing });
    await runIdentifyItem(d3, { ...ITEM, attempts: 3 });
    expect(d3.repo.fail).toHaveBeenCalledWith({ ...ITEM, attempts: 3 }, "web search cap");
  });
});

describe("startIdentifyLoop", () => {
  const until = async (cond: () => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
  };

  it("claims and works items while creation is on, and reaps at start", async () => {
    const items = [ITEM, { ...ITEM, name_norm: "jane roe", name: "Jane Roe" }];
    const r = repo({ claim: jest.fn(async () => items.shift() ?? null) });
    const d = deps({ repo: r });
    const loop = startIdentifyLoop({ ...d, tickMs: 5 });
    await until(() => (r.finish as jest.Mock).mock.calls.length === 2);
    await loop.stop(100);
    expect(r.reapStuck).toHaveBeenCalledWith(30);
    expect((r.finish as jest.Mock).mock.calls.length).toBe(2);
  });

  it("does not claim while creation is off", async () => {
    const r = repo();
    const loop = startIdentifyLoop({ ...deps({ repo: r }, { enabled: false }), tickMs: 5 });
    await new Promise((res) => setTimeout(res, 30));
    await loop.stop(100);
    expect(r.claim).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerIdentify.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Write the pick**

```ts
// ops-runner/src/podcastIndex/speakers/identify.ts
// Spec §6.2 Step 5.2: pick by context, never by prominence. The web search
// ranks the most famous John Smith first; the guest is the John Smith whose
// headline fits what the episode says. One LLM call returns a key and the
// headline phrase that supports it; a phrase that is not in that headline
// (or no pick) means not_found.
import { IdentifyPickSchema, type IdentifyPick } from "../../shared";
import type { CachedWebPerson } from "../../services/webPeopleSearch";
import type { Generate, LlmUsage } from "./llm";
import { nameNorm, squash } from "./text";

const MIN_PHRASE_CHARS = 4;

export function sameNamePeople(people: CachedWebPerson[], norm: string): CachedWebPerson[] {
  return people.filter((p) => nameNorm(p.name) === norm);
}

export function renderPeople(people: CachedWebPerson[]): string {
  return people.map((p, i) => `p${i + 1}: ${p.name}: ${p.headline || "(no headline)"}`).join("\n");
}

export function verifyPick(out: IdentifyPick, people: CachedWebPerson[]): CachedWebPerson | null {
  const m = out.key ? /^p(\d+)$/.exec(out.key) : null;
  const person = m ? people[Number(m[1]) - 1] : undefined;
  if (!person) return null;
  const phrase = squash(out.phrase);
  if (phrase.length < MIN_PHRASE_CHARS) return null;
  return ` ${squash(person.headline)} `.includes(` ${phrase} `) ? person : null;
}

export async function pickPerson(
  generate: Generate,
  input: { name: string; descriptor: string; showName: string; episodeTitle: string; people: CachedWebPerson[] },
): Promise<{ person: CachedWebPerson | null; usage: LlmUsage | null }> {
  if (input.people.length === 0) return { person: null, usage: null };
  const { data, usage } = await generate({
    promptKey: "speakers.identify_pick",
    schema: IdentifyPickSchema,
    variables: {
      name: input.name,
      descriptor: input.descriptor || "(nothing)",
      show_name: input.showName,
      episode_title: input.episodeTitle,
      people: renderPeople(input.people),
    },
  });
  return { person: verifyPick(data, input.people), usage };
}
```

- [ ] **Step 4: Write the queue adapter**

```ts
// ops-runner/src/podcastIndex/speakers/identifyRepo.ts
// speaker_identify_queue and the episode_speakers rows waiting on it.
// Every update of a row is guarded by `locked = false`: an admin decision is
// never overwritten by a late identification.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobLane, NameSource, ResolutionMethod, SpeakerResolution } from "../../shared";

export interface IdentifyItem {
  podcast_id: string;
  name_norm: string;
  name: string;
  descriptor: string | null;
  episode_id: string | null;
  lane: JobLane;
  attempts: number;
}

export interface IdentifyGroupRow {
  id: string;
  episode_id: string;
  name: string;
  name_source: NameSource;
  descriptor: string | null;
}

export interface IdentifyRowUpdate {
  id: string;
  profile_id: string | null;
  resolution: SpeakerResolution;
  resolution_method: ResolutionMethod | null;
  confidence: number | null;
  identity: unknown;
}

export type IdentifyOutcome = "linked" | "needs_review" | "not_found";

export interface IdentifyRepo {
  claim(): Promise<IdentifyItem | null>;
  finish(item: IdentifyItem, result: { outcome: IdentifyOutcome; profileId: string | null; identity: unknown }): Promise<void>;
  retry(item: IdentifyItem, error: string, at: Date): Promise<void>;
  /** Back to the queue without spending the attempt (creation off, cap reached). */
  postpone(item: IdentifyItem, at: Date, reason: string): Promise<void>;
  /** Out of attempts: the queue row fails and its rows go back to unmatched for review. */
  fail(item: IdentifyItem, error: string): Promise<void>;
  reapStuck(olderThanMinutes: number): Promise<number>;
  context(item: IdentifyItem): Promise<{ showName: string; episodeTitle: string }>;
  groupRows(podcastId: string, nameNorm: string): Promise<IdentifyGroupRow[]>;
  /** "conflict" when that episode already links the profile to another voice (uq_episode_speakers_episode_profile). */
  updateRow(update: IdentifyRowUpdate): Promise<"ok" | "conflict">;
}

const code = (error: unknown) => (error as { code?: string } | null)?.code ?? "unknown";

export function createIdentifyRepo(client: SupabaseClient, now: () => Date = () => new Date()): IdentifyRepo {
  async function update(item: IdentifyItem, values: Record<string, unknown>): Promise<void> {
    const { error } = await client
      .from("speaker_identify_queue")
      .update({ ...values, updated_at: now().toISOString() })
      .eq("podcast_id", item.podcast_id)
      .eq("name_norm", item.name_norm);
    if (error) throw new Error(`speaker_identify_queue update failed: ${code(error)}`);
  }

  return {
    async claim() {
      const { data, error } = await client.rpc("claim_speaker_identification");
      if (error) throw new Error(`claim_speaker_identification failed: ${code(error)}`);
      const r = (Array.isArray(data) ? data[0] : data) as (IdentifyItem & Record<string, unknown>) | null | undefined;
      if (!r) return null;
      return {
        podcast_id: r.podcast_id,
        name_norm: r.name_norm,
        name: r.name,
        descriptor: r.descriptor ?? null,
        episode_id: r.episode_id ?? null,
        lane: r.lane,
        attempts: r.attempts,
      };
    },
    finish: (item, r) => update(item, { status: "done", outcome: r.outcome, profile_id: r.profileId, identity: r.identity, error: null }),
    retry: (item, error, at) => update(item, { status: "queued", error, started_at: null, available_at: at.toISOString() }),
    postpone: (item, at, reason) =>
      update(item, { status: "queued", attempts: Math.max(0, item.attempts - 1), started_at: null, available_at: at.toISOString(), error: reason }),
    async fail(item, error) {
      await update(item, { status: "failed", error });
      const { error: e } = await client
        .from("episode_speakers")
        .update({ resolution: "unmatched", updated_at: now().toISOString() })
        .eq("podcast_id", item.podcast_id)
        .eq("name_norm", item.name_norm)
        .eq("resolution", "identifying")
        .eq("locked", false);
      if (e) throw new Error(`episode_speakers release failed: ${code(e)}`);
    },
    async reapStuck(olderThanMinutes) {
      const cutoff = new Date(now().getTime() - olderThanMinutes * 60_000).toISOString();
      const { data, error } = await client
        .from("speaker_identify_queue")
        .update({ status: "queued", started_at: null })
        .eq("status", "running")
        .lt("started_at", cutoff)
        .select("name_norm");
      if (error) throw new Error(`speaker_identify_queue reap failed: ${code(error)}`);
      return (data ?? []).length;
    },
    async context(item) {
      const [{ data: show }, episode] = await Promise.all([
        client.from("podcasts").select("name").eq("id", item.podcast_id).maybeSingle(),
        item.episode_id ? client.from("episodes").select("title").eq("id", item.episode_id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      return {
        showName: (show as { name?: string } | null)?.name ?? "",
        episodeTitle: (episode.data as { title?: string } | null)?.title ?? "",
      };
    },
    async groupRows(podcastId, nameNorm) {
      const { data, error } = await client
        .from("episode_speakers")
        .select("id,episode_id,name,name_source,descriptor")
        .eq("podcast_id", podcastId)
        .eq("name_norm", nameNorm)
        .eq("resolution", "identifying")
        .eq("locked", false);
      if (error) throw new Error(`episode_speakers group read failed: ${code(error)}`);
      return (data ?? []) as IdentifyGroupRow[];
    },
    async updateRow({ id, ...values }) {
      const { error } = await client
        .from("episode_speakers")
        .update({ ...values, updated_at: now().toISOString() })
        .eq("id", id)
        .eq("locked", false);
      if (!error) return "ok";
      if (code(error) === "23505") return "conflict";
      throw new Error(`episode_speakers update failed: ${code(error)}`);
    },
  };
}
```

- [ ] **Step 5: Write the loop**

```ts
// ops-runner/src/podcastIndex/speakers/identifyLoop.ts
// Spec §6.2 Step 5, as a durable queue worked by the index process (plan
// deviation 2). For one queued name on one show: web search, keep same-name
// results, pick by the episode's descriptor with a quoted headline phrase,
// create or find the profile through createProfileFromWebPerson (X check,
// dedupe by handle, Wikidata id, exact name), then re-score each waiting row
// with that profile as its candidate. A created profile must still clear the
// link threshold, so one creation never links blindly.
import { identifyDailyCap, type PodcastIndexSettings } from "../../shared";
import { log } from "../../log";
import type { CachedWebPerson } from "../../services/webPeopleSearch";
import { MAX_ATTEMPTS, nextUtcMidnight, retryAt } from "../jobs/backoff";
import type { SpendRepo, SpendRow } from "../spend/repo";
import { pickPerson, sameNamePeople } from "./identify";
import type { IdentifyGroupRow, IdentifyItem, IdentifyRepo, IdentifyRowUpdate } from "./identifyRepo";
import { llmCostUsd, type Generate } from "./llm";
import type { ResolverProfile } from "./profiles";
import { scoreProfile, type ScoredProfile } from "./score";
import { nameNorm } from "./text";

export interface WebSearchResult {
  people: CachedWebPerson[];
  query: string;
  provider: string;
  searchId: string | null;
}

export interface CreatedProfile {
  created: boolean;
  profile: ResolverProfile | null;
  existing_candidates?: ResolverProfile[];
}

export interface IdentifyDeps {
  repo: IdentifyRepo;
  getSettings: () => Promise<PodcastIndexSettings>;
  search(query: string): Promise<WebSearchResult>;
  generate: Generate;
  create(person: CachedWebPerson, provenance: { query: string; provider: string }): Promise<CreatedProfile>;
  spend: Pick<SpendRepo, "record" | "countToday">;
  now: () => Date;
}

export const IDENTIFY_CONCURRENCY = 2;
export const IDENTIFY_STUCK_MINUTES = 30;
const CREATION_OFF_WAIT_MS = 3_600_000;
const MAX_ERROR_CHARS = 300;
const NONE = new Set<string>();

/** The row scored with the identified profile as its only candidate, under the planner's rules. */
export function scoreIdentified(row: IdentifyGroupRow, profile: ResolverProfile): ScoredProfile {
  const norm = nameNorm(row.name);
  return scoreProfile(profile, {
    nameNorm: norm,
    spokenNorm: norm,
    fullName: true,
    descriptor: row.descriptor ?? "",
    credited: row.name_source === "title" || row.name_source === "description",
    showCategories: [],
    hostIds: NONE,
    nomineeIds: NONE,
    priorIds: NONE,
    identifiedIds: new Set([profile.id]),
    noteHandleIds: NONE,
    noteLinkIds: NONE,
    showAliasIds: NONE,
    globalAliasIds: NONE,
    publicExactCount: 0,
  });
}

async function applyToRows(
  repo: IdentifyRepo,
  rows: IdentifyGroupRow[],
  toUpdate: (row: IdentifyGroupRow) => IdentifyRowUpdate,
  reviewIdentity: unknown,
): Promise<void> {
  for (const row of rows) {
    if ((await repo.updateRow(toUpdate(row))) === "conflict") {
      await repo.updateRow({ id: row.id, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: reviewIdentity });
    }
  }
}

export async function runIdentifyItem(deps: IdentifyDeps, item: IdentifyItem): Promise<void> {
  const sp = (await deps.getSettings()).speakers;
  if (!sp?.enabled || !sp.creation.enabled) {
    return deps.repo.postpone(item, new Date(deps.now().getTime() + CREATION_OFF_WAIT_MS), "creation_disabled");
  }
  if ((await deps.spend.countToday(item.lane, "identify")) >= identifyDailyCap(sp, item.lane)) {
    return deps.repo.postpone(item, nextUtcMidnight(deps.now()), "cap_reached");
  }
  const record = (row: SpendRow) =>
    deps.spend.record(row).catch((err) => log.error("podcast-index: spend record failed", { name: item.name_norm, message: err instanceof Error ? err.message : String(err) }));

  try {
    const found = await deps.search(item.name);
    await record({ lane: item.lane, vendor: "web_search", operation: "identify", units: 1, unit: "searches", cost_usd: sp.creation.identifyCostUsd, episode_id: item.episode_id });
    const ctx = await deps.repo.context(item);
    const pick = await pickPerson(deps.generate, {
      name: item.name,
      descriptor: item.descriptor ?? "",
      showName: ctx.showName,
      episodeTitle: ctx.episodeTitle,
      people: sameNamePeople(found.people, item.name_norm),
    });
    if (pick.usage) {
      await record({ lane: item.lane, vendor: pick.usage.provider, operation: "identify", units: pick.usage.tokensIn + pick.usage.tokensOut, unit: "tokens", cost_usd: llmCostUsd([pick.usage], sp), episode_id: item.episode_id });
    }
    const rows = await deps.repo.groupRows(item.podcast_id, item.name_norm);

    if (!pick.person) {
      await applyToRows(deps.repo, rows, (row) => ({ id: row.id, profile_id: null, resolution: "not_found", resolution_method: null, confidence: null, identity: null }), null);
      await deps.repo.finish(item, { outcome: "not_found", profileId: null, identity: null });
      return;
    }

    const identity = { person: pick.person, query: found.query, provider: found.provider, search_id: found.searchId };
    const made = await deps.create(pick.person, { query: found.query, provider: found.provider });
    if (!made.profile) {
      const review = { ...identity, existing_profile_ids: (made.existing_candidates ?? []).map((p) => p.id) };
      await applyToRows(deps.repo, rows, (row) => ({ id: row.id, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: review }), review);
      await deps.repo.finish(item, { outcome: "needs_review", profileId: null, identity: review });
      return;
    }

    const profile = made.profile;
    const review = { ...identity, existing_profile_ids: [profile.id] };
    await applyToRows(
      deps.repo,
      rows,
      (row) => {
        const s = scoreIdentified(row, profile);
        return s.score >= sp.linkThreshold
          ? { id: row.id, profile_id: profile.id, resolution: "resolved", resolution_method: "web_search", confidence: s.score, identity }
          : { id: row.id, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: review };
      },
      review,
    );
    await deps.repo.finish(item, { outcome: "linked", profileId: profile.id, identity });
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_CHARS);
    if (item.attempts >= MAX_ATTEMPTS) {
      log.warn("podcast-index: identification failed", { name: item.name_norm, attempts: item.attempts, error: message });
      await deps.repo.fail(item, message);
    } else {
      await deps.repo.retry(item, message, retryAt(item.attempts, deps.now()));
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startIdentifyLoop(deps: IdentifyDeps & { tickMs?: number; reapEveryMs?: number }): { stop(graceMs?: number): Promise<void> } {
  const running = new Set<Promise<void>>();
  let stopped = false;
  const reap = () =>
    deps.repo
      .reapStuck(IDENTIFY_STUCK_MINUTES)
      .then((n) => {
        if (n > 0) log.warn("podcast-index: requeued stuck identifications", { count: n });
      })
      .catch((err) => log.warn("podcast-index: identify reap failed", { message: err instanceof Error ? err.message : String(err) }));
  void reap();
  const reapTimer = setInterval(() => void reap(), deps.reapEveryMs ?? 10 * 60_000);

  const loop = (async () => {
    while (!stopped) {
      try {
        const sp = (await deps.getSettings()).speakers;
        // Claiming only to postpone churns the queue: wait while creation is off.
        while (!stopped && sp?.enabled && sp.creation.enabled && running.size < IDENTIFY_CONCURRENCY) {
          const item = await deps.repo.claim();
          if (!item) break;
          const p: Promise<void> = runIdentifyItem(deps, item)
            .catch((err) => log.error("podcast-index: identification threw", { name: item.name_norm, message: err instanceof Error ? err.message : String(err) }))
            .finally(() => {
              running.delete(p);
            });
          running.add(p);
        }
      } catch (err) {
        log.error("podcast-index: identify pass failed", { message: err instanceof Error ? err.message : String(err) });
      }
      await sleep(deps.tickMs ?? 5_000);
    }
  })();

  return {
    async stop(graceMs = 20_000) {
      stopped = true;
      clearInterval(reapTimer);
      await loop;
      await Promise.race([Promise.all(Array.from(running)), sleep(graceMs)]);
    },
  };
}
```

- [ ] **Step 6: Run the tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexSpeakerIdentify.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/identify.ts ops-runner/src/podcastIndex/speakers/identifyRepo.ts ops-runner/src/podcastIndex/speakers/identifyLoop.ts ops-runner/src/__tests__/podcastIndexSpeakerIdentify.test.ts
git commit -m "feat(podcast-index): identify unknown guests by context, through the web-search creation chokepoint"
```

---

### Task 13: Wire speakers and identification into the index process

**Files:**
- Modify: `ops-runner/src/podcastIndex/jobs/wiring.ts`
- Modify: `ops-runner/src/podcastIndex/process.ts`
- Modify: `ops-runner/src/main.ts`
- Test: `ops-runner/src/__tests__/podcastIndexWiring.test.ts`, `ops-runner/src/__tests__/podcastIndexProcess.test.ts`

**Interfaces:**
- Consumes: `createSpeakerRepo` (Task 6), `planEpisodeSpeakers` (Task 10), `createSpeakerWriter`, `createSpeakersHandler`, `SpeakersJobDeps` (Task 11), `createIdentifyRepo`, `startIdentifyLoop`, `IdentifyDeps` (Task 12); `generateStructured` (`services/structured`), `searchWebPeople` (`services/webPeopleSearch`), `getApifyDeps` (`services/apify`), `createProfileFromWebPerson` (`people/createProfileFromWebPerson`).
- Produces: `INDEX_JOB_TYPES = ["transcript", "speakers"]`; `realGenerate: Generate`; `realSpeakersDeps(client, getSettings): SpeakersJobDeps`; `realIdentifyDeps(client, getSettings): IdentifyDeps`; `IndexProcessDeps.startIdentify?: () => { stop(): Promise<void> }`.

- [ ] **Step 1: Write the failing tests**

Add to `ops-runner/src/__tests__/podcastIndexWiring.test.ts`:

```ts
jest.mock("../services/structured", () => ({
  generateStructured: jest.fn(async () => ({
    data: { speakers: [] },
    renderedPrompt: { user: "" },
    stats: { provider: "claude", model: "claude-haiku-4-5", tokens_in: 120, tokens_out: 30, attempts: 1 },
  })),
}));
import { INDEX_JOB_TYPES, realGenerate } from "../podcastIndex/jobs/wiring";
import { SpeakerNamingSchema } from "../shared";

describe("speakers wiring", () => {
  it("the index process claims and reaps speakers jobs as well as transcripts", () => {
    expect(INDEX_JOB_TYPES).toEqual(["transcript", "speakers"]);
  });

  it("maps generateStructured's stats to LLM usage", async () => {
    const out = await realGenerate({ promptKey: "episode.speakers", variables: {}, schema: SpeakerNamingSchema });
    expect(out.usage).toEqual({ provider: "claude", model: "claude-haiku-4-5", tokensIn: 120, tokensOut: 30 });
  });
});
```

(merge the `wiring` import with the file's existing `STUCK_JOB_MINUTES` import; `jest.mock` calls are hoisted).

Add to `ops-runner/src/__tests__/podcastIndexProcess.test.ts`:

```ts
describe("startIndexProcess identification loop", () => {
  it("starts the identification loop and stops it on stop", async () => {
    const stopIdentify = jest.fn(async () => undefined);
    const proc = startIndexProcess({
      getSettings: async () => ({ enabled: false, detection: { enabled: false, maxChecksPerMinute: 1, batchSize: 1, websub: false } }),
      startChecker: () => ({ stop: async () => undefined }),
      beat: async () => undefined,
      startIdentify: () => ({ stop: stopIdentify }),
    });
    await proc.stop();
    expect(stopIdentify).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexWiring.test.ts src/__tests__/podcastIndexProcess.test.ts`
Expected: FAIL (`INDEX_JOB_TYPES` is `["transcript"]`; `realGenerate` is not exported; `startIdentify` is not a known dep, so the stop is never called).

- [ ] **Step 3: Wire the deps**

In `ops-runner/src/podcastIndex/jobs/wiring.ts` change `INDEX_JOB_TYPES` and add (imports at the top):

```ts
import { log } from "../../log";
import { createProfileFromWebPerson } from "../../people/createProfileFromWebPerson";
import { getApifyDeps } from "../../services/apify";
import { generateStructured } from "../../services/structured";
import { searchWebPeople } from "../../services/webPeopleSearch";
import { createIdentifyRepo } from "../speakers/identifyRepo";
import type { IdentifyDeps } from "../speakers/identifyLoop";
import type { Generate } from "../speakers/llm";
import { planEpisodeSpeakers } from "../speakers/plan";
import { createSpeakerRepo } from "../speakers/repo";
import { createSpeakerWriter } from "../speakers/write";
import type { SpeakersJobDeps } from "./speakersJob";

export const INDEX_JOB_TYPES = ["transcript", "speakers"];

/** The speakers module's LLM door: generateStructured over the ai_prompts rows. */
export const realGenerate: Generate = async (args) => {
  const out = await generateStructured(args);
  return {
    data: out.data,
    usage: { provider: out.stats.provider, model: out.stats.model ?? null, tokensIn: out.stats.tokens_in, tokensOut: out.stats.tokens_out },
  };
};

export function realSpeakersDeps(client: SupabaseClient, getSettings: () => Promise<PodcastIndexSettings>): SpeakersJobDeps {
  const repo = createSpeakerRepo(client);
  return {
    getSettings,
    plan: (episodeId, settings) =>
      planEpisodeSpeakers({ repo, generate: realGenerate, settings, warn: (message, data) => log.warn(message, data) }, episodeId),
    writer: createSpeakerWriter(client),
    spend: createSpendRepo(client),
    jobs: createJobRepo(client),
    now: () => new Date(),
  };
}

export function realIdentifyDeps(client: SupabaseClient, getSettings: () => Promise<PodcastIndexSettings>): IdentifyDeps {
  return {
    repo: createIdentifyRepo(client),
    getSettings,
    async search(query) {
      const r = await searchWebPeople({ supabase: client }, { query });
      return { people: r.people, query: r.query, provider: r.provider, searchId: r.search_id || null };
    },
    generate: realGenerate,
    create: (person, provenance) => createProfileFromWebPerson({ apify: getApifyDeps() }, { person, provenance }),
    spend: createSpendRepo(client),
    now: () => new Date(),
  };
}
```

In `ops-runner/src/podcastIndex/process.ts`, add to `IndexProcessDeps`:

```ts
  /** P3: the speaker identification loop (its own reaper inside). */
  startIdentify?: () => { stop(): Promise<void> };
```

start it next to the runner (`const identify = deps.startIdentify ? deps.startIdentify() : null;`) and stop it in `stop()` before the checker (`if (identify) await identify.stop();`).

In `ops-runner/src/main.ts`, import `createSpeakersHandler` from `"./podcastIndex/jobs/speakersJob"`, `startIdentifyLoop` from `"./podcastIndex/speakers/identifyLoop"`, and `realSpeakersDeps`, `realIdentifyDeps` from the wiring import; then:

```ts
          handlers: [
            createTranscriptHandler(realTranscriptDeps(db, getSettings)),
            createSpeakersHandler(realSpeakersDeps(db, getSettings)),
          ],
```

and add to the `startIndexProcess({ ... })` call:

```ts
      startIdentify: () => startIdentifyLoop(realIdentifyDeps(db, getSettings)),
```

- [ ] **Step 4: Run the tests and the whole ops-runner suite**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexWiring.test.ts src/__tests__/podcastIndexProcess.test.ts && npm run typecheck 2>&1 | tail -3 && TZ=UTC npx jest > ../.superpowers/sdd/2026-10-15-podcast-index-p3-speakers/ops-jest.log 2>&1; tail -6 ../.superpowers/sdd/2026-10-15-podcast-index-p3-speakers/ops-jest.log`
Expected: the two files PASS; typecheck clean; the full suite fails only `podcastIndexGold.test.ts` ("the committed gold set", red by design).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/podcastIndex/jobs/wiring.ts ops-runner/src/podcastIndex/process.ts ops-runner/src/main.ts ops-runner/src/__tests__/podcastIndexWiring.test.ts ops-runner/src/__tests__/podcastIndexProcess.test.ts
git commit -m "feat(podcast-index): the index process runs speakers jobs and the identification loop"
```

---

### Task 14: Worker cutover — breakdown and factcheck only

**Files:**
- Create: `worker/src/handlers.ts`
- Modify: `worker/src/index.ts`, `worker/src/queue.ts`, `worker/README.md`
- Delete: `worker/src/jobs/speakers.ts`, `worker/src/__tests__/speakerId.test.ts`, `worker/src/__tests__/speakersBreakdown.test.ts`
- Test: `worker/src/__tests__/handlers.test.ts`

**Interfaces:**
- Produces: `HANDLERS` (`{ breakdown, factcheck }`); `EpisodeJob.job_type: "breakdown" | "factcheck"`; `enqueueJob(episodeId, jobType: "breakdown" | "factcheck", opts)`. `currentJobState` is removed (only the speakers job used it).
- The `speakers` job type itself is unchanged (`episode_jobs_job_type_check` still allows it); only its runner moves, so nothing in the app changes.

- [ ] **Step 1: Write the failing test**

```ts
// worker/src/__tests__/handlers.test.ts
jest.mock("../jobs/breakdown", () => ({ runBreakdownJob: jest.fn() }));
jest.mock("../jobs/factcheck", () => ({ runFactcheckJob: jest.fn() }));
import { HANDLERS } from "../handlers";

describe("worker handlers", () => {
  it("claims only breakdown and factcheck: transcription (P2) and speaker naming (P3) run in ops-runner", () => {
    expect(Object.keys(HANDLERS).sort()).toEqual(["breakdown", "factcheck"]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/worker && npx jest src/__tests__/handlers.test.ts`
Expected: FAIL (`Cannot find module '../handlers'`).

- [ ] **Step 3: Move the handler map and drop speakers**

```ts
// worker/src/handlers.ts
// The episode_jobs types this worker claims. Transcription moved to ops-runner
// in podcast index P2 and speaker naming in P3; the worker runs the breakdown
// and factcheck LLM passes until ops-runner absorbs them.
import { runBreakdownJob } from "./jobs/breakdown";
import { runFactcheckJob } from "./jobs/factcheck";

export const HANDLERS = {
  breakdown: runBreakdownJob,
  factcheck: runFactcheckJob,
} as const;
```

In `worker/src/index.ts`: delete the three handler imports (`runBreakdownJob`, `runFactcheckJob`, `runSpeakersJob`) and the local `HANDLERS` constant, and add `import { HANDLERS } from "./handlers";`.

In `worker/src/queue.ts`: change `job_type: "breakdown" | "factcheck" | "speakers"` to `job_type: "breakdown" | "factcheck"`, change `enqueueJob`'s `jobType` parameter type the same way, and delete `currentJobState` with its doc comment.

Delete the speakers job and its tests:

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index
rm worker/src/jobs/speakers.ts worker/src/__tests__/speakerId.test.ts worker/src/__tests__/speakersBreakdown.test.ts
grep -rn "speakers" worker/src || echo "no speakers references left"
```

Expected: `no speakers references left` (or only comments that name the move, which are fine).

In `worker/README.md`, replace the sentence that says the worker "claims `speakers` (LLM naming; enqueues `breakdown` when the job's payload says `mode: full`), `breakdown` and `factcheck`" with: "claims `breakdown` and `factcheck`. Transcription (P2) and speaker naming (P3) run in ops-runner's podcast index process, whose `speakers` job enqueues `breakdown` when the job's payload says `mode: full`." In the enqueue-sources list, replace the `speakers` bullet with: "**ops-runner's speakers job** enqueues `breakdown` after it names an episode's speakers, only for `mode: full`."

- [ ] **Step 4: Run the worker gates**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/worker && npx tsc --noEmit -p tsconfig.json; echo "tsc $?"; npx jest 2>&1 | tail -5`
Expected: `tsc 0`; every suite passes (8 before minus the two deleted plus `handlers.test.ts` = 7).

- [ ] **Step 5: Commit**

```bash
git add worker/src/handlers.ts worker/src/index.ts worker/src/queue.ts worker/README.md worker/src/__tests__/handlers.test.ts
git rm --cached worker/src/jobs/speakers.ts worker/src/__tests__/speakerId.test.ts worker/src/__tests__/speakersBreakdown.test.ts
git commit -m "feat(worker): stop naming speakers; ops-runner's speakers job owns it (podcast index P3)"
```

---

### Task 15: The admin review service and routes

**Files:**
- Create: `schemas/podcastIndexReview.ts`
- Create: `services/podcastIndexReview/types.ts`, `services/podcastIndexReview/db.ts`, `services/podcastIndexReview/index.ts`
- Create: `pages/api/v2/admin/podcast-index/speakers/index.ts`, `pages/api/v2/admin/podcast-index/speakers/[id].ts`, `pages/api/v2/admin/podcast-index/identities/index.ts`, `pages/api/v2/admin/podcast-index/identities/[id].ts`, `pages/api/v2/admin/podcast-index/hosts/index.ts`
- Modify: `mocks/demo/OUT_OF_DEMO_SCOPE.ts`
- Test: `services/__tests__/podcastIndexReview.test.ts`, `__tests__/pages/api/v2/admin/podcast-index/review.test.ts`

**Interfaces:**
- Consumes: `nameNorm` (`@/schemas/podcast-index`, Task 3); `createProfileFromWebPerson` (`@/services/nomineeProfileService`); `requireAdmin` (`@/lib/api/adminGate`); SQL `link_speaker_group`, `podcast_index_host_suggestions` (Task 1).
- Produces (`schemas/podcastIndexReview.ts`): `SpeakerActionSchema` / `type SpeakerAction = { action: "link"; profile: string } | { action: "identify" } | { action: "not_a_person" } | { action: "ignore" }`; `IdentityActionSchema` / `type IdentityAction = { action: "link"; profile_id: string } | { action: "create" }`; `AcceptHostSchema` (`{ podcast_id, profile_id }` uuids).
- Produces (`services/podcastIndexReview`): types `ReviewCandidate { profile_id; score; name; slug }`, `ReviewEpisode`, `AmbiguousRow`, `UnmatchedGroup { row_id; podcast_id; podcast_name; name_norm; name; resolution: "unmatched" | "not_found"; rows: number; episodes: ReviewEpisode[] }`, `SpeakerReview { ambiguous: AmbiguousRow[]; unmatched: UnmatchedGroup[] }`, `IdentityPerson`, `IdentityGroup { row_id; podcast_id; podcast_name; episode_title; name; descriptor; rows; person: IdentityPerson | null; existing: ReviewCandidate[] }`, `HostSuggestion { podcast_id; podcast_name; profile_id; name; slug; episodes_with; episodes_checked }`, `type AliasKind`, `class ReviewError(code, status, message)`, `reviewFailure(err, fallbackCode, fallbackMessage): { status; code; message }`; functions `aliasKindFor(alias, profileName): AliasKind`, `groupUnmatched(rows: ReviewRowRecord[]): UnmatchedGroup[]`, `listSpeakerReview(client)`, `listIdentityReview(client)`, `resolveProfileRef(client, ref)`, `linkGroup(client, rowId, profileRef): Promise<{ linked: number; name: string }>`, `sendToIdentify(client, rowId, now?)`, `markGroup(client, rowId, action: "not_a_person" | "ignore")`, `createFromIdentity(client, rowId)`, `listHostSuggestions(client)`, `acceptHost(client, podcastId, profileId): Promise<{ name: string; show: string }>`.
- Routes (all `requireAdmin`, envelope): `GET /api/v2/admin/podcast-index/speakers` → `SpeakerReview`; `POST …/speakers/[id]` body `SpeakerAction`; `GET …/identities` → `IdentityGroup[]`; `POST …/identities/[id]` body `IdentityAction`; `GET …/hosts` → `HostSuggestion[]`; `POST …/hosts` body `{ podcast_id, profile_id }`.

- [ ] **Step 1: Write the failing service tests**

```ts
// services/__tests__/podcastIndexReview.test.ts
import { aliasKindFor, groupUnmatched, reviewFailure, ReviewError, type ReviewRowRecord } from "@/services/podcastIndexReview";
import { linkGroup } from "@/services/podcastIndexReview/db";

jest.mock("@/services/nomineeProfileService", () => ({ createProfileFromWebPerson: jest.fn() }));

const row = (over: Partial<ReviewRowRecord>): ReviewRowRecord => ({
  id: "r1", podcast_id: "pod", episode_id: "e1", published_at: "2026-10-10T00:00:00Z", label: "S1", name: "Bart Ehrman",
  name_norm: "bart ehrman", role: "guest", speaking_ms: 600_000, resolution: "unmatched", evidence: null, descriptor: null,
  candidates: null, identity: null, podcast: { name: "The Show" }, episode: { title: "Ep 1" }, ...over,
});

describe("aliasKindFor", () => {
  it("a single name is a first name on this show", () => expect(aliasKindFor("Jamie", "Jamie Vernon")).toBe("first_name_on_show"));
  it("the profile's own full name is confirmed", () => expect(aliasKindFor("Dr. Jamie Vernon", "Jamie Vernon")).toBe("confirmed"));
  it("any other full name is a nickname", () => expect(aliasKindFor("Jim Vernon", "Jamie Vernon")).toBe("nickname"));
});

describe("groupUnmatched", () => {
  it("groups by show and name, most frequent first, at most five episodes each", () => {
    const rows = [
      row({ id: "a" }),
      ...Array.from({ length: 6 }, (_, i) => row({ id: `j${i}`, name: "Jamie", name_norm: "jamie", episode_id: `e${i}` })),
      row({ id: "b", episode_id: "e9" }),
    ];
    const groups = groupUnmatched(rows);
    expect(groups.map((g) => [g.name, g.rows, g.row_id, g.episodes.length])).toEqual([["Jamie", 6, "j0", 5], ["Bart Ehrman", 2, "a", 2]]);
  });
});

describe("reviewFailure", () => {
  it("keeps a ReviewError's status and sentence, hides anything else", () => {
    expect(reviewFailure(new ReviewError("profile_not_found", 404, "No profile matches that."), "x", "y")).toEqual({ status: 404, code: "profile_not_found", message: "No profile matches that." });
    expect(reviewFailure(new Error("relation does not exist"), "speaker_action_failed", "Couldn't save that decision.")).toEqual({ status: 500, code: "speaker_action_failed", message: "Couldn't save that decision." });
  });
});

describe("linkGroup", () => {
  it("writes a show-scoped alias with the shared fold, then links the group under the profile's name", async () => {
    const upsert = jest.fn(async () => ({ error: null }));
    const rpc = jest.fn(async () => ({ data: 3, error: null }));
    const single = (data: unknown) => ({ maybeSingle: async () => ({ data, error: null }) });
    const client = {
      from: (table: string) => {
        if (table === "episode_speakers") return { select: () => ({ eq: () => single(row({ name: "Jamie", name_norm: "jamie" })) }) };
        if (table === "profiles") return { select: () => ({ eq: () => single({ id: "p-v", slug: "jamie-vernon", first_name: "Jamie", last_name: "Vernon" }) }) };
        return { upsert };
      },
      rpc,
    };
    const out = await linkGroup(client as never, "r1", "jamie-vernon");
    expect(out).toEqual({ linked: 3, name: "Jamie Vernon" });
    expect(upsert).toHaveBeenCalledWith(
      { profile_id: "p-v", podcast_id: "pod", alias: "Jamie", alias_norm: "jamie", kind: "first_name_on_show", source: "review" },
      { onConflict: "alias_norm,profile_id,podcast_id", ignoreDuplicates: true },
    );
    expect(rpc).toHaveBeenCalledWith("link_speaker_group", { p_podcast_id: "pod", p_name_norm: "jamie", p_profile_id: "p-v", p_display: "Jamie Vernon" });
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest services/__tests__/podcastIndexReview.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Write the body schemas**

```ts
// schemas/podcastIndexReview.ts
// Admin decisions in the podcast index review panes (spec §8.5). App-only.
import { z } from "zod";

export const SpeakerActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("link"), profile: z.string().trim().min(1).max(300) }),
  z.object({ action: z.literal("identify") }),
  z.object({ action: z.literal("not_a_person") }),
  z.object({ action: z.literal("ignore") }),
]);
export type SpeakerAction = z.infer<typeof SpeakerActionSchema>;

export const IdentityActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("link"), profile_id: z.string().uuid() }),
  z.object({ action: z.literal("create") }),
]);
export type IdentityAction = z.infer<typeof IdentityActionSchema>;

export const AcceptHostSchema = z.object({ podcast_id: z.string().uuid(), profile_id: z.string().uuid() });
export type AcceptHost = z.infer<typeof AcceptHostSchema>;
```

- [ ] **Step 4: Write the service**

```ts
// services/podcastIndexReview/types.ts
// The podcast index review panes' shapes (spec §8.5), shared by the routes,
// the TanStack hooks and the components.
export interface ReviewCandidate {
  profile_id: string;
  score: number;
  name: string;
  slug: string | null;
}

export interface ReviewEpisode {
  episode_id: string;
  title: string;
  published_at: string | null;
}

export interface AmbiguousRow {
  id: string;
  podcast_id: string;
  podcast_name: string;
  episode_id: string;
  episode_title: string;
  published_at: string | null;
  name: string;
  role: string;
  speaking_ms: number | null;
  evidence: string | null;
  descriptor: string | null;
  candidates: ReviewCandidate[];
}

export interface UnmatchedGroup {
  /** One row of the group; actions apply to the whole group (show + name). */
  row_id: string;
  podcast_id: string;
  podcast_name: string;
  name_norm: string;
  name: string;
  resolution: "unmatched" | "not_found";
  rows: number;
  episodes: ReviewEpisode[];
}

export interface SpeakerReview {
  ambiguous: AmbiguousRow[];
  unmatched: UnmatchedGroup[];
}

export interface IdentityPerson {
  name: string;
  headline: string;
  profiles: Array<{ platform: string; url: string }>;
}

export interface IdentityGroup {
  row_id: string;
  podcast_id: string;
  podcast_name: string;
  episode_title: string;
  name: string;
  descriptor: string | null;
  rows: number;
  person: IdentityPerson | null;
  existing: ReviewCandidate[];
}

export interface HostSuggestion {
  podcast_id: string;
  podcast_name: string;
  profile_id: string;
  name: string;
  slug: string | null;
  episodes_with: number;
  episodes_checked: number;
}

export type AliasKind = "first_name_on_show" | "confirmed" | "nickname";

/** A failure with a status and a sentence for the admin; anything else is a 500 with a generic sentence. */
export class ReviewError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ReviewError";
  }
}

export function reviewFailure(err: unknown, fallbackCode: string, fallbackMessage: string): { status: number; code: string; message: string } {
  if (err instanceof ReviewError) return { status: err.status, code: err.code, message: err.message };
  return { status: 500, code: fallbackCode, message: fallbackMessage };
}
```

```ts
// services/podcastIndexReview/db.ts
// The admin review queue for podcast index speakers (spec §8.5): reads over
// episode_speakers, and the decisions that write an alias, link a group, send
// a name to identification, or accept a host. Every write is service-role.
// Every decision about a name applies to the whole group (same show, same
// folded name), and writes an alias where it can, so the same name is never
// reviewed twice.
import type { SupabaseClient } from "@supabase/supabase-js";
import { nameNorm } from "@/schemas/podcast-index";
import { createProfileFromWebPerson } from "@/services/nomineeProfileService";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import {
  ReviewError,
  type AliasKind,
  type AmbiguousRow,
  type HostSuggestion,
  type IdentityGroup,
  type ReviewCandidate,
  type SpeakerReview,
  type UnmatchedGroup,
} from "./types";

export interface ReviewRowRecord {
  id: string;
  podcast_id: string;
  episode_id: string;
  published_at: string | null;
  label: string | null;
  name: string;
  name_norm: string;
  role: string;
  speaking_ms: number | null;
  resolution: string;
  evidence: string | null;
  descriptor: string | null;
  candidates: Array<{ profile_id: string; score: number }> | null;
  identity: Record<string, unknown> | null;
  podcast: { name: string } | Array<{ name: string }> | null;
  episode: { title: string } | Array<{ title: string }> | null;
}

const ROW_SELECT =
  "id,podcast_id,episode_id,published_at,label,name,name_norm,role,speaking_ms,resolution,evidence,descriptor,candidates,identity,podcast:podcasts(name),episode:episodes(title)";
const REVIEW_ROWS = 1000;
const MAX_AMBIGUOUS = 50;
const MAX_GROUPS = 100;
const GROUP_EPISODES = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const fullName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim();

export function aliasKindFor(alias: string, profileName: string): AliasKind {
  const a = nameNorm(alias);
  if (!a.includes(" ")) return "first_name_on_show";
  return a === nameNorm(profileName) ? "confirmed" : "nickname";
}

/** Unmatched rows grouped by show and folded name, most frequent first. */
export function groupUnmatched(rows: ReviewRowRecord[]): UnmatchedGroup[] {
  const groups = new Map<string, UnmatchedGroup>();
  for (const r of rows) {
    const key = `${r.podcast_id}|${r.name_norm}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        row_id: r.id,
        podcast_id: r.podcast_id,
        podcast_name: one(r.podcast)?.name ?? "",
        name_norm: r.name_norm,
        name: r.name,
        resolution: r.resolution === "not_found" ? "not_found" : "unmatched",
        rows: 0,
        episodes: [],
      };
      groups.set(key, g);
    }
    g.rows++;
    if (g.episodes.length < GROUP_EPISODES) g.episodes.push({ episode_id: r.episode_id, title: one(r.episode)?.title ?? "", published_at: r.published_at });
  }
  return Array.from(groups.values()).sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
}

async function profileCards(client: SupabaseClient, ids: string[]): Promise<Map<string, { name: string; slug: string | null }>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await client.from("profiles").select("id,slug,first_name,last_name").in("id", ids);
  if (error) throw new ReviewError("profiles_read_failed", 500, "Couldn't load the profiles.");
  return new Map(
    ((data ?? []) as Array<{ id: string; slug: string | null; first_name: string | null; last_name: string | null }>).map((p) => [p.id, { name: fullName(p), slug: p.slug }]),
  );
}

const toCandidates = (ids: Array<{ profile_id: string; score: number }>, cards: Map<string, { name: string; slug: string | null }>): ReviewCandidate[] =>
  ids.map((c) => ({ profile_id: c.profile_id, score: c.score, name: cards.get(c.profile_id)?.name ?? "", slug: cards.get(c.profile_id)?.slug ?? null }));

export async function listSpeakerReview(client: SupabaseClient): Promise<SpeakerReview> {
  const { data, error } = await client
    .from("episode_speakers")
    .select(ROW_SELECT)
    .in("resolution", ["ambiguous", "unmatched", "not_found"])
    .eq("locked", false)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(REVIEW_ROWS);
  if (error) throw new ReviewError("speaker_review_failed", 500, "Couldn't load the speaker queue.");
  const rows = (data ?? []) as unknown as ReviewRowRecord[];
  const ambiguousRows = rows.filter((r) => r.resolution === "ambiguous").slice(0, MAX_AMBIGUOUS);
  const cards = await profileCards(client, Array.from(new Set(ambiguousRows.flatMap((r) => (r.candidates ?? []).map((c) => c.profile_id)))));
  const ambiguous: AmbiguousRow[] = ambiguousRows.map((r) => ({
    id: r.id,
    podcast_id: r.podcast_id,
    podcast_name: one(r.podcast)?.name ?? "",
    episode_id: r.episode_id,
    episode_title: one(r.episode)?.title ?? "",
    published_at: r.published_at,
    name: r.name,
    role: r.role,
    speaking_ms: r.speaking_ms,
    evidence: r.evidence,
    descriptor: r.descriptor,
    candidates: toCandidates(r.candidates ?? [], cards),
  }));
  return { ambiguous, unmatched: groupUnmatched(rows.filter((r) => r.resolution !== "ambiguous")).slice(0, MAX_GROUPS) };
}

export async function listIdentityReview(client: SupabaseClient): Promise<IdentityGroup[]> {
  const { data, error } = await client
    .from("episode_speakers")
    .select(ROW_SELECT)
    .eq("resolution", "needs_review")
    .eq("locked", false)
    .order("created_at", { ascending: false })
    .limit(REVIEW_ROWS);
  if (error) throw new ReviewError("identity_review_failed", 500, "Couldn't load the identities to review.");
  const groups = new Map<string, { first: ReviewRowRecord; rows: number }>();
  for (const r of (data ?? []) as unknown as ReviewRowRecord[]) {
    const key = `${r.podcast_id}|${r.name_norm}`;
    const g = groups.get(key);
    if (g) g.rows++;
    else groups.set(key, { first: r, rows: 1 });
  }
  const existingIds = (r: ReviewRowRecord) => ((r.identity?.existing_profile_ids as string[] | undefined) ?? []).filter((id) => typeof id === "string");
  const cards = await profileCards(client, Array.from(new Set(Array.from(groups.values()).flatMap((g) => existingIds(g.first)))));
  return Array.from(groups.values()).map(({ first: r, rows }) => {
    const person = (r.identity?.person as CachedWebPerson | undefined) ?? null;
    return {
      row_id: r.id,
      podcast_id: r.podcast_id,
      podcast_name: one(r.podcast)?.name ?? "",
      episode_title: one(r.episode)?.title ?? "",
      name: r.name,
      descriptor: r.descriptor,
      rows,
      person: person ? { name: person.name, headline: person.headline, profiles: person.profiles.map((p) => ({ platform: p.platform, url: p.url })) } : null,
      existing: toCandidates(existingIds(r).map((id) => ({ profile_id: id, score: 0 })), cards),
    };
  });
}

async function loadRow(client: SupabaseClient, rowId: string): Promise<ReviewRowRecord> {
  const { data, error } = await client.from("episode_speakers").select(ROW_SELECT).eq("id", rowId).maybeSingle();
  if (error) throw new ReviewError("row_read_failed", 500, "Couldn't load that speaker.");
  if (!data) throw new ReviewError("row_not_found", 404, "That speaker is no longer in the queue.");
  return data as unknown as ReviewRowRecord;
}

/** A profile by uuid, @handle, slug, or a pasted dlogos.xyz URL. */
export async function resolveProfileRef(
  client: SupabaseClient,
  ref: string,
): Promise<{ id: string; slug: string | null; first_name: string | null; last_name: string | null } | null> {
  const r = ref.trim().replace(/^https?:\/\/[^/]+\/(?:profiles\/)?/i, "").replace(/\/+$/, "");
  const q = client.from("profiles").select("id,slug,first_name,last_name");
  const { data, error } = UUID.test(r)
    ? await q.eq("id", r).maybeSingle()
    : r.startsWith("@")
      ? await q.eq("x_handle", r.toLowerCase()).maybeSingle()
      : await q.eq("slug", r.toLowerCase()).maybeSingle();
  if (error) throw new ReviewError("profile_read_failed", 500, "Couldn't look that profile up.");
  return (data as { id: string; slug: string | null; first_name: string | null; last_name: string | null } | null) ?? null;
}

export async function linkGroup(client: SupabaseClient, rowId: string, profileRef: string): Promise<{ linked: number; name: string }> {
  const row = await loadRow(client, rowId);
  const profile = await resolveProfileRef(client, profileRef);
  if (!profile) throw new ReviewError("profile_not_found", 404, "No profile matches that slug, handle or id.");
  const display = fullName(profile) || row.name;
  const { error: aliasError } = await client.from("profile_aliases").upsert(
    { profile_id: profile.id, podcast_id: row.podcast_id, alias: row.name, alias_norm: row.name_norm, kind: aliasKindFor(row.name, display), source: "review" },
    { onConflict: "alias_norm,profile_id,podcast_id", ignoreDuplicates: true },
  );
  if (aliasError) throw new ReviewError("alias_write_failed", 500, "Couldn't save the alias.");
  const { data, error } = await client.rpc("link_speaker_group", {
    p_podcast_id: row.podcast_id,
    p_name_norm: row.name_norm,
    p_profile_id: profile.id,
    p_display: display,
  });
  if (error) throw new ReviewError("link_failed", 500, "Couldn't link that speaker.");
  return { linked: Number(data ?? 0), name: display };
}

export async function sendToIdentify(client: SupabaseClient, rowId: string, now: () => Date = () => new Date()): Promise<number> {
  const row = await loadRow(client, rowId);
  const { error } = await client.from("speaker_identify_queue").upsert(
    {
      podcast_id: row.podcast_id,
      name_norm: row.name_norm,
      name: row.name,
      descriptor: row.descriptor,
      episode_id: row.episode_id,
      lane: "on_demand",
      status: "queued",
      attempts: 0,
      available_at: now().toISOString(),
      started_at: null,
      outcome: null,
      profile_id: null,
      identity: null,
      error: null,
    },
    { onConflict: "podcast_id,name_norm" },
  );
  if (error) throw new ReviewError("identify_queue_failed", 500, "Couldn't queue that name.");
  const { data, error: rowsError } = await client
    .from("episode_speakers")
    .update({ resolution: "identifying" })
    .eq("podcast_id", row.podcast_id)
    .eq("name_norm", row.name_norm)
    .eq("locked", false)
    .in("resolution", ["unmatched", "not_found", "ambiguous", "needs_review"])
    .select("id");
  if (rowsError) throw new ReviewError("identify_rows_failed", 500, "Couldn't mark those rows.");
  return (data ?? []).length;
}

export async function markGroup(client: SupabaseClient, rowId: string, action: "not_a_person" | "ignore"): Promise<number> {
  const row = await loadRow(client, rowId);
  const values = action === "not_a_person" ? { locked: true, resolution: "unnamed", profile_id: null } : { locked: true };
  const { data, error } = await client
    .from("episode_speakers")
    .update(values)
    .eq("podcast_id", row.podcast_id)
    .eq("name_norm", row.name_norm)
    .eq("locked", false)
    .select("id");
  if (error) throw new ReviewError("mark_failed", 500, "Couldn't save that decision.");
  return (data ?? []).length;
}

export async function createFromIdentity(client: SupabaseClient, rowId: string): Promise<{ linked: number; name: string }> {
  const row = await loadRow(client, rowId);
  const identity = row.identity as { person?: CachedWebPerson; query?: string; provider?: string } | null;
  if (!identity?.person) throw new ReviewError("no_identity", 409, "This row has no confirmed web person to create from.");
  const made = await createProfileFromWebPerson({
    person: identity.person,
    provenance: { query: identity.query ?? identity.person.name, provider: identity.provider ?? "unknown" },
    force: true,
  });
  if (!made.profile) throw new ReviewError("create_failed", 500, "Couldn't create that profile.");
  return linkGroup(client, rowId, made.profile.id);
}

export async function listHostSuggestions(client: SupabaseClient): Promise<HostSuggestion[]> {
  const { data, error } = await client.rpc("podcast_index_host_suggestions", { p_limit: 50 });
  if (error) throw new ReviewError("host_suggestions_failed", 500, "Couldn't load host suggestions.");
  const rows = (data ?? []) as Array<{ podcast_id: string; profile_id: string; episodes_with: number; episodes_checked: number }>;
  if (rows.length === 0) return [];
  const cards = await profileCards(client, Array.from(new Set(rows.map((r) => r.profile_id))));
  const { data: shows, error: showsError } = await client.from("podcasts").select("id,name").in("id", Array.from(new Set(rows.map((r) => r.podcast_id))));
  if (showsError) throw new ReviewError("podcasts_read_failed", 500, "Couldn't load the shows.");
  const showName = new Map(((shows ?? []) as Array<{ id: string; name: string }>).map((s) => [s.id, s.name]));
  return rows.map((r) => ({
    podcast_id: r.podcast_id,
    podcast_name: showName.get(r.podcast_id) ?? "",
    profile_id: r.profile_id,
    name: cards.get(r.profile_id)?.name ?? "",
    slug: cards.get(r.profile_id)?.slug ?? null,
    episodes_with: r.episodes_with,
    episodes_checked: r.episodes_checked,
  }));
}

export async function acceptHost(client: SupabaseClient, podcastId: string, profileId: string): Promise<{ name: string; show: string }> {
  const { data: last, error: readError } = await client
    .from("podcast_hosts")
    .select("position")
    .eq("podcast_id", podcastId)
    .order("position", { ascending: false })
    .limit(1);
  if (readError) throw new ReviewError("hosts_read_failed", 500, "Couldn't read the show's hosts.");
  const position = (((last ?? []) as Array<{ position: number }>)[0]?.position ?? -1) + 1;
  const { error } = await client.from("podcast_hosts").insert({ podcast_id: podcastId, profile_id: profileId, position });
  if (error && (error as { code?: string }).code !== "23505") throw new ReviewError("host_write_failed", 500, "Couldn't add that host.");
  const cards = await profileCards(client, [profileId]);
  const { data: show } = await client.from("podcasts").select("name").eq("id", podcastId).maybeSingle();
  return { name: cards.get(profileId)?.name ?? "", show: (show as { name?: string } | null)?.name ?? "" };
}
```

```ts
// services/podcastIndexReview/index.ts
export * from "./types";
export {
  aliasKindFor,
  groupUnmatched,
  listSpeakerReview,
  listIdentityReview,
  resolveProfileRef,
  linkGroup,
  sendToIdentify,
  markGroup,
  createFromIdentity,
  listHostSuggestions,
  acceptHost,
  type ReviewRowRecord,
} from "./db";
```

- [ ] **Step 5: Run the service tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest services/__tests__/podcastIndexReview.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing route tests**

```ts
// __tests__/pages/api/v2/admin/podcast-index/review.test.ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn(async () => ({ serviceClient: {}, adminEmail: "a@dlogos.xyz" })) }));
jest.mock("@/services/podcastIndexReview", () => {
  const types = jest.requireActual("@/services/podcastIndexReview/types");
  return {
    ...types,
    listSpeakerReview: jest.fn(),
    linkGroup: jest.fn(),
    sendToIdentify: jest.fn(),
    markGroup: jest.fn(),
    listIdentityReview: jest.fn(),
    createFromIdentity: jest.fn(),
    listHostSuggestions: jest.fn(),
    acceptHost: jest.fn(),
  };
});

import speakersHandler from "@/pages/api/v2/admin/podcast-index/speakers/index";
import speakerActionHandler from "@/pages/api/v2/admin/podcast-index/speakers/[id]";
import hostsHandler from "@/pages/api/v2/admin/podcast-index/hosts/index";
import * as review from "@/services/podcastIndexReview";

const call = async (handler: (req: NextApiRequest, res: NextApiResponse) => unknown, opts: Parameters<typeof createMocks>[0]) => {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>(opts);
  await handler(req, res);
  return { status: res._getStatusCode(), body: res._getJSONData() };
};

describe("podcast index review routes", () => {
  it("lists the speaker queue", async () => {
    (review.listSpeakerReview as jest.Mock).mockResolvedValue({ ambiguous: [], unmatched: [] });
    const out = await call(speakersHandler as never, { method: "GET" });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ success: true, data: { ambiguous: [], unmatched: [] } });
  });

  it("rejects an unknown action with a sentence", async () => {
    const out = await call(speakerActionHandler as never, { method: "POST", query: { id: "r1" }, body: { action: "delete" } });
    expect(out.status).toBe(400);
    expect(out.body).toMatchObject({ success: false, error: "invalid_body", message: "That action is not valid." });
  });

  it("links a group and says how many rows", async () => {
    (review.linkGroup as jest.Mock).mockResolvedValue({ linked: 2, name: "Jamie Vernon" });
    const out = await call(speakerActionHandler as never, { method: "POST", query: { id: "r1" }, body: { action: "link", profile: "jamie-vernon" } });
    expect(review.linkGroup).toHaveBeenCalledWith({}, "r1", "jamie-vernon");
    expect(out.body).toMatchObject({ success: true, message: "Linked 2 rows to Jamie Vernon." });
  });

  it("passes a ReviewError's status and sentence through", async () => {
    (review.linkGroup as jest.Mock).mockRejectedValue(new review.ReviewError("profile_not_found", 404, "No profile matches that slug, handle or id."));
    const out = await call(speakerActionHandler as never, { method: "POST", query: { id: "r1" }, body: { action: "link", profile: "nobody" } });
    expect(out.status).toBe(404);
    expect(out.body).toMatchObject({ error: "profile_not_found", message: "No profile matches that slug, handle or id." });
  });

  it("never leaks a driver error", async () => {
    (review.markGroup as jest.Mock).mockRejectedValue(new Error('relation "episode_speakers" does not exist'));
    const out = await call(speakerActionHandler as never, { method: "POST", query: { id: "r1" }, body: { action: "ignore" } });
    expect(out.status).toBe(500);
    expect(JSON.stringify(out.body)).not.toContain("relation");
    expect(out.body).toMatchObject({ error: "speaker_action_failed", message: "Couldn't save that decision." });
  });

  it("accepts a host suggestion", async () => {
    (review.acceptHost as jest.Mock).mockResolvedValue({ name: "Jamie Vernon", show: "The Show" });
    const ids = { podcast_id: "11111111-1111-4111-8111-111111111111", profile_id: "22222222-2222-4222-8222-222222222222" };
    const out = await call(hostsHandler as never, { method: "POST", body: ids });
    expect(review.acceptHost).toHaveBeenCalledWith({}, ids.podcast_id, ids.profile_id);
    expect(out.body).toMatchObject({ success: true, message: "Added Jamie Vernon as a host of The Show." });
  });
});
```

- [ ] **Step 7: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest __tests__/pages/api/v2/admin/podcast-index`
Expected: FAIL (route modules not found).

- [ ] **Step 8: Write the routes**

```ts
// pages/api/v2/admin/podcast-index/speakers/index.ts
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { listSpeakerReview, reviewFailure } from "@/services/podcastIndexReview";

/** GET: ambiguous speakers and unmatched names (spec §8.5, Review: speakers). */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;
  try {
    return res.status(200).json(successResponse(await listSpeakerReview(gate.serviceClient)));
  } catch (err) {
    console.error("[admin/podcast-index/speakers] list failed:", err instanceof Error ? err.message : "unknown");
    const f = reviewFailure(err, "speaker_review_failed", "Couldn't load the speaker queue.");
    return res.status(f.status).json(errorResponse(f.code, f.message));
  }
}
```

```ts
// pages/api/v2/admin/podcast-index/speakers/[id].ts
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { SpeakerActionSchema } from "@/schemas/podcastIndexReview";
import { linkGroup, markGroup, reviewFailure, sendToIdentify } from "@/services/podcastIndexReview";

/** POST: a decision about one speaker row's group (same show, same name). */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;
  const id = typeof req.query.id === "string" ? req.query.id : "";
  const parsed = SpeakerActionSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json(errorResponse("invalid_body", "That action is not valid."));
  const a = parsed.data;
  try {
    if (a.action === "link") {
      const r = await linkGroup(gate.serviceClient, id, a.profile);
      return res.status(200).json(successResponse(r, `Linked ${r.linked} ${r.linked === 1 ? "row" : "rows"} to ${r.name}.`));
    }
    if (a.action === "identify") {
      const updated = await sendToIdentify(gate.serviceClient, id);
      return res.status(200).json(successResponse({ updated }, "Queued for identification."));
    }
    const updated = await markGroup(gate.serviceClient, id, a.action);
    return res.status(200).json(successResponse({ updated }, a.action === "not_a_person" ? "Marked as not a person." : "Removed from the queue."));
  } catch (err) {
    console.error("[admin/podcast-index/speakers] action failed:", err instanceof Error ? err.message : "unknown");
    const f = reviewFailure(err, "speaker_action_failed", "Couldn't save that decision.");
    return res.status(f.status).json(errorResponse(f.code, f.message));
  }
}
```

```ts
// pages/api/v2/admin/podcast-index/identities/index.ts
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { listIdentityReview, reviewFailure } from "@/services/podcastIndexReview";

/** GET: names the web search confirmed but existing profiles share (spec §8.5, Review: identities). */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;
  try {
    return res.status(200).json(successResponse(await listIdentityReview(gate.serviceClient)));
  } catch (err) {
    console.error("[admin/podcast-index/identities] list failed:", err instanceof Error ? err.message : "unknown");
    const f = reviewFailure(err, "identity_review_failed", "Couldn't load the identities to review.");
    return res.status(f.status).json(errorResponse(f.code, f.message));
  }
}
```

```ts
// pages/api/v2/admin/podcast-index/identities/[id].ts
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { IdentityActionSchema } from "@/schemas/podcastIndexReview";
import { createFromIdentity, linkGroup, reviewFailure } from "@/services/podcastIndexReview";

/** POST: link the group to one of the existing profiles, or create a separate one from the confirmed web person. */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;
  const id = typeof req.query.id === "string" ? req.query.id : "";
  const parsed = IdentityActionSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json(errorResponse("invalid_body", "That action is not valid."));
  try {
    const r = parsed.data.action === "link"
      ? await linkGroup(gate.serviceClient, id, parsed.data.profile_id)
      : await createFromIdentity(gate.serviceClient, id);
    const verb = parsed.data.action === "create" ? `Created ${r.name} and linked` : "Linked";
    return res.status(200).json(successResponse(r, `${verb} ${r.linked} ${r.linked === 1 ? "row" : "rows"}${parsed.data.action === "link" ? ` to ${r.name}` : ""}.`));
  } catch (err) {
    console.error("[admin/podcast-index/identities] action failed:", err instanceof Error ? err.message : "unknown");
    const f = reviewFailure(err, "identity_action_failed", "Couldn't save that decision.");
    return res.status(f.status).json(errorResponse(f.code, f.message));
  }
}
```

```ts
// pages/api/v2/admin/podcast-index/hosts/index.ts
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { AcceptHostSchema } from "@/schemas/podcastIndexReview";
import { acceptHost, listHostSuggestions, reviewFailure } from "@/services/podcastIndexReview";

/**
 * GET: people who speak on most of a show's recent episodes but are not its
 * hosts (spec §6.2 host hardening). POST: accept one into podcast_hosts.
 * Never written automatically: hosts drive the guest-hosting rule.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "POST"] });
  if (!gate) return;
  try {
    if (req.method === "GET") return res.status(200).json(successResponse(await listHostSuggestions(gate.serviceClient)));
    const parsed = AcceptHostSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json(errorResponse("invalid_body", "Pick a show and a person."));
    const r = await acceptHost(gate.serviceClient, parsed.data.podcast_id, parsed.data.profile_id);
    return res.status(200).json(successResponse(r, `Added ${r.name} as a host of ${r.show}.`));
  } catch (err) {
    console.error("[admin/podcast-index/hosts] failed:", err instanceof Error ? err.message : "unknown");
    const f = reviewFailure(err, "host_review_failed", "Couldn't update the hosts.");
    return res.status(f.status).json(errorResponse(f.code, f.message));
  }
}
```

In `mocks/demo/OUT_OF_DEMO_SCOPE.ts`, add to `tables` (next to `podcast_tracking`):

```ts
    episode_speakers:
      "podcast index speakers (admin review panes only in P3); demo mode has no admin session and nothing public reads it yet",
    profile_aliases: "podcast index name aliases, written by the admin review panes; admin-only",
    speaker_identify_queue: "podcast index identification queue (ops-runner + admin review); admin-only",
```

and to the rpcs ledger (the object the file uses for rpcs):

```ts
    link_speaker_group: "podcast index admin review write; admin-only",
    podcast_index_host_suggestions: "podcast index admin review read; admin-only",
```

- [ ] **Step 9: Run the route, service and demo coverage tests**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest __tests__/pages/api/v2/admin/podcast-index services/__tests__/podcastIndexReview.test.ts mocks/demo/__tests__/coverage.test.ts`
Expected: PASS (the coverage test fails on any new `.from(...)` or `.rpc(...)` not ledgered).

- [ ] **Step 10: Commit**

```bash
git add schemas/podcastIndexReview.ts services/podcastIndexReview pages/api/v2/admin/podcast-index mocks/demo/OUT_OF_DEMO_SCOPE.ts services/__tests__/podcastIndexReview.test.ts __tests__/pages/api/v2/admin/podcast-index
git commit -m "feat(admin): podcast index review service and routes (speakers, identities, hosts)"
```

---

### Task 16: The "Podcast index" admin tab

**Files:**
- Modify: `lib/queryKeys.ts` (`podcastIndexKeys`)
- Create: `hooks/queries/usePodcastIndexReview.ts`
- Create: `components/admin/podcastIndex/PodcastIndexAdminSection.tsx`, `SpeakerReviewPane.tsx`, `IdentityReviewPane.tsx`, `HostSuggestionsPane.tsx`
- Modify: `pages/admin/index.tsx` (one button in each of the two tab bars, g144; the section render)
- Test: `components/admin/podcastIndex/__tests__/PodcastIndexAdminSection.test.tsx`, `hooks/queries/__tests__/usePodcastIndexReview.test.ts`

**Interfaces:**
- Consumes: the Task 15 routes and types; `hubFetch`, `hubFetchEnvelope` (`components/admin/hub/data/hubFetch`).
- Produces: `podcastIndexKeys = { all, speakers(), identities(), hosts() }`; hooks `useSpeakerReview()`, `useIdentityReview()`, `useHostSuggestions()`, `useSpeakerAction()` (variables `{ rowId: string; action: SpeakerAction }`), `useIdentityAction()` (`{ rowId: string; action: IdentityAction }`), `useAcceptHost()` (`{ podcast_id: string; profile_id: string }`); pure cache helpers `withoutSpeakerRow(review, rowId)`, `withoutIdentity(groups, rowId)`, `withoutHost(list, podcastId, profileId)`; `PodcastIndexAdminSection` (default export not used; named export).

- [ ] **Step 1: Write the failing tests**

```ts
// hooks/queries/__tests__/usePodcastIndexReview.test.ts
import { withoutHost, withoutIdentity, withoutSpeakerRow } from "@/hooks/queries/usePodcastIndexReview";

describe("optimistic review helpers", () => {
  it("removes an ambiguous row or an unmatched group by its row id", () => {
    const review = {
      ambiguous: [{ id: "a" }, { id: "b" }],
      unmatched: [{ row_id: "g1" }, { row_id: "g2" }],
    } as never;
    expect(withoutSpeakerRow(review, "a")).toEqual({ ambiguous: [{ id: "b" }], unmatched: [{ row_id: "g1" }, { row_id: "g2" }] });
    expect(withoutSpeakerRow(review, "g2")).toEqual({ ambiguous: [{ id: "a" }, { id: "b" }], unmatched: [{ row_id: "g1" }] });
  });
  it("removes an identity group and a host suggestion", () => {
    expect(withoutIdentity([{ row_id: "x" }, { row_id: "y" }] as never, "x")).toEqual([{ row_id: "y" }]);
    expect(withoutHost([{ podcast_id: "p", profile_id: "1" }, { podcast_id: "p", profile_id: "2" }] as never, "p", "1")).toEqual([{ podcast_id: "p", profile_id: "2" }]);
  });
});
```

```tsx
// components/admin/podcastIndex/__tests__/PodcastIndexAdminSection.test.tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { PodcastIndexAdminSection } from "@/components/admin/podcastIndex/PodcastIndexAdminSection";

const speakerMutate = jest.fn();
jest.mock("@/hooks/queries/usePodcastIndexReview", () => ({
  useSpeakerReview: () => ({
    isLoading: false,
    error: null,
    data: {
      ambiguous: [],
      unmatched: [
        { row_id: "r1", podcast_id: "p", podcast_name: "The Show", name_norm: "bart ehrman", name: "Bart Ehrman", resolution: "unmatched", rows: 3, episodes: [{ episode_id: "e1", title: "Ep 1", published_at: null }] },
      ],
    },
  }),
  useIdentityReview: () => ({ isLoading: false, error: null, data: [] }),
  useHostSuggestions: () => ({ isLoading: false, error: null, data: [] }),
  useSpeakerAction: () => ({ mutate: speakerMutate, isPending: false }),
  useIdentityAction: () => ({ mutate: jest.fn(), isPending: false }),
  useAcceptHost: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe("PodcastIndexAdminSection", () => {
  beforeEach(() => speakerMutate.mockClear());

  it("lists unmatched names with how often they came up", () => {
    render(<PodcastIndexAdminSection />);
    expect(screen.getByText("Bart Ehrman")).toBeInTheDocument();
    expect(screen.getByText(/3 episodes on The Show/)).toBeInTheDocument();
  });

  it("links a name to the profile the admin typed", () => {
    render(<PodcastIndexAdminSection />);
    fireEvent.change(screen.getByLabelText("Profile for Bart Ehrman"), { target: { value: "bart-ehrman" } });
    fireEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(speakerMutate).toHaveBeenCalledWith({ rowId: "r1", action: { action: "link", profile: "bart-ehrman" } }, expect.any(Object));
  });

  it("sends a name to identification and ignores another", () => {
    render(<PodcastIndexAdminSection />);
    fireEvent.click(screen.getByRole("button", { name: "Identify" }));
    fireEvent.click(screen.getByRole("button", { name: "Ignore" }));
    expect(speakerMutate.mock.calls.map((c) => c[0].action)).toEqual([{ action: "identify" }, { action: "ignore" }]);
  });

  it("says when a pane has nothing to review", () => {
    render(<PodcastIndexAdminSection />);
    fireEvent.click(screen.getByRole("tab", { name: "Hosts" }));
    expect(screen.getByText("No host suggestions.")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest hooks/queries/__tests__/usePodcastIndexReview.test.ts components/admin/podcastIndex`
Expected: FAIL (modules not found).

- [ ] **Step 3: Add the query keys and hooks**

In `lib/queryKeys.ts`, after `adminHubKeys`:

```ts
/** Admin → Podcast index review panes (GET /api/v2/admin/podcast-index/*). */
export const podcastIndexKeys = {
  all: ["podcastIndexReview"] as const,
  speakers: () => ["podcastIndexReview", "speakers"] as const,
  identities: () => ["podcastIndexReview", "identities"] as const,
  hosts: () => ["podcastIndexReview", "hosts"] as const,
} as const;
```

```ts
// hooks/queries/usePodcastIndexReview.ts
// The podcast index review panes' data (spec §8.5). Every decision removes
// its row from the cache at once and puts it back if the route refuses.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hubFetch, hubFetchEnvelope } from "@/components/admin/hub/data/hubFetch";
import { podcastIndexKeys } from "@/lib/queryKeys";
import type { IdentityAction, SpeakerAction } from "@/schemas/podcastIndexReview";
import type { HostSuggestion, IdentityGroup, SpeakerReview } from "@/services/podcastIndexReview/types";

const BASE = "/api/v2/admin/podcast-index";
const STALE_MS = 30_000;

export function withoutSpeakerRow(review: SpeakerReview, rowId: string): SpeakerReview {
  return { ambiguous: review.ambiguous.filter((r) => r.id !== rowId), unmatched: review.unmatched.filter((g) => g.row_id !== rowId) };
}
export const withoutIdentity = (groups: IdentityGroup[], rowId: string) => groups.filter((g) => g.row_id !== rowId);
export const withoutHost = (list: HostSuggestion[], podcastId: string, profileId: string) =>
  list.filter((h) => !(h.podcast_id === podcastId && h.profile_id === profileId));

const post = (path: string, body: unknown) => hubFetchEnvelope<unknown>(path, { method: "POST", body: JSON.stringify(body) });

export const useSpeakerReview = () =>
  useQuery({ queryKey: podcastIndexKeys.speakers(), queryFn: () => hubFetch<SpeakerReview>(`${BASE}/speakers`), staleTime: STALE_MS });
export const useIdentityReview = () =>
  useQuery({ queryKey: podcastIndexKeys.identities(), queryFn: () => hubFetch<IdentityGroup[]>(`${BASE}/identities`), staleTime: STALE_MS });
export const useHostSuggestions = () =>
  useQuery({ queryKey: podcastIndexKeys.hosts(), queryFn: () => hubFetch<HostSuggestion[]>(`${BASE}/hosts`), staleTime: STALE_MS });

export function useSpeakerAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rowId, action }: { rowId: string; action: SpeakerAction }) => post(`${BASE}/speakers/${rowId}`, action),
    onMutate: async ({ rowId }) => {
      await qc.cancelQueries({ queryKey: podcastIndexKeys.speakers() });
      const previous = qc.getQueryData<SpeakerReview>(podcastIndexKeys.speakers());
      if (previous) qc.setQueryData(podcastIndexKeys.speakers(), withoutSpeakerRow(previous, rowId));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(podcastIndexKeys.speakers(), ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: podcastIndexKeys.all }),
  });
}

export function useIdentityAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rowId, action }: { rowId: string; action: IdentityAction }) => post(`${BASE}/identities/${rowId}`, action),
    onMutate: async ({ rowId }) => {
      await qc.cancelQueries({ queryKey: podcastIndexKeys.identities() });
      const previous = qc.getQueryData<IdentityGroup[]>(podcastIndexKeys.identities());
      if (previous) qc.setQueryData(podcastIndexKeys.identities(), withoutIdentity(previous, rowId));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(podcastIndexKeys.identities(), ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: podcastIndexKeys.all }),
  });
}

export function useAcceptHost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { podcast_id: string; profile_id: string }) => post(`${BASE}/hosts`, body),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: podcastIndexKeys.hosts() });
      const previous = qc.getQueryData<HostSuggestion[]>(podcastIndexKeys.hosts());
      if (previous) qc.setQueryData(podcastIndexKeys.hosts(), withoutHost(previous, body.podcast_id, body.profile_id));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(podcastIndexKeys.hosts(), ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: podcastIndexKeys.hosts() }),
  });
}
```

- [ ] **Step 4: Write the panes**

```tsx
// components/admin/podcastIndex/PodcastIndexAdminSection.tsx
// Admin → Podcast index (spec §8.5). P3 carries the three review panes;
// health, tracked shows, appearances and settings arrive with their phases.
import { useState } from "react";
import { HostSuggestionsPane } from "./HostSuggestionsPane";
import { IdentityReviewPane } from "./IdentityReviewPane";
import { SpeakerReviewPane } from "./SpeakerReviewPane";

const PANES = [
  { id: "speakers", label: "Speakers" },
  { id: "identities", label: "Identities" },
  { id: "hosts", label: "Hosts" },
] as const;
type PaneId = (typeof PANES)[number]["id"];

export function PodcastIndexAdminSection() {
  const [pane, setPane] = useState<PaneId>("speakers");
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Podcast index review" className="flex gap-2">
        {PANES.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={pane === p.id}
            onClick={() => setPane(p.id)}
            className={`rounded-full px-4 py-2 text-sm font-medium ${pane === p.id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {pane === "speakers" && <SpeakerReviewPane />}
      {pane === "identities" && <IdentityReviewPane />}
      {pane === "hosts" && <HostSuggestionsPane />}
    </div>
  );
}

/** Loading, error and empty states shared by the panes. */
export function PaneState({ isLoading, error, empty, emptyText }: { isLoading: boolean; error: unknown; empty: boolean; emptyText: string }) {
  if (isLoading) return <p className="text-sm text-slate-500">Loading.</p>;
  if (error) return <p className="text-sm text-red-600">{error instanceof Error ? error.message : "That did not load."}</p>;
  if (empty) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return null;
}
```

```tsx
// components/admin/podcastIndex/SpeakerReviewPane.tsx
// Review: speakers. Ambiguous rows show their candidates side by side;
// unmatched names are grouped by show and name. Every decision applies to the
// whole group and, for a link, teaches an alias so it is not asked again.
import { useState } from "react";
import { toast } from "sonner";
import { useSpeakerAction, useSpeakerReview } from "@/hooks/queries/usePodcastIndexReview";
import type { SpeakerAction } from "@/schemas/podcastIndexReview";
import { PaneState } from "./PodcastIndexAdminSection";

const minutes = (ms: number | null) => (ms ? `${Math.round(ms / 60_000)} min` : "");

export function SpeakerReviewPane() {
  const review = useSpeakerReview();
  const act = useSpeakerAction();
  const [refs, setRefs] = useState<Record<string, string>>({});
  const decide = (rowId: string, action: SpeakerAction) =>
    act.mutate({ rowId, action }, { onSuccess: (env) => toast.success(env.message ?? "Saved."), onError: (e) => toast.error(e instanceof Error ? e.message : "That did not go through.") });

  const data = review.data;
  const empty = !data || (data.ambiguous.length === 0 && data.unmatched.length === 0);
  return (
    <div className="space-y-8">
      <PaneState isLoading={review.isLoading} error={review.error} empty={empty} emptyText="Nothing to review." />
      {data && data.ambiguous.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Too close to call</h3>
          {data.ambiguous.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="font-medium">{r.name}</p>
              <p className="text-sm text-slate-500">
                {r.role} on {r.podcast_name}, {r.episode_title} {minutes(r.speaking_ms)}
              </p>
              {r.evidence && <p className="mt-2 text-sm italic">“{r.evidence}”</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.candidates.map((c) => (
                  <button key={c.profile_id} onClick={() => decide(r.id, { action: "link", profile: c.profile_id })} className="rounded-lg border px-3 py-1 text-sm">
                    {c.name || c.slug} ({c.score.toFixed(2)})
                  </button>
                ))}
                <button onClick={() => decide(r.id, { action: "ignore" })} className="rounded-lg px-3 py-1 text-sm text-slate-500">
                  Neither
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {data && data.unmatched.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Names without a profile</h3>
          {data.unmatched.map((g) => (
            <div key={g.row_id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="font-medium">{g.name}</p>
              <p className="text-sm text-slate-500">
                {g.rows} {g.rows === 1 ? "episode" : "episodes"} on {g.podcast_name}
                {g.resolution === "not_found" ? ". The web search found nobody who fits." : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Profile for ${g.name}`}
                  placeholder="slug, @handle or profile URL"
                  value={refs[g.row_id] ?? ""}
                  onChange={(e) => setRefs((m) => ({ ...m, [g.row_id]: e.target.value }))}
                  className="rounded-lg border px-3 py-1 text-sm"
                />
                <button disabled={!(refs[g.row_id] ?? "").trim()} onClick={() => decide(g.row_id, { action: "link", profile: (refs[g.row_id] ?? "").trim() })} className="rounded-lg border px-3 py-1 text-sm">
                  Link
                </button>
                <button onClick={() => decide(g.row_id, { action: "identify" })} className="rounded-lg border px-3 py-1 text-sm">
                  Identify
                </button>
                <button onClick={() => decide(g.row_id, { action: "not_a_person" })} className="rounded-lg px-3 py-1 text-sm text-slate-500">
                  Not a person
                </button>
                <button onClick={() => decide(g.row_id, { action: "ignore" })} className="rounded-lg px-3 py-1 text-sm text-slate-500">
                  Ignore
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
```

```tsx
// components/admin/podcastIndex/IdentityReviewPane.tsx
// Review: identities. The web search confirmed a real person who matches the
// episode, but dLogos profiles already carry that exact name: pick one, or
// create a separate profile.
import { toast } from "sonner";
import { useIdentityAction, useIdentityReview } from "@/hooks/queries/usePodcastIndexReview";
import type { IdentityAction } from "@/schemas/podcastIndexReview";
import { PaneState } from "./PodcastIndexAdminSection";

export function IdentityReviewPane() {
  const review = useIdentityReview();
  const act = useIdentityAction();
  const decide = (rowId: string, action: IdentityAction) =>
    act.mutate({ rowId, action }, { onSuccess: (env) => toast.success(env.message ?? "Saved."), onError: (e) => toast.error(e instanceof Error ? e.message : "That did not go through.") });
  const groups = review.data ?? [];
  return (
    <div className="space-y-3">
      <PaneState isLoading={review.isLoading} error={review.error} empty={groups.length === 0} emptyText="No identities to review." />
      {groups.map((g) => (
        <div key={g.row_id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <p className="font-medium">{g.name}</p>
          <p className="text-sm text-slate-500">
            {g.podcast_name}, {g.episode_title}
            {g.descriptor ? `. ${g.descriptor}` : ""}
          </p>
          {g.person && (
            <p className="mt-2 text-sm">
              Web search: {g.person.headline}{" "}
              {g.person.profiles.map((p) => (
                <a key={p.url} href={p.url} target="_blank" rel="noreferrer" className="ml-2 underline">
                  {p.platform}
                </a>
              ))}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {g.existing.map((c) => (
              <button key={c.profile_id} onClick={() => decide(g.row_id, { action: "link", profile_id: c.profile_id })} className="rounded-lg border px-3 py-1 text-sm">
                It is {c.name || c.slug}
              </button>
            ))}
            {g.person && (
              <button onClick={() => decide(g.row_id, { action: "create" })} className="rounded-lg border px-3 py-1 text-sm">
                Create a separate profile
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
```

```tsx
// components/admin/podcastIndex/HostSuggestionsPane.tsx
// Review: hosts. People who speak at length on most of a show's recent
// episodes but are not in podcast_hosts. Accepting adds them; nothing does it
// automatically, because hosts decide what counts as guest-hosting.
import { toast } from "sonner";
import { useAcceptHost, useHostSuggestions } from "@/hooks/queries/usePodcastIndexReview";
import { PaneState } from "./PodcastIndexAdminSection";

export function HostSuggestionsPane() {
  const list = useHostSuggestions();
  const accept = useAcceptHost();
  const rows = list.data ?? [];
  return (
    <div className="space-y-3">
      <PaneState isLoading={list.isLoading} error={list.error} empty={rows.length === 0} emptyText="No host suggestions." />
      {rows.map((h) => (
        <div key={`${h.podcast_id}:${h.profile_id}`} className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div>
            <p className="font-medium">{h.name}</p>
            <p className="text-sm text-slate-500">
              Spoke at length in {h.episodes_with} of the last {h.episodes_checked} episodes of {h.podcast_name}.
            </p>
          </div>
          <button
            onClick={() =>
              accept.mutate(
                { podcast_id: h.podcast_id, profile_id: h.profile_id },
                { onSuccess: (env) => toast.success(env.message ?? "Saved."), onError: (e) => toast.error(e instanceof Error ? e.message : "That did not go through.") },
              )
            }
            className="rounded-lg border px-3 py-1 text-sm"
          >
            Add as host
          </button>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Add the tab to both bars**

In `pages/admin/index.tsx`: add `Mic` to the lucide import; import `PodcastIndexAdminSection` from `"@/components/admin/podcastIndex/PodcastIndexAdminSection"`. In the small-screen pill bar, after the Polls button, add a button with the same classes as its neighbours, `onClick={() => setActiveTab("podcast-index")}`, `activeTab === "podcast-index"` in the class switch, `<Mic className="h-4 w-4" />` and the label `Podcast index`. In the large bar, after its Polls button, add the matching large button (`<Mic className="h-6 w-6 lg:h-7 lg:w-7" />`, same label). After `{activeTab === "polls" && <PollsAdminSection />}` add:

```tsx
          {activeTab === "podcast-index" && <PodcastIndexAdminSection />}
```

- [ ] **Step 6: Run the tests (including the tab guard)**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index && npx jest hooks/queries/__tests__/usePodcastIndexReview.test.ts components/admin/podcastIndex __tests__/pages/admin/adminTabs.test.ts`
Expected: PASS (the tab guard counts exactly two `setActiveTab("podcast-index")` call sites and a rendered section).

- [ ] **Step 7: Commit**

```bash
git add lib/queryKeys.ts hooks/queries/usePodcastIndexReview.ts hooks/queries/__tests__/usePodcastIndexReview.test.ts components/admin/podcastIndex pages/admin/index.tsx
git commit -m "feat(admin): Podcast index tab with speaker, identity and host review panes"
```

---

### Task 17: Gate scripts, documentation and the cutover runbook

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/identifyCases.ts`
- Create: `ops-runner/src/scripts/podcast-index/speakerGoldEval.ts`, `ops-runner/src/scripts/podcast-index/speakerIdentifyEval.ts`
- Modify: `docs/architecture/podcast-index.md`, `docs/tech-debt.md`, `deploy.md`, `CLAUDE.md`
- Test: `ops-runner/src/__tests__/podcastIndexIdentifyCases.test.ts`

**Interfaces:**
- Consumes: `evaluateLinks`, `loadGoldSet` (`speakers/gold.ts`); `planEpisodeSpeakers` (Task 10); `createSpeakerRepo` (Task 6); `pickPerson`, `sameNamePeople` (Task 12); `realGenerate` (Task 13); `normalizeEpisodeGuid`, `DEFAULT_SPEAKER_SETTINGS`, `nameNorm` (shared).
- Produces: `IdentifyCaseSchema`, `type IdentifyCase`, `MIN_IDENTIFY_CASES = 20`, `loadIdentifyCases(dir: string): IdentifyCase[]`, `pickMatches(c: IdentifyCase, person: CachedWebPerson | null): boolean`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexIdentifyCases.test.ts
import { IdentifyCaseSchema, pickMatches, type IdentifyCase } from "../podcastIndex/speakers/identifyCases";

const base: IdentifyCase = {
  name: "John Smith",
  descriptor: "former CIA officer",
  showName: "The Show",
  episodeTitle: "#12 - John Smith",
  expected: { xHandle: "@jsmith_cia", wikipediaUrl: null },
  labelledBy: "ankit",
  labelledAt: "2026-10-15",
};
const person = (profiles: Array<{ platform: "x" | "wikipedia"; url: string; handle?: string }>) => ({ name: "John Smith", headline: "", profiles, person_key: "k" });

describe("identification cases", () => {
  it("a case must name the right person, or say none is right", () => {
    expect(IdentifyCaseSchema.safeParse({ ...base, expected: { xHandle: null, wikipediaUrl: null } }).success).toBe(false);
    expect(IdentifyCaseSchema.safeParse({ ...base, expected: null }).success).toBe(true);
  });

  it("matches the picked person by X handle or Wikipedia URL", () => {
    expect(pickMatches(base, person([{ platform: "x", url: "https://x.com/JSmith_CIA" }]))).toBe(true);
    expect(pickMatches(base, person([{ platform: "x", url: "https://x.com/jsmith_actor" }]))).toBe(false);
    const wiki = { ...base, expected: { xHandle: null, wikipediaUrl: "https://en.wikipedia.org/wiki/John_Smith_(spy)" } };
    expect(pickMatches(wiki, person([{ platform: "wikipedia", url: "https://en.wikipedia.org/wiki/John_Smith_(spy)/" }]))).toBe(true);
  });

  it("a case with no right person passes only when nobody was picked", () => {
    expect(pickMatches({ ...base, expected: null }, null)).toBe(true);
    expect(pickMatches({ ...base, expected: null }, person([]))).toBe(false);
    expect(pickMatches(base, null)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexIdentifyCases.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Write the case file support**

```ts
// ops-runner/src/podcastIndex/speakers/identifyCases.ts
// The P3 gate's same-name cases (spec §11 P3: "creation lane picks the right
// person on 20 hand-checked same-name cases"). A person authors each case:
// the name and descriptor as an episode gives them, and who the right person
// is (an X handle or a Wikipedia URL), or null when no namesake is right.
// Files live in __fixtures__/identify/*.json, each a JSON array of cases.
import fs from "fs";
import path from "path";
import { z } from "zod";
import type { CachedWebPerson } from "../../services/webPeopleSearch";

export const IdentifyCaseSchema = z.object({
  name: z.string().min(3),
  descriptor: z.string(),
  showName: z.string().min(1),
  episodeTitle: z.string().min(1),
  expected: z
    .object({ xHandle: z.string().min(1).nullable(), wikipediaUrl: z.string().url().nullable() })
    .refine((e) => Boolean(e.xHandle || e.wikipediaUrl), "name the right person by X handle or Wikipedia URL")
    .nullable(),
  labelledBy: z.string().min(1),
  labelledAt: z.string().min(1),
});
export type IdentifyCase = z.infer<typeof IdentifyCaseSchema>;

export const MIN_IDENTIFY_CASES = 20;

export function loadIdentifyCases(dir: string): IdentifyCase[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => z.array(IdentifyCaseSchema).parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
}

const trimUrl = (u: string) => u.toLowerCase().replace(/\/+$/, "");

export function pickMatches(c: IdentifyCase, person: CachedWebPerson | null): boolean {
  if (!c.expected) return person === null;
  if (!person) return false;
  const handle = c.expected.xHandle?.replace(/^@/, "").toLowerCase() ?? null;
  const wiki = c.expected.wikipediaUrl ? trimUrl(c.expected.wikipediaUrl) : null;
  return person.profiles.some((p) => {
    if (handle && p.platform === "x") {
      const h = (p.handle ?? p.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i)?.[1] ?? "").replace(/^@/, "").toLowerCase();
      if (h === handle) return true;
    }
    return Boolean(wiki && p.platform === "wikipedia" && trimUrl(p.url) === wiki);
  });
}
```

- [ ] **Step 4: Run the test**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npx jest src/__tests__/podcastIndexIdentifyCases.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the two gate scripts**

```ts
// ops-runner/src/scripts/podcast-index/speakerGoldEval.ts
// P3 gate (spec §11): plans every gold episode's speakers against the database
// the env points at, READ-ONLY (planEpisodeSpeakers writes nothing), maps the
// linked profiles to slugs and prints link precision and recall. Needs the
// gold episodes transcribed in that database, read credentials for it
// (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY), and the key of the LLM the
// prompt rows name. The gold slugs are production slugs: run it against prod.
//   cd ops-runner && npx tsx src/scripts/podcast-index/speakerGoldEval.ts
import path from "path";
import { createSettingsReader } from "../../podcastIndex/settings";
import { realGenerate } from "../../podcastIndex/jobs/wiring";
import { evaluateLinks, loadGoldSet, type PredictedEpisode } from "../../podcastIndex/speakers/gold";
import { planEpisodeSpeakers } from "../../podcastIndex/speakers/plan";
import { createSpeakerRepo } from "../../podcastIndex/speakers/repo";
import { getSupabase } from "../../services/supabase";
import { DEFAULT_SPEAKER_SETTINGS, normalizeEpisodeGuid } from "../../shared";

const PRECISION_BAR = 0.98;

async function main(): Promise<void> {
  const gold = loadGoldSet(path.join(__dirname, "../../podcastIndex/__fixtures__/gold"));
  const db = getSupabase();
  const settings = (await createSettingsReader(db)()).speakers ?? DEFAULT_SPEAKER_SETTINGS;
  const repo = createSpeakerRepo(db);
  const predicted: PredictedEpisode[] = [];

  for (const g of gold) {
    const { data: show } = await db.from("podcasts").select("id").eq("slug", g.podcastSlug).maybeSingle();
    if (!show) {
      console.log(`skip ${g.podcastSlug}: show not in this database`);
      continue;
    }
    const { data: ep } = await db.from("episodes").select("id").eq("podcast_id", show.id).eq("guid", normalizeEpisodeGuid(g.episodeGuid)).maybeSingle();
    if (!ep) {
      console.log(`skip "${g.title}": episode not in this database`);
      continue;
    }
    const plan = await planEpisodeSpeakers({ repo, generate: realGenerate, settings }, ep.id);
    if (plan.skipped === "no_segments") {
      console.log(`skip "${g.title}": no transcript yet`);
      continue;
    }
    const ids = plan.rows.map((r) => r.profile_id).filter((id): id is string => Boolean(id));
    const slugs = new Map((await repo.loadProfiles(ids)).map((p) => [p.id, p.slug]));
    predicted.push({
      episodeGuid: g.episodeGuid,
      speakers: plan.rows.map((r) => ({
        name: r.name,
        role: r.role,
        profileSlug: r.resolution === "resolved" && r.profile_id ? slugs.get(r.profile_id) ?? null : null,
      })),
    });
  }

  const report = evaluateLinks(gold, predicted);
  console.log(JSON.stringify(report, null, 2));
  const pass = report.missingEpisodes.length === 0 && report.precision >= PRECISION_BAR;
  console.log(pass ? "GATE PASS" : `GATE FAIL (precision ${report.precision.toFixed(3)}, missing ${report.missingEpisodes.length})`);
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
```

```ts
// ops-runner/src/scripts/podcast-index/speakerIdentifyEval.ts
// P3 gate (spec §11): runs the real web search and the context pick for every
// hand-checked same-name case. Nothing is created. Exits non-zero with fewer
// than 20 cases or any wrong pick.
//   cd ops-runner && npx tsx src/scripts/podcast-index/speakerIdentifyEval.ts
import path from "path";
import { realGenerate } from "../../podcastIndex/jobs/wiring";
import { pickPerson, sameNamePeople } from "../../podcastIndex/speakers/identify";
import { MIN_IDENTIFY_CASES, loadIdentifyCases, pickMatches } from "../../podcastIndex/speakers/identifyCases";
import { getSupabase } from "../../services/supabase";
import { searchWebPeople } from "../../services/webPeopleSearch";
import { nameNorm } from "../../shared";

async function main(): Promise<void> {
  const cases = loadIdentifyCases(path.join(__dirname, "../../podcastIndex/__fixtures__/identify"));
  if (cases.length < MIN_IDENTIFY_CASES) {
    console.log(`GATE FAIL: ${cases.length} cases; the gate needs ${MIN_IDENTIFY_CASES} hand-checked ones`);
    process.exit(1);
  }
  let right = 0;
  for (const c of cases) {
    const found = await searchWebPeople({ supabase: getSupabase() }, { query: c.name });
    const { person } = await pickPerson(realGenerate, {
      name: c.name,
      descriptor: c.descriptor,
      showName: c.showName,
      episodeTitle: c.episodeTitle,
      people: sameNamePeople(found.people, nameNorm(c.name)),
    });
    const ok = pickMatches(c, person);
    if (ok) right++;
    console.log(`${ok ? "ok  " : "MISS"} ${c.name} (${c.showName}): picked ${person ? `${person.name}, ${person.headline}` : "nobody"}`);
  }
  const pass = right === cases.length;
  console.log(pass ? `GATE PASS ${right}/${cases.length}` : `GATE FAIL ${right}/${cases.length}`);
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
```

Typecheck them: `cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index/ops-runner && npm run typecheck 2>&1 | tail -3` (expected clean; the scripts are not run here: the gold eval needs prod read credentials and the identify eval needs the 20 cases, both owed by a person).

- [ ] **Step 6: Update the architecture doc**

In `docs/architecture/podcast-index.md`, change the status line's P2 clause to: "P0 inputs, P1 (detection) and P2 (transcription) are committed there, P3 (speakers) is built there; nothing is deployed." Add a section after "## P2: transcription":

```markdown
## P3: speakers

- **Speakers job** (`jobs/speakersJob.ts`, ops-runner index app; the worker no longer names speakers): plan the episode (`speakers/plan.ts`, no writes) → `write_episode_speakers` (one transaction: rows, segment names, `speaker_map`, `speakers_identified_at`) → queue unknown guests → spend row → `breakdown` for `mode = full`, re-read from the job's row. After the last attempt a fan's breakdown is still queued.
- **Candidates** (`candidates.ts`): hosts (`podcast_hosts`), people the show notes identify (X handles, dlogos.xyz profile links), nominees with votes on the show, speakers of the last 50 processed episodes, profiles identified for this show, show-scoped aliases, then capitalized names in the title and description.
- **Naming** (`naming.ts`, prompt `episode.speakers`): one call per episode. A name is kept only when its quote is found in the transcript, title or description and contains the name; otherwise the label is "unnamed". The quote also records how the episode said the name: "Jamie" is one token, shown as "Jamie".
- **Scoring** (`score.ts`): identity (handle or link with a matching surname, show alias, exact full name, global alias) plus bonuses (identified, host, nominee, credited, prior, unique name, public figure, category and bio overlap). Hard rules, each mutation-tested: one token resolves only through a show alias; a signed-up fan never links by name alone; link at `linkThreshold` (0.85) with a `linkMargin` (0.15) lead, else an LLM tiebreak (`speakers.resolve_tiebreak`), else ambiguous; one profile per episode (also a unique index).
- **Identification** (`identifyLoop.ts`, queue `speaker_identify_queue`): eligible rows (appearance role, full name, ≥ 5 min or credited, tracked show) queue once per show and name. The loop searches the web, keeps same-name results, picks by the episode's descriptor with a quoted headline phrase (`speakers.identify_pick`), and creates or finds the profile through `createProfileFromWebPerson`. A created profile must still clear the threshold; existing same-name profiles send the rows to review. Daily caps per lane; creation ships off.
- **Admin** (`/admin` → Podcast index): Review: speakers (ambiguous rows, unmatched names grouped by show), identities (`needs_review`), hosts (computed suggestions). Linking writes a show-scoped alias and locks the rows; locked rows are never overwritten.
- **Nothing is public in P3**: the tables and `profile_appearances` are service-role only until P5.
- **Deviations from the spec** (plan `2026-10-15-podcast-index-p3-speakers.md`): Postgres instead of ES for candidates (ES aliases in P6); a durable queue instead of a background job for identification; `speakers_identified_at` as the stage timestamp; transcript segments show every verified name; host suggestions computed on read; naming not budget-gated; no `<podcast:person>`; no credited-only rows yet; `notes_link` and `confirmed` added; the single-token rule reads the spoken form; Haiku prompt rows; gates as scripts; three of the seven admin panes.
- **Gates** (person-owned inputs): `speakerGoldEval.ts` against prod once the gold set is verified and its episodes transcribed (precision ≥ 98%); `speakerIdentifyEval.ts` once 20 same-name cases exist under `__fixtures__/identify/`.
- **Cutover:** runbook in [deploy.md](../../deploy.md) ("Podcast index P3 speakers cutover").
```

In the same doc's P2 "A fan request on a sweep chain" bullet, replace "(the ops-runner transcript job and the worker's speakers job)" with "(the transcript job and, since P3, ops-runner's speakers job)". Add a line under "## Feedback and improvements": "A claimed job's payload, and a queue row's state, are snapshots: the speakers job and the identification loop both re-read what can change mid-run (P2 lesson, applied again in P3)."

- [ ] **Step 7: Tech debt, runbook, CLAUDE.md**

Append to `docs/tech-debt.md`:

```markdown
## 2026-10-15 — Podcast index P3 (speakers): what is owed

- Candidate search reads Postgres only; the ES speakers index has no `aliases` field and no fuzzy surname search. Add both in P6, after the ops-runner droplets point at es.dlogos.xyz (t161).
- `<podcast:person>` tags are parsed by the feed parser and thrown away; store them on `episodes` and add them to keyterms and speaker candidates.
- Credited-only `episode_speakers` rows (`label IS NULL`) are never written: a show that is synced but not transcribed yields no appearances. Needs an ingest-time trigger that names title and description guests.
- Host suggestions are computed on every Hosts pane load (an episodes scan); fine at this size, move to a stored weekly pass if the pane slows.
- Admin "Link" takes a typed slug, @handle or URL; reuse a profile search picker when one exists for admin panes.
- The P3 gate inputs are owed by a person: the gold set is still `UNVERIFIED-draft`, and no same-name identification cases exist yet.
- pgTAP `podcast_index/speakers.test.sql` has not run anywhere; run it on the PR's preview branch after @arnob's migration review (n13).
```

In `deploy.md`, after the P2 runbook's last step, add:

```markdown
### Podcast index P3 speakers cutover

Staging first, then production on the owner's word. In this order:

1. **Merge.** The migration (`20261015100000_podcast_index_speakers.sql`, reviewed by @arnob
   first, n13) applies through the deploy and seeds `speakers` in
   `app_configs.podcast_index_settings` (on; profile creation off). The ops-runner deploy restarts
   the index app, which now claims `speakers` alongside the old worker. Both name episodes for a
   few minutes; either result is valid.
2. **Deploy the worker without speakers:** `railway up --service <episode-worker|episode-worker-staging> --detach`,
   linked inside `worker/`.
3. **Check:** click Generate on one episode. `transcript` and `speakers` are claimed by the index
   app (log `podcast-index: …`), `breakdown` by the worker; `episode_speakers` has rows for the
   episode and the transcript shows names.
4. **Creation stays off** until `speakerIdentifyEval.ts` passes 20/20 and `speakerGoldEval.ts`
   passes on prod. Then set `speakers.creation.enabled = true` (admin action, SQL editor).

Rollback: set `speakers.enabled = false` (the index app stops claiming `speakers`) and redeploy the
previous worker build, which names speakers again.
```

In `deploy.md`'s "worker/ → Railway" section, change "Since podcast index P2 it claims only `speakers`, `breakdown` and `factcheck`" to "Since podcast index P3 it claims only `breakdown` and `factcheck`".

In `CLAUDE.md`, change the `worker/` bullet's "for `speakers`, `breakdown` and `factcheck` (transcription moved to ops-runner's podcast index process)" to "for `breakdown` and `factcheck` (transcription and speaker naming moved to ops-runner's podcast index process)".

- [ ] **Step 8: Run every gate**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/podcast-index
L=.superpowers/sdd/2026-10-15-podcast-index-p3-speakers
(cd ops-runner && npm run typecheck > ../$L/g-ops-tsc.log 2>&1; echo "ops tsc $?"; TZ=UTC npx jest > ../$L/g-ops-jest.log 2>&1; echo "ops jest $?"; tail -4 ../$L/g-ops-jest.log)
(cd worker && npx tsc --noEmit -p tsconfig.json > ../$L/g-worker-tsc.log 2>&1; echo "worker tsc $?"; npx jest > ../$L/g-worker-jest.log 2>&1; echo "worker jest $?"; tail -4 ../$L/g-worker-jest.log)
./node_modules/.bin/tsc --noEmit -p tsconfig.json > $L/g-app-tsc.log 2>&1; echo "app tsc $?"
npx jest schemas/podcast-index constants/__tests__ services/__tests__/podcastIndexReview.test.ts __tests__/pages/api/v2/admin __tests__/pages/admin components/admin/podcastIndex hooks/queries/__tests__/usePodcastIndexReview.test.ts mocks/demo > $L/g-app-jest.log 2>&1; echo "app jest $?"; tail -4 $L/g-app-jest.log
F=(${(f)"$(git diff --name-only --diff-filter=d origin/develop... -- '*.ts' '*.tsx' | grep -vE '^(ops-runner|worker)/')"}); ./node_modules/.bin/eslint "${F[@]}" > $L/g-eslint.log 2>&1; echo "eslint $?"
NEXT_DIST_DIR=.next-p3 npx next build > $L/g-build.log 2>&1; echo "build $?"; grep -E "Generating static pages|Failed" $L/g-build.log | tail -2
git checkout -- tsconfig.json next-env.d.ts 2>/dev/null; rm -rf .next-p3
```

Expected: `ops tsc 0`; `ops jest` fails only `podcastIndexGold.test.ts` (red by design); `worker tsc 0`, `worker jest 0`; `app tsc 0`; `app jest 0`; `eslint 0`; `build 0` with "Generating static pages (N/N)". (`next build` with a dist dir rewrites `tsconfig.json` and `next-env.d.ts`; the last line restores them. Run it in the zsh the Bash tool uses: the `${(f)...}` array split is zsh, g213.)

- [ ] **Step 9: Commit**

```bash
git add ops-runner/src/podcastIndex/speakers/identifyCases.ts ops-runner/src/__tests__/podcastIndexIdentifyCases.test.ts ops-runner/src/scripts/podcast-index/speakerGoldEval.ts ops-runner/src/scripts/podcast-index/speakerIdentifyEval.ts docs/architecture/podcast-index.md docs/tech-debt.md deploy.md CLAUDE.md
git commit -m "docs(podcast-index): P3 gate scripts, architecture section, tech debt and cutover runbook"
```
