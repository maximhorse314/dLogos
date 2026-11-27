# /podcasts/[slug]

_Podcast page — App Router rebuild_

## Architecture

**Status: Live.** The App Router page is the site's `/podcasts/[slug]` (cutover 2026-09-29); the
retired Pages route (`V3PodcastPage.tsx`) is kept, unbuilt, in `legacy/pages-router/`. In `MIGRATED`
(`app/_shared/lib/routes.ts`), so App Router pages link here softly. In use:
core entity page, linked from the site nav, search, every nomination page and the podcasts
index. Method: [app-router-migration.md](../archive/2026-10-app-router-docs/app-router-migration.md). Cross-page debts:
[app-router-finalization.md](../archive/2026-10-app-router-docs/app-router-finalization.md).

### Design pillars

1. **The gate is the podcast.** One indexed `podcasts` read by slug (with the og chain's page facts,
   one entity statement) answers the 404, the `<head>` and the whole hero. Nothing above the fold
   waits on anything else.
2. **One wave by the slug.** Every read is one of five statements keyed by the route's slug (the
   show's id resolved inside each), all started at once; each region awaits only its own part
   ("The data path" below). `get_podcast_page_bundle` is only the fallback authority when the
   gate's read fails.
3. **Shared sections use the shared canonical ids** — `voices` (Community Highlights), `shape`
   (Topics & Questions), `share` — implemented once in `app/_shared/sections/`.
4. **Per-viewer and live bits are holes.** The favourite star, each Vote / Voted button, each
   episode heart, the stats line, the live band and the pledge figure are each their own
   Suspense over a per-request read; nothing cached waits on the viewer.
5. **Frame first, real 404s for bots.** `page.tsx` is a static frame; every region awaits
   `params` inside its own Suspense with a skeleton of its final size (no page-wide
   fallback). `generateMetadata` runs the gate and calls `notFound()` (404 for HTML-limited
   bots, 200 + `noindex` for browsers).
6. **No inline admin tools** (finalization F3), no client data library.

### Section registry

Source of truth: `PODCAST_SECTION_REGISTRY` in `lib/podcast/sections.ts` (typed per
`page_config` id, pinned by `lib/podcast/__tests__/sections.registry.test.ts`). Order and
visibility come from `resolvePodcastSections` (Pages merge + first-wins dedupe). The component
map is `_lib/sectionRegistry.tsx`.

| Canonical id | `page_config` key | Nav | URL params | Aliases | Shared | Component |
|---|---|---|---|---|---|---|
| `kairon` | `activity_chiron` | — | — | — | — | `KaironSection` (`PlaySections.tsx`: the live band; off while the old hero flag hides it, see below) |
| `spin` | `spin` | — | — | — | — | `SpinSection` → `app/_shared/sections/play/PageSpin` |
| `nominations` | `guest_suggestions` | Guests | page, sort, category | — | — | `LeaderboardSection` |
| `swipe` | `swipe` | — | — | — | — | `SwipeSection` → `app/_shared/sections/play/PageSwipe` |
| `shape` | `topics_questions` | Topics | tab, count, sort | `#topics` | shape | `TopicsSection` |
| `voices` | `community_highlights` | Highlights | tab, page | `#highlights` | voices | `HighlightsSection` |
| `spotlight` | `spotlight` | Featured | — | — | — | `FeaturedEpisodes` (rendered whatever the layout says; see below) |
| `episodes` | `latest_episodes` | Episodes | page | — | — | `EpisodesSection` |
| `community` | `top_fans` | Featured Fans | — | — | — | `FeaturedFansSection` |
| `dive-deeper` | `dive_deeper` | — | — | — | — | not rendered (links show in voices "Others") |
| `share` | `share` | Share | — | — | share (button grid) | `ShareSection` |

Outside the registry (always rendered): claim banner, section nav, hero (+ stats line, podium,
preview cards), pledge-summary line, the show's event banner (`PanelWidget`), JSON-LD
(`PodcastJsonLd`), similar pods (`SimilarPods`). The list renders every section's
boundary at once and awaits none of them (page playbook §2): a section with nothing to render (an
empty Kairon, Community Highlights, Featured Episode, Latest Episodes or Featured Fans) renders
nothing inside its boundary (`SectionBody`), so its `<section>` keeps no element child and
`PageEffects` hides its pill; on a saved page the content skeleton fit hides its skeleton (`isEmpty`).
Every person and show picture on the page draws its initials or placeholder underneath (the
shared marks; `SimilarPods` is `ShowArtwork`, through the optimizer), so a dead one falls back
through the document's `ImageFallbacks` (page.md §9).

**Skeleton fit.** The list's fallback is every section in the default order; a sub-500 B `<style>`
from two holes (`_lib/skeletonFit.ts`, Working notes) orders and hides those skeletons and sizes the
hero's variable lines for this show, so a saved page's first paint has the show's own skeletons.

