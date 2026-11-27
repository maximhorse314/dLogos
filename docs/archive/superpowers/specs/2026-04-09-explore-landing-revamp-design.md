# Explore Landing Page Revamp — Design Spec

**Date:** 2026-04-09
**Status:** Approved for implementation
**Prototype:** `.superpowers/brainstorm/33517-1775758886/content/08-full-page-flow.html`

## Summary

Replace the conditional home/explore split with a single momentum-first landing page that serves as both `/` and `/explore`. The current marketing page moves to `/for-fans`. The new page shows real platform data, a live activity ticker, masonry nomination grid, and trending sections — all built with the V3 design system from `pages/podcasts/[slug]/`.

## Decisions Made

| Decision | Choice |
|----------|--------|
| Above-the-fold tone | Momentum-first: stats + activity → FOMO before seeing nominations |
| Auth behavior | Same page for everyone; logged-in users get additive personalized sections |
| Activity feed | Vertical auto-scrolling ticker (continuous upward scroll, pauses on hover) |
| Nomination layout | Masonry columns (4 desktop, 3 tablet, 2 mobile) using existing SpeakerCard components |
| Page structure | Single scroll, dense sections — no sidebar |
| Hero CTAs | None — user is already on the page; the nominations ARE the content |

## Routing Changes

| Route | Before | After |
|-------|--------|-------|
| `/` (logged out) | `LandingPage` (marketing) | New explore landing |
| `/` (logged in) | `ExplorePage` | New explore landing + personalized sections |
| `/explore` | `ExplorePage` | New explore landing (same component) |
| `/home` | `LandingPage` (marketing) | Redirect to `/for-fans` |
| `/for-fans` | Does not exist | `LandingPage` (marketing page, always accessible) |

### Implementation details

