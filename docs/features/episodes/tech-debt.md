# Tech debt: episodes

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S1][perf] The page-visit catalog sync is paused for production load (2026-10-30)

What: `refreshEpisodeCatalog` (podcast and episode pages, in `after()`, crawlers included) was ~15 % of
production database time on 2026-10-30: 51,307 one-row `update episodes set description`, the claim `UPDATE`
at 2.6 s average, and `writeFeed`'s full-row read at 2.8 s with a 71 % cache hit. It is paused by
`app_configs.episode_catalog_sync_mode = 'off'`, so shows the podcast index does not track get no new
episodes until it resumes. Fix before resuming: why descriptions churn, a cap on updates per sync (entry
below), compare `md5(description)` instead of reading it, why the claim waits. Linear BLD-2597.
Files: `services/episodes/catalog.ts`.

## [S2][perf] A parser change rewrites every stored episode at once (2026-10-29)

What: the catalog write (`writeFeed`) patches every field that differs from the feed, one `UPDATE` per
episode, 10 at a time per show, with no cap per run. When the parser keeps more of a field, every show's next
sync rewrites all its episodes: the whole-description change (300 → 20,000 characters, `0d4389a3`) wrote
8,493 descriptions on production within minutes of its deploy on 2026-10-29, during the connection exhaustion
that afternoon. Fix: cap the updates per sync (the rest on later syncs), or ship such a change with an
off-peak backfill. Files: `services/episodes/catalog.ts`.

## [S3][refactor] Episodes sweep (P5): what the move to `services/episodes` left owed (2026-10-16)

- The hearts and saves (delegated clicks) flip only after the action answers; the comment and the
  rating are optimistic (`useOptimistic`).
- `episodeBreakdownStatusAction` answers anyone (it was the public `GET .../generate`); scope it to the hub
  (`guard` `auth: "hub"`, as the other hub actions are). (A failed job's worker text stays in the server log;
  the client gets `breakdown_failed`.)
- The hub's episode picker sends a search query nothing filters by (the old route ignored `q` too).
- `/sitemap-episodes.xml` lists undated episodes first (`date_published DESC` puts nulls first), as before.

## [S3][gap] Partner RSS-url lookup: leftovers (2026-10-10)

- `services/podcastCatalog/feedUrl.ts` does not match `podcasts.original_feed_url`; about 5% of staging rows have a different
  original feed, so a partner holding the import-time URL gets a 404. Matching it needs a second index.
- `scripts/episodes/seedVideoWatchlist.ts` `normaliseFeed` is a second feed-URL normaliser with different rules;
  move it onto `feedUrlCandidates` or document why it differs.
- `findPodcastByFeedUrl` is a catalog read in `lib/podcast`; move it to `services/podcastCatalog` when that
  service grows a by-feed read (`legacy/app-router/api/v2/partner/podcasts/resolve/handler.ts` calls it).

## [S3][gap] episode → YouTube video mapping: what the first cut leaves owed (2026-08-26)

Shipped in `docs/features/episodes/architecture-video-mapping.md`. Five things are
deliberately unfinished rather than forgotten.

- **~~The scheduled trigger is not wired.~~ Wired 2026-08-27** (pg_cron →
  `episode-video-sweep-trigger` Edge Function → `sync-watched` with the shared
  `WORKER_API_KEY`). Ships disabled; what remains is ENV WORK, per environment:
  the two Edge secrets (`APP_BASE_URL`, `WORKER_API_KEY`), `PODCHASER_API_KEY`
  on the ops-runner droplets, and the one-row flip of
  `app_configs.episode_video_sweep_settings` to enabled. Same class of owed
  config as the polls scheduler's secrets (t98 item 3) — and the same failure
  mode if forgotten: a scheduler that quietly reports "disabled"/"503" forever.

- **Whether Podchaser's terms permit storing and serving their mappings is unresolved.**
  The whole design is a local mirror, so this is a precondition, not a detail. Settle
  it before the sweep runs on a schedule and starts accumulating at volume.

