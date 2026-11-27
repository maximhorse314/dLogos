# Tech debt: nominations-discovery

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][gap] Web search results show initials for people with an X photo (2026-10-21)

What: a "From the web" result's `image_url` is the model's guess or a Wikipedia thumbnail
(`services/webPeopleSearch/enrich.ts`); nothing reads X, and Google results never carry the
`pbs.twimg.com` photo id, so a person without a Wikipedia page (BLD-2566, @kareemamin) shows
initials or a made-up dead link until picked. Fix: return the results at once, then read the X
photo (`xProfiles.getProfile`), copy it with `storeXPhoto` and update the cached row, so the next
search shows it. Deferred: no Apify in search yet. Files: `services/webPeopleSearch/{enrich,search}.ts`.

## [S3][perf] Picking a web person waits on the X scrape (2026-10-21)

What: `createPersonFromWeb` awaits the X handle check (Apify, with up to two retries) and the photo
copy before it answers the pick. Fix: same pattern as the entry above, insert the person at once
and verify the handle and store the photo after the response. Files: `services/profiles/people.ts`.

## [S2][bug] Guest links still built from handles (2026-09-29)

The App Router nomination page serves a legacy handle URL (`/guests/sama`) in place: one slug-only
lookup (`resolveNomineeSlug`) before the wave, no redirect, and the client swaps the address bar
to the slug URL. The **Pages** nomination page still 404s a handle segment (sub-routes
`comment` / `share` / `next-step` / `voices` redirect one via `resolveNomineeIdentifier`). Until
the App Router page replaces it, every handle link below 404s on the live main page:

- **APIs addressed by handle.** `external/upload-votes`, `add-voters`,
  `campaigns/[slug]/nomination-votes` and `product/nominations/[slug]/[handle]` take the nominee
  as an X handle. Their *returned* URLs are slug-based now (response shape unchanged; a nominee
  with no profile slug still gets the handle path). Moving the inputs to slug / profile id is a
  contract change, deferred.
- **Handle-built links elsewhere:** `get_admin_seeding_overview` `href`, the edge-function
  notifiers (`nomination-signatures-*`, `nomination-media-*`, `nomination-milestone-email-sender`,
  `share-reminder-email-sender`), the `/saylor-jre` vanity redirect, `boost-checkout`'s no-profile
  fallback, and the `slug || handle` fallbacks in `lib/load-*-delphi.ts`, `lib/seo/jsonld.ts`,
  `lib/share-templates/heroCarousel.ts` and `services/search`.

## [S2][perf] Nomination page App Router experiment (`/podcasts/[slug]/guests/[xHandle]`) (2026-09-20)

Branch `perf/nomination-app-router`. Architecture: TODO —
`docs/routes/nomination.md` not yet written (see below).

