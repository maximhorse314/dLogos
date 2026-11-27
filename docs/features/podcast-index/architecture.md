# Podcast index

**Status:** Planned. P0 (inputs), P1 (detection), P2 (transcription) and P3 (speakers) are built on
`feature/podcast-index` (draft PR #2447) and ported onto the services architecture (2026-10-21);
nothing is deployed. Spec: [2026-10-07-podcast-index-design.md](../../superpowers/specs/2026-10-07-podcast-index-design.md).
Plans: [P0 + P1](../../superpowers/plans/2026-10-07-podcast-index-p0-p1.md),
[P2](../../superpowers/plans/2026-10-08-podcast-index-p2-transcription.md),
[P3](../../superpowers/plans/2026-10-15-podcast-index-p3-speakers.md). Playbook: [playbook.md](playbook.md).
Debt: [tech-debt.md](tech-debt.md).

Tracks the top shows, detects new episodes within minutes, transcribes them, names every voice and
links it to a dLogos profile only when confident. Later phases tag subjects, index transcripts for
search, and feed the nomination loop: "Appeared" on nominations, recent appearances on speaker
pages, notifications to followers and to the fans who voted for a pairing.

## Design pillars

- **The app's services own the logic.** Every read and write is a `services/podcastIndex` (or
  `services/episodes`) function on Drizzle; ops-runner runs them through `callService` and keeps only
  what is ops-runner's: vendor HTTP (feeds, WebSub, Deepgram, web search), the LLM prompts, the loops.
  No RPC, no view: the eight functions and the view the first draft added are service functions.
- **One feed parser, one sync core.** `services/episodes` parses and ingests every feed. The app's
  page-view syncs and the index's detection pass are two variants of the same write, run in process
  by whichever side needs them; the app never asks ops-runner to sync. Both are detections: an
  episode either one finds first gets `first_seen_at` and, on a `transcribe` show, its realtime job.
- **One watch list.** `podcast_tracking` lists every tracked show and its poll state;
  `resolve_video` marks the video watch set, `transcribe` the realtime transcription set.
- **The durable queue we already have.** Per-episode stages are `episode_jobs` rows, claimed
  `FOR UPDATE SKIP LOCKED` in one transaction, priority first. The legacy worker shares the queue
  through `claim_episode_job` (the one RPC kept, for it only), in the same order.
- **Wrong is worse than missing.** A speaker links to a profile only past a score threshold and a
  margin, under rules that forbid single names, fans by name and two people per profile. Ambiguity
  goes to review. A profile is created only from a web-search pick (`services/webPeopleSearch`
  `mintPersonFromPick`), the result the episode describes, never the famous namesake.
