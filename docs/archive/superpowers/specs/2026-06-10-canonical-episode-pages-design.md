# Canonical Episode Pages — Design Spec

**Date:** 2026-06-10
**Status:** Approved scope, pending user review of this document
**Route:** `/podcasts/[slug]/episodes/[episodeSlug]`
**Prototype reference:** `/prototypes/episode` (Lex × Dario, on `develop`) + spec
`docs/superpowers/specs/2026-05-26-episode-page-design.md`

---

## Goal

A canonical page for every episode of every connected show — "Goodreads for
podcasts." Fan ratings, playback, watchlist/favorites, timestamped comments,
AI takeaways/chapters, a linked transcript with entity hover cards, and
share-first surfaces. The prototype's campaign-payoff features (asks
scorecard, personalized cards) apply only to campaign-born episodes and are
explicitly **not** v1; most episodes have no prior campaign.

## Decisions locked during brainstorming

| Decision | Choice |
|---|---|
| Processing coverage | **Tiered + on-demand**: auto-process flagship/campaign episodes + latest N per connected show; everything else metadata-only with a "Generate breakdown" action |
| Pipeline infrastructure | **Railway worker + Postgres job queue** (same operational pattern as the dLogos Orchestrator) |
| V1 milestone | **Foundation + takeaways** (+ entity linking, added below) |
| Rating model | **5-star + optional short review**, aggregate shown on page + JSON-LD rich snippets |
| Entity linking | **In v1**, high-confidence matches to existing profiles/podcasts only; hover card + Nominate CTA |
| Fact-checks | **In v1**, multi-model: Claude + GPT verify independently with web search; only consensus verdicts publish |

## What exists today (reuse, don't rebuild)

- **RSS parsing**: `pages/api/v2/podcasts/[id]/episodes-rss.ts` parses feeds
  live (10-min cache, no persistence). Parser is reused by ingestion; the
  endpoint later swaps to read from the new table with the same response shape.
- **Transcript → insights**: `pages/api/v2/admin/seed-page/episode-breakdown.ts`
  already does chunked map-reduce (Grok-4) extracting insights + questions from
  a pasted transcript. The v1 breakdown job is this logic, reading stored
  transcripts and persisting results.
- **Legacy `podcast_episodes` table**: keyed by dead taddy IDs, unused. Leave
  untouched; the new `episodes` table replaces it conceptually.
- **Profiles consolidation**: `/profiles/[username]` serves speakers AND fans
  (`profile_type`, `slug`). Fan profile sections build on this.
- **Share-template system** + social-feed share-card types; engage flow for
  nominate CTAs; `topic_comments` pattern for threaded comments; Mux (future
  clips); design system per the prototype v2 spec (violet, `GlassCard`,
  `V3SectionHeader`, gold-ring speaker / purple-border podcast pairing).

---

## Data model (new migration)