- **Visual-parity pass, same day, against real backend data (not demo-mode
  fixtures) — first side-by-side comparison against the actual Pages route
  on the same nomination.** Every section had been verified in isolation
  against sparse demo fixtures; running both routes against a real,
  popular nomination (`the-joe-rogan-experience-684639a4` /
  `michael-saylor-62a357`) surfaced structural gaps no per-section demo
  check could have caught. Fixed:
  - **Dark theme was the default for every visitor.** `app/providers.tsx`
    hardcoded `defaultTheme="dark"` on `next-themes`' `ThemeProvider` — a
    leftover from the WIP scaffold, never actually checked against what
    the rest of the app does. The real default is light, forced light for
    signed-out visitors specifically so a share-link open never lands in
    dark from a stale stored preference (`components/theme/
    SignedOutLightTheme.tsx`). Fixed to match: `defaultTheme="light"`,
    `forcedTheme={isSignedIn ? undefined : "light"}`, `isSignedIn` resolved
    server-side in the route's `layout.tsx` (already had it for the
    header) and threaded into `Providers`.
  - **The nav pill strip showed 13 items including a raw internal id
    (`activity_chiron`).** `navSections` filtered out only `"saying"`;
    the Pages route's `NAV_SECTION_MAP` (`index.tsx:284-297`) is an
    explicit 9-item ALLOWLIST (Context, Pledges, Voices, Sponsors,
    Catalysts, Updates, Topics & Questions, Supporters, Videos) — every
    pinned/internal manifest entry and every section without its own nav
    pill (Deep Dive, Related, Share) was never meant to appear there.
    Fixed by filtering against `NAV_LABELS`' keys directly (now itself
    the 9-item allowlist) instead of an exclude-list.
  - **No hero image carousel — an invented avatar+podcast-logo bubble
    rendered unconditionally instead.** The Pages route's `HeroSection`
    shows `HeroShareCarousel` (the admin-curated share-template slides,
    already on `core.share_templates` — no new read) whenever any exist,
    falling back to the avatar/podcast bubble only when none do. An
    earlier pass here never wired that branch at all, so a nomination
    with real carousel slides (most popular ones) never showed its actual
    promotional image. Fixed: `selectCarouselTemplates` (the same pure
    helper) picks the slides; embla's autoplay/click-to-share becomes a
    CSS scroll-snap row (same treatment as every other carousel on this
    route) with static dots, linking to the canonical page instead of
    opening the native share sheet (a write/analytics action, Phase 1.5).
  - **The admin custom-title override was never read** — Hero always
    showed the computed default title, never `core.metadataRow?.
    custom_title`. One missing prop; fixed.
  - **There was no right-column rail at all** — the whole page was a
    single stacked column, missing the sticky vote-count/sign-form/
    Pledge/supporters-teaser rail that's the other half of the Pages
    route's two-column layout (`index.tsx:4675`,
    `grid-cols-[minmax(0,1fr)_356px]`) and the entire reason the reader
    has anything to do above the fold. This was the single largest gap:
    a Server Component static replica now exists at `_components/rail/
    NominationSignFormRail.tsx` (vote count + progress bar, decorative
    disabled name/email fields, Vote/X/Google/Pledge/Boost as canonical-
    page links, and a Supporters mini-list built from `buildSupporterRows`
    — the same pure merge helper the Pages route's own rail uses). `page.
    tsx` now wraps everything in the matching two-column grid, with the
    nav bar as a full-bleed sibling above it (matching `index.tsx:4494`
    sitting before `<Grid width="contained">` opens, not inside it).
  - **The activity/stats card rendered unconditionally with an invented
    4-stat grid never seen on the real page for this nomination.** The
    real gate (`index.tsx:4827-4882`) is two independent flags: `stats`
    (default OFF) decides whether the 4-stat grid (`NominationPulseCard`)
    appears at all; when it's off but `activity_chiron` (default ON) has
    real activity, only the bare ticker + a "View all activity →" link
    render, no card, no stats. An earlier pass rendered the stats card
    unconditionally for every nomination, which is what most shows never
    actually see. `NominationPulse` now takes `showStats`/
    `showActivityChiron` and implements the same three-way branch (stats
    card / bare ticker / nothing).
  - **Shape (topics & questions): suggested items had no cap.** Per
    explicit direction (a deliberate refinement, not a Pages-route
    behavior — verified the original has no such cap either): AI-seeded,
    zero-vote "suggested" items should only appear when the real
    (claimed) item count is under 3 and no "Show more" is needed, and only
    enough of them to round the tab out to 3 total — not the entire
    suggested pool. Fixed in `NominationShape.tsx`'s `TabList`.
  - **The header showed a "My dLogos" link never on the real nomination
    page** (a leftover from the earlier stand-in shell), and the logo
    wasn't centered. Header restructured to a 3-column grid (left links /
    centered logo / right links) with the signed-in state now labeled
    plainly ("Home") rather than a name that never existed on this page.
    Full parity (avatar, notifications, favorites) is still Phase 2 — this
    route's shell remains a disclosed stand-in, per its own `layout.tsx`
    comment, not a rebuild of the real one.
  - **Found via a live-data tweet, not demo fixtures**: `react-tweet`
    throws (`entities is not iterable`) for a real tweet whose API
    response has `entities: null` — a genuine tweet, not a missing one, so
    `Tweet`'s own not-found fallback never catches it; the throw is a
    render-time exception past Suspense. Was taking the whole Voices
    section down for one bad tweet. Fixed: each `<Tweet>` gets its own
    `SectionErrorBoundary` (reusing the same class component used for
    section-level isolation, just scoped to one card), degrading to the
    same link-out card any other platform gets.
  - **Methodology lesson #3 in this file** (see the `SectionErrorBoundary`
    entry for #1, the `RecentVotes` entry for #2): a `fullPage: true`
    Playwright screenshot, or any single screenshot taken without first
    scrolling through the page, is NOT a valid check for a
    `content-visibility: auto` section (every section on this route uses
    it). Chrome defers both layout AND paint for such content until it's
    actually been near the viewport; a screenshot taken cold (or after
    scrolling back to the top) shows large blank gaps where real,
    correctly-rendering content is — `getBoundingClientRect()` heights
    even read back as a suspicious uniform placeholder value until the
    element has genuinely been scrolled past at least once. Verified by
    scrolling through incrementally and re-measuring (heights became real
    and varied) and by taking viewport screenshots AT each scroll
    position (showed real, correct content throughout). Any future visual
    check against this route must scroll through the page first, or
    check viewport screenshots at real scroll offsets — never trust a
    single blind `fullPage` capture's blank space as a bug report.

- **`<RecentVotes>` — settled on a direct `nomination_signatures` read, no RPC,
  after two reversals in this same entry.** First call: don't port it (site-
  wide widget, deprecated-named RPC). Second call: port it as-is, reasoning
  that `get_podcast_nomination_votes`'s NAME is deprecated but it already
  reads from `nomination_signatures` — verified true against the RPC's SQL
  (`nomination_read_rpcs_profile_keyed.sql`), so the [database playbook](../database/playbook.md)'s "Key RPC
  Functions" line is accurate, not stale. **Final call, on explicit
  direction:** call it a third time and remove the RPC anyway — new code
  should not call an RPC the database playbook marks deprecated regardless of what it
  happens to read from today, since a future migration could repoint it at
  something else with nothing here to notice. `loadRecentVotes` in
  `_lib/gapLoaders.ts` (since 2026-10-16 over `services/nominations`
  `listRecentlyVotedNominations`, on Drizzle) now reads `nomination_signatures` directly (a bounded
  3,000-row recent window, embedding `podcast`/`nominee`/`voter` via
  Postgrest FK joins) and groups/ranks the top 20 nominations in JS — no
  Postgres `GROUP BY` without a view or a function, which is exactly what the
  RPC used to provide. **Known, disclosed approximation**: this ranks
  "most-voted among the last 3,000 site-wide votes", not a true all-time
  leaderboard — an old, heavily-voted nomination with no recent activity can
  drop out of the window. Arguably closer to what "Trending" should mean
  anyway, but it is a real ranking-behavior change from the RPC's
  `sort_by=votes` over the full table, not a like-for-like port. Revisit with
  a real aggregate (a view or a purpose-built function — never the
  deprecated-named RPC again) if this widget's ranking quality ever matters
  enough to measure.
  - **Update, same day: briefly moved off the SSR promise-wave onto
    `ssr: false`, then reverted back — both on explicit direction, with a
    verification step in between.** Attempt: keep bots from ever seeing this
    site-wide widget. Built `_lib/actions.ts` (a Server Action,
    `getRecentVotesAction`) called from a `next/dynamic(..., { ssr: false })`
    Client Component island (`RecentVotesTrigger`/`RecentVotesIsland`) on
    mount — Next's actual "don't render this on the server at all"
    primitive. This genuinely worked (verified: a plain `curl` never
    triggered the query and never contained the content; a real browser got
    it after hydration). But it was reverted, because a cleaner design
    surfaced once the actual constraint was confirmed: **`ssr: false`
    cannot be combined with "data requested during SSR, awaited inside the
    component, streamed via Suspense"** — searched and confirmed against
    Next.js's own docs/issue tracker, this specific combination throws
    (`ssr: false is not allowed with next/dynamic in Server Components`,
    [PostHog#26016](https://github.com/PostHog/posthog/issues/26016)), and
    separately, bot-vs-human streaming is decided once per REQUEST
    (verified against `base-server.js:1174` and
    [Next.js's Fetching Data docs](https://nextjs.org/docs/app/getting-started/fetching-data)),
    not per Suspense boundary — so no design keeps one specific
    Suspense-streamed section invisible to bots while the rest of the page
    streams normally to real browsers for the *same* request.

    **The actual resolution: check whether the content is personalized, not
    whether the requester is a bot.** `loadRecentVotes` takes no
    viewer-specific arguments — same site-wide list for a signed-in fan, an
    anonymous visitor, or a crawler (the one genuinely personalized piece of
    the original widget, "has THIS viewer already voted" per card, is
    dropped from this port entirely, same treatment as every other
    section's vote-status). With nothing identity-dependent to protect,
    there's nothing to gate behind an auth check, so it's simplest and most
    honest to render it unconditionally, in the SSR wave, streamed via
    `<Suspense>` exactly like every other section — reverted to that. The
    general principle worth keeping for later: **a genuinely personalized
    section should gate its promise creation on verified identity
    (`readServerIdentity`), not on user-agent sniffing** — checking auth is
    legitimate business logic that also happens to exclude bots (which never
    present a valid session), without the fragility of bot-detection
    heuristics or the `ssr: false` constraint above. No such section exists
    on this route yet; record this here for whichever one first needs it.
  - **Methodology lesson #2 in this file** (see the `SectionErrorBoundary`
    entry above for #1): verifying this with Playwright's
    `document.body.innerText` initially reported the island as broken —
    every real value was resolving correctly (confirmed by instrumenting
    the component directly: state updated, re-rendered with real data,
    server logs showed the Server Action firing with real bytes) but
    `innerText` kept returning empty for it. Root cause: `innerText` is
    layout-dependent, and `NominationRecentVotes`'s own root `<section>`
    sets `content-visibility: auto` — content Chrome hasn't laid out yet
    (off-screen, not yet painted) reads back as empty from `innerText`,
    unlike `textContent` (DOM-only, layout-independent) which shows it
    correctly regardless of paint state. Any future check against a
    `content-visibility: auto` section on this route should use
    `textContent`, or scroll the element into view first.
  - **Found and fixed while verifying this**: X-less nominees (no
    `x_handle`, identified by `slug` only — e.g. the demo fixtures' Jensen
    Huang) were silently dropped from the widget. `mapRecentVotes` called
    `generatePodGuestUrl(podcastSlug, nomination.x_handle)` directly, whose
    signature only accepts `string | undefined`; a `null` `x_handle` made
    it throw internally, which its own try/catch swallowed into a `null`
    return, which `mapRecentVotes` reads as "drop this card" — no error
    anywhere, just a quietly incomplete list. Fixed by switching to
    `generateGuestPath(podcastSlug, { slug, x_handle })`, the slug-first
    helper other sections already use for exactly this case.
- **Coverage as of this entry:** loaders for all 8 core bundle RPCs
  (`get_nomination_page_{core,sections,discovery,viewer,pledging,boosting}`,
  `get_public_pledge_activity` via service role, `assemblePodcastActivity`)
  plus 3 gap loaders — all direct table reads, no RPCs — (`nomination_signatures`
  comments-tab read matching its API-route counterpart exactly,
  `nomination_boosts` history read likewise, and the recent-votes read above).
  Section components at real fidelity (ported
  from the actual Pages-route components, not approximated): Hero, Section
  Nav, Presented-by strip, Sponsors, Pulse card + CSS-marquee activity ticker,
  Related Nominations. Deep Dive was built and then deliberately dropped
  (dead-simple section, not worth the file while more central sections are
  still missing — revisit alongside them). **Not yet built**: Context, Voices,
  Catalysts, Updates, Shape (topics/questions), Pledges, Supporters, Featured
  Videos, Share, RecentVotes' presentational component. **Update, same day:
  all 13 config-driven sections are now built** (Context, Pledges, Voices,
  Catalysts, Updates, Shape, Supporters, Featured Videos, Share joined the
  original six), plus the site-wide Recent Votes strip. Deep Dive stays
  deliberately dropped. Every write action still links out to the canonical
  page (Phase 1.5 scope). Simplifications made while porting the later
  sections, each a real feature cut rather than a free equivalence:
  - **Voices**: TikTok/Instagram/Facebook/Reddit render as link-out cards,
    not live embeds — those platforms' embeds need a client-side loader
    script (`react-social-media-embed`, `embed.js`) to expand a
    `<blockquote>`, which is exactly the per-mount client JS this route
    avoids. YouTube gets a real static thumbnail (links out to play, no
    inline `ReactPlayer`); Twitter gets a REAL live embed — `react-tweet`'s
    `Tweet` ships a `"react-server"` build condition specifically for this,
    so it renders full tweet HTML as a Server Component with zero client JS.
    The Recent/Top sort toggle is dropped (fixed at admin-curated order).
  - **Catalysts**: the Rally CTA (X-intent compose / clipboard-copy) is
    dropped — write scope — leaving the plain social-links row. The Info
    tooltip (Radix popover) is dropped rather than faked. Device-aware
    page size (desktop 6 / mobile 3 via `matchMedia`) becomes one fixed
    size behind the shared `Collapsible` disclosure.
  - **Shape**: upvoting, suggesting, per-item edit/delete/feature/share are
    all write/admin scope. The Recent/Top sort dropdown is dropped (fixed
    at most-upvoted). `useAutoSeedMissingInfo` — which fires an AI seeding
    request on mount for every visitor — is deliberately NOT ported, per
    the original plan's explicit call-out.
  - **Pledges**: the count-up animation and its `IntersectionObserver`
    trigger are dropped — `formatCents(stats.total_amount_cents)` renders
    the true figure directly, and the goal rail renders already filled to
    its real fraction. The vertical, hover-pausable "recent activity" crawl
    (a `ResizeObserver`-timed CSS transform loop) becomes a plain static
    list capped at 6 rows — this route's `.ticker-marquee` keyframe is
    horizontal-only (built for `NominationPulse`'s ticker); a vertical
    variant is a small enough addition to leave for later. "Your pledge"
    (reads `localStorage`) and the beneficiary admin-assignment control are
    dropped. **Surfaced a real, separate bug while wiring this section's
    Phase B dependency** (`loadSignaturesPage`'s comments read, needed for
    the activity list): `get_nomination_boosted_profile_ids`/
    `get_nomination_pledged_profile_ids` were called via `Promise.all`
    with no rejection handling, and `get_nomination_pledged_profile_ids`
    has no demo-mode handler by design — its demo client REJECTS rather
    than resolving with `{data, error}`, so the unhandled rejection took
    the entire signatures read (and the whole Pledges section, and
    initially the whole page, since Phase B had never actually been
    invoked before this) down with it. Fixed: `Promise.all` → `Promise.
    allSettled` in `_lib/gapLoaders.ts`, degrading to "nobody boosted/
    pledged" on either rejection. This was a latent bug in already-existing
    code, only now exercised because Phase B (`preloadNominationPhaseB`)
    had never been wired into `page.tsx` until this session.
  - **Supporters**: the search box is dropped (already-logged known
    simplification below), along with admin feature/edit/delete controls
    and the Media tab (video/audio testimonial playback — belongs with
    Featured Videos' own playback island instead of duplicating it here).
    Kept: All / Featured / Comments / Boosting / Pledging tabs. Per-tab
    "show more" is the shared `Collapsible` over each tab's already-loaded
    page, not the original's infinite server pagination — going further
    needs `?supporters_page=n`, not yet wired.
  - **Featured Videos**: the admin candidate tray (feature/unfeature) is
    dropped. "Add your voice" links out instead of opening the record/
    quick-vote flow. Reuses the already-built `VideoPlayer` client island
    (click-to-play, in place, Mux player dynamic-imported) instead of the
    original's modal `TestimonialPlaybackDialog`.
  - **Share**: the swipeable tone-template carousel (`ShareImagePreview` —
    canvas rendering, embla-driven) is dropped in favor of the single
    default ("gd") share image as a plain `<Image>`. This is a real feature
    cut, not a free simplification: tone selection has no read-only
    equivalent. The six social buttons are a genuine `"use client"` leaf
    (`_components/islands/ShareButtons.tsx`, re-exporting the existing
    `ShareSocialButtons` so `useShare`'s chokepoint rule holds without
    editing the shared component). The real host now comes from
    `headers()` instead of a `typeof window` guess.
  - **Pulse's activity chiron does not yet merge pledge/boost activity.**
    It only reads `assemblePodcastActivity` (`loadNominationActivity`); the
    Pages route additionally merges in `useNominationPledgeActivity` and a
    boost list before rendering its own activity feed. Revisit when
    `NominationPulse` gets its next pass — `loadNominationPledgeActivity`
    (`_lib/gapLoaders.ts`) already exists and is unused by any section yet.
  - `lib/nomination/sections.ts` gained `resolvedTitleFor`/`resolvedSubtitleFor`
    — the admin's saved `page_config.sections[].title`/`.subtitle` override
    when present, else the manifest default — used by every section built
    from `NominationContext` onward instead of each one re-deriving it.
- **Phase 1.5 restoration plan for the dropped read-interaction controls
  (sort toggles, the Supporters search box).** These are not write actions,
  but per explicit direction they come back in Phase 1.5 alongside the real
  write islands, as Server-Action-backed client leaves rather than staying
  dropped indefinitely or being re-added as client-side re-filtering over
  already-fetched data (the SWR-era behavior this route exists to move away
  from). Concretely, when Phase 1.5 lands:
  - **Voices' Recent/Top sort toggle** and **Shape's Recent/Top sort
    dropdown**: a small `"use client"` control (radio pair or dropdown)
    submits a Server Action with the chosen sort key; the action re-derives
    the section's data server-side (calling the same exported loader the
    page itself uses — `loadNominationSections`, already primitives-in per
    Step 3's design) in the requested order and returns it, and
    `revalidatePath` (or the action's own returned markup, per whichever
    `useFormState` shape is cleanest at the time) makes the reordered list
    visible. The section around the control stays server-rendered; only the
    toggle itself is the client leaf.
  - **Supporters' search box**: same shape — a text input inside a
    `<form action={...}>` calling a Server Action that re-queries
    `nomination_signatures` filtered by the typed term (server-side,
    against the full set, not a client-side `.filter()` over one already-
    loaded page — fixing the original's own known limitation, logged below,
    that it "only filters rows already loaded"). `useFormStatus` gives a
    pending indicator on submit, matching the pending-state pattern already
    decided for real writes (Step 4's Phase 1.5 preview — a real re-render,
    no fake/optimistic state).
  - **Not planned for Server Actions**: per-tab pagination ("show more").
    That is bookmarkable, cacheable list state with no write semantics —
    the plan's original `?<sectionId>_page=n` + `<Link>` design (searchParams
    + soft navigation, zero client JS) still applies there, and stays the
    default unless a specific control turns out to need the Server Action
    shape instead once this is actually built.
- **Hero's "to discuss" chip renders empty.** It needs the `sections` promise
  (topics/questions), which Hero doesn't currently await — Hero is in the
  `core`-only blocking group per the streaming design, and awaiting the much
  heavier `sections` payload there would undo the point of splitting it out.
  Fix: wrap just that chip in its own `<Suspense>` boundary awaiting
  `sections`, independent of the rest of Hero.
- **No per-section skeletons yet.** `SectionSkeleton` is one generic
  `animate-pulse` block reused everywhere, not the "small but meaningful part
  of the future screen" the Next docs recommend. Low cost to fix once the
  remaining sections exist and their real final heights are known.
- **All write CTAs on the built sections link to the canonical `/podcasts/…`
  page** (vote, pledge/boost/notify/favorite/share icons in the nav, "Vote for
  X" on related-nomination cards) — Phase 1.5 scope per the plan.
- **`SectionErrorBoundary` — earlier "confirmed broken" conclusion was a
  methodology error, not a real bug; now wired in and verified working.** The
  original finding was reached by `curl`-ing the route and grepping the raw
  HTML for the fallback's text ("couldn't load"), which always matched — the
  test itself was invalid, not the boundary. Root cause of the false
  positive: `fallback` is a **Server Component prop** passed to a **Client
  Component** (the boundary), and React must pre-render any Server Component
  passed as a prop to a Client Component before it can cross that boundary —
  a Client Component has no way to execute Server Component render logic
  itself. That means the fallback's rendered HTML is serialized into the
  RSC/Flight payload as inert prop data on **every** request, regardless of
  which branch (`children` vs `fallback`) is actually the one displayed.
  Grepping raw wire HTML for that text proves nothing either way. Correct
  verification method: Playwright against the actual rendered DOM
  (`document.body.innerText`), not the wire payload. With the boundary
  wrapping `PulseSection` and `RelatedSection`, a real failure-injection test
  (a temporary `throw` inside `PulseSection`, reverted after) confirmed: HTTP
  200, "Activity couldn't load" appears exactly once (the genuinely-failing
  section), Hero/Nav/Related all render normally. Isolation works as
  designed; both sections are now wrapped in `page.tsx`.
  **Separate, real lesson from the same debugging pass:** `npm run build 2>&1
  | tail -N` reports `tail`'s exit code (always 0), not the build's — this
  silently hid an actual `Failed to compile.` ESLint error
  (`app/global-error.tsx` used `<a href="/">` instead of `<Link>`, tripping
  `@next/next/no-html-link-for-pages`) across multiple builds in this session
  that were wrongly reported as passing. Always check a build's exit code
  directly (`npm run build; echo $?`, no pipe) rather than through `tail`.
- **`loadRecentVotes` shipped two real bugs invisible in demo mode, both only
  surfaced by testing against real production data (per this session's
  standing directive to verify against the actual URLs, not fixtures).**
  Demo mode's fake Supabase client doesn't validate column existence or model
  embed-join cost, so neither would have been caught without a real backend:
  1. **`column profiles_1.display_name does not exist` (Postgres 42703).**
     `nominee`/`voter` profile embeds selected `display_name`, a column that
     never existed on the real `profiles` table — confirmed against
     `supabase/migrations/20250320224025_remote_schema.sql`'s actual
     `CREATE TABLE "public"."profiles"` (no `display_name`; `username`/`slug`
     were added later, separately). Fixed by dropping it from both embeds.
  2. **8+ second query, 851,780-byte payload, against real data.** The
     original query embedded `podcast:podcasts(...)`,
     `nominee:profiles(...)`, and `voter:profiles(...)` on **every** row of
     the 3,000-row scan window before aggregating down to the top 20 — i.e.
     paying the full 3-way join cost 150x over. Restructured into two steps:
     a bare-column scan (`podcast_id, x_handle, nominee_profile_id,
     signer_id, created_at`, no embeds) to rank groups in JS, then one
     targeted `Promise.all` of three `.in()` queries embedding
     podcast/nominee/voter details for only the ~20 winning groups. Measured
     against the same real nominations: total payload dropped to ~227KB
     (`recentVotes:scan` ~217KB + three enrichment queries a few KB each),
     and because the section is Suspense-streamed independently, it no
     longer blocks the page response at all — page `elapsedMs` (the part
     that gates first paint) dropped to 359–966ms. This is the same
     "payload-bound, not query-bound" lesson from `nomination-page-ssr.md`
     applied to a loader written without checking it — a reminder that a new
     gap loader needs the same payload-size scrutiny as the original bundle
     RPCs, not just a "does it run" check against demo fixtures.
- **`SectionShell`'s heading/subtitle drifted from the real page's typography —
  two separate bugs, both only visible by looking at the rendered page, not
  the code alone.** (1) `SectionShell.tsx`'s `<h2>`/`<p>` used generic Tailwind
  (`text-xl font-semibold` / `text-sm text-gray-600`, default sans font)
  instead of the actual delphi-register recipe every real section header
  uses (`EditableSectionHeading.tsx`'s `HEADING_CLASS` / `EditableSectionSubheading.tsx`'s
  `SUBTITLE_CLASS`, and `V3SectionHeader.tsx`'s non-editable rendering path):
  `font-author text-[22px] sm:text-[28px] font-[550] tracking-[-0.015em]
  leading-[1.15]` for the title, `font-dm-sans text-sm text-gray-500
  leading-relaxed` for the subtitle. Titles were technically visible (dark
  ink on light paper, full opacity) but rendered in the wrong font at the
  wrong weight, reading as noticeably weaker than the rest of the page's
  branded headings — confirmed via a Playwright computed-style check, not
  assumed. (2) Three manifest entries in `lib/nomination/sections.ts` —
  `supporters`, `featured_videos`, `share` — had no `defaultTitle` at all, so
  `resolvedTitleFor` returned `undefined` and `SectionShell`'s `{title &&
  (...)}` guard skipped the header entirely: those three sections rendered
  with **no heading**, not just a faint one. Fixed by adding their real
  default titles (matching `NominationSupportersSection.tsx`,
  `NominationFeaturedVideosSection.tsx`, `NominationShareSection.tsx`'s
  `DEFAULT_TITLE`s) and, for Supporters' dynamic subtitle ("N people
  catalyzing dialogue", not a static string so it can't live in the
  manifest), computing it at the `page.tsx` call site from
  `resolvedCore.signatureCount`, same pattern already used for `pledges`.
  Re-verified with Playwright screenshots scrolled through the entire page
  against the real backend — every section heading now renders in the
  correct font/weight and none are missing.
- **Phase 1.5 started — Vote is the first live write, everything else on
  the rail still links out.** `_lib/actions.ts` (`voteAction`, `"use
  server"`) + `_components/islands/VoteForm.tsx` (`"use client"`,
  `useFormState`/`useFormStatus`) replace the decorative name/email fields
  and Vote button in `NominationSignFormRail.tsx`. Deliberately a thin
  wrapper, not a second implementation: it POSTs to the existing
  `legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` route
  server-to-server (`User-Agent: INTERNAL_API_USER_AGENT`, the same escape
  hatch `legacy/to-port/api/v2/admin/seed-nomination/why-this-matters.ts` already
  uses to get past `utils/apiSecurity.ts`'s bot detector for a bare server
  fetch) rather than re-deriving that route's idempotency probe, rate
  limiting, auto-favoriting, Resend event and share-image invalidation — all
  real business logic CLAUDE.md §1's single-canonical-source rule says must
  stay in one place. On success it calls `revalidatePath` on the RSC route's
  own path, so the response carries the freshly re-rendered vote count —
  confirmed genuinely live end-to-end via Playwright against the real
  backend (not demo mode): submitted a real vote, watched the rail's count
  go 1,048 → 1,049, then loaded the page in a fresh browser context and got
  1,049 back, proving the write landed in the database rather than being a
  client-side artifact.
  - **Real bug hit and fixed while building this**: a `"use server"` file
    may only export async functions — `actions.ts` originally also exported
    an `INITIAL_VOTE_STATE` object constant alongside `voteAction`, which
    fails at runtime (not build time) with "A "use server" file can only
    export async functions, found object," caught by `SectionErrorBoundary`
    around the sign-form rail. A type-only `export interface VoteFormState`
    is fine (erased by TypeScript, so it produces no runtime export); the
    constant moved into `VoteForm.tsx` instead.
  - **Still link-outs, not yet ported**: Pledge, Boost, the X/Google
    quick-vote buttons, the Recent/Top-Boosters/Top-Pledgers sort select,
    and every other write CTA on the page (topic upvote/suggest, rally,
    nominate, share, notify, favorite). Same eager/dynamic island tiering
    from the plan applies when those are picked up next — Pledge and Boost
    are next in the eager tier.
  - **No `hasSigned` state yet**: a visitor who has already voted still sees
    the empty form rather than a "you've voted" state — `loadNominationViewer`
    already fetches `signature`/`signerStats` but the rail doesn't consume it.
    Worth wiring before this goes further, since right now a returning voter
    gets `already_signed` only after re-submitting the form.