- **Every named guest becomes a person** (the engineer, 2026-10-28). A guest the index names with a
  full name is linked to a dLogos profile or identified by web search and created, on any show
  (a fan's Generate on an untracked show included), from two minutes spoken (the appearance floor)
  or a credit in the title or description, under the daily search caps. Creation ships on.
- **Our context is the edge.** Candidates come from the show's hosts, its prior guests and the
  people fans nominated for it, before any search.
- **Spend is a dial.** Every paid call writes `pipeline_spend` and checks its lane's daily cap
  first. Money stays manual: detection suggests a pledge confirmation, an admin makes it.
- **Postgres is the truth.** Search indexes (P6) are rebuildable mirrors.

## Key considerations

- **Constraints, not speed.** The tables keep their unique indexes because they are rules (one row
  per diarized label, one per credited name, one profile per episode, one alias per person and
  scope); no other index (CLAUDE.md §3 rule 4). The tracked set is a few hundred rows.
- **Fail closed.** One settings row, `app_configs.podcast_index_settings`; unreadable means off, a
  broken section turns only that section off.
- **A claimed row is a snapshot.** Job completion and a full-processing request take the same
  episode lock. The terminal service re-reads the running job, queues its successor and settles it
  in one transaction, so a request always finds the current stage or its durable successor.
- **An on-demand request owns its remaining stages.** A live sweep chain moves to `on_demand` +
  `full`; queued work is due now. An old lane's postponement cannot delay a promoted request.
- **Admin names survive a stale plan.** Speaker writes rebuild the effective map from current
  locked decisions. Group links lock episodes before speaker rows, the same order as the writer.

## Core components

| Piece | Where |
|---|---|
| Settings | Contract `schemas/podcast-index/settings.ts`; read by `services/appConfig/podcastIndexSettings.ts` `getPodcastIndexSettings` (fail closed); ops-runner caches it 30 s (`podcastIndex/settings.ts`) |
| Lanes, payload | Contract `schemas/podcast-index/jobs.ts`: `LANE_PRIORITY`, `readJobPayload` (no payload = `on_demand` + `full`), `onDemandJob` |
| Watch list, poll state | `podcast_tracking`; `services/podcastIndex/tracking.ts` (`claimFeedChecks` under a lease, `recordFeedCheck`, `listWebsubSubscriptions`, `confirmWebsubSubscription`, `applyRealtimeSet`); the video set `services/episodes/videos.ts` `listVideoWatchShows`; selection `ops-runner/src/podcastIndex/tracking/` + `scripts/podcast-index/selectTracked.ts` |
| Feed ingest | `services/episodes/rssParser.ts` `parseFeed` (whole descriptions up to 20,000 characters, `<podcast:transcript>`, `<podcast:person>`, hub and self links); `catalog.ts` `syncPodcastEpisodes` (read paths) and `detectNewEpisodes` (the checker, WebSub) over one write: new episodes get `first_seen_at` (not on a first sync or a bulk insert) and a `transcribe` show's episode of the last 7 days a realtime `transcript`. Lists show a blurb (`rows.ts` `listDescriptionColumn`, `listExcerpt`). ops-runner `podcastIndex/feeds/`: conditional GET, host-family schedule, WebSub, the checker loop |
| Queue | `services/podcastIndex/jobs.ts` (`claimEpisodeJob`, atomic settle + handoff, postpone, reap); the app side `services/episodes/processing.ts` (`enqueueEpisodeJob`, `queueFullProcessing`) |
| Transcription | `services/podcastIndex/transcription.ts` `replaceEpisodeTranscript` (one transaction, version current + 1, segments replaced); ops-runner `podcastIndex/transcription/` (audio, Deepgram, keyterms, publisher transcript) and `jobs/transcriptJob.ts`; raw vendor JSON in Storage `episode-transcripts` through `services/profilePhotoService` `storePrivateObject` |
| Spend | `pipeline_spend`; `services/podcastIndex/spend.ts` (`recordSpend`, `spentOnDayUsd`, `countSpendOnDay`, `utcDay`) |
| Speakers | `episode_speakers`, `profile_aliases`, `speaker_identify_queue`; `services/podcastIndex/{speakers,aliases,identify,hosts,review}.ts` (`writeEpisodeSpeakers`, `linkSpeakerGroup`, `claimSpeakerIdentification`, `listHostSuggestions`); ops-runner `podcastIndex/speakers/` (naming, scoring, tie-break and identify-pick prompts, `identifyLoop.ts`) and `jobs/speakersJob.ts` |
| Index process | ops-runner `main.ts --run-mode=poll` → `podcastIndex/process.ts` (checker, job runner, identify loop, heartbeat to `service_heartbeats`); PM2 `<name>-index`; `GET /health/index` on the HTTP app |
| Worker | `worker/` claims only `breakdown` and `factcheck` |
| Fan and partner requests | `services/episodes/processing.ts` `queueFullProcessing` (the Admin Hub's Generate, the partner `process` route) |
| Admin | `/admin` → Podcast index: `components/admin/podcastIndex/*` over the Server Actions in `app/_shared/admin/podcastIndexActions.ts` |
| Inputs and gates | ops-runner `podcastIndex/__fixtures__/gold/` (gold set), `podcastIndex/bakeoff/`, `scripts/podcast-index/{sttBakeoff,detectionLatency,transcriptionLatency,speakerGoldEval,speakerIdentifyEval}.ts` |
| Appearances (P5) | `services/podcastIndex/appearances.ts`: one public-appearance rule (resolved, at or above `speakers.publicMinConfidence`, an appearance role or a guest host, two minutes or a title/description credit) read as `latestAppearancePerPair` (joined into `services/nominations` list rows: `appearance`) and `profileAppearancesQuery` (the speaker page's content part), plus `hasPublicAppearance` (the speaker view's default). `services/nominations/badge.ts` `nominationBadge`: the Appeared precedence, at read time. Surfaces: `app/_shared/sections/browse/NominationStatusBadge.tsx` on the podcast leaderboard and the speaker board, linking our episode page; the speaker page's Recent Appearances (`AppearancesSection`) |

| Lane | Priority | Queued by | Runs when | Daily cap (default) |
|---|---|---|---|---|
| `realtime` | 100 | the detection pass, fresh episodes of `transcribe` shows | `enabled` and `transcription.enabled` | `dailyBudgetUsd` $16 |
| `on_demand` | 80 | the Admin Hub's Generate, partner `process` (mode `full`) | `transcription.enabled` | `onDemandDailyBudgetUsd` $10 |
| `backfill` | 10 | nothing yet (P4) | also `backfillEnabled` | `backfillDailyBudgetUsd` $120 |

A capped lane's job waits for the next UTC day and stays `queued`.

```mermaid
flowchart LR
  F[Feeds<br/>poll + WebSub] --> C[checker<br/>ops-runner index]
  C -->|detection variant| I[services/episodes<br/>sync core]
  V[Page visits] -->|page-view variant| I
  I --> E[(episodes)]
  I -->|realtime| Q[(episode_jobs)]
  G[Generate · partner process] -->|on_demand, full| Q
  Q --> T[transcript<br/>ops-runner] --> S[speakers<br/>ops-runner]
  S -->|mode full| B[breakdown + factcheck<br/>worker]
  S --> ES[(episode_speakers)]
  S --> IQ[(speaker_identify_queue)] --> ID[identify loop<br/>web search + pick]
  T --> P[(pipeline_spend)]
  T --> R[(Storage<br/>episode-transcripts)]
  ES -.->|P5| A[Appeared · appearances · notifications]
```

## How an episode flows

1. **Detected.** The checker claims due feeds, fetches with the stored ETag, and ingests through the
   detection variant; a new episode gets `first_seen_at` and, on a `transcribe` show, a realtime
   `transcript` job.
2. **Transcribed.** Lane gate, retry guard (a transcript written after the job was created means an
   earlier run paid: hand on, no second call), budget gate, then the publisher's transcript when it
   names speakers, else Deepgram Nova-3 (diarized, keyterms). Spend row, raw JSON to Storage,
   `replaceEpisodeTranscript`, then the completion transaction queues `speakers` with the current
   lane and mode.
3. **Named.** One LLM call names each voice from quotes it can find; scoring links a name to a
   profile or sends it to review; every other named guest queues for identification. `writeEpisodeSpeakers`
   writes rows, segment names and `speaker_map` in one transaction, never touching a locked row.
   For `mode: full`, the terminal transaction queues `breakdown`, on success or final failure.
4. **A fan asks.** `queueFullProcessing` queues on the on-demand lane; a live sweep chain
   (`transcript_only`) is upgraded in place to the on-demand lane under the same lock as completion;
   queued work becomes due now. A ready transcript with no live chain queues only `breakdown`.

## Decisions (2026-10-21 port)

- The index's database work is `services/podcastIndex` (Drizzle) run through `callService`; the
  branch's RPCs and view were dropped before any environment ran them.
- The app syncs feeds in process through `services/episodes`; the branch's "the app asks ops-runner
  to sync" (`requestEpisodesSync`, ops-runner's `POST /podcasts/:id/sync`) is dropped: one code path.
- `pipeline_spend.day` has no default: drizzle-kit truncates `(now() AT TIME ZONE 'utc')::date`, so
  the service writes the UTC day.
- `claim_episode_job` stays an RPC for the legacy worker only, now with priority and `available_at`.
- The /admin tab's reads and writes are Server Actions, not API routes. The review names a profile by
  slug, dLogos link or id, never by `@handle` (CLAUDE.md §3 rule 17).
- A read path's catalog sync is a detection too: on the branch every sync was one, and a page view
  that lands between a release and the checker's next poll must not cost the episode its transcript.

## Trade-offs

- **Deepgram over self-hosted Whisper:** simpler and fast at ~40 audio hours a day (~$370/month);
  self-hosting pays off at ~10× the volume.
- **Polling first, push where hosts offer it:** Megaphone and Omny offer no push; Simplecast's CDN
  makes push mandatory. Podping waits for the long tail.
- **A durable identification queue, not a background job:** the HTTP app's boot reaper would kill
  in-process jobs; the index process polls the queue.
- **People only after a context-checked web search, subjects freely (P6):** a wrong subject is
  cheap, a wrong person is not.

## Strengths and weaknesses

- Strong: one rule per concept shared by the app and ops-runner; dLogos-specific resolution priors;
  measurable latency per stage; a hard budget per lane.
- Weak: one droplet; hosts who never say their name on air rely on the hosts registry; the Railway
  worker still owns breakdown and fact check.

## P5 surfaces (built 2026-10-28)

- **"Appeared" is read, never written** (R2): first match wins: the admin's `appeared` (our episode
  page when one is detected), a detection from the first vote less 7 days, `scheduled`, `contacted`,
  an earlier detection as "On before". Detection never writes `nomination_episode_confirmations`.
- **Recent Appearances** is a speaker-page section (after the Swipe, admin-toggleable), the newest
  ten, and renders nothing with none. Someone with a public appearance gets the speaker view by
  default (an admin's override wins).
- **Cut from P5** (2026-10-28, the engineer): the two notifications (§8.3), the admin confirm-episode
  suggestion, episode-page speaker chips, podcast "With" lines (§8.4) and the section's quote line.

## Planned: guests find their own appearances (after Guest Studio)

The index links people only on tracked, transcribed shows, so a guest of smaller shows gets nothing.
Guest Studio's "Recent appearances" (prototype `app/(standalone)/prototypes/studio-v2`, mock data in
`_lib/guest/credits.ts`) will be filled from the guest's own input:

1. **Ask** for their name (from the profile), other names they go by, and 1 to 3 episode links.
2. **Resolve the links.** An Apple Podcasts link carries the show id (`/id…`) and the episode
   (`?i=…`): the iTunes lookup `selectTracked.ts` already calls, or Podcast Index
   `episodes/byitunesid`, then our feed parser. A Spotify or YouTube link gives a title through
   oEmbed, then a search.
3. **Find the rest** with Podcast Index `/search/byperson?q=<name>` per name (free key; it matches
   `<podcast:person>` tags, episode titles, descriptions and the feed's owner and author).
4. **Rank, then confirm.** Results on the shows they pasted rank first; nothing counts until the
   guest marks it theirs, since common names collide.
5. **Keep it fresh.** Rerun weekly and offer new matches as "Is this you?". Links the index makes on
   tracked shows need no confirmation.
6. **One source.** A confirmed episode goes through `services/episodes` (podcast and episode rows if
   new), then a credited `episode_speakers` row (no `label`, their profile) and their names in
   `profile_aliases`, so the P5 read serves the studio, speaker pages and "Appeared" alike. These are
   the first credited-only rows (tech-debt). A new `self_claim` value in the `name_source` and
   `resolution_method` checks (one migration) tells a guest's claim from an admin's `manual`.

Before building it, measure precision and recall of step 3 on 5 to 10 real guests, common and
uncommon names.

## Future features (recorded, not planned)

- **Host voice recognition:** a speaker-embedding fingerprint per host per show from 3 to 5 confident
  episodes, matched per show. Deferred by ruling R10 (2026-10-07).
- Mentioned people and companies (Wikidata), trending guests and subjects, an `/episodes` feed,
  subject pages, Podping and self-hosted transcription for the long tail. Each needs its own spec.