- **`youtube_checked_at` never expires on its own.** A miss is stamped so it is not
  re-queried forever (the point of the column), but that also means a video published
  *after* we looked is never picked up unless a caller passes `recheckBefore`. There
  is no policy for that yet. A cheap one: re-check episodes younger than ~30 days
  whose last check was over a week ago.

- **The watch set is a snapshot with no re-screen job.** The watch set (`podcast_tracking.resolve_video`,
  copied from the old `podcasts.episode_watch`) was seeded from a measured screen (Apple charts → Podchaser coverage → format
  classification). Shows start and stop publishing video, so the set drifts silently.
  The screen is reproducible from `scripts/episodes/video-watchlist.json`'s provenance
  but is not automated.

- **Two prod list endpoints ignore pagination**, which is why "is this show
  dLogos-active" could only be a re-ranking nudge when the set was built:
  `GET /api/v2/podcasts?sort_by=votes_count` returns 12 rows for any `page`/`limit`
  while reporting `total: 246`, and `GET /api/v2/nominations/hottest` returns the same
  100 items on every page (each nomination repeated 8×, so its vote sums are inflated
  8×). Only 26 distinct dLogos podcasts are reachable through the public API today.
  Unrelated to this feature and worth fixing on its own.

## [S3][gap] partner episode API: small debts taken knowingly (2026-08-26)

- **The daily cap is read-then-insert.** Two concurrent submits on the same token can
  both pass the `countRecentPartnerRequests` check at the boundary and enqueue two
  episodes at cap-1. Fine for a spend guard; if the cap ever needs to be exact, move
  the check into a DB function or add a serialized counter.
- **No completion webhook.** Partners poll. The ledger + token rows give a webhook a
  place to hang (per-token callback URL) if polling ever becomes a real cost.

## [S3][gap] Re-naming an episode's speakers has no admin control (2026-07-02)

Speakers are named by ops-runner's `speakers` job ([podcast index](../podcast-index/architecture.md):
late speakers sampled, names linked to profiles when confident). Re-running it on an episode is a
manual `episode_jobs` insert (`job_type = 'speakers'`); add a control to the /admin Podcast index tab.

## [S3][gap] Episode engagement round 2 — LLM & retrieval follow-ups (2026-07-02)

- [ ] **Ask-the-episode uses lexical retrieval; upgrade to embeddings.** `services/episodes/askRetrieval.ts`
  scores transcript segments by term-overlap (stopword-filtered) with a ±1-segment window — no
  embeddings, so paraphrased questions can miss relevant passages. Upgrade path: embed segments,
  store vectors (pgvector), retrieve by cosine similarity.
- [ ] **Fact-check verdicts are model-knowledge only (no web search).** `worker/src/jobs/factcheck.ts`
  verdicts (`verified`/`context`/`disputed`) come from the LLM's own knowledge; `source_url` is only
  kept when the model claims confidence, and the UI carries a disclaimer. Add real retrieval/web-search
  grounding before treating verdicts as authoritative.
- [ ] **Transcript search covers loaded pages only until "Load all".** `EpisodeTranscriptSection`'s
  in-page search matches only the transcript pages already fetched (paginated through the
  page's `loadTranscriptPage` action); the user must "Load all" to search the full transcript.
  Consider a server-side transcript search endpoint.
- [ ] **Multi-model (GPT/Claude) provider picker is UI-stubbed only.** The "GPT — coming soon" /
  "Claude — coming soon" toggles in `AskEpisodeSection.tsx` and `EpisodeFactChecksSection.tsx` are
  disabled placeholders; both ask and fact-check run DeepSeek only. Wire the app/worker LLM clients
  to a real provider selector before exposing the picker.
- [ ] **Placeholder DeepSeek logo needs the official brand asset.** `public/images/ai/deepseek.svg`
  is an original placeholder logomark (stylized whale, no trademarked artwork). Swap in the official
  DeepSeek brand asset when available/licensed.