## [S2][bug] X-less nominees depend on a slug→profile-id lookup that only three loaders do (2026-08-18)

An X-less nominee's `x_handle` is the empty string, so anything keyed on a handle — the
money hovers, the activity ticker — is silently blank for them, which reads as a quiet
nomination rather than a missing lookup (the g132 class). `loadNomineeProfileIdsBySlug`
closes it for /, /explore and /speakers because `get_podcast_nomination_votes` returns a
slug and no id. Any FUTURE surface built on that RPC has to remember to do the same.

**Fix:** have the RPC return `nominee.id` alongside `nominee.slug`, and drop the extra
lookup from all three loaders.

## [S2][bug] X-less nominee reads — remaining gaps after the 2026-07-27 read fix (2026-07-27)

Found by an adversarial review of that change; fixed items are noted in the commit.

- **[RESOLVED] `useTopics` conflated "no speaker filter" with "filter by nobody".** When neither
  `speakerProfileId` nor a VALID `speakerXHandle` is supplied, no speaker param is
  sent and `get_topics_with_stats` returns **every topic in the podcast** — rendered
  as if it belonged to the selected guest. On the guest page this is now correct
  (it passes `resolvedNominee.id`), but three other call sites still pass only a
  handle and so break for an X-less guest:
  `legacy/pages-router/components/podcast/v2/PodcastPageV2.tsx` (~710),
  `legacy/pages-router/components/dwarkesh/DwarkeshPodcastPage.tsx` (~524),
  `components/podcast/nominate/AskStepContent.tsx` (~711) —
  each passes `selectedNominationForTopics.x_handle || ""`, which is `""` for an
  X-less guest. Worse than a blank section: submissions made from those modals post
  `speaker_profile_id: null` + `speaker_x_handle: null`, and
  `tg_sync_topic_speaker_profile` then takes its "both NULL = podcast-level topic"
  branch, so the topic is silently saved **un-attributed** and surfaces on the
  podcast page. Fix by threading a profile id at those three sites; consider making
  `useTopics` refuse to fetch when a guest context was intended but no usable
  identity was resolved, so this can't fail open again.
  **Fixed:** all three sites now pass `nominee_profile_id` / `selectedSpeaker?.id`
  (`PodcastNomination` already carried `nominee_profile_id`), and `createTopic` now
  FAILS CLOSED — if a non-empty speaker reference is not a usable handle and no
  profile id was supplied it refuses and toasts rather than posting both identities
  as null. Reads at those sites are correct once the id is threaded; the guard is
  the backstop for any future caller.
