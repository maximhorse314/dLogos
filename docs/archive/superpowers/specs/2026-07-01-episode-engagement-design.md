# Episode Engagement Loop — Design

**Date:** 2026-07-01 · **Status:** Approved (user) · **Architecture doc:** [`docs/features/episodes/architecture.md`](../../../features/episodes/architecture.md)

Goodreads-for-podcasts: every listening action feeds a public fan identity.
**Listen → mark (favorite/watchlist) → clip (share a moment) → note (timestamped comment) → profile as identity.**

## Goals

1. **Favorites everywhere** — one-tap ♥ without leaving the card; louder on the episode page; a real shelf on the profile.
2. **Share a moment ("clipping")** — capture the playhead, share a `?t=` deep-link instantly; link previews upgrade to a quote card in the background.
3. **Notes on profiles** — a user's public timestamped episode comments surface on their profile; every note deep-links back to its moment.

## Non-goals

- No rendered audio/video clips (ffmpeg) — deferred; deep-link + quote card only.
- No private notes — notes are the existing public `episode_comments`.
- No schema changes — `episode_saves` (kinds `favorite`/`watchlist`), `episode_ratings`, `episode_comments` already model everything.
- The episode-page **visual redesign** is a separate follow-up pass that re-houses these features (Approach A, approved).

## Goodreads mapping

| Goodreads | dLogos | Backing (exists) |
|---|---|---|
| Want-to-read shelf | Watchlist | `episode_saves.kind='watchlist'` |
| Favorites shelf | Favorites | `episode_saves.kind='favorite'` |
| Quotes | Shared moments (`?t=` + quote card) | transcripts via worker |
| Reviews | Ratings & reviews | `episode_ratings` (already on profile) |
| Notes/annotations | Timestamped comments | `episode_comments` |
| Profile = reader identity | Profile = listening shelf | `EpisodeActivitySections` |

## Design

### 1. Favorites everywhere

- **`EpisodeFavoriteButton`** — one shared component (heart; optimistic toggle; shallow-auth gated, opens auth dialog when logged out). Mounted in: episode cards (`V3LatestEpisodes`, profile shelf tiles), and the episode-page hero next to the player (watchlist as its quieter sibling; both promoted out of the right rail).
- **Data layer:** new TanStack mutation + query (`hooks/queries/useEpisodeSaves.ts`, keys in `lib/queryKeys.ts`), optimistic-first with rollback; the legacy SWR `hooks/useEpisodeSaves.ts` migrates onto it. API `pages/api/v2/episodes/[id]/saves.ts` unchanged.
- **Analytics chokepoint:** `episode_v1:save_toggled` (props: `kind`, `active`, `surface`) fired **inside the mutation hook** so every mount inherits capture. Key added to `constants/analyticsEvents.ts`, registered in `docs/analytics-events.md`.

### 2. Share a moment

- **Affordance:** a "share this moment" control on the waveform player captures the current playhead → popover: timestamp (±5s nudge), auto-selected transcript line when segments exist (editable pick among nearby segments), and the standard share buttons.
- **Chokepoint:** everything goes through `useShare` with `target: { kind: "content", contentType: "clip", … }` — already in the `share_v1` taxonomy; **no new share event names**.
- **URL:** `/podcasts/[slug]/episodes/[episodeSlug]?t=<seconds>`. Landing with `?t=` seeks the player (primed, not autoplaying) and scrolls it into view.
- **Quote card (non-blocking):** share fires immediately with the deep-link. In the background, a new `moment` template in `lib/share-templates/templates/` (episode artwork + quote text — or title + timestamp when no transcript) renders client-side → canvas capture → hash-addressed upload via `lib/share-templates/storage.ts` (same pipeline as admin share cards, cleaner visual). Failures are logged, never surfaced.
- **OG resolution:** the episode page emits per-`?t` og tags pointing at `GET /api/v2/episodes/[id]/moment-card?t=…` — a redirect route that 302s to the stored card when it exists, else the episode artwork. Deterministic hash (`lib/share-templates/hash.ts`) lets SSR compute the card URL without a DB table; scrapers that arrive before the upload get artwork, later re-scrapes get the card.

### 3. Notes on profiles

- Extend `pages/api/v2/episode-activity/[profileId].ts` to also return the profile's `episode_comments` (episode + podcast join for titles/slugs/artwork).
- `EpisodeActivitySections` gains a **Notes** section (alongside Favorite episodes + Reviews): comment text, episode, timestamp chip → links to `…?t=<comment timestamp>`; a share button per note reuses the moment-share target.

### 4. Profile shelf, richer

- Favorites section becomes a shelf: artwork-grid tiles, **Favorites / Watchlist** tabs, count badges, each tile linking to the episode page, ♥ togglable in place. Profile share (existing `useShare` profile target) is unchanged but now shows a real identity page.

## Testing

TDD per repo standard: mutation-hook optimistic/rollback tests; `?t=` parse + seek-priming unit tests; moment-card hash/URL builder tests; redirect-route handler test (card-exists vs fallback); activity-API section test; RTL render tests for `EpisodeFavoriteButton` mounts and the Notes section (pattern: `components/podcast/v3/__tests__/`).

## Rollout — 4 PRs to `develop`

1. **Favorites everywhere + shelf** (component, TanStack migration, profile tabs, analytics key).
2. **Moment deep-link** (`?t=` seek + og tags + redirect-route fallback to artwork; share popover, deep-link-only).
3. **Quote-card pipeline** (moment template, background render/upload, og upgrade).
4. **Notes on profile** (activity API + section).

Each PR is independently verifiable on :3100 (worktree recipe) and staging. Podcast-page reach depends on the Phase-1 linking PR (episode cards → episode pages) merging first.

## Risks & mitigations

- **OG scraper races the card upload** → artwork fallback via redirect route; card appears on re-scrape. Accepted.
- **No transcript for most episodes initially** → title+timestamp card variant; quote variant lights up as the worker processes episodes.
- **Client-side card render requires a browser session** → cards only exist for actually-shared moments; acceptable (no pre-generation).
- **Comment timestamps optional** → notes without a timestamp link to the episode top (no `?t=`).
