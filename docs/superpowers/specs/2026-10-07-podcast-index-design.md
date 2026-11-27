# Podcast index: real-time transcription, speakers, appearances and subjects

**Date:** 2026-10-07
**Status:** Design, awaiting review. Nothing here is built.
**Owner:** @ankit (t227). Rulings: decision d21 in claudestate.
**Architecture doc:** [docs/features/podcast-index/architecture.md](../../features/podcast-index/architecture.md) (Status: Planned; the design as ported onto the services architecture, 2026-10-21: no RPC or view, the app syncs feeds in process)
**Supersedes:** the August plan `docs/superpowers/plans/2026-08-27-radar-parity-appearances.md` (never committed; t144).
**Research behind it:** Radar page study, Particle API docs, Podscan architecture, build-stack measurements, and a code map of develop at a662e0955. Condensed reports live in the session scratchpad (`radar/report-*.md`); the facts that matter are restated here.

---

## 1. What we are building, and why

dLogos turns fan demand into conversations: fans nominate a guest for a show, vote, pledge, and share. Two things are missing from that loop today:

1. **We do not know when a conversation happened.** A nomination stays "open" after the guest has been on the show, unless an admin sets a status by hand.
2. **We do not know where a person has been.** A speaker page cannot say "on Lex Fridman last week, on All-In in September", which is the most persuasive context for asking them somewhere new.

Particle Radar sells the second as a product to brands and hedge funds. We need it for our own loop. The index we build:

- **Tracks** the top 100 shows (then more) and detects a new episode within minutes of release.
- **Transcribes** it with speaker labels, publicly, as we do today.
- **Names every speaker** and links them to a dLogos profile when, and only when, we are confident.
- **Tags the subjects** each episode discusses.
- **Indexes** the transcript for search by speaker, show and subject.
- **Feeds the loop:** a nomination shows "Appeared" with a link to the episode, a speaker page lists recent appearances, followers and the fans who voted for that pairing get told.

### Rulings already made (d21)