- **`nominee` (the JSONB from `get_podcast_nomination_votes`) has no `id` key** — it
  builds only `{first_name,last_name,x_handle,bio,image_url,slug}`
  (`20260702140000`). Because `UserIdentity.id` is optional, `nominee.id` compiles
  and is silently `undefined` everywhere; `index.tsx` (~2391) has a pre-existing
  `id: nominee.id || ""` that has always been empty. Either add `id` to the RPC's
  jsonb_build_object or drop `id` from the type consumers rely on. Until then,
  **always use `resolvedNominee.id`** for nominee identity on the guest page.
- **[RESOLVED] `metadata.ts` computed `normalizedHandle = formatTwitterHandle(xHandle)`**
  (~93) purely for a now-dead "invalid handle" 400 (a slug is always truthy), and
  its no-row default payload returns `x_handle: "@<profile-slug>"` — a slug typed as
  a handle. No consumer reads that field today, so latent only. **Fixed:** the dead
  guard is gone (with its now-unused import) and the default payload returns the
  nominee's real handle, `""` when they have none.
- **[RESOLVED] `/api/v2/topics` POST echoed a raw DB error.** It accepts both
  `speaker_profile_id` and `speaker_x_handle`; a caller supplying a disagreeing pair
  trips the trigger's must-agree branch and the handler returns
  `createError.message` verbatim (a profile UUID plus DB internals in `error`, no
  user-facing `message`). No in-repo caller can produce a mismatch, but this
  violated the envelope rule in the [api playbook](../api/playbook.md). **Fixed:** logs the driver message and
  returns the stable code `topic_create_failed` plus a user-facing message.
