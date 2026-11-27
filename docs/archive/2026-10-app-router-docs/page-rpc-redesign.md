> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# v2 RPC rewrite for App Router pages — one read contract across pages, SSR, swaps, mutations and caching

**Status: Planned / deliberately deferred.** Nothing here is built. It is the decision
record for how the page-serving RPCs *should* be shaped (the "v2 RPCs"), written while
migrating pages to the App Router ([app-router-migration.md](app-router-migration.md)) and
planning their caching ([app-router-caching.md](app-router-caching.md)) so the reasoning is
not re-derived later. **The App Router migration proceeds against today's RPCs and plain
async reads — no new RPCs or migrations** (playbook §1). When you hit a gap that this doc
predicts, add a one-line pointer under §7 rather than opening the redesign mid-migration.

**Where the inputs come from:** each migrated page's architecture doc carries a **v2 caller
spec** (playbook §16) — per read: subject, tables, fields rendered, filter/sort/page size,
includes, critical vs deferred, invalidation domain, implied indexes. This doc is the
cross-page contract; the functions are designed from the caller specs of *several* pages, per
table/feature, never from one page.

Today's shape and why it works is [nomination-page-ssr.md](nomination-page-ssr.md); this
doc is about what it does *not* cover.

---

## 1. The problem

The bundle RPCs (`get_nomination_page_core` / `_sections` / `_discovery` / `_viewer` /
`_pledging` / `_beneficiary`, `get_podcast_page_bundle`, `get_podcast_activity_feed`) were
designed for exactly one caller shape: **one page's initial server render**. They are good
at that — slug-addressed, self-gating, independently fireable, one wave.

They are not usable for the other three shapes a page actually needs, so each of those is
re-implemented in TypeScript, per page:

| Call shape | Who needs it | What exists today |
|---|---|---|
| **Initial SSR** — every visible section's first page, one wave | Every page | The bundle RPCs. Works. |
| **One list slice** — a tab, a sort, page N | `SwapRegion` Server Actions; "show more"; the REST list routes | Nothing shared. Hand-written PostgREST in `_lib/gapLoaders.ts`, and a separate implementation in `/api/v2/**` that must not disagree with it |
| **Post-mutation re-read** — the canonical row(s) after a write | Every Server Action, every optimistic client | Nothing. We `router.refresh()` and re-run the whole page |
| **Cross-page reuse** — the same list on a different page | Supporters on nomination vs podcast; nominations on speaker vs podcast vs explore | Nothing. Each page has its own bundle with its own copy of the aggregation |

Four concrete symptoms in the code today:

- `loadSignaturesPage` (`_lib/gapLoaders.ts`) hand-writes the signatures query, the
  redaction projection, and the per-row boosted/pledged joins — while
  `GET /api/v2/…/signatures` does the same thing again. Its own comment already names the
  fix: `get_nomination_signatures_page(p_podcast_id, p_nominee_profile_id, p_filter,
  p_page, p_limit)`, which `/signatures` could then delegate to.
- The sections RPC gates `media` on `context` and `links` on `deep_dive`, has no submitter
  join, and returns a video's voter as `nomination_signatures.signer.image_url` — all three
  are patched in TypeScript loaders (`_lib/loaders/*.ts`).
- `get_podcast_page_bundle` hardcodes its five section ids and defaults in plpgsql instead
  of taking `p_section_defaults`, so it can silently drift from `DEFAULT_V3_SECTIONS`.
- Sidebar favourite-podcast stats are two reads *per podcast* (`get_nomination_counts_v2`
  + a `nomination_signatures` head count). A batched
  `(podcast_ids[]) → nominees, votes, top-3` RPC would make it one.

---

## 2. The target contract

Three function families, and every page-serving read is one of them.

### 2a. `get_<entity>_page_gate(…slugs)` — the cheap gate

Index lookups only. Returns the 404 decision plus the handful of fields
`generateMetadata` needs (title parts, a count, the hidden flag). **It must resolve to
"missing" on exactly the same inputs as `core`.** Every migrated page with a 404 case needs
its own sibling.

The shape is proven and load-bearing for the head-flush fix, but it is NOT an RPC yet: the
nomination page implements it in application code (`loadNominationGate`, `_lib/loaders.ts`)
as four indexed table reads in two waves. A `get_nomination_page_gate` function was written
and then deliberately dropped — a new SECURITY DEFINER function belongs in this contract
rather than ahead of it, and a migration carries a deploy lifecycle the route does not
control (the RPC version 404'd live nominations on every preview built before its migration
reached that database). Two things that version got right and any v2 gate must keep: a
FAILED read is not a 404 (it defers to `core`, which is the authority), and the `hidden`
flag is returned rather than acted on, because it is admin-bypassable.

### 2b. `get_<entity>_page_core(…slugs, p_section_defaults)` + `_sections` — the SSR wave

Unchanged in principle from today. Rules that stay:

- **Several functions in parallel, never one mega-bundle** — plpgsql runs statements
  serially in one backend, so a bundle costs the sum while siblings cost the max.
- **Slug is the identity**; every function resolves it itself via unique-index hits, which
  is what makes them independently fireable.
- **Section ids never appear in SQL.** The caller passes the manifest's defaults as
  `p_section_defaults` and the function iterates *that object*, overlaying `page_config`.
  Retrofit this onto `get_podcast_page_bundle`.
- **Gated keys are present but empty, never absent** — a missing key is indistinguishable
  from "not fetched yet".

