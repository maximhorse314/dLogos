# /podcasts/[slug]/episodes/[episodeSlug]

_Episode page — App Router rebuild_

## Architecture

**Status: Built; Architecture v2 (frame first, PR 9, 2026-10-10); one wave by the slugs (round 6,
perf/episode-data-path, 2026-10-21: "The bundle map", "Reveal order").** The page lives at
`/podcasts/[slug]/episodes/[episodeSlug]` (`app/(app)/podcasts/[slug]/episodes/[episodeSlug]/`);
the retired Pages route is parked under `legacy/pages-router/pages/**`. Every App Router link to an episode
(the podcast page's cards, the fan profile's shelves, the dashboard) lands here.

In use: a core flow. It is linked from every podcast page's episode cards, the fan profile's
episode shelves, the dashboard, `sitemap-episodes.xml` and every shared `?t=` moment link.
PostHog traffic was not pulled (the connector needed authorization this session).

Feature background (pipeline, catalog sync, engagement): [episodes.md](../features/episodes/architecture.md).

### Design pillars

1. **Frame first.** `page.tsx` is a synchronous frame (the page column, `<main>`, the hero's
   anchor, the grid). The nav, hero, section column and rail are regions
   (`_components/regions.tsx`), each its own `<Suspense>` with a skeleton of its final size
   (`_components/skeletons.tsx`), awaiting `params` inside it. No page-wide fallback.
2. **The gate is the show and the episode, by slugs.** One round trip in `services/episodes`
   (`getEpisodeGate`: `podcasts` by slug left-joined to `episodes` on `(podcast_id, slug)`),
   cached in the entity tier (a miss held seconds). `generateMetadata` calls `notFound()` on a
   miss. An episode the catalog has not synced yet gets one feed sync and a retry **only when the
   show's catalog is stale** (per request, never inside the cache); a stale catalog on a found
   episode is refreshed off the response through the episodes route's throttled trigger.
3. **A request-free model, cached sections, one wave.** The model is the slugs plus the cached gate
   (`loadEpisodePageModel`). Every read is keyed by the two slugs and resolves the show and the
   episode inside its own statement, so all of them start at once (`_lib/firstWave.ts`): the gate,
   the content statement (breakdown, ratings and reviews, discussion, campaign guest) and the onward
   one (follow-ups, more episodes), both content tier, so a saved URL carries every section's text. Counts and the rating chip (live) and everything about the viewer (saves,
   own rating, sign-in state, their thread, hearts) are holes. `?t=` / `?play=1` are read by
   the player island, `?description=1` by `PageEffects` (a URL flag).
4. **One player, many seek chips.** Every timestamp is a `data-seek` control; the ActionHost
   seeks the page's player store (`islands/player.ts`), and the waveform island registers the
   `<audio>`. Its marks stream in as server children, so it never remounts.
5. **Forms are islands, everything else is markup.** The composer, the rating form, Ask, the
   transcript and the share-moment button are the only client state. No inline admin tools, no
   client data library.

```mermaid
sequenceDiagram
    participant B as Browser
    participant Frame as page.tsx (static frame)
    participant Regions as nav / hero / sections / rail (cached)
    participant Holes as holes (counts, viewer)
    Frame-->>B: App Shell: frame + every region's skeleton
    Regions->>Regions: params → startPageReads: gate (entity) ‖ content ‖ onward (content) ‖ live (request render)
    Regions->>Regions: each region awaits only its own statement
    alt no such episode
        Regions-->>B: notFound() (a stale catalog first syncs its feed once)
    else gate failed
        Regions-->>B: the hero "couldn't load", the site's head (never a 404, never saved)
    else saved URL
        Regions-->>B: nav, hero, every section, rail in the saved HTML (hidden blocks)
        Holes-->>B: stats, rating chip, star, saves, rating form, Ask, the signed-in thread, hearts
    else first visit
        Regions-->>B: each region replaces its skeleton as its reads land
        Holes-->>B: per request
    end
```

### Section registry

Source of truth: `EPISODE_SECTION_REGISTRY` in `lib/episodes/sections.ts`, pinned by
`lib/episodes/__tests__/sections.registry.test.ts`. Episodes have no `page_config`, so order is
fixed and a section shows when it has content. The component map is `_lib/sectionRegistry.tsx`.

| Id (DOM, anchor, pill) | Nav | Shows when | Component |
|---|---|---|---|
| `overview` | Overview | always (pinned hero) | `EpisodeHero` (`app/_shared/sections/episode/`, `density="full"`) |
| `takeaways` | Takeaways | takeaway rows | `TakeawaysSection` |
| `fact-check` | Fact check | claim rows | `FactCheckSection` |
| `chapters` | Chapters | chapter rows | `ChaptersSection` |
| `transcript` | Transcript | `transcript_status = ready` | `Transcript` island |
| `ask` | Ask | `transcript_status = ready` | `AskSection` + `AskEpisode` island |
| `reviews` | Reviews | always | `ReviewsSection` |
| `discussion` | Discussion | always | `DiscussionSection` + `CommentComposer` island |
| `follow-ups` | — | top nominees exist | `FollowUpsSection` |
| `more-episodes` | — | other synced episodes | `MoreEpisodesSection` |

The column renders every section's boundary at once; a section that is often empty asks
(`hasContent`, from the same cached read it renders) inside its own boundary; an empty one leaves an
empty anchor: the column's CSS (`episode.module.css`) drops it and `PageEffects` hides its pill. The same CSS gives the first section with content no top rule.
The column's fallback is generated from the registry: every section of a transcript-ready
episode, each its own skeleton, fitted to the episode by a sub-500 B `<style>` (Working notes,
"Skeleton fit").

### Reads

