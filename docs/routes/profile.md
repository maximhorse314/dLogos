# /profiles/[slug]

_Profile page (speaker + fan) — App Router rebuild_

## Architecture

**Status: Built (parallel phase).** Both views render, stream and verify at parity; the
cross-page cutover items live in [app-router-finalization.md](../archive/2026-10-app-router-docs/app-router-finalization.md).
`/profiles/[slug]` (`app/(app)/profiles/[slug]/`) beside the canonical
Pages route `legacy/pages-router/pages/profiles/[username].tsx` (served at `/<username>` by the `/:username`
rewrite) → `ProfileLayout` → `KOLProfileView` / `FanProfileView`, which are **not touched**
(migration §2c). **Addressed by the profile's slug only** — no username, no X handle. In
`MIGRATED` (`/profiles/<slug>`), so App Router links reach it. In use: every
speaker and fan link on the site. Method: [app-router-migration.md](../archive/2026-10-app-router-docs/app-router-migration.md).
Last measured 2026-10-10 (Architecture v2, Working notes).

### Design pillars

1. **One page, two views.** A profile renders as a **speaker** or as a **fan**, decided by
   `resolveProfileViewKind` (`lib/profile/viewOverride.ts`, the one reader). Precedence:
   **`?v=speaker|fan`** (the linking context) › the admin's `page_config.view_override` ›
   `node_type` (follower count). The saved page renders the **default** view (override, else
   node_type) from cached reads; a `?v=` naming the other view is a hole that renders that
   view whole and hides the default one. A nominee opened from a nomination is a speaker
   (`?v=speaker`) even when node_type says fan; a voter opened from a supporters list is a fan
   (`?v=fan`) even when they are a speaker. Every read starts in the request's first wave by the
   slug, before the gate answers; the content and play statements decide the view and the layout
   again in SQL, so they read only what the page renders (Working notes, "The data path").
2. **Share by construction.** Both views share the gate, metadata, click host, dialogs and the
   `app/_shared/` primitives; the speaker view's sections come from its registry, the fan
   view's are fixed in code. Moving a section into both views is adding it to the other list,
   not a second page.