```sql
episodes (
  id uuid PK default gen_random_uuid(),
  podcast_id uuid NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  guid text NOT NULL,
  slug text NOT NULL,                  -- slugified title, per-podcast unique, date suffix on collision
  title text NOT NULL,
  description text,
  date_published timestamptz,
  duration_seconds int,
  audio_url text,                      -- RSS enclosure
  episode_url text,
  image_url text,
  youtube_url text,                    -- nullable; admin-set in v1, auto-match in v2
  transcript_status text NOT NULL DEFAULT 'none'
    CHECK (transcript_status IN ('none','queued','ready','failed')),
  transcript_source text
    CHECK (transcript_source IN ('rss','youtube','asr')),
  campaign_guest_profile_id uuid REFERENCES profiles,  -- nullable provenance: this episode
                                       -- fulfills the campaign for that guest on this podcast
                                       -- (campaign pages are keyed by podcast + guest:
                                       -- /podcasts/[slug]/guests/[xHandle])
  created_at / updated_at,
  UNIQUE (podcast_id, guid),
  UNIQUE (podcast_id, slug)
)

episode_transcript_segments (
  id bigint identity PK,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  idx int NOT NULL,                    -- order within episode
  start_ms int NOT NULL,
  end_ms int,
  speaker text,                        -- nullable (ASR diarization label or parsed from source)
  text text NOT NULL,
  UNIQUE (episode_id, idx)
)

episode_ratings (
  id uuid PK,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  profile_id uuid REFERENCES profiles ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  review text,                         -- optional short review
  created_at / updated_at,
  UNIQUE (episode_id, profile_id)
)

episode_saves (                        -- watchlist + favorites in one table
  profile_id uuid REFERENCES profiles ON DELETE CASCADE,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('watchlist','favorite')),
  created_at,
  PRIMARY KEY (profile_id, episode_id, kind)
)

episode_comments (                     -- mirrors topic_comments (single-level threads)
  id uuid PK,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  profile_id uuid REFERENCES profiles ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES episode_comments,
  content text NOT NULL,
  timestamp_ms int,                    -- nullable; SoundCloud-style anchor
  created_at
)

episode_takeaways (
  id uuid PK, episode_id, text text NOT NULL, tags text[], position int
)

episode_chapters (
  id uuid PK, episode_id, title text NOT NULL, start_ms int NOT NULL, position int
)

episode_entity_mentions (
  id uuid PK,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  segment_id bigint REFERENCES episode_transcript_segments ON DELETE CASCADE,
  surface_text text NOT NULL,          -- the exact span as it appears
  char_start int NOT NULL,             -- offsets within the segment text
  char_end int NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('person','podcast')),  -- orgs/papers = v2
  profile_id uuid REFERENCES profiles,   -- exactly one of profile_id / podcast_id set
  podcast_id uuid REFERENCES podcasts,
  confidence numeric
)

episode_claims (                       -- multi-model fact-checks
  id uuid PK,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  segment_id bigint REFERENCES episode_transcript_segments,  -- where the claim was made
  speaker text,
  claim text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('verified','needs_context','disputed','contested')),
  model_verdicts jsonb NOT NULL,       -- per-model verdict + rationale (claude / gpt)
  sources jsonb,                       -- [{title, url, publisher}] from both models' citations
  position int
)

episode_jobs (                         -- the queue
  id uuid PK,
  episode_id uuid REFERENCES episodes ON DELETE CASCADE,
  job_type text NOT NULL CHECK (job_type IN ('feed_sync','transcript','breakdown','fact_check')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','done','failed')),
  attempts int NOT NULL DEFAULT 0,
  error text,
  payload jsonb,
  created_at / started_at / finished_at
)
```

Plus `podcasts.episode_auto_process boolean` and a cached Apple show rating
(`podcasts.apple_rating numeric`, `podcasts.apple_rating_count int`,
refreshed via the free iTunes Lookup API).

RLS: public read on episodes/segments/takeaways/chapters/mentions/ratings/
comments; writes via API routes (service role) gated by platform auth tiers.
`episode_saves` of kind `watchlist` readable only by owner; `favorite` public.

## Ingestion

- `feed_sync` job per connected podcast: hourly for shows with active pages,
  daily otherwise (worker self-schedules; no pg_cron dependency).
- Reuses the RSS/Atom parser from `episodes-rss.ts`, extended to read the
  Podcasting 2.0 `<podcast:transcript>` tag (URL + mime type captured into the
  transcript waterfall).
- Upsert on `(podcast_id, guid)`; metadata refreshes on change.
- New episodes on auto-process shows enqueue `transcript` immediately.
- Migration path: `episodes-rss.ts` keeps its response shape but reads from
  the table once populated (live parse remains the fallback for podcasts
  without synced rows).

## The Railway worker

Long-running Node service (same deployment pattern as the Orchestrator).
Claims jobs with `FOR UPDATE SKIP LOCKED`, max 3 attempts with backoff,
`error` recorded on failure. Job chain: `transcript` → on success enqueues
`breakdown` → on success enqueues `fact_check` (auto-process tier only).
Secrets: Supabase service key (prod), ASR provider key, Grok key, Anthropic
key, OpenAI key, Airtable (prompts).

