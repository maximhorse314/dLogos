# Episodes — canonical episode pages, pipeline & engagement

**Status:** Pages + pipeline **Active** (June 2026); linking + background sync **Active** (2026-07-01); engagement loop **Built** (2026-07-01) — spec: [`2026-07-01-episode-engagement-design.md`](../../archive/superpowers/specs/2026-07-01-episode-engagement-design.md); engagement round 2 (AI summary, fact-check, transcript, ask, comment reports) **Built** (2026-07-02, this branch — pending merge).

## Design pillars

- **Goodreads for podcasts** — every episode action (save, rate, note, share a moment) feeds a public fan-profile identity.
- **Lazy, self-healing catalog:** no bulk import. `episodes` rows appear when traffic asks for them, or within minutes of release for a show the [podcast index](../podcast-index/architecture.md) tracks; one parser and one sync core serve both (idempotent upserts keyed on `(podcast_id, guid)` with guid-stable slugs).
- **Side-effects never block reads** — catalog syncs, the reply notification and the moderation ping run in `after()` from the caller's `effects`; requests serve what exists now.
- **One service** — `services/episodes` (Drizzle, `(db, input)`, throws `AppError`) holds every episode read and write: the page, the fan actions, the catalog, the pipeline requests, the partner API and the sitemap. Server Actions, loaders and the kept routes call it through `callService` (architecture revision P5, 2026-10-16).
- **AI enrichment is queued, not inline:** transcript → speakers → breakdown → factcheck run as a chained job sequence through the `episode_jobs` table: ops-runner's podcast index process runs the transcript and speakers steps, the `worker/` poller (Railway) the breakdown and fact check. A fan's request (the Admin Hub's Generate, the partner API) queues on the on-demand lane through `queueFullProcessing`.
- **Provider-switchable LLM** — one JSON client (`worker/src/jobs/llm.ts`) picks **DeepSeek** (`deepseek-chat`) when its key is set, else falls back to **Grok-4**. All worker generation goes through it. The app's Ask action runs DeepSeek directly (`services/episodes/ask.ts` over `lib/llm/deepseek.ts`).

## Core components

| Piece | Files |
|---|---|
| Service | `services/episodes/`: `gate.ts` (`getEpisodeGate`), `counts.ts`, `page.ts` (ratings, campaign guest, breakdown, comments, more episodes, follow-ups), `viewer.ts` (the viewer's saves, rating, likes), `discussion.ts` (`postComment`, `notifyCommentReply`, `likeComment`/`unlikeComment`, `reportComment`, `postCommentReport`), `saves.ts` (`saveEpisode`/`unsaveEpisode`, `rateEpisode`; one saved-episodes core with the variants `listWatchlist` and `listFavoriteEpisodes`), `activity.ts` (`getProfileEpisodeActivity`, a profile's public shelf), `ask.ts` + `askRetrieval.ts`, `transcript.ts`, `processing.ts` (`getEpisodeProcessing`, `requestEpisodeBreakdown` over the core `queueFullProcessing`), `catalog.ts` + `rssParser.ts` (sync, refresh, listing), `videos.ts` (the video watch set and each episode's video), `rows.ts` (row shapes, `episodeExcerpt`), `featured.ts`, `partner.ts`, `sitemap.ts`. PGlite tests: `services/__tests__/pglite/episodes.pglite.ts`. |
| Episode page | [episode.md](../../routes/episode.md): loaders and `app/_shared/sections/episode/reads.ts` over the service; actions in `_lib/actions.ts`, the save in `app/_shared/episodes/actions.ts` |
| Catalog sync + triggers | `services/episodes/catalog.ts` (`syncPodcastEpisodes`: the one feed write patches only changed fields, so an unchanged item writes nothing; `isSyncStale`; `claimEpisodeCatalogSync`: one `UPDATE` stamps the show when due (never synced, or over 6 h), so one visit across every instance wins; `refreshEpisodeCatalog`: the podcast and episode pages' trigger, in `after()`, paused by `app_configs.episode_catalog_sync_mode` (`services/appConfig` `getEpisodeCatalogSyncMode`; `off` since 2026-10-30, `deploy.md`); `syncPodcastCatalogs` over `videos.ts` `listVideoWatchShows`, the watch set `podcast_tracking.resolve_video`: the `sync-watched` cron). Lists show `episodeExcerpt(description, 300)`; the episode page shows the full notes |
| Podcast-page cards (linked) | `legacy/pages-router/components/podcast/v3/V3LatestEpisodes.tsx`, `v3DataMappers.ts` (slug passthrough) |
| Fan actions | Server Actions `setEpisodeSave` (shared), `setCommentLike`, `rateEpisode`, `postComment`, `reportComment`, `askEpisode`, `loadTranscriptPage`. The `/api/v2/episodes/**` routes and `episodes-rss` are retired to `legacy/app-router/api/` (2026-10-16). |
| Profile surface | `components/profile/EpisodeActivitySections.tsx` (favorites shelf + owner-only watchlist tab + notes), `legacy/to-port/api/v2/episode-activity/[profileId].ts`, `legacy/to-port/api/v2/episodes/my-watchlist.ts` |
| Engagement loop | `hooks/queries/useEpisodeSaves.ts` (TanStack chokepoint, `episode_v1:save_toggled`), `components/episode/EpisodeSaveButton.tsx` (cards/hero/shelf), the share popover (?t= clip via `useShare`), `lib/episodes/momentParam.ts`; the moment card is the share-image registry's `episode.moment` (`lib/share-templates/episode/draw-episode-moment.ts`), drawn on the server and named by the episode page's og:image (share-cards architecture) |
| Pipeline worker | `worker/` (Railway service `episode-worker`, project `af4d7ea1`; claims `breakdown` and `factcheck` via the `claim_episode_job` RPC, priority first). Job handlers `worker/src/jobs/{breakdown,factcheck}.ts`; provider-switchable LLM `worker/src/jobs/llm.ts`. **Keys live in the Railway env** (`DEEPSEEK_API_KEY` primary, `GROK_API_KEY` fallback). Needs **node ≥22** (engines pin). |
| Transcription | ops-runner's podcast index process ([podcast-index](../podcast-index/architecture.md)): the publisher's transcript when it names speakers, else Deepgram; writes `episodes.transcript_version`/`transcript_vendor`/`transcript_hash`/`transcript_raw_path`/`transcribed_at`/`pipeline_failure` and `speaker_label` (the raw diarization label) on each segment. `DEEPGRAM_API_KEY` lives on the ops-runner index app. |
| AI summary | breakdown narrow step writes `episodes.ai_summary` ("episode in 30 seconds"); `EpisodeHero.tsx` renders it as primary copy, RSS `description` demoted. Migration `20260702150000`. |
| Fact-check | `worker/src/jobs/factcheck.ts` (map: ≤2 claims/chunk; reduce: 4–8 significant) → `episode_claims` (verdict `verified`/`context`/`disputed`, optional source, `model` col). UI `components/episode/EpisodeFactChecksSection.tsx` (DeepSeek attribution + disclaimer). Migration `20260702150001`. |
| Transcript | `services/episodes` `readTranscriptPage` (500 a page) behind the page's `loadTranscriptPage` action and the partner poll. |
| Speaker ID | ops-runner's `speakers` job (podcast index P3): names every voice from quotes it can find, links it to a profile only when confident (`episode_speakers`), and **renames `episode_transcript_segments.speaker` in place** (every consumer inherits it); `episodes.speaker_map`/`speakers_identified_at` audit it. For `mode: full` it then queues `breakdown`. |
| Ask the episode | `askEpisode` action (signed in) → `services/episodes` `askEpisode` (DeepSeek); **lexical** retrieval `services/episodes/askRetrieval.ts` (term-overlap + ±1-segment window, **no embeddings**); `[timestamp]` citations → seek; `no_transcript` / `ask_failed` codes. **`DEEPSEEK_API_KEY` in the Vercel env.** |
| Comment reports | `reportComment` action → `services/episodes` `reportComment` → `episode_comment_reports` (deduped per reporter; `isNew` false on a repeat) + a Slack ping in `effects` (`postCommentReport`, the feedback incoming webhook `SLACK_FEEDBACK_WEBHOOK`), once per new report. Migration `20260702150002`. |
| Comment-reply notification | the `postComment` action's `effects` run `notifyCommentReply` in `after()`: an `EPISODE_COMMENT_REPLY` in-app notification (`interfaces/notification.ts`) to the parent's author (never a self-reply or an author without a Supabase user). |
| Follow-ups | `EpisodeFollowUpsSection.tsx` — top-nominee cards with a nominate CTA routed through the engage-modal chokepoint (no new analytics event). |
| SEO | `app/api/sitemap-episodes.xml/route.ts` over `listSitemapEpisodes` |
| Partner API | `app/api/v2/partner/episodes/{[id],latest,process}/route.ts` over `getPartnerEpisode`, `listLatestEpisodes`, `queueEpisodeProcessing` ([architecture-partner-api.md](architecture-partner-api.md)) |

## Data flow

```mermaid
flowchart LR
  V["Podcast page visit"] -->|"after(): refreshEpisodeCatalog"| S
  V -->|listRssEpisodes| T{"episodes rows?"}
  T -->|"yes / processed=1"| C["Linked cards (auto-feature has_breakdown)"]
  T -->|"no / stale"| P["Live RSS parse"] & S["bg syncPodcastEpisodes"]
  X["Podcast index: tracked feed"] -->|"detection"| S
  S --> E[("episodes")]
  E --> C
  C --> EP["Episode page (?t= moment)"]
  H["Admin Hub Generate / partner process"] -->|"on_demand, full"| J[("episode_jobs")]
  X -->|"realtime"| J
  J --> TR["ops-runner: transcript (publisher / Deepgram)"]
  TR --> SP["ops-runner: speakers (rename labels in place)"]
  SP --> B
  SP -->|"mode full"| BR["worker: breakdown (DeepSeek/Grok)"]
  BR --> B[("segments / takeaways / chapters / ai_summary")]
  BR -->|"enqueue"| FC["worker: factcheck"]
  FC --> CL[("episode_claims")]
  B --> EP
  CL --> EP
  EP -->|"ask (lexical + DeepSeek)"| AS["Ask answer + citations"]
  EP -->|"save / rate / note / share / report"| PR["Fan profile shelf"]
```

## Featured episode

The podcast page's Featured Episode is a flag on the episode, **`episodes.is_featured_on_pod`**
(migration `20260930130000`), not a `page_config` key.

| Piece | Files |
|---|---|
| Cap | `constants/featuredEpisodes.ts` `MAX_FEATURED_EPISODES_PER_PODCAST` (1). Enforced in the API layer — `SEED_SECTIONS.featured_episode.buildWriteOps`, run by the Manage save (`submitManageSaveAction` → `services/seeding/jobs.ts`) — which refuses a larger set with a `SaveRejectedError` (`featured_episode_limit_exceeded`). No DB constraint and no index yet, so raising the cap is a one-line change. |
| Writes | Manage section `featured_episode`, one single item `{ episodes, breakdowns }`: `episodes` is the final set — clear the show's flag by `podcast_id`, then set it on each pick; then each breakdown the editor marked `edited` (and still picked) replaces that episode's `ai_summary`, `episode_takeaways`, `episode_chapters` (time-sorted), `episode_claims` (admin claims stamped `model: "admin"`) — one ops-runner job, ops in order. Unedited breakdowns are neither validated nor written, so a pick-only save never overwrites a breakdown the worker is writing. Write schemas `schemas/admin-ops/{episodes,episodeBreakdown}.ts`, ops-runner `WRITE_TABLE_POLICY`; row schema `schemas/featuredEpisode.ts`. |
| Reads | `services/episodes/featured.ts` (`listFeaturedEpisodes` for the page — the flagged episodes, else the newest one — `getFeaturedEpisodesForEdit` behind `featuredEpisodesForEditAction`). |
| Admin UI | `components/admin/sections/registry/podcast/featuredEpisodeSection.ts`; `FeaturedEpisodePicker` (shared by Manage and Seed), `FeaturedEpisodeReview` (the picker, then each pick's `FeaturedBreakdownEditor` in the same accordion; a pick made this session is editable after the save). With one pick (the cap) the section footer carries the breakdown's Add takeaway / chapter / claim (left) and the primary Generate / Regenerate breakdown (right, `review.FooterRight`); with several, each pick keeps its own. Generate calls `requestEpisodeBreakdownAction` (`app/_shared/admin/episodeActions.ts`, dLogos admins; the on-demand lane, only `breakdown` when the transcript is ready); its state (`episodeBreakdownStatusAction` through `useBreakdownStatus`, shared by the pick's status line and the button) is read once, never polled. |
| Access | dLogos admins and the podcast's managers (`requireHubAccess`). A manager's breakdown save is scoped through each row's episode (`opsStayInPodcast`); Generate stays admin-only (tech-debt). |
| Seed with AI | `featured_episode` is a **job** section (`ManageSection.job`): Configure shows the picker; Generate saves the set and queues a breakdown for picks without one; Generate/Review show a neutral "being generated, will appear on the podcast page" line — nothing to review. |
| Podcast page | `FeaturedEpisodes` over the shared `EpisodeHero` (the flagged episode, else the newest; always rendered) (see [podcast-app-router.md](../../routes/podcast.md)). |

```mermaid
flowchart LR
  A["Admin Hub: Manage / Seed"] -->|"featured_episode"| M["Manage save (Server Action)<br/>buildWriteOps: cap + clear + set"]
  M --> O["ops-runner admin-write"] --> E[("episodes.is_featured_on_pod")]
  A -->|"Generate breakdown"| G["requestEpisodeBreakdownAction<br/>on_demand lane"] --> J[("episode_jobs")] --> W["transcript → speakers (ops-runner)<br/>→ breakdown → factcheck (worker)"]
  W --> B[("summary / takeaways / chapters / claims")]
  E --> P["Podcast page: FeaturedEpisodes"]
  B --> P
  P -->|"cards: ?description=1, #takeaways, #fact-check"| EP["Episode page"]
```

## Trade-offs

- **Lazy catalog vs completeness:** first view of an unsynced podcast serves unlinked live-parsed cards; links appear from the second view. Chosen over blocking the request or bulk-importing 3M podcasts.
- **In-memory sync throttle** (per serverless instance) tolerates duplicate background syncs across instances; the upsert + slug-dedup makes races safe (worst case: one failed sync retried later).
- **`latest_episodes` hidden by default** (`lib/podcast/defaults.ts`) — deliberate admin opt-in per podcast; limits reach until flipped (see tech-debt). Processed episodes with an AI breakdown are **auto-featured** on the podcast page (`listProcessedEpisodes`: transcript ready + a breakdown), surfacing enriched episodes without waiting on section config.
- **Fact-check from model knowledge, not web search** — verdicts are the LLM's own judgment; the UI carries a disclaimer. Grounded retrieval is deferred (tech-debt).
- **Ask uses lexical (term-overlap) retrieval, not embeddings** — cheap and dependency-free, but paraphrased questions can miss passages; embeddings are the upgrade path (tech-debt).
- **One-off `railway up` deploy** — GitHub auto-deploy (root `worker`, branch `main`) still needs dashboard hookup.

## Strengths & weaknesses

**Strengths:** zero-migration engagement layer (saves/ratings/comments tables already model shelves/reviews/notes); pipeline is durable-queued with a single swap point; catalog self-heals from traffic.
**Weaknesses:** discoverability gated on per-podcast section visibility; transcripts exist only for processed episodes (quote cards degrade to title+timestamp); episode-page SSR does a sync inline on unknown slugs (slow first hit).

## Feedback & improvements

- 2026-07-01: prod deploy crash-looped on Nixpacks' default node 18 — `@supabase/realtime-js` needs native WebSocket; fixed with `engines.node >=22`. Lesson: pin runtimes for standalone services.
- Card mapper polish (`with #1116` guest parse, raw ISO dates) and the episodes-index page — tracked in [tech-debt.md](../../tech-debt.md).
- Engagement round-2 follow-ups — lexical→embeddings retrieval, web-search-grounded fact-checks, full-transcript search, real multi-model (GPT/Claude) picker (currently UI-stubbed "coming soon"), and swapping the placeholder DeepSeek logo — all tracked in [tech-debt.md](../../tech-debt.md) (2026-07-02). Profile episode-activity is still on SWR and outside the unified feed (also tracked there).
- Planned next: episode-page visual redesign; the podcast index absorbs the rest of `worker/` (breakdown, fact check).
- Featured episode: a ready transcript now queues only `breakdown` (`queueFullProcessing`), so a regeneration no longer pays for transcription again.