What changes: `_sections` returns **only the first page of each list, by calling 2c** —
it stops being a second implementation of each list.

### 2c. `get_<table>_page(subject…, p_filter, p_sort, p_after, p_limit, p_fields, p_include)` — the one list contract

**This is the missing piece.** One function per list, and it is the *only* definition of
that list's rows, ordering, redaction and per-row joins. Four callers, one function:

```mermaid
flowchart LR
    L["get_signatures_page<br/>(podcast, nominee?, filter, sort, after, limit, fields, include)"]
    SSR["_sections RPC<br/>(first page, inline)"] --> L
    SWAP["SwapRegion Server Action<br/>(tab / sort / page N)"] --> L
    REST["GET /api/v2/…/signatures<br/>(delegates)"] --> L
    MUT["Server Action, after a write<br/>(re-read the affected slice)"] --> L
```

Contract rules:

- **Keyset, not offset.** `p_after` is an opaque cursor encoding the sort key + tiebreak id
  (`(created_at, id)`, `(vote_count, id)`). Offset paging over an actively-written list
  duplicates and skips rows, and gets linearly slower. Return `next_cursor` (null at the
  end) rather than making the caller reconstruct it.
- **Count is separate and optional.** `p_with_count` — the first page asks for the total,
  subsequent pages do not. An exact `count` on a large list is often the most expensive
  part of the query, and only the first page renders it.
- **Redaction lives here, once.** Private rows surface as "Anonymous" with no name, avatar
  or profile link *in the function's projection*, not only via RLS — a `SECURITY DEFINER`
  front door has no RLS backstop underneath it, and this output goes into server HTML that a
  crawler keeps.
- **Per-row enrichment is computed against exactly this page's ids** (boosted/pledged,
  submitter, viewer's vote), never by intersecting a separately capped list. That is the
  rule that keeps a server-rendered page and a later fetch from disagreeing about who
  boosted.
- **Stable, explicit field allow-list.** Callers choose *within* it (§2g); adding a field
  *to* it is a reviewed change, because
  `SECURITY DEFINER` means every predicate is load-bearing (`get_podcast_votes` puts
  `voter.email` in its JSONB and relies on anon RLS to hide it).

### 2d. Mutations return the canonical row

Every write RPC / API route returns the **same row shape 2c produces** for the affected
record. That is what lets a Server Action reconcile with `setQueryData`-style precision
instead of `router.refresh()` re-running the whole page, and it is what an optimistic client
needs to settle against. Today no write returns a page-shaped row, which is the real reason
the App Router pages have no optimistic state.

### 2e. Cache-friendly by construction

The App Router pages cache every non-viewer read under tags
([app-router-caching.md](app-router-caching.md)). The v2 functions must make that cheap:

- **One function = one invalidation domain.** Never bundle vote-driven data (signatures,
  counts, pledges, boosts) with content (topics, media, catalysts, updates) or config in one
  result. Today `_sections` mixes them, so the page calls it twice with complementary
  `p_limits` just to cache them under separate tags.
- **No viewer fields in shared results.** `has_voted` and friends come from a separate
  viewer function taking `(subject…, viewer_id, item_ids[])`, so the shared result is one
  cache entry for everyone.
- **Return the ids writers use** (podcast id, nominee profile id) so the caller can tag by
  id after reading by slug.
- **Errors raise, they do not return empty.** A cached empty result looks like "no data"
  for the entry's whole lifetime; a raised error is not stored.
- **Counts carry an `as_of`**, so a viewer overlay can tell whether the viewer's own write
  is already included.

### 2f. Bundle by cost; defer the slow part instead of blocking on it

A function's result arrives when its **slowest statement** finishes (plpgsql runs them
serially). So what goes into one function is decided by cost and by where the data renders,
not by which page asked for it:

- **Bundle** reads that are cheap (indexed point lookups, small fixed-size lists), share an
  invalidation domain (§2e) and render together — typically above the fold.
- **Cut out** anything slow or large (aggregates over signatures, full lists, counts over big
  tables, third-party-shaped data) into its own function, called in parallel and awaited by the
  one `<Suspense>` section that renders it. The page streams it when ready instead of the whole
  bundle waiting for it.
- **Never let a below-the-fold read sit in the same function as an above-the-fold one.** Until
  v2 exists, pages achieve this by calling a bundle with `LIMIT 0` for the parts they don't need
  and reading the fast part separately (playbook §6b); every such workaround is a v2 input.
- **Counts and lists are separate calls** when the list is paged (`p_with_count` on page 1 only,
  §2c) — the count is often the expensive half.

### 2g. Callers pick fields and includes — without changing the function

The same list serves pages that render different columns (a nomination card vs a speaker-page
row). v2 functions take the projection as a parameter so a new caller never needs a migration:

- **`p_fields text[]`** — the columns the caller renders. The function holds an **allow-list**
  per result type and returns `allowed ∩ p_fields` (e.g. build the row with a fixed superset,
  then keep only requested keys with `jsonb_object_agg … WHERE key = ANY(p_fields)`). The
  allow-list, not the parameter, is the security boundary: under `SECURITY DEFINER` a field
  outside it is never returned whatever the caller asks for. `NULL` = a documented default set.
- **`p_include text[]`** — optional per-row joins (`submitter`, `boosted`, `pledged`,
  `signer_profile`). These are where the cost is, so they are opt-in; a field projection alone
  trims payload but still reads the columns.