- **Naming still lies.** `formattedXHandle` (guest page), the `[xHandle]` route
  segments, and the `xHandle` prop on `NominationCatalystsSection` all carry a
  profile SLUG for an X-less nominee. The type is `string` and the name says handle,
  which is the root of this entire bug class (it produced a fake `@slug` mention and
  a slug-as-handle DB filter). Rename to `nomineeIdentifier` / `[nominee]`; the API
  folder rename is URL-neutral (it only changes the `req.query` key).

## [S2][bug] V3 podcast-page topic filtering by an X-less guest (2026-07-27)

- **[RESOLVED] Selecting a guest in the V3 topics filter showed the whole podcast's
  topics.** `V3TopicsQuestions` keyed `selectedGuests` on `V3Nominee.xHandle`, which
  is documented as `""` for an X-less nominee. Two consequences: every X-less nominee
  collided on the same `""` key (selecting one highlighted them all), and
  `apiSpeakerHandle` was `""` → falsy → **no speaker param reached the API**, so the
  list rendered podcast-wide topics while the UI claimed a single-guest filter.
  Fixed by adding `V3Nominee.profileId` (populated from `nomination.nominee_profile_id`
  in `mapNominationsToV3Nominees`), keying selection on a `guestKey()` of
  `profileId ?? slug ?? xHandle`, and teaching `useTopicsInfinite` to send
  `speaker_profile_id`.
- **STILL BROKEN: the multi-guest (>1 selected) client-side filter cannot match an
  X-less guest.** It compares `V3Topic.guestContext`, a DISPLAY string built as
  `` `For ${t.speaker_x_handle}` ``, which is `undefined` for a topic whose speaker has
  no handle. Fixing it properly requires `speaker_profile_id` in the
  **`get_topics_with_stats` RETURNS TABLE** (it is accepted as a *parameter* but not
  returned — `20260702140000`), then carrying it on `V3Topic` and matching on identity
  instead of a rendered label. Needs a drop-and-recreate migration of that RPC, so it
  was left out of this pass. Current behaviour is fail-open (unfiltered) rather than
  fail-silent (empty), which is the safer of the two.
- **Legacy surfaces were wired too but are not the priority** — `PodcastPageV2.tsx`
  and `DwarkeshPodcastPage.tsx` now pass `nominee_profile_id`, and `AskStepContent`/
  `nominate.tsx` pass `selectedSpeaker?.id`. These are hardcoded/prototype pages; V3
  is the one that matters. The `createTopic` fail-closed guard covers them regardless.

## [S3][dx] `/profiles/<x>` resolves an X handle before a slug (2026-09-28)

`legacy/pages-router/lib/load-profiles.ts::loadProfileWithActivity` tries username, then `x_handle`, then `slug`.
A junk row whose `x_handle` equals a real profile's slug takes that URL: on staging
`/profiles/michael-saylor-62a357` renders the nameless fan row `4b591216` instead of Michael
Saylor (`/profiles/saylor` works). The custom-template nominee lookup (then `lib/share-templates/customTemplatesDb.ts`, now
`services/shareCards/customTemplates.ts`) had the same collision and was fixed (g176). Fix: slug first for a bare identifier, handle only
for an `@`-prefixed one.

## [S3][cleanup] Reads still keyed by X handle — migrate with the v2 RPCs (2026-09-24)

Profiles are canonical on slug, and the App Router profile page is slug-only, but several reads it
depends on key on or return the X handle: `get_kol_activity_feed`, `get_user_activity_feed`
(no slugs, so fan-feed rows render unlinked), the legacy `campaign_speakers` table, topic
engagement by `topics.speaker_x_handle` (`speaker_profile_id` already exists — the quickest
switch), and the boost-total handle fallback. Full list, effects and targets:
`docs/archive/2026-10-app-router-docs/page-rpc-redesign.md` §9. Not fixed in the migration (no new RPCs).

## [S3][cleanup] `page_config.sections` duplicates are handled in code, not data (2026-09-24)

A stored `page_config` can list the same section id twice, and the live nomination page was
serving two `<section id="related">` because of it — 169 duplicate elements and an invalid
duplicate DOM id, which the `#hash` anchor, `data-section-ref-key` and the section's list
query param all key off.

`resolveNominationSections` (`lib/nomination/sections.ts`) drops repeats at read time: first
occurrence wins, `order` renumbered over the survivors. Shared code, so both routers get it.

**A cleanup migration was written and then deliberately dropped.** The stored data stays as
it is. The durable fix belongs on the write path — a v2 save should reject a duplicate id
rather than have every reader defend against it — and that is recorded in
`docs/archive/2026-10-app-router-docs/page-rpc-redesign.md` §7 alongside the other v2 RPC work.

## [S3][cleanup] legacy rally modal retired for nominations, not for everything else (2026-09-04)

