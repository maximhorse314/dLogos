# Tech debt: podcast index

Design: [architecture.md](architecture.md). Sorted by severity, then date.

## [S2][gap] A fresh episode whose transcript job failed to queue is never caught up (2026-10-13)

What: the detection pass logs a failed `transcript` enqueue and moves on; nothing queues it later.
Why it matters: a tracked show's new episode silently misses transcription. Fix: a catch-up step in
the checker that queues `transcribe` shows' episodes of the last 7 days with no transcript and no
live job. Files: `services/episodes/catalog.ts` (detection variant), `ops-runner/src/podcastIndex/feeds/checker.ts`.

## [S2][bug] The hub's breakdown status shows a waiting job as failed (2026-10-13)

What: a postponed job keeps its reason (`budget_exhausted`, `lane_disabled`, `shutdown`) in
`episode_jobs.error` while it stays `queued`; `episodeBreakdownStatusAction` turns any `error` into
`breakdown_failed`. Fix: map the error only on a `failed` job. Files: `app/_shared/admin/episodeActions.ts`.

## [S2][bug] Turning transcription on before the Deepgram key fails every queued episode (2026-10-13)

What: `vendor_unconfigured` is a permanent failure, so every queued on-demand episode fails within a
tick. Fix: postpone it the way `lane_disabled` is. Files: `ops-runner/src/podcastIndex/jobs/transcriptJob.ts`.

## [S3][gap] The pgTAP files have not run anywhere (2026-10-13)

What: `supabase/tests/database/podcast_index/{tracking,transcription,speakers}.test.sql`. The
behaviours the dropped RPCs carried are pinned on PGlite; the table-level checks still need a real
Postgres. Fix: run them on the PR's preview branch after @arnob's migration review (n13).

## [S3][gap] No Deepgram callback mode (2026-10-13)

What: every file is transcribed synchronously under a 20 min deadline (download 15 min). An episode
past ~3 hours times out and retries instead of finishing. Fix: callback mode with a durable
"awaiting vendor" state the stuck-job reapers skip.

## [S3][bug] Spend can under-count and pay twice (2026-10-13)

- A failed `pipeline_spend` insert is logged and the job continues, so the day's cap under-counts it.
- The retry guard skips Deepgram only after the transcript was written; a failure between the vendor
  call and the write (the raw upload, `replaceEpisodeTranscript`) pays again on retry.

## [S3][perf] Two small leaks in the transcription path (2026-10-13)

`transcription/deepgram.ts` pipes the file stream into the request without destroying it on error (one
file descriptor per failed upload; use `stream/promises.pipeline`); `transcription/store.ts` gzips the
raw JSON with `gzipSync`, blocking the loop on multi-MB payloads (use async `gzip`).

## [S3][gap] The index process's boot reaper and the latency gate (2026-10-13)

- After a hard kill the boot reaper waits the full stuck-job window; every `running` transcript row at
  boot is orphaned and could be requeued at once.
- `transcriptionLatency.ts` counts detected episodes older than 7 days (never queued by design)
  against coverage; filter to episodes the detection pass would queue.

## [S3][gap] Speaker candidates and credits (2026-10-15)

- Candidates read Postgres only; the ES speakers index has no `aliases` field and no fuzzy surname
  search (P6, after the droplets point at es.dlogos.xyz).
- `<podcast:person>` tags are parsed and not stored; store them on `episodes` for keyterms and candidates.
- Credited-only `episode_speakers` rows (`label IS NULL`) are never written, so a synced show that is
  not transcribed yields no appearances; name title and description guests at ingest.

## [S3][gap] The P3 gate inputs are owed by a person (2026-10-15)

The gold set is still `UNVERIFIED-draft` (30 episodes, 3 per pinned show; Win-Win replaced
Relentless on 2026-10-28) and
no same-name identification cases exist under `__fixtures__/identify/`. Creation ships on anyway (the
engineer, 2026-10-28: every named guest is linked or created), so a wrong pick is caught only in the
review panes until both checks run. `podcastIndexGold.test.ts` skips its committed-set check while any entry is `UNVERIFIED`,
so ops-runner CI on the release PR stays green; verifying the set turns the check back on.

## [S3][cleanup] Drop `podcasts.episode_watch` and `podcasts.episode_auto_process` (2026-10-21)

What: `podcast_tracking` is the watch list (migration `20261028100000` copied the flags in). Still
read: `episode_watch` only by PGlite test fixtures (`listWatchedPodcasts` went in the develop merge);
`episode_auto_process` by the catalog sync, `getEpisodeGate`, the episode page loaders and
`listVideoWatchShows`. Fix: replace auto-process with `podcast_tracking.transcribe`, then one migration
drops both columns.

## [S3][dx] drizzle-kit truncates `(now() AT TIME ZONE 'utc')::date` (2026-10-21)