- **Defaults are named presets in TypeScript**, not re-listed per call site: one
  `constants/<feature>_fields.ts` per result type exports `CARD`, `ROW`, `FULL`, … and loaders
  pass a preset. The caller spec (playbook §16) says which preset each read uses.
- The **TypeScript result type is derived from the preset** (a mapped `Pick`) so a component
  that reads a field its preset didn't request is a type error, not an `undefined` in prod.
- Payload is the measured bottleneck on these pages (§4), so this is a latency feature, not
  just an ergonomic one.

---

## 3. Cross-page reuse

A list belongs to a **subject**, not to a page. `get_signatures_page` takes
`(podcast_id, nominee_profile_id)`; the same rows on a podcast page are
`(podcast_id, NULL)`. Design each list function's subject parameters so the narrower page is
a filter on the broader one, and the podcast / speaker / explore pages reuse it instead of
growing their own aggregation.

**Functions are named and scoped by table/feature, never by page** — `get_topics_page`,
`get_signatures_page`, `get_embedded_media_page`, not `get_podcast_page_topics`. A v2 function
is designed only after the caller specs of every page that reads that table are in (search the
per-page docs for the table name); each page's spec should then map onto it with a subject, a
field preset (§2g) and an include list — no page-specific variant. This is the database side of
the shared sections (playbook §9): one section implementation, one list function.

**Worked example, built on today's RPCs: Topics & Questions** (`app/_shared/sections/shape`).
The podcast and nomination pages render one section with one data path; only the subject differs
— `ShapeSubject { podcastId, speakerProfileId | null }` (the show, or the show + nominee). Its
reusable async callers are the shape every shared list should take until its v2 function lands:

| Caller (`sections/shape/load.ts`) | Today | v2 replacement |
|---|---|---|
| `loadShapeRows(subject…, type, sort, limit, viewer)` | `get_topics_with_stats` + a `topics.is_featured` merge (2 reads) | `get_topics_page(p_podcast_id, p_speaker_profile_id, p_type, p_sort, p_after, p_limit, p_include => ['featured'])` |
| `loadShapeTotals(subject…)` | 4 head counts on `topics` (all / statement / question / featured) | the same function's `p_with_count`, returning the per-type and featured counts in one row |
| viewer `has_voted` | inside the list (`p_user_id`), so the list can't be cached | a viewer overlay over the page's ids (§2e) |
| `loadSpeakerNames(handles)` (show-wide rows only) | `profiles` by `x_handle` | `p_include => ['speaker']` returning name + **slug** by `speaker_profile_id` (§9) |

Both pages call these through `ShapeSectionBody` — first paint and every swap — so the v2 function
lands in one file and both pages (and a later speaker profile, `speakerProfileId` set, podcast as
the varying axis) pick it up. Rule: a page never gets its own loader for a shared list; it gets a
subject.

The nomination page's `activity` RPC already shows the shape and its cost: it accepts
**ids OR slugs, ids win**, because it serves both the slug-addressed page and the
id-addressed `GET /api/v2/podcasts/[id]/activity`. Every sibling is slug-only. Accepting both
avoids forcing an extra slug round trip onto a caller that already holds the id — make that
the rule for shared list functions rather than the exception.

---

## 4. Indexing

**No indexes are created during the migration.** Each page doc lists the indexes its reads
imply (playbook §16); this section holds the principles those lists follow. Not yet measured;
verify on a preview branch before any are written.

- **One composite index per (subject, filter, sort) the contract exposes**, ending in the
  tiebreak id so keyset paging is a single index scan:
  `nomination_signatures (podcast_id, nominee_profile_id, created_at DESC, id DESC)`, plus
  partial variants for the filters that are predicates —
  `… WHERE comment IS NOT NULL`, `… WHERE is_featured`. A partial index is much smaller than
  a filtered scan over the full one.
- **Covering columns** (`INCLUDE (…)`) for the projected fields, so the common list page is
  index-only and never touches the heap.
- **Sort keys must be materialised, not computed.** A `vote_count` sort cannot be an index
  scan if the count is an aggregate per request; it needs a maintained counter column (a
  trigger, or a periodically refreshed rollup) before "top" paging is cheap.
- **Verify before adding.** The measured finding on this page is that it is
  **payload- and latency-bound, not query-bound** — every statement inside
  `get_nomination_page_sections` runs in under 10 ms standalone, and its ~286 ms wall time
  tracks 34 kB crossing the iad1↔us-west-1 hop. An index that does not show up in
  `EXPLAIN (ANALYZE, BUFFERS)` on a realistic row count is write-amplification for nothing.
- **Check `Server-Timing` + the `[<page>:q] bytes` logs first**, every time, before
  opening a query-tuning pass.

---

## 5. Security model (unchanged, restated because it is the sharp edge)

- `SECURITY DEFINER` for anything reading a table with no anon grant
  (`custom_share_templates`, pledge/beneficiary tables). No RLS backstop — every predicate
  is load-bearing and reviewed per field.
- `SECURITY INVOKER` where the point is that the caller's RLS still applies
  (`get_podcast_activity_feed` — a `DEFINER` copy would serve private signatures to
  anonymous visitors).
- **Viewer-scoped reads stay in their own function**, fired only with an identity present,
  and never share a cache entry with the anonymous bundle.
