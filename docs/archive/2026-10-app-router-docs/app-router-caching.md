> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# App Router caching — Cache Components, tags, and invalidation on write

**Status: Planned.** Nothing here is built. The nomination page (`/podcasts/…`) is the
first target; every App Router page after it follows the same model. Companion docs:
[app-router-migration.md](app-router-migration.md) (how a page is migrated) and
[page-rpc-redesign.md](page-rpc-redesign.md) (the v2 RPC contract this caching leans on).

**Open decisions**, to be settled before build:
1. Data-first caching (recommended, §3) vs component-first.
2. Is 10–30 s of vote-count staleness acceptable during a spike, given the voter always
   sees their own vote (§5)?
3. Activity ticker: `revalidate` 5 min / `expire` 1 h (recommended) vs a flat 1 h.
4. DB-trigger invalidation (a migration) vs hand-calling the revalidate route from each
   write path (§4).

---

## 1. Design pillars

1. **Cache by default, invalidate on write.** Every read that is not viewer-scoped is
   cached with a tag and a lifetime. Writes invalidate tags; lifetimes are the backstop.
2. **A missed invalidation costs freshness, never correctness.** Every entry has a
   `cacheLife`, so a dropped webhook, an undeployed trigger or a writer we forgot is stale
   for at most that long.
3. **Viewer-scoped data is never cached.** Identity (`viewer`, favorite, `has_voted`) is a
   small per-request read layered over the shared cached data (§3c).
4. **One invalidation chokepoint every writer passes through** — the database, not the
   N API routes, workers and webhooks that write (§4). Same principle as CLAUDE.md's
   "capture at a chokepoint".
5. **Throttle vote-driven invalidation.** At most one invalidation per nomination per
   ~10 s. Invalidating on every write is what collapses under a spike (§5).
6. **One tag registry.** Tag names are built by one module, never inline strings.

## 2. Key considerations (platform facts that shape everything)

- **Plain `"use cache"` barely helps a request-time page on Vercel.** Its default handler
  is an in-memory LRU per instance; the Next docs: on serverless, "cache entries typically
  don't persist across requests." It is built for the prerendered static shell. This page
  reads cookies, `Host` and the User-Agent, and has open-ended slugs, so every entry is
  filled at request time. **Runtime entries must be `"use cache: remote"`** (Vercel Runtime
  Cache: a regional KV shared by all instances, LRU, ≤128 tags per item, invalidation
  propagated to all regions in ~300 ms). It is billed per read and write: price it
  before rollout.
- **`cacheComponents` is app-wide.** Enabling it: route segments exporting `dynamic` /
  `revalidate` become build errors (nomination + nominate pages export them today);
  uncached request data read outside `<Suspense>` fails the build, which hits
  `app/(app)/layout.tsx` (it awaits `cookies()`/`headers()` for the chrome);
  `unstable_cache` is superseded (`SiteFooter`, `loadRecentVotes`). The Pages Router is
  unaffected. This reverses app-router-migration.md §1a's "a page migration must not enable
  it", deliberately and app-wide, as its own step (§7.1).
- **Cache arguments must be serializable.** Cached functions and components cannot take
  `model` (it holds functions) or read `cookies()`/`headers()`/`searchParams` inside. Read
  request values outside, pass primitives in.
- **Invalidation APIs are App-Router-only.** `updateTag` works only in Server Actions (expires
  the tag, so the next request waits for fresh data: read-your-own-writes). `revalidateTag(tag, profile)`
  works in Server Actions and App Router route handlers, **not in Pages API routes**. Our
  vote/pledge/boost/topic writes all live in Pages API routes, ops-runner, the Stripe
  webhook and edge functions. `revalidateTag(tag, 'max')` = stale-while-revalidate: the next
  request gets stale data and triggers the refresh. `{ expire: 0 }` = next request blocks.
- **Errors must not be cached.** Today's loaders turn an RPC error into `null`/empty and
  return it. Inside a cache that becomes a cached 404 or an empty section for the whole
  lifetime. A cached function must **throw** on error (thrown results are not stored); the
  degrade-to-empty fallback lives outside the cache boundary.