## Transcript pipeline (waterfall)

1. **RSS `<podcast:transcript>`** — fetch + parse SRT/VTT/JSON into segments.
   Free; many large shows publish these.
2. **YouTube captions** — only when `youtube_url` is set (admin-pasted in v1).
   Parse timedtext into segments. Free.
3. **ASR fallback** — URL-based, diarizing provider (Deepgram Nova or
   AssemblyAI; ~$0.30–0.60 per 2-hour episode). Provider fetches `audio_url`
   directly — no audio download, transcode, or ffmpeg on our side in v1.
   Provider sits behind a small interface (`transcribe(audioUrl) → segments`)
   so Groq Whisper (~$0.08/2h, no diarization) can be swapped in later.

On success: segments written, `transcript_status='ready'`, `transcript_source`
set. On exhaustion: `'failed'`; the page hides AI sections gracefully.

## Breakdown job (takeaways + chapters + entity mentions)

One chunked pass over stored segments, derived from the existing
`episode-breakdown.ts` map-reduce with these changes:

- Reads transcript from `episode_transcript_segments` (not admin paste);
  chunks split on segment boundaries so every chunk carries its time range.
- Each chunk emits: candidate insights, candidate chapter boundaries
  (`start_ms` + title), and **entity mentions** (`surface`, `canonical`,
  `type`, `segment_idx`). The model handles coreference ("Sam", "the OpenAI
  CEO" → Sam Altman) and skips the episode's own speaker labels as noise —
  though mentions OF the host/guest in dialogue do get linked. Org/paper
  mentions may be extracted but are discarded in v1 (no link target);
  person/podcast only.
- Narrow step selects final 3–5 takeaways + a clean chapter list; persists to
  `episode_takeaways` / `episode_chapters`.
- Prompt quality criteria still load from Airtable (`getPrompt`), model stays
  Grok-4. Zeitgeist context optional (only when seeded).

## Fact-check job (multi-model: Claude + GPT)

Runs after `breakdown` for auto-process-tier and campaign episodes. On-demand
episodes do NOT fact-check by default (cost + sensitivity); admins can trigger
it per-episode. Three stages:

1. **Claim extraction** (one model, one chunked pass over stored segments):
   select up to ~10 checkable factual claims — specific, falsifiable,
   consequential (numbers, historical facts, cited studies). Opinions,
   predictions, and hyperbole are explicitly excluded. Output: claim text,
   speaker, `segment_idx`.
2. **Independent verification** (per claim, both models blind to each other):
   - **Claude** — `claude-opus-4-8` via the Anthropic SDK with the server-side
     `web_search_20260209` tool (search + citations run on Anthropic's infra)
     and adaptive thinking; verdict returned as structured output
     (`output_config.format`): `{verdict, rationale, sources[]}`.
   - **GPT** — current GPT-5-tier model via the OpenAI SDK (already in the
     stack) with its web-search tool, same verdict schema.
3. **Consensus** (plain code, no LLM):
   - Both agree → publish that verdict (`verified` / `needs_context` /
     `disputed`).
   - Adjacent disagreement (one says verified, other needs-context) →
     publish `needs_context`.
   - Hard disagreement (verified vs disputed) → `contested`: rendered with
     both rationales side-by-side, flagged for admin review.

All claim cards show sources, the verdict per model on hover, and an
"AI fact-check — may be imperfect" disclaimer. Claims with no usable sources
from either model are dropped, not published. Per-episode cost: ~10 claims ×
2 models with web search ≈ $0.50–1.50.

## Entity resolution (deterministic, post-extraction)

For each canonical mention:

- **People** → `profiles`: x_handle/slug exact match when the model surfaced a
  handle; else case-insensitive exact name match, then pg_trgm similarity above
  a threshold. The resolved row must exist in **Supabase** (never link off an
  Elasticsearch hit alone — known ES↔Supabase drift produces 404s).
- **Podcasts** → `podcasts` by name/slug, same ladder.
- **Decision rule:** exactly one confident candidate → link. Multiple
  candidates or zero → **no link** (plain text). v1 never mints new profiles.
- Write to `episode_entity_mentions` with offsets **validated at write time**
  (surface text must appear at `char_start..char_end` in the segment, else the
  row is dropped).
- **Re-resolution**: a cheap SQL-only pass (no LLM) can be re-run when new
  profiles join, upgrading plain-text mentions to links across the catalog.

## The page

Layout follows the prototype's v2 split-panel spec (violet system, GlassCard,
sticky `EpisodeSectionNav`, `max-w-[1440px]` grid with 356px right rail).

**Hero**: HTML5 audio player (left) with chapter ticks on the scrubber and
click-to-seek; right side: title (`font-author`), show + guest pairing
(gold-ring speaker → BlinkerArrow → purple-border podcast art), date/duration,
Apple show-level rating chip, native 5-star aggregate, primary CTA. If
`campaign_guest_profile_id` is set, a "fan-funded — see the campaign"
provenance ribbon links back to the guest campaign page.

**Left column sections** (scroll-spy nav): AI summary + takeaways · Chapters ·
Transcript (collapsible; entity underlines + hover cards) · Fact-checks
(claim cards with verdict, sources, jump-to-timestamp) · Ratings & reviews ·
Discussion (timestamped comments).

**Right rail** (sticky desktop, inline mobile): Rate this episode · Save
(watchlist bookmark + favorite heart) · Share this episode · campaign
provenance card (when linked) · **"Generate breakdown"** for unprocessed
episodes (auth-gated, rate-limited; enqueues `transcript`; UI polls job
status and swaps in sections as they land).

**Entity hover cards**: underlined mentions are real server-rendered
`<a href>` links to profile/podcast pages (SEO interlinking). Hover/tap
lazily fetches card data (avatar, one-liner, follower count) via SWR. CTA:
person → "Nominate" prefilled through the engage flow; podcast → view/follow.

**Playback deep links**: `?t=` query param (`?t=5025` or `1h24m30s`) seeks the
player on load. Every chapter, takeaway, and timestamped comment links with
its own `?t=`.

Rendering: SSR (`getServerSideProps`) for SEO with SWR hydration
(`keepPreviousData: true` et al. per house rules).

## Fan primitives

- **Ratings**: shallow-login gated. `POST/PATCH /api/v2/episodes/[id]/rating`
  (upsert own), aggregate computed in the page query. Review text optional,
  rendered in Ratings & reviews with profile attribution.
- **Saves**: `POST/DELETE /api/v2/episodes/[id]/saves` with `kind`.
  Watchlist = private listen-later queue; favorite = public endorsement.
- **Comments**: `episode_comments` mirroring the topic comments UI, plus
  optional `timestamp_ms` captured from current player position ("comment at
  1:24:30"); timestamped comments render with a seek link. Scrubber comment
  markers are a stretch goal, first to cut under pressure.

## Fan profile integration

`/profiles/[username]` gains two public sections:

- **Favorite episodes** — episode cards (art, show, title, their star rating
  if rated).
- **Reviews** — recent ratings + review text linking back to episode pages.

Watchlist does NOT appear on the public profile (owner-only, surfaced later
on the fan dashboard).

## Shareables (v1 pillar)

1. **Episode OG/share card** — auto-generated per episode via the
   share-template system (guest gold ring × podcast purple border pairing);
   every episode URL unfurls well.
2. **"I rated it" card** — post-rating share prompt: stars + fan handle etched
   on the episode card (same post-action share loop as voting).
3. **Takeaway quote cards** — each AI takeaway downloadable as a quote card
   (text, attribution, episode art, dLogos etch).
4. **Timestamped deep links** — `?t=` URLs everywhere (chapters, takeaways,
   timestamped comments); the foundation v3 clips build on.

## Tiering & on-demand

- `podcasts.episode_auto_process = true` (connected/featured shows): all new
  episodes process automatically + latest-5 backfill on enablement.
- Campaign-linked episodes always process.
- Everything else: metadata-only page + "Generate breakdown" button
  (shallow-login + rate limit; one queued run per episode).

## Admin & seeding tracker

Per CLAUDE.md, new seedable per-page sections must be registered:

- Add episode-page sections (transcript, breakdown, entities, fact-checks) to
  `components/admin/seedingTracker/sections.ts` under a new `episode` page
  type.
- Update `get_admin_seeding_overview` RPC in a new migration
  (drop-and-recreate), including the new sections' timestamps in the
  `GREATEST(...)` aggregate.
- Admin affordances: set `youtube_url`, link campaign provenance, trigger
  fact-check on on-demand episodes, review `contested` claims, re-enqueue
  failed jobs, view queue state.

## SEO

- JSON-LD `PodcastEpisode` with `aggregateRating` (rich-snippet stars),
  `partOfSeries` linking the podcast page.
- Server-rendered entity links interlink episodes ↔ profiles ↔ podcasts.
- Episodes added to the sitemap; canonical URLs via the slug route.

## Error handling

- Jobs: 3 attempts, exponential backoff, `error` persisted; failures visible
  in admin. Page never blocks on the pipeline — sections render only when
  their data exists.
- Transcript waterfall falls through tiers; total failure →
  `transcript_status='failed'` and the on-demand button shows "couldn't
  process" with admin-side retry.
- Entity links fail safe: ambiguity/no-match = plain text, never a wrong link.
- Fact-checks fail safe: a claim publishes only with a consensus or
  needs-context verdict AND at least one source; hard disagreements surface
  as `contested` for admin review rather than picking a winner. One model
  erroring fails the claim, not the job.
- RSS quirks (bad GUIDs, duplicate items, dead enclosures): upsert on
  `(podcast_id, guid)` with GUID fallback chain as in the current parser;
  episodes with no `audio_url` get pages without a player.

## Testing

- Unit: SRT/VTT/JSON transcript parsing → segments; RSS `<podcast:transcript>`
  extraction; slug generation + collision handling; job state machine
  (claim/retry/fail); entity offset validation; resolution decision table
  (unique/ambiguous/none); fact-check consensus table (agree / adjacent /
  hard-disagree / one-model-error / no-sources).
- Integration: worker against staging Supabase end-to-end on a real feed;
  page render states (no transcript / transcript only / fully processed /
  failed).
- UI: ratings upsert, saves toggle, timestamped comment seek links, `?t=`
  param seeking.

## Costs (steady state)

- Worst case per episode: ASR ~$0.30–0.60 (2h, diarized) + breakdown LLM
  ~$0.05–0.20 + fact-check ~$0.50–1.50 (auto-process tier only) ≈ **≤ $2.50**;
  frequently far less — transcripts/captions are often free and on-demand
  episodes skip fact-checking.
- 50 connected shows × 5-episode backfill ≈ 250 episodes ≈ ≤ $600 worst case.
- Zero per-pageview AI cost; everything is precomputed and read from Postgres.

## Deferred roadmap

**V2:** chat-with-episode (pgvector embeddings per segment → RAG with
timestamped citations + jump-to-player) · asks-addressed scorecard for
campaign episodes (match nomination topics/questions against the transcript)
· "your question made it in" personalized share card · unknown-entity minting
(reserved profiles via Apify path), org/paper entities, disambiguation
hardening · related episodes via embeddings · YouTube auto-match (Data API
search on title + show) · engagement heatmap.

**V3:** clips — default path is **audiogram clips** cut from the RSS audio we
already have (waveform + captions over episode art, Mux hosting, ffmpeg on the
Railway box); YouTube video clips only after a rights/ToS decision ·
fact-check panel expansion (more models, claim-level fan voting, public
correction requests) · cross-network knowledge graph (queries over
`episode_entity_mentions` + embeddings, surfaced as "this conversation across
dLogos").