- **When a sensitive existing function blocks a structural change and you cannot safely
  modify it, write a new function that calls the old one** — not a modified copy, not a
  duplicated implementation. `get_nomination_page_pledging` delegating to the untouched
  `get_nomination_pledge_leaderboard` is the pattern; the cost is one function call and a
  cheap duplicated identity resolution, and the sensitive logic stays at exactly one
  definition. `get_nomination_page_beneficiary` is the counter-example — no SQL sibling
  existed, so it reimplements `resolveBeneficiary`'s tiers, and that duplication is logged
  debt.

---

## 6. Sequencing, if and when this is picked up

Each step is independently shippable and each one deletes TypeScript.

1. **`get_signatures_page`** (2c, the archetype). Point `_lib/gapLoaders.ts`,
   the Supporters `SwapRegion` action and `GET /api/v2/…/signatures` at it; delete the two
   hand-written copies.
2. **`p_section_defaults` onto `get_podcast_page_bundle`**, killing the hardcoded section
   ids before the podcast page is migrated.
3. **Gate RPCs** (2a), replacing the app-code gates (`loadNominationGate`, and the podcast /
   speaker gates their migrations will add the same way) — carrying the page-title override
   (§7, 2026-09-24). Not a prerequisite for any migration: the head-flush fix works today on
   plain indexed reads.
4. **The sections-RPC fixes currently patched in TS loaders**: `media`/`links` gating,
   the submitter join, the video voter shape.
5. **Keyset cursors** on the list functions, first page asking for the count.
6. **The batched sidebar RPC** (`podcast_ids[] → nominees, votes, top-3`).
7. **Mutations returning the canonical row** (2d) — the step that unlocks optimistic writes.
8. **Indexes**, measured (§4).

Every one of these is a migration and must pass `MIGRATION_BASE=dLogos npm run
migrations:check-order`, be verified on a **Supabase preview branch** (never staging or
prod — `deploy.md`), and get a demo-mode handler or an `OUT_OF_DEMO_SCOPE` entry, which
`coverage.test.ts` enforces.

---

## 7. Gaps found during the migration (append as you hit them)

- **2026-09-23** — `loadSignaturesPage` and `GET /api/v2/…/signatures` are two
  implementations of one list, including redaction. §2c/§6.1.
- **2026-09-23** — sections RPC: `media` gated on `context`, `links` on `deep_dive`, no
  submitter join, video voter returned as `nomination_signatures.signer.image_url`. Patched
  in `_lib/loaders/*.ts`. §6.4.
- **2026-09-23** — `loadRecentVotes` calls the deprecated `get_podcast_nomination_votes`
  because porting the existing client read to the server was the smaller change. Needs a
  `nomination_signatures`-native replacement.
- **2026-09-23** — `get_podcast_page_bundle` hardcodes section ids/defaults. §6.2.
- **2026-09-24** — `get_podcast_page_bundle` runs every section serially, and its topic
  aggregation runs even when topics are hidden: 1.0–2.7 s for JRE on staging. It can't serve a
  streamed page, so the App Router podcast page uses a one-row gate plus per-section reads that
  start after it (one extra round trip). §2f; detail in podcast-app-router.md.
- **2026-09-24** — podcast top fans and the hero's top user topics exist only inside the
  bundle; alone, they are JS copies of the `top-fans` and `topics?source=user` routes'
  aggregation. Want `get_signatures_page`-style group-by and a `p_source` filter. §2c.
- **2026-09-24** — the podcast guest leaderboard and topics lists copy the `/nominations` and
  `/topics` routes' multi-read assembly (ranked slice → profiles, voters, status metadata,
  money; list + head count + `is_featured` merge) because those routes are rate-limited and
  can't be read server-side (finalization F14). The leaderboard's voters are one
  `limit 4` read per row (the route's single read hits the 1,000-row cap on big shows). Want a
  podcast `_sections` member returning the board page with voters and totals, and
  `get_topics_with_stats` returning `is_featured` and a total.
- **2026-09-24** — the similar-pods counts route (`batch-stats`) reads the deprecated
  `podcast_nomination_votes`; the App Router page counts nominees from `nomination_signatures`
  per pod (2 reads each). Want one batched count by podcast ids.
- **2026-09-24** — the speaker profile's board, stats and top fans each load every signature
  of the nominee and aggregate in JS (moved verbatim into `services/speakerNominations`); the
  1,000-row cap shows on big speakers and the board is the page's ~1.6 s long pole. Want the
  board list contract with the podcast as the varying axis + `_sections` aggregates.
  speaker-profile-app-router.md.
- **2026-09-25** — the episode page's gate is two round trips (podcast by slug, then episode by
  `(podcast_id, slug)`): nothing reads an episode by the slug pair in one call, and the demo store
  can't filter an embedded join. Want `get_episode_page_gate(p_podcast_slug, p_episode_slug)`.
  episode-app-router.md.
- **2026-09-25** — the episode discussion copies `GET /episodes/[id]/comments`' assembly (list +
  like counts + commenters' ratings, three reads) because the route is rate-limited (F14); want an
  episode `_sections` member returning comments with counts, and the viewer's likes as an overlay.
- **2026-09-24** — the profile page's handle-keyed reads (KOL feed, user feed without slugs,
  legacy campaigns, topic engagement by `speaker_x_handle`, boost handle fallback) are listed
  in §9 as v2 migration items: key by profile id, return slug.
- **2026-09-23** — sidebar favourite stats are 2 reads per podcast server-side (3 browser
  requests on the Pages sidebar). §6.6.