3. **The gate is the profile, by slug.** One indexed lookup (`profiles.slug`, unique), in the
   page's entity statement (`services/profiles.getProfilePageEntity`: the gate, the hosted shows,
   the og:image facts), cached in the entity tier: the 404, the `<head>`, the view decision and
   the hero. An address no profile has (slug, username or X handle) is a real
   404 from `proxy.ts` before the page runs (`services/profiles.hasProfileAt`, memoized per
   instance: hits 5 min, misses 10 s), because the frame streams first and the page's own
   `notFound()` can only send 200 + `noindex`; a failed or slow (1 s) lookup leaves it to the
   page. `generateMetadata` still calls `notFound()` on a miss. A username or handle in the slug position
   308s to the slug (`loadLegacyProfileSlug`, only after the slug missed, so a slug always wins
   over another profile's username, staging: `michael-saylor-62a357`); every link in and out is
   by slug, and a row with no slug is not linked.
4. **Reads by view, not by node_type.** The activity service was split so the speaker view
   reads the feed *around* the speaker and the fan view the person's *own* feed, whatever
   node_type says (Elon's votes show under `?v=fan`).
5. **No inline admin tools, no client data library** (migration §15, §11).
6. **Frame first.** `page.tsx` is a static frame (the flex column and `<main>`); the nav, hero
   and body are regions, each its own Suspense with a skeleton of its final size, awaiting
   `params` inside it. The page model is request-free (slug + cached gate), built synchronously
   from the entity statement; each region awaits only the statement it renders. Counts, stars,
   Vote / Shape / Rally, the owner's controls, the click host and the forced view are holes.

```mermaid
sequenceDiagram
    participant B as Browser
    participant Proxy as proxy.ts
    participant Frame as page.tsx (static frame)
    participant Regions as nav / hero / body regions (cached)
    participant Holes as holes (cookie, query, live counts)
    Proxy->>Proxy: /<segment> or /profiles/<segment> → hasProfileAt (memoized)
    Proxy-->>B: no profile has the address: the site 404 (status 404)
    Frame-->>B: App Shell: frame + speaker-shaped skeletons
    Regions->>Regions: params → every statement at once by the slug (entity, board, content, play; live on a request) → the gate decides the default view
    alt no match
        Regions-->>B: 308 to the slug (username / handle), else notFound()
    else read failed
        Regions-->>B: each region's failed state, a plain head (never a false 404, never the error page)
    else saved URL
        Regions-->>B: default view's nav, hero, sections in the saved HTML (hidden blocks)
        Holes-->>B: stars, stats, vote totals, Vote / Shape / Rally, owner's controls, ?v= view
    else first visit
        Regions-->>B: each region replaces its skeleton as its own statement lands (hero: the gate)
        Holes-->>B: per request
    end
```

### Section registry

Speaker view: `SPEAKER_SECTION_REGISTRY` in `lib/profile/sections.ts` (keyed by the stored
`page_config` id, pinned by `lib/profile/__tests__/sections.registry.test.ts`); order and
visibility from `resolveSpeakerSections` (the Pages merge, `buildSpeakerLayoutRows`). Component
map: `_lib/sectionRegistry.tsx`.

| Canonical id | `page_config` key | Nav | URL params | Aliases | Shared | Component |
|---|---|---|---|---|---|---|
| `kairon` | `activity_chiron` | — | — | — | — | `KaironSection` (`PlaySections.tsx`: the live band) |
| `spin` | `spin` | — | — | — | — | `SpinSection` → `app/_shared/sections/play/PageSpin` |
| `topics` | `topics` | Topics | — | — | — | `TopicsSection` (campaigns) |
| `nominations` | `nominations` | Podcasts | page, sort | — | — | `BoardSection` |
| `swipe` | `swipe` | — | — | — | — | `SwipeSection` → `app/_shared/sections/play/PageSwipe` |
| `appearances` | `appearances` | Appearances | — | — | — | `AppearancesSection` (Recent Appearances, the podcast index; nothing with none) |
| `voices` | `media` | Media | tab, page | `#media` | voices | `MediaSection` |
| `dive-deeper` | `dive-deeper` | — | — | — | — | not rendered (links show in voices "Others") |
| `activity` | `activity` | Activity | — | — | — | `ActivitySection` |
| `community` | `fans` | Fans | — | `#fans` | — | `FansSection` |
| `share` | `share` | Share | — | — | share | `ShareSection` → shared `PageShareSection` |

Pinned: section nav, hero (+ stats line, podium, pledge line, Saylor card), "Find more speakers",
the owner's sign-out. Fan view (fixed, `FanView`): hero + stat rail, owner pledges, favourites
(4 quadrants), activity / comments (`?activity_tab=`, `?activity_page=`), episode activity,
owner sign-out. Both: the site footer.

### Reads

| Read | View | Source | Tier |
|---|---|---|---|
| Profile (gate + entity + view) | both | entity statement: `services/profiles.getProfilePageEntity` (`profileGateQuery`; a public appearance makes the default view the speaker's, `hasPublicAppearance`) | entity |
| `og:image` | both | speaker view: `loadOgImage` (SEO default → `speaker.default` → photo → logo, HEAD-checked); fan view: photo → logo | entity |
| Board (+ JSON-LD shows, podium, pledge line, the head's totals) | speaker | board statement: `services/profiles.getSpeakerBoard` (`nominationListColumns` by slug, hidden pairs out in SQL; `nominationPledgeTotalsQuery`, `paidBoostRowsQuery`, `hiddenPairsQuery`, `speakerStatsQuery`), shaped by `_lib/speakerBoard.ts` | content |
| Stats line | speaker | live statement: `services/profiles.getProfilePageLive` (`speakerStatsQuery`: private votes count, totals only) | live |
| Featured fans | speaker | content statement (`speakerTopFansQuery`: public signatures by profile only) | content |
| Recent Appearances | speaker | content statement (`profileAppearancesQuery`: public `episode_speakers` links, newest ten, who else was on); the board rows' Appeared badge rides the board statement (`nominationListColumns` → `latestAppearancePerPair`, `nominationBadge`) | content |
| Activity (ticker + section) | speaker | content statement (`speakerActivityColumns` over `activityQuery`) | content |
| Campaign topics | speaker | content statement (`speakerCampaignsQuery`: `campaign_speakers` + `campaign_speaker_votes`, by the stored handle: the legacy table has no profile id) | content |
| Hosts line | speaker | entity statement (`hostedPodcastsQuery`: `podcast_hosts` by `profile_id` → `podcasts`) | entity |
| Spin pool, Swipe deck | speaker | play statement: `services/spin.readPlay` by the slug (hidden pairs dropped: `pagePlayOf`) | content |
| Saylor card | speaker (@saylor) | shared `loadSaylorSpotlightOnShow`: the show by `services/podcasts.getPodcastGate`, the page's own person's count by profile id (`services/nominations.getNominationCounts`; a failed count is null: the pill keeps its space, no number) | live |
| Own activity (one page per read) | fan | page 1: content statement (`fanActivityColumns`); "Show more": `services/discovery.listFanActivity`, one page per read | content (an unclaimed profile has none: `pageData.ts`) |
| Vote totals | fan | live statement (`fanVoteCountsQuery`) | live |
| Favourite podcasts / speakers | fan | content statement (`favoritePodcastsQuery`, `speakerFavoritesQuery`: 24 each) | content |
| Favourite nominations | fan | content statement (`nominationFavoritesQuery`, 50) | content |
| Episode favourites, ratings, comments | fan | content statement (`savedEpisodesQuery`, `profileRatingsQuery`, `profileCommentsQuery`: 12 each) | content |
| Viewer: star; voted podcasts; topic engagement | speaker | viewer statement `services/profiles.getProfilePageViewer` (`favoriteQuery`, `votedPodcastsQuery`: by signer id or address, private votes included); then `services/topics.listShapedPodcasts` (topics by the speaker's handle) | viewer |
| Owner: watchlist | fan | `services/episodes.listWatchlist` | viewer |
| Owner: pledges | fan | `loadMyPledges(token)` **in the browser** (Server Action; needs a Supabase session) | viewer |

**A hidden nomination is on neither view (2026-10-15).** The speaker's board, stats, Featured Fans
and pledge line leave out a show where their nomination is hidden (`page_config.hidden`): the
loaders pass `SpeakerRef.hiddenPodcastIds` (from `hiddenNominations.ts`) and the service drops
those shows' signatures; the `/speakers/[x]/nominations` route does the same. The speaker's
activity and a fan's own activity drop the rows on a hidden pair (`hiddenFeedRow`; the RPCs return
them, by show slug and guest handle, so an X-less guest's row stays). A fan's page keeps the RPC's
`total` and pages by what the RPC returned (`FanActivityPage.full`), so a page short of its
hidden rows never ends "Show more". The fan's vote totals still count their own vote on a hidden
pair. An admin sees the pair on its own page only (`HiddenPreview`).

### Caching (built, PR 8)

No tags, nothing invalidates (CLAUDE.md §3 rules 5, 6): every cached read lives in the saved page
and refreshes with its lifetime.

| Read | Tier | Lifetime |
|---|---|---|
| The entity statement: gate, hosted shows, the og facts; the `og:image` variant | entity | `cacheLife("entity")` (a gate miss `MISS_LIFE`, a failed read `"seconds"`) |
| The board statement (+ podium, pledge line, JSON-LD, the head's totals) | content | `cacheLife("content")` |
| The content statement: speaker activity (Kairon + Recent Activity), campaign topics, Featured Fans, voices; fan activity (first page), favourites, episode shelf | content | `cacheLife("content")` |
| The play statement: Spin, Swipe | content | `cacheLife("content")` |
| The live statement: stats line, fan vote totals; the Saylor card | live | per request (`connection()`) |
| The viewer statement: stars, voted podcasts; engagement, owner check, watchlist, pledges (browser) | viewer | per request |

Browser caching (caching.md §11, a saved detail page): the client router reuses the cached regions
for the `entity` / `content` `stale` (300 s) and the live and viewer holes for `staleTimes.dynamic`
(300 s); documents are never long-cached; the viewer's chrome is the shell's browser tier. Nothing
on this page keeps viewer data in the browser.

The route's App Shell is static (`export const ensureStatic = "shell"`, 2026-10-22): the root prefetch gets the saved page's page segment from the CDN, keyed by the target, never a per-source-page runtime render; the viewer holes still stream in the page's own response ([caching.md](../playbooks/caching.md) §7, "One shell kind").

### v2 caller spec

| Field | Profile gate | Speaker board | Speaker stats / fans |
|---|---|---|---|
| Today | `services/profiles` (Drizzle, one `profiles` row by slug), cached 5 min (a miss seconds) | service: all nominee signatures → JS group-by + podcasts + latest 5 signatures + pledge/boost totals | service: all nominee signatures → JS aggregate |
| Subject | slug | `nominee_profile_id` | `nominee_profile_id` |
| Fields rendered | id, username, slug, first/last name, custom_title, x_handle, bio, image_url, website, node_type, x_follower_count, page_config, social_links, categories, tags, registered? | podcast (id, name, slug, image), votes, pledge/boost totals, 5 latest public signers (name, avatar) | distinct shows, votes, distinct fans; top 10 signers (public name, avatar, count) |
| Page | 1 row | 12 per page, cumulative ≤ 5 pages | — |
| v2 family | `get_profile_page_gate` (2a) | the podcast board's list contract with the podcast as the varying axis | `_sections` aggregate members |
| Implied indexes | `profiles(slug)` unique: exists | `nomination_signatures (nominee_profile_id, podcast_id, created_at DESC)` — **verify with EXPLAIN first** | same |

**Handle-keyed reads** (the page is slug-only, but these still key on or return the X handle —
no new RPCs in this phase): the KOL activity feed, the fan's own feed (no slugs → rows
unlinked), legacy campaign topics, topic engagement (`speaker_x_handle`), the boost-total
handle fallback. Each is a v2 migration item in
[page-rpc-redesign.md §9](../archive/2026-10-app-router-docs/page-rpc-redesign.md#9-handle-keyed-reads-to-move-to-profile-ids-and-slugs).

Gaps (pointers in page-rpc-redesign §7): every speaker aggregate loads every signature (the
PostgREST 1,000-row cap shows as "1.0K" on Saylor; the board read is the page's long pole,
~1.6 s on staging); the fan feed carries no nominee / speaker slug, so those rows are not
linked (`get_user_activity_feed` returns handles).

### Writes and dialogs

`_components/islands/ActionHost.tsx` on the shared `useDelegatedClicks`: the delegated actions
(`_lib/pageActions.ts`, in the browser: each name calls its shared Server Action, `guard` +
`callService`, and words the envelope; the server dispatcher `runPageAction` was retired in the
revision's close, 2026-10-16), the campaign votes (`_lib/actions.ts`), lazy App Router dialogs
(shared ones in `app/_shared/islands/dialogs/` and `app/_shared/share/`), and `data-capture` for
swap controls that carry an event. The section bodies' swap actions (`_lib/sectionActions.tsx`)
are `guard`ed render actions: the swap limit and a zod schema for the bound target and the state
(`app/_shared/lib/swapState.ts`).

| Control | Hook | Target / event |
|---|---|---|
| Speaker star (nav + hero) | `action("speaker-favorite")` | the shared `setSpeakerFavorite` (`app/_shared/favorites/actions.ts`): `services/favorites` (`addSpeakerFavorite` / `removeSpeakerFavorite`) in process, the route's 30/min bucket, `speakers_v1:favorite_toggle` captured on the server; signed out → sign-in, then retried |
| Vote for X / board Vote / Rally / row share | links | `/nominate` (nominate / quick / rally entries), `returnTo` keeps a forced `?v=`; a board row's Vote links the step the flow opens (each row's pledge offer, read in the board statement: `pledgeOfferPairColumn` per row); the welcome's Vote is a link too |
| Voted row "Shape" | `dialog("shape")` | `AtomicTopics` for the pair; engagement refreshes the page → "Rally" |
| Campaign Vote | `CampaignVoteRow` island | `voteForCampaignSpeaker` (Server Action) with the browser's anonymous id |
| Share (nav / fan hero) | `dialog("share", { kind })` | `UniversalShare` `shareSpeaker` / `shareFan`, canonical URL |
| Share this speaker grid | `share(platform)` | `useShare` chokepoint (`share_v1:*`) |
| Owner: Add podcast / speaker | `dialog("add-podcast" / "add-speaker")` | the Pages modals; refresh |
| Owner: remove nomination favourite | `action("nomination-favorite-remove")` | `services/favorites` in-process; `nominations_v1:favorite_toggle` |
| Owner: episode heart / Listen later | `action("episode-save")` | `setEpisodeSave`, its envelope worded by `episodeSaveResult`; `episode_v1:save_toggled` `surface: profile_shelf` |
| Fan tab switch | swap + `data-capture` | `profile_v1:profile_tab_click` (signed in) |
| Page view | ActionHost mount | `profile_v1:details_view` (signed in; adds `view`, `view_source`) |
| Donate to Campaign (one speaker) | `DonateToCampaign` island | `donate_to_campaign:click` |
| Sign out (owner) | shell `SignOutButton` | identity cookie + Supabase sign-out, refresh |

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `KOLProfileView` hero (`SpeakerHeroV3`, `StatCell`) | `_components/hero/SpeakerHero.tsx`, `SpeakerStar.tsx` | server; stats/podium/pledge/Saylor/host line stream; bio toggle = CSS checkbox |
| `KOLProfileView` play regions (Kairon, Spin, Swipe) | `_components/sections/PlaySections.tsx` | server frames; Spin / Swipe client islands under `PlayQueryHost` |
| `SpeakerNominationsSection` | `_components/sections/BoardSection.tsx` | `SwapRegion` paging/sort, `SearchField` filter, per-row viewer Suspense |
| `CampaignTopicsSection` + `CampaignTopicCard` | `TopicsSection` + `islands/CampaignVote.tsx` | cards server; bottom row an island |
| `NominationEmbeddedMediaSection` (speaker) + Dive Deeper | shared `VoicesSection` binding (`MediaSection`) | links under "Others" |
| Activity region, `TopFansSection`, find-more card | `SpeakerSections.tsx` | server |
| `PageShareSection` | shared `app/_shared/sections/share/PageShareSection.tsx` (podcast page repointed) | card preview island shared |
| `V3SectionNav` | shared `app/_shared/sections/sectionNav/SectionNav.tsx` (podcast page repointed) | star/share as slots |
| `FanProfileView` + `FanFavorites` + `EpisodeActivitySections` + `FanPledgesStrip` | `_components/fan/*`, `islands/OwnerPledges.tsx`, `islands/BackButton.tsx` | server; See all / Favourites-Watchlist = CSS toggles (`toggles.module.css`); pledges client-side like the dashboard |

Also promoted to `app/_shared/` for this page: `SectionFrame`,
`SocialIcon`, the Saylor card + its loader, the money badges' contributors hover, `SearchField`.

### Admin tools removed

Title editor, `AdminEditButton` pencil (+ seeding, photo replace, media managers), the fan
view's "Replace photo". The hub itself is back: `AdminHub` (lazy, admin-only) last in the
speaker nav and beside the fan view's Back, as `AdminHubMount` sits on the Pages route.
Inventoried in
[app-router-finalization.md F3](../archive/2026-10-app-router-docs/app-router-finalization.md#f3-admin-hub-entry-point).

### Deviations from the Pages route

- **`?v=`** is new; the retired route's `?view=fan` is read as its alias (old links carry it).
  The Pages route honoured it client-side only and its SEO copy ignored it. Here SEO follows the
  rendered view (the canonical URL carries no `?v=`, so it describes what the canonical renders).
- **A section that fails says so, without "Try again".** The Pages board had a retry button; here a
  failed section renders `SectionFailed` in its frame and a reload retries it (the cached reads make
  that cheap). Every App Router page's sections fail this way.
- **A fan's `og:image`** is their photo or the site card; the speaker card is drawn and named only
  for the speaker view, and the server refuses it for a profile the page shows as a fan.
- **Show marks** (the speaker board's podium and rows, the fan view's activity and favourites, the
  add-podcast dialog) are the shared `ShowArtwork` (2026-10-15): the purple border always, the
  show's initials when the artwork is missing or fails (the original showed the stock banner).
- **Petition links are gone.** The speaker view's campaign cards and the fan feed's petition,
  pledge and referral rows are not linked: the petition (campaign) pages are retired from the
  live site.
- **Activity by view:** a speaker shown as a fan shows their own votes (Pages shows the feed
  around them); a fan shown as a speaker shows the votes for them.
- **Dive Deeper** has no section of its own; its links are voices' "Others" tab (as on the
  podcast page). The shared voices section shows platform pills only with ≥ 2 filters and
  draws the submitter line; the Pages speaker section shows pills for one platform.
- **Board voters' initials** use the signature's name (the Pages mapping drops it → "U").
- **A dead picture** (a rotted X avatar, a rotated artwork URL) shows the mark's initials or
  placeholder drawn under it, through the document's `ImageFallbacks` (page.md §9); the Pages
  marks swapped in an `onError` state.
- **Featured fans** link a public fan to their profile as a fan (Pages: no link).
- **Signed out**, board Vote opens the flow (which asks them to sign in) instead of a sign-in
  dialog, as on the podcast page.
- **Slug first.** `/profiles/<username>` and `/profiles/<handle>` 308 to the slug URL (the Pages
  route renders both in place). Every link to a profile or a nomination is by slug: a fan-feed row
  whose entry carries only a handle is not linked; a favourite nomination without a nominee
  slug has no link or remove control; canonical, `og:image` card key, JSON-LD URL and the
  owner's Settings link are slug-based. The Pages voter param (`?voter=<username>`) on
  nomination links is dropped (the App Router nomination page doesn't read it).
- The fan view's Back falls back to the speakers index (the original falls back to
  `/profiles`, which has no page).
- The fan view's **Vote now** opens the nominate flow with this profile already picked (`voteHref`,
  develop's 2026-10-13 hotfix): a fan is votable like any speaker, so the CTA never opens an empty picker.
- `og:image` is checked on storage (HEAD, cached per entity), the photo while the card draws.
- No `sr-only` / `<noscript>` crawler lists: every first page is server-rendered.
- The speaker view mounts `ShareImageGate` for `speaker.default` and the admin's SEO default (fire and forget, every request). `useAutoSeedMissingInfo` isn't run; a speaker view missing categories/tags asks ops-runner from the server instead (`seedMissingTaxonomy`, seeding.md "Passive auto-seed").

### Develop parity: page play, podium, welcome (2026-09-29)

Ported from develop (`d81bcabee..b45e457f8`, [page-play.md](../features/page-play/architecture.md)) into the speaker view:
the stat cells became a stats line under the bio (zeros left out, hints as `title`); the top-three
shows podium over the Vote CTA (from the board's rows); the ticker became the live band ("A fan"
for a nameless actor, raw timestamps, "All activity" scrolls to `#activity` when that section
shows) joined onto the person's Spin; the person's Swipe under the board (outside its collapsible
body) — both since made layout sections (below); a vote lands on the board at once (`BoardVoteGlow`, keyed by podcast id, the count as
`formatNumber` draws it — an abbreviated "1.2K" is not stepped); the first-visit welcome
(`_components/hero/SpeakerWelcome.tsx`, never for a follower, the owner or an admin; a failed stats
read is passed as unknown). Deviations as on the podcast page (no optimistic new-show row, App
`SignInDialog`).

**Play modules as layout sections** (develop `0060f6a1f`, 2026-09-30): Kairon, Spin and Swipe are
registry sections (`PlaySections.tsx`) in `page_config`'s order and visibility, Kairon and Spin
leading by default and Swipe after the board, with the original's padding (`pb-4`, `pb-6 sm:pb-8`,
`pb-6 sm:pb-10`), no pills, no skeleton, a failure rendering nothing. The band left the hero and is
no longer joined onto the Spin (`PageSpin`, its own slab); the Swipe left `BoardSection`. Spin and
Swipe take the admin title / subtitle overrides (a cleared subtitle shows none). A thin person deck
is topped up with new pairings (see podcast-app-router.md).

### Verification (migration §17), 2026-09-24

| Check | Result |
|---|---|
| Screenshots 1440 / 390, speaker (Saylor) + fan (pavel_sobotka), signed out | At parity (differences above); 390 speaker hero identical |
| View decision | kol → speaker; fan → fan; override fan on a kol → fan; `?v=speaker` beats that override; `?v=fan` on Saylor → fan |
| Signed in (identity cookie) | owner: Settings, Sign out, watchlist switch; Saylor as a voter: row shows **Shape** |
| Swaps | fan Comments tab swaps and writes `?activity_tab=comments` |
| 404 | unknown slug — and a username or handle in the slug position — → HTTP 404 after one gate read |
| Headers | `private, no-store, must-revalidate`; `X-Robots-Tag: noindex, nofollow` |
| Types / build / tests | clean / green (CSS coverage 0 dropped) / 20 suites 170 tests incl. demo `coverage.test.ts` |
| Crawler | **Blocked on F1** like every App Router page |

### Measurements (2026-09-24, before Architecture v2; local `next start` → staging, warm)

| | Pages (ISR) | App Router |
|---|---|---|
| TTFB (Saylor / fan) | 4 ms / 3 ms (prebuilt HTML) | 280 ms / 280 ms (request time) |
| Document gzip (Saylor / fan) | 14.6 KB / 7.5 KB (sections arrive by client fetch) | 59 KB / 29 KB (every section in the HTML) |
| JS on load, uncompressed | 4.99 MB in 77 scripts | **1.20 MB** in 29 scripts |
| CSS on load | 731 KB | 499 KB |
| LCP (headless) | 196 ms | 912 ms |
| Board + fans in the DOM | 2.54–2.56 s | **2.22–2.50 s** |

The ISR route wins TTFB/LCP (a cached hero shell); App Router sends a quarter of the JS and
completes the page as fast or faster, with no client fetch waterfall.

### Strengths & weaknesses

- **Strength:** one decision (`view`) drives reads, sections and metadata; a new shared
  section is a list entry. Every URL's default view is in its saved page.
- **Strength (2026-10-21):** one wave by the slug; the hero paints with the gate; each region awaits
  only its own statement (Working notes, "The data path").
- **Weakness:** the speaker aggregates scan every signature (≈1.6 s on Saylor on staging); the board
  statement is the long pole of the content tier (the hero no longer waits for it). The view and layout
  rules exist twice, in TypeScript and SQL (kept equal by a test); the board and money are read for a fan.
- **Weakness:** the fan feed lacks nominee slugs (Pages-URL links); favourite counts are the
  page length (24), as in the original.
- **Weakness:** the frame cannot know the view or the profile, so its skeletons are fitted
  through CSS variables (Working notes, "Skeleton fit"); the fit guesses some line wraps and
  leaves a few speaker sections at Saylor's size (Tech debt).

## Working notes

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the entity statement alone in wave 1 (with the viewer's, signed in:
the nav's and hero's stars), every other read once it has settled (`inWave2` in `loaders/page.ts`). Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| Uncached first visit (`profileWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves, signed out / in (either view) | 1 / 2 (speaker), 1 / 1 (fan) | 2 / 2 |
| the page's own statements per wave, speaker, signed out / in | [6] / [7, 2] | [1, 5] / [2, 7] |
| the page's own statements per wave, fan, signed out / in | [6] / [7] | [1, 5] / [2, 5] |

- **Wave 1:** entity (gate, hosted shows, "nominated"); signed in, the viewer's.
- **Wave 2:** board, money, content, play, live (request render only); signed in on the speaker view, the
  board rows' Shape / Rally read (two statements), now started from the viewer model as the viewer's
  statement answers (`viewerHoles.tsx` `startEngagedReads`), not from the rows' holes, which would make
  it a third wave. It is read where the board shows and the viewer voted on one of its shows.
- **The hero completes on wave 1 alone** (`profileReveal.pglite.ts`, both views).

### The data path: one wave by the slug, each region on its own statement (2026-10-21)

The nomination page's method (page playbook §19) applied to both views. Proof: `profileWaves.pglite.ts`
(waves and the page's own first wave), `profileReveal.pglite.ts` (each region at its own statement),
`profileBundles.pglite.ts` (every part equals its runner and the frozen oracle, `_oracle/profile*.ts`,
both drivers), `profileOracles.pglite.ts`, `feedBuilders.pglite.ts`, `episodeShelf.pglite.ts`.

**Audit, before (develop `c5fd003dc`), counted from the code's awaits:**

| Region | Awaits | Reads | Wave |
|---|---|---|---|
| Nav, head, click host, entity fit | `params` → the gate | `getProfileGate` | W1 (JSON-LD: the board, W2–W3) |
| Hero (speaker) | gate → `hostedPodcasts()` + `board()` | hosted; board = rank, then people / pages / total / faces, + pledge totals, boost rows, hidden pairs | W3 |
| Hero (fan) | gate; the stat rail: vote counts (live) + two favourites lists | 2 + list → names | W1; rail W3 |
| Section list (speaker) | gate → `presentSections`: activity, campaigns, voices | each by profile id; campaigns 2 statements | W2–W3, one burst |
| Spin, Swipe | gate → spin scope (profile + 2 ranks + pool sides), deck (3 ranks, then a thin-deck fill: spin scope again + slug ids) | 8–12 statements | W2–W5 |
| Fan body | gate → podcast favourites + activity + episode activity | each list 2 statements | W3 |
| Stats line, vote totals (live) | gate, after the cached stage | 1 each | W2+ |
| Viewer holes | gate → star, voted shows; then Shape / Rally | 1, 1, then 2 | W2, W3 |
| `generateMetadata` (speaker) | gate → og chain (person, kind, alias + CTA: 3 waves) + `statsCached` + the board | as above | W2–W4 + storage HEADs |
| Gate unavailable | `loadProfile` throws `profile_lookup_unavailable` | — | the error page |

Uncached first visit (demo, `profileWaves`): speaker 5 waves (33 statements signed out, 37 in), fan 3
waves (11); the page's own first wave 1 statement (the gate: every other read waited for its id).

**Ranked fixes, all done here:** (1) the hero paints from the entity statement; podium and pledge line
are nested boundaries on the board. (2) The section list renders every boundary at once; a
usually-empty section (Kairon, Topics, Voices) asks its read inside its own boundary (`Present`).
(3) Every read keyed by the slug (`IdRef`, `profileRef`), started at once (`_lib/firstWave.ts`).
(4) Same-tier same-key reads folded into one statement each (below). (5) `generateMetadata` awaits the
entity statement (the og facts ride in it) and the board, which degrades to no totals. (6) Live
starts in the first wave on a request render; viewer holes start the viewer statement before they
await the gate (the click host's slot no longer waits for it). (7) A failed gate read is a plain head
and failed regions (each region has its error boundary), never the error page.

**The bundle map** (`services/profiles/page.ts`; the parts are the owning services' builders, each
mapped by its runner's mapper):

| Statement (tier) | Service | Parts | Regions |
|---|---|---|---|
| entity (entity) | `getProfilePageEntity` | what the hero renders: the gate (`profileGateQuery`), hosted shows (`hostedPodcastsQuery`), "nominated" | every region's model, nav, hero, head's names, entity fit |
| board (content) | `getSpeakerBoard` | ranked shows with faces and each row's pledge offer's facts (`nominationListColumns`, `pledgeOfferPairColumn`), the totals (`speakerStatsQuery`), the speaker card's facts (`speakerFactsColumns`) | hero podium, the board section, JSON-LD, the head's totals and og chain, content fit |
| money (content) | `getSpeakerMoney` | pledge totals and boost rows (`nominationPledgeTotalsQuery`, `paidBoostRowsQuery`), hidden pairs | the board rows' badges, the hero's pledge line, content fit |
| content (content) | `getProfilePageContent` | the rendered view's lists only (`services/profiles/layout`): speaker: activity page 1, and campaigns, Featured Fans, the Voices first page where the layout shows their section; fan: three favourites lists, activity page 1, episode shelf | Kairon, Topics, Voices, Recent Activity, Featured Fans, the welcome; the fan body and rail; content fit |
| play (content) | `services/spin.readPlay` | Spin scope, Swipe deck, hidden pairs: for the speaker view with Spin or Swipe shown | Spin, Swipe |
| live (live) | `getProfilePageLive` | stats line, fan vote totals | stats line, fan rail |
| viewer (viewer) | `getProfilePageViewer` | the star, the voted shows | stars, Vote cells (then Shape / Rally: `listShapedPodcasts`, its own wave) |

| Uncached first visit (`profileWaves`) | Before | After |
|---|---|---|
| Waves, signed out / in (speaker) | 5 / 5 | **1 / 2** (the second: the board's Shape / Rally, below the fold by design) |
| Waves, signed out / in (fan) | 3 / 3 | **1 / 1** |
| Statements, speaker signed out | 33 | 7 (6 the page's + 1 the layouts') |
| The page's own first wave (warm server, of `KEEP_OPEN` 10) | 1 | **6** (7 signed in; 5 / 6 before the money split, 2026-10-22) |

Signed in, a speaker's second wave is `listShapedPodcasts` (two statements: the viewer's topics about the
speaker and their upvotes, over the shows they voted on), which picks a voted board row's Shape or Rally.
It stays a second wave by design (2026-10-22, the engineer): under the wave rule being revised (at most two
waves, the top of the page in the first, the second reusing the first's connections), the board (after
Kairon, Spin and Topics) paints below the fold at 390 and 1440 px, while the viewer statement's top part
(the nav's and hero's stars) is in the first wave.

**Reveal order** (`profileReveal`, each statement's round trip set apart: entity 500, board 1100,
money 1400, content 1700, play 2300, live 2900, viewer 3500 ms):

| Region | Completes with | Before |
|---|---|---|
| hero, nav, section list (its boundaries), entity fit, the no-output holes | the entity statement (~520 ms) | the hero after the board (W3); the list after activity, campaigns and voices |
| hero podium, JSON-LD | the board (~1110 ms) | the hero's own wait |
| pledge line, board section (its rows' money) | the money (~1430 ms) | the board |
| Kairon, Recent Activity, Featured Fans, Topics, Voices, the fan body, content fit | the content statement (~1720 ms) | one burst after the list's checks |
| Spin, Swipe | the play statement (~2330 ms) | W2–W5 |
| stats line, fan rail | the live statement | after the cached stage |
| stars, Vote cells | the viewer statement | W2 |

**Trade-offs.** The view and the speaker's layout are the gate's, decided in the same wave, so the
content and play statements decide them again in SQL (`services/profiles/layout.ts`: the default view,
a speaker section showing) and read only the rendered view's parts and the shown sections (each part
keyed by an id that is NULL elsewhere). The rules are written twice, in TypeScript and SQL;
`profileLayout.pglite.ts` checks they agree for every stored shape. A `?v=` naming the other view
reads its own content and play statements, keyed by the view (`createProfileData(…, view)`), after the
gate: a second wave on that rare request. The board and money statements are still read for a fan
(index lookups that find nothing). A region reading one part awaits its whole statement: the speaker's
sections land together below the fold (Kairon included); the fan body is one region anyway. Ties in
a feed or a shelf now break by id (the old reads left them in no order). Numbers on Vercel: measured
at the end, across all pages.

### Skeleton fit by textFit, and the not-found sample's build (2026-10-21)

- **textFit** (page playbook §5): the speaker's name, bio and pledge line, the fan's name, bio and empty
  activity line, the Swipe title and the fan activity rows' phone lines count their lines with
  `lineCount` at the box's measured width (`_lib/skeletonFit.ts` `TEXT`), never characters per line.
  Recent Activity's box is the sum of its cards' heights (`activityBox`, each card's text from the one
  `activityCardText` the card renders), Featured Fans and Recent Activity have their empty states'
  boxes, board rows with one money badge and with two differ, an empty Swipe deck renders nothing
  (`hasContent`) and its slot is hidden. A bug found: the fan socials variable `--sk-fs` was overwritten
  by the speaker favourites quadrant's `--sk-f<q>` (`q = "s"`), so the fan hero's skeleton lost its
  socials row (48 px); now `--sk-fso`.
- `check:skeletons` on the demo build (`next start`, signed out and with a signed-in viewer's cookie,
  1440 and 390; sam-altman, jensen-huang, barack-obama, maya-chen, ellis-ward, clara-voss): before
  45 / 45 regions off by more than 4 px (signed out / in), after 0 / 0; CLS ≤ 0.001 throughout (the
  remaining shifts are the shell's nav pills, site-wide). A shift found and fixed on the way: a person
  nobody nominated got a podium skeleton that vanished; the hero now renders no podium or stats-line
  boundary for them (the entity statement's `nominated`).
- **The not-found sample builds.** When a saved-page pick fails at deploy (a slow database), the build
  prerenders `/profiles/__saved-page-sample__`; its gate misses, and the legacy-address lookup ran
  uncached there, which fails `next build` ("unstable value `Date.now()`"). The lookup is cached now
  (`loadLegacyProfileSlug` → `legacyCached`, entity tier, a miss `MISS_LIFE`). Check: a demo build with
  `SAVED_PAGES_FORCE_SAMPLE=1` (caching.md §4) builds every route's sample; run it locally, no CI job runs it.

### The hero waits for less: the board's money and og facts out of its statements (2026-10-22)

Round 6 measured the hero no faster than develop on Vercel previews (speaker desktop warm 2197 → 2271
ms). The entity statement now carries only what the hero renders (the gate, the hosted shows,
"nominated"); the og:image chain's page facts moved to the board statement, which `generateMetadata`
awaits anyway for its totals. The board's money is its own statement (`getSpeakerMoney`), so the hero's
podium lands with the ranking (`model.data.ranking`) and the pledge line with the money
(`model.data.pledgeSummary`); the board section reads both (`model.data.board`). Kept in the entity
statement on purpose: the hosted shows and "nominated", which the hero renders (its Hosts line, and
whether the podium and stats line hold a box); moving them to nested boundaries would bring back the
first-visit shift fixed on 2026-10-21. One wave signed out, six statements (`profileWaves`); parity:
`profileBundles` (every part against its runner and the frozen oracles, both drivers).

### The owner's view: the per-viewer fit (2026-10-22)

The fan viewing their own profile did not fit its skeletons (demo, before: hero +50 px at 390, fan body
+89 / +120 px at 1440 / 390, the footer as far), and the favorites prompt mounted after hydration in no box.

- **The page's `fit` viewer hole** (page playbook §5, "Per viewer"; `ViewerFit` in `_components/regions.tsx`,
  `ownerFitVars` in `_lib/skeletonFit.ts`). No read of its own: the owner check is the session's and the
  lists are the page's. Every answer sets `--sk-vl` (`VIEWER_FIT_LANDED`); while the hint says signed in the
  parts it may resize are invisible until then (`VIEWER_GATED`: the fan hero's buttons and stat rail, the
  fan body skeleton), so nothing painted moves. On the fan's own page it adds their buttons' rows on a phone
  and a desktop (`--sk-oar` / `--sk-oard`; `.actions` holds that box, so the rail stays put when their
  buttons stream in): a phone lays them out in a fixed shape (the first on its own row, Share and Settings
  side by side, so always two rows; a visitor's two share one), a desktop's wrap is measured with textFit, the prompt (`--sk-op`), the owner-only parts (`--sk-ow` inline: Add, the
  episodes switch, their empty lines; `--sk-owb` block: sign-out; `--sk-ov: none` hides a visitor's empty
  line) and their activity empty line's lines (`--sk-ofael`). The skeletons draw those parts in their own
  classes with the real words invisible (`FanSkeletons.tsx`, `FavoritesPromptSkeleton`).
- **The favorites prompt renders from the owner hole** (`FavoritesPromptShown`, in `FanBody`), decided on
  the server: the owner follows nothing (the page's lists) and has not said "Not now", now a cookie the session
  reader carries (`SessionViewer.favoritesPromptDismissed`, `onboarding/promptDismissal.ts`). A favourites
  write on the page hides it and sets the cookie, since the page's lists stay as old as their cache.
- **Measured** (demo build, `next start`, `check:skeletons` at 1440 and 390): the owner (Maya on maya-chen, Iris on
  iris-tan, a fan with no activity) before hero +50 px at 390, fan body +89 / +120 px (+98 / +120 for Iris), after 0
  regions off by more than 4 px, the prompt band included; signed out and another fan (Dev) on maya-chen, iris-tan,
  sam-altman, jensen-huang: 0 off. CLS: the profile's regions 0; what remains (≤ 0.0016) is the shell's nav and
  pills, site-wide, and a signed-in speaker hero's star column (≤ 0.0005).

### The viewer's own state: server viewer holes (PR 12)

- Viewer slots rendered on the server by `profileViewerHoles` (`_lib/viewerHoles.tsx`, models built
  from the slug and `?v=` as the page does): `action-host` (sign-in and ownership for the click
  host, which fires `profile_v1:details_view` signed in only, with `is_own_profile`), `nav-star`,
  `hero-star`, `fan-actions`, `fan-body` (the owner's body; the visitor's is invisible until its
  hole streams), `welcome`, `owner`, `fit` (the per-viewer skeleton fit, a `<style>`), `forced` (the owner's copy of a `?v=` view; the
  visitor's is invisible until its hole streams), `vote:<podcast id>` per board row (`podcastSlug`
  arg). The board swap action wraps its body in the same `ViewerHoles`; the fan activity swap
  reads the session in its action.

### Fan activity pages: append the next page, never re-read (2026-10-15)

The activity tab's "Show more" used to swap the whole body for pages 1..N, so each click ran N
`get_user_activity_feed` calls (page 5: 50 rows, ~120 KB+ per click). Now it appends: the footer is
`ActivityMore` (`_components/islands/ActivityMore.tsx`), which asks `loadFanActivityPages`
(`_lib/sectionActions.tsx`, `{from, to}` parsed, `from` ≥ 2) for the
next page and puts the result (`FanActivityPages`: that page's rows and its own footer) in its
place. `loadFanActivity` reads one page per cache entry. "Show less" on an appended footer drops
every appended page and scrolls back; `?activity_page=` follows the last page shown, and an
arrival with it reads the pages after the first in one request (the footer dims meanwhile).
There is no last page (the 5-page cap went 2026-10-15): "Show more" appends until the feed ends,
where the footer keeps only "Show less" (the end: a short page, or the total reached). A link's
`N` is clamped to `ACTIVITY_LINK_MAX_PAGE` = 20 (`_lib/loaders/fan.ts`) and to the feed's own last
page, by the first footer and again by the action for any multi-page request, so a hand-built URL
reads at most 19 pages (200 rows) at once; "Show more" then continues one page at a time. The
tab switch stays a `SwapRegion` swap (`?activity_tab=`) and always lands on page 1. Why not a
swap with per-page cache entries: plain `use cache` rarely survives between requests on Vercel
([caching.md](../playbooks/caching.md) §1), so the earlier pages would be read again anyway.
Measured on staging (`ankit-bhatia-d45a61`, 147 rows, `next dev`, read-only), feed rows read per
click to pages 2 / 3 / 4 / 5: before 20 / 30 / 40 / 50 (plus the page model's first-wave reads),
after 10 / 10 / 10 / 10; action responses before 86 / 120 KB for pages 2 / 3, after 37–46 KB each.
The section actions build the model with `loadProfileModelOnly` (`_lib/pageModel.ts`), so a swap
no longer starts the page's whole read wave (favourites, episode activity, activity page 1).

**Architecture v2 (PR 8, 2026-10-10).** The nomination pilot's final recipe (frame first)
applied to this page, as on the podcast page.

- **The gate is a Drizzle service** (`services/profiles/gate.ts`, `getProfileGate`): one
  `profiles` row by slug, cached in the entity tier (a miss or a failed read held seconds).
  `generateMetadata` calls `notFound()` on a
  miss after the legacy username / handle lookup (308). `generateStaticParams` returns
  `SAVED_PAGES.profile.params()` (`app/_shared/lib/savedPages.ts`): the most-voted nominee, picked
  at build, or the not-found sample when the pick fails (caching playbook §4). The settings page
  (`edit/`) prerenders the same pick.
- **Frame first.** `page.tsx` is synchronous: the flex column and `<main>`. The nav, hero and
  body are regions (`_components/regions.tsx`), each awaiting `params` inside its own Suspense;
  skeletons in `_components/skeletons.tsx` and the registry. The page-wide `PageSkeleton` is gone.
- **Two views, one saved page.** The regions render the default view (`view_override`, else
  `node_type`) from the request-free model (`loadProfilePageModel(slug)`: the cached gate,
  `SITE_URL`, `isPledgingUiHost(DEPLOYMENT_HOSTNAME)`; no identity, device, Host or query). Each
  wraps its output in `data-profile-view`. `ForcedViewRegion` (a hole) renders the view a `?v=`
  names when it is not the default, and a `<style>` hides the default one. The head describes
  the default view, the one the canonical URL renders.
- **Holes** read the request in `_lib/liveModel.ts` (`connection()` first): the stats line, the
  fan's vote totals, the Saylor card (live). The viewer reads (the stars, each board row's Vote /
  Shape / Rally, the owner check, the watchlist) answer for `model.viewer`, set only in the page's
  viewer holes. The owner's own page: the `owner` slot adds the speaker's sign-out; a fan's body
  is the `fan-body` slot, whose hole renders the owner's (the favorites prompt, pledges, Add / remove,
  the watchlist, their copy, sign-out) in place of the visitor's.
- **Loaders by tier.** Gate, og:image variant, hosted shows (entity); board, top fans, KOL
  activity, campaigns, voices, the head's stats, the fan's activity, favourites and episode
  activity (content) are `"use cache"` with `cache()` outermost and `degradeTo` outside
  (`rethrowNextErrors` first). Dates are formatted against the year the cached read ran in.
- **URL state on hydration.** `?nominations_page|sort=` and `?activity_tab=` are applied by
  `SwapRegion`'s `urlState` (`?activity_page=` by `ActivityMore`, above); the fan tab capture adds the viewer's side in `ActionHost`
  (`data-capture-signed-in`).

| Region | Tier | Boundary (fallback) |
|---|---|---|
| Frame: the flex column, `<main>` | static | none |
| Speaker nav (bar, Back, pills, share, Admin Hub) / fan Back row | entity, cached | `nav` (the speaker bar with pill bones) or `fan-nav`, by the skeleton fit |
| Nav and hero stars | viewer slots | the unfilled star |
| Speaker hero: avatar, socials, name, hosts, chips, bio, podium, Vote, pledge line | entity + content, cached | `hero` |
| Speaker stats line; Saylor card | live holes | stats-line bones; Saylor card skeleton |
| Fan hero: avatar, name, bio, socials | entity, cached | `hero` |
| Fan buttons; fan stat rail | viewer slot; live hole | the visitor's buttons; "–" cells |
| Speaker section list (order, visibility, empty checks) + Find more speakers | entity / content, cached | the default layout's section skeletons |
| topics, nominations, voices, activity, community, share, spin, swipe | content, cached | each section's skeleton |
| Kairon (live band) | hole (it states each chip's age), presence from the cached feed | `kairon` band |
| Board Vote / Shape / Rally | viewer slots | the signed-out Vote |
| Fan body: favourites, activity, episode activity | content, cached | the body's: the fan body skeleton, shown by the skeleton fit |
| Owner's sign-out (speaker) / owner fan body | viewer slot | none (no output for anyone else) |
| `?v=` naming the other view | hole | none (no output on almost every page) |
| JSON-LD | content, cached | none (no output) |
| Click host, first-visit welcome | cached (viewer from the shell); viewer slot | the anonymous host; none |
| Taxonomy seeding, the speaker's share card | per request (`connection()`) | none (no output) |
| Skeleton fit: view, section order, hero lines; section and list lengths | entity; content (cached) | none (a `<style>` under 500 B) |
| Skeleton fit per viewer (`fit`): the gated parts shown; the owner's buttons' rows, prompt and body parts | viewer slot | none (a `<style>`) |

Measured (`next start`, staging data via the Supabase fallback, signed out; before = the parked
one-boundary page, which read the request inside one `<Suspense fallback={<PageSkeleton/>}>`):

| | Before | After |
|---|---|---|
| `next build` | `◐`, no "fetch() rejects" for this route | `◐`, none for this route; runtime: 0 `[profile] … failed` / "fetch() rejects" lines over every curl below |
| Saved Saylor, first byte: browser / Googlebot / GPTBot | 39–42 ms / 12 ms / 1835 ms | 44–47 ms / 6–17 ms / 66–104 ms |
| Saved Saylor, document | 1.62 MB raw, 175 KB gzip, every section rendered per request | 1.84 MB raw, 203 KB gzip, from the saved page (the App Shell now carries every region's skeleton) |
| Saved Saylor, `<title>` for browsers and Googlebot | streamed at 1491 KB | in `<head>` at 4 KB |
| Saved Saylor, board / voices / activity / fans headings into the HTML (browser) | 1502 / 693 / 695 / 697 KB | 151 / 201 / 210 / 231 KB (hidden blocks) |
| Same for GPTBot | 184 / 233 / 242 / 262 KB | 165 / 215 / 224 / 245 KB |
| Unsaved speaker (Hormozi): first visit / after ~12 s, h1 at | 656 KB / 68 KB (rendered per request) | 920 KB (App Shell, streamed) / 80 KB (saved, `<title>` at 4 KB) |
| Fan (brian-l): first visit / saved, h1 at | 627 KB / n/a | 659 KB / 71 KB |
| `?v=fan` on Saylor; `?v=speaker` on a fan | 200, rendered per request | 200: the default view from the saved page, the forced view streamed and swapped in |
| `/profiles/saylor`, `/profiles/@saylor`: GPTBot / browser | 308 / 200 + meta refresh | 308 / 200 + meta refresh (a redirect in streamed metadata) |
| `/profiles/nope-000000`: Twitterbot / GPTBot / browser | 404 / 404 / 200 + noindex | 404 / 404 / 200 + noindex |
| check:skeletons, Saylor 1440 / 390 (reveals held vs final) | no markers | every section's height matches (0 px); everything below the hero sits 441 / 527 px lower: the Saylor-only card under the hero, which the generic hero skeleton leaves out |
| check:skeletons, unsaved AOC 1440 / 390 | no markers | nav, hero, Kairon, Spin match; AOC has no voices and a shorter board, activity and fans, so the sections after the board stream in higher |
| Held-reveal vs final full-page screenshots, Saylor 1440 / 390 | n/a | every section skeleton is filled with its bones to its final size; no empty boxes, none missing |
| CLS, 4× CPU + Fast 3G, 1440 / 390: Saylor; AOC; Pompliano | n/a (the script timed out) | 0 / 0.0001; 0.0004 / 0.0002; 0.0004 / 0.0027 |
| DEMO_MODE build + start | n/a | `◐`; Joe Rogan and Sam Altman demo profiles 200 |

The stock `check:skeletons` then timed out waiting for `load` on this page (an `/api/v2/image-proxy`
request for a show's artwork never settled); the numbers above are from a copy waiting for
`DOMContentLoaded` plus the script's own settle, which the script has done since. Re-run 2026-10-14:
no hang, and no image-proxy request on the page any more (Working notes, "Skeleton fit").

### Reads on Drizzle, islands on Server Actions (PR 16)

- The fan rail's totals → `getFanVoteCounts` (one statement; public votes only, by the counting rule's named-tally exception: on the
  fan's own profile a private vote would name its backer; nominees counted by
  `nominee_profile_id`, so X-less nominees no longer collapse into one).
- The campaign vote row reads and votes through `loadCampaignVoteState` / `voteForCampaignSpeaker`
  (`services/campaigns`; the upvote is captured on the server); the Shape dialog lists, creates and upvotes through
  `app/_shared/lib/topicActions.ts`; the speaker view's Spin and Swipe read their pool and deck on the server.

### The proxy runs only on profile addresses (2026-10-21)

The proxy is matched only to its jobs ([auth playbook](../features/auth/playbook.md) "The proxy"):
here `/profiles/<segment>` and every dotless top-level segment that is not a route (the matcher
repeats `constants/profileCatchAll.js`'s list as a static string; `__tests__/proxyMatcher.test.ts`
fails on drift and checks every top-level route folder is skipped). A profile page keeps the real
404 and pays the proxy (≈190 ms on the shell and before the resume); the other routes no longer do.
Kept over a 404 from the page: a streamed page's status is fixed at 200 when its shell leaves
(Next's `loading.md` "Status codes").

### A real 404 in the proxy (PR 19, 2026-10-14)

An unknown `/<username>` or `/profiles/<slug>` answered 200 + `noindex`: with Cache Components
the App Shell streams first, so the status is committed before any region can call `notFound()`
(`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/not-found.md`, "the resource
has to be checked before the response streams … run that check in proxy"). `proxy.ts` now takes
the segment (`constants/profileCatchAll.js`, the catch-all's route list, also read by
`next.config.js`), normalizes it like the page (`profileAddressOf`: a segment with a dot or any
non-word character is never looked up, so `public/` files pass), reads
`services/profiles.hasProfileAt` (slug OR username OR X handle, three unique indexes) and rewrites a miss to `/404`: the site's
prerendered not-found, status 404, with `X-Robots-Tag: noindex` (the proxy runs after
`next.config.js`'s headers). Since 2026-10-14 no header says `index, follow`: indexable is the root layout's `robots` metadata default, so a 404 page's own `noindex` stands alone). GET and HEAD only, so
Server Actions pass. Known addresses are
untouched; a username still 308s in the page. Local `next start` → staging, 30 runs, median
first byte before / after: `/michael-saylor-62a357` 5.2 / 4.0 ms, `/profiles/michael-saylor-62a357`
4.5 / 4.1 ms, unsaved `/profiles/aisha-patel-59d369` 8.7 / 4.7 ms; an address's first request
on an instance pays the read (≈250 ms here to the remote staging database).

### Skeleton fit, signed-in walk and preview (2026-10-14)

**Skeleton fit** (the podcast page's pattern, approved 2026-10-14; mechanism in
`app/_shared/lib/skeletonFit.ts`, page playbook §5). The frame's fallbacks hold both views: the
speaker's nav, hero and section list (shown by default) and the fan's Back row, hero and body
(`_components/fan/FanSkeletons.tsx`), all in the parts' own classes with bones or invisible text,
so each piece has its real size. Two holes write CSS variables on `[data-profile-page]`, each
`<style>` under 500 B (pinned by `_lib/__tests__/skeletonFit.test.ts`):

- **`SkeletonFitEntityRegion`** (the cached gate, the hosted shows): the view (`--sk-d-speaker`,
  `--sk-v-fan`); the speaker's section order and layout-hidden sections (`--sk-o-/--sk-d-<id>`,
  Topics hidden unless shown); the hero's social buttons, name and bio lines (phone and desktop),
  hosts line, chips' second row, More, the Saylor card; the fan hero's name and bio lines and socials.
- **`SkeletonFitContentRegion`** (the cached reads): the sections with nothing to render, the board's
  rows, money-badged rows, Frontrunners card and Show more (its body height is a `calc()` of them),
  the featured fans' rows, the podium, the pledge line and its phone lines, the stats line; for a
  fan, each favourites quadrant's rows or empty line, the activity rows, their guessed extra lines on
  a phone and the empty line, Show more.

The Saylor card's own skeleton (`app/_shared/sections/saylor/SaylorCard.tsx`) now carries the
card's text, invisible, so it has the card's height (it was 119 px short at 1440).

| `check:skeletons`, `next start`, staging data, 1440 / 390 | Before | After |
|---|---|---|
| Saylor (sample speaker), signed out | hero +441 / +527 px (the Saylor card), everything below as far off | every region within 4 px; CLS 0.0003 / 0.001 |
| pavel-sobotka (fan), signed out | 11 / 11 failures: speaker nav, Kairon, Spin, board … "gone", hero +80 / −382 px tall, footer −2,898 / −3,712 px | every region within 4 px; CLS 0 / 0.0006 |
| Saylor and pavel-sobotka, signed in (a fan's identity) | not measured | every region within 4 px; CLS 0.0003 / 0.001 and 0.0002 / 0 |
| aisha-patel (smaller speaker), profile-734fb0 (fan, empty activity) | board +171 / +179 px; fan as above | within 4 px |
| Elon Musk, AOC (rich / sparse speakers) | hero, board, fans off | hero, board and fans within 4 px; Recent Activity, voices and the phone Swipe deck still Saylor-sized (Tech debt) |
| Footer strip (`footer-strip`), profile and JRE podcast | — | 60 / 60 px at both widths (0 px height difference after PR 7's shared change): no fix needed |
| `check:skeletons` hang (an `/api/v2/image-proxy` artwork never settled) | timed out on `load` | no hang; no image-proxy request on the page any more (the proxy is retired from `app/`). `load` itself still waits 13–19 s on Saylor for a raw 3,000 px artwork the play islands fetch (lexfridman.com), the podcast page's Lighthouse debt (3) |

Trap met while measuring: Turbopack's cache kept a stale Tailwind stylesheet across `next build`s
(new arbitrary classes missing, old ones present) until `.next/cache/turbopack` was deleted.

**Signed-in walk** (identity cookie minted locally; 1440 / 390, light / dark; screenshots outside
the repo). Owner of a speaker profile (aisha-patel): the sign-out row, stars, every row Vote. Same
owner under `?v=fan` (the forced-view owner body): View my pledges, Settings, Add, remove, the
Favourites / Watchlist switch, sign-out; the speaker view hidden. Owner of a fan profile
(profile-734fb0): the owner body; under `?v=speaker` the sign-out row. A fan on Saylor: the hero
star favourites with "Added to your favorite speakers" and back with "Removed…"; their voted row
shows Shape, which opens the topics dialog ("Voted for Michael Saylor"); Vote links the flow. A voter
who also shaped a topic, with an address whose case differs from the signature's: Rally, linking
`/nominate/rally?…`. **Found and fixed:** Voted / Shape / Rally matched the viewer by address only,
case-sensitively (`loadViewerVotedPodcasts`); it now matches the signer id or the address
(case-insensitive), as the nomination and podcast pages do. Seen, not ours: the owner's pledges
strip needs a Supabase session (an identity cookie alone shows none, as designed); a seeded voter's
activity feed is empty (no feed rows for seeded votes); one dead X photo 404s (the X photo debt).

**Preview** (`3cc225e79`, `dlogos-a87dz3ndv`): Saylor PRERENDER (2.7 s) → HIT (0.70–0.73 s); aisha-patel
MISS (4.8 s) → HIT (0.49–0.60 s); pavel-sobotka MISS (2.8 s) → HIT (0.36–0.39 s). Every response
`public, max-age=0, must-revalidate`, `<title>` at ~4.5 KB, the fit's `<style>` inline at ~38 KB.
On `1a8135a15` the same: Saylor PRERENDER → HIT, aisha MISS (4.2 s) → HIT (0.37–0.39 s).

## Tech debt

### [S3][perf] The proxy reads the database on a profile address's first request per instance (2026-10-14)

What: the profile 404 check is a database read in front of the CDN; the per-instance memo (hits
5 min, misses 10 s) makes it once per address per warm instance. Fix: if Vercel logs show it in
first-byte times, a shared cache (the runtime cache) for the answer. Files: `proxy.ts`.

### [S4][seo] Some profile 404s are still soft (2026-10-14)

What: a segment with a dot or a non-word character is never looked up (it could be a `public/`
file), and a failed or slow lookup falls back to the page, so those still answer 200 + `noindex`.
The proxy's 404 shows the site's "Page not found", not the profile's own copy. Fix: none needed
unless Search Console reports them.

### [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#profile-landing-fan-dashboard-and-account-pages). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

### [S3][perf] On a first visit the speaker hero waits for the board (2026-10-10, resolved 2026-10-21)

Resolved: the hero paints from the entity statement; the podium and the pledge line are nested
boundaries on the board statement (Working notes, "The data path").

### [S3][ux] The skeleton fit guesses some lines and leaves some sections at Saylor's size (2026-10-10, updated 2026-10-21)

Mostly resolved 2026-10-21 (Working notes, "Skeleton fit by textFit"): every text-sized piece counts
its lines with `textFit` at its box's real width; Recent Activity and Featured Fans (and their empty
states), the Swipe deck's title and an empty deck, and one- vs two-badge board rows are fitted.
Still open: the boxes' widths were measured signed out at 1440 and 390 on the demo build (a
signed-in desktop's column, 640–767 px and a custom section title or subtitle that wraps are not
modelled); the voices masonry keeps Saylor's size; the fan's episode shelf is not fitted. The owner's
extras are fitted since 2026-10-22 (Working notes, "The owner's view: the per-viewer fit"), except their
pledges strip (below). Files: `_lib/skeletonFit.ts`, `_lib/sectionRegistry.tsx`.

### [S3][ux] The owner's pledges strip appears after hydration (2026-10-22)

What: on the fan's own profile `OwnerPledges` reads their pledges in the browser with their Supabase token
(P6-R3: a pledge history is shown only for a verified session) and mounts the strip above the favourites
with no reserved box, so the body moves down for a fan with pledges. Fix: the viewer fit reads the
owner's pledge count by the identity cookie's profile for layout only (as `/pledges`' fit does,
`listBackerPledges`) and reserves the strip's rows; the strip fills them. Files:
`_components/islands/OwnerPledges.tsx`, `_lib/skeletonFit.ts`.

### [S3][gap] Behaviour changes from frame first (2026-10-10)

What: `?v=` naming the other view shows the default view until its hole streams; the owner's
fan body and sign-out appear after the cached page; board counts, money chips, Featured Fans,
activity and the fan's lists are as old as the saved page (5 min); a URL naming another board
page or sort, or another activity tab, applies after hydration; the head describes the default
view even under `?v=`. Fix: revisit each if it matters.

### [S3][seo] Regions are outlined: no content without JavaScript (2026-10-10, accepted)

What: as on the nomination and podcast pages, React streams every finished region as a hidden
block, so JavaScript-off readers see the frame and skeletons; the text is in the saved HTML.
Decided 2026-10-09 (page playbook §5, §14).

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S1][security] Raw exception text in API `error` fields: fixed, and guarded (2026-09-24)

About 400 responses across `legacy/to-port/api/**` put driver / exception text (`error.message`,
`Internal Server Error: ${…}`, relayed Figma / n8n / Twitter bodies) in `error`, which crosses the
network ([api playbook](../features/api/playbook.md) "API Response Format"). Each is now a stable snake_case code plus a generic
user-facing `message`, with the detail logged server-side; the ~200 client reads that showed
`error` now prefer `message`. One was a real leak: `profiles/index.ts` returned another user's
email in a 409. `__tests__/api/noRawErrorText.test.ts` fails on a new raw site (its
allow-list is zod text about the caller's own input and stable codes held in variables).
Left: `Method X Not Allowed` (fixed string built from the request method) stays.

### [S2][bug] X profile photos (2026-09-30)

Every repo path that saves an X photo now stores our own copy (`storeXPhoto`,
`constants/xPhoto.ts`), and `scripts/profiles/store-x-photos.ts` copies the links that still
work. Still owed:

- **1,539 prod `profiles.image_url` X links are already dead** (measured 2026-09-30; 368 of
  them are nominees on 570 nominations). The page and every share card show initials for
  them. They need the person's current photo from a source that knows it (X API batch lookup
  or Apify); unavatar's free tier is 25 lookups a day. After refreshing, delete and redraw
  each affected nomination's stored cards (the admin hub's Share Cards "Generate all").
- **Writers outside the app and ops-runner still save X's link**: the
  `x-profile-fetcher` Edge Function (Deno, fills an empty `image_url`), the n8n "add speakers
  by X handle" import (BLD-2500), and the OAuth sign-in in `legacy/app-router/api/v2/auth/handler.ts`
  (a fan's own photo, refreshed on every sign-in, so it only rots for fans who stop signing in).
- **A stored card keeps the initials it was drawn with.** `ensure*` skips any card that
  exists, so a card drawn while a photo link was dead stays wrong after the photo is fixed
  until something deletes it. Card minting should refuse to save a card whose speaker photo
  failed to load when a photo link was given.
- **`share_card_regen_queue` is unused (2026-10-08).** The release-time redraw job that drained it
  (`scripts/share-cards/regen-queued.ts` + the `regen-share-cards` deploy jobs) is removed: stored
  cards are drawn on demand by `services/shareCards`, and the hub no longer queues link changes.
  The table and its demo fixture remain. Drop the table in a migration when convenient.
- **Every App Router page view resolves its share image (2026-10-14).** `ShareImageGate` resolves
  the key (a few indexed reads) and probes it in the background; only a missing image costs a draw-route
  call. Cheap fix if it matters: remember "exists" per key for a few minutes.
### [S2][bug] Profile links by slug can open another profile (2026-09-24)

The Pages profile lookup (`loadProfileWithActivity`) resolves username, then handle, then
slug. A slug can equal another profile's username — staging: `michael-saylor-62a357` is
Saylor's slug AND a duplicate profile's username — so a Pages `/profiles/<slug>` link opens
the duplicate. The App Router profile page is slug-only and every App Router link to it is by slug, so
it can't happen there; the Pages tree and the App Router landing / shell (which still link Pages
profile URLs by handle / username) keep the ambiguity until cutover. Fix: slug-only lookup
everywhere at cutover; a uniqueness check across username and slug meanwhile.

### [S2][bug] fan profile delphi cleanup (`/profiles/[username]`) (2026-08-11)

- **Two of the fan profile's four hero stats are page lengths, not totals.**
  `favoritePodcasts.length` / `favoriteSpeakers.length` come from
  `usePodcastFavorites(24, 1, id)` / `useKOLFavorites(24, 1, id)`, so they are the
  length of the page the hook fetched and silently stop being exact past 24. The
  speakers side is a free fix that was left alone: `GET /api/v2/kols/favorites/[id]`
  already returns `pagination.total_count` (measured live: 16) and `useKOLFavorites`
  discards it — surface it on the hook and the count becomes real. The podcasts side
  needs a backend change first: `GET /api/v2/podcast-favorites/[id]` returns only
  `{page, limit}` with no total. Votes cast and Nominees are unaffected; they come
  from `get_podcast_nomination_votes_count` and are real totals.
- **`legacy/pages-router/components/profile/KOLProfileView.tsx` is still in the old register.** The route
  now mounts the delphi footer for both views (ProfileLayout), so the speaker page has
  delphi chrome under a Tailwind-`Card` body. Converting it is the next step of the
  d11 arc (t84 step 5), not something the footer fix should have carried.
- **`legacy/pages-router/pages/profiles/[username].tsx` computes `isKOL` from `node_type` alone** (:94,
  :474) while `ProfileLayout` also honours `?view=fan`. The two disagree for a KOL
  profile visited with `?view=fan`, so page-level chrome can never be trusted to match
  the view that renders. Both views are self-contained now, which makes the divergence
  harmless rather than fixed.

### [S3][dx] The page performance scripts live only on a closed branch (2026-10-09)

What: `scripts/perf-profiler/lighthouse.mjs` and `page-audit.mjs` (PR #2361, closed) back the
page playbook's measure step. Fix: port both to `develop` and run `page-audit.mjs` against the
preview URL in CI.

### [S3][gap] The Pages speaker board draws "U" for every recent fan (2026-09-24)

`KOLProfileView` maps a signature's signer to `{ id, image_url, x_handle, first_name,
last_name }` from `sig.signer`, but the nominations route's signer embed has no names, so
every fan without a photo shows "U" (Unknown). The App Router board uses the signature's own
name. Fix on the Pages side if it outlives the cutover.

### [S4][seo] One share image, whatever the link (2026-10-12)

What: the page always shares its default card. Like the nomination page, its `generateMetadata`
may pick an SEO and share image from `searchParams` (a `?t=` variant) or the user agent, as a
listed exception (CLAUDE.md §3 rule 5, caching playbook §3). Fix when a variant is wanted: read
it there and add the file to `serverSessionExceptions.ts` with its reason. The episode's `?t=`
moment metadata goes first (`episode.md`). Files: `page.tsx`, `_lib/metadata.ts`.

### [S3][perf] The live band's skeleton is taller than the band (2026-10-12)

What: on Saylor's profile at 1440 px the `kairon` live band streams in at ~35 px where its
skeleton held ~144 px, a 0.014–0.015 layout shift signed out and signed in alike (measured in
the PR 12 follow-up; not viewer state). Fix: size the band's fallback from the band's real height
(or render it only when the feed has chips). Files: `_lib/sectionRegistry.tsx`,
`app/_shared/sections/play/` (the live band).
