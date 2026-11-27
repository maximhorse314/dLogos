# Episode → YouTube video mapping

**Status: Active** (dark: the sweep ships disabled and the environments still
need their secrets — see Feedback & improvements.)

Resolves, for each new episode of a watched show, the YouTube video of that
episode, and serves it from our own tables. It exists to feed clipping at scale,
so the unit of value is a **full-episode video**, not a channel or a clip.

## Design pillars

1. **Our database is the source of truth.** The mapping originates at a third
   party but is mirrored into `episodes`; no read path makes an external call, so
   nothing user-facing can be slowed, rate-limited or billed by a vendor.
2. **Native first, vendor as backstop.** Once a show's channel is known,
   resolution is ours and free: the keyless uploads feed + an air-time window +
   a duration match against the episode's own RSS length — the vendor's
   "algorithm_match", run on our side. Podchaser is consulted only when the
   native pass cannot prove a *unique* answer, via a per-episode `guid` lookup;
   with no API key configured the sweep still runs, native-only.
3. **A miss is a recorded fact.** An episode with no video is stamped as checked
   and skipped, never retried forever, because retries spend metered quota.
4. **Never guess.** An unresolved episode is absent from the feed rather than
   present with a null url.
5. **Verify the mapping, don't trust it.** A vendor saying "this video is that
   episode" is a judgement; comparing lengths is something we can check.

## Key considerations

**Podcast RSS does not carry the YouTube link.** Measured on the largest feeds:
zero `youtube.com`/`youtu.be` URLs in the item XML, no `<podcast:alternateEnclosure>`.

**A channel is not a show.** Resolving from a show's YouTube channel fails in the
general case: channels carry Shorts and clips (Crime Junkie's newest 15 uploads
are all Shorts), sometimes a different show entirely (The Bill Simmons Podcast's
channel serves The Zach Lowe Show), several shows rewrite video titles so title
matching cannot bind, and some channel ids will not resolve from the handle page
without an API. Temporal correlation does not rescue it either — one show posted
**nine videos in a single day**, so "an upload in the last 24h" is ambiguous.

**Podchaser publishes a per-episode mapping keyed by the RSS guid**, which
collapses all of that into a lookup. It resolved the rewritten-title case that
defeated title matching.

**Billing is query points — the sum of fields returned — not requests**, which
is why resolution is a per-episode `GUID` lookup (5 points flat, measured) and
never a per-show "newest N" fetch (~3 points per episode *returned*, so ~32 per
show even when one episode is new — and structurally unable to answer for an
episode outside its newest-N window). Steady-state spend is
`new episodes/day × 5`, independent of cron cadence and watch-set size:
~70–110 new episodes/day across 250 shows ≈ **10–17k points/month** against the
~25k budget. Two date gates bound it by construction: back catalogs never enter
the queue (45-day window), and an episode is not looked up until Podchaser has
plausibly mapped it (18h min age), so the one lookup lands when it can succeed.
GraphQL alias batching saves round trips and *zero* quota; do not reach for it
to save budget.

## Core components

| File | Role |
| --- | --- |
| `constants/episodeGuid.ts` | Shared contract file. `normalizeEpisodeGuid` — the one guid rule both app and worker use. |
| `services/episodes/rssParser.ts` | Writes `episodes.guid` through that normaliser. |
| `supabase/migrations/20260826120000_normalize_episode_guid_cdata.sql` | Repairs guids written before the fix. Never deletes a row. |
| `supabase/migrations/20260826120001_episode_video_watchlist.sql` | `podcasts.episode_watch` (superseded by `podcast_tracking.resolve_video`, migration `20261028100000`) / `youtube_channel_url` / `podchaser_id`; `episodes.youtube_video_id` / `youtube_source` / `youtube_checked_at`. |
| `services/episodes/videos.ts` | The watch set (`listVideoWatchShows`: `podcast_tracking.resolve_video` with a feed, stalest catalog first), the pending episodes, the channel id cache, each episode's answer. |
| `scripts/episodes/video-watchlist.json` + `seedVideoWatchlist.ts` | The measured 250-show set and its idempotent, dry-run-by-default seeder (adds each show to `podcast_tracking` with `resolve_video`, never demoting a realtime one). |
| `ops-runner/src/services/podchaser/` | The client and `resolveEpisodeVideos`, the sweep. |
| `ops-runner/src/services/youtube/duration.ts` | Keyless `lengthSeconds` + the accept/reject band. |
| `ops-runner/src/services/youtube/channel.ts` | Keyless channel-id resolution + the uploads feed. |
| `ops-runner/src/services/youtube/matchUpload.ts` | The native matcher: window + duration uniqueness; refuses ambiguity. |
| `ops-runner/src/queue/jobs/episodeVideoResolve.ts` | Durable, status-tracked job (concurrency 1). |
| `app/api/v2/admin/episodes/sync-watched/route.ts` (native since 2026-10-16; same URL) | Acks 202, then in `after()` syncs the watched catalogs (`services/episodes` `listVideoWatchShows`, `syncPodcastCatalogs`) and hands off. Two auths: an admin's access token (`guard` `auth: "admin"`), or the scheduler's `x-api-key` (= `WORKER_API_KEY`, fail-closed). |
| `supabase/functions/episode-video-sweep-trigger/` | Holds `APP_BASE_URL` + `WORKER_API_KEY` as function secrets; called by pg_cron. |
| `supabase/migrations/20260827120000_episode_video_sweep_cron.sql` | `sweep_episode_videos()` dispatcher + the hourly cron (`:10`). Fail-closed on `app_configs.episode_video_sweep_settings`, seeded disabled. |
| `app/api/v2/partner/episodes/latest/route.ts` | Partner-token-gated feed the clipper reads (same `partner_api_tokens` regime as the rest of the partner episode API). | |