**Featured Episode.** The episode the admin featured (`episodes.is_featured_on_pod`, set in the
Admin Hub's Manage / Seed with AI, at most `MAX_FEATURED_EPISODES_PER_PODCAST`), else the show's
newest `episodes` row (subtitle "The show's latest episode"). `page_config` gives only the
section's order, title and subtitle: `FeaturedEpisodes` renders the episode page's own hero
(`app/_shared/sections/episode/EpisodeHero`, `density="compact"`: the title on one line from
`sm` up, icon save / share-moment buttons, a ↗ "View the episode page" icon, no summary), then
the shared `BreakdownGlance`: the chapters (times seek this player) in a shadcn `ScrollArea`
with a bottom fade, beside cards into the episode page — "The episode in 30 seconds"
(`?description=1#description`: the hero's block, its "From the show" opened), the takeaways
(`#takeaways`) and the fact check (`#fact-check`). From `md` up the cards set the row's height
and the chapters fill it and scroll; below, more than six chapters scroll in a fixed height.
The episode's reads (breakdown, stats, ratings, comments, campaign guest) ride in the episodes
statement as correlated columns of the featured row, so they start in the first wave; the viewer's
saves are a hole in the hero, from the viewer's statement. The section is resolved with `alsoRender: ["spotlight"]` so a layout that hides it
still renders. The legacy `page_config` pick (`featured_episode_guids` /
`featured_episode_snapshot` / `spotlight_data`) is no longer read here.

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the entity statement alone in wave 1 (with the viewer's, signed in:
the star, the welcome), every other read once it has settled (`inWave2` in `loaders/bundles.ts`), on the
connections it opened. Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| Uncached first visit (`podcastWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves, signed out / in | 1 / 1 | 2 / 2 |
| the page's own statements per wave, signed out | [5] | [1, 4] |
| the page's own statements per wave, signed in | [6] | [2, 4] |

- **Wave 1:** entity (gate + og facts); signed in, the viewer's (star, Voted marks, hearts, saves).
- **Wave 2:** board (the hero's podium, pledge line, topics and fans cards: nested boundaries), sections,
  episodes, live (request render only).
- **Signed in, Topics' viewer read** (where the layout shows the section) is started by the viewer model
  in wave 2 (`viewerHoles.tsx` → `startShapeViewerPage`), not by its hole inside the section, which would
  make it a third wave (as on the nomination page).
- **The hero completes on wave 1 alone** (`podcastReveal.pglite.ts`: hero, nav, section list and entity
  fit on the gate; every wave-2 statement sent as it answers).

### The data path: one wave by the slug (2026-10-21)

Brought to the nomination page's standard ([page.md](../playbooks/page.md) §19; the worked example:
[nomination](nomination.md), "The bundle map"). Every page read is keyed by the route's slug and
resolves the show's id inside its own statement (`podcastBySlug`, an `IdRef`, `db/bundle.ts`), so all
of them start in the request's first wave: `startPageReads` (`_lib/firstWave.ts`, from
`generateMetadata` and the page model) starts the entity, board, sections and episodes statements and,
on a request render, the live ones (`startLiveReads`, also from `SideEffectsRegion`, the first
per-request region, right after its `connection()`); the viewer's statement starts at the page's first
viewer hole (the click host's, rendered before the gate). Each region awaits only its own statement's
part (`_lib/loaders/bundles.ts`: one `"use cache"` body per content statement, a `cache()`d accessor
per part).

**Audit before (develop `c5fd003dc`), counted from the code's awaits and measured by
`podcastWaves.pglite.ts`:**

| Region | Awaited before | Reveals at (before) | Now awaits | Reveals at (now) |
|---|---|---|---|---|
| Nav, click host, welcome, entity skeleton fit | `params` → the gate | W1 | the entity statement | W1 |
| Hero | the gate → `PledgeSummaryLine` (the pledge totals + every hidden pair) inside the hero's boundary | W2 | the entity statement; the pledge line is its own boundary (the board) | W1 |
| Hero stats line, pledge figure, Kairon (live) | the gate, then `connection()` → counts (2 statements), the live pledge read (2) | W2–W3, after the cached stage | the live statement (the activity feed one of its parts), started in the first wave | W1 |
| Hero podium, topics card, fans card | the gate → the board (rank → people, page rows, total → newest voters: 3 waves) / topics / fans | W2–W4 | the board statement | W1 |
| Section list | the gate → `presentSections`: every usually-empty section's content check (the board's 3 waves, featured, episodes, fans, Highlights) | W4, one burst | the gate (the list maps the layout to boundaries at once) | W1, each section on its own statement |
| Spin / Swipe | the gate → Spin's 3 reads (+ the pool lookup, 4) → Swipe's 3 rankings → a thin deck's Spin again (3) → a slug→id read | W2–W5 | the sections statement | W1 |
| Featured Episode | the gate → the featured row → its 5 reads (breakdown 3, ratings 2) | W3 | the episodes statement (its reads are correlated columns) | W1 |
| Topics, Highlights, "You Might Also Like" | the gate → their reads (Topics' speaker names after its rows) | W2–W3 | the sections statement | W1 |
| Content skeleton fit (no box) | the gate → every section's check + pledge + featured → its breakdown | W4 | every content statement | W1 |
| `generateMetadata` | the gate → the og chain's page row → the CTA config | W3 | the entity statement (the og facts ride in it) | W1 |

Waves of an uncached first visit (layouts + page + `generateMetadata`): **7 waves / 35 statements
signed out, 7 / 37 signed in → 1 / 7 and 1 / 8** (the demo's busiest show; a show whose layout shows
Topics adds its viewer read as a second wave signed in, as on the nomination page). That second wave stays
by design (2026-10-22, the engineer): under the wave rule being revised (at most two waves, the top of the page in the first, the second reusing the first's connections): Topics (hidden by default, order 3, after the board and the Swipe) paints below the fold at
390 and 1440 px, while the viewer statement's top part (the nav's star) is in the first wave. The page's own first
wave on a warm server: **5 statements signed out, 6 signed in** (6 and 7 until the activity feed joined the
live statement, 2026-10-22), within the 10 connections production keeps open (services playbook §4,
rule 2a).

**Ranked fix list (all done here):**

| # | Await that gated | Rule broken | Fix |
|---|---|---|---|
| 1 | the section list awaited every section's content check | page.md §2 (list) | boundaries at once; each section renders nothing when empty (`SectionBody`), the skeleton fit hides its skeleton |
| 2 | every read after the gate keyed by the podcast id | services.md §4 rule 1 | slug-keyed statements (`IdRef`) |
| 3 | the first wave would be ~25 statements | services.md §4 rule 2a | five statements, one per region group and tier (six until 2026-10-22: the activity feed was its own) |
| 4 | the pledge line inside the hero's boundary | page.md §2 (hero) | its own boundary |
| 5 | live holes started after the cached stage | services.md §4 rule 2 | started in the first wave |
| 6 | the Featured Episode's reads chained on its row; Spin and Swipe chained 3–5 deep | services.md §4 rule 1 | correlated columns / one play statement |
| 7 | `generateMetadata` chained the og page facts | page.md §10 | they ride in the entity statement |
| 8 | three skeleton-fit line counts guessed from text length | page.md §5 | `textFit` at the boxes' real widths |

**The bundle map** (`services/podcasts/page.ts`, `gate.ts`; each part its owning service's builder,
mapped by its runner's mapper; the runners and Server Actions read the same builders):

| Statement (tier) | Service | Regions | Parts | Why grouped |
|---|---|---|---|---|
| entity (entity) | `getPodcastPageEntity` | hero, nav, head, the page model, the 404, `og:image` | the gate (`podcastGateColumn`: the row + hosts), the og facts (`podcastFactsColumns`: the show's row, the CTA config) | one key, one tier, land together |
| board (content) | `getPodcastBoard` | the pledge line, the hero's podium, topics and fans cards, the guest board, Featured Fans, JSON-LD, Kairon's presence | the board's first page (`nominationListColumns` with each row's 4 newest faces, `newestSignaturesQuery`, and its pledge offer's facts, `pledgeOfferPairColumn`, for its Vote's step), the show's money rows (`nominationPledgeTotalsQuery`, `paidBoostRowsQuery`), its hidden pairs (`hiddenPairsQuery`), Featured Fans (`podcastTopFansQuery`, where the hero card or the section shows them), the hero's topics (`topicRowsJson`, where its card is on) | the hero's and the board's content; one key |
| sections (content) | `getPodcastSections` | Spin, Swipe, Topics & Questions, Community Highlights, "You Might Also Like" | each where the layout shows it: the play bundle (`playColumns`: Spin's row and rankings, Swipe's newest, the pool lookup while the instance's copy is stale, the hidden pairs), Highlights' first page (`voicesPageColumns`), Topics' default rows, tab counts and the show's topic speakers' names, the picks' cards (`podcastCardsQuery` over `similarPodSlugs`) | the sections below the hero; one key |
| episodes (content) | `getPodcastEpisodes` | the Featured Episode, Latest Episodes | the featured row (`featuredEpisodesQuery`) with its counts, ratings, campaign guest, breakdown and discussion as correlated columns (the episode page's builders, `services/episodes/pageColumns.ts`), the latest page (`rssEpisodesColumns`) and the processed ones (`processedEpisodesQuery`), where the layout shows them | the episode sections; one key |
| live (live) | `getPodcastLive` | the stats line, the welcome's numbers and chips, the pledge figure, Kairon | the counts (`podcastCountsColumns`), the money rows and hidden pairs, the activity feed's first page (`podcastActivityColumn`, `listPodcastActivity`'s builder) | one hole family, per request; the feed joined it on 2026-10-22 (one pooled connection fewer), so the stats and pledge lines wait for the feed's scan (accepted: they are live holes that reveal after the cached stage anyway; the nomination page keeps its feed apart) |
| viewer (viewer) | `getPodcastViewer` | the star, Voted, the episode hearts, the Featured Episode's saves | the favourite, the voted nominees, the show's favourited episodes, the featured row's saves | one viewer's own state |

A section's part is read only where the show's layout shows it, decided inside the statement by the
same rule as the page model (`services/podcasts/layout.ts`, pinned by `podcastLayout.pglite.ts`).

```mermaid
flowchart LR
    slug[podcast slug] --> entity["entity: gate · og facts"]
    slug --> board["board: guests · money · fans · hero topics"]
    slug --> sections["sections: Spin · Swipe · Topics · Highlights · similar"]
    slug --> episodes["episodes: featured + its reads · latest · processed"]
    slug -- request render --> live["live: counts · pledge figure · activity"]
    slug -- viewer hole + session --> viewer["viewer"]
```

**Reveal order** (`podcastReveal.pglite.ts`, each statement's round trip set apart, signed in, every
section shown):

| Region | Completes at |
|---|---|
| hero, nav, the list's frame, the entity skeleton fit, Share | the entity statement |
| the pledge line, the head, Guest Leaderboard, Featured Fans | the board |
| Spin, Swipe, Topics & Questions, Community Highlights | the sections |
| the Featured Episode, Latest Episodes, the content skeleton fit | the episodes |
| Kairon, the stats line, the pledge figure (live holes) | the live statement: its slowest part, the activity feed (accepted cost, 2026-10-22) |
| Voted, the star, the welcome, the hearts | the viewer's |

**Proof.** Byte parity of every part against the frozen reads before them, through both drivers:
`podcastOracle.pglite.ts` (`_oracle/podcastPage.ts`, every demo show and the live seed's),
`podcastEntity.pglite.ts`, `play.pglite.ts`, `nominationListParity.pglite.ts`, `gridTotals.pglite.ts`,
`rankingVariants.pglite.ts`. `EXPLAIN` at volume was not run (the engineer's change of plan,
2026-10-21: only where a new statement looks suspect); the statements reuse the existing builders, and
the play bundle runs 3 rankings of the show where the separate reads ran 5–7.

**Numbers:** measured at the end (the coordinator's run across every page).

### Reads

Every read is a part of one of the page's statements ("The data path" above, the bundle map). Event
banner: `nextPodcastEvent(slug, now)` over `constants/podcastEvents.ts` (live: the clock). A "More"
swap reads its page by the show's id (`listRssEpisodes`, `getPodcastBoard` past the first page).

Nothing is invalidated (caching playbook §6): the cached tiers refresh every 5 minutes, live and
viewer reads are per request. Which region is which: Working notes.

**A hidden nomination is on no list and in no count (2026-10-15).** A pair an admin hid
(`page_config.hidden`, the rule the nomination page 404s on) is out of the leaderboard and its
nominee total, the hero's numbers, the similar-pod cards, Featured Fans (its signatures score
nobody), the pledge-summary line and the live band. Drizzle: `notHidden` in the board's ranking, the
counts, the cards and Featured Fans; the pledge line drops the show's hidden pairs read in the same
statement (`hiddenPairsQuery`), Spin and Swipe the hidden pairs read in theirs. The band matches the guest by handle, so a hidden X-less guest's vote can
still show there. An admin sees the pair on its own page only (`HiddenPreview`), as on the browse
pages. Tests: `services/__tests__/pglite/hiddenNominations.pglite.ts`, `_lib/__tests__/hidden.test.ts`.

### v2 caller spec

| Field | Podcast gate |
|---|---|
| Today | `services/podcasts` `getPodcastPageEntity` (Drizzle, one statement with the og facts) |
| Subject | `slug` |
| Fields rendered | id, name, slug, description, hero_title, hero_description, image_url, seo_image_url, categories, tags, host, social_links, page_config, feed_url, updated_at, author.name, `hosts` (embedded `podcast_hosts` → profiles, same read; [podcast-hosts.md](../features/podcast-hosts/architecture.md)) |
| Critical | yes |
| v2 family | `get_podcast_page_gate` (2a) |
| Implied index | `podcasts (slug)` unique: exists |

Gaps: none open for the page's reads (2026-10-21): every slice is its owning service's builder in one
of the page's statements ("The data path"); `get_podcast_page_bundle` remains only the failed gate's
fallback.

### Writes and dialogs

One island, `_components/islands/ActionHost.tsx`, on the shared `useDelegatedClicks`
(`app/_shared/islands/`): each `data-action` is routed in the browser (`_lib/pageActions.ts`
`runPodcastAction`) to its shared Server Action (`guard` → `callService`, captured on the server),
its envelope read as the click's result, then a toast / `router.refresh()`; dialogs are lazy chunks of
App Router code (shared ones in `app/_shared/islands/dialogs/` and `app/_shared/share/`). No optimistic state: the button shows `data-pending` until the server answers.

| Control | Hook | Target |
|---|---|---|
| Nav star | `action("podcast-favorite")` | the shared `setPodcastFavorite`; `podcast_v1:favorite_toggle`; signed out → "Sign in to favorite", then the favourite goes through (the original's pending action) |
| Topic upvote | `action("topic-upvote")` | `toggleTopicVote` (shared); `nominations_v1:topic_upvote` `surface: podcast_page`; then the share sheet; signed out → sign-in dialog |
| Episode heart | `action("episode-save")` | the shared `setEpisodeSave`; `episode_v1:save_toggled`; signed out → sign-in dialog |
| Share buttons (nav, hero, activity, topic rows, episodes, spotlight, fans) | `dialog("share", { context })` | `UniversalShare` (rally step) or `V3ShareModal`, as `handleShare` picks |
| Share this podcast grid | `share(platform)` | `useShare` chokepoint |
| Leaderboard "+N" / voter stack | `dialog("voters")` | `VotersModal` |
| Suggest a topic, Ask the Host | `dialog("suggest-topic")` | the original's `AtomicTopics` (direct create, AI suggestions, pre-filled for Ask the Host); signed out → sign-in dialog |
| Claim | `dialog("claim")` | `ClaimModal` |
| Submit Highlight | `dialog("submit-highlight")` | the Pages route's `SubmitHighlightModal`, unchanged; signed out → sign-in dialog, then the form; a submission refreshes the page |
| Vote, row share, Nominate a Guest, `#vote` | links / a hash | `/nominate` (quick / rally / nominate entries); a row's Vote links the step the flow opens (each row's pledge offer, read in the board statement: `pledgeOfferPairColumn` per row); the welcome's "Nominate a guest" is a link too |

### Admin tools removed

The Admin Hub island sits last in the section nav; it decides client-side whether to show itself (a dLogos admin or a manager of the podcast — [page-rpc-redesign.md §10](../archive/2026-10-app-router-docs/page-rpc-redesign.md)). The page model carries no `isAdmin`.
The inline tools are inventoried in [app-router-finalization.md F3](../archive/2026-10-app-router-docs/app-router-finalization.md#f3-admin-hub-entry-point).

### Deviations from the Pages route

Most are the Pages route's first paint differing from what its own client refetch then shows
(its SSR seed is the bundle's, which omits fields the routes return); the App Router page
renders the routes' answer from the first byte.

- **Leaderboard status** is the shared `NominationStatusBadge` (also on the speaker board): the admin's
  status and the podcast index's detected appearance, decided at read time by `nominationBadge`;
  "Appeared · date" opens our episode page. The row's `appearance` rides the board statement
  (`nominationListColumns` → `latestAppearancePerPair`).
- **Leaderboard "Tags" column** shows the nomination's own tags (`podcast_nomination_metadata.tags`)
  where the Pages route's "Category" column shows the first derived category. The category filter
  is unchanged (still the derived categories).
- **Leaderboard money badges** and the tag chips show at once (the SSR seed rows carry no
  pledge / boost totals or nomination tags). Each badge's top-contributor hover is
  the `ContributorsHover` island (same public reads, first open only). On mobile they are not drawn: the original's
  `hidden xs:inline-flex` names a breakpoint that doesn't exist, so the intent is hidden (its
  module CSS wins the cascade and overflows the card once the figures arrive).
- **Leaderboard voters** are each row's latest four. The route reads every signature of the
  page's nominees and keeps four in JS, which on JRE is PostgREST's 1,000-row cap (200 KB,
  3.4 s): lower rows get no voters there.
- **Trending** sort keeps rank order, as in the original (no `days` window, so every
  `trendDelta` is 0). A category no loaded row carries (a stale link) shows everything.
- **Topics**: the Featured tab shows when a row is featured (the seed rows have no
  `is_featured`); a tab whose head count failed shows no number (never 0; the cached totals are
  then held seconds, and the side effect that seeds topics for a show with none skips it);
  "for <speaker>" shows names (the original's per-handle profile search fails
  under its rate limit and shows handles). Ties in Top votes keep the RPC's order.
- **Similar pods** count nominees from `nomination_signatures`; the batch-stats route counts
  the deprecated `podcast_nomination_votes` (JRE's neighbours: 6 / 22 vs 14 / 48).
  A count not known (still streaming, or its read failed) keeps its space and shows nothing; the
  original showed 0, and without the pooler a timed-out count was held as 0 for 5 minutes. Now
  such an answer is held seconds (`_lib/loaders/similar.ts`).
- **Podcast art** (hero, similar pods, the podium on a speaker page, the panel form, the episode
  cards, the event banner and the event page) is the shared
  `ShowArtwork` (2026-10-15): a show with no artwork, or whose artwork fails,
  shows its initials tile in the purple border, in the same box. The original showed one letter in
  the hero and a missing file (`/images/podcast-placeholder.png`) in similar pods.
- **Featured fans**: equal-points ties can order differently (JS scan vs the bundle's SQL).
- **Episodes**: a show with none draws no section (the original draws a header over an empty
  grid). The spotlight's YouTube iframe is `loading="lazy"`.
- **Community Highlights**: links after media in All, plus an Others tab; rows keep the API
  order (the original's `MediaGridBase` re-sorts oldest-first); the collapse wraps the list.
- The retired Dive Deeper section has no nav pill (the original shows one that scrolls nowhere).
- **Same-height cards** (2026-10-14, for the skeleton fit): a phone's board card always holds two
  name lines and the tag line (a shorter name centres in it; the original's `line-clamp-2` lost to
  `block`, so long names took three lines), and an episode card always holds two title lines and
  one guest line (clamped).
- The pledge-summary line renders server-side whenever the show has pledges.
- A signed-out topic upvote opens the sign-in dialog; the original's is a silent no-op (the page
  passes `ShapeDiscussionSection` no `onAuthRequired`). A signed-out suggestion's dialog says
  "Sign in to suggest a topic" (the original falls through to "Sign in to vote").
- No sr-only crawlable lists (every first page is server-rendered). `pd.jpg` and the admin's SEO default
  (`pdd.jpg`) are minted by `ShareImageGate` (fire and forget: the draw route draws a missing image). The client `useAutoSeedMissingInfo` isn't run; its
  taxonomy half runs on the server instead (`seedMissingTaxonomy`, see seeding.md "Passive auto-seed"),
  and so does the topics seeding ensure (an empty show asks ops-runner, as `getServerSideProps` does).

### Develop parity: page play, podium, welcome (2026-09-29)

Ported from develop (`d81bcabee..b45e457f8`, [page-play.md](../features/page-play/architecture.md)):

- **Hero**: the stats card became a stats line under the description (`HeroStatsLine`, zeros left
  out, `hero_sections` "stats" still gates it); the top-three podium over the CTA
  (`app/_shared/sections/play/TopThreePodium`, rank medals, from the board's first page, shown only
  when the Guests board is); the activity ticker left the hero.
- **Live block** under the hero (then `_components/PodcastPlayBlock.tsx`; since `0060f6a1f` three layout
  sections, next heading): the live band
  (`app/_shared/sections/play/LiveBand`, streamed with the activity read, the hero's activity-feed
  setting, chip share + "All activity" through the page's dialogs) joined onto the show's Spin
  (`SpinMini`, a client island under `PlayQueryHost`).
- **Board**: the show's Swipe under it (`PageSwipe`, outside the collapsible body as in the
  original); a vote from Spin / Swipe lands at once (`BoardVoteGlow`: count +1, glow + pop, then
  `router.refresh()`). Rows carry `data-board-key`, counts `data-board-votes`. The "Tags" column is kept.
- **First-visit welcome** (`_components/PodcastWelcome.tsx` → `app/_shared/welcome/PageWelcomeHost`),
  streamed with the stats (a failed count is passed as unknown: `HeroStats.known`), follow state and
  activity. Since 2026-10-14 (engineer's decision) it decides only after the window `load` event, the
  next idle callback and the 900 ms settle (`afterPageLoad`), and its mascot art is lazy: an overlay
  that never competes with the page or becomes its largest paint (Working notes, "Skeleton fit").

Deviations: a vote that starts a new nomination gets its row with the refresh, not an optimistic
"New" row; the Spin / Swipe sign-in is the App `SignInDialog` (no pair preview); the SSR response's
`Vercel-Cache-Tag: podcast-<slug>` is not set (the page is `no-store`; caching is F8).

### Develop parity: play modules as layout sections (2026-09-30)

Ported from develop `0060f6a1f` (the non-admin parts; View as a fan is the Admin Hub's):

- **Kairon, Spin and Swipe are registry sections** (`_components/sections/PlaySections.tsx`), in the
  order and visibility `page_config` gives them: by default Kairon and Spin open the page (orders
  -2, -1, so layouts saved before them are led by them too) and Swipe follows the board. No nav pills,
  no divider, bottom padding only (the original's classes). No skeleton while they stream, and a
  failure renders nothing (`failQuietly`). The fixed `PodcastPlayBlock` / `LivePlayBlock` are gone;
  the Spin stands in its own slab (`PageSpin`), the band is no longer joined onto it, and the Swipe
  left `LeaderboardSection` (whose frame is plain `SECTION_FRAME` again).
- **One merge.** `resolvePodcastSections` is now `buildPodcastLayoutRows` (what `V3PodcastPage` and
  the admin Layout card read) plus first-wins dedupe; a stored row without `visible` counts as
  visible, as on the Pages route.
- **Kairon's old hero flag.** Until an admin saves the `activity_chiron` row, the hero's
  activity-feed setting still hides it (`pageModel.ts` `kaironOn`, the original's `kaironSet`); the
  model drops the section then.
- **Headings.** Spin and Swipe take the admin title / subtitle overrides; a cleared subtitle shows
  none (`subtitleOr`), and `SpinMini` / `PageSwipe` render no subtitle line when it is empty.
- **Swipe fill.** A page deck under 12 of its own nominations is topped up to 30 with new pairings
  for the show (`services/spin` `loadSwipeDeck` + `newPairings`, shown last with a "Be the first" chip,
  no nomination-page links until voted); a right swipe creates the nomination. Came with the merge.

### Verification (migration §17, perf §9), 2026-09-24

| Check | Result |
|---|---|
| Screenshots 390 / 768 / 1440, signed out + in, light + dark | At parity (differences under Deviations). At 768 the table overflows its box — so does the Pages route's (863 px table in 718 px). |
| Crawler (Googlebot UA) | **Blocked on F1**: 142 `S:` segments, and Next streams the `<title>` / meta into the body for Googlebot (byte 213 k). Canonical, `og:image`, description and the JSON-LD graph (series, breadcrumb, 12 nominees) match the Pages route. Twitterbot gets the head. |
| Headers | `private, no-store, must-revalidate`; `X-Robots-Tag: noindex, nofollow` |
| Pages tree | No change under `pages/`, `components/`, `hooks/` against the branch base |
| Navigation / flows | Every outbound link is `SiteLink`; the nominate flow's Close returns to `/podcasts/…` |
| Deep links | `#topics`, `#shape`, `#highlights`, `#community`, `?f=episodes` land on their section (after the streaming hold) |
| JS disabled | Header, nav, hero and section skeletons: a coherent shell; streamed sections need JS (F1) |
| Analytics | Every action's capture listed under Writes and dialogs |
| Types / build / tests / lint | Clean / green / 137 of 137 targeted tests, demo coverage green / no new errors |

### Known issues and open items

Nothing here blocks merging this page (it is `noindex`, parallel to the Pages route); the first four
block the cutover and live in [app-router-finalization.md](../archive/2026-10-app-router-docs/app-router-finalization.md).

| Item | State | Where |
|---|---|---|
| Crawlers get streamed fragments (Googlebot: 142 `S:` segments, `<title>` in the body) | Open; one fix for every App Router page | F1 |
| The podcast card is not drawn on first App Router visit | Done: `ShareImageGate` asks the draw route on the first visit | F2 |
| Admin Hub in the section nav (lazy, admin-only); inline admin tools are dropped | Entry point done; tool coverage open (inventory in F3) | F3 |
| A page-wide capture audit in PostHog | Open (captures wired, unverified in PostHog) | F4 |
| **Vote on Michael Saylor (staging) opened the speaker picker.** `GET /api/v2/profiles/[identifier]` resolves an X handle / username before a slug, and a nameless duplicate profile has the handle `@michael-saylor-62a357`, so the flow could not lock the pair. **Fixed on the App Router side**: the flow's `loadSpeaker` falls back to a direct `profiles.slug` read when the route answers with another profile. The route itself (Pages side) is unchanged, so the Pages flow and any other caller still hit it | Fixed for App Router; route logged | tech-debt.md |
| Submit Highlight on the nomination page still links to the Pages route | Open (the podcast page opens the dialog in place) | F6 |
| No sr-only crawlable lists; every section's first page is server-rendered instead | Decided | Deviations |

### Measurements

| When | What | Result |
|---|---|---|
| 2026-09-24, staging, from the dev machine | `get_podcast_page_bundle` JRE / Modern Wisdom / sparse | 1.0–2.7 s / 1.4–2.6 s / 0.33–1.2 s |
| same | Gate read | ≈ 1 RTT (330–400 ms), 2 s under staging load |
| same, local `next start` | JRE first byte, warm | 0.7–2.2 s (the gate); the stream completes in 5–14 s on a loaded staging DB |
| same | JRE document, raw | 1.29 MB → **1.11 MB** after the class sweep (leaderboard, nav pills, FanStack by position) and fixed-size avatar srcsets; Pages 895 KB |
| same | JRE document, gzip | 143.5 KB → **136 KB**; Pages 59 KB (its HTML carries fewer sections; the rest arrive as JS) |
| same | JS on load (encoded) | **384 KB** in 30 scripts (the nomination page: 376 KB); Pages 1.55 MB by load, 2.77 MB by network idle |
| same | CSS / images on load | 57 KB / 81 KB; Pages 113 KB / 116 KB |
| same | CLS | 1440: 0.0075 (the pledge-summary line and hero cards streaming in above the Saylor card); 390: 0. Pages: 0 signed out, 0.039 signed in |
| same | Unknown slug | HTTP 404 after one gate round trip |

### Strengths & weaknesses

- **Strength:** the head and hero depend on one tiny read, so nothing slow sits in front of
  first paint; every section fails and streams on its own, and each per-viewer bit is its own
  boundary.
- **Strength (2026-10-21):** one wave by the slug; each region reveals on its own statement
  ("The data path").
- **Weakness:** a statement's regions reveal together (the board's hero cards with the board); the
  sections statement's database time is the sum of its parts (the play rankings, Topics, Highlights).

```mermaid
sequenceDiagram
    participant Page as page.tsx (static frame)
    participant Regions as regions (own Suspense each)
    participant Cache as cached reads (gate, sections)
    participant Holes as live / viewer holes
    participant B as Browser
    Page-->>B: frame + region skeletons (App Shell, CDN)
    Regions->>Cache: await params, page model, cached reads
    alt missing
        Regions-->>B: 404 for HTML-limited bots (generateMetadata), 200 + noindex for browsers
    else saved URL
        Cache-->>B: hero, nav pills, sections in the saved HTML (hidden blocks)
        Holes-->>B: counts, live band, star, Vote/Voted, hearts streamed per request
    else first visit
        Cache-->>B: each region replaces its skeleton as its reads land
        Holes-->>B: per request
    end
```

## Working notes

### A dead live feed lists no episodes (2026-10-22)

- Production (`main`) drew "Latest Episodes couldn't load." on 4 of 6 sampled podcast pages (hackers
  podcast, The Cricket and Seagull Fireside Chat, Vacaville church of Christ - Sermons, IMR: Extras:
  HawaiiVog), every visit: each show has a `feed_url`, no synced episode and a feed that no longer
  answers RSS, so `GET /api/v2/podcasts/[id]/episodes-rss` answers 500 and main's loader throws.
- This branch lists such a show from its live feed inside the episodes bundle (`toRssEpisodesPage`).
  It never drew the failed state, but a dead feed threw inside the bundle: the read was held for
  seconds, the URL's runtime save failed on every visit and the feed was fetched again each time.
  The bundle now passes `liveFeedOrNone` (`services/episodes/catalog.ts`): a dead feed (error status,
  not RSS, no answer within `PAGE_FEED_TIMEOUT_MS`, 2 s) lists no episodes, cached in the content tier,
  and Latest Episodes draws no section, like any show without episodes. A hanging feed costs a
  never-synced show's first render at most ~2 s (it was the sync's 10 s). The "More" read
  (`loaders/episodes.ts`) goes through `listPageRssEpisodes`, the same way. The admin picker
  (`listRssEpisodes`) and the legacy `episodes-rss` route keep the throw and their 10 s timeout.
  Tests: `services/__tests__/pglite/podcastDeadFeed.pglite.ts`, `_lib/__tests__/bundles.test.ts`.

### A failed live read keeps its line (2026-10-15)

- On a preview, `get_nomination_pledge_totals` answered a Supabase 502 (a Cloudflare page); the live
  read degraded to null, which `LiveLine` read as "no pledges" and drew nothing: the cached line
  vanished, a 28 px shift. `loadLivePledgeSummary` now answers like the cached read
  (`{ summary }`, `summary: null` for a show without pledges, `null` for a failed read), and a
  failed read draws the cached figure, the same line as the hole's fallback. Only a read that
  answers "no pledges" drops the line (`_components/__tests__/pledgeSummaryLine.test.tsx`).
- A hole whose content is empty is a legal resume (the Suspense boundary is on the tree, React
  fills it with nothing), so the empty line did not cause the same request's "Couldn't find all
  resumable slots" or the browser's #418; that needs the replayed tree above a hole to differ
  from the saved shell.

### Image requests under the firewall limit (2026-10-15)

- A firewall rule allows 50 `/_next/image` requests per 10 s per visitor; the JRE page fired
  ≈ 105, mostly JS warm-ups. Now the page's Spin warms only the 10 faces that gate its first spin
  and Swipe 4 per round, both near the viewport and idle, at most 4 in flight, never retried
  (`app/_shared/islands/warmImages.ts`, page-play architecture); YouTube thumbnails ask for
  `hqdefault` only; "You Might Also Like" takes each show's artwork and host from its row
  (initials on the tile when none or when it fails; it pointed at a missing placeholder,
  `unoptimized`); 384 is no longer listed twice in `next.config.js`.
- **Measured** (Playwright, local `next start`, staging, image requests in the first 10 s, no
  scroll / scrolling the whole page): JRE 1440 76 → 37 / 96 → 61 · JRE 390 79 → 39 / 88 → 48 ·
  `/profiles/joe-rogan-444644` 1440 45 → 27 / 52 → 46 · 390 40 → 20 / 44 → 35. Retries 1 → 0.
  What is left when scrolling at 1440: ≈ 36 small avatars (32–64 px, the same faces at several
  widths) and the Swipe cards at 828 px.
- **Follow-up (2026-10-15).** The scroll above stopped at 4,000 px: the first-visit welcome locks
  the page's scroll. Closing it and reaching the bottom by 8.5 s, the page fired 85 (1440) / 77
  (390). Three changes:
  - **One width per small mark.** `AvatarPhoto` asks every fixed mark up to 64 px at
    `MARK_REQUEST_PX` = 64 (srcset 64 at 1x, 128 at 2x; both in `imageSizes`), and the footer
    strip uses the same width, so one face drawn at 24, 32, 48 and 64 px is one URL. 64 because it
    is the largest small mark (the hero ring, the podium's first place): 128 at 2x keeps every mark
    sharp on a 2x screen, where 48 would blur the 64 px ones; a 3x phone gets 128 for marks of 48
    px or less, as before. The footer's riders keep 96 (drawn up to 76 px).
  - **Warm-ups wait for a section that holds the screen.** Spin's 10 faces, Swipe's cards ahead and
    its 4 shuffle faces, and the footer constellation's 14 pictures start only after their section
    has held half the screen (or half the section) for a second, then an idle moment
    (`useSettledAndIdle`). A visitor scrolling past fetches none of them.
  - Swipe's two cards on screen stay at 828 (a ~420 px card at 2x).
- **Measured** (local `next start` on staging, DPR 1, whole page in 10 s, welcome closed): JRE 1440
  85 → 62, 390 77 → 45; `/profiles/joe-rogan-444644` 1440 49 → 41, 390 46 → 30. No scroll: JRE
  1440 41, 390 25. At 2x the marks ask 128 (JRE 1440, 63 requests). What stays at 1440: 54–56
  distinct pictures, one request each (≈ 32 faces, 13 riders, 6 episode covers, 3 YouTube
  thumbnails, the share card, the hero and similar-pod artwork): the floor for this page, so it
  stays above 50 for a visitor who scrolls all 9,600 px in 10 s (tech debt below).

### The viewer's own state: server viewer holes (PR 12)

- Viewer slots (`ViewerSlot`, rendered on the server by `podcastViewerHoles`, `_lib/viewerHoles.tsx`):
  `action-host` (the click host with `isSignedIn`), `star`, `vote:<nominee>:<m|d>` per board row
  (Voted), `episode-heart:<id>` per card (one read for the list's `ids`), `episode-saves:<id>` (the
  featured episode's hero, shared with the episode page,
  `app/_shared/sections/episode/viewerHoles.tsx`), `shape` (topics with the viewer's own rows and
  upvotes), `welcome` (nothing while pending; never for a follower). A renderer returns null to
  keep the signed-out control. The leaderboard and episodes swap actions wrap their bodies in the
  same `ViewerHoles`; the topics swap action reads the session itself.

**Architecture v2 (PR 7, 2026-10-09).** The nomination pilot's final recipe (frame first) applied
to this page.

- **The gate is a Drizzle service** (`services/podcasts/gate.ts`, `getPodcastGate`): one relational
  query, `podcasts` by slug with `podcast_hosts` → profiles. The loader caches the row in the
  entity tier: a miss
  is held seconds, and so is a failed read (`unavailable` → the bundle fallback, uncached).
  `generateMetadata` calls `notFound()` on a missing podcast; `generateStaticParams` returns
  `SAVED_PAGES.podcast.params()` (`app/_shared/lib/savedPages.ts`): the most-voted show, picked at
  build, or the not-found sample when the pick fails (caching playbook §4). Links never prefetch:
  the first tap to a podcast waits for the server, later taps show the shell at once (caching
  playbook §7).
- **Frame first.** `page.tsx` is synchronous: claim band, the nav bar with Back to Podcasts
  (`SectionNavFrame`, split from the shared nav), the hero's anchor and `<main>`. Every region
  awaits `params` inside its own Suspense (`_components/regions.tsx`, skeletons in
  `_components/skeletons.tsx` and the registry). The page-wide `PageSkeleton` is gone.
- **Two models.** `loadPodcastPageModel(slug)` builds the request-free model from the slug and the
  cached gate (`SITE_URL`, `isPledgingUiHost(DEPLOYMENT_HOSTNAME)`, the default URL state; no
  identity, User-Agent or Host) and starts the cached wave. Holes read the request through
  `_lib/liveModel.ts` (`connection()` first); the viewer reads answer for `model.viewer`, set only
  in the page's viewer holes.
- **Live counts** read `services/podcasts` `getPodcastCounts` (distinct nominees, every signature
  as votes, private ones included, topics on Drizzle).

| Region | Tier | Boundary (fallback) |
|---|---|---|
| Claim band, nav bar, Back to Podcasts, hero anchor | static | none |
| Nav pills, share, Admin Hub island | entity, cached | `nav` (pill bones) |
| Favourite star | viewer slot | the unfilled star |
| Hero: artwork, name, hosts, chips, description, CTA | entity, cached | `hero` |
| Hero podium, topics card, fans card | content, cached (nested) | podium / rows bones |
| Hero stats line | live hole | stats-line bones |
| Pledge-summary line | content (whether it shows, saved figure); the figure live (a failed live read keeps the cached figure) | `pledge-line` bone in the hero's fallback; the cached line |
| Event banner (`PanelWidget`) | live hole (the clock), only on shows with events | `panel` |
| Section list (order, visibility, empty checks) + "You Might Also Like" | entity / content, cached | every section a rich show renders (from the registry, default order) + `similar` |
| nominations, shape, voices, spotlight, episodes, community, share, spin, swipe | content, cached | each section's skeleton |
| Kairon (live band) | live hole | `kairon` band |
| Vote / Voted, episode hearts, featured saves | viewer slots | the signed-out control |
| JSON-LD | content, cached | none (no output) |
| Click host (`ActionHost`), first-visit welcome | cached (sign-in from the shell's viewer); viewer slot | the anonymous host; none |
| Taxonomy and topics seeding, episode catalog sync, share card | per request (`connection()`) | none (no output) |

- **Loaders by tier.** Gate, og:image variant (entity); board, hero topics, top fans, featured
  episodes and their reads (the shared episode reads' new cached variants), episodes and the
  processed list, similar-pod counts, the pledge summary (content) are `"use cache"` with
  `cache()` outermost, a failure held seconds inside (`nullOnFailure`) and the degrade outside
  (`degradeTo`, `rethrowNextErrors` first). Latest
  Episodes no longer calls its route over HTTP (that reads the request's headers); the route's
  table read is made inside the cache. The catalog sync no longer calls the route either:
  `SideEffectsRegion` runs `services/episodes.refreshEpisodeCatalog` in `after()`: it does nothing
  while `app_configs.episode_catalog_sync_mode` is `off` (paused since 2026-10-30 for production load,
  `deploy.md`, "The episode catalog sync's switch"); otherwise one `UPDATE`
  claims the sync in the database when the show is due (never synced, or over 6 h), so one visit
  across every instance syncs and the rest write nothing, then the feed sync, which skips unchanged
  rows; a failure is logged and never reaches the render (2026-10-15; claimed in the database
  2026-10-29, after a per-instance throttle let crawlers re-sync shows from every instance:
  [services.md](../playbooks/services.md) §9, "Production scale").
- **URL state on hydration.** Cached sections render their default state; `SwapRegion`'s
  `urlState` applies `?nominations_*`, `?episodes_page`, `?voices_*`, `?shape_*`, and
  `viewerState` re-renders Topics once for a signed-in fan (own rows, upvotes).
- **Prefetch stays off.** Every internal link is `SiteLink` (the hero's and the board's
  Nominate links were bare `next/link`).
- **Static App Shell.** The route's App Shell is static (`export const ensureStatic = "shell"`, 2026-10-22): the root prefetch gets the saved page's page segment from the CDN, keyed by the target, never a per-source-page runtime render; the viewer holes still stream in the page's own response ([caching.md](../playbooks/caching.md) §7, "One shell kind").
- **Saved pages hold every section.** React sends each finished region as a hidden block plus a
  reveal script (page playbook §14); the saved HTML carries the hero and every section's text.
  JavaScript-off readers see the frame and skeletons (accepted, as on the nomination page).

Measured (`next start`, staging data via the Supabase fallback, signed out; before = PR 7's
one-boundary page, which read cookies first and so was rendered per request):

| | Before | After |
|---|---|---|
| `next build` | `◐`; JRE prerender logged 4 "fetch() rejects" failures (gate, bundle) | `◐`; none for this route |
| Saved JRE, first byte: browser / Googlebot / GPTBot | 4–9 ms / 4 ms / 580–850 ms | 5–6 ms / 4–6 ms / 50–310 ms |
| Saved JRE, document (raw) | 2.2 MB, rendered per request | 2.7 MB from the saved page (297 KB gzip) |
| Saved JRE, `<title>` for browsers and Googlebot | streamed at 578 KB | in `<head>` at 9 KB |
| Saved JRE, h1 + hosts / Guest Leaderboard / Latest Episodes / Topics, bytes into the HTML (browser) | 620 / 702 / 723 / 1569 KB | 96 / 178 / 395 / 334 KB (hidden blocks) |
| Same for GPTBot | 73 / 702 / 723 / 1557 KB | 89 / 171 / 388 / 326 KB |
| Unsaved show (Tim Dillon): first visit / after ~12 s, h1 at | n/a | 685 KB (App Shell, streamed) / 91 KB (saved, 4–5 ms first byte) |
| Runtime "fetch() rejects" + `[podcast] … failed` lines, same curls | 128 + 64 | 0 + 0 |
| check:skeletons, JRE 1440 / 390 | no markers | every region within 1 px, except Swipe and Topics, which JRE's stored layout swaps (667 / 884 px); held page 9,092 / 13,062 px vs final 9,092 / 13,061 (was 6,431 / 10,025: the pledge line, Topics, Highlights, Featured Fans and "You Might Also Like" had no skeleton) |
| check:skeletons, carl (sparse) 1440 / 390 | no markers | nav and hero tops exact; hero 27 / 55 px shorter, no pledge line; the list collapses below the fold (no Topics, Highlights, Fans, similar pods; a short board) |
| CLS, 4× CPU + Fast 3G, JRE 1440 / 390 | 0.0004 / 0.0001 | 0.0004 / 0.0001 |
| CLS, Theo Von 1440 / 390 | 0.0003 / 0.0006 | 0.0003 / 0 |
| `/podcasts/nope-000000`: Twitterbot / GPTBot / browser | 404 / 404 / 200 + noindex | 404 / 404 / 200 + noindex |

### Skeleton fit: each show's own skeletons (2026-10-14)

`check:skeletons` on a saved page holds every reveal, so it measures each region's outermost
fallback. The section list rendered from the show's layout sits inside the list region's boundary,
and React outlines every finished boundary over 500 B (page playbook §14): a per-show list inside a
boundary is never what the reader sees first; the list's default fallback is. So the frame keeps its
static skeletons and two holes fit them through CSS variables on `[data-podcast-page]`:

- **`SkeletonFitEntityRegion`** (entity: the cached gate by slug): the section order (`--sk-o-<id>`),
  what the layout hides (`--sk-d-<id>: none`, "similar" without picked pods, the event `panel` on a
  show with events), the hero's social rows (`--sk-soc`), hosts line, chip rows (`--sk-d-chips`,
  `--sk-ch-m/-d`), description lines (`--sk-dl-m/-d`, at most two) and "More" per breakpoint
  (`--sk-more-m/-d`, `descriptionMore`; the hero's own first paint reads the same answer), stats line,
  podium, and the board subtitle's phone lines (`--sk-nom-sub`, `_lib/headings.ts`). The hero's
  skeleton has the hero's own margins (title, hosts, chips, description, stats; podium, button).
- **`SkeletonFitContentRegion`** (content: the sections' cached reads, `_lib/fitContent.ts`): the
  sections with nothing to render, the pledge line, and the height of each section whose size follows
  its data (2026-10-21): the board (`--sk-nb-m/-d`: its rows, money badges, Frontrunners card, Show
  more), the Featured Episode (`--sk-sp-m/-d`: per episode the artwork column with its stats and
  campaign line, the title column with its title lines, chips and player, the glance's chapters and
  cards) and Latest Episodes (`--sk-er-m/-s/-d` card rows and `--sk-ex-m/-d`; the cards' squares come
  from a container query, so any phone width fits). Each adds the header's difference from the
  skeleton's (`headerDelta`: subtitle lines, the board's phone Nominate). Every text height is a
  `textFit` line count at the box's width.

Each `<style>` stays under 500 B, so React inlines it in the saved page (pinned by
`_lib/__tests__/skeletonFit.test.ts`); an unknown show's App Shell keeps the defaults. The
mechanism (slot styles, order and hide variables, the `<style>` hole) is the shared
`app/_shared/lib/skeletonFit.ts` since 2026-10-14 (pattern approved, page playbook §5); the show's
own values stay in `_lib/skeletonFit.ts`. Regions whose
height depended on text wraps were made one height (Deviations: same-height cards); the Featured
Episode's skeleton sizes itself (hero block + glance block) instead of a fixed body height.

| `check:skeletons`, `next start`, staging data, 1440 / 390 | Before | After |
|---|---|---|
| Dwarkesh (default layout), signed out | 27 failures: hero 38 / 58 px short; shape, voices, community, similar "gone"; spotlight, episodes, share 1,491–2,989 px off | every region within 4 px (max 3) |
| JRE (stored layout), signed out | 20 failures: swipe +637 / +919, shape −346 / −371 (Topics above Swipe), board −30 / +36 | every region within 4 px |
| Dwarkesh, signed in | as signed out | within 4 px; CLS 0.0023 / 0.0002 |
| JRE, signed in | swipe +637, shape −346, board −30 / +36 | within 4 px; CLS 0.0006 / 0.0001 |
| JRE after the fit moved to `app/_shared/lib/skeletonFit.ts`, signed out / in | — | within 4 px; CLS 0.0002 / 0 and 0.0002 / 0.0002; the footer strip 60 / 60 px (0 px off) |
| Demo JRE, Lex Fridman, Acquired, signed out and in (2026-10-21, the data path + content heights) | hero 26 / 66 px, board 1,141–1,310 px, Featured Episode 45 px, Latest Episodes 622 / 2,700 px off | all 54 regions each way within 1 px; CLS 0–0.0009 |

Signed in and signed out render the same order: both follow the show's layout, and JRE's stored
layout (Topics above Swipe) was the "signed-in" difference. Signed-in walk (1440 / 390, light and
dark): Voted, the favourite star (toast, "Unfavorite podcast") and an episode heart render and
toggle. Found and fixed: Voted never showed for a viewer whose signature carried no address or a
differently-cased one (it matched the address only). Found and logged: the phone board card starves the
name (Tech debt). (A heart's write matched the viewer by address: resolved 2026-10-14, the episode
route doc's "Skeleton fit" walk.)

Lighthouse, mobile, `--preset=perf`, JRE on the branch's Vercel preview, median of 3:

| Preview | Score | LCP | TBT | CLS | Bytes |
|---|---|---|---|---|---|
| `de0b4b0ff` (before) | 38 | 16.5 s (the welcome's mascot) | 3.4 s | 0.0001 | 14.3 MB (a 7 MB episode mp3) |
| `7d60bec0d` (after) | 37 | 16.3 s (the welcome's mascot) | 3.1 s | 0.0001 | 7.5 MB |
| `7d60bec0d`, `#hero` (no welcome) | 52 | 3.8 s (the hero art; 4.3–4.7 s before `fetchPriority`) | 3.0–3.7 s | 0 | 7.5 MB |

Fixed here: the hero art loads at high priority (`priority` is deprecated, it fetched at Low), and a
player whose episode has a duration fetches no audio before play (JRE's feed sent the whole 7 MB
episode for `preload="metadata"`; shared `WaveformPlayer`). The rest is logged (Tech debt, "Mobile
Lighthouse").

**The welcome after load (engineer's decision, 2026-10-14).** `PageWelcomeHost` decides only after
the window `load` event, the next idle callback and its 900 ms settle (`afterPageLoad`); the mascot
art is `loading="lazy"`. Same run (`lighthouse@12.8.2 --preset=perf`, mobile, JRE, median of 3):

| Preview | Score | LCP | TBT | CLS |
|---|---|---|---|---|
| `1a8135a15` (before) | 37 (49, 37, 37) | 16.1 s, the welcome's mascot (4.1 s on the one run it didn't open) | 4,040 ms | 0 |
| `3cc225e79` (after) | 48 (45, 48, 48) | 4.4 s, the hero art | 3,130 ms | 0 |

In a browser on the preview the welcome opens about 1.2 s after `load` (JRE at 390 px: load 6.2 s,
dialog 7.4 s; a speaker at 1440: 8.6 s / 9.9 s) and shifts nothing (layout shift from the dialog on:
0.0001, page width unchanged). A page whose `load` waits on a slow image waits as long for the
welcome: Saylor's profile ~15 s locally, on the play islands' raw artwork (Tech debt (3)).

### Reads on Drizzle, islands on Server Actions (PR 16)

- `loadPodcastCore` → `getPodcastPageBundle` (`services/podcasts/bundle.ts`, nine parallel statements; limits 0,
  only `.podcast` is used); since 2026-10-21 every other read is a part of the page's statements ("The data
  path"): the hero's topics (`topicRowsJson`, limit 3, user-sourced), the leaderboard's rows
  (`nominationListColumns` with each row's four newest voters, `newestSignaturesQuery`; a private voter is a
  nameless face), similar pods (`podcastCardsQuery`: each show's artwork and host; every signature, private
  ones included, so a card's votes match the show's page and its browse card). The RPC fallbacks in
  `services/{podcasts,topics,podcastNominations}/legacy.ts` went on 2026-10-16 (Drizzle only).
- The viewer hole's Voted marks → `services/votes` `listViewerNominees`, the episode hearts →
  `services/episodes` `listViewerFavoriteEpisodes` (2026-10-16: no supabase-js read is left on the page).
- Section swaps (`_lib/sectionActions.tsx`, 2026-10-16): `guard` (per-IP limit `podcast-section-swap`, the
  bound slug and state) → the show re-read by `getPodcastGate` → the body; null for refused input or a gone show.
- Islands: the voters dialog (`loadNomineeVoters`), the event question form (`submitPanelForm`, captured on the
  server), the suggest-topic dialog (`loadTopicSuggestions` over `services/seeding/autoseed`, `createTopicAction`),
  the page's Spin and Swipe (server-read pool and deck, `app/_shared/sections/play/load.ts`).
- Implied indexes (record only): `topics (podcast_id, speaker_profile_id, type)`, `topic_votes (topic_id, voter_id)`,
  `topic_comments (topic_id)`, `nomination_signatures (podcast_id, signer_id) WHERE signer_id IS NOT NULL` and
  `(podcast_id, field) WHERE field IS NOT NULL`.
- Latest Episodes timed out on the saved JRE page in `next build` (staging, 2026-10-15; anon's
  statement timeout while the build's workers load the database). Its read had counted the show's
  catalog and sorted it (`NULLS LAST`, which `idx_episodes_podcast_published` cannot serve; 2,763
  rows for JRE); it now reads 13 rows off that index, and a failed episodes read no longer fails
  the build (`nullOnFailure`, `app/_shared/lib/nullOnFailure.ts`). Built (2026-10-22,
  `20261022120000_detail_page_read_indexes.sql`): `episodes (podcast_id, date_published DESC NULLS LAST, id)`
  (the lists that sort undated last) and `episodes (podcast_id, transcript_status, date_published DESC NULLS
  LAST)` (the processed scan, `processedEpisodesQuery`); each query's plan on PGlite is an index scan with no
  sort; not yet measured at volume.

### Event pages and the retired Host Dashboard (PR 18)

- **`/podcasts/[slug]/live`, `/live/responses`, `/events/[eventKey]`, `/events/[eventKey]/responses`**
  were built on the App Router (no Pages counterpart). They are in `MIGRATED` since PR 18, so links
  to them are soft. Events and responses come from `constants/podcastEvents.ts` (admin-hub debt).
  Since PR 19 they are frame first: the gate runs in `generateMetadata` and in a region inside a
  `<Suspense>` with a final-size skeleton (`panel/eventRoutes.tsx`); the form's after-submit steps load
  on demand; a signed-out visitor to the responses gets the sign-in dialog (`ResponsesSignIn`).
  Their data path, waves and reveal order since 2026-10-21: [events.md](events.md). Since 2026-10-22 the
  form pages read no row (the event constant; the submit, shared with this page's panel modal, finds the
  show by its slug: `submitPanelForm(podcastSlug, …)`).
- **Saved pages.** `/live` (and its responses) is `SAVED_PAGES.liveEvent`, `/events/[eventKey]` (and
  its responses) `SAVED_PAGES.namedEvent`, each picked at build (caching playbook §4): the most
  recent event at that address (by `endsAt`), on the first of its show's slugs (production, then
  staging) that this database has (`readPodcastGate`). No such show here builds the not-found sample.
- **The Host Dashboard (`/podcasts/[slug]/admin`) is retired:** its jobs are in the Admin Hub. The
  URL redirects to `/podcasts/[slug]?hub=overview`; the retired Pages copy is kept, unbuilt, in
  `legacy/pages-router/` (PR 19).

### Data path check: the event pages (2026-10-21, page.md §19)

`/podcasts/[slug]/live` and `/podcasts/[slug]/events/[eventKey]` (and their `/responses`) re-verified on develop
c5fd003dc: one region by design (`EventFormRegion` / `EventResponsesRegion`, `_components/panel/eventRoutes.tsx`),
which awaits `params` and `searchParams` together and then the cached podcast gate: one wave, no id-keyed read.
No code changed.

## Tech debt

### [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#podcast-episode-and-event-pages). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

### [S3][seo] Regions are outlined: no content without JavaScript (2026-10-09, accepted)

What: as on the nomination page, React streams every finished region over 500 B as a hidden
block once the shell passes 12.8 KB, so JavaScript-off readers and crawlers that ignore hidden
text see the frame and skeletons; the text is in the saved HTML. Decided 2026-10-09: keep it
(page playbook §5, §14).

### [S3][gap] Behaviour changes from frame first (2026-10-09)

What: the board's vote counts and money chips, Featured Fans and the similar-pod counts are as
old as the saved page (5 min), so a Spin / Swipe vote's `router.refresh()` can show the saved
count after `BoardVoteGlow`'s +1; Kairon shows when the show has nominations (its band is read
per request, its presence from the cached board); a URL naming another tab, sort or page
(`?nominations_sort=`, `?episodes_page=`) applies after hydration; a missing slug's background
render logs "Unexpected cache miss after cache warming" (its seconds-lived miss). Fix: revisit
each if it matters.

### [S3][ux] The skeleton fit assumes a full page for some sections (2026-10-09, updated 2026-10-21)

What: the static skeletons are JRE's shapes, fitted per show by `_lib/skeletonFit.ts` (Working
notes). Since 2026-10-21 the hero's lines and the board, Featured Episode and Latest Episodes heights
follow the show's data (`textFit` at 390 and from 1152 px; other widths: the hero's probe corrects the
"More", the episode cards follow a container query). Still approximate: Topics, Highlights and
Featured Fans keep a full page's height (a sparse show's page shrinks when they stream in); the hero's
topics / fans preview cards are not in its skeleton; 640–1151 px was not measured. Fix: give those
sections content heights the same way where a sparse show matters. Files: `_lib/skeletonFit.ts`,
`_lib/fitContent.ts`, `_components/skeletons.tsx`, `_lib/sectionRegistry.tsx`.

### [S3][perf] A statement's regions reveal together (2026-10-21)

What: one wave by the slug ("The data path"), so each region reveals on its own statement, but the
regions of one statement reveal together: the hero's podium, topics and fans cards and the pledge line
with the whole board; Spin with Highlights and Topics (the sections statement's database time is the
sum of its parts). (Signed in, Topics' viewer read is a second wave below the fold by design since
2026-10-22: "Waves" above.) Fix: split or fold on measured production cost (the coordinator's run); the
proposals are in the PR. Files: `services/podcasts/page.ts`,
`_lib/loaders/bundles.ts`, `_lib/viewerHoles.tsx`.

### [S2][ux] The phone board card starves the name (2026-10-14)

What: at 390 px a board card gives the name 40–48 px (rank, avatar, voter stack, count, share and
the Vote button take the rest), so names break mid-word ("Michae / Levin"). Parity with
`V3NominationLeaderboard`. Fix: drop the voter stack or the count below ~420 px, or move Vote to its
own row; re-measure the board skeleton after. Files: `_components/sections/LeaderboardSection.tsx`.

### [S3][perf] A whole-page scroll in 10 s at 1440 still fires 62 image requests (2026-10-15)

What: after one width per small mark and the held-screen gate (working notes, "Image requests
under the firewall limit"), JRE at 1440 shows 54–56 distinct pictures to a visitor who reaches the
bottom in 10 s, so the 50-per-10-s firewall rule can still answer 429 to the last few (390: 45).
Fix: raise the rule (planned before release), or draw fewer distinct pictures below the fold (the
board's voter stacks are ≈ 25 of them). Files: `app/_shared/primitives/AvatarPhoto.tsx`,
`app/_shared/islands/warmImages.ts`.
Resolved 2026-11-05: the rule was raised to 200 per 10 s.

### [S2][perf] Mobile Lighthouse: 48, TBT 3 s (2026-10-14, updated 2026-10-14)

What (JRE preview, numbers in Working notes, "Skeleton fit"): (1) resolved 2026-10-14: the welcome
opens after `load` and idle, so the hero art is the LCP (4.4 s, was the mascot at ~16 s); (2) TBT 3–3.7 s and
FCP 3.3 s: a 3.1 MB document (217 KB gzip) whose hidden blocks and flight data the main thread parses,
lays out and reveals ("Other" 15.8 s, rendering 6.7 s, style and layout 5.4 s, one 1.8 s task in the
React chunk); (3) the Spin and Swipe islands paint raw, full-size face and show images (~1.5 MB:
`avatars/man.png` 490 KB, two speaker photos at 1.8 MB) after idle, and hold the `load` event (and so
the welcome) on a slow host: a 3,000 px lexfridman.com artwork kept Saylor's profile from `load` for
13–19 s; (4) the Facebook pixel (`fbevents.js`, its config) adds ~450 ms of script. Fix: (2) cut the document (fewer
sections in the first page, smaller rows), page playbook §9; (3) the play islands' images through the
optimizer at their drawn size, in `app/_shared/sections/play/load.ts`, keeping the exact-URL
preloads; (4) the pixel is off since 2026-10-14 (analytics tech debt).

### [S3][bug] Episode cards take the guest from the wrong half of the title (2026-10-14)

What: a "Guest – Topic" title (Dwarkesh) gives "with How did a few hundred Spanish soldiers…" under
the card's title. Fix: take the part before the dash when the title leads with the guest. Files:
`lib/podcast/v3Mappers.ts` (`parseGuestFromTitle`).

### [S2][perf] Podcast page reads found during the App Router port (2026-09-24)

Found while porting the podcast page to the App Router (the Pages-only reads it found retired
with their routes). Still open:

- `V3NominationLeaderboard` gives its mobile money badges `hidden xs:inline-flex`, but no `xs`
  screen is configured, and the badge module's `display` wins the cascade, so once the figures
  arrive they show and overflow the mobile card. Decide the mobile treatment and use a real breakpoint.
- `GET /api/v2/profiles/[identifier]` resolves an X handle / username before a profile slug, so a
  stray profile whose handle equals another profile's slug shadows it. On staging
  `@michael-saylor-62a357` (a nameless duplicate) shadows `michael-saylor-62a357` (Michael Saylor),
  and the nominate flow's quick entry (`/nominate?guest=<slug>`, which reads that route) opens
  the picker instead of locking the pair — from the podcast and nomination pages alike. The
  App Router flow now falls back to a direct slug read (`app/(standalone)/nominate/_lib/data.ts` `loadSpeaker`);
  the route still shadows for every other caller (the Pages flow): resolve a slug first there.
- `V3NominationLeaderboard`'s desktop table overflows its box at 768–~860 px (an 863 px table in a
  718 px container at 768): the `md:` table has fixed `w-36` / `w-40` / `w-64` columns. The
  App Router copy inherits it for parity; switch to the cards below ~900 px or let the columns shrink.

### [S2][bug] V3PodcastPage's inline `page_config` saves full-replace from stale client state (BLD-2498) (2026-09-15)

- **Three inline admin save handlers in `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx`
  (`handleHostSave` ~:755, the category/similar-pods "Seed with AI" `onSave` ~:2075,
  and the manual similar-pods `onSave` ~:2145) PATCH `page_config` as a full-column
  replace built from the client's own `pageConfig` state (`{ ...pageConfig, <oneKey> }`),
  not a merge.** `pageConfig` derives straight from the `podcast` prop
  (`const pageConfig = podcast.page_config ?? null`), which is fed by `usePodcast`'s
  SWR cache seeded from the CDN-cached `?slug=` GET (`Cache-Control: public,
  s-maxage=120`) — so any admin session whose local `pageConfig` predates another
  edit (a second admin, a second tab, or just a request that raced the 120s window)
  overwrites every sibling `page_config` key (`hero`, `sections`, `similar_pods`,
  `spotlight_data`, `additional_hosts`, …) with whatever it happened to hold. Diagnosed
  by Elena (Linear BLD-2498 thread, 2026-09-11) as one of three root causes of the
  reported "editing socials/host overrides other data" bug.
- **Not fixed here**, because `podcasts.social_links` (this ticket's actual subject)
  is its own top-level column, not a `page_config` key — none of these three sites
  touch it, so BLD-2498 didn't need this fixed to close. The two other bugs Elena
  found (schema silently dropping `social_links[].platform`/`custom_icon_url`, and
  `onMutatePodcast()` calling SWR's plain `mutate()` which can replay the same
  CDN-cached stale GET over a just-applied optimistic edit) are fixed in that PR.
- **Real fix needs a decision, not a patch**: the seeding pipeline already solved this
  exact problem for the `host_and_socials` section (`constants/seedSectionRegistry.ts`
  `host_and_socials.buildWriteOps`) with an `action: "merge"` op — a DB-side JSONB
  patch of one named key, so two concurrent writers can never clobber each other's
  keys. The three call sites above should emit the same shape (`{table:"podcasts",
  action:"merge", patch:{additional_hosts:...}}` / `{patch:{similar_pods:...}}`)
  instead of resending the whole column — but that's a canonical-write-path change
  shared across host/category/similar-pods saves, not a one-line fix, so it's logged
  here rather than folded into a ticket about social links.

### [S2][bug] podcast page SEO hydration (nominations/media useInfiniteQuery, topics fallbackData) (2026-09-05)

- **[RESOLVED 2026-10-16] `get_podcast_page_bundle` had no demo-mode handler.** Nothing calls it any
  more: the page reads `services/podcasts` on Drizzle (PGlite in demo mode), and its last caller,
  `lib/load-podcast-detail.ts`, was deleted with its ledger entry.
- **[RESOLVED 2026-09-05, SUPERSEDED same day] `ShapeDiscussionSection` migrated
  off SWR (`useTopics`) onto `useTopicsInfinite` (TanStack `useInfiniteQuery`)**,
  matching nominations/media, keyed off `lib/queryKeys.ts`'s `topicsKeys.list()`
  (the ONE canonical shape — removed the now-redundant `podcastPageKeys.topics`).
  The description below (seeding per type, "All" as a client-side merge of two
  queries) was the FIRST cut of this migration and is now superseded — see the
  "topics: one merged 'All' query, per-type tabs made lazy" entry further down
  for the current shape. `useTopicsInfinite` grew mutation helpers
  (`upvoteTopic`/`removeVote`/`editTopic`/`deleteTopic`/`toggleFeature`, all
  optimistic-first with rollback + `invalidateQueries`) so `ShapeDiscussionSection`
  no longer needs `useTopics` at all for its internal (non-`prefetchedTopicData`)
  path. Guest-mode (`prefetchedTopicData`, parent-supplied) is untouched — out of
  scope, still backed by whatever the guest nomination page passes in.
- **11 of 12 `usePodcastNominations` (SWR) callers are unmigrated.** Only the
  podcast detail page (`V3PodcastPage`) moved to the new
  `usePodcastNominationsInfinite` (TanStack `useInfiniteQuery`, keyed
  `podcastPageKeys.nominations`) for SSR hydration. `legacy/pages-router/pages/profiles/[username].tsx`,
  `legacy/pages-router/components/ui/pages/LandingPage.tsx`, `KOLProfileView`, `PodcastPageV2`,
  `HostDashboard`, `DwarkeshPodcastPage`, `PodcastCard`, `FavoritePodcastsList`, and
  others keep the SWR hook untouched — migrating them is a separate, larger effort
  (SWR is deprecated per CLAUDE.md §5, removed in its own PR).
- **`/api/v2/embedded-media` was retired (2026-10-16, sweep P2)** with its flat-`data` envelope deviation: the
  page's highlights read `services/media` `listEmbeddedMedia` on the server (`app/_shared/sections/voices/load.ts`).
- **`CommunityHighlightsV2`'s blast radius**: it's used by `PodcastPageV2` (not
  routed anywhere — dead) and the `/prototypes/v3/podcast-v3-1` prototype besides
  the podcast detail page, so the new `media`/`hasNextPage`/`isFetchingNextPage`/
  `onLoadMore`/`onRefetch` props are optional and those two callers keep the
  original internal-`useEmbeddedMedia` + client-side-expand behavior unchanged.
- **Never-synced podcasts show an empty "Latest Episodes" section on first SSR
  view — the cold-start RSS sync was deliberately removed from the request path,
  not replaced.** `get_podcast_page_bundle`'s "episodes" key (see the migration
  `supabase/migrations/20260905035905_get_podcast_page_bundle.sql`) is now a plain
  `SELECT ... FROM episodes WHERE podcast_id = ...` — it does NOT call
  `syncPodcastEpisodes` or fetch the live RSS feed the way the retired
  `lib/episodes/getEpisodesPage.ts`'s `getEpisodesFirstPage()` used to (that file
  is deleted; `getServerSideProps` in `legacy/pages-router/pages/podcasts/[slug]/index.tsx` no longer
  calls it). That old behavior existed only so a podcast's very first SSR view
  wasn't empty; needed follow-up:
  - When `getServerSideProps` (`legacy/pages-router/pages/podcasts/[slug]/index.tsx`) sees
    `totalEpisodes === 0` (from `loadPodcastDetailWithTopNominees`'s bundle
    result, `lib/load-podcast-detail.ts`) AND the podcast has a `feed_url`,
    fire-and-forget a call to trigger `syncPodcastEpisodes`
    (`services/episodes/catalog.ts`) via ops-runner — never inline, never blocking
    the response.
  - Follow the existing pattern: add a `submitEpisodesSync`-style method to
    `services/opsRunner/client.ts` (mirrors `submitSupporterEvent`, POSTing to a
    new `/jobs/episodes-sync`-style route), call it via
    `after(() => submitEpisodesSync({ podcastId, feedUrl, episodeAutoProcess }))` in the
    caller's effects (`runInBackground` was deleted 2026-10-16) — same shape as the consent
    action's `after(() => callService(sendPledgedSupporterEvent, …))`.
  - ops-runner side (NOT built yet): a `defineBackgroundJob` (see
    `ops-runner/src/queue/defineBackgroundJob.ts`) wrapping
    `syncPodcastEpisodes`, registered under `ops-runner/src/queue/jobs/`, so the
    write happens off the Next request path entirely. `episodeAutoProcess`
    (`podcasts.episode_auto_process`, still threaded onto
    `PodcastDetailWithNominees.episodeAutoProcess`) is what decides whether that
    job also auto-enqueues transcript jobs for this podcast's first-ever sync —
    same flag `getEpisodesFirstPage` used to read.
  - Until this exists, a never-synced podcast stays empty on `/podcasts/[slug]`
    until something else populates `episodes` (an admin action, a scheduled
    sync, etc.) — no user-facing regression from before this pass's fan-out, but
    also no more "renders real titles on the very first visit" guarantee.
- **`dive_deeper` section's public render was retired on the podcast page**
  (`case "dive_deeper": return null;` in `V3PodcastPage.tsx`) so SEO focus stays on
  the three merged sections (guest_suggestions/topics_questions/
  community_highlights) — dive_deeper's link rows now also surface inside the
  merged Community Highlights list. The underlying fetch (`podcastLinks`/
  `mutateLinks`/`useEmbeddedMedia`), `V3DiveDeeper`, and the admin add/seed modals
  were deliberately left in place (nothing else in the file depended on the
  section rendering) rather than removed, per the task's "safer minimal change"
  instruction — a follow-up could delete them once confirmed unused.
  - **RESOLVED (dive_deeper fetch half).** `useEmbeddedMedia`/`podcastLinks`/
    `mutateLinks` and the `V3DiveDeeper` import are now deleted from
    `V3PodcastPage.tsx`. That call re-fetched `asset_type=link` rows that
    `useEmbeddedMediaInfinite` already fetches merged (`asset_type=media,link`)
    and SSR-seeds, so the same rows lived in two caches under two libraries, fed
    by an `initialPodcastLinks` prop `getServerSideProps` built by splitting the
    merged bundle back apart. Nothing read the result; `refetchHighlights()`
    covers what `mutateLinks()` did. `hooks/useEmbeddedMedia.ts` itself stays —
    the guest page, KOL profile, `CommunityHighlightsV2` and the Dwarkesh page
    all still use it.
- **[RESOLVED 2026-09-05] V3Hero's "Top 3 cards" block was dead code — now
  live.** `V3Hero.tsx`'s literal `{false && (() => { ... })()}` wrapping the
  Most Anticipated Guests / top topics / Featured Fans preview cards has been
  removed; the block renders unconditionally now, with each card still gated
  on its own `heroConfig` flag (`show_top_nominees` / `show_topics_questions` /
  `show_top_fans`). **[RESOLVED 2026-09-05, follow-up]** the Guests card is
  now off by default, matching its two siblings: `DEFAULT_V3_HERO.show_top_nominees`
  flipped to `false` (`lib/podcast/defaults.ts`), and its render check in
  `V3Hero.tsx` changed from `!== false` (shown unless explicitly disabled) to
  `=== true` (shown only when explicitly enabled) — the former ignored the
  default entirely for any podcast without a customized `page_config`, so
  flipping the constant alone would not have hidden it. The three admin flows
  that seed a fresh `hero` object when none exists yet (`SeedPageModal`,
  `EditSimilarPodsModal`, `FeaturedEpisodesPicker`) were also updated to match.
  Data for all three cards is
  SSR-seeded (nominations via `podcastPageKeys.nominations`, hero topics via
  `topicsKeys.hero` when `show_topics_questions` is on, top fans via
  `podcastPageKeys.topFans`). The Fans card's data source needed a fix to
  actually work standalone: `get_podcast_page_bundle`'s `top_fans` key used to
  be gated ONLY on the body "Featured Fans" SECTION being visible, so a podcast
  with just the hero card's `show_top_fans` flag on (section left hidden) got
  an empty card. `v_compute_top_fans` (the migration) now ORs the section flag
  with `hero.show_top_fans`, and the client query's `enabled` mirrors that same
  OR. `prototypes/v3-dwarkesh/components/V3Hero.tsx` (the other live copy of
  these cards) is untouched.

### [S3][cleanup] Featured episode (2026-09-30)

- **More than one featured episode is untested.** `MAX_FEATURED_EPISODES_PER_PODCAST` is 1. The
  page renders every featured episode, but the player store (`app/_shared/sections/episode/islands/player.ts`)
  holds one `<audio>` — with two heroes, chapter seeks and "Share this moment" follow whichever
  player mounted last — and each breakdown row in Manage has no per-episode heading beyond its
  title. Make the store per-player (keyed by episode id) before raising the cap.
- **The legacy page_config pick is dead on the App Router but still stored and counted.** The
  podcast page's Featured Episode now falls back to the newest episode, never to
  `featured_episode_guids` / `featured_episode_snapshot` / `spotlight_data`; the admin tracker
  still counts `featured_episode_guids`, "Latest Episodes" still badges those guids, and the Pages
  editor `components/podcast/v3/FeaturedEpisodesPicker.tsx` still writes them. Drop the keys, the
  count, the badge source and the picker.
- **Podcast managers can feature an episode and edit its breakdown, but not generate one.**
  `requestEpisodeBreakdownAction` is admin-only (`guard` `auth: "admin"`: paid transcription +
  LLM work), so a manager's Generate button — and Seed with AI's Featured Episode job — answers
  "Only dLogos admins can generate breakdowns". Decide whether managers may spend it; if so, move
  the action to `auth: "hub"` with the episode's podcast.

### [S3][cleanup] podcast-page claim banner restored: what it does not fix (2026-09-03)

The "Is this your podcast?" band is back on the V3 podcast page
(`components/podcast/v3/V3ClaimBanner.tsx`, off since 2026-03-25) and opens the
shared delphi `components/podcasters-delphi/ClaimModal.tsx`. Taken knowingly:

- **"Claim" is still an inquiry, not a claim.** All three surfaces (this banner,
  `/podcasters`, the onboarding podcaster step) POST a fake 5-star row to
  `/api/v2/feedbacks` with the host's email in the comment. There is no claim
  table, no status, no ownership. The fix is PR 1 of the Host Studio spec
  (`podcast_members` + `podcast_claim_requests` + admin Claims tab), whose spec and
  architecture doc exist only as untracked files in worktree
  `.claude/worktrees/eager-pascal-f29fd4` and were never committed.
- **Two claim modals again.** `components/podcast/v2/ClaimPodcastModal.tsx` (the
  pre-repaint original, Tailwind-dark) survives only for the legacy `PodcastPageV2`
  CTA and `prototypes/v3-dwarkesh/components/V3ClaimBanner.tsx`. It also fires
  inline analytics literals (`podcast:claim_copy_link` is not in the registry).
  Delete it when those two go, or switch them to `ClaimModal` first.
- **Dismissal is in-memory.** The band returns on every load and every visitor
  sees it, not only hosts. If it reads as nagging, persist a per-show dismissal
  (read after mount, never during render, g116) or gate it on a signed-in host
  once ownership exists.
- **Two Cal links in the codebase.** Production uses
  `cal.com/briandlogos/podcast-partner`; every Host Studio prototype uses
  `cal.com/dlogos/onboarding`. Pick one when Host Studio graduates.

### [S4][seo] One share image, whatever the link (2026-10-12)

What: the page always shares its default card. Like the nomination page, its `generateMetadata`
may pick an SEO and share image from `searchParams` (a `?t=` variant) or the user agent, as a
listed exception (CLAUDE.md §3 rule 5, caching playbook §3). Fix when a variant is wanted: read
it there and add the file to `serverSessionExceptions.ts` with its reason. The episode's `?t=`
moment metadata goes first (`episode.md`). Files: `page.tsx`, `_lib/metadata.ts`.