- **2026-09-23** — beneficiary resolution exists twice, once in TS (`resolveBeneficiary`,
  id-addressed) and once in plpgsql (`get_nomination_page_beneficiary`, slug-addressed).
  Accepted duplication; collapse when a SQL sibling can serve both.
- **2026-09-24** — **the page-title override has nowhere cheap to come from, and v2 should
  give it one.** `generateMetadata` gates on `loadNominationGate`
  (`_lib/loaders.ts`), which is four indexed table reads in two waves and
  deliberately NOT an RPC — a gate RPC was written, then dropped, because a new
  SECURITY DEFINER function belongs in this contract rather than ahead of it. It reads the
  podcast name, the nominee's name parts, a signature count and `page_config->hidden`,
  and nothing else.

  `custom_title` sits on `podcast_nomination_metadata`, the same row the gate already reads
  for `hidden`, so today it is one selected column away — but the two routes disagree about
  what the override *means*: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:1228` uses it
  as a WHOLE-title override (`${customTitle} | dLogos`), while the App Router route composes
  `${name} on ${podcast} — dLogos` and ignores it. **Decide the semantics once, then let the
  v2 gate carry it.** Whatever serves it must stay a single cheap read: a title override that
  needs a second round trip puts the document `<head>` back behind a query, which is the
  whole reason the gate exists.

  Per-SECTION title/subtitle overrides are NOT part of this gap — they already resolve
  server-side from `page_config.sections[].title/.subtitle` via `resolvedTitleFor` /
  `resolvedSubtitleFor` (`lib/nomination/sections.ts`), needing no contract change.
- **2026-09-24** — **`page_config.sections` can contain the same id twice**, and the id is
  also the DOM id, the `#hash` anchor, `data-section-ref-key` and the section's list query
  param — so a duplicate made `#related` and scroll-to resolve to whichever copy the
  document hit first. The live page was serving two `<section id="related">`. Handled in
  business logic only: `resolveNominationSections` drops repeats at read time (first
  occurrence wins, `order` renumbered over the survivors). **No migration** — the stored
  data is left as-is deliberately; a v2 write path should reject a duplicate id at the point
  of save rather than cleaning up after it.
- **2026-09-24** — **caching exposes three bundling problems** (app-router-caching.md §3c).
  (1) `get_nomination_page_sections` mixes votes and content, so any vote would invalidate
  topics/media; worked around by calling it twice with complementary `p_limits` (totals
  computed twice). (2) `get_nomination_page_core` carries `signature_count` / `pledge_stats`
  next to entity and config fields, so the gate-and-shell entry is invalidated by votes.
  Split the counts out. (3) `loadShapeTopics` puts the viewer's `has_voted` in the list, so
  it can't be shared. Needs the viewer function in §2e. All three are §2e.
- **2026-09-24** — browse indexes ([browse-indexes-app-router.md](../../routes/browse-indexes.md)):
  (1) `loadTrendingPodcasts` and `loadHottestNominationsForSpeakersPage` still rank through the
  deprecated `get_podcast_nomination_votes`. They need `nomination_signatures`-native
  `get_podcasts_page` / `get_nominations_page` (2c). (2) Windowed "hottest" ranks are a per-request
  aggregate, and explore asks for four windows (all-time, 7 d, 30 d, newest) and joins them in
  TS. That needs a maintained counter or rollup before it can be an index scan (§4). (3) The
  hottest-nominations RPC returns a nominee **slug, not a profile id**, so every caller pays a
  `profiles` slug→id read (`loadNomineeProfileIdsBySlug`) just to key money and activity. Return
  the id (§2e).
- **2026-09-24** — home ([home-app-router.md](../../routes/home.md)): (1) the fan dashboard is
  ~9 service reads per render (favorites, activity ×≤5, a board per podcast, batch vote status,
  boosts, watchlist, updates, recommendations + trending, activity batch — §8). That wants one
  viewer function, `get_fan_dashboard(profile_id)`: the fan's favorited
  pairs with vote/boost/step facts, per-pair counts and money, and dated history, in one round
  trip (§2e). (2) Recommended nominations (`getRecommendedNominationsForFavorites`) carry **no
  nominee profile id**, so "already backed" and activity keys fall back to slug/handle matching.
  Return the id (same fix as the hottest RPC). (3) `loadHomeData` is 20–50 s cold against
  staging: 53 requests in about six serial waves, gated on a 416 kB
  `get_podcast_nomination_votes` pool (`RELATED_LIMIT` 400) that only feeds "related" maps. The
  first thing to move to a cached `get_landing_page` (2c) that returns exactly what the page
  renders in one call.
- **2026-09-29** — blog index: `loadBlogIndex` (`lib/load-blog.ts`) mirrors `pages/blog/index.tsx`'s
  inline GSSP reads because `/api/v2/blog/posts` is rate-limited (F14). Two copies until the
  parked Pages route is dropped; a `get_blog_posts_page` (2c) makes it one round trip.
  [blog-app-router.md](../../routes/blog.md).
- **2026-09-29** — account pages: `PledgeContract` carries no nominee slug (only
  `nominee_profile_id` + `guest_x_handle`), so the pledges pages resolve it with a second read
  (`loadNomineeSlugs`). [account-pages-app-router.md](../../routes/account-pages.md), §9.
- **2026-09-29** — `/og` reads a nomination by handle through the deprecated
  `get_podcast_nomination_votes`; it should key by slug (§9).
  [flow-pages-app-router.md](../../routes/flow-pages.md).
