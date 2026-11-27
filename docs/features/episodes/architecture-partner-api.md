# Partner API — token-gated episode processing

Status: Built (PR #2123). Feeds external consumers (e.g. a clipping pipeline)
the episode pipeline's output on demand.

## Design pillars

- **Submit-then-poll.** The pipeline (`episode_jobs`: transcript and speakers in
  ops-runner's podcast index process, breakdown and fact check in the Railway `worker/`)
  takes minutes; the API never pretends otherwise. `POST .../process` enqueues
  and returns a poll URL; `GET .../[id]` returns status plus whatever content
  exists so far (transcript readable while the breakdown still runs).
- **Per-consumer tokens, admin-controlled.** Unlike `withProductApi`'s single
  shared `PRODUCT_API_KEY`, partner tokens are rows in `partner_api_tokens`:
  minted/revoked in the admin dashboard (API Tokens tab), sha256 hash stored,
  plaintext shown exactly once.
- **Metered, fail-closed.** Every submission is paid Deepgram + LLM spend, so
  each token carries a rolling-24h `daily_request_cap` enforced against the
  `partner_api_requests` ledger. Only requests that enqueue fresh work are
  metered; polls and resubmits of in-flight/finished episodes are free. If the
  count cannot be read, the request is refused — an uncounted request is
  unmetered spend.
- **Nothing leaks.** Worker job `error` strings stay in `episode_jobs`;
  partners get stable statuses and codes only (envelope rule).

## Core components

| Piece | File |
|---|---|
| Token mint/hash/auth/cap | `services/partnerTokens/` |
| Submit route | `app/api/v2/partner/episodes/process/route.ts` → `services/episodes` `queueEpisodeProcessing` |
| Poll route | `app/api/v2/partner/episodes/[id]/route.ts` → `getPartnerEpisode` |
| Discovery route | `app/api/v2/partner/episodes/latest/route.ts` → `listLatestEpisodes` (the watch set, `podcast_tracking.resolve_video`) |
| Queueing | `services/episodes/processing.ts` `queueFullProcessing` (the on-demand lane), `liveChainJobsNeedingFull` |
| Shared route steps | `app/api/v2/partner/episodes/_lib/partner.ts`: method (`guardRequest`, no CORS/origin/bot check: server-to-server), then the token (`requirePartner`), then the input, in that order |
| RSS URL -> podcast lookup | `legacy/app-router/api/v2/partner/podcasts/resolve/handler.ts`, `services/podcastCatalog/feedUrl.ts` |
| Shared status derivation | `services/episodes/processing.ts` `readProcessingState` (also the Admin Hub's breakdown status) |
| Admin routes | `legacy/to-port/api/v2/admin/api-tokens/*` (requireAdmin) |
| Admin tab | `components/admin/ApiTokensSection.tsx` |
| Tables | migration `20260827100000_partner_api_tokens.sql` (service-role only) |
| Feed index | migration `20261014120000_podcasts_feed_url_index.sql` |

## Flow

```mermaid
sequenceDiagram
  participant P as Partner
  participant API as /api/v2/partner
  participant DB as Supabase
  participant O as ops-runner (index)
  participant W as worker/ (Railway)
  P->>API: POST process {podcast, episode} + Bearer dlg_pt_…
  API->>DB: token lookup (hash), resolve podcast/episode (lazy RSS sync, in process)
  API->>DB: cap check → episode_jobs(transcript, on_demand, full) or upgrade a live sweep chain + ledger row
  API-->>P: 202 {episode_id, status, poll_url}
  O->>DB: claim transcript → speakers
  W->>DB: claim breakdown → factcheck
  P->>API: GET /episodes/[id] (poll)
  API-->>P: status + transcript pages / takeaways / chapters / claims
```

## Contract notes (architecture revision, 2026-10-16)

The routes are native handlers (`guardRequest` → `callService` → `toResponse`); the contract is
unchanged: same URLs, statuses, payloads, messages and `error` codes. Every code the API answered is a
registry code in the "partner API" block of `lib/errors/registry.ts`: `episode_not_found`,
`podcast_not_found`, `invalid_feed_url`, `daily_cap_exceeded`, `temporarily_unavailable`, `invalid_body`,
`invalid_query`, `internal_error`, `token_lookup_failed`, `episodes_read_failed`, `unauthorized`, and a
JSON 405 `method_not_allowed` "Method not allowed." for any other method (`partnerMethodNotAllowed`).
An unexpected failure answers the route's own code, never `internal` (`partnerFailure`,
`app/api/v2/partner/episodes/_lib/partner.ts`). A preflight is still an empty 204. One difference: the
discovery route's 400 `error` was zod's text; it is now the code `invalid_query` (same message).

## Resolving an RSS feed to a podcast

A caller that holds a feed (not our id) calls
`GET /api/v2/partner/podcasts/resolve?rss_url=<feed>` and gets
`{ podcast_id, slug, name, feed_url }`, which is exactly what `process` takes as
`podcast.id` / `podcast.slug`. `process` also accepts `podcast.feed_url`
directly; id and slug win when several are sent.

- **Read-only and unmetered.** Nothing is enqueued or created, and the feed is
  never fetched, so it cannot be used to make us request an arbitrary host. A
  feed we do not carry is `404 podcast_not_found`; adding podcasts is an admin
  job, not a partner one.
- **Match on a few spellings, not a derived column.** `feed_url` is stored as
  imported (a few rows keep a mixed-case host). `services/podcastCatalog/feedUrl.ts` tries
  the caller's exact spelling first, then the URL-normalised one (lowercased
  scheme and host, default port dropped), each with both schemes and both
  trailing-slash forms, in one `IN (...)` of at most six values. The fragment
  is dropped; the query string is kept (tokenised feeds differ only by it).
- **Several matches:** the row stored in the caller's exact spelling wins, then
  the oldest, then the lowest id.
- **Not matched:** `original_feed_url`. A show whose feed moved host since
  import is found by its current URL only (see `docs/tech-debt.md`).
- **Needs `idx_podcasts_feed_url`** (hash, migration
  `20261014120000`). Without it the lookup is a sequential scan that times out
  on the ~2.8M-row table. Any statement timeout in either route answers
  `503 temporarily_unavailable`, never a false 404. Deploy the migration with
  (or before) the code.

## Trade-offs & notes

- **On-demand lane.** `process` queues at priority 80 with `{ lane: "on_demand", mode: "full" }`
  (`onDemandJob`, `schemas/podcast-index/jobs.ts`). The lane has its own daily spend cap
  (`onDemandDailyBudgetUsd`); when it is reached the transcript waits for the next UTC day and the
  status stays `queued`.
- **A live sweep chain is fresh work.** On a tracked show the feed sweep may already run a
  `transcript_only` chain; `process` upgrades it to `mode: full` in place (metered, `queued`) rather
  than answering "already processing" for a chain that would end without a breakdown.
- **Poll only, no completion webhook** — deliberate v1 cut; the ledger and
  token rows give a webhook somewhere to hang later.
- `scopes` column exists (default `['episodes:process']`) with no UI — cheap
  future-proofing, unused today.
- Cap check is read-then-insert, so two concurrent submits can both pass at
  the boundary; the cap is a spend guard, not an exact quota.
- Status derivation is duplicated in spirit with `episodes/[id]/generate.ts`'s
  GET (admin surface) — see `docs/tech-debt.md`.
- A ready transcript missing its breakdown enqueues only the `breakdown` leg,
  never a re-transcription.