- **`UniversalShare` still serves six share contexts the nominate flow has no entry
  for.** The NOMINATION rally moved to the full-screen flow today (guest page
  `handleShare`, `KOLProfileView`'s board Rally button), and `StepRally.tsx` carries a
  do-not-extend banner for that path. What still legitimately opens it: podcast share
  (`PodcastCard`, `V3PodcastPage`), topic/shape share (the guest page's remaining
  `setUniversalShareTopic` sites and `V3PodcastPage`), episode, contributor and
  highlight (`V3PodcastPage`), speaker profile share (`KOLProfileView`) and fan profile
  share (`FanProfileView`). Retiring the component outright means giving the flow —
  or some successor — an entry for each of those objects, which is a much larger
  design question than the rally swap was. Until then the file stays live and the two
  systems coexist by context, not by flag.
- **Three now-dead `UniversalShare` states linger on the guest page.**
  `universalShareNominee`, `universalShareVoteResult` and `universalShareCommentMode`
  are each only ever *reset* now (`undefined`/`null`/`false`) — no code path sets any
  of them to a live value since the rally swap and the earlier "Add your voice"
  migration. They still get passed as props (`shareNominee`, `initialVoteResult`,
  `commentMode`, `commentContext`, `onCommentComplete`), so the mount reads as if the
  legacy nominee and comment paths were still reachable when they are not. Safe to
  delete together with those props; left in this pass to keep the diff reviewable
  against a 5,800-line page.
- **`customTitle` is not carried into the new rally deck.** The legacy
  `shareNominee` payload threaded the guest page's `localCustomTitle` into the share
  card; the flow composes its own message and card copy instead. Nobody has asked for
  a per-nomination custom title on the new deck — worth confirming with Ankit before
  anyone reintroduces it as a prop.

## [S3][gap] `[xHandle]` route segment rename — blocked, with an audit (2026-07-27)

The segment name is a lie for X-less nominees (it receives a profile SLUG), and that
mismatch caused this whole bug class. But renaming it to `[nominee]` is **premature**,
not merely large: the rename is URL-neutral (the folder name only sets the `req.query`
key) yet it would advertise an identifier contract that most of the segment does not
honour. Audit of `legacy/to-port/api/v2/podcasts/[id]/nominations/[xHandle]/**`
(resolves-identifier / raw-`x_handle`-filters):

| Endpoint | resolves | raw handle filters |
|---|---|---|
| `catalysts.ts` | 3 | 0 |
| `catalysts/[catalystId]/rally.ts` | 3 | 0 |
| `metadata.ts` | 4 | 0 |
| `updates.ts` | 3 | 0 |
| `signatures/index.ts` | 6 | 0 |
| `signatures/[signatureId]/comment.ts` | 4 | 0 |
| `what-people-are-saying.ts` | 2 | 0 |
| `videos/upload.ts` | 2 | 0 |
| `research.ts` | 2 | **2** |
| `videos/index.ts` | 2 | **2** |
| `videos/[videoId]/status.ts` | 2 | **1** |
| `media/index.ts` | 0 | **2** |
| `media/[mediaId]/feature.ts` | 0 | **1** |
| `media/[mediaId]/moderate.ts` | 0 | **1** |
| `videos/[videoId]/feature.ts` | 0 | **1** |
| `videos/[videoId]/moderate.ts` | 0 | **1** |
| `signatures/[signatureId]/feature.ts` | 0 | **1** |

- **Good news:** every endpoint the guest page actually calls is identifier-aware, so
  X-less nominees work on the page. (`signatures` and `what-people-are-saying` were
  already migrated by the earlier vote-path work; `catalysts`/`updates`/`metadata`/
  `rally` in this pass.)
- **Worst offenders are the MIXED ones** — `research.ts`, `videos/index.ts`,
  `videos/[videoId]/status.ts` resolve the identifier in one code path and filter raw
  `x_handle` in another. An internally inconsistent endpoint is harder to reason about
  than a uniformly legacy one; convert these first.
- **`videos/*` cannot support X-less at all yet regardless of the route work:**
  `nomination_videos.x_handle` is still `NOT NULL` with the `LIKE '@%'` CHECK
  (deliberately excluded from `20260727120000`). Relax that first or the endpoint
  conversion is theatre.
- Sequence: convert the 8 handle-only/mixed endpoints → relax `nomination_videos` →
  then rename the segment (and the guest page's `formattedXHandle`) in one sweep.

## [S3][cleanup] Final-review findings — fixed and remaining (2026-07-27)

An adversarial review of the whole X-less change found two HIGH bugs that TypeScript and
the unit suites could not see. Both are fixed; the pattern is the lesson.

- **[RESOLVED, HIGH] `podcast_embedded_media`'s three flag-driven CHECKs were never
  relaxed.** `20260727120000` only widened the *canonicalization* CHECK on the three
  tables whose `x_handle` was NOT NULL. This table's handle was already nullable, so it
  looked done — but `_nomination_requires_both`, `_speaker_requires_handle`, and
  `_requires_podcast_or_handle` all demanded `x_handle IS NOT NULL`, and CHECKs run
  AFTER the BEFORE-trigger derives a NULL handle. So `nomination.embedded_media` and
  `speaker.embedded_media` still could not be written for an X-less nominee, and a
  speaker-scoped row was unrepresentable. Fixed by `20260727180000`. It stayed hidden
  because those prompts returned empty lists — fixing the prompts alone would have
  turned `no_content` into a hard constraint violation.
- **[RESOLVED, HIGH] `id: nominee.id` made the whole app-side identity fix dead code.**
  The guest page passed `nominee.id`, which is ALWAYS undefined (the RPC's nominee
  jsonb has no `id`), so "Seed with AI" stayed hidden for every X-less nominee AND
  `nomineeIdentity()` took its `x_handle` fallback for everyone — the profile-keyed save
  path never ran in production. Now `nominee.id ?? resolvedNominee.id ?? undefined`.
  **This bit twice in two commits.** Permanent fix: add `id` to
  `get_podcast_nomination_votes`'s `jsonb_build_object`, or remove `id` from the
  `UserIdentity` shape consumers read, so the hole stops being type-invisible.
- **[RESOLVED]** `useTopics.createTopic` sent BOTH identities (trips the trigger's
  must-agree RAISE once a cached `nomination_signatures.x_handle` goes stale — nothing
  re-syncs children when `profiles.x_handle` changes); `useTopicsInfinite` lacked the
  `isValidTwitterHandle` guard; `formatCampaignContext` silently dropped Airtable arrays
  and numbers (so multi-select fields like "Demand Driver" contributed nothing); the
  metadata GET 404'd where its siblings return 200 + empty; raw driver messages were
  still echoed in `error` on the three rewritten routes; `20260727160000` was not
  re-runnable (an APPEND, unlike a replace, duplicates on replay) and `20260727140000`
  could pass vacuously with a missing row.
- **STILL OPEN — `/api/v2/admin/why-this-matters/generate` is the last live slug→handle
  WRITE path.** The guest page's "Add Context" empty-state button sends
  `x_handle: formattedXHandle` (a slug for X-less) and the endpoint upserts
  `x_handle: normalizedHandle` on `onConflict: podcast_id,x_handle`. It only fails
  safely because `tg_assert_x_handle_shape` (added after a real 2026-06-11 production
  incident of exactly this) rejects non-`[a-z0-9_]` handles — so the button 500s and
  echoes the driver message. Convert it, or hide the button for X-less nominees.
- **STILL OPEN — no test executes a write against a real schema.** Every bug above was
  invisible to `tsc` and to unit tests over `formatRows` output, because they live in DB
  constraints, an RPC's `jsonb_build_object`, an Airtable field type, and an
  admin-editable prompt string. One Supabase-preview integration test that runs
  `runCampaignSeeding`'s six nominee-scoped sections against a real X-less profile would
  have caught findings 1, 2 and the array-coercion bug. This is the highest-value
  follow-up in this whole area.
- **STILL OPEN — nothing validates template→registry token agreement.** The [seeding playbook](../seeding/playbook.md)'s
  "Adding a new seeding section" step 2 says `declaredVars` must match the template's
  tokens, but only the reverse is enforced (`interpolate` throws on an *undeclared*
  token). A declared var the template never uses is silently unused. Today each prompt
  migration hand-writes its own assert; a single test that reads the active `ai_prompts`
  rows and diffs token sets against the registry would replace all of them.
- **STILL OPEN — `campaign_context` trust boundary.** Eight of its twelve curated fields
  are `[AI]`-prefixed model output, and the prompt tells a second model to prefer them
  over its own recollection. It is also an untrusted-text surface (arbitrary Airtable
  prose inserted with instruction-following authority). The wording was softened to
  "strong prior, not verified ground truth", but the assumption should be stated in the
  architecture doc if this expands.

## [S3][cleanup] General-purpose nominations — PR 3 (web search + create bridge) (2026-07-02)

- **Abandoned-selection residue.** A web search that mints a `profiles` row the fan
  never votes for leaves a signature-less `reserved` row. They're auditable via
  `web_search_metadata` (query/person_key/provider/source profiles) and bulk-revertible,
  but there's **no GC sweep** yet — add a periodic job that drops web-created rows with
  no signatures older than N days.
- **Entity resolution is exact-normalized-name only.** The create-time candidate check
  is a case-insensitive `ilike` on the normalized name — no `unaccent`, no fuzzy/ML
  match (spec §11 deferred). Near-duplicate people (accents, transliteration, nicknames)
  can slip through to two rows; relies on the admin merge tooling (PR 4) to clean up.
- **Provenance columns should consolidate.** `profiles.web_search_metadata` mirrors the
  existing `wikidata_metadata` pattern — two parallel JSONB provenance blobs for
  "where this row came from." Collapse into one sourced-provenance shape
  (`{source, ...}`) when either is next touched (single-canonical-source rule).
- **`engage_quick_vote:created` prop `x_handle` is misnamed post-PR2.** It now carries
  the slug-first identifier (`speakerIdentifier()`), not a handle. Kept under the
  `x_handle` key for PostHog continuity (admin metrics + insights depend on it); rename
  only alongside an event-version bump.
- **[RESOLVED 2026-10-16] `services/nomineeProfileService.ts` kept growing as a flat service.**
  Its functions moved to `services/profiles` (`resolvePerson`, `createPersonFromWeb`) and the file
  was deleted.
- **Cross-instance LLM-call duplication.** In-flight coalescing in
  `services/webPeopleSearch/index.ts` is per-instance only; two serverless instances can
  each fire the same LLM query concurrently. Accepted — the shared cache row settles the
  duplicate (spec §9); revisit only if the daily cap proves too coarse.
- **[RESOLVED in this PR] `nomineeProfileService` imported `elasticsearchService` at
  module load**, breaking module loading for seven unrelated jest suites. Fixed with a
  lazy `import()` inside `createProfileFromWebPerson` (only the create path needs ES).
  Pattern note: keep heavy SDK clients out of service module scope.
- **`useWebPeopleSearch`'s retry-guard isn't independently pinned.** The hook sets
  `retry: false` (a cost guard — a 7-10s LLM call must not silently triple), but the
  test wrapper also sets client-level `retry: false`, so the assertion would pass even
  if the hook dropped its own. Add a test with a retry-enabled client when next touched.
- **`WebPersonCard` / `WebPeopleResults` re-derive initials locally.** `utils/utils.ts`
  already exports `initialsFromName`; collapse the small duplicated helper into that
  import when either component is next touched.

## [S3][cleanup] General-purpose nominations — PR 1 follow-ups (2026-07-01)

Architecture: [`docs/features/nominations-discovery/architecture.md`](architecture.md).
PR 1 made the guest page render X-less nominees profile-keyed; these are the
call sites deliberately left on the legacy handle path, to be picked up by
later PRs in the roadmap (`docs/archive/superpowers/specs/2026-07-01-general-purpose-nominations-design.md`):

- **[2026-07-01] Custom share templates are x_handle-keyed** — the guest page sends a
  **handle-first** identifier (`canonicalHandle || nomineeCacheKey`) to the
  `nominations/[xHandle]/*` REST endpoints because none of them resolve a slug: the
  share-template read/write route reads `req.query.xHandle` and writes straight to the
  `x_handle` column, and storage paths + admin upload are handle-based end to end. For an
  X-less nominee the slug is what reaches these routes, so the lookups + share-image
  variants no-op (the guest page also gates them on a truthy handle). Standing debt: the
  endpoints' lack of slug resolution — generalize the routes to slug/profile-id keys in
  general-purpose-nominations PR 4 using the server-side resolver (`services/profiles`
  `resolvePerson`; `resolveNomineeIdentifier` is deleted) as the resolution seam, then the page can flip
  this surface to slug-first.
- [x] **[RESOLVED PR 2] RecommendedNominationsStep still filters `!!n.x_handle`** —
  ~~unfiltering needs `nominations/hottest` to return `slug` and
  `/api/v2/batch-vote-status` to accept slug-or-profile-id pairs; moved from PR 1
  to PR 2 (engage identity fidelity) of general-purpose nominations.~~ Done:
  `hottest` returns `nominee.slug` + nullable `x_handle`, `batch-vote-status`
  accepts `nominee_profile_id` per item, and `RecommendedNominationsStep` no
  longer filters X-less nominees out (`voteStatusKey()` keys by handle-or-id).
- **[2026-07-01] Guest-page topics counts** now `.eq(speaker_profile_id)` when
  resolved; the legacy handle-path `.ilike` branches survive for
  handle-without-profile URLs — delete once that legacy path is retired.
- **[2026-07-01] `get_nomination_signer_stats` has no profile-id variant** — for
  X-less nominees **both** paths no-op (no recovery): the guest-page SSR seed calls the
  RPC with `p_x_handle: ""` (zero rows, cache unseeded), and the client fetch
  (`useSignerStats` → `nominations/[xHandle]/signatures/stats.ts`) is handle-keyed —
  the endpoint calls the RPC with `p_x_handle` and never `resolveNomineeIdentifier`, so
  the slug that reaches it (via `canonicalHandle || nomineeCacheKey`) is treated as a
  handle and also returns zero rows. So the signer-stats card simply doesn't render for
  X-less nominees rather than showing wrong data. Extend `get_nomination_signer_stats`
  with a `p_nominee_profile_id` param **and** the stats endpoint to resolve slug-or-handle
  when this surface is next touched (general-purpose nominations PR 2/4).
- **[2026-07-01] `get_podcast_nomination_votes_count` also lacks a profile-id param**
  (NULL handle would fan out to the whole podcast) — `share.tsx`/`comment.tsx` guard it
  behind a truthy handle, falling back to a `nomination_signatures` FK count for X-less
  nominees. Extend the RPC and drop the guards when touched next.

## [S3][gap] General-purpose nominations — PR 2 follow-ups (2026-07-01)

- **[2026-07-01] `openAddYourVoice` (guest page) still early-returns for X-less
  nominees** — `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` builds `handle`
  from `formattedXHandle || nominee.x_handle` and bails (`if (!handle) return;`)
  before opening the comment/record engage flow, so the "Add Your Voice" CTA is a
  no-op for a nominee with no handle. Opener flow-shape issue, not an identity gap
  (the resolved `{id, slug}` is already threaded into `initialSpeaker`) — fix by
  keying the early return on `nominee.id || nominee.slug` instead of `handle`.
- **[2026-07-01] `TrendingGuestsScroller`, `HeroVisualGrid`, and the explore
  admin-pin exclude set remain handle-URL/handle-keyed surfaces** — all three
  filter out or assume a non-null `x_handle` by design for now (see the inline
  "handle-URL surface" comments in `components/explore/TrendingGuestsScroller.tsx`
  and `components/explore/HeroVisualGrid.tsx`; the admin-pin exclude is
  `nominationDedupeKey` over `useExploreFeaturedNominations`, whose
  `/api/v2/explore/featured-nominations` route requires a non-null `x_handle` by
  schema). X-less nominees are simply absent from these three surfaces until a
  later PR generalizes them to slug/id keys — `NominationMasonryGrid` is the one
  explore surface PR 2 already canonicalized to slug-first URLs.
- **[2026-07-01] `LandingPage` hottest carousel is handle-keyed** —
  `legacy/pages-router/components/ui/pages/LandingPage.tsx`'s hottest-nominations cards key/link by
  `nomination.x_handle` (`:593-594`, guest URL built from `x_handle`) and the
  hero CTA (`openEngageForSpeaker`, `:192`) gates `initialSpeaker` on
  `speaker?.xHandle`, so an X-less nominee renders **CTA-less** (no working link,
  no preselect). Thread `{id, slug}` from the `hottest` payload (already returns
  `nominee.slug`) and switch the card URL to `profileUrl(...)` when this surface
  is next touched.
- **[2026-07-01] `ExplorePage.openCampaignForNomination` doesn't thread
  `{id, slug}`** — `legacy/pages-router/components/ui/pages/ExplorePage.tsx` (`:284`) builds
  `initialSpeaker` **only** from `nomination.x_handle` and passes `null` when the
  handle is falsy (`:288`), so X-less hottest rows open the campaign flow with **no
  preselected speaker**. The `hottest` payload already carries `nominee.slug`/`id`;
  pass them into `initialSpeaker` (slug-first) so the engage picker preselects the
  right nominee. Same shape as the `openAddYourVoice` opener gap above.
- **[2026-07-01] `RecentVotes.tsx` duplicates the vote-status key-builder** —
  it has its own local `normalizeXHandle`/`getVoteStatusKey` (handle-only, no
  profile-id fallback), functionally parallel to
  `RecommendedNominationsStep.tsx`'s `voteStatusKey()` (which PR 2 added with
  handle-or-profile-id support). Two key-builders for the same
  `podcastId:identifier` concept violates the single-canonical-source rule.
  Consolidate: extract `voteStatusKey()` out of `RecommendedNominationsStep.tsx`
  into a shared module (e.g. `components/engage/voteStatusKey.ts`) and export it;
  `RecentVotes.tsx` imports it instead of its local pair. Do this the next time
  either file is touched, or as a standalone follow-up.
  A third handle-only variant of the same `podcastId:identifier` concept lives in
  `components/engage/useEngageShare.tsx` (`:37-38`): it builds the engage
  `context` key from `x_handle`/`podcast.id`, falling back to `"unknown"` for each,
  so **two different X-less nominees collide on `unknown:unknown`** and share one
  persisted engage-share flow. Fold it onto the same slug-first `speakerIdentifier()`
  derivation (no `"unknown"` fallback for the speaker) when consolidating.
  (`EngageModal.handleCastVote` was the fourth parallel derivation — swept onto
  `speakerIdentifier()` in this commit, so it no longer counts.)
- **[2026-07-01] `/api/v2/batch-vote-status` 400 path has no user-facing
  `message`** — `legacy/to-port/api/v2/batch-vote-status.ts`'s invalid-body branch calls
  `errorResponse(...)` with only the technical detail, no `message` arg, so a
  malformed request surfaces nothing a client could show a user. Pre-existing
  envelope divergence (see "API Response Format" in the [api playbook](../api/playbook.md)), not introduced
  by PR 2 but touched by it — bring the route up to the `{success, data, message,
  error}` standard (both the 400 and the two 500 branches) next time it's edited.
  (Note: there is also a **camelCase sibling**, `legacy/to-port/api/v2/podcasts/
  batch-vote-status.ts` — `podcastId`/`xHandle`, still handle-only, untouched
  by PR 2 — pre-existing parallel-endpoint debt, not consolidated here.)
- **[2026-07-01] `nomination_videos.x_handle` is still `NOT NULL`** — the videos routes now
  resolve slug-or-handle and insert by `nominee_profile_id` (sync trigger derives the handle),
  but for an X-less nominee the derived `x_handle` is NULL and the INSERT fails at the schema
  level. Video recording for X-less nominees stays blocked until a migration relaxes the
  column (`DROP NOT NULL` + CHECK, mirroring `nomination_signatures`). Pre-existing limit,
  surfaced by general-purpose nominations PR 2's videos-route fix.
- **[2026-07-21] Speaker page has no whole-page "hide" toggle (sections-only for now)** —
  podcast/nomination's `page_config.hidden` ("visitors see a 404, admins still see the
  page") works because both pages are SSR (`getServerSideProps`), so the admin bypass can
  check auth per-request. The speaker page is ISR (`getStaticProps` + revalidate,
  `legacy/pages-router/pages/profiles/[username].tsx`), so a baked-once page can't SSR-bypass a hide check for
  admins only. Implementing this properly needs the speaker page moved to SSR (or an
  equivalent per-request check), which is a bigger change than this seeding-section pass. Per
  user decision (2026-07-21), the speaker `page_layout` section ships with per-section
  visibility/order/title only — no page-wide hide. `components/admin/ui/shared/
  PageLayoutEditor.tsx` / `PageLayoutCard.tsx`'s `hidden`/`onHiddenChange` props were made
  optional (backward compatible — podcast/nomination still pass both) so the speaker layout
  card can omit the toggle. Revisit if/when the speaker page needs SSR for another reason.
- **[2026-07-21] Speaker page section title/subtitle overrides are stored but not
  rendered live** — the speaker `page_layout` Manage card lets an admin set a custom
  title/subtitle per region (topics/nominations/media/dive-deeper/activity/fans),
  persisted to `profiles.page_config.sections[].{title,subtitle}` (same shape podcast/
  nomination use). `KOLProfileView.tsx` only wires **visibility + order** (CSS flex
  `order` on each region's `<section>`) from that data — it does not yet read the
  title/subtitle overrides into each region's own heading (`V3SectionHeader` title
  props are still hardcoded, e.g. "Recent Activity", "Dive Deeper"). Wiring it needs a
  `speakerSectionTitle(profile.page_config?.sections, id)` lookup passed into each
  region's heading component — mechanical but touches 6 call sites across a large file;
  deferred to keep this pass scoped. `lib/profile/sections.ts` already exports
  `speakerSectionTitle` for when this is picked up.
- **[2026-07-21] Speaker seed/save pipeline pre-existing test failures (found, not
  introduced, during Step G verification of the speaker-seeding feature)** —
  `legacy/pages-router/__tests__/app-api/admin/seed.save.test.ts` fails on develop (5/6 tests, all
  400s or a shape mismatch) because `services/seeding/saves.ts` imports `submitWrite`
  from `@/services/opsRunner/client` directly instead of the barrel
  `@/services/opsRunner` (which re-exports the same thing via `export * from
  "./client"` in `services/opsRunner/index.ts`). The test mocks `@/services/opsRunner`
  (matching `legacy/pages-router/api/v2/admin/seed.ts`'s own import of `submitGeneration`/`getJob`
  from the barrel), so the mock never intercepts `runSaveJob.ts`'s direct `client`
  import — the REAL `submitWrite` runs, hits `OPS_RUNNER_URL`/`WORKER_API_KEY` env
  checks, and 400s. Confirmed via `git diff dLogos/develop` that both the test file and
  the offending import line are byte-identical to develop — this is baseline debt, not
  something this branch's speaker-seeding work touched. Fix: change
  `runSaveJob.ts`'s import to the barrel path for consistency with `seed.ts`, which
  will also make the existing test's mock take effect.
- **[2026-07-21] `profile_id` write/read path has no server-side check that it's a
  KOL/speaker profile, not an arbitrary user's row** — the speaker admin write path
  (`services/seeding/saves.ts`, `constants/seedSectionRegistry.ts`'s
  `profileUpdateWriteOps`/`speaker_page_layout`, ops-runner's
  `campaigns/seeding/hydrateVariables.ts` profile fetch) trusts `context.profile_id` end-to-end, matched/read by `id` only —
  no `node_type`/`profile_type` filter anywhere in that chain. Today the UI path IS
  scoped correctly (`legacy/pages-router/components/profile/ProfileLayout.tsx` only mounts
  `KOLProfileView` — and therefore the speaker Seed/Manage tools — when
  `isKOLProfile(profile)`, i.e. `node_type === 'kol'`; fan profiles get
  `FanProfileView` with no speaker-seeding UI reachable), so this is a "server owns
  trust" architecture-pillar gap (client-side-only gating — see
  `docs/features/seeding/architecture.md`'s design pillars) rather than a currently-reachable
  bug. Real risk: a compromised/malicious admin token, or a future admin feature that
  reuses `profile_id` incorrectly, could write to or leak (via LLM hydration) an
  arbitrary user's `bio`/`social_links`/`page_config`/`ai_research`. NOT a quick fix:
  `legacy/pages-router/lib/load-profiles.ts` computes `node_type` as a client/read-time FALLBACK when the
  DB column is NULL ("Compute node_type if not already stored"), so the column is NOT
  reliably backfilled for every real KOL — a naive `.eq('node_type','kol')` guard
  added to `hydrateVariables.ts`/`runSaveJob.ts` risks false-positive rejecting
  legitimate speaker seeding for any profile whose `node_type` was never persisted.
  Proper fix needs either a shared node_type-resolution helper reused server-side, or
  backfilling the column, before adding the guard.
- **[2026-07-21] `podcastHostSocials.ts`'s social-link URL has the same unrestricted-
  scheme gap `SpeakerSocialLinkSchema`/`profileSocialLinkWriteSchema` were just fixed
  for** — `schemas/seeding/podcastHostSocials.ts`'s `PodcastSocialLinkSchema.url` is a
  bare `z.string().url()` (accepts `javascript:`/`data:`/any scheme `new URL()`
  parses), rendered as an `<a href>` on the public podcast page. Not touched by the
  speaker-seeding branch (separate file, would be scope creep for that PR) but flagged
  for consistency — apply the same `.refine(v => /^https?:\/\//i.test(v))` fix here
  too next time this file is touched.
- **[2026-07-21] Speaker's `bio`/`socials`/`page_layout` sections each independently
  fetch the same profile row on Manage-modal open** — `components/admin/sections/
  registry/speaker/{bio,socials,pageLayoutSection}.ts` each call
  `fetchProfileRow(ctx, accessToken)` → `GET /api/v2/profiles/[username]`
  independently; `useManageDrafts.ts` runs all sections' `loadRows` in parallel
  (`Promise.allSettled`), so it's 3 concurrent requests rather than sequential, but
  all 3 fetch the identical row. That endpoint itself (pre-existing, not touched by
  this branch) does up to 3 sequential Supabase lookups (by username, then x_handle,
  then slug) before resolving by slug, so opening the speaker Manage modal costs up to
  9 sequential DB round trips where 1 fetch would do. This exactly mirrors podcast's
  EXISTING pattern (`description`/`categories`/`hostAndSocials`/`pageLayoutSection`
  each independently call `fetchPodcastRow` too) — not a new inefficiency class this
  branch introduced, so fixing it properly means restructuring the shared
  `ManageSection.loadRows` contract (used by all 3 surfaces) to accept a pre-fetched
  row, or adding a request-scoped cache keyed by `profile_slug`/`podcast_slug` — bigger
  than this PR's scope.
- **[2026-07-21] `KOLProfileView.tsx`'s 6 admin-manageable regions use hand-copied
  visibility/order bandaid instead of the nomination page's data-driven pattern** —
  `isRegionVisible(id)` + `style={{order: regionOrder(id)}}` is applied by hand to six
  separately-written `<section>` JSX blocks, each mixing content-presence and
  layout-visibility in its own `&&` chain (three fold it into their existing
  conditional, three wrap the whole block in a separate `{cond && (...)}` — same
  intent, different shape, `git diff` shows this predates any single easy fix without
  a broader restructure). Compare `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`'s
  `resolvedSections.map((section) => { if (!section.visible) return null; switch
  (section.id) {...} })` — one loop, one visibility check, order implicit in the
  sorted array; adding a 7th region there requires one manifest entry + one switch
  case, while the speaker page requires touching the manifest AND hand-writing a new
  JSX block with the same two checks, with no compile-time signal if either is
  forgotten. Deliberately NOT restructured in this PR (KOLProfileView.tsx is a large,
  live, public-facing component; the map+switch rewrite is real surgery, scoped out
  earlier in this branch's work for the same reason). Fix: build an ordered
  `{id, visible, content}[]` (mirroring `speakerLayoutRows`, already sorted) and
  `.map()` over it with a switch/lookup per region body, matching the nomination
  page's shape.
- **[2026-07-21] `ManageModal.tsx`'s `isPodcast`/`isSpeaker`/`isNomination` booleans
  are threaded through 9 separate conditional branches** (title text, two
  `ModalEntityTitle` props, header copy, skeleton gating, page-layout-card gating) —
  each new surface means touching every branch by hand, with no error if one is
  missed (this is how the pre-fix bug of the nomination-only page-layout card almost
  rendering for speaker happened during this branch's own work). Should collapse into
  one per-surface config object (e.g. `{titleField, hasBespokeLayoutCard,
  hasCustomTitleField}`) resolved once via `surface`, consumed everywhere else. Not
  done in this PR — `ManageModal.tsx` already had 3 careful, tested edits this branch;
  a further structural refactor risks more than the win justifies for now.
- **[2026-07-21] `schemas/admin-ops/profilePageConfig.ts`'s `pageSectionSchema`
  duplicates the identical zod shape already in `podcastPageConfig.ts`** (both
  `{id, visible, order, title?, subtitle?}.strict()`) — not extracted to a shared
  schema because every file in `schemas/admin-ops/` currently imports ONLY `zod`
  (verified: zero sibling imports across the whole directory), a stronger, deliberate
  convention than the documented "no app/worker imports" rule for these shared-contract
  files. Introducing the first cross-file import there to dedupe ~6 lines felt like the
  wrong tradeoff for this PR. If a third page_config-with-sections schema is ever
  added, extract `pageSectionSchema` into its own zod-only file at that point.