- **2026-09-24** — nominate flow, from moving it onto services (§8): three of four are fixed on
  the App Router side with existing RPCs (Pages keeps them): the pair lookup now asks
  `get_nomination_counts_v2` BY PROFILE ID (`p_nominee_profile_id`, exact for X-less nominees; the
  board route accepts only a handle and matched the show's first 100 rows by slug); the show
  read reports the RPC's `total_nominees` (the legacy `podcast_nominations` count was always 0,
  `podcasts` has no `votes_count`); the show rail's "trending" passes a 30-day window (the RPC's
  ELSE branch ranks all-time without one). Still open: `loadHottestNominations` pages through **all**
  of `nomination_signatures` per call (2,688 rows / ~270 kB on staging, growing with votes),
  aggregated in TS. It needs a DB aggregate — the one v2 input here (2c).
- **2026-09-30** — Topics & Questions is one section on both pages
  (`app/_shared/sections/shape`, §3's worked example). Gaps the shared path works around:
  (1) `get_topics_with_stats` returns no total and no `is_featured`, so a state is up to 6 reads
  (rows, featured merge, 4 head counts); (2) it has no featured filter, so the Featured tab reads
  the first 100 rows and filters; (3) offset paging (`p_offset`) — Show more re-reads from row 0
  with a bigger limit; (4) `has_voted` inside the list blocks caching (§2e). One
  `get_topics_page` (2c) closes all four. The speaker filter now sends the profile id alone (the
  handle only when there is none): the RPC ANDs the two, and the head counts must match the rows.
- **2026-09-30** — site footer ([site-footer.md](../../features/site-footer/architecture.md)): built on existing data, no new
  read. The strip reuses the featured-nominations service; the constellation reuses the nominate
  flow's cached "Trending" rails (pages 1–2, shared with the landing hero and `/nominate`). Two
  v2 inputs: (1) **the featured list is `2 + N` reads** (podcasts, profiles, then one
  `nomination_signatures` head count per pinned pair, matched by handle `ilike`, so it misses
  X-less nominees). Want a `get_featured_nominations()` returning pinned pairs with nominee id +
  slug, podcast and a `nomination_signatures` count in one call, keyed by profile id (§9).
  (2) **The footer draws 14 pictures from full rail rows**: `get_user_list` /
  `get_podcast_list` rows plus `listKols`' category-enrichment read, where it needs
  `{id, slug, name, image_url}`. A `minimal` field preset (§2g) on the list functions would serve
  it (and the hero's pickers) without the category read.
- **2026-10-05** — onboarding podcast / speaker steps (`app/_shared/onboarding/OnboardingFlow.tsx`)
  rank by votes, then nominations. The `votes_count` sort of `get_podcast_list` / `get_user_list`
  breaks ties on Spotify rank / handle, **never on nominations** (podcast `nominations_count`,
  speaker `podcasts_count`). Interim, with no API change: `services/voteRankService` reads the
  whole nominated set in one `votes_count` call (`items_per_page` 5000), drops rows with no
  nomination and ranks the rest; the onboarding Server Actions cache that list 5 m and slice each
  page from it. Want a caller-chosen secondary key on the list contract (2c). The type-ahead hits
  (`/api/v2/podcasts?search=`, `/api/v2/profiles/search`) carry **no vote or nomination counts**,
  so search results cannot be ranked by them; they want the same count fields on the search hit.

---
- **2026-10-07** — `get_podcast_page_bundle` (the podcast page's fallback when the gate read
  fails) does not carry the show's `hosts` (`podcast_hosts`); on that path the hero shows the
  derived `podcasts.host` text unlinked. The gate embeds them. [podcast-hosts.md](../../features/podcast-hosts/architecture.md).

## 8. The service layer the App Router pages call today

**The v1 surface the v2 functions replace.** App Router server code prefers the service to
calling our own `/api/v2/*` routes over HTTP (that costs a round trip and puts every viewer in
the rate limiter's one `<server ip>:<path>` bucket; acceptable where no service exists yet). Each route's operation lives in a service
(`services/<feature>/index.ts`) returning a `ServiceResult` — the standard envelope plus the
route's status (`lib/api/serviceResult.ts`). The route keeps HTTP concerns (security wrapper,
method, query parsing, identity, headers) and sends the result; App Router loaders and Server
Actions call the same function in process. So a v2 RPC lands in ONE place — the service — and
the route and every App Router page pick it up together.

| Service (`services/…`) | Route(s) it serves | App Router callers | Client | v2 target |
|---|---|---|---|---|
| `nominationFavorites` list / get / add / remove | `nominations/favorites/[userId]`, `nominations/favorites` | dashboard; nomination Server Action | anon (no RLS on the table) | `get_fan_dashboard` (list); 2d (writes) |
| `profileActivity` | `profiles/[username]/activity` (10/min) | dashboard (≤5 pages) | anon (SECURITY INVOKER RPCs) | `get_fan_dashboard`; keyset (2c) |
| `voteStatus` | `batch-vote-status` | dashboard (chunks of 50) | anon — public signatures only (§5) | `get_fan_dashboard` |
| `nominationBoosts.listPaidBoosts` | `nomination-boosts/mine` | dashboard | service role, by profile id | `get_fan_dashboard` |
| `episodeSaves.listWatchlist` | `episodes/my-watchlist` | dashboard | service role, by profile id | `get_fan_dashboard` |
| `globalActivity` | `activity` | dashboard (updates) | service role (pledge activity RPC) | `get_activity_page` (2c) |
| `hottestNominations` | `nominations/hottest` | dashboard (trending top-up) | service role | `get_nominations_page` (2c) + rollup (§4) |
| `podcastNominations` | `podcasts/[id]/nominations` | dashboard boards; nominate pair status | service role | `get_nominations_page` (2c), profile-id filter |
| `podcastCatalog` bySlug / list / search / featured | `podcasts` GET | nominate show + show rail | anon (+ Elasticsearch) | `get_podcasts_page` (2c) |
| `kols` | `kols` | nominate speaker rail | anon | `get_speakers_page` (2c) |
| `profileSearch` (read-only) | `profiles/search` (Apify create stays in the route) | nominate speaker search | anon (+ Elasticsearch) | search stays ES |
| `nominationSupporters` (new; replaces the prod-proxying prototype route) | — | nominate payoff faces | service role, `is_public` rows only | `get_signatures_page` (2c) |
| `shareTemplates` | `podcasts/[id]/guests/[x]/share-templates` | nominate share cards | service role | — (small) |
| `pledgeStats` / `boostSummary` | `podcasts/[id]/pledge-stats`, `…/boost-summary` | nominate money steps | service role | page core (2b) |
| `topics` create / vote / unvote | `topics` POST, `topics/[id]/votes` | nomination Server Actions | anon reads + service-role writes | 2d |
| `catalystRallies` | `…/catalysts/[catalystId]/rally` | nomination Server Action | service role | 2d |
| `speakerNominations` list / stats / top fans | `speakers/[xHandle]/{nominations,stats,top-fans}` | profile speaker view | service role (board), anon (stats, fans) | the podcast board's list contract with the podcast as the varying axis; `_sections` aggregates |
| `profileActivity` `loadKolActivityFeed` / `loadUserActivityFeed` | (inside `profiles/[username]/activity`) | profile speaker / fan view, picked by view | anon | `get_activity_page` (2c), profile-id keyed — §9 |

Reads with no route of their own are called directly: `getRecommendedNominationsForFavorites`
(`nominations/recommended` was already a thin wrapper), `loadNominationActivityBatch`,
`loadTeaserNominations`, the nomination page's `loadCatalysts` (the route's GET also runs a
background Apify scrape the App Router read deliberately skips), and a slug-only profile read for the
nominate speaker (the profile route resolves a username first).

Server Actions keep each route's rate limit by calling the route's limiter
(`utils/apiSecurity.ts` `rateLimit`) with the same `<ip>:<route path>` key — the fan's own IP,
since an action receives their request.

## 9. Handle-keyed reads to move to profile ids and slugs

**Rule for v2: key every person by `profile_id`, return `slug`, never match on `x_handle`.**
Profiles are canonical on `slug` (every profile has one; the App Router profile page is addressed
by slug only and links nothing else), and a handle is optional — X-less speakers have none,
and a handle or username can equal another profile's slug. The reads below still key on or
return the X handle, so the slug-only App Router pages work around them today (no new RPCs during
the migration). Each is a v2 migration item, not a local fix.

| Read (today) | Keyed by handle how | Used by (App Router) | Effect today | v2 target |
|---|---|---|---|---|
| `get_kol_activity_feed(p_x_handle)` | `WHERE` on normalised `x_handle`; joins `profiles` on handle | profile speaker view: hero ticker + Recent Activity (`loadKolActivityFeed`) | an X-less speaker has no activity; a handle collision merges people | `get_activity_page(subject = nominee_profile_id)` returning actor + nominee `slug` |
| `get_user_activity_feed(user_id)` | projects `nominee_x_handle` / `speaker` by handle; joins `profiles` on normalised handle; vote rows read the deprecated `podcast_nomination_votes` | profile fan view: activity + comments (`loadUserActivityFeed`) | rows carry no slug, so nomination / favourite-speaker rows render **unlinked**; X-less nominees don't join | same `get_activity_page(subject = actor profile_id)`; `nomination_signatures`; return `nominee_slug` |
| `campaign_speakers.x_handle` (`ilike`), `campaign_speaker_votes` | the legacy campaigns table has no profile id | profile speaker view: campaign topics (`loadSpeakerCampaigns`), `CampaignVoteRow` → `GET /api/v2/profiles/[x]/campaigns` | an X-less speaker has no campaign topics | add `speaker_profile_id` (a migration — v2, not the page) or retire the legacy campaigns section |
| `topics.speaker_x_handle` | engagement check matches the speaker's handle | profile board: a voted row's Shape → Rally step (`loadViewerTopicEngagement`); `AtomicTopics` `speakerXHandle` | an X-less speaker's rows always offer Shape | `topics.speaker_profile_id` **already exists** (migration `20260610100006`): switch the read to it — the first item to take |
| `fetchNominationBoostTotals` `totalsForHandle` | fallback for boost rows with no `nominee_profile_id` | profile board money badges (`services/speakerNominations`) | legacy handle-only boosts still count | backfill `nominee_profile_id` on boosts, drop the fallback |
| Speaker share-card storage (`getSpeakerShareImageUrl(x_handle, …)`) | legacy handle-keyed object path | not read by App Router (slug path only) | an old handle-keyed card is not found → the next candidate | stop writing / delete the handle-keyed copies |
| `get_podcast_nomination_votes_count(p_x_handle)` | handle filter | not used by App Router (the Pages speaker SEO counts) | X-less speakers count 0 on the Pages route | `_sections` aggregate by `nominee_profile_id` |

**Links outside the profile page** that still build profile URLs from a handle or username —
not RPCs, but the same migration: the App Router landing's speaker list (`profileUrl(sp.x_handle)`,
a hard link to the Pages route), the shell's "Your profile" / Settings (`username`), and the
Pages tree throughout. The profile-keyed routes whose path segment is still *named*
`[xHandle]` (`/api/v2/speakers/[xHandle]/*`, the nomination route) already resolve a slug.