What: `drizzle-kit pull` cuts that default short, and the broken DDL would stop demo mode's PGlite
from creating the table, so `pipeline_spend.day` has no default and the service writes the UTC day
(`utcDay`). A raw insert without `day` fails. Fix: a `scripts/db-schema-fix.mjs` fix for the default,
then restore it in a migration.

## [S3][gap] `uq_profile_aliases` loses `NULLS NOT DISTINCT` in the generated schema (2026-10-21)

What: the migration makes a global alias (`podcast_id` NULL) unique; the generated schema and PGlite
treat two NULLs as distinct, so a duplicate global alias passes demo mode and the PGlite tests while
production refuses it (23505). Fix: a `db-schema-fix.mjs` fix, or the alias write checks for a global
twin itself. Files: `services/podcastIndex/aliases.ts`.

## [S3][risk] The review's "create" mints from a stored pick, not the search (2026-10-21)

What: `createFromReviewIdentity` calls `createPersonFromWeb` with the pick stored on the row, while
the identify loop uses `mintPersonFromPick` over the cached search. By the time an admin reviews, the
week-long search cache may have expired or been overwritten by a later search of the same name.
Fix: re-run or re-read the search at review time, then `mintPersonFromPick`. Files:
`services/podcastIndex/review.ts`.

## [S3][dup] "Join as the last host" lives twice (2026-10-21)

What: `services/podcasts/hosts.ts` `setHostedPodcasts` and `services/podcastIndex/review.ts`
`acceptHostSuggestion` each append a host at the last position. Fix: one `addPodcastHost` in
`services/podcasts`, called by both.

## [S3][risk] A catalog write is not one transaction (2026-10-21)

What: `services/episodes/catalog.ts` `writeFeed` heals, inserts and patches in separate statements.
A partial write is safe (the next sync diffs again), but a guid heal that collides with a concurrent
insert throws; the check records a failure and retries.

## [S4][perf] Host suggestions rank every processed episode (2026-10-21)

What: `listHostSuggestions` keeps the dropped SQL's `row_number()` window over all processed episodes
for parity. Fix: a per-show lateral top 20 when the index covers more shows.

## [S4][perf] A speaker lookup by handle costs two round trips per handle (2026-10-21)

What: `findSpeakerProfilesByHandles` goes through the shared `resolvePerson` (at most 25 handles).
One statement would need an entry in `peopleByHandleAllowed`.

## [S4][gap] The identify loop's web searches carry no surface (2026-10-21)

What: `searchWebPeople` is called without a `surface`, so its metering cannot tell the index's
searches apart. Fix: add `"podcast_index"` to `WebSearchSurface` (no migration).

## [S4][gap] The live listing of a never-synced show drops items without a guid (2026-10-21)

What: `parseFeed` skips items with no guid; develop's listing showed them. Only a show never synced
is listed live, so the gap closes on its first sync.

## [S4][security] `episode_jobs.error` is safe by convention only (2026-10-13)

It holds a failure code and a short message (`jobs/failure.ts`); nothing in the schema stops a raw
vendor message landing there. Partners never see it and the hub maps it to a code.

## [S4][cleanup] P3 review minors (2026-10-15)

"Not a person" keeps the row's name (reset it to the diarization label); an admin show alias scores
0.7 and links only beside a prior appearance; the quote check accepts any one name token (require the
surname for free names); `episode.speakers` max_tokens 2048 may truncate a 20-voice panel; name search
does not fold diacritics; worker-era transcripts (no `speaker_label`) re-key labels on a second run;
`sendToIdentify` re-queues a running row; the speakers job ignores the runner's AbortSignal; the
ambiguous pane's "Neither" locks every unlocked row of that name; host suggestions are computed on
every pane load; Link takes a typed slug (use a profile picker when one exists).

## [S3][perf] Appearance reads scan `episode_speakers` without a profile or show index (2026-10-28)

What: P5's reads filter `episode_speakers` by `profile_id` (Recent Appearances, the speaker-view
check) or `podcast_id` (the podcast leaderboard's Appeared join); no index leads with either (rule 4
kept them out; only the unique ones stayed). Measured on PGlite at 100k rows: by person 6.5 ms (a
scan of `uq_episode_speakers_episode_profile`), by show 22.5 ms (a seq scan). The speaker-view check
(`hasPublicAppearance`) is inlined in each part of the profile content statement, about 15 times.
Today the table is empty. Fix, before ~50k rows: `episode_speakers (profile_id, published_at desc)
where profile_id is not null` and `(podcast_id, profile_id)`, through the lead (rule 4).

## [S3][gap] P5 surfaces left for later (2026-10-28)

Cut from P5 by the engineer: `SPEAKER_APPEARED` and `NOMINATION_FULFILLED` notifications (spec §8.3:
new types, a dedupe rule, copy), the admin "Detected: confirm the episode for pledges?" suggestion
(§8.1), speaker chips on the episode page and "With A, B" lines on podcast episode rows (§8.4), and
Recent Appearances' quote line (§8.2). Credited-only rows (above) also keep untranscribed episodes'
guests out of Appeared and the section.