| Read | Source | Critical? | Invalidation domain |
|---|---|---|---|
| Gate: show + episode | `services/episodes.getEpisodeGate` (one round trip) | critical | entity |
| Content statement: breakdown, ratings + reviews, discussion, campaign guest | `getEpisodePageContent` (by the slugs; `pageColumns.ts` builders) | deferred | content |
| Onward statement: follow-ups, more from this show | `getEpisodePageOnward` (by the slugs) | deferred | content |
| Catalog sync on a miss | `services/episodes.syncPodcastEpisodes` (feed fetch + upsert), only on a stale catalog | miss: critical | episodes |
| Stale catalog on a found episode | `services/episodes.refreshEpisodeCatalog` (the database-claimed trigger the podcast page shares; nothing while `app_configs.episode_catalog_sync_mode` is `off`), in `after()` | side effect | episodes |
| Stats strip, rating chip | `services/episodes.getEpisodeLive` (by the slugs: saves by kind, notes, rating average + count; one statement) | live | engagement |
| — its parts | the builders' runners by id (`getEpisodeRatings`, `getCampaignGuest`, `getEpisodeBreakdown`, `listEpisodeComments`, `listEpisodeFollowUps`, `listMoreEpisodes`; the podcast page's Featured Episode) | — | — |
| Viewer: saves, own rating, avatar, hearts on the show's latest 12, likes on the discussion's page, the thread as of now | `getEpisodeViewer` (by the slugs and the verified viewer: one statement) | per viewer | viewer |
| Transcript pages | the `loadTranscriptPage` Server Action (`readTranscriptPage`) from the **browser**, on first open | on demand | pipeline |
| Speaker / guest photos | `GET /api/v2/profiles/search` from the **browser** (as `useSpeakerAvatar`) | on demand | — |

### Caching (built, PR 9)

No tags, nothing invalidates (CLAUDE.md §3 rules 5, 6): every cached read lives in the saved page
and refreshes with its lifetime.

| Read | Tier | Lifetime |
|---|---|---|
| Gate (show + episode) | entity | `cacheLife("entity")` (a miss `MISS_LIFE`, a failed read `"seconds"`) |
| Content statement (breakdown, ratings + 20 reviews, campaign guest, comments: "3h ago" computed in the read); onward statement (follow-ups, more episodes) | content | `cacheLife("content")` (a failed read `"seconds"`, never saved in a page) |
| Saves, notes, rating average + count (hero stats strip, rating chip) | live | per request (`services/episodes.getEpisodeCounts`) |
| Viewer: saves, own rating, avatar, signed-in state, liked comments, carousel hearts, the signed-in thread (comments read now) | viewer | per request |

The route's App Shell is static (`export const ensureStatic = "shell"`, 2026-10-22): the root prefetch gets the saved page's page segment from the CDN, keyed by the target, never a per-source-page runtime render; the viewer holes still stream in the page's own response ([caching.md](../playbooks/caching.md) §7, "One shell kind"). The episode's shell was already static; the export keeps it so.

### v2 caller spec

| Field | Episode gate | Episode engagement |
|---|---|---|
| Today | `services/episodes.getEpisodeGate`: one round trip (Drizzle), cached 5 min | live counts: `getEpisodeCounts` (3 parallel statements); cached: ratings + reviews, comments + likes + commenter ratings |
| Subject | `(podcast_slug, episode_slug)` | `episode_id` |
| Fields rendered | podcast: id, slug, name, image_url; episode: id, guid, slug, title, description, ai_summary, date_published, duration_seconds, audio_url, image_url, transcript_status, campaign_guest_profile_id, categories, tags | counts; average + count; reviews (stars, review, author name); comments (content, timestamp, parent, likes, author name/username/slug/image, author rating) |
| v2 family | `get_episode_page_gate` (2a): one read keyed by the slug pair | an episode `_sections` member |
| Implied indexes | `episodes (podcast_id, slug)` unique: verify it exists | `episode_comments (episode_id, created_at DESC)`, `episode_comment_likes (comment_id)` — **verify with EXPLAIN first** |

Every read above is a `services/episodes` function run through `callService`
(`app/_shared/sections/episode/reads.ts`, `_lib/loaders.ts`; architecture revision P5, 2026-10-16).

### Audit: develop before round 6 (c5fd003dc, 2026-10-21)

Counted from the code's awaits and measured by `episodeWaves.pglite.ts` (demo episode, seeded
engagement; layouts + page + `generateMetadata`, uncached): **3 waves signed out (18 statements: 2, 13,
3), 6 signed in (26)**; on the pool of 10 the 13-statement second wave spilled (4 and 7 waves).

| Region | Awaits (develop) | Reveals at |
|---|---|---|
| Nav, hero, rail, entity fit, click host | params → gate | W1 |
| Hero parts: stats strip, rating chip | gate → live counts (3 statements, keyed by `episode.id`, started when the hero renders) | W2 |
| Hero parts: campaign line, player marks; rail share card | gate → guest by the gate's profile id; breakdown (3) + comments (W2) → likes + ratings (W3) | W2–W3 |
| Head (JSON-LD) | gate → ratings (2) + guest | W2 |
| Section column | gate → `hasContent` of breakdown, follow-ups (rank + count, then profiles: 2 waves) and more episodes, then every section | W3, one burst |
| Content fit | gate → all six cached reads | W3 |
| Viewer holes | gate → viewer state (3); the thread: comments → likes + ratings → the viewer's likes; hearts by the cards' ids | W2–W6 |
| `generateMetadata` | params + `searchParams` (listed `?t=` exception) → gate → og (only `?t=`); a failed gate threw (error page) | W1 |