## 10. Authorization: admin controls are client islands, grants are checked on the server

**Rule: a page's HTML never depends on who is looking — not even for admin controls.** First
shipped for the Admin Hub (2026-09-30, [admin-hub.md](../../features/admin-hub/architecture.md) "Podcast managers"); the
rest of the page's admin furniture moves the same way.

- **Page (server).** Renders the same HTML for everyone and mounts a small `"use client"`
  island where a control may appear (`app/_shared/islands/AdminHub.tsx`). No `isAdmin` on the
  page model, no identity read, no per-viewer branch — which is what lets the page, and every
  read under it, be cached (§2e) without a viewer axis.
- **Island (client).** Signed out: renders nothing, asks nothing. Signed in: asks ONE small
  question about ITS subject after hydration (`GET /api/v2/admin/hub/access?kind=&podcast=&profile=`
  → `{ viewer: "admin" | "manager" | null }`, `private, no-store`, 200 with `null` for no
  access), then shows the control; the heavy UI loads on first press (`next/dynamic`,
  `ssr: false`). The answer only decides what to SHOW.
- **Every write and every admin read (server).** Re-checks the same grant through ONE gate —
  `requireHubAccess(req, res, { podcastId })` (`lib/api/adminGate.ts`) for routes, the same
  resolution in-process for Server Actions — never trusting the island's answer. A write the
  grant does not fully cover is narrowed further on the server (a manager's Manage/Seed save is
  row-scoped: `services/podcastManagers/scope.ts`).