- `pages/index.tsx`: Remove auth conditional. Always render `NewExploreLandingPage`. Pass SSR props (trending podcasts, emerging podcasts) as before.
- `pages/explore.tsx`: Render same `NewExploreLandingPage` component.
- `pages/for-fans.tsx`: New file rendering `LandingPage` component (moved from home).
- `pages/home.tsx`: Redirect to `/for-fans` (or just render LandingPage with a note it's deprecated).
- `pages/_app.tsx`: Update layout logic — remove the condition that uses `LandingLayout` when `pathname === "/" && !isLoggedIn`. The new landing page uses `AppLayout` (with navbar) for all users. `LandingLayout` is only used for `/for-fans` and `/podcasters`.
- `middleware.ts`: No changes needed (password protection and domain routing unaffected).

## Page Sections (top to bottom)

### 1. Hero

- **Tagline:** "Shape the conversations the world is waiting for" with gradient text (`bg-gradient-to-r from-dld-violet to-dld-gold2 bg-clip-text text-transparent`)
- **Subtitle:** `<Text variant="bodyM">` — "Vote for guests. Suggest topics. Pledge capital. Rally your network."
- **No CTA buttons** — the page IS the destination
- **Background:** Subtle radial glow with `dld-violet/[0.06]`
- **Responsive:** `text-3xl md:text-4xl lg:text-[44px]` for headline

### 2. Stats Bar

- **Container:** `GlassCard` from `V3Primitives` — `rounded-xl` with flex layout
- **4 stats, each with:**
  - Lucide icon (violet stroke for nominations/votes, gold stroke for pledged/speakers)
  - `<Text variant="h4">` for number with animated count-up on scroll-into-view
  - Monospace uppercase label (`font-mono text-[10px] uppercase tracking-wider text-gray-500`)
  - Dividers: `border-r border-gray-200 dark:border-dld-white/5`
- **Data sources:**
  - Nominations: `usePodcastNominationVotesCount({})` with `distinct_x_handle: true, distinct_podcast: true`
  - Votes cast: `usePodcastNominationVotesCount({})` with `distinct_voter: false` (total count)
  - Capital pledged: `useRecentPledges()` → `totals.total_amount_cents`
  - Speakers: `useKolsCount()`
- **Responsive:** 4 cols desktop → 2×2 grid on mobile (`grid grid-cols-2 md:flex`)

### 3. Live Activity Ticker

- **Container:** `GlassCard` with overflow-hidden
- **Header:** Green pulse dot (`bg-emerald-500` + `animate-pulse` shadow) + `<Text variant="bodyS" className="font-bold">Live activity</Text>` + monospace "across all nominations"
- **Feed items:**
  - Fan avatar: `HexagonVoterAvatar` (size="xs") from atoms
  - Speaker references in text: bold white
  - Podcast references: normal weight
  - Type badges: color-coded monospace labels matching V3ActivityFeed palette:
    - Vote: `text-dld-violet bg-dld-violet/10`
    - Pledge: `text-dld-gold2 bg-dld-gold2/[0.08]`
    - Milestone: `text-emerald-500 bg-emerald-500/10`
    - Topic: `text-blue-500 bg-blue-500/[0.08]`
    - Question: `text-cyan-500 bg-cyan-500/[0.08]`
    - Comment: `text-orange-500 bg-orange-500/[0.08]`
  - Timestamp: `font-mono text-[10px] text-gray-500`
- **Scroll behavior:** Vertical continuous auto-scroll using `requestAnimationFrame` + `translateY` (same pattern as `V3ActivityFeed` but vertical). Content duplicated 2x for seamless loop. Pauses on hover. Speed: ~30px/s.
- **Edge fades:** Top and bottom gradient fades (`from-white dark:from-[#090909] to-transparent`)
- **Max height:** `max-h-[220px]` with overflow hidden
- **Data source:** New `useGlobalActivity` hook — adapts `usePodcastActivity` to work without a `podcast_id` filter. Needs a new API endpoint `GET /api/v2/activity` that queries across all podcasts. Falls back to `useRecentPledges` + `useHottestNominees` data to construct synthetic activity items if the global endpoint isn't ready.

### 4. Sticky Filter Bar

- **Position:** `sticky top-0 z-50` with `bg-white/90 dark:bg-[#090909]/92 backdrop-blur-lg`
- **Border:** `border-b border-gray-200 dark:border-dld-white/5`
- **Controls:**
  - Sort dropdown: `<select>` styled with existing patterns — "Popular", "New & noteworthy", "Most voted", "Highest velocity"
  - Podcast filter: Searchable dropdown (reuse pattern from `ExplorePage` or build with existing Combobox atoms)
  - Guest filter: Searchable dropdown
  - Result count: `font-mono text-xs text-gray-500`
- **Scroll behavior:** ONE filter bar that uses `sticky top-[var(--navbar-height)] z-50` to stick below the navbar as the user scrolls. Gets a `bg-white/90 dark:bg-[#090909]/92 backdrop-blur-lg border-b` treatment when stuck.
- **Data:** Reuse existing `usePodcasts` and `useHottestNominees` for dropdown options

### 5. Masonry Nomination Grid

- **Layout:** CSS `column-count: 4` with `column-gap: 20px` (3 on `md:`, 2 on `sm:`, 1 on mobile)
- **Cards:** Existing `SpeakerCard` component from `components/ui/organisms/` — enhanced with:
  - **Pledge badge:** Gold-tinted pill showing pledged amount when present (from nomination data if available)
  - **Hover:** `translateY(-4px)` + violet glow shadow + border color shift to `dld-violet/25`
  - **Stagger-in animation:** `IntersectionObserver` triggers fade-in + translateY with staggered delay per column position
- **Gold ring avatars** for speakers, **purple gradient border** for podcast images — following V3 conventions
- **Data:** `useHottestNominees` with `includePodcast: true`, sorted by the active sort option
- **Pagination:** "Load more nominations" button adds 3 more rows. Uses `visibleRows` state pattern.

### 6. Trending Guests (horizontal scroller)

- **Header:** `<Text variant="h4">Trending guests</Text>` + subtitle + nav arrows
- **Carousel:** Embla carousel (existing `components/ui/carousel.tsx`) or simple flex overflow with snap
- **Cards:** `GlassCard` with `GoldRingAvatar` (size="lg"), name, handle (mono), nomination count in violet
- **Data:** `useHottestNominees` with `sortBy: "trending"`, `days: 7`, `limit: 12`. Group by speaker to get nomination counts across podcasts.

### 7. Trending Podcasts (horizontal scroller)

- **Same pattern as trending guests**
- **Cards:** `GlassCard` with `PodcastGradientBorder` around artwork, podcast name, host name (mono), nomination count + total votes
- **Data:** `usePodcasts` with `sortBy: "votes_count_period"`, `days: 7`, `limit: 12`

### 8. How It Works

- **4-step grid:** `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4`
- **Each step:** `GlassCard` with centered icon (in tinted circle), title (`<Text variant="bodyM" className="font-bold">`), description (`<Text variant="bodyS">`)
- **Steps:** Vote → Shape → Pledge → Rally
- **Arrow connectors** between steps on desktop (absolute positioned, hidden on mobile)

### 9. CTA Banner

- **Full-width card** with purple gradient background (`from-[#201358] to-[#36208D]`)
- **Left:** Headline + description text
- **Right:** `<Button variant="primary">Nominate a guest →</Button>` with glow shadow
- **Links to:** `/podcasts/nominate`

### 10. Personalized Sections (logged-in only)

- **"Your nominations"** — shows nominations the user has voted on, using existing data from user's vote history
- **"Continue where you left off"** — checks `localStorage` for `dlogos_pending_nomination` and links back
- **Wrapped in auth check** — only renders when `useAuthState()` returns logged-in user
- **Position:** After the CTA banner, before footer

## Component Architecture

```
pages/index.tsx              → renders NewExploreLandingPage (with SSR props)
pages/explore.tsx            → renders NewExploreLandingPage
pages/for-fans.tsx           → renders LandingPage (existing marketing)

components/ui/pages/NewExploreLandingPage.tsx
├── HeroSection              (new — tagline + subtitle)
├── PlatformStatsBar         (new — 4 stats in GlassCard)
├── GlobalActivityTicker     (new — vertical auto-scroll, adapted from V3ActivityFeed)
├── NominationFilterBar      (adapted from ExplorePage filter logic)
├── NominationMasonryGrid    (new — wraps existing SpeakerCard in CSS columns)
├── TrendingGuestsScroller   (new — Embla carousel + GoldRingAvatar cards)
├── TrendingPodcastsScroller (new — Embla carousel + PodcastGradientBorder cards)
├── HowItWorks               (new — 4-step grid)
├── NominateCTABanner        (new — purple gradient CTA)
└── PersonalizedSection      (new — auth-gated, your nominations + continue)
```

## New API Needed

### `GET /api/v2/activity` — Global activity feed

Returns recent activity across ALL podcasts (not scoped to one). Query: latest 30 items combining votes, pledges, topics, questions, comments.

**Response shape:** Same as `usePodcastActivity` response — array of `{ id, type, actor, target, detail, created_at }`.

**Fallback plan:** If building a new endpoint is deferred, construct synthetic activity from existing data:
- Recent votes from `useHottestNominees` (sort by `latest_signed_at`)
- Recent pledges from `useRecentPledges`
- Recent topics from `useTopics` (sort by `most_recent`)

## Design System Mandate

The prototype used inline styles for rapid visual iteration. **The implementation MUST use:**

- `GlassCard`, `GoldRingAvatar`, `PodcastGradientBorder`, `HexagonVoterAvatar` from `components/v3/V3Primitives.tsx`
- `Text` component with proper variants (`h2`, `h4`, `bodyM`, `bodyS`, `bodyXS`)
- `Button` component with `variant="primary"` / `variant="outline"`
- Tailwind classes with `dld-*` tokens (not hex codes)
- `dark:` variant support throughout (follows system theme, not forced dark)
- Existing `SpeakerCard` for nomination cards (enhanced, not replaced)
- Embla carousel from `components/ui/carousel.tsx` for horizontal scrollers
- `SWR` with standard 4 options (`revalidateOnFocus`, `revalidateOnReconnect`, `revalidateIfStale`, `keepPreviousData`)
- Responsive: mobile-first with `sm:`, `md:`, `lg:` breakpoints

## Out of Scope

- New database tables or migrations (use existing data)
- Changes to the navbar/AppShell
- Podcast detail page changes
- New nomination flow changes
- SEO/meta tags (follow existing patterns)