- **Cache keys fragment on every argument.** `isMobile`, `origin` (share URLs), `promo`,
  `isAdmin` each multiply entries. Keep keys to what actually changes the output; sort and
  filter in memory where cheap (the rail's sort).
- **Entries do not survive a deploy** (the key includes the build id). Each deploy starts cold.

## 3. The plan, per surface

### 3a. Data-first, components second

Cache the **loaders** (`_lib/loaders.ts`, `_lib/gapLoaders.ts`, `_lib/loaders/*`), not the
sections. The page is payload- and latency-bound, not render-bound
([nomination-app-router.md](../../routes/nomination.md)). One read (`sections()`) feeds
Hero, Pulse, Supporters, the rail, Voices and Videos, so caching it once relieves all
of them, with small entries. Caching each component instead stores rendered RSC
several times over, fragments per host/device/admin/promo, and first needs every section
refactored off `model`. Component-level `"use cache: remote"` is used only where the
output is expensive, static-ish and cheap to key: the **Hero** and the static content strips.

Loader shape: keep React `cache()` outermost (in-request dedupe), cached body inside:

```ts
export const loadNominationCore = cache((podcastSlug: string, nomineeSlug: string) =>
  loadNominationCoreCached(podcastSlug, nomineeSlug).catch(logAndReturnNull));

async function loadNominationCoreCached(podcastSlug: string, nomineeSlug: string) {
  "use cache: remote";
  cacheLife(NOMINATION_CACHE.core);
  const core = await fetchCoreOrThrow(podcastSlug, nomineeSlug); // throws on RPC error
  if (core) cacheTag(...nominationTags(core.podcast.id, core.resolvedNominee.id, ["entity", "config", "votes", "money"]));
  return core;
}
```

Tags are set **after** the read, by id, so a slug rename is safe and writers (which hold
ids) can name them.

### 3b. Tags

| Tag | Covers | Written by |
|---|---|---|
| `nom:{p}:{n}:entity` | names, images, podcast fields, share templates | profile/podcast edits, admin |
| `nom:{p}:{n}:config` | `page_config` (incl. `hidden`), metadata row, sponsors | admin, seeding |
| `nom:{p}:{n}:votes` | signatures, comments, featured, counts | votes, comments, feature toggles (**throttled**) |
| `nom:{p}:{n}:money` | pledges, boosts, beneficiary | Stripe webhook, pledge routes (**throttled**) |
| `nom:{p}:{n}:content` | topics, questions, media, links, catalysts, updates, videos | topic suggest/upvote, seeding, admin, video uploads |

`{p}` = podcast id, `{n}` = nominee profile id. Site-wide reads (recent votes, related)
are time-only: invalidating them on every vote site-wide is pointless.

### 3c. Per-surface table

| Surface | Reads | Per viewer? | Treatment | `cacheLife` | Tags |
|---|---|---|---|---|---|
| Gate + `<head>` | `loadNominationGate` | no | cached data | revalidate 5 m | entity, config, votes |
| `core` (feeds everything) | `get_nomination_page_core` | no | cached data | revalidate 30 s, expire 1 h | entity, config, votes, money |
| **Hero** | core, top-topic chip, viewer ref code | ref code only | **cached component** keyed `(podcastSlug, nomineeSlug, origin)`; chip is its own cached piece; ref-code carousel passes through uncached | days | entity, config; chip: content |
| PresentedBy, Sponsors, Context | core | no | cached component (key incl. `promo`) | days | config |
| Voices (embedded media), Deep Dive | `loadVoices*` | admin affordances | cached data per (ids, tab, page) | hours | content |
| Featured Videos | `sections().videos` | sign-in prompt | cached data; prompt uncached | hours | content |
| Catalysts, Updates | `loadCatalysts` / `loadUpdates` | admin | cached data | revalidate 5 m | content (rally counts: time only — anonymous, spammable) |
| Shape (topics/questions) | `loadShapeRows(viewerId)` + `loadShapeTotals` | **yes (`has_voted`)** | cache the anonymous list; overlay the viewer's votes from a small uncached `topic_votes` read | hours | content, via `updateTag` in the upvote/suggest Server Actions |
| Supporters section | signatures, comments, boosting, pledging | no | cached data | revalidate 30 s | votes, money |
| Supporters rail card | sections, boosting, pledging | no | cached data (sort in memory) | revalidate 30 s | votes, money |
| Sign form card | `core.signatureCount` + viewer | **yes** | count from cached core, +1 when the viewer's signature is newer than the entry's `asOf`; voted state uncached | – | – |
| Rally Toolkit | viewer invite code | yes | nothing to cache | – | – |
| Pulse — stats | sections totals, core | no | cached data | revalidate 30 s | votes |
| Pulse — activity ticker | `loadNominationActivity`, pledgeActivity | no | cached data | revalidate 5 m, expire 1 h | none |
| Pledges | pledging, beneficiary, pledgeActivity | no | cached data | revalidate 5 m | money |
| Related | discovery RPC | no | cached data | hours | none |
| You Might Also Enjoy | recent votes (today `unstable_cache` 60 s) | no | cached data, site-wide | minutes | none |
| SectionNav favorite, viewer read | `loadViewerFavorite`, `get_nomination_page_viewer` | yes | **never cached** | – | – |
| Breadcrumbs, Share | none | – | nothing to cache | – | – |
| **Podcast page** — gate + `<head>` + hero | `loadPodcastGate` (one `podcasts` row, `podcast_hosts` → profiles embedded) | no | cached data | revalidate 5 m | pod entity, config; a hosts save (Manage "Podcast Hosts", speaker "Hosted podcasts") is a pod-entity write |
| Podcast `og:image` | `loadPodcastShareImage` | no | cached data | hours | pod config |
| Podcast leaderboard, hero stats, top fans, similar-pod counts | `loadNominations`, `loadHeroStats`, `loadTopFans`, `loadSimilarPodStats` | no | cached data | revalidate 30 s | pod votes (money for the badges) |
| Podcast topics | the same `loadShapeRows` / `loadShapeTotals`, subject without a nominee (rows without `has_voted`) | the `has_voted` flag | cached data + an uncached viewer overlay | minutes | pod content |
| Podcast featured episode | `loadFeaturedEpisodes` (`episodes.is_featured_on_pod`, else the newest episode), then the episode page's `loadBreakdown` / stats / ratings / comments per featured episode, started by the page's preload once the featured row lands | the saves (viewer reads, never cached) | cached data | 10 m; the admin's featured / breakdown save invalidates pod episodes + ep pipeline | pod episodes, ep pipeline |
| Podcast episodes | `loadEpisodes`, `loadProcessedEpisodeGuids` (the route caches 10 m itself) | no | cached data | 10 m | pod episodes |
| Podcast viewer reads | star, voted nominees, episode hearts | yes | **never cached** | – | – |
| Podcast writes | favourite, topic upvote, episode save (Server Actions → `router.refresh()`) | – | nothing cached yet; once built, a topic upvote invalidates pod content | – | – |
| **Profile page** — gate + `<head>` + view decision + hero | `loadProfileGate` (one `profiles.slug` read) | no | cached data (keyed by the URL segment, tagged by id) | revalidate 5 m (Pages ISR window) | prof entity, config |
| Profile speaker board, stats, top fans, activity | `services/speakerNominations`, `loadKolActivityFeed` | no | cached data | revalidate 30 s | prof votes (money for the board) |
| Profile fan activity, vote totals, favourites, episode activity | `loadUserActivityFeed`, counts RPC, favourites reads | no | cached data | minutes | prof activity |
| Profile viewer reads | star, voted podcasts, topic engagement, owner watchlist / pledges | yes | **never cached** | – | – |
| **Episode page** — gate + `<head>` + hero | `loadEpisodeGate` (podcast by slug, episode by `(podcast_id, slug)`) | no | cached data; the catalog-miss sync must move out of the cached body first | revalidate 10 m | ep entity, pod entity |
| Episode breakdown | `loadBreakdown` (takeaways, chapters, claims) | no | cached data | hours | ep pipeline |
| Episode stats, ratings, comments | `loadEpisodeStats`, `loadEpisodeRatings`, `loadComments` (no `liked_by_me`) | no | cached data | revalidate 30 s | ep engagement |
| Episode follow-ups, more episodes | `loadFollowUps`, `loadMoreEpisodes` | no | cached data | 30 s / 10 m | pod votes / pod episodes |
| Episode viewer reads | saves, own rating, avatar, carousel hearts, liked comments | yes | **never cached** | – | – |
| Share-card gate (podcast `pd`, speaker view `sd`, nomination `gd`+`pd`+`sd`) | `ShareImageGate` → `ensureShareCardsInBackground` (fire and forget, `waitUntil`): one 1-byte ranged GET per card against the `seo-images` bucket (5 s timeout); a due card is drawn on the server | no | **never cached, by decision** — once pages are cached, the render (and this call) no longer runs per request (tech-debt) | – | – |

**Splitting votes from content with no migration:** `get_nomination_page_sections` returns
content and signatures together. It reads every limit from `p_limits` and plain `LIMIT`
accepts 0, so it is called twice — content (signature limits 0) and votes (content limits
0), each cached under its own tags. A vote then never invalidates topics or media. Cost:
totals computed twice. The v2 contract removes the need (page-rpc-redesign.md §7).

### 3d. Browse indexes — `/podcasts`, `/speakers`, `/explore`

Every read is site-wide and non-viewer ([browse-indexes-app-router.md](../../routes/browse-indexes.md)).
The only per-request input is the pledging host gate, which is applied at render and never
passed to a read. **Time-based only.** The Pages routes already served these at
`s-maxage=300`, and a vote is not worth invalidating an index for.

| Surface | Reads | Per viewer? | Treatment | `cacheLife` | Tags |
|---|---|---|---|---|---|
| Hero counters | `loadTotals` (`get_global_metrics`) | no | cached data, site-wide | hours | none |
| Grid (per `sort`, `domain`, `all`) | pool loaders (`get_podcast_nomination_votes`, `get_user_list`, hottest nominations + joins) | no | cached data; the rendered grid body is a cached-component candidate keyed by the URL state | revalidate 5 m | none |
| Shelves, rails, closer | same pools, emerging, trending, questions | no | cached data | revalidate 5 m | none |
| Card "Voted" state | — (not rendered today) | **yes** | a viewer overlay over the cached grid, if brought back | – | – |

### 3e. Home — `/` (landing + fan dashboard)

([home-app-router.md](../../routes/home.md)). The layout forks on the identity cookie, so the two
branches never share a render: **the landing is site-wide, the dashboard is per viewer.**

| Surface | Reads | Per viewer? | Treatment | `cacheLife` | Tags |
|---|---|---|---|---|---|
| Landing data sections | `loadHome` (`loadHomeData`) | no | **built as a stopgap:** `unstable_cache` 300 s (the Pages ISR `revalidate`). Target: `use cache: remote` with background refresh, so no visitor pays the cold read (~25 s locally) | 5 m | none |
| Hero teaser | `loadTeaser` | no | **built as a stopgap:** `unstable_cache` 600 s (the teaser route's `s-maxage`) | 10 m | none |
| Hero picker | the flow's rails/pair loaders | no (URL state) | the flow's own (nominate-app-router.md) | – | – |
| Dashboard public reads | boards, global activity, trending (services, in process) | no | `unstable_cache` (`revalidate: 60`, tag `dashboard`), the Pages hook's `staleTime` | 1 m | `dashboard` |
| Dashboard viewer reads | favorites, activity, votes, boosts, watchlist, card activity | **yes** | per request, never cached | – | – |
| Dashboard pledges | `GET /api/v2/pledges` | **yes** | browser only (access token) | – | – |

### 3f. Pages migrated at the cutover (documented, not built)

Every page is `private, no-store` today (the `next.config.js` catch-all); these rows are what
each read would get when the model is built. Details in each page doc.

| Surface | Reads | Per viewer? | Treatment | `cacheLife` | Tags |
|---|---|---|---|---|---|
| FAQ, terms, privacy, learn ×2 | none | no | static shell once Cache Components is on (dynamic today because `AppShell` reads the identity cookie; the root `not-found.tsx` mounts it too, so pages outside `(app)` render per request as well) | build | — |
| About | totals, three live nominations (counts, top fan question, staff and AI-seeded questions excluded) (`unstable_cache` 30 min) | none (page view reads sign-in in the browser) | cached data; its `revalidate = 900` is ignored today, as on Podcasters ([about-app-router.md](../../routes/about-us.md)) | 30 m | — |
| Podcasters | wall, top nominations, fans, asks, directory total (`unstable_cache` 30 min, HEAD-checked photos); search-hit activity via a Server Action | none (page view reads sign-in in the browser) | cached data; its `revalidate = 900` is ignored today (the root `not-found.tsx` mounts `AppShell`, so the page renders per request) ([podcasters-app-router.md](../../routes/for-hosts.md)) | 30 m | — |
| Blog post gate + `<head>` | `lookupBlogPostBySlug` | no | cached data (a draft never shares an entry with the published post) | hours | `blog:post:{id}` |
| Blog index | `loadBlogIndex` (per category / tag / page) | no | cached data | revalidate 5 m | `blog:list` |
| Blog related | `loadRelatedPosts` | no | cached data | hours | `blog:list` |
| Polls board | `services/polls` board read | no | cached data | revalidate 60 s | `polls` |
| Poll permalink + related | poll by slug, related polls | no | cached data; cleared by an admin edit / hide | revalidate 60 s | `poll:{slug}`, `polls` |
| Poll viewer vote | viewer's `poll_votes` row | **yes** | never cached | — | — |
| `/d/[alias]` | `url_aliases` read | no | cached data keyed by alias; invalidated by the hub links route | ≤ 60 s | `alias:{alias}` |
| `/og`, OAuth callbacks, `/password-login` | guest share (screenshotted once) / none | — | never cached | — | — |
| Notifications, pledges, settings | shell viewer profile + unread count (server); everything private is a browser read with the fan's Supabase session | **yes** | never cached | — | — |
| Site footer strip (every page) | `loadFooterNominations` (featured-nominations service; the landing passes `loadHome`'s list) | no | **built:** `unstable_cache` 300 s, streamed in its own `<Suspense>`; a failed read falls back to the hand-authored list, uncached | 5 m | none |
| Site footer constellation (every page) | `loadSkyPool` → the nominate flow's "Trending" rail reads, pages 1–2 | no | **built:** the flow's own `unstable_cache` entries (300 s, tag `nominate`), shared with the landing hero and `/nominate`; streamed in its own `<Suspense>` | 5 m | `nominate` |
| Onboarding podcast / speaker grids (overlay, any `(app)` page) | `loadOnboardingPodcasts` / `loadOnboardingSpeakers` Server Actions (`app/_shared/onboarding/actions.ts`) over `services/voteRankService` — the whole nominated set ranked by votes, nominations breaking ties | no | **built:** one `unstable_cache` entry per list (300 s); every page is sliced from it, so "Load more" is not a DB read; a failed read is not cached | 5 m | `onboarding` |

## 4. Invalidation path

```mermaid
flowchart LR
    subgraph Writers
      API["Pages API routes<br/>(votes, comments, topics, pledges)"]
      OPS["ops-runner<br/>(seeding, admin writes)"]
      STRIPE["Stripe webhook"]
      EDGE["edge functions / admin SQL"]
    end
    API & OPS & STRIPE & EDGE --> DB[(Postgres tables)]
    DB -- "AFTER trigger<br/>+ per-tag throttle row" --> NET["pg_net http_post"]
    NET --> RH["app/api/internal/revalidate<br/>(secret, App Router route handler)"]
    RH -- "revalidateTag(tag, 'max')" --> RC[(Vercel Runtime Cache)]
    SA["Page Server Actions<br/>(topic upvote, suggest, favorite)"] -- "updateTag(tag)" --> RC
    PAGE["App Router page render"] -- "use cache: remote" --> RC
    RC -- miss / stale --> DB
```

- **The trigger is the chokepoint.** Every writer changes a row. Precedent:
  `nomination_signatures_notification_hook` already `net.http_post`s per signature.
  Watched tables: `nomination_signatures`, `topics`, `topic_votes`, media/links/catalysts/
  updates/videos, pledges, boosts, `podcast_nomination_metadata`, sponsors, `podcasts`,
  `profiles`.
- **Throttle in the database**: a `cache_invalidations(tag, last_sent_at)` row, updated only
  `WHERE last_sent_at < now() - interval '10 seconds'`; post only when the update hit. The
  most recent write in a window is picked up by the entry's lifetime (≤30 s for vote data).
  Use `pg_try_advisory_xact_lock` if row contention shows up at very high write rates.
- **Server Actions call `updateTag` themselves** for their own writes (read-your-own-writes),
  then the page refreshes. Low-volume actions only; a spiky action is throttled like votes.
- **The voter sees their own vote without invalidating anyone's cache**: the uncached
  viewer read already returns their signature; the count and the sign form overlay it.

## 5. Traffic spike — voting on a viral nomination

Worked example: 300 page views/s, 20 votes/s. Today each view makes ~13 DB round trips,
so ~4,000/s.

| Strategy | Behavior | DB load | Freshness |
|---|---|---|---|
| Invalidate every vote, immediate (`updateTag` / `expire: 0`) | entries live ~50 ms; each expiry makes the ~150 requests arriving during the ~0.5 s re-read all miss at once (thundering herd) | ≈ uncached, plus cache-write overhead | real time; cache useless |
| Invalidate every vote, SWR (`'max'`) | readers never wait, but vote-driven entries are always stale → up to 20 re-reads/s per loader, repeated per instance | ~100–300/s + ~100 kB Runtime Cache writes each | ~1 s behind |
| **Throttled (10 s) + SWR + 30 s lifetime** (chosen) | ~0.1 re-reads/s per vote-driven loader; hero/content entries stay warm | **~2/s cached + per-viewer reads for signed-in visitors** | counts ≤10–30 s behind; voter sees own vote immediately |

On a quiet page the first vote invalidates at once (leading edge), so it feels real-time.
Other costs: each region fills separately on first request, and a deploy starts cold, so
the first minute after a deploy during a spike is uncached load.

## 6. Trade-offs, strengths, weaknesses

- **Strength:** DB load is decoupled from traffic. Load follows write rate × throttle,
  not views. One chokepoint covers writers we don't control (seeding, admin SQL).
- **Strength:** failure-tolerant. Every invalidation path can fail and the page is only
  stale.
- **Weakness:** vote counts are eventually consistent for everyone but the voter.
- **Weakness:** a new migration + `pg_net` dependency, and a secret-protected internal route.
- **Weakness:** the sections double-call and the overlays are workarounds for RPCs that
  bundle viewer and vote data with content (fixed properly by the v2 contract).
- **Weakness:** Runtime Cache is a new cost line, and component-level entries are large.
- **Trade-off:** data-first gives up some render-CPU savings a fully cached component tree
  would have, in exchange for small, reusable entries and no `model` refactor.

## 7. Build order (each step verified before the next)

1. **Enable `cacheComponents`**: drop `dynamic`/`revalidate` exports (nomination, nominate);
   put the layout's cookie/header-reading chrome behind `<Suspense>`; move `SiteFooter` and
   `loadRecentVotes` off `unstable_cache`; update app-router-migration.md §1a/§9.
2. **Tag + lifetime registry** (`lib/cache/nominationTags.ts`: tag builders + `cacheLife`
   presets).
3. **Loaders → `"use cache: remote"`** per §3c; cached bodies throw on error.
4. **Sections split** (content vs votes) and the two viewer overlays (topic `has_voted`, own
   vote in counts).
5. **Cached components**: Hero, PresentedBy, Sponsors, Context, taking a serializable props
   object.
6. **Invalidation**: throttle table + triggers (migration, `migrations:check-order`, preview
   branch), `app/api/internal/revalidate` route handler, `updateTag` in Server Actions,
   demo-mode coverage (`OUT_OF_DEMO_SCOPE` or handler).
7. **Verify**: `NEXT_PRIVATE_DEBUG_CACHE=1` hit/miss logs; vote → page reflects it on a
   preview; load-test one nomination with and without the throttle; record numbers here.

## 8. Feedback & improvements

- Lessons will be appended here as the build lands. Pre-build risks to watch: cached error
  results (§2), layout Suspense regressions from `cacheComponents`, cache-key explosion
  from request-derived args.
- Improvement: once v2 RPCs split viewer/vote/content data and mutations return the
  canonical row (page-rpc-redesign.md §2d), the double sections call and the count overlay
  go away, and Server Actions can write the fresh slice without re-reading.
- Debt created by this plan is logged in [tech-debt.md](../../tech-debt.md) as it is taken on.