**The grant model.** A grant is (who, subject): a dLogos address holds every subject;
`podcast_managers` grants one podcast and — through it — its nomination pages. The gate takes
the subject from the request (`managedPodcastId(ref)`, a save's `context.podcast_id`), or
`ANY_PODCAST` for a read that names no page (a job-status poll: its id is an unguessable
capability handed to whoever submitted it; the read-only prompt list).

**How v2 RPCs, Server Actions, services and async functions implement it:**

1. **No `p_is_admin` / viewer parameters on page RPCs.** `_gate`/`_core`/`_sections` (§2a–b)
   return what EVERYONE sees. Admin-only facts become their own read, called only by the
   island or the hub after the grant check (e.g. the hub's `overview`/`seeding`).
2. **One grant read, one service.** `services/podcastManagers` (`isPodcastManager`,
   `managesAnyPodcast`) is what the gate, the access route and any Server Action call. A v2
   `get_viewer_grants(p_email, p_podcast_id)` may replace the two queries when a page needs
   several grants at once; its callers stay the gate and the access route.
3. **Server Actions authorize like routes.** An action that writes on a manager's behalf
   resolves the viewer from the signed identity cookie, calls the same grant service for the
   subject the ACTION is bound to (the slug target, §8 — never an id from the client), and
   scopes its writes the same way. A mutation RPC (§2d) takes the resolved subject, never a
   caller-supplied row id without an ownership check.
4. **Services return `ServiceResult`, gates stay in the route.** `listPodcastManagers` /
   `addPodcastManager` / `removePodcastManager` are pure over a client; HTTP concerns and the
   grant check live in `pages/api/v2/admin/hub/managers.ts` (§8's split).
5. **The one server-side exception is a decision that cannot wait for the client**: whether a
   HIDDEN nomination page 404s. It is asked only when the page is hidden
   (`seesHiddenPage` → `loadHubViewer`), never on the common path, so it costs nothing to
   caching.

**Done across the App Router pages (2026-09-30):** no page model carries `isAdmin`. The
admin-only branches that were still server-decided are gone rather than converted — the
"Featured" tabs show only when something is featured, the Catalysts/Updates admin empty
stubs are removed (adding the first one is the hub's job) — and the welcome modals ask
"is this an admin?" client-side (`useIsAdmin`) inside their own islands
([app-router-migration.md §15](app-router-migration.md)). Left server-side: the hidden-page
gate (point 5) and the shell's Admin menu (a link to `/admin`, chrome not a page tool). The
legacy per-route checks (`isDLogosEmail` inside ~35 non-`/admin` routes: `embedded-media`,
`…/catalysts`, `…/metadata`, `topics/[id]/feature`, …) serve only the retired Pages tools;
any that an island needs again moves onto `requireHubAccess` — logged in
[`docs/tech-debt.md`](../../tech-debt.md).

```mermaid
sequenceDiagram
  participant Page as Page (server, same HTML for all)
  participant Island as Admin island (client)
  participant Access as GET /admin/hub/access
  participant Gate as requireHubAccess
  participant Svc as services/podcastManagers
  Page->>Island: entity (ids only)
  Island->>Island: signed in? (else render nothing)
  Island->>Access: kind + podcast/profile (bearer)
  Access->>Svc: isDLogosEmail ‖ isPodcastManager
  Access-->>Island: { viewer }
  Island->>Island: show button → next/dynamic hub on press
  Island->>Gate: every hub read/write
  Gate->>Svc: same grant, re-checked
  Gate-->>Island: 403 or the data (writes row-scoped for a manager)
```