| # | Await that gates | Rule broken | Fix (done) | Gain |
|---|---|---|---|---|
| 1 | the column awaits every usually-empty section's read | page.md §2, list rule | each section's boundary at once, its own read inside (`SectionBody`) | sections reveal with their own statement, not the slowest |
| 2 | every read after the gate keyed by `episode.id` / `podcast.id` | services.md §4 rule 1 | statements by the slugs (`episodePageKeys`: IdRef subqueries on the unique slug indexes) | −1 wave |
| 3 | 13 statements in one wave (pool 10) | services.md §4 rule 2a | folded by tier and key: content, onward, live (one each), viewer (one) | first wave 4 own statements |
| 4 | live counts start only when the hero renders | services.md §4 rule 2 | started on a request render (`inRequestRender()`), and by the side effects after `connection()` | live holes lose a wave |
| 5 | the signed-in thread and hearts chain 3 waves | services.md §4 rule 1 | one viewer statement (likes over the discussion's page, hearts over the show's latest 12, as subqueries) | signed in 6 → 2 waves |
| 6 | a failed gate throws (error page) | page.md §2 | `loadEpisodePage` returns `unavailable`: the hero says it couldn't load, the head is the site's, nothing saved | a DB blip is not an error page |
| 7 | a gate miss held `"seconds"` | caching.md §1 | `MISS_LIFE` | — |

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the gate statement alone in wave 1 (with the viewer's, signed in: the
nav's star and the hero's saves), every other read once it has settled (`inWave2` in `_lib/loaders.ts`;
the barrier is the cached gate statement, `loadEpisodeEntity`, never the lazy sync behind a miss). Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| Uncached first visit (`episodeWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves, signed out / in | 1 / 1 | 2 / 2 |
| the page's own statements per wave, signed out / in | [4] / [5] | [1, 3] / [2, 3] |

- **Wave 1:** the gate; signed in, the viewer's.
- **Wave 2:** content (the hero's campaign line, the head, the rail's share card, the sections down to
  the discussion), onward, live (request render only).
- **The hero completes on wave 1 alone** (`episodeReveal.pglite.ts`: nav, hero, section column and rail on
  the gate; every wave-2 statement sent as it answers).

### The bundle map: one statement per region group and tier, one wave per request (round 6, 2026-10-21)

Every read is ONE statement built from `services/episodes/pageColumns.ts` (one scalar JSON column +
mapper per read; the runners by id run one column each, so the podcast page's Featured Episode reads the
same rules) and keyed by the route's two slugs (`episodePageKeys`, `pageBundle.ts`). `startPageReads`
(`_lib/firstWave.ts`), called by `generateMetadata` and every region through `loadEpisodePage`, starts the
gate, content and onward statements, and the live one on a request render; the side effects start the
live one after `connection()`; the click host's viewer slot (the page's only one outside the gated
regions) starts the viewer's, beside the gate (2026-10-22). Parity with the reads before:
`episodeBundles.pglite.ts` against the frozen `_oracle/episodes.ts`, PGlite and the wire.

| Statement (tier) | Service | Regions | Parts |
|---|---|---|---|
| gate (entity) | `getEpisodeGate` | the 404, head, nav, hero, column, rail, entity fit, click host (inside its viewer slot), side effects | show + episode row |
| content (content) | `getEpisodePageContent` | head (JSON-LD, share guest), hero's campaign line and player marks, rail share card, takeaways, fact check, chapters, transcript (chapters), Ask (suggestions), reviews, discussion, content fit | breakdown (3 lists), ratings (count, average, 20 reviews), 100 comments (likes and author rating correlated), campaign guest |
| onward (content) | `getEpisodePageOnward` | follow-ups, more episodes, content fit | the show's top 4 nominees with their bios (the discovery ranking with `personBio`, one aggregate of the show's signatures, 2026-10-22), each follow-up's pledge offer's facts over the same ranking (a CTE, `pledgeOffersColumn`), the campaign guest's id, the show's latest 12 less this one (`idx_episodes_podcast_published_nulls_last`) |
| live (per request) | `getEpisodeLive` | stats strip, rating chip | saves by kind, notes, rating count + average |
| viewer (per request) | `getEpisodeViewer` | every viewer hole: star, hero saves, rate form, discussion, hearts | own saves, rating, avatar; favorites over the latest 12; likes over the discussion's page; the thread as of now |

```mermaid
flowchart LR
    slugs[podcast slug + episode slug] --> gate["gate (entity)"]
    slugs --> content["content: breakdown · ratings · comments · guest"]
    slugs --> onward["onward: follow-ups · more episodes"]
    slugs -- request render --> live["live: counts"]
    slugs -- click host's viewer slot + session --> viewer["viewer: state · hearts · likes · thread"]
```

| Uncached first visit (`episodeWaves.pglite.ts`) | develop | after |
|---|---|---|
| waves by the code's awaits, signed out / in | 3 / 6 | **1 / 1** (2026-10-22; 1 / 2 before: every viewer slot sat under the gate, so the viewer's statement started only after it) |
| statements, signed out / in (layouts included) | 18 / 26 | 5 / 6 |
| the page's own first wave (warm server, ≤ `KEEP_OPEN` 10) | 1 (+13 in the next) | 4 (5 signed in: the viewer's statement beside the gate) |

The viewer's statement paints the top of the page (the nav's star, the hero's saves), so it belongs in
the first wave under the wave rule being revised (at most two waves, the top first, the second reusing the
first's connections). The click host renders the same for every visitor; its slot's renderer keeps the
default (`"action-host": () => null`) and exists so the hole starts the statement.

### Reveal order: each region on its own statement (round 6, 2026-10-21)

`episodeReveal.pglite.ts` (signed in; round trips set apart: gate 500, content 1100, onward 1700, viewer
2300, live 2900 ms), complete at:

| Region | Awaits | Completes (ms) | Before (develop) |
|---|---|---|---|
| nav, hero, section column (every section's boundary), rail, entity fit, click host | the gate | 543 (gate 517) | same, the column after W3 |
| head, hero's campaign line, rail share card, takeaways … discussion, Ask's viewer hole | the content statement | 1150–1179 (content 1136) | W2–W3, the sections in one burst after follow-ups |
| follow-ups, more episodes, content fit | the onward statement | 1748 (onward 1740) | W3 |
| viewer holes (star, saves, rate, discussion, hearts) | the viewer's statement, never the counts | 2875 (viewer 2840) | W2–W6 |
| stats strip, rating chip | the live counts | 2950 (live 2948) | W2, after the hero |

Speed on Vercel (first visit, cold and warm, against production): measured at the end of round 6 by the
coordinator, across all pages.

Checks (2026-10-21): `episodeWaves.pglite.ts`, `episodeReveal.pglite.ts`, `episodeBundles.pglite.ts` (full
`test:pglite` 998/998); DEMO_MODE build (`◐`, the demo episode its saved page) + `DEMO_STRICT=1`
`next start`: `mocks/demo/verify/full-flow.mjs` 11/11, the episode page signed out and signed in at 1440
and 390 (every region and section, the empty "More from" anchor with its pill hidden, no section
failed, the nav star toggles and back; the only failed request is `/_vercel/insights/script.js`,
absent off Vercel), `check:skeletons` 0 mismatches and CLS 0 signed out and signed in. On a saved page
a request reads only the live counts (the gate, content and onward come from the saved page's cache).

### Writes and dialogs

`_components/islands/ActionHost.tsx` on the shared `useDelegatedClicks`, plus the page's own
`data-seek`. Form islands open a dialog through `islands/hostBridge.ts`. Every write is a Server
Action on `guard` (the identity cookie's viewer) → `callService` (`services/episodes`) → `effects`
(message, capture, side effects in `after()`), then `router.refresh()`. A signed-out viewer gets
`error: "sign_in"`, which opens the sign-in dialog in that control's words.

| Control | Hook | Target / event |
|---|---|---|
| Nav star, hero Favorite / Listen later | `action("episode-save")` | the shared `setEpisodeSave` (`app/_shared/episodes/actions.ts`: `saveEpisode` / `unsaveEpisode`); `episode_v1:save_toggled` (`surface: episode_hero`); signed out → sign-in |
| Carousel heart | `action("episode-save")` | same, `surface: episode_card` |
| Comment heart | `action("comment-like")` | `setCommentLike` (`likeComment` / `unlikeComment`); `episode_v1:comment_liked`; signed out → sign-in |
| Comment Report | `dialog("report-comment")` | `ReportCommentDialog` → `reportComment` (moderation Slack ping in `after()`, new reports only); `episode_v1:comment_reported` |
| Comment Post / Reply | `CommentComposer` island | `postComment` (the reply notification runs in `after()`, `notifyCommentReply`); `episode_v1:comment_posted` |
| Rate / Update rating | `RateEpisodeForm` island | `rateEpisode`; `episode_v1:rating_submitted` |
| Ask | `AskEpisode` island | `askEpisode` (DeepSeek on the server); `episode_v1:ask_submitted` on submit |
| Transcript open | `Transcript` island | `episode_v1:transcript_expanded` once |
| Share episode (nav) | `dialog("share")` | `V3ShareModal`, episode context |
| Share this episode / rating / takeaway | `share(platform)` | `useShare` chokepoint (`share_v1:content_share`) |
| Share this moment | `ShareMoment` island (popover lazy) | `useShare` (`contentType: clip`); the moment card is the registry's `episode.moment`, drawn on the server |
| Nominate (follow-ups), Suggest someone else | links | `/nominate` quick / nominate entries, returning here; a follow-up's Nominate links the step the flow opens (each follow-up's pledge offer, read in the onward statement: `pledgeOffersColumn` over its ranking) |
| Every timestamp chip, waveform marker | `data-seek` | the player store |

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `EpisodeHero` + `EpisodeStatsStrip` | `app/_shared/sections/episode/EpisodeHero.tsx` (shared with the podcast page's featured episode) | server; stats, rating chip, campaign line, save buttons and player marks stream; description toggles are CSS; `density` full / compact (compact: one-line title, no summary — the podcast page shows it as a `BreakdownGlance` card), `episodeHref` adds View the episode page; `?description=1` (`descriptionOpen`) starts the description expanded, anchored `#description` |
| `EpisodeWaveformPlayer` | `app/_shared/sections/episode/islands/WaveformPlayer.tsx` | player store instead of context; `?t=` from the server; `?play=1` plays on arrival, then drops the param; ticks and markers are streamed server children positioned by `--at` / `--duration` |
| `playerContext` | `app/_shared/sections/episode/islands/player.ts` | module store, same API; `seekClick` is every page ActionHost's `data-seek` handler |
| `EpisodeBreakdownSections`, `EpisodeFactChecksSection` | `sections/Breakdown.tsx` | server; seek and share are delegated |
| `EpisodeTranscriptSection` | `islands/Transcript.tsx` | plain fetch + state (no TanStack) |
| `AskEpisodeSection` | `sections/Conversation.tsx` + `islands/AskEpisode.tsx` | Server Action |
| `EpisodeReviewsSection`, `EpisodeCommentsSection` | `sections/Conversation.tsx`, `islands/CommentComposer.tsx`, `dialogs/ReportCommentDialog.tsx` | thread server-rendered; composer island; report as a dialog |
| `EpisodeRightRail` / `EpisodeMobileRail` / `RateThisEpisode` | `_components/Rail.tsx`, `islands/RateEpisodeForm.tsx` | rendered once; Server Action |
| `ShareMomentButton` | `app/_shared/sections/episode/islands/ShareMoment.tsx` + `MomentPopover.tsx` | popover loads on first open; `look` pill / icon |
| `EpisodeFollowUpsSection`, `MoreEpisodesCarousel` | `sections/Onward.tsx` | server; flow links; scroll-snap carousel |
| `EpisodeSectionHeader` | `_components/sectionHeader.tsx` | CSS checkbox collapse |

### Admin tools removed

The "Generate breakdown" card (admin-only; now `requestEpisodeBreakdownAction` in the hub). Hub gap:
recorded in [admin-hub.md](../features/admin-hub/architecture.md) and
[app-router-finalization.md F3](../archive/2026-10-app-router-docs/app-router-finalization.md#f3-admin-hub-entry-point). For the
podcast's **featured** episode it is back in the Admin Hub: the podcast Manage page's Featured
Episode section has a Generate breakdown button per pick, and Featured Episode — Breakdown edits
the summary, takeaways, chapters and claims ([episodes.md](../features/episodes/architecture.md#featured-episode)).

### Deviations from the Pages route

- **Artwork** (the hero, the share rail and the "More from" cards) is the shared `ShowArtwork`
  (2026-10-15): with no usable episode or show artwork, or a 404, it shows the show's initials (the
  original showed the episode title's first two characters, and the rail drew nothing).
- **Discussion works.** The Pages route's `GET /comments` failed on staging (PGRST201: the likes
  and reports tables add more comments ↔ profiles paths), so its Discussion showed "0 comments". The
  App Router read names the FK (`profiles!episode_comments_profile_id_fkey`); so, since 2026-10-14, do
  the reply notification and the report. That GET had only the retired page as caller and is
  retired to `legacy/pages-router/api/v2/episodes/[id]/comments.ts`; the POST and the other
  `/api/v2/episodes/**` routes followed to `legacy/app-router/api/` on 2026-10-16 (Server Actions over
  `services/episodes`).
- **After-response side effects are kept alive**: the reply notification and the report's
  moderation Slack ping run in the action's `effects` through `after()` (2026-10-16; before, the
  routes' `runInBackground`); Pages fired them with a bare `void`, which a frozen function could cut off.
- **Stale catalog** refreshes after the response (`refreshEpisodeCatalog`, in process); the Pages route
  blocks on it. An unknown episode syncs the feed only when the catalog is stale (Pages: always).
- **`?t=` moments** start the player there; the head titles the moment and its og:image is the
  moment card (`loadOgImage` → `episode.moment`, drawn on its first crawl; the artwork until then). The
  chain's page facts (`resolvePage` episode: the show, the episode and the CTA config) are one statement
  (`episodeFactsColumns`, 2026-10-22; three one after another before). `?description=1` opens the description through `PageEffects`.
- **One height per card** (2026-10-14, for the skeleton fit): a takeaway card is 228 px (the quote
  clamps at six lines), a fact card 243 px (claim three lines, explanation four; the full text is the
  `title`), Ask's suggestions one per row and one line each, a comment's name row one line (the
  handle truncates), a more-episodes title always two lines' height. Pages lets each grow.
- **Signed in**, the discussion is read live (their own comment and hearts show at once); the
  saved page's thread is up to 5 minutes old.
- **The rail renders once** (placed above the sections below `lg` by CSS order). Pages renders
  it twice.
- **Comment author links** go to the slug-addressed fan profile; Pages links by username.
- **Comment report** is a small dialog, not an inline form; there is no session "Reported"
  label (the route's message is toasted).
- **Likes, saves and ratings are not optimistic**: the control shows pending until the refresh.
- **A takeaway's native-share button** shows on touch devices (`hover: none`); Pages checks
  `navigator.share`.
- **Follow-up Nominate** opens the nominate flow page, not the engage modal.
- **The carousel** steps by most of its width and has no loop, as the other App Router carousels.
- **The admin Generate card** is gone (Admin Hub).
- Every share, the nav share sheet included, uses the canonical URL.
- **Round 6 (2026-10-21):** a "More from" card's heart is filled when the viewer favorited that
  episode among the show's latest 12 as of the request (one viewer statement; the cards are the saved
  page's list, so a card that left the latest 12 inside its 5 minutes shows unfilled until a refresh).
  A failed viewer read keeps every viewer spot's signed-out default (the cached thread included; before,
  the thread showed empty). A failed gate shows "This episode couldn't load." in the hero and the site's
  head instead of the error page.

### Verification (migration §17), 2026-09-25 (before Architecture v2)

Local `next start` against staging. Records: JRE "#2521 - Aravind Srinivas" (every section),
"That Corner Talks Too Much" ep. 1 (comments, reviews), All-In "Jared Isaacman" (no transcript).

| Check | Result |
|---|---|
| Screenshots 390 / 768 / 1440 signed out, 1440 signed in | At parity; differences are listed above |
| Sections present | JRE: all 10 anchors; no-transcript episode: no Transcript / Ask anchors or pills |
| Interactions | `?t=90` starts at 90 s and titles the moment; a chapter chip seeks; the transcript loads 500 segments; signed-out Favorite opens sign-in; nav share opens the modal; signed-in Favorite → Favorited → Favorite (test account); Report opens its dialog (not submitted) |
| Deep link | `#discussion` lands under the pinned bars |
| 404 | unknown podcast: HTTP 404 in 0.55 s; unknown episode: HTTP 404 after the feed sync (10.8 s on JRE, the Pages route's behaviour) |
| Headers | `private, no-store, must-revalidate`; `X-Robots-Tag: noindex, nofollow` |
| Crawler | **Blocked on F1** like every App Router page: 14 `B:` templates for Googlebot; `<title>` is in `<head>` |
| Pages tree | no change under `pages/` or `components/` |
| Types / build / tests / lint | clean / green (CSS coverage: 0 dropped) / registry, routes and demo coverage suites pass / no new warnings |

### Measurements (2026-09-25, before Architecture v2; local `next start` → staging, JRE Aravind Srinivas, 1440)

| | Pages | App Router |
|---|---|---|
| TTFB | 2.8 s | 0.55–0.73 s |
| JS on load (encoded) | 1,928 KB in 118 scripts | **340 KB** in 23 scripts |
| CSS on load | 113 KB | 62 KB |
| Document (gzip) | 21 KB | 71 KB (every section's first page in the HTML) |
| LCP (headless) | 3.0 s | **0.9 s** |

### Strengths & weaknesses

- **Strength:** nothing above the fold waits on anything but the gate; the player never
  remounts, because its marks stream in as server children.
- **Strength:** one read serves many surfaces (the breakdown feeds three sections, the ticks and
  the Ask chips; comments feed the thread and the markers).
- **Weakness:** an unknown episode on a stale catalog still waits for a whole feed sync (10 s on
  a big feed) before its 404; on a fresh catalog it is a 404 at once.
- **Strength (2026-10-16):** every read and write is one `services/episodes` function run in process
  through `callService`; the actions' limits key the fan's own IP, never the server's.
- **Strength:** a posted comment and a submitted rating show at once (`useOptimistic`), and a failed
  envelope takes them back with the action's message.

### Trade-offs, feedback & improvements

- Seek-by-attribute costs nothing per chip, but a chip only works once the ActionHost has
  hydrated (the Pages route's chips wait for the whole page to hydrate instead).
- The follow-ups part ranked the show's nominees twice inside the onward statement (the ranked rows,
  then their bios over the same ranking) until 2026-10-22: the ranking now carries the bio off the
  profile row it already joins (`RankNominationsQuery.personBio`), so one aggregate, byte-identical
  (`episodeBundles.pglite.ts`, both drivers; a test pins the one aggregate).
- Lesson: a PostgREST embed that worked yesterday can break when a later migration adds a
  second path between the same tables (a junction table counts). Name the FK in new embeds
  (migration §18).

## Working notes

### The viewer's own state: server viewer holes (PR 12)

- Viewer slots rendered on the server by `episodeViewerHoles` (`_lib/viewerHoles.tsx`): `star`,
  `episode-saves:<id>` (hero), `rate` (the form with `isSignedIn` and the viewer's own rating),
  `ask` (`isSignedIn`; the form stays visible, it looks the same), `discussion` (their thread,
  hearts and avatar, the composer with `isSignedIn`; the cached thread is invisible while it
  streams), `heart:<id>` per "more episodes" card. Writes call `refreshPage(router)`, which
  re-renders the holes.

**Architecture v2 (PR 9, 2026-10-10).** The nomination pilot's final recipe (frame first)
applied to this page, as on the podcast and profile pages.

- **The gate is a Drizzle service** (`services/episodes/gate.ts`, `getEpisodeGate`): `podcasts`
  by slug left-joined to `episodes` on `(podcast_id, slug)`, one round trip, cached in the
  entity tier (a miss or a failed read held seconds). `generateMetadata` calls `notFound()` on a miss;
  `generateStaticParams` returns `SAVED_PAGES.episode.params`: the newest episode of the most-voted
  show that has one, picked at build (caching playbook §4).
- **The lazy catalog moved out of the cache.** A known show without the episode is read again
  uncached (`connection()` first) and its feed is synced once only when the catalog is stale
  (6 h); a fresh catalog's miss is a 404 at once. The stale-catalog refresh on a found episode
  is `SideEffectsRegion`: `services/episodes.refreshEpisodeCatalog` in `after()`, the podcast
  page's trigger, claimed once across instances in the database (2026-10-15; it was a `getOwnApi`
  hop to the route; the database claim 2026-10-29). Paused by `app_configs.episode_catalog_sync_mode`
  (`off` since 2026-10-30; `deploy.md`, "The episode catalog sync's switch").
- **Frame first.** `page.tsx` is synchronous. Nav, hero, section column and rail are regions
  (`_components/regions.tsx`); skeletons in `_components/skeletons.tsx`, the column's generated
  from the registry (every section of a transcript-ready episode). The old gate-first page
  awaited the gate, the cookies and the query string above every boundary.
- **Request-free model** (`loadEpisodePageModel(slug, episodeSlug)`: the cached gate, the
  registry, `SITE_URL`). `?t=` / `?play=1` are read by `WaveformPlayer` (`fromUrl`);
  `?description=1` is a `PageEffects` URL flag (`OpenFlag` in the hero). `generateMetadata`
  reads `?t=` for the moment's title and card (the detail page's allowed metadata read).
- **Holes** (`_lib/liveModel.ts`, `connection()` first): the counts and rating
  (`services/episodes.getEpisodeCounts`), the viewer's saves, own rating, Ask's sign-in state,
  carousel hearts, and the signed-in thread (`ViewerDiscussion`: comments read now, their
  hearts and avatar; it hides the cached thread with a `<style>`, no output for anyone else).
- **Comments are dated in the read** (`EpisodeCommentRow.ago`): a cached region cannot read the
  clock. Shared reads gained `loadFollowUpsCached` / `loadMoreEpisodesCached`; the hero's data
  type is `EpisodeHeroData` (each page picks each read's tier); `data.ts` is gone.

| Region | Tier | Boundary (fallback) |
|---|---|---|
| Frame: page column, `<main>`, the hero's anchor, the grid | static | none |
| Nav: back to the show, pills, share | entity, cached | `nav` (bar + pill bones) |
| Nav star; hero Favorite / Listen later | viewer slots | the unsaved control |
| Hero: artwork, show, title, meta, chips, player, summary, description, campaign line, player marks | entity + content, cached | `hero` |
| Hero stats strip, rating chip | live holes | stat / chip bones |
| Section column (order, `hasContent`) | content, cached | every section a rich episode renders |
| takeaways, fact-check, chapters, transcript, ask, reviews, discussion, follow-ups, more-episodes | content, cached | each section's skeleton |
| Ask's sign-in state; carousel hearts | the shell's viewer; viewer slots | the signed-out control |
| Signed-in discussion | viewer slot (view swap) | the cached thread stays until it lands |
| Rail: rating form | viewer slot | the unrated form |
| Rail: share card | content, cached | `rail` (rating + share card bones) |
| JSON-LD, share-sheet guest name, click host | cached | none (no output) |
| Stale-catalog refresh | per request (`connection()`) | none (no output) |

Measured (`next start`, staging data via the Supabase fallback, signed out; before = the
gate-first page, rendered per request):

| | Before | After |
|---|---|---|
| `next build` | `◐` with `instant = false` and no `generateStaticParams`: every URL rendered per request | `◐`; the saved page prerendered; no "fetch() rejects" for this route at build or at runtime, 0 `[episode] … failed` lines |
| Aravind (saved), first byte / whole document: browser / Googlebot / GPTBot | 41–304 / 16–20 / 566–572 ms; 1.1–1.4 s | 40–78 / 5–20 / 66–323 ms; 0.35–0.62 s |
| Aravind, document | 1.54 MB raw, rendered per request | 1.87 MB raw, 205 KB gzip, from the saved page (the App Shell carries every region's skeleton) |
| Aravind, `<title>` | in `<head>` at 5 KB (the gate was awaited first) | in `<head>` at 5 KB |
| Aravind, h1 / Key takeaways / More from, bytes into the HTML (browser) | 41 KB in place / 1172 / 1227–1320 KB hidden | 89 / 179 / 283 KB hidden blocks |
| Same for GPTBot | 41 / 671 / 840 KB | 82 / 168 / 272 KB |
| Unsaved (JRE #2560 Grusch): first visit / after ~12 s | n/a (always per request) | h1 at 691 KB (App Shell, streamed) / at 89 KB, `<title>` at 5 KB, 4–8 ms first byte |
| `…/episodes/nope-000000`: Twitterbot / GPTBot / browser | 404 / 404 / 200 + noindex, 9.8–11.2 s (a feed sync every time) | 404 / 404 / 200 + noindex, 1.0–1.1 s (fresh catalog: no sync) |
| check:skeletons, Aravind 1440 / 390 | no markers | nav, hero, every section, rail within 3 px; CLS (4× CPU, Fast 3G) 0 / 0.0001 |
| check:skeletons, That Corner ep. 1 (sparse, unsaved) 1440 / 390 | no markers | nav exact; hero 103 / 240 px shorter; no fact check or follow-ups, so the column collapses below the fold; CLS 0.0202 / 0.0002 |
| Held-reveal vs final full page, Aravind 1440 / 390 | n/a | 7,074 / 9,963 px vs 7,072 / 9,962 px; every skeleton filled with bones, none missing |
| Tap from the podcast page to an episode, server held 3 s, 1440 / 390 | n/a | bar at 144 / 148 ms, empty page at 140 / 148 ms (scrolled to top, footer below the fold), commit at 3.08 / 3.11 s (the empty page is gone since 2026-10-15: the old page stays until commit, caching.md §7) |
| DEMO_MODE build + start | the page read the demo store (the demo episode was not in PGlite: its fixture broke a check constraint) | `◐`; the demo episode (JRE, Carmack) 200 with its breakdown on PGlite (1.8 s first visit, 0.19 s saved); an unknown episode 404 |

### Skeleton fit: each episode's own skeletons (2026-10-14, text lines 2026-10-21)

The pattern is the podcast page's (page playbook §5, `app/_shared/lib/skeletonFit.ts`); the episode's
values are `_lib/skeletonFit.ts`. Sections keep a fixed order, so the fit hides, leads and sizes:

- **`SkeletonFitEntityRegion`** (the cached gate): the transcript sections (`--sk-d-transcript`,
  `--sk-d-ask`), the hero's title lines on a phone and from 640 px (`--sk-ttl-m/-d`), chips
  (`--sk-d-chips`), an episode without audio (`--sk-na: 1`: the player is its 46 px note and the
  actions lose Share a moment, one row on a phone) and the summary block with its margin
  (`--sk-sum-m/-d` px: the AI summary's lines, or the description's lines, three and More past 260
  characters, or nothing).
- **`SkeletonFitContentRegion`** (the sections' cached reads): the sections with nothing to render,
  the first one shown (`--sk-l-<id>`: no top rule, the tighter top, as `episode.module.css` gives
  it), each sized section's height (`--sk-<key>-m/-d`, `HEIGHT_KEY`: takeaways and fact check from
  their counts, chapters from their rows, Ask from its suggestions, reviews and the discussion from
  their lines, follow-ups from the nominees) and the campaign line (two lines on a phone and from
  `lg`, one between).

**Text lines** come from `lineCount` (`app/_shared/lib/textFit.ts`) at each box's real width and font,
never characters per line. Read from the components at 390 / 1440 px, signed out and in (the shell's
sidebar leaves the `max-w-6xl` frame its full width at 1440):

| Box | Font | Width, 390 / 1440 px | Line |
|---|---|---|---|
| Hero title (`EpisodeHero` h1) | author 700, 30 / 48 px | 358 / 776 | 37.5 / 48 px |
| AI summary | sans 400, 14 px | 358 / 776 | 22.75 px |
| Description (no AI summary) | sans 400, 16 px | 358 / 776 | 24 px |
| Chapter title (`ChapterList`) | sans 400, 14 px | column − 8 − timestamp (14 + 6.6 px a mono character) − 12 | 20 px (a row: 16 + max(22, lines × 20)) |
| Review text | sans 400, 14 px | column − 42 (316 / 678) | 22.75 px |
| Comment text (`whitespace-pre-wrap`: line breaks kept) | sans 400, 14 px | column − 52 (306 / 668); a reply 61 px less (245 / 607) | 22.75 px |

The section column is 358 / 720 px. The other paragraphs are `white-space: normal`, so their line
breaks count as spaces. Checked in Chromium on the demo build: 400 sample strings (10 titles, 15
paragraphs) in each box above at both widths, signed out and in: **0** line counts differ from
`lineCount` (`scratchpad/pages/episode-fit/measure.mjs` + `compare.ts`, not in the repo).

Each `<style>` stays under 500 B, pinned by `_lib/__tests__/skeletonFit.test.ts` on the busiest
episode (content 275 B: two 180-word reviews and a 200-word thread with its reply; entity 162 B: every
hero variable), which also checks the formulas give the reference episode's measured heights and
that lines follow each box's width (a reply wraps sooner than its thread, a chapter wraps beside its
timestamp on a phone only). Cards and chips were made one height so counts size them (Deviations).

| `check:skeletons`, `next start`, staging, 1440 / 390 | Before | After |
|---|---|---|
| Aravind (rich, saved), signed out / in | within 3 px / not measured | every region within 4 px; CLS 0 / 0 and 0.0003 / 0 |
| That Corner ep. 1 (two takeaways, no fact check or follow-ups), signed out / in | hero 103 / 240 px short, fact check and follow-ups "gone", the rest up to 2,668 / 4,252 px off | within 4 px; CLS 0.0005 / 0 and 0.0009 / 0 |
| JRE #2557 Yakov Smirnoff (no transcript, no breakdown, no ratings or comments), signed out / in | 24 failures: takeaways, fact check, chapters, transcript, Ask "gone", reviews and discussion 73–410 px short, the rest up to 5,304 px off; CLS 0.0215 / 0 | within 4 px; CLS 0.0011 / 0 and 0.0014 / 0 |

Text lines by `textFit` (2026-10-21), demo build (`next start`), 1440 / 390. The three staging
references above are **unmeasured** since this change (no preview runs in round 6, Tech debt).

| `check:skeletons` | Before (line guesses) | After |
|---|---|---|
| Demo `john-carmack-on-agi` (no audio, AI summary, campaign guest), signed out | 22 failures: the hero 41 / 43 px too tall (the player and actions sized for audio, the campaign line one line on a phone, the summary a line short on a phone), everything below shifted; CLS 0.0067 / 0 | 0 failures, every region within 2 px; CLS 0 / 0 |
| Same, signed in (`--cookie`, a demo fan) | 22 failures, as above; CLS 0.0076 / 0 | 0 failures; CLS 0.0003 (the shell's `SiteTopBar`, not the page) / 0 |
| A temporary long-text episode (not committed: three-line title, clamped description, chips, audio, long chapters, five comments with replies and line breaks, a six-line review), signed out and in | — | hero, chapters, discussion within 4 px; a review 23 px tall on a phone (a line that overruns by 0.4 px: `textFit` ignores kerning); follow-ups 19 px short (a nominee's pitch wraps; cards are JRE's height, Tech debt) |

**Signed-in walk** (2026-10-14, a seeded staging fan, identity cookie + hint; 1440 and 390, light and
dark; screenshots in the session's `episode-signed-in/`): the nav star and the hero's Favorite /
Listen later toggle and back, the rating form submits ("Thanks — your rating is in."), Ask answers
with four timestamp chips, a comment posts and shows at once, a comment heart and a carousel heart
toggle and back; every toggled row was deleted after. **Found and fixed:** the page's actions (save,
like, rate, comment, report, Ask) reached our own API as the cookie's address only (`callOwnApi`'s
token; the route matched `profiles.email` exactly): the token now carries the verified profile id and
`getAllAuthUserProfileId` resolves it first. The nav star's label said "Favorite" in both states (now
"Favorite / Unfavorite episode" and `aria-pressed`). The signed-in composer's 40 px avatar made the
discussion 14 px taller than its skeleton (now the placeholder's 32 px box). Seen: a save or a heart
shows no toast (the control's state is the feedback, as before).

**Report and reply walk** (2026-10-15, `next start` on staging, the seeded `test@dlogos.xyz` fan
through a locally minted identity cookie; no Supabase session needed: the actions reach the routes
with `callOwnApi`'s token, which names the cookie's profile): a reply to a staff test comment posts
and shows at once; the parent author's `EPISODE_COMMENT_REPLY` notification row is written (after
the response, no PGRST201 in the server log); reporting the reply toasts the route's own "Thanks —
our team will review this comment." (Slack webhook unset locally, so the ping logs its skip). The
page offers no delete, so the rows stay: reply `3620479d-dbae-427a-befc-c97027d71c88`, report
`77f62746-79f4-4da1-836d-768a02b904e6`, notification `264`.

**Preview** (`48e927f39`, `dlogos-qnwkhn2bu`): Aravind PRERENDER → HIT → HIT (1.98 MB); Yakov
Smirnoff MISS (first byte 7.7 s) → HIT (0.52–0.84 s); every response `public, max-age=0,
must-revalidate`. `?t=90` and `?t=1h2m3s` for Twitterbot: "#2521 - Aravind Srinivas — moment at
1:30 | dLogos" (and 1:02:03) with `og:image` the episode's `moment-card?t=90` (`?t=3723`). After the
share-image merge (`a5560eadf`), locally: the title still names the moment, and `og:image` is the
episode's artwork until the registry's `episode.moment` card is drawn (it was not, 20 s after two
crawls on `next start`); followed up with the share-image work, not here.

### The transcript on a Server Action (PR 16)

The transcript's pages are `loadTranscriptPage` (`_lib/actions.ts` over `services/episodes` `readTranscriptPage`).

## Tech debt

### [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#podcast-episode-and-event-pages). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][bug] Episode page, found during the App Router port (2026-09-25)

Found while porting the episode page to the App Router (docs/routes/episode.md). The
Pages route and its API routes still have all of these:

- An unknown episode slug on a show whose catalog is stale (6 h) still syncs the whole feed
  inside the request before its 404 (10.8 s on JRE; a fresh catalog 404s at once since PR 9).
  Fix: 404 first and sync with `after()`.
- ~~The App Router episode page's writes call the routes over HTTP (`callOwnApi`).~~ Fixed
  2026-10-16: Server Actions over `services/episodes`, limits on the fan's IP. (The viewer is resolved by the
  identity cookie's profile id since 2026-10-14, no longer by the address.)

### [S3][cleanup] Profile episode activity not in the unified activity feed (2026-07-02)

- [ ] **Fold episode comments / ratings / saves into `get_user_activity_feed`.** The
  profile page renders a user's episode comments (`episode_comments`), ratings, and
  favorites/watchlist via the separate `/api/v2/episode-activity/[profileId]` endpoint
  (`components/profile/EpisodeActivitySections.tsx`), which still uses legacy **SWR**
  (with the four anti-stale options). These episode-activity item types are **not** part
  of the unified `get_user_activity_feed` RPC that backs the rest of the profile feed, so
  the profile makes a second fetch and renders them in bespoke sections. When the feed is
  next touched, fold these item types into `get_user_activity_feed` and migrate the
  component to **TanStack Query** (per the data-fetching SOP), retiring the separate
  endpoint + SWR call.

### [S3][cleanup] Episode pages — linking rollout leftovers (2026-07-01)

- **V3 episode card mapper polish** (`components/podcast/v3/v3DataMappers.ts`):
  `parseGuestFromTitle` renders "with #1116" when a title's trailing dash segment is just
  the episode number, and `date` passes the raw ISO string through unformatted. Both are
  cosmetic; fold into the episode page/card redesign.
- **Episode discoverability default**: `latest_episodes` stays `visible: false` in
  `DEFAULT_V3_SECTIONS` (deliberate — sections are admin opt-in), so episode pages are only
  reachable on podcasts whose admins enabled the section. Revisit the default and/or add an
  episodes index page (`/podcasts/[slug]/episodes`) + the commented-out "View all" button in
  `V3LatestEpisodes.tsx` once the redesign lands.
- ~~**No `docs/features/episodes/architecture.md`**~~ — resolved 2026-07-01: doc written and
  registered in the index (covers pages, pipeline, sync, and the planned engagement loop).
- ~~**Episode-page nav share hand-rolls the X intent**~~ — resolved 2026-07-01: the nav
  share now opens `V3ShareModal` (episode context), whose platform buttons all route
  through `useShare`.
- **V3 types split across prototype and app** — `v3DataMappers.ts` imports most V3 types
  from `@/prototypes/v3-dwarkesh/components/types` while the live components use
  `components/podcast/v3/types.ts`; `V3Episode` existed in BOTH (the prototype copy
  lacks `slug`/`dbId`, which surfaced as phantom TS2339s). V3Episode now resolves to the
  app copy; migrate the remaining prototype-imported types into the app file and delete
  the prototype duplicates (single canonical source rule).
- **Moment cards don't quote the transcript yet** — the rendered og card is artwork +
  title + timestamp. The spec's transcript-quote variant needs a public segments-at-t
  endpoint (segments exist in `episode_transcript_segments` but have no client API).
  Add when the worker has processed enough episodes to matter.

### [S4][ux] What the skeleton fit still estimates (2026-10-21)

What: text lines are counted with `textFit` (Working notes, "Skeleton fit"; the characters-per-line
guesses are gone), but: `sans` is the measuring machine's Segoe UI, so on another system a line can be
off, and kerning is ignored (a line within ~0.5 px of its box can wrap in the fit and not in the
browser: 22.75 px); 640–1023 px is not measured (the `d` values are 1440's widths); the campaign line is two lines on
a phone because `FitContent` carries no guest name (a name under ~85 px fits beside the 260 px prefix:
16.5 px too tall); a show's follow-up cards are JRE's height; a thread past 12 rows outgrows the
discussion's bones. The 2026-10-21 change was checked on the demo build only: Aravind, That Corner
ep. 1 and Yakov Smirnoff are unmeasured since. Fix: pass the guest's name to the content fit; check
the three on a preview. Files: `_lib/skeletonFit.ts`, `_components/skeletons.tsx`, `_components/regions.tsx`.

### [S4][perf] A signed-in viewer gets the discussion twice (2026-10-10)

What: the cached thread and `ViewerDiscussion`'s live one are both sent (≤ 100 comments each).
Fix: an island that overlays the viewer's hearts and new comments on the cached thread. Files:
`_components/sections/Conversation.tsx`.