## How the watch set was chosen

Not derivable from this database: `podcasts.spotify_rank` is populated for a
handful of rows. The set was measured — Apple's per-genre US charts (keyless) →
1,701 unique shows → genre pre-filter → Podchaser screen of 900 → require ≥2 of
the newest 3 episodes to resolve to a real video **and** recent publishing → LLM
format classification (dialogue = interview, panel, debate, co-host).

**Episode-mapping coverage is itself the "rich video" test.** A show with 3 of 3
recent episodes resolving demonstrably publishes full episodes to YouTube. One
measurement answers "has video", "is it current" and "can we resolve per
episode". 275 of 900 screened qualified.

## Flow

```mermaid
flowchart TD
    A[Apple US genre charts<br/>keyless] --> B[Podchaser screen<br/>coverage + channel]
    B --> C[LLM format classify<br/>dialogue only]
    C --> D[(podcast_tracking.resolve_video)]

    E[Scheduler] --> F[POST /admin/episodes/sync-watched]
    F -->|syncPodcastEpisodes| G[(episodes)]
    F -->|fire and forget| H[ops-runner<br/>episode-video-resolve]
    H -->|guid join| I[Podchaser]
    I --> H
    H -->|hit: url + id + checked_at<br/>miss: checked_at only| G
    G --> J[GET /partner/episodes/latest]
    J --> K[Clipping pipeline]
```

## The duration guard

Before a mapping is written, the video's length is compared against the
episode's own `duration_seconds`. Accept between 0.8× and 1.25×; outside that,
write nothing and count it as rejected.

For a clipping pipeline the damaging failure is not a missing video but a
**wrong** one — an 8-minute highlight standing in for a 92-minute episode would
be clipped as though it were the real thing. Length separates those cleanly and
title cannot: several shows publish a different title to YouTube than to their
RSS feed, so a title check flags correct mappings and misses wrong ones.

The band is wide because an audio cut and a video cut legitimately differ by
their ads and intros (measured: JRE 153m18s audio / 151m49s video; Pod Save
America 92m20s / 89m45s — 13 of 13 sampled episodes were the full episode).

**It fails open.** An unknown length on either side accepts the mapping, because
dropping real videos over our own inability to measure is worse than the problem
being guarded against. The length comes from `"lengthSeconds"` on the watch page,
so no API key and no quota; the request is skipped entirely when the episode has
no duration to compare.

## Trade-offs

- **A vendor dependency for resolution.** Accepted because the alternative is a
  matcher that provably fails on exactly the shows worth clipping. Mitigated by
  mirroring: if the vendor goes away, what we already resolved is still ours.
- **Coverage is not universal.** 44% across a broad sample, but it segregates
  almost perfectly by format — video-first dialogue shows measured 100%,
  narrative/news 0%. The watch set is deliberately the former.
- **Sync is bounded per call.** Feeds are megabytes and this runs serverless, so
  the route walks the set stalest-first rather than doing all 250 at once.

## Strengths & weaknesses

**Strengths.** No matching heuristics to tune or regress. The join key is
already stored. Read paths make no external call. Cost scales with *new
episodes*, not with shows × sweeps (~3 points/episode; ~2,000/month steady state
against a 24,482 budget).

**Weaknesses.** Resolution quality is a vendor's judgement, not ours. The watch
set is a seeded snapshot that will drift as shows start and stop publishing
video, with no re-screen job yet. `youtube_checked_at` never expires unless a
caller passes `recheckBefore`, so a video added late is not picked up by default.

## Feedback & improvements

- **Open: Podchaser's terms on storing and serving their mappings.** The mirror
  is the whole design. Settle before the sweep runs on a schedule.
- **The sweep ships dark.** Turning it on is: set the two Edge secrets
  (`supabase secrets set APP_BASE_URL=… WORKER_API_KEY=…` per project), put
  `PODCHASER_API_KEY` in the ops-runner droplet env, then flip
  `app_configs.episode_video_sweep_settings` to `{"enabled": true}`. Hourly ×
  limit 10 walks the 250-show set stalest-first roughly daily.
- **`podcasts.spotify_rank` remains unusable as a ranking.** Any future re-screen
  should use the same free Apple chart route rather than that column.
- Two prod list endpoints ignore pagination, which is why "dLogos-active" is only
  a re-ranking nudge here. See `docs/tech-debt.md`.