| # | Ruling |
|---|---|
| R1 | The first 100 shows are a mix: the shows with the most dLogos nominations first, filled with chart-ranked interview and guest shows. |
| R2 | A detected appearance of a nominee on the nominated show renders "Appeared" with a date and a link to our episode page on both nominations tables (podcast page leaderboard, speaker page board). It is derived at read time. An admin-set `nomination_status` wins. Detection never writes `nomination_episode_confirmations` (the attestation that authorizes charging pledges); the admin queue gets a one-click suggestion instead. |
| R3 | Entities in v1 are speakers and subjects only. People and companies merely mentioned in a transcript come later. |
| R4 | Recurring spend ceiling about $500/month for the top 100. |
| R5 | Backfill only 10 hand-picked shows, last 30 days, to keep the initial cost down: The Joe Rogan Experience, Call Her Daddy, All-In, Lex Fridman Podcast, Dwarkesh Podcast, Relentless, Founders, The PBD Podcast, Flagrant, The Shawn Ryan Show. Estimated 120–180 audio hours, about $40–60 one-time (the selection script measures the exact figure). Every other tracked show starts from its next new episode. |
| R6 | Particle and Podscan are not data sources (their licences forbid storing their data). Podscan's architecture is the blueprint. |
| R7 | The pipeline runs in ops-runner (Approach A), approved in the 2026-10-07 design review. |
| R8 | Real guests we cannot match are created automatically through our internal web-search speaker creation (the same search + create pipeline behind `POST /api/v2/product/speakers/from-web` and ops-runner's `person-search-and-create`), choosing the search result that matches what the episode says about them, never the most prominent namesake (6.2 Step 5). |
| R9 | An unlinked name appears on public pages only when the web search confirmed a real, identifiable person; anything else stays admin-only. |
| R10 | Host voice recognition is not built now; it is recorded as a future feature in the architecture doc. |

### Non-goals

Ad and sponsor detection, political-bias labels, brand-suitability tiers (advertiser products, not ours). Mention search for people and companies (R3, later). Creating a profile from a transcript alone (a profile is created only after the web search confirms a real person who matches the episode, R8). Selling the data.

### Success criteria

| Measure | Target |
|---|---|
| Detection latency, realtime tier, release to `first_seen_at` | p50 ≤ 3 min, p95 ≤ 15 min |
| Release to speakers resolved, realtime tier | p50 ≤ 10 min, p95 ≤ 30 min (Radar measured ~20 min for a 20-minute episode, ~60 min for a 90-minute one) |
| Speaker-to-profile linking precision on the gold set | ≥ 98% before anything renders publicly |
| Episodes of tracked shows processed | ≥ 97% within 24 h (the rest have a stated failure reason) |
| Spend | under the daily cap every day; ≤ $500/month recurring |

---

## 2. What exists today (develop a662e0955)

Verified in code; these constrain the design.

- **Episodes enter the database only when someone looks.** `lib/episodes/feedSync.ts` syncs a feed when a podcast page is viewed and the catalog is over 6 h old, when an unknown episode slug is opened, or when a partner calls `process`. The hourly `sweep-episode-videos` cron syncs 10 watched shows per run, so each of ~250 watched shows is re-synced about once a day, and the sweep is seeded `enabled:false`.
- **The parser truncates descriptions to 300 characters** (`lib/episodes/rssParser.ts:62`), which throws away most guest information.
- **Transcription runs only in `worker/` on Railway**: one serial loop over `episode_jobs`, claiming every job type through `claim_episode_job(p_job_types text[])` (FOR UPDATE SKIP LOCKED). Deepgram Nova-3 with diarization, audio bytes downloaded into memory, synchronous call with a 15-minute timeout. Every transcript auto-enqueues `breakdown`, which auto-enqueues `factcheck`.
- **Speaker naming exists** (`worker/src/jobs/speakers.ts`): one LLM call over title, 500 characters of description and the opening 10–20 minutes maps "Speaker N" to a full name, rewrites `episode_transcript_segments.speaker` in place, writes `episodes.speaker_map`. No roles, no profile links. `episodes.campaign_guest_profile_id` is written by nothing.
- **ops-runner has the plumbing but no transcription**: `defineBackgroundJob` jobs, five LLM providers behind `generateStructured` and the `ai_prompts` registry, Gemini through the Agent Platform key, the cron → Edge Function → app → ops-runner trigger pattern. `RUN_MODE=poll` is reserved for absorbing `worker/` and not implemented.
- **Useful pieces already merged:** `podcast_hosts` (show ↔ host profiles, 20261007100000); the strict name matcher in `ops-runner/src/services/catalysts/resolve.ts` (two-token minimum, exact folded full name, public figures only, bio tiebreak); `constants/episodeGuid.ts` (shared guid normalizer); pgvector is installed (`extensions.vector`).
- **Nomination status:** `podcast_nomination_metadata.nomination_status` (accepted / contacted / scheduled / appeared) plus `status_url`, `status_note`, admin-set, rendered only by the podcast page's `LeaderboardSection`. The speaker page's `BoardSection` shows no status.
- **Pledge confirmation:** `nomination_episode_confirmations (podcast_id, nominee_profile_id, episode_url NOT NULL, episode_id NULL)` is the admin attestation that stages pledges for charging. Its `episode_id` column exists "for the day something populates it".

### Measured inputs

- **Volume:** the Apple US top 100 releases ~48 episodes and ~41 audio hours a day; the first 100 of our watchlist ~32 episodes and ~39 hours. Plan for **~40 audio hours a day**.
- **Hosts:** Megaphone 32–40 shows (no push, 3-minute cache, answers 304), Simplecast 14–22 (WebSub push through its own hub; its CDN serves copies up to an hour old and ignores cache-busting, so push is required), Omny 1–7 (ships speaker-labelled transcripts before release), then Libsyn, Art19, Acast, NPR, Amperwave, Podbean, Flightcast.
- **Podping** carried zero pings from the big hosts in a 6-hour scan. It matters only for the indie long tail.
- **Free feed transcripts** (`podcast:transcript`) cover 7–9% of episodes.
- **Deepgram** transcribes an hour of audio in ~6–30 s; list $0.258/h with diarization, +$0.078/h with keyterm prompting.

---

## 3. Approach

**Approach A (chosen, R7): ops-runner owns the pipeline over the existing `episode_jobs` queue.**

- A new ops-runner process (`RUN_MODE=poll`) runs two loops: the **feed checker** (detection) and the **episode job runner** (transcribe, name speakers, tag subjects, index).
- The HTTP ops-runner keeps serving requests and adds the WebSub callback and an on-demand sync endpoint.
- `episode_jobs` stays the durable queue: it already has retries, a live-job unique index and a SKIP LOCKED claim. ops-runner claims `transcript`, `speakers`, `subjects`, `index`; the Railway worker keeps only `breakdown` and `factcheck`, run on demand.
- `defineBackgroundJob` stays the mechanism for request-driven jobs (backfill kickoff, notification fan-out, WebSub lease renewal).

Rejected: extending the Railway worker (serial, manually deployed, hardcoded prompts, the service we are retiring); buying from Particle or Podscan (licences forbid storage, R6).

```mermaid
flowchart LR
  subgraph Detect["Detect (ops-runner index process)"]
    POLL[Feed checker<br/>conditional GET per host cache]
    HUB[WebSub callback<br/>HTTP process]
    REQ[On-demand sync<br/>page views, partner API]
  end
  POLL --> ING[Feed ingest<br/>parse, normalize guid, diff]
  HUB --> ING
  REQ --> ING
  ING -->|new episode, tracked show| Q[(episode_jobs<br/>priority queue)]
  Q --> T[transcript<br/>feed transcript or Deepgram]
  T --> S[speakers<br/>candidates, naming, resolution]
  S --> SUB[subjects<br/>tag + canonicalize]
  SUB --> IDX[index<br/>Elasticsearch windows]
  S --> N[notify<br/>followers, voters]
  T -. mode full .-> BD[breakdown + factcheck<br/>Railway worker]
  S --> DB[(episode_speakers)]
  SUB --> DB2[(episode_subjects)]
  DB --> UI[Speaker appearances<br/>Appeared badges<br/>episode chips]
  T --> SPEND[(pipeline_spend<br/>daily cap)]
```

---

## 4. Data model

All new tables follow the repo's conventions: RLS on, public SELECT only where a public page reads the table, service-role writes, `ANALYZE` in the same migration for selective partial indexes (g169), migrations reviewed by @arnob before any shared database (n13), preview branch first.

### 4.1 `podcast_tracking`: which shows we watch, and how

One row per tracked show. This becomes the single answer to "which shows do we watch", replacing `podcasts.episode_watch` (video sweep) and `podcasts.episode_auto_process` (transcription opt-in), so we stop growing parallel watch lists.

```sql
CREATE TABLE public.podcast_tracking (
  podcast_id uuid PRIMARY KEY REFERENCES public.podcasts(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('realtime','standard','paused')),
  rank integer,                          -- priority within the tier; lower first
  reason text NOT NULL CHECK (reason IN ('nominations','chart','manual','video')),
  transcribe boolean NOT NULL DEFAULT false,
  resolve_video boolean NOT NULL DEFAULT false,   -- the episode-video sweep set
  feed_url text NOT NULL,               -- the URL we poll (after redirects); podcasts.feed_url stays the record
  host_family text NOT NULL DEFAULT 'other',     -- megaphone|simplecast|omny|art19|libsyn|acast|npr|amperwave|podbean|flightcast|buzzsprout|other
  poll_interval_s integer NOT NULL,
  next_check_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,              -- claimed by a checker until then
  etag text,
  last_modified text,
  last_status integer,
  last_checked_at timestamptz,
  last_changed_at timestamptz,
  last_new_episode_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0,
  last_error text,                      -- a fixed code, never a raw message
  websub_hub text,
  websub_lease_until timestamptz,
  diarize text NOT NULL DEFAULT 'auto' CHECK (diarize IN ('auto','always','never')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_tracking_due ON public.podcast_tracking (next_check_at)
  WHERE tier <> 'paused';
```

- **Tiers.** `realtime`: polled at the host's cache interval (60–360 s), push where available, transcribed. `standard`: polled every 6 h, synced, transcribed only if `transcribe`. `paused`: kept for history.
- **Poll intervals** come from the measured host cache times: Omny/Art19 60 s, Libsyn/Amperwave/NPR 120 s, Megaphone/Podbean 180 s, Acast/Flightcast 300–360 s; push-covered feeds get a 15-minute safety poll. The ~100 realtime feeds cost ~50k requests a day, mostly empty 304s.
- **WebSub secrets** are not stored: the HMAC secret for a subscription is `HMAC(WEBSUB_MASTER_SECRET, podcast_id)`.
- **Backfill on creation:** every `episode_watch = true` row becomes `tier='standard', resolve_video=true`. The episode-video sweep then reads `podcast_tracking`; `episode_watch` and `episode_auto_process` are dropped in a later migration once nothing reads them (logged in tech-debt).
- **Claim:** `claim_feed_checks(p_limit int, p_lease_s int)` selects due rows with FOR UPDATE SKIP LOCKED and sets `lease_until`, so a crashed checker never strands a feed and two processes never check one feed.

### 4.2 `episodes`: new columns

```sql
ALTER TABLE public.episodes
  ADD COLUMN first_seen_at timestamptz,          -- when WE detected it; pubDate is not detection time
  ADD COLUMN transcript_version integer NOT NULL DEFAULT 0,
  ADD COLUMN transcript_vendor text,             -- 'feed' | 'deepgram:nova-3' | ...
  ADD COLUMN transcript_hash text,
  ADD COLUMN transcript_raw_path text,           -- Storage path of the vendor's raw output
  ADD COLUMN transcribed_at timestamptz,
  ADD COLUMN speakers_resolved_at timestamptz,
  ADD COLUMN subjects_tagged_at timestamptz,
  ADD COLUMN indexed_at timestamptz,
  ADD COLUMN pipeline_failure text;              -- fixed code: download_failed | no_audio | vendor_failed | budget_exhausted | ...
```

- The stage timestamps make "release to processed" a number per stage.
- `description` stores the **full** cleaned show notes (capped at 20,000 characters). The 300-character cut moves from the parser to the display surfaces that want a short version; Phase 1 audits every reader of `episodes.description` and clamps at render.
- `transcript_status` keeps its meaning (none / ready / failed); `queued` starts being written when a transcript job is enqueued.
- `speaker_map` keeps being written (derived from `episode_speakers`) because the partner API and older readers use it.

### 4.3 Transcript storage

- `episode_transcript_segments` keeps its shape and gains `speaker_label text` (the raw diarization label, e.g. `S0`). The `speaker` column keeps holding the display name, filled after resolution, so the transcript UI and `breakdown` keep working unchanged.
- The vendor's raw JSON (word timings, confidences) goes to a private Storage bucket `episode-transcripts` at `{podcast_id}/{episode_id}/v{n}.json.gz`. We can reprocess or re-segment without paying again; the database holds only what pages read.
- Re-transcription bumps `transcript_version`; segments are replaced in one transaction.
- Volume: ~40 h/day × ~120 segments/h ≈ 1.75M segment rows a year. Postgres handles that; nothing scans segments without an `episode_id`.

### 4.4 `episode_speakers`: who spoke, and who they are

One row per distinct voice (or credited participant) in an episode. "Appearance" is a view over this table, not a table of its own, because hosts, announcers and unresolved names live here too.

```sql
CREATE TABLE public.episode_speakers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  published_at timestamptz,              -- denormalized from episodes.date_published
  label text,                            -- diarization label; NULL for credited-only rows
  name text NOT NULL,                    -- the name we display
  name_norm text NOT NULL,               -- folded, for grouping and review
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
    'x_handle','host_registry','show_alias','alias','exact_name','llm_tiebreak','web_search','manual')),
  confidence real,                       -- 0..1, the resolver's score for the chosen profile
  candidates jsonb,                      -- top 3 [{profile_id, score, features}] for review
  evidence text,                         -- the transcript or metadata line that named them
  descriptor text,                       -- who the episode says they are: "former CIA officer, author of X"
  identity jsonb,                        -- the web-search person we confirmed (name, headline, x_handle, wikidata_qid, person_key)
  locked boolean NOT NULL DEFAULT false, -- set by an admin decision; jobs never overwrite
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_episode_speakers_label ON public.episode_speakers (episode_id, label) WHERE label IS NOT NULL;
CREATE UNIQUE INDEX uq_episode_speakers_credit ON public.episode_speakers (episode_id, name_norm) WHERE label IS NULL;
CREATE INDEX idx_episode_speakers_profile ON public.episode_speakers (profile_id, published_at DESC) WHERE profile_id IS NOT NULL;
CREATE INDEX idx_episode_speakers_show ON public.episode_speakers (podcast_id, profile_id, published_at DESC);
CREATE INDEX idx_episode_speakers_review ON public.episode_speakers (resolution, created_at)
  WHERE resolution IN ('ambiguous','unmatched');
```

- **`label` NULL rows** are people credited in the title or description before (or without) a transcript, so a standard-tier show that is synced but not transcribed still yields appearances. When a transcript arrives, the credited row is merged into the matching labelled row.
- **`locked`** protects admin corrections: an unlinked wrong match or a manual link survives every re-run.
- **Resolution states:** `resolved` (linked), `ambiguous` (two profiles too close, admin picks), `unmatched` (no profile, not eligible for creation), `unnamed` (no confident name), `identifying` (queued for the web-search creation lane), `needs_review` (web search confirmed a real person but existing profiles share the exact name, admin picks), `not_found` (web search found nobody who matches the episode; never shown publicly).
- **Roles** follow Radar's closed set minus `voice_actor` and `other`. Soundbites (a clip of someone played on air), announcers and advertisers are labelled so they never count as appearances.

### 4.5 The `profile_appearances` view

```sql
CREATE VIEW public.profile_appearances WITH (security_invoker = true) AS
SELECT es.profile_id, es.podcast_id, es.episode_id, es.published_at, es.role,
       es.speaking_ms, es.name_source, es.confidence
FROM public.episode_speakers es
WHERE es.profile_id IS NOT NULL
  AND es.resolution = 'resolved'
  AND (
        es.role IN ('guest','panelist','correspondent','moderator')
     OR (es.role = 'host' AND NOT EXISTS (       -- guest-hosting someone else's show
           SELECT 1 FROM public.podcast_hosts ph
           WHERE ph.podcast_id = es.podcast_id AND ph.profile_id = es.profile_id))
      )
  AND (es.speaking_ms >= 120000 OR (es.label IS NULL AND es.name_source IN ('title','description')));
```

The 2-minute floor keeps a 30-second phone-in from reading as an appearance; credited-only rows count until a transcript says otherwise.

### 4.6 `profile_aliases`: names a person is known by

```sql
CREATE TABLE public.profile_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  podcast_id uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,  -- NULL = global; set = only on this show
  alias text NOT NULL,
  alias_norm text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('nickname','stage_name','former_name','misspelling','first_name_on_show')),
  source text NOT NULL CHECK (source IN ('admin','wikidata','review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (alias_norm, profile_id, podcast_id)
);
CREATE INDEX idx_profile_aliases_norm ON public.profile_aliases (alias_norm);
```

- **Show-scoped aliases are what let a single name resolve safely.** "Jamie" never resolves globally; "Jamie" on JRE resolves to Jamie Vernon once an admin says so, through a `first_name_on_show` alias with `podcast_id` set.
- Every admin decision in the review queue writes an alias, so the same mistake is never reviewed twice.
- Aliases go into the Elasticsearch speakers index (`aliases` field) so candidate search finds them.

### 4.7 Subjects: what an episode is about

Naming is load-bearing here because the codebase already has three "topic" concepts:

| Term | Table | Meaning |
|---|---|---|
| Category | `constants/categories.ts` (code registry, 75 slugs) | Broad shelf: Technology, Politics |
| Topic | `topics` | A fan-written question or statement on a show or guest page |
| Zeitgeist topic | `zeitgeist_topics` (on `feature/topics-zeitgeist`, unmerged) | An editorial news question with its own page, asks and votes |
| **Subject** (new) | `subjects` | A canonical thing discussed in episodes: "AI safety", "Bitcoin ETFs", "Gaza ceasefire" |

Pages call subjects "Topics" in copy (the episode page tab says Topics, as Radar's does); the database keeps the distinct name so no reader confuses the four.

```sql
CREATE TABLE public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  category_slug text,                    -- a constants/categories.ts slug, validated in code
  parent_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  wikidata_qid text UNIQUE,
  aliases text[] NOT NULL DEFAULT '{}',
  embedding extensions.vector(768),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','merged','hidden')),
  merged_into_id uuid REFERENCES public.subjects(id),
  episode_count integer NOT NULL DEFAULT 0,
  show_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_subjects_embedding ON public.subjects
  USING hnsw (embedding extensions.vector_cosine_ops);

CREATE TABLE public.episode_subjects (
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  published_at timestamptz,
  salience real NOT NULL,                -- share of the episode's speaking time on it, 0..1
  mention_ms integer[] NOT NULL DEFAULT '{}',   -- start_ms of each window it was discussed
  source text NOT NULL CHECK (source IN ('transcript','metadata')),
  PRIMARY KEY (episode_id, subject_id)
);
CREATE INDEX idx_episode_subjects_subject ON public.episode_subjects (subject_id, published_at DESC);
```

- **Subjects may be created by the pipeline** (unlike people): a wrong subject is cheap, a wrong person is not. A subject only gets a public page or a trending slot after it appears in ≥ 3 episodes across ≥ 2 shows.
- **Zeitgeist link:** when `feature/topics-zeitgeist` merges, a `zeitgeist_topic_subjects (zeitgeist_topic_id, subject_id)` join gives a zeitgeist topic its podcast evidence ("discussed on these episodes, by these people"). Not in v1's migrations because the zeitgeist tables are not on develop.

### 4.8 `pipeline_spend`: what we paid, per episode

```sql
CREATE TABLE public.pipeline_spend (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  lane text NOT NULL CHECK (lane IN ('realtime','backfill','on_demand')),
  vendor text NOT NULL,                  -- deepgram | google | anthropic | ...
  operation text NOT NULL,               -- transcribe | speakers | subjects | embed
  units numeric NOT NULL,
  unit text NOT NULL,                    -- audio_seconds | input_tokens | output_tokens
  cost_usd numeric(10,4) NOT NULL,
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pipeline_spend_day ON public.pipeline_spend (day, lane);
```

Service-role only. The cost is computed from units and the rates in settings, so a price change is a settings edit.

### 4.9 `episode_jobs`: priority and backoff

```sql
ALTER TABLE public.episode_jobs DROP CONSTRAINT episode_jobs_job_type_check;
ALTER TABLE public.episode_jobs ADD CONSTRAINT episode_jobs_job_type_check
  CHECK (job_type IN ('transcript','speakers','subjects','index','breakdown','factcheck'));
ALTER TABLE public.episode_jobs
  ADD COLUMN priority smallint NOT NULL DEFAULT 50,     -- realtime 100, on-demand 80, backfill 10
  ADD COLUMN available_at timestamptz NOT NULL DEFAULT now();
```

`claim_episode_job` gains `ORDER BY priority DESC, available_at, created_at` and `AND available_at <= now()`; failures re-queue with `available_at = now() + 2^attempts minutes`. A partial index on `(priority DESC, available_at) WHERE status = 'queued'` replaces the current claim index. The worker's call signature is unchanged.

### 4.10 Settings: `app_configs.podcast_index_settings`

One JSON row, parsed by a zod schema in `schemas/podcast-index/settings.ts` (shared contract file, zod only), read by the app and ops-runner. **Fail closed:** missing, unreadable or invalid means everything off.

```json
{
  "enabled": false,
  "detection": { "enabled": true, "maxChecksPerMinute": 120 },
  "transcription": {
    "enabled": true, "vendor": "deepgram", "model": "nova-3", "keyterms": true,
    "dailyBudgetUsd": 16, "backfillEnabled": false, "backfillDailyBudgetUsd": 120,
    "ratesUsdPerMin": { "deepgram": 0.0043, "deepgramKeyterms": 0.0013 }
  },
  "speakers": { "enabled": true, "linkThreshold": 0.85, "linkMargin": 0.15, "publicMinConfidence": 0.9,
                "creation": { "enabled": true, "dailyCap": 60, "backfillDailyCap": 150, "minSpeakingMs": 300000 } },
  "subjects": { "enabled": true },
  "indexing": { "enabled": true },
  "notifications": { "enabled": false, "maxAgeHours": 72 }
}
```

Staging carries the same row with three tracked shows; production carries the real set. Non-production never transcribes more than the three shows, so staging cannot double the bill.

---

## 5. Detection

### 5.1 The feed checker (ops-runner, `RUN_MODE=poll`)

- Every 5 s, claim up to N due feeds (`claim_feed_checks`), bounded by `maxChecksPerMinute`.
- Conditional GET with `If-None-Match` / `If-Modified-Since`, an honest bot User-Agent (`dLogosIndexer/1.0 (+https://dlogos.xyz/bot)`) so hosts can filter us out of download stats, 15 s timeout, gzip.
- `304`: set `next_check_at = now() + poll_interval_s`, done.
- `200`: hand the body to **feed ingest** (5.3). Record `etag`, `last_modified`, `last_changed_at`.
- Errors: fixed codes (`timeout`, `http_4xx`, `http_5xx`, `parse_failed`, `gone`), `consecutive_failures` grows the interval exponentially up to 24 h, and a feed failing for 3 days surfaces in the admin health panel.
- Hosts that ignore conditional GET (NPR, Flightcast) are polled at their interval with full bodies; it is a handful of shows.

### 5.2 Push: WebSub

- On tracking a feed whose RSS advertises `<atom:link rel="hub">`, a `websub-subscribe` background job subscribes with callback `https://<ops-runner>/webhooks/websub/{podcast_id}` and renews leases daily.
- `GET` answers `hub.challenge` for our own subscriptions only. `POST` verifies `X-Hub-Signature` against the derived secret, then ingests **the pushed body**. Simplecast's CDN serves stale copies for up to an hour, so we never refetch after a Simplecast ping.
- Push-covered feeds keep a 15-minute safety poll. A lost push costs at most 15 minutes, not an hour.
- The route is mounted above the generic `POST /jobs/:type` (j751).
- Podping is deferred to the scale-out phase; it carries none of the top-100 hosts today.

### 5.3 Feed ingest: one owner

ops-runner becomes **the only code that parses feeds and writes episodes**.

1. Parse with a port of `lib/episodes/rssParser.ts` into `ops-runner/src/podcastIndex/feeds/parse.ts`. Changes from the original:
   - keep the full description;
   - read `<podcast:person>` tags and `<podcast:transcript>` tags;
   - read `<itunes:duration>`;
   - keep the raw guid next to the normalized one.
2. Normalize guids with the shared `constants/episodeGuid.ts`. `generateEpisodeSlug` moves from `lib/episodes/slug.ts` (zero dependencies) to a new shared contract file `constants/episodeSlug.ts`, so app and ops-runner mint identical slugs.
3. Diff against stored guids for the podcast; upsert new episodes with `first_seen_at = now()`, update changed titles, descriptions and audio URLs.
4. For a new episode of a `transcribe` show, published within the last 7 days: enqueue `transcript` at priority 100. Older new rows (a show newly tracked, a feed re-ordering) are left to the backfill lane.
5. Credited people: `<podcast:person>` tags and the title are cheap evidence. Feed ingest writes no people itself; the `speakers` job reads them.

**The Next app stops parsing feeds.**
- Page-view syncs (`episodes-rss` route, App Router podcast and episode loaders, partner `process`) call `POST /podcasts/:id/sync` on ops-runner through `services/opsRunner/`. They pass `wait=true` only where the page cannot render without the result, an unknown episode slug.
- `lib/episodes/rssParser.ts` and `feedSync.ts` are deleted at the end of Phase 1.
- **Risk:** if ops-runner is down, a never-synced show shows its empty state until it is back. The episode table, not a live parse, has been the source of truth since July, so the cost is small. Logged, not hidden.

---

## 6. The episode pipeline

All four job types run in the ops-runner index process, claimed from `episode_jobs` with per-type concurrency (transcript 4, speakers 4, subjects 4, index 8). Every job is idempotent: re-running it on the same `transcript_version` produces the same rows.

### 6.1 `transcript`

1. **Budget gate.** Sum today's `pipeline_spend` for the job's lane. If it is at the cap, re-queue with `available_at` at the next UTC midnight and set `pipeline_failure = 'budget_exhausted'`. Realtime and backfill have separate caps; realtime is never starved by backfill.
2. **Free transcript first.** If the feed carries `podcast:transcript` (VTT/SRT/JSON), fetch and parse it.
   - Omny and Buzzsprout supply diarized labels.
   - Transistor supplies real names, which go straight to `name_source='feed_transcript'`.
   - Flightcast supplies no speakers, so we still need audio diarization: fall through to step 3.
3. **Deepgram.**
   - Stream the audio (no full in-memory buffer; 3-hour episodes are ~200 MB) with the bot User-Agent, following tracking-prefix redirects (podtrac, pdst.fm, mgln.ai).
   - Send `model=nova-3, diarize, smart_format, paragraphs, utterances`.
   - When `keyterms` is on, send keyterms (within Deepgram's per-request limit) built from candidate names: hosts, title and description names, nominees with votes on this show. Correctly spelled names are what resolution needs.
   - Episodes over 3 hours use `callback=` mode against an authenticated ops-runner route, so Deepgram's 10-minute processing limit can never cut a request off. Anything shorter transcribes in well under a minute synchronously.
4. **Write.**
   - Raw JSON to Storage.
   - Segments, in one transaction:
     - with `speaker_label`;
     - with `speaker` set to the label until resolution;
     - replacing any previous version.
   - `transcript_status='ready'`, `transcript_vendor`, `transcript_version+1`, `transcript_hash`, `transcribed_at`.
   - A `pipeline_spend` row for the audio seconds.
5. **Next.** Enqueue `speakers`. Enqueue `breakdown` only when `payload.mode = 'full'`, which is set by fan-facing triggers: the episode page's generate button and the partner `process` route. The sweep never pays for breakdown.

**Diarization policy.** Diarization stays on for every realtime show (Deepgram includes it). `podcast_tracking.diarize = 'never'` exists for single-voice shows at scale, Podscan's main saving; it does not matter at 100 shows.

### 6.2 `speakers`: the resolution engine

This is the part that has to be smart, and it is where dLogos has context nobody else has. Four steps, all in `ops-runner/src/podcastIndex/speakers/`.

**Step 1: candidates (deterministic, cheap).** Build the list of people this episode is likely to contain:

| Source | Why it is strong |
|---|---|
| `podcast_hosts` for the show | The registry of who hosts it, admin-curated |
| Prior `episode_speakers` on this show (resolved, last 50 episodes) | Co-hosts and recurring guests |
| **Nominees with votes on this show** (`nomination_signatures`) | Our unique prior: fans asked for exactly these people here |
| Title and full description | Interview shows name the guest ("#2401 - Jane Doe") |
| `<podcast:person>` tags and feed-transcript names | Publisher-declared |
| X handles and dlogos.xyz links in the show notes | Exact identifiers |
| Show-scoped aliases | Admin-taught names ("Jamie" on JRE) |

Each candidate carries the profile (when known), a role hint and its source.

**Step 2: naming and roles (one LLM call, `ai_prompts` key `episode.speakers`).** Inputs:

- the candidate list;
- per label: speaking time, turn count, first-turn time;
- the opening 10–20 minutes;
- the first two passages where each label is addressed by name;
- show name, title and the description's first 2,000 characters.

For each label the model returns one of three things: a candidate key, a free name, or "unnamed". It adds a role from the closed set, a confidence, a one-line **descriptor** of who the episode says the person is ("former CIA officer, author of X"), and **a verbatim evidence quote**. We check the quote exists in the transcript or metadata, and drop the answer if it does not. That turns hallucinated names into "unnamed" instead of wrong names. The prompt row is editable in the admin prompt editor and carries a debug fixture (build-enforced).

**Step 3: resolution (deterministic scoring).** For each named label, gather candidate profiles from the Step 1 list plus an Elasticsearch speakers-index query (name and aliases, fuzzy on the surname) with a limit of 10. The database is read directly. Resolution **never** calls the HTTP profile search, which can create profiles.

Score each profile on features:

| Feature | Weight (initial, tuned on the gold set) |
|---|---|
| Exact folded full-name match | required unless an alias or handle matches |
| X handle from show notes matches | decisive |
| In `podcast_hosts` for this show | high |
| Show-scoped alias match | high |
| Nominated for this show | high |
| Prior appearance on this show | medium |
| Global alias match | medium |
| Profile categories overlap the show's categories | low |
| Public figure (`profile_type='reserved'` or `node_type='kol'`) | gate for name-only matches |
| Bio overlaps the model's evidence descriptor | tiebreak |

**Hard rules**, all mutation-tested:

- **A single-token name never resolves** except through a show-scoped alias.
- **A signed-up fan is never matched on name alone.** Only hosts, nominees and public figures can be; this is the catalyst lesson.
- **One profile per episode.** Assign by score, highest first.
- **Link only when** the top score ≥ `linkThreshold` and leads the second by ≥ `linkMargin`.
- **Two candidates above the threshold but too close:** one LLM tiebreak call (`speakers.resolve_tiebreak`) sees both bios and the evidence quote, and returns one profile or "neither". "Neither" makes the row ambiguous.
- **No candidate above the floor:** the row keeps the name and goes to Step 5, which decides whether it is a real person we should create.

**Step 4: write.**

- Upsert `episode_speakers`, skipping `locked` rows.
- Rewrite `segments.speaker` to the display names.
- Write `speaker_map`.
- Set `speakers_resolved_at`.
- A `pipeline_spend` row for the LLM tokens.
- Enqueue `subjects`.
- Submit `appearance-notify` (8.3) for new resolved appearances published within `maxAgeHours`.

**Step 5: identify and create (R8).** A row with no profile is **eligible** for creation only when all of these hold:

- role is guest, panelist, correspondent or moderator;
- the name has at least two tokens and passes the junk-name filter;
- its evidence quote was verified in Step 2;
- it spoke at least `minSpeakingMs` (5 minutes) or is credited in the title or description;
- the show is tracked.

Ineligible rows stay `unmatched` and are never shown publicly. Eligible rows become `identifying` and go to an ops-runner background job, `speaker-identify` (deduped per show and folded name, concurrency 2, under its own daily caps):

1. **Search** with the internal web-people search (`ops-runner/src/services/webPeopleSearch`, cached 7 days per query). This is the same pipeline the product API `/api/v2/product/speakers/from-web` and `person-search-and-create` run; we call ops-runner's copy in-process, as `campaignActivate` does.
2. **Pick by context, not prominence.** The existing `person-search-and-create` takes the top result, ranked by fame. That is the wrong rule for a podcast guest: the most famous "John Smith" is rarely the one on the show. Instead:
   - Keep only results whose folded name equals the extracted name.
   - One LLM call (`speakers.identify_pick`) compares each remaining result's headline with the row's descriptor, the show and the episode title. It returns a `person_key` with the headline phrase that supports it, or "none".
   - The phrase is checked against the headline. "None", or a phrase that is not there, sets `not_found`.
3. **Create** through the existing chokepoint `createProfileFromWebPerson` with the chosen person. It verifies the X handle via Apify, dedupes by X handle, then Wikidata ID, then exact name, and indexes the profile.
   - `created` or `existing`: re-run Step 3 for every eligible row on that show with the same folded name, with the new profile as a candidate. It must still clear the threshold, so one creation never links blindly. Those rows become `resolved` with `resolution_method='web_search'`.
   - `needs_review` (profiles already carry this exact name): the row becomes `needs_review` and the confirmed person is stored in `identity` for the admin.
4. **Spend:** the web search and the Apify check write `pipeline_spend` rows (`operation='identify'`).

Expected volume: ~10–20 new guests a day on the top 100, ~50–100 once for the backfill.

**Host hardening (weekly pass).** A resolved profile with ≥ 5 minutes of speech in ≥ 60% of a show's last 20 processed episodes, and not in `podcast_hosts`, becomes a **suggestion** in the admin queue ("add as host"). A one-click accept writes `podcast_hosts`. It is never written automatically, because hosts drive the "guest-hosting" rule and the show page.

**Public bar (R9).** Public pages show:

- `resolved` rows at `confidence ≥ publicMinConfidence`, as a linked name;
- `needs_review` rows, as plain text, because the web search confirmed a real person and only the link is pending.

Every other state (`unmatched`, `unnamed`, `identifying`, `not_found`, `ambiguous`, low-confidence `resolved`) is admin-only. Speaker pages list only resolved profiles.

### 6.3 `subjects`

1. **Extract.** Split the named transcript into 5–8 minute windows. One cheap LLM call per episode (`episode.subjects`) over windowed text returns 3–8 subjects: label, one-line description, category slug, windows where discussed. Ad segments are excluded (speakers labelled `advertiser` or `announcer`).
2. **Canonicalize.** For each label, in order:
   - Exact slug or alias match.
   - Embedding cosine (pgvector HNSW) ≥ 0.88: same subject.
   - 0.80–0.88: one LLM confirm call (`subject.canonicalize`).
   - Otherwise create a subject (embedding computed once).
   - New subjects carry the category slug, validated against `constants/categories.ts`.
3. **Write.**
   - `episode_subjects` with salience (windows discussed ÷ windows), `mention_ms` and `source`.
   - Bump `episode_count` / `show_count`.
   - Set `subjects_tagged_at`.
   - Enqueue `index`.
4. **Merge** is an admin action (`status='merged'`, `merged_into_id`), and reads follow the pointer. Subjects never auto-merge after creation.

### 6.4 `index`

- **Windows.** Build ~45-second documents by merging consecutive segments (speaker changes start a new window). Fields:
  - `episode_id`, `podcast_id`, slugs, `published_at`;
  - `start_ms`, `end_ms`;
  - `speaker_label`, `speaker_name`, `speaker_profile_id`, `speaker_role`;
  - `text`, `subject_ids`.
- **Index.** Write the windows to a new Elasticsearch alias `transcript_windows_active`, and the episode document (title, description, guest names and profile ids, subject ids) to `episodes_active`. Both are written directly by ops-runner, near real time, through the existing ES client.
- **Rebuild.** Both aliases are rebuildable from Postgres through a new `scripts/search-sync` entity. Postgres is the source of truth; ES is a mirror.
- **Vectors.** Semantic search adds a 768-dimension `dense_vector` (`bbq_hnsw`) in Phase 6, with embeddings from Gemini embeddings. Keyword and vector results are fused in app code, because Elasticsearch's own fusion may need a paid licence (check `GET _license` first).
- **Prerequisite:** the ops-runner droplet envs still point at Elastic Cloud (t161). Repoint them to `es.dlogos.xyz` before Phase 6.

### 6.5 Backfill: 10 shows, last 30 days (R5)

- An admin action (or `POST /podcast-index/backfill`) takes an explicit list of podcast ids and a day window, and submits a `defineBackgroundJob` that enqueues `transcript` at priority 10 for those shows' episodes published inside the window with no ready transcript, newest first. Launch runs it once for the 10 shows in R5 (The Joe Rogan Experience, Call Her Daddy, All-In, Lex Fridman Podcast, Dwarkesh Podcast, Relentless, Founders, The PBD Podcast, Flagrant, The Shawn Ryan Show) with a 30-day window. The same action backfills more shows later, one deliberate choice at a time.
- Before that, each newly tracked show gets one full feed sync, because the episode table may hold only the 50 newest.
- It runs only while `backfillEnabled` and under `backfillDailyBudgetUsd`.
- **Cost:** an estimated 120–180 audio hours (Rogan and Shawn Ryan run 2–3 hours, PBD publishes near daily), about $40–60 at Deepgram list with keyterms. That fits inside one day at the $120/day backfill cap, and the action prints the measured estimate from the feeds before it enqueues anything.
- **Notifications are suppressed** for anything published more than `maxAgeHours` ago, so the backfill never tells a fan about a two-month-old episode.

---

## 7. ops-runner runtime

- **Processes.** Production gains a third PM2 app, `ops-runner-index` (`RUN_MODE=poll`, same build, same env file plus `DEEPGRAM_API_KEY` and `WEBSUB_MASTER_SECRET`), so audio streaming and polling never sit in the HTTP process that serves admin requests. Staging gets `ops-runner-staging-index` pointed at the staging database with three tracked shows. `deploy.md` and the deploy scripts cover both.
- **Modules.** Everything lives under `ops-runner/src/podcastIndex/`:
  - `feeds/` (claim, fetch, parse, diff, hostFamily, websub)
  - `jobs/` (claim loop and per-type handlers)
  - `transcription/` (feed transcripts, deepgram, storage)
  - `speakers/` (candidates, naming, scoring, write)
  - `subjects/`
  - `search/`
  - `spend/`
  - `settings.ts`
- **Testing.** Pure cores (scoring, feature extraction, window building, canonicalization thresholds, budget math, host family detection, diff) are separate files with Jest tests, TDD per the ops-runner guidelines. ops-runner CI is manual (g94), so `npm test` and `npm run typecheck` run locally, or the workflow is dispatched, on every PR.
- **Shutdown.** SIGTERM stops claiming, lets in-flight jobs finish up to 60 s, and leaves the rest `running`. The existing 30-minute reaper re-queues them, and the index process runs the same reaper on boot.
- **Health.** `GET /health` on the HTTP app reports the index process's heartbeat from a small `service_heartbeats (service text PRIMARY KEY, beat_at timestamptz, info jsonb)` table the index process writes every 30 s (service-role only).

---

## 8. Surfaces

All server-rendered (crawlable, d17), on the App Router pages, in the German copy register (`docs/german-copy.md`), with demo-mode fixtures for every new table read (or a ledger entry), and analytics through `ANALYTICS_EVENTS`.

### 8.1 Nominations tables: "Appeared" (R2)

- **Podcast page** (`app/(app)/podcasts/[slug]/_lib/loaders/nominations.ts`): one extra batched read: `profile_appearances` where `podcast_id = $show` and `profile_id in (rows)`, latest per profile.
- **Speaker page** (`services/speakerNominations`, `BoardSection.tsx`): one batched read where `profile_id = $speaker` and `podcast_id in (rows)`. The board gains the status chip it lacks today.
- **One shared badge** `app/_shared/sections/browse/NominationStatusBadge.tsx`, extracted from `LeaderboardSection.tsx`'s local `StatusBadge`, so both tables render status the same way.
- **Precedence**, first match wins:
  1. admin `appeared`, linking `status_url`;
  2. **detected appearance on or after the nomination's first vote, minus 7 days** (podcast rows: `first_vote_at` from the counts RPC; speaker rows: `first_signed_at`) ("Appeared · Oct 3", links to our episode page);
  3. admin `scheduled`;
  4. admin `contacted`;
  5. **detected appearance before the first vote** ("On before · Mar 2024", muted: the fans want them back);
  6. nothing.

  The 7-day grace covers an episode recorded before fans voted but released after.
- **Admin suggestion.** A detected appearance on a nominated pair, with no confirmation, adds an item to the admin queue: "Detected: Jane Doe on The Show, Oct 3. Confirm the episode for pledges?" Accepting calls the existing `confirm-episode` route with `episode_id` and `episode_url` prefilled, the first writer of `nomination_episode_confirmations.episode_id`. Detection never writes the confirmation itself.

### 8.2 Speaker page: recent appearances

- A new section `appearances` in `SPEAKER_SECTION_MANIFEST` (after `nominations`), titled from the registry ("Recent podcast appearances").
- Server-rendered from `profile_appearances`, newest 10. Each row: show artwork (`PodcastGradientBorder`), episode title linking to our episode page, date, role, speaking time, the person's first substantive line as a quote (from segments), and "with" co-guests.
- The visual reference is the "Conversations" section of the speaker endgame prototype (`app/(app)/prototypes/speakers`).
- **No rows renders nothing** (the section is derived data, not seeded; no seeding-tracker entry).
- Each row carries a "Nominate for another show" action into the nominate flow with the speaker locked. That is the loop: see where they have been, ask for them somewhere new.

### 8.3 Notifications

Two new types, produced by an ops-runner `appearance-notify` background job (deduped per episode and profile), inserted with the service role in chunks of 500.

| Type | Recipients | Copy (German register) |
|---|---|---|
| `SPEAKER_APPEARED` | Fans who follow the speaker (`speaker_favorites`) | "Jane Doe was on The Show. Episode out Oct 3." |
| `NOMINATION_FULFILLED` | Fans who voted for that pairing (`nomination_signatures`) | "The conversation you asked for happened: Jane Doe on The Show." |

- **Conditions:** resolved, confidence ≥ `publicMinConfidence`, published within `maxAgeHours`.
- **Deduplication:** a partial unique index per type on `(to, metadata->>'episode_id', metadata->>'profile_id')`, the `notifications_milestone_unique` pattern.
- **Recipient:** `to` is `profiles.supabase_user_id` (the pledge producer's trap).
- **Copy:** every new type needs a `renderCopy` case (exhaustive switch), a treatment and enrichment.
- **Email** is a later Resend registry entry; not in v1.

### 8.4 Episode and podcast pages

- **Episode page:** speaker chips from `episode_speakers` (resolved ones link to the profile), transcript speaker names link the same way, and a Topics tab from `episode_subjects`. The client-side `speakerAvatar` guessing island is retired once rows exist; it stays as a fallback for episodes without rows.
- **Podcast page:** each episode row gains "With A, B" (non-host speakers, resolved names linked). A "Frequent guests" block reads `episode_speakers` grouped by profile for the show.

### 8.5 Admin: one "Podcast index" tab

On `/admin`, added to **both** tab bars (g144; the tab test enforces it). Panes:

- **Health:**
  - per-stage latency p50/p95 over 24 h (from the stage timestamps);
  - queue depth by type and priority;
  - failures by code;
  - today's spend vs cap, by lane;
  - feeds failing for over 3 days.
- **Tracked shows:** tier, rank, reason, host family, last new episode, last error; pin, unpin, change tier, run a sync.
- **Review: speakers.**
  - Ambiguous rows: candidates side by side, evidence quote, audio jump link.
  - Unmatched names grouped by `name_norm` across episodes, with counts and shows.
  - Actions: link to a profile (writes an alias, locks the row, re-resolves the group); send the row through Step 5 by hand when it missed the automatic bar; mark "not a person"; ignore.
- **Review: identities:** `needs_review` rows, showing the confirmed web person next to the existing profiles that share the name. Pick one, or create a separate profile with `force`.
- **Review: hosts:** host suggestions from hardening.
- **Review: appearances:** detected appearances on nominated pairs, with "Confirm episode for pledges".
- **Settings:** the `podcast_index_settings` row, with validation.

### 8.6 Later surfaces (designed for, not in v1)

- `/episodes` cross-show feed.
- Subject pages (gated on ≥ 3 episodes across ≥ 2 shows).
- Transcript search UI over `transcript_windows_active`.
- Trending guests (Radar's rule: 2+ distinct shows in 30 days, ≥ 5 minutes each, above their own baseline).
- Trending subjects (distinct shows per day vs a 28-day baseline, Poisson tail with count floors; needs 2–4 weeks of history).
- A "pitch list" built from our votes: where fans want a guest who has been on related shows.

---

## 9. Choosing the first 100 shows (R1)

A script `scripts/podcast-index/select-tracked.ts` prints a proposal for review and writes `podcast_tracking` only with `--execute`:

1. **Nomination demand.** Podcasts ranked by distinct voters on `nomination_signatures` over the last 365 days. Take the top 50 that have a feed URL, or fewer if the tail is thin. `reason='nominations'`.
2. **Chart fill.** Apple US charts, joined by `itunes_id`, filtered to interview, cohost or panel formats (the `kind` field in `scripts/episodes/video-watchlist.json`, plus the same LLM format check for shows not in it), ranked by chart position, deduped against step 1, up to 100 in total. `reason='chart'`.
3. **Per show:** detect `host_family` from the feed URL and the poll interval from the host table.
4. **Volume estimate:** episodes per day and audio hours from each feed's last 30 days. Refuse to write if the estimate exceeds the budget at current rates.

The 10 backfill shows in R5 are pinned first as `tier='realtime', reason='manual'`, so they are tracked whatever the ranking says. Re-run monthly; manual pins are never removed by the script.

---

## 10. Cost

At ~40 audio hours a day, about 1,200 hours a month:

| Line | Monthly |
|---|---|
| Deepgram Nova-3 with keyterms ($0.336/h) on ~92% of hours (the rest have free feed transcripts) | ~$370 |
| Speaker naming + tiebreaks (Gemini Flash-Lite or Claude Haiku via the prompt registry) | ~$10 |
| Subjects + canonicalization | ~$15 |
| Identifying new guests (web search + X check, ~10–20 a day) | ~$15 |
| Embeddings | ~$5 |
| Detection, storage, ES | ~$0 marginal |
| **Total** | **~$415** (ceiling $500, daily cap $16) |

One-time: the 10-show, 30-day backfill, about $40–60, plus a few dollars to identify its unmatched guests.

The vendor is a quality decision, not a cost one: the Phase 0 bake-off compares Deepgram with keyterms, AssemblyAI Universal-3.5 Pro and ElevenLabs Scribe v2 (all $0.27–0.34/h with name hints) on 20 of our episodes, scoring name accuracy, speaker-turn errors and turnaround. Self-hosted Whisper (Podscan's path, ~$212/month flat on one Hetzner GPU box) becomes worth it at about ten times this volume.

---

## 11. Phases

Each phase ships alone, ends with its gate, and is reviewed before the next starts. Migrations go to a preview branch first and to @arnob for review (n13).

| Phase | Scope | Gate |
|---|---|---|
| **P0. Prove the inputs** | 20-episode transcription bake-off; hand-label the gold set (30 episodes across interview, panel and narrative shows: who spoke, role, profile); run `select-tracked.ts` dry and review the 100; Deepgram key and balance on the droplet; ES `_license` and free RAM check | Vendor chosen; gold set committed under `ops-runner/src/podcastIndex/__fixtures__/gold/`; tracked list approved |
| **P1. Detection** | `podcast_tracking` (+ backfill from `episode_watch`); feed checker + WebSub in ops-runner; parser port with full descriptions; `constants/episodeSlug.ts`; app syncs delegated to ops-runner; `rssParser`/`feedSync` deleted; video sweep reads `podcast_tracking`; `ops-runner-index` PM2 app | Release → `first_seen_at` p50 ≤ 3 min on the realtime set for 3 days; no feed stuck failing; app pages still list episodes |
| **P2. Transcription in ops-runner** | `episode_jobs` priority/backoff + claim v2; transcript job (feed transcript, Deepgram streaming, keyterms, Storage raw, versioning); `pipeline_spend` + caps + settings row; **worker cutover** (worker claims only `breakdown`/`factcheck`, deployed first; then ops-runner claims the rest; generate and partner routes set `mode:'full'`) | 48 h on production with the sweep on: ≥ 97% of new realtime episodes transcribed, p50 release → transcribed ≤ 8 min, spend under cap, zero breakdown jobs from the sweep |
| **P3. Speakers** | `episode_speakers`, `profile_aliases`, `profile_appearances`; candidates, naming prompt, scorer, tiebreak; `speaker-identify` creation lane (context pick + `createProfileFromWebPerson`); ES speakers index gains `aliases`; admin review panes; host hardening suggestions | Gold set: linking precision ≥ 98%, recall reported; creation lane picks the right person on 20 hand-checked same-name cases; mutation tests on every hard rule; nothing public yet |
| **P4. Backfill** | 10 hand-picked shows, last 30 days (R5), through P2 + P3 | Every episode of the 10 shows in the window processed; unmatched guests identified under the creation cap; review queues worked down; precision spot-check of 50 random linked rows (including 20 created by web search) ≥ 98% |
| **P5. Surfaces + notifications** | Appeared badges on both tables (shared badge); admin appearance suggestions → confirm-episode; speaker appearances section; episode chips; podcast "With" lines; `SPEAKER_APPEARED` + `NOMINATION_FULFILLED` | `next build` + browser pass on a production build (light/dark, 390/1440); demo coverage green; analytics registered; first real notification observed end to end |
| **P6. Subjects + search** | `subjects`, `episode_subjects`, canonicalization; Topics tab; ES windows + episodes indexes; keyword search API; vectors | Subjects on 95% of processed episodes; merged duplicates < 5% on a 100-subject review; search returns the right window for 20 known quotes |
| **P7. Later (each its own decision)** | Trending guests and subjects; `/episodes` feed; subject pages; mentioned people and companies (R3's phase 2, Wikidata-linked); host voiceprints; Podping + PodcastIndex + self-hosted transcription for the long tail | Separate specs |

---

## 12. Risks and how the design answers them

| Risk | Answer |
|---|---|
| A wrong person linked to an appearance (the worst failure: a fan is told the wrong thing, a pledge suggestion points at the wrong episode) | Precision gate before anything public; hard rules (no single names, no fans by name, one profile per episode); a public confidence bar; locked admin corrections; money stays a manual admin click |
| Hallucinated speaker names | Evidence quotes checked against the transcript; failures become "unnamed" |
| Creating the wrong person from a common name | Creation only for eligible rows; the search result is picked by the episode's descriptor with a checked supporting phrase, never by prominence; `createProfileFromWebPerson` dedupes and verifies X; same-name collisions go to admin review; a created profile must still clear the linking threshold |
| Spend runaway (a 50-episode feed reorder, a backfill bug) | Per-lane daily caps checked before every paid call; 7-day window for realtime enqueue; the ledger is per episode |
| Notification spam from backfill | Age limit on every notification; dedupe indexes |
| Dynamic ad insertion: our audio differs from what listeners hear, timestamps shift by ad length | Ads labelled and excluded from subjects; timestamps are ours, linked to our player |
| Hosts counting our downloads | Honest bot User-Agent so IAB/OPAWG filters drop us |
| ops-runner down: no detection, no on-demand sync | Separate index process; heartbeat in `/health`; pages degrade to empty states; the reaper re-queues on boot |
| Staging doubling the bill | Three tracked shows in non-production, enforced by settings |
| Elasticsearch drift | Postgres is the source of truth; the index is rebuildable by script |
| Two transcript implementations during cutover | Worker deploy first (claims only breakdown/factcheck), then ops-runner claims; the order is in the P2 runbook |

---

## 13. Documentation and cleanup owed by this work

- `docs/architecture/podcast-index.md` created now (Status: Planned), updated every phase.
- `docs/architecture/episodes.md`, `episode-video-mapping.md` and `partner-api.md` revised in P1/P2 (sync owner, watch set, job flow).
- `deploy.md`: the index PM2 apps and env vars.
- `CLAUDE.md`'s ops-runner section: `RUN_MODE=poll` now real.
- `docs/tech-debt.md` entries:
  - dropping `episode_watch` and `episode_auto_process`;
  - the worker's hand-synced categories copy;
  - the retired client avatar guessing;
  - Podping deferred.
- `docs/analytics-events.md` for the new surfaces' events.
- This spec and the August plan are deleted when P6 ships, per the SOP.

## 14. Resolved in review (2026-10-07)

1. **Host voice recognition:** not built now (R10). Recorded as a future feature in `docs/architecture/podcast-index.md`; revisit if the gold set shows hosts who are never named on air being missed.
2. **Creating profiles for unmatched guests:** yes, automatically, through the internal web-search speaker creation with a context pick (R8, 6.2 Step 5).
3. **Unlinked names on public pages:** only when the web search confirmed a real, identifiable person (R9).
