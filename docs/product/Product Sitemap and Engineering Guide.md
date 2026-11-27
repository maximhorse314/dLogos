# dLogos — Product Sitemap and Engineering Guide

_Last updated: **July 14, 2026** (verified against the `develop` branch). Supersedes `docs/PRODUCT_SITEMAP_API_MATRIX.md` (Dec 2025), now deleted._

> **Predates the App Router cutover (2026-09-29) and the services sweep (2026-10-16).** Its product
> map still holds; its page, API and file sections describe the retired Pages code (now under
> `legacy/`). For the current code: [CLAUDE.md](../../CLAUDE.md), the [docs index](../README.md) and
> the [route ledger](../features/api/route-ledger.md).

This is the self-contained map of the entire dLogos system: every page, API, database table, background service, and external integration — written for **both engineers and non-technical readers**. Every major section opens with an **"In plain terms"** paragraph anyone can read, followed by the technical detail engineers need.

---

## 0. How to use this document

- **You're a PM/designer/marketer** → read the *In plain terms* intros, §1 (what dLogos is), §3 (the sitemap — what every page does), §4 (core user flows), and the ticket-writing checklist at the end of §3.
- **You're a new engineer** → read it top to bottom once; then §5–§9 are your working reference. Keep §20 (risks) and §22 (glossary) handy.
- **You're changing a feature** → find its section here, then read the matching deep-dive in `docs/architecture/` (index: `docs/README.md`) and the rules in `CLAUDE.md`. Those three layers work together: **CLAUDE.md = the rules, `docs/architecture/*` = per-feature design, this guide = the whole-system map.**
- **Something contradicts the code** → the code wins. This document describes `develop` as of the date above; update it when the system changes materially.

**Reading conventions used throughout:**

| Term | Meaning |
|---|---|
| `SSR` | Page HTML built on the server per request (`getServerSideProps`) — always fresh, slightly slower |
| `ISR(n)` | Page pre-built and cached, re-built at most every *n* seconds (`getStaticProps` + `revalidate`) — fast, may be up to *n*s stale |
| `client` | Page shell is static; data loads in the browser after paint |
| `shallow` auth | Email-only signup — enough to vote/sign/comment |
| `deep` auth | Full account (email OTP, Google, or X OAuth) — needed to create/edit content |
| `admin` | Team members with an `@dlogos.xyz` email |
| envelope | The standard API response shape `{success, data, message, error}` |

---

## 1. What is dLogos? (plain English)

**dLogos is a platform where fans get specific guests booked onto specific podcasts.** Instead of passively wishing "I'd love to hear Michael Saylor on Joe Rogan," a fan opens that guest-campaign page and:

1. **Votes** (signs the campaign — petition mechanics, one signature per person per guest per podcast),
2. **Suggests topics & questions** the conversation should cover (and upvotes others'),
3. **Adds their voice** — a comment, or a recorded audio/video pitch,
4. **Shares** the campaign to X/WhatsApp/etc. to recruit more supporters,
5. **Pledges/boosts money** that only gets charged if the episode actually happens.

When enough demand accumulates, the dLogos team runs the campaign with the podcast host; when an episode is published, the platform ingests it and generates **AI-powered episode pages** (transcript, key takeaways, chapters, fact-checks, ask-the-episode Q&A) that close the loop for the fans who campaigned for it.

**Who uses it:**

| Persona | What they do | Auth level |
|---|---|---|
| **Fans** | Discover campaigns, vote, suggest topics, pledge, share | Shallow (email-only) or deep |
| **Speakers / KOLs** | Are the *subjects* of campaigns; can claim their profile | Deep (many exist as unclaimed "reserved" profiles scraped/imported by the team) |
| **Podcasters** | See demand for guests on their show | Deep; marketing page at `/podcasters` |
| **Admins (dLogos team)** | Curate content — heavily AI-assisted: LLMs draft page sections, admins review & publish; run campaign ops | `@dlogos.xyz` email |

**The three domains:**

- **dlogos.xyz** — production.
- **testnet.dlogos.xyz** — staging (own Supabase database; may be password-gated via `FORCE_PASSWORD_PROTECTION`).
- **podcastshaper.com** — a second brand served by the same app; its homepage is the nomination wizard, and every other path bounces to dlogos.xyz.

**Vocabulary note (naming history):** "nomination", "campaign", "signature", and "vote" describe the same core object at different eras. A **vote = a row in `nomination_signatures`**; the UI says "votes", the database says "signatures". The older "petitions" feature (UI) reads/writes a table literally named `campaigns` — it's the previous generation of the same idea, now hidden from navigation but still live at its URLs.

---

## 2. The system at a glance

**In plain terms:** dLogos is one website (a Next.js app) backed by one main database (Supabase/Postgres), with three helper services doing work the website shouldn't do itself: a **search engine** (Elasticsearch) for instant podcast/speaker search, a **jobs server** ("ops-runner") that runs admin/AI/email work, and a **pipeline worker** that turns published episodes into transcripts and AI breakdowns. A small Go service takes screenshots of share cards. Payments go through Stripe; analytics through PostHog; email through Resend.

### 2.1 Runtimes & where they live

| Runtime | What it is | Deployed on | Deploys when |
|---|---|---|---|
| **Next.js app** (repo root) | The entire website + all `/api/*` endpoints (Pages Router, TypeScript, Tailwind) | Vercel — prod `dlogos.xyz` (main), staging `testnet.dlogos.xyz` (develop) | Every merge |
| **Supabase** | Postgres DB + auth + realtime + storage + edge functions | Supabase cloud — separate prod & staging projects; PR preview branches | Migrations auto-apply on merge (never by hand) |
| **`ops-runner/`** | Express "request-driven backend tier": admin writes, AI generation, Resend email sync, campaign-ops jobs | One DigitalOcean droplet, two PM2 apps — prod :8080 (main), staging :8081 (develop) | Auto on merge to its branch |
| **`worker/`** | Long-running poller of `episode_jobs` — episode transcript/breakdown/fact-check pipeline | Railway (legacy; slated to be absorbed into ops-runner) | Railway pipeline |
| **Elasticsearch** | Podcast + speaker search indexes (`{env}_podcasts`, `{env}_speakers`) | Elastic serverless (AWS-managed) | Synced by a standalone sync service |
| **Go overlay service** | Headless-Chrome screenshotter that turns `/og` pages into share images | Separate deploy (external repo) | — |

### 2.2 Architecture diagram

```mermaid
flowchart LR
    subgraph Browser
      FAN[Fan / Speaker / Admin]
    end
    subgraph Vercel["Next.js app (Vercel)"]
      PAGES[Pages SSR/ISR]
      API["/api/v2/* routes"]
    end
    subgraph Supabase
      DB[(Postgres + RLS)]
      EDGE[Edge functions]
      STORE[(Storage)]
      RT[Realtime]
    end
    OPS["ops-runner (droplet)\nadmin writes · AI · Resend · campaign ops"]
    WORK["worker (Railway)\nepisode pipeline"]
    ES[(Elasticsearch)]
    GO["Go OG overlay\n(share images)"]
    STRIPE[Stripe]
    PH[PostHog]
    RESEND[Resend]
    LLM["LLM providers\nOpenAI · DeepSeek · Grok · Claude"]

    FAN --> PAGES
    PAGES --> API
    API --> DB
    API -->|search| ES
    API -->|fire & forget| OPS
    API --> STRIPE
    STRIPE -->|webhook| API
    OPS --> DB
    OPS --> RESEND
    OPS --> LLM
    WORK --> DB
    WORK --> LLM
    DB --> EDGE
    EDGE -->|Slack / email / tweets| RESEND
    PAGES -->|events| PH
    GO --> PAGES
    GO --> STORE
    RT --> FAN
```

### 2.3 Repository layout (top level)

| Path | What lives there |
|---|---|
| `pages/` | Every URL (Next Pages Router) + `pages/api/` (all HTTP endpoints) |
| `components/` | React components — `ui/` (atomic design system) + feature dirs (`engage/`, `admin/`, `podcast/`, `episode/`, `nomination/`, `explore/`, `v3/`, …) |
| `hooks/` | React hooks (data fetching, auth, share, engagement) — `hooks/queries/` = TanStack Query hooks |
| `services/` | Business logic callable from API routes/SSR (auth, profiles, search, seeding, opsRunner client, …) |
| `lib/` | Server-side loaders (`load-*.ts`), pledging service, blog, SEO, nomination section manifest |
| `utils/` | Shared utilities (apiHelpers, apiSecurity, analytics, userStorage, handles) |
| `constants/` | Registries — analytics events, AI prompt registry, seed sections, Resend, Slack channels |
| `schemas/` | Zod validation schemas; `schemas/seeding/` + `schemas/admin-ops/` are **shared contracts** with ops-runner (zod-only) |
| `interfaces/`, `types/` | Domain entity types / cross-cutting type aliases |
| `supabase/` | `migrations/` (the schema's source of truth) + `functions/` (edge functions) + pgTAP tests |
| `ops-runner/` | Standalone backend service (own package.json — never imported by the app) |
| `worker/` | Standalone episode-pipeline service (own package.json) |
| `prototypes/` | Component libraries for prototype pages (not routable; pages live in `legacy/to-port/prototypes/`) |
| `scripts/` | Dev/ops scripts — migration-order check, `scripts/search-sync/` (Elasticsearch index sync), AEO audit, seeding/backfill tools |
| `docs/` | `architecture/` (per-feature deep dives), `tech-debt.md`, `analytics-events.md`, plans/specs |
| `.github/workflows/` | CI/CD (documented in `CI.md`) |
| Root files | `CLAUDE.md` (working rules), `deploy.md` (deployment runbook), `CI.md` (workflows) |

### 2.4 The "parallel generations" reality

This codebase is mid-consolidation; several concepts exist in two or three generations at once. Knowing which is canonical saves days:

| Concept | Legacy (don't extend) | Canonical (extend this) |
|---|---|---|
| Votes storage | `podcast_nomination_votes` table | **`nomination_signatures`** table |
| Speaker identity | `reserved_profiles` (dropped 2026-06) | **`profiles`** with `profile_type='user'\|'reserved'`, canonical `slug` |
| Data fetching | SWR (widespread; migrate opportunistically) | **TanStack Query** (`hooks/queries/`, keys in `lib/queryKeys.ts`) |
| APIs | `/api/v1/*` | **`/api/v2/*`** with the standard envelope |
| Podcast page | v1 / `PodcastPageV2` (per-podcast opt-out) | **`V3PodcastPage`** |
| Nominate flow | `/podcasts/nominate` wizard page | **Engage modal** (`EngageProvider`) opened in-context |
| Fan petitions | `/petitions/*` (hidden, noindex) | **Guest nomination pages** `/podcasts/[slug]/guests/[xHandle]` |
| Admin seeding UI | `SeedPageModal`, `SeedNominationModal`, `SectionSeedDialog` | **`SeedingModal`** (unified; rolled out on the nomination page first) |
| Notifications | v1 dropdown (broken data shape) | **v2 `/notifications`** page + Supabase realtime |

---

## 3. Product sitemap — every page

**In plain terms:** this section lists every page a person can visit, what it's for, whether it's built fresh per visit or cached, and who can see it. It was verified file-by-file: the app has **82 routable URLs** (plus error pages), of which 22 are prototypes and a dozen are legacy/dead.

**Auth column legend:** public · shallow (email-only) · deep (full account) · admin (@dlogos.xyz, enforced client-side) · password.

### 3.1 Explore / Home / Marketing

| URL | File | What a visitor sees / does | Render | Auth | Status |
|---|---|---|---|---|---|
| `/` | `legacy/pages-router/pages/index.tsx` | Home: trending-nominations masonry grid, hero, spotlight, platform stats, "How it works", trending guests. Signed-out users see it without the app shell; signed-in get sidebar+topnav. SSR includes screen-reader-only lists for crawlers. | SSR (`legacy/pages-router/lib/load-home.ts`) | public | **production** |
| `/explore` | `legacy/pages-router/pages/explore.tsx` | Same `NewExploreLandingPage` component with explore-flavored SEO copy + newest-nominations crawler list (so `/` and `/explore` aren't duplicate pages to Google). | SSR | public | **production** |
| `/home` | `legacy/pages-router/pages/home.tsx` | 308 redirect → `/for-fans`. | SSR redirect | public | redirect stub |
| `/for-fans` | `legacy/pages-router/pages/for-fans.tsx` | Legacy marketing landing (`LandingPage`, 873 lines), no app shell. | client | public | legacy |
| `/podcasters` | `legacy/pages-router/pages/podcasters.tsx` | Marketing pitch for podcast hosts; fires `podcasters_v1:page_view`. | client | public | production |
| `/new` | `legacy/pages-router/pages/new.tsx` | "No longer available" tombstone (old web3 feature). | client | public | dead |

### 3.2 Podcasts

| URL | File | Purpose | Render | Auth | Status |
|---|---|---|---|---|---|
| `/podcasts` | `legacy/pages-router/pages/podcasts/index.tsx` | Podcast directory: featured hero, trending/emerging carousels, search, follow, "suggest a podcast" (1,029 lines, v3 design). | SSR (`legacy/pages-router/lib/load-podcasts.ts`) | public | **production** |
| `/podcasts/[slug]` | `legacy/pages-router/pages/podcasts/[slug]/index.tsx` | Podcast detail. Renders **`V3PodcastPage`** by default; `PodcastPageV2` only if that podcast's `page_config.page_variant === "v2"`. Edge-cached `s-maxage=300`; admin viewers force one CDN-bypassing refresh. | SSR | public | **production (v3)** |
| `/podcasts/[slug]/episodes/[episodeSlug]` | same dir | Episode page: audio player, AI takeaways/chapters, transcript, fact-checks, ask-the-episode, ratings/reviews, timestamped comments, more-episodes. `?t=90` deep-links a timestamp. | SSR (`loadEpisodePage`) | public (interact = auth) | **production** |
| `/podcasts/[slug]/admin` | `.../admin/index.tsx` | "Host dashboard" behind a hardcoded client-side password (known risk — §20). | ISR(300) | password | quasi-internal |
| `/podcasts/nominate` | `legacy/pages-router/pages/podcasts/nominate.tsx` | Full-page 5-step nomination wizard (`?step=vote→ask→pledge→rally→done`, 1,849 lines). **Deprecated on dlogos.xyz** (engage modal replaced it) but **still podcastshaper.com's homepage** via middleware rewrite. | client | shallow at submit | legacy but load-bearing |
| `/podcasts/ask`, `/podcasts/rally` | stubs | Client redirects into the wizard's `?step=`. | client | public | redirect stubs |
| `/podcasts/next` | `legacy/pages-router/pages/podcasts/next.tsx` | Post-nomination "what's next"; partly hardcoded mock campaigns. | client | public | legacy satellite |

### 3.3 Guest nomination pages (the core product surface)

| URL | File | Purpose | Render | Auth | Status |
|---|---|---|---|---|---|
| `/podcasts/[slug]/guests/[xHandle]` | `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` | **The campaign page** (~4,000 lines): hero, vote form, boost/pledge card, "why this matters", catalysts, updates, topics & questions, supporters wall, media, related nominations. A **section engine**: `NOMINATION_SECTION_MANIFEST` (`lib/nomination/sections.ts` — 16 sections) merged with per-page `podcast_nomination_metadata.page_config` overrides (visibility/order/titles). Hidden sections render for **nobody**, admins included (exception: sponsor in `?promo=1` mode). Admin pencil opens the unified `SeedingModal`. | SSR + TanStack dehydrate; edge-cache 30s **only** for anonymous default-variant requests, else `private, no-store` | public (vote = shallow) | **production** |
| `…/comment` | `.../comment.tsx` | Leave a comment with your vote (petition-style). | SSR | shallow | live satellite |
| `…/next-step` | `.../next-step.tsx` | Post-vote cross-sell (same guest on other podcasts, other nominees). | SSR | public | live satellite |
| `…/share` | `.../share.tsx` | Dedicated share page (via `useShare`). | SSR | public | live satellite |
| `…/voices` | `.../voices.tsx` | Gallery of all supporting clips/tweets, tabbed by platform. | ISR(60) | public | live satellite |

**Query params that change this page:** `?promo=1` (sponsor promo), `?f=<sectionId>` (scroll to section), `?t=<templateCode|boost-{refCode}>` (OG-image variant — booster links unfurl personalized cards), `?ref=` (attribution), `?boostpreview=1`.

**URL canonicalization:** the `[xHandle]` segment accepts either a profile **slug** (canonical — always contains a hyphen, e.g. `michael-saylor-62a357`) or a legacy X handle, which 308-redirects to the slug URL. Nominees without any X account work fine (slug-only).

### 3.4 Speakers & profiles

| URL | File | Purpose | Render | Auth | Status |
|---|---|---|---|---|---|
| `/speakers` | `legacy/pages-router/pages/speakers/index.tsx` | Speaker (KOL) directory: featured hero, trending carousel, search, suggest-speaker. | SSR | public | **production** |
| `/profiles/[username]` | `legacy/pages-router/pages/profiles/[username].tsx` | Public profile, dual-mode: speaker view (nomination rankings, media) vs fan view (activity). **Also served at `/<username>`** via a catch-all rewrite. | ISR(300), top-50 pre-rendered | public | **production** |
| `/profiles/[username]/edit` | `.../edit.tsx` | Edit own profile. | client | deep | production |

### 3.5 Petitions (legacy generation — hidden but live)

No `/petitions` index exists; nav link is hard-disabled; pages emit `noindex`. Reachable by direct URL only. UI says "petition", the DB table is `campaigns`.

| URL | Purpose | Render | Auth |
|---|---|---|---|
| `/petitions/[slug]` | Petition detail + sign form (1,456 lines; local `CampaignSEOHead` sets noindex). | ISR(60) | shallow to sign |
| `/petitions/[slug]/comment`, `…/pledge`, `…/share`, `…/share-pledge`, `…/voices` | Satellites: comment with signature, Stripe pledge, share, post-pledge share, media gallery. | client / ISR(60) | mixed |
| `/petitions/[slug]/edit`, `…/schedule` | Creator editing + recording schedule. | client | deep |
| `/petitions/new`, `/start-petition` | Create petition / simple intake form → Slack. | client | deep / public |

### 3.6 Pledging surfaces (dark in production: fail-closed `app_configs` switches + per-podcast `page_config.pledge_enabled`)

| URL | Purpose | Auth | Status |
|---|---|---|---|
| `/pledges` | Fan pledge dashboard. Reachable everywhere: the hostname gate was deleted in P4, and pledging is gated server-side by the fail-closed `pledge_saving_enabled` / `pledge_charging_enabled` switches (reading your own receipts is gated by neither). | deep | live |
| `/pledges/[id]/complete` | Retry/complete a pledge payment (Stripe Elements). | deep | staging-only |

### 3.7 Learn / legal / blog

| URL | Purpose | Render | Status |
|---|---|---|---|
| `/about`, `/about-us` | Two coexisting about pages (footer links `/about-us`; sitemap lists `/about`) — consolidation candidate. | client | production |
| `/faq` | FAQ with FAQPage JSON-LD. | client | production |
| `/learn/audience-driven-podcasting`, `/learn/how-to-nominate-podcast-guests` | SEO articles (Article/HowTo JSON-LD). | client | production |
| `/terms`, `/privacy` | Legal. | client | production |
| `/blog` | Blog index (1 featured + grid; `?category=&tag=&page=`). | SSR | production |
| `/blog/[slug]` | Post: allowlisted-HTML body, ToC, related posts, JSON-LD, share via `useShare`. | SSR | production |

### 3.8 Notifications, auth & utility

| URL | Purpose | Auth | Status |
|---|---|---|---|
| `/notifications` | v2 notifications inbox (Supabase realtime). Redirects `/` unless deep-authed. | deep | production |
| `/auth/verify` | Email OTP entry (`?email=&redirect=`). | pre-auth | production |
| `/auth/signin-with-x-callback`, `/auth/signin-with-google-callback` | OAuth landings; resume a stashed `pendingNominationSign` vote intent (10-min expiry) so the interrupted vote posts after login. | pre-auth | production |
| `/auth/link-x-callback` | Link X to an existing account. | deep | production |
| `/auth/verify-account` | Legacy redirect → `/petitions?verify_account=true` → **404 today** (no petitions index). | — | dead |
| `/password-login` | Site-password gate (sets `site-access` cookie; used by `/pitch` + `FORCE_PASSWORD_PROTECTION` mode). | public | utility |
| `/og` | Server-rendered 1200×630 share-card page the Go service screenshots. `?template=guest_share` (only implemented id) + `?tone=`. Renders **bare** — the only page using the `_app` `getLayout` escape hatch. noindex. | public (infra consumer) | infra |
| `/onboarding-demo`, `/logo/[id]`, `/nft-verify/[logoId]` | Dev demo / web3 tombstones. | public | dead |

### 3.9 Admin surfaces (client-gated to @dlogos.xyz)

| URL | Purpose |
|---|---|
| `/admin` | The admin dashboard (896 lines, **14 tabs**: ai, blog, emails, graphics, metrics, nominations, petitions, pledges, podcasts, profiles, seeding, share-cards, sponsors, tweets). See §11. |
| `/admin/share-cards` | Share-card catalog: every card family for nominations, podcasts and speakers, light and dark, from a prod snapshot, live data or stress fixtures (see `docs/features/share-cards/architecture.md`). |
| `/metrics` | Platform metrics dashboard. Client-side email check only; backing APIs unauthenticated (known risk — §20). |

### 3.10 App shell & layouts (what wraps every page)

**In plain terms:** almost every page renders inside the same "shell" — left sidebar, top navbar, footer, toasts, the global engagement modal, onboarding — so features mounted there exist on every page.

Provider stack in `legacy/to-port/_app.tsx` (outer → inner): `MetaPixel` → `BrandProvider` (dlogos vs podcastshaper by hostname; can force dark) → `ThemeProvider` (default **dark**) → `SWRConfig` (global fetcher, retry 3, module-level cache) → `PostHogProvider` (SDK lazy-loads; `autocapture: true`) → `QueryClientProvider` (TanStack, staleTime 60s) + `HydrationBoundary` → Supabase `SessionContextProvider` → **`EngageProvider`** (global engagement modal) → layout wrapper. (The floating `FeedbackWidget` was unmounted in July 2026 and deleted 2026-08-17.)

- `MyApp.getInitialProps` reads `dlogos_user`/`dlogos_signed_in` cookies server-side (`initialAuthSignal`) so the first paint already knows logged-in vs out — no shell flicker.
- **`AppLayout`** (`legacy/pages-router/components/ui/layouts/AppLayout.tsx`): SidebarProvider → legacy `Navbar` (hidden on desktop when shell shows) → shadcn + sonner toasters → **`AppShell`** (fixed `LeftSidebar` + `TopNavbar`, children duplicated in desktop/mobile wrappers — use `useAppShellViewport()` to dedupe `<h1>`s) → `AppFooter` → `OnboardingFlow`. Restores scroll position per path on back/forward.
- **Shell-less pages**: `/for-fans`, `/podcasters`, `/about-us`, logged-out `/`, logged-out `/podcasts/nominate`, everything on podcastshaper, and `/og` (fully bare).
- `_document.tsx`: fonts (Playfair Display, DM Sans), theme color `#8B5CF6`, default OG/Twitter meta, Vercel Analytics.

### 3.11 URL machinery (middleware, redirects, rewrites)

`proxy.ts` (formerly `middleware.ts`) runs on every request (except static assets) and handles, in order:

1. **podcastshaper.com routing** — `/` *rewrites* to `/podcasts/nominate`; any other path 302s to `dlogos.xyz`.
2. **`/pitch` gate** — requires `site-access=granted` cookie (set by `/password-login`), always on.
3. **`FORCE_PASSWORD_PROTECTION=true`** — whole-site password gate (used on testnet); all `/api/*` exempt (they do their own auth).
4. **Petition UUID→slug 301s** (legacy URL migration).

`next.config.js` adds: `/campaigns/:slug*` → `/petitions/:slug*` (permanent), `app.dlogos.xyz` → `dlogos.xyz`, vanity `/saylor-jre` → the Saylor/JRE guest page; rewrites all `sitemap*.xml` to API routes, `/pitch`→pdf; and the **profile catch-all**: any unreserved single segment (`/paul-graham-ec5b6f`) rewrites internally to `/profiles/:username` (reserved words list includes `episodes`, `embed`, `search`, `topics`, `organizations` — held for future routes). `pageExtensions` strips `*.preview.tsx` pages from **Vercel production builds only** — that's the prototype gate. The `images.remotePatterns` allowlist is why **every external image must go through `getProxiedImageUrl`** (unlisted hosts throw at runtime).

### 3.12 Dead & legacy map (evidence-based)

- **Dead:** `/new`, `/logo/[id]`, `/nft-verify/[logoId]` (web3 tombstones); `/onboarding-demo` (zero inbound links); `/auth/verify-account` (redirects into a 404); `legacy/pages-router/components/ui/pages/ExplorePage.tsx` (orphaned component, zero imports).
- **Legacy but routable:** the entire `/petitions/*` tree (hidden + noindex), `/for-fans`, the `/podcasts/nominate` wizard family (canonical only for podcastshaper.com).
- **Dormant by design:** `/pledges*` (staging-only until pledging GA).
- **Duplicated concept:** `/about` vs `/about-us`.

### 3.13 Writing a UI change ticket (PM checklist)

Copy into the ticket:
- **User-facing goal** — what problem are we solving?
- **Where it shows up** — route(s) from the tables above + screenshots.
- **UI scope** — page file (`pages/…`) and, if known, the component(s) (`components/…`).
- **States** — default / loading / error / empty; logged-out vs shallow vs deep; mobile vs desktop.
- **Tracking** — which analytics event should fire (see §15; reuse before minting new).
- **Admin/SEO side-effects** — does it touch a seedable section (§11) or page metadata (§14)?

---

## 4. Core user flows (end to end)

**In plain terms:** the whole product is really four journeys. Here's each one, from the button a person clicks to the row that lands in the database, so you can trace any bug to the right layer.

### 4.1 Quick vote (a fan signs a campaign)

The canonical write path, and the most important flow in the app:

```mermaid
sequenceDiagram
    actor Fan
    participant Modal as Engage modal
    participant API as POST /signatures
    participant DB as nomination_signatures
    participant EDGE as Edge functions
    Fan->>Modal: clicks "Vote" on a nominee card
    Modal->>Modal: confetti + open (background POST starts)
    alt not signed in
        Modal->>Fan: QuickAuthDialog (name + email = shallow)
    end
    Modal->>API: POST signature {source, comment?}
    API->>DB: create_nomination_signature (23505 = idempotent success)
    DB->>EDGE: trigger → Slack ping · confirmation email · milestone tweet
    API-->>Modal: success → advance to Comment step
    Modal->>Fan: Comment → Rally (share w/ ?ref= invite code) → Recommended
```

The vote is a row in **`nomination_signatures`** (keyed by `nominee_profile_id`; `x_handle` is an optional synced attribute). Everything reads counts from that table. If the fan bounces to OAuth mid-vote, the intent is stashed in `pendingNominationSign` (10-min TTL) and re-posted by the callback page. Full modal mechanics: §5.2.

### 4.2 Shape the conversation (topics & questions)

On a guest page or in the engage flow, a fan submits a topic or question; it's auto-classified statement-vs-question by `gpt-5-nano` (regex fallback) and stored in `topics` (`speaker_x_handle` is null for podcast-level topics). Others upvote (`topic_votes`, unique per user) and comment (`topic_comments`, single-level threads). The "Shape What Gets Discussed" section renders them.

### 4.3 Boost & pledge (money)

Two separate money products, both Stripe, both USD, neither pays the podcaster/guest directly — see §12 for the full model. **Boost** = immediate ad-spend chip-in via Stripe Checkout. **Pledge** = conditional charitable backing split into "send now" (charged immediately) and "send later" (charged only if an admin verifies the episode shipped within 90 days). The Stripe webhook is the finalizer.

### 4.4 Episode loop (the payoff)

When a campaigned episode is published, the `worker/` pipeline turns it into a rich page — transcript, speaker names, AI summary, chapters, takeaways, fact-checks — and fans can ask it questions, rate it, comment on timestamps, and save it. See §9.3–9.4.



---

## 5. Frontend architecture

**In plain terms:** the UI is built from reusable "Lego bricks" (a design system) plus per-feature folders. Almost every fan action flows through one global modal. The app is mid-migration between two data libraries, and identity is tracked in the browser with a two-speed login. Below is the working map.

### 5.1 Component organization

Two worlds: a **design-system tree** (`components/ui/`, ~308 files, Storybook-documented, atomic design) and **feature folders** (where product work happens). Rough sizes: `components/ui/` 308, `admin/` 200, `podcast/` 111, `nomination/` 57, `campaign/` 34, `engage/` 29, `episode/` 28, `petition/` 27, `explore/` 18, `profile/` 12, `dwarkesh/` 10, `auth/` 8, plus ~47 **legacy flat-root** components (`AppShell.tsx`, `Navbar.tsx`, `TopNavbar.tsx`, `SearchOverlay.tsx`, `GuestSEOHead.tsx`, …) that predate both conventions.

- **Atomic tiers** (`components/ui/`): root = shadcn-style Radix wrappers (dialog, button, tabs, carousel, …); `atoms/` (Avatar, HexagonVoterAvatar, 40 custom icons, typography tokens); `molecules/` (Comment, AvatarGroup, search comboboxes); `organisms/` (SpeakerCard, carousels, Navbar, Hero, banners); `layouts/` (AppLayout, LandingLayout, AppFooter); `pages/` (NewExploreLandingPage, PodcastersPage, legacy LandingPage/ExplorePage).
- **`components/v3/`** — the v3 primitives: `GlassCard`, `PodcastGradientBorder`, `GoldRingAvatar`, `TealRingAvatar`, `V3SearchInput`, `V3ResponsiveModal`. Note: production `components/v3` **re-exports from `prototypes/v3-dwarkesh/`** — the prototype tree is load-bearing.
- **Convention verdict:** atomic design is followed *inside* `ui/` (with stories); feature dirs dominate elsewhere (the documented norm); the flat-root pile is legacy.

### 5.2 The Engage modal (THE core interaction surface)

**In plain terms:** nearly every fan action — vote, comment, record a pitch, share, discover more — runs through one global modal. Any button can open it "with an intent", it remembers where the user was across refreshes and sign-in redirects, and it walks them through a step wizard.

- **`components/engage/EngageProvider.tsx`** (deleted 2026-09-03; was mounted once in `_app.tsx`) exposes `useEngageGlobal().open(config)`. Owns the modal, auto-vote lifecycle, history/scroll integration, and resume flows. ~25 call sites (Navbar "Start a Campaign"/"Suggest a Guest", PodcastHero, explore CTAs, PledgesDashboard, …).
- **Intents** (`intents.ts`): `QUICK_VOTE`, `SHARE_NOMINATION`, `START_CAMPAIGN`, `SUGGEST_GUEST`, `ADD_VOICE` — each with a persist mode (`shared` global slot vs `scoped` per-context `${podcastId}:${xHandle}`).
- **Steps** (`registry.tsx`): `vote` (`TestVotePicker` — pick guest+podcast, incl. "From the web" people) → `comment` (`ChangeOrgCommentStep` — type a comment OR record a video/audio pitch) → `rally` (`ChangeOrgRallyStep` — share image + templated messages, no auth gate) → `recommended` (more nominations). Each step declares `requireAuth: 'shallow'|'deep'|false`. **Pledge/boost step exists but is currently unmounted** (removed from the default flow in commit `0c42bf823` — plumbing like `celebrateBoost` remains).
- **Persistence** (`utils/engageStateStore.ts`, deleted 2026-09-03; TTL-enveloped): flow/drafts/open-config **24h**, `engage:pending-intent` (OAuth handoff) **10min**; swept on app start; quota errors swallowed.
- **Lifecycle:** `open()` pushes a history entry so browser Back closes the modal + restores scroll; a hard refresh mid-flow reopens from `engage:open-config`; an OAuth round-trip reopens from `engage:pending-intent` on `authStateChanged`. `deferAuthUntilSubmit` (Start-a-Campaign) lets unsigned users draft everything and only gates at submit (known gotcha: the stashed pending submit isn't cleared on close → a later unrelated sign-in can post a phantom vote).

### 5.3 Data fetching (TanStack Query standard; SWR legacy)

- **TanStack Query** — `QueryClient` (staleTime 60s) + `HydrationBoundary` in `_app.tsx`. Key factories in **`lib/queryKeys.ts`** (`guestPageKeys`, `seedingKeys`, `episodeKeys`, `adminPromptKeys`, `webPeopleKeys`). Hooks in `hooks/queries/` (11: `useBatchJobs`, `useSeedRunner`, `useSectionSaves`, `useEpisodeSaves/Rating/Transcript`, `useAdminPrompts`, `useWebPeopleSearch`, `useCreateNomineeFromWeb`, favorites). **SSR dehydrate→hydrate pattern** on the guest page: `getServerSideProps` seeds a `QueryClient` via `setQueryData(guestPageKeys.*)`, returns `dehydrate()`, and client `useQuery` calls use `enabled: false` (never refetch; SWR `fallbackData` hooks take over live freshness). Keys must match exactly — the whole reason `queryKeys.ts` exists.
- **SWR (legacy, retiring)** — still **73 files / 151 call sites**. Global `SWRConfig` fetcher resolves `null` for any URL containing `"undefined"`, retry 3, module-level Map cache. House rule: keep the 4 anti-stale options (`revalidateOnFocus/OnReconnect/IfStale`, `keepPreviousData: true`). **Gotcha:** `usePodcastNominationVotes` keeps previous data across key changes so "Voted" survives loading — but it also lingers stale-truthy after logout. Several older SWR mutation hooks **forgot rollback** — verify before copying.
- **Mutations**: optimistic-first, rollback `onError`, reconcile `onSettled`. `useNominationSignatures` does it right (explicit rollback); copy that one.

### 5.4 Load-bearing hooks (the ~25 that carry the product)

`useShare` (the share chokepoint, §14), `useAuthState` (signed-in state + cross-tab sync), `useAccessToken` (token resolver), `useAuth` (POST /auth wrapper), `useIsAdmin`, `useTwitter`/`useGoogle` (OAuth), `useOtpVerification`, `useLogout`, `useNominationSignatures` (votes, optimistic w/ rollback), `usePodcastNominationVotes` (legacy votes), `useQuickVote`, `useTopics`/`useTopicEngagement`, `usePodcasts`/`usePodcastSearch`, `usePodcastFavorite`/`useKOLFavorite`, `useProfile`/`useKOLs`, `useHottestNominees`/`useGlobalActivity`, `usePodcastPledge`/`usePledges`, `useMediaRecorder`/`useVideoRecorder`/`useMuxVideoUpload` (pitch recording), `useNotifications` (v2 realtime), `useEmbeddedMedia`, `useImageColors`.

### 5.5 Design system & styling

- **Tailwind** (`tailwind.config.js`): `darkMode: ["class"]`, **dark is the default** (`next-themes defaultTheme="dark"`). Custom `dld-*` palette via CSS vars (`styles/global.css`: light "paper" `:root`, near-black `.dark #090909`); `gold1–gold6`, editorial tokens (surface/text/rule). Fonts: Playfair Display (display serif), **Author** (brand sans), DM Sans. A custom Tailwind plugin generates `.type-<variant>` utilities from `TYPOGRAPHY_TOKENS`.
- **Role-coded visual conventions (v3):** speakers/nominees = **gold ring** (`GoldRingAvatar`), podcast artwork = **purple gradient border** (`PodcastGradientBorder`, `linear-gradient(135deg,#a78bfa,#7c3aed,#6d28d9)`), fans/voters = **teal hexagon** (`HexagonVoterAvatar`, `#5eead4/#14b8a6/#0d9488`).
- **Tech:** 21 Radix packages wrapped shadcn-style; Embla carousel wrapper (fades in after init to avoid jitter); framer-motion for modal transitions; Lottie animations; **sonner** toasts (top-center) + legacy shadcn toaster both mounted. Known hydration trap: icons using `Math.random()` for gradient IDs mismatch SSR/client.

### 5.6 Storybook & client state

- **Storybook** (`@storybook/nextjs`, port 6006): **76 co-located story files**, ~69 in `ui/`; conventions = `Component.stories.tsx`, `tags: ["autodocs"]`, titles like `"Organisms/Cards/SpeakerCard"`. Design-system documentation only; not in CI.
- **localStorage is the app's uncoordinated scratchpad** (no versioning, quota errors swallowed, only auth listens to cross-tab `storage` events). Keys: `userInfo` (identity), `customSession` (shallow JWT), `engage:*` (modal flow, TTL'd), `pendingNominationSign` (vote-across-OAuth, 10min), `campaign_signature_{slug}`, `recentSearches`, `dlogos_recently_visited_*`, `tsq_cache:*` (TanStack initialData), `ds-simple-progress`. Cookies (not localStorage): `dlogos_signed_in` (SSR chrome signal) + `dlogos_user` (server-set identity JWT).



---

## 6. Authentication (full stack)

**In plain terms:** dLogos has a two-speed login. **Shallow** = just name + email — enough to vote and comment with almost no friction. **Deep** = a real account (email code, Google, or X) — required to create or edit content. The browser remembers who you are, tells the server via cookies, and can survive an OAuth round-trip without losing the vote you were casting.

### 6.1 The two levels

`utils/userStorage.ts` derives the level: `deep` (has `supabase_user_id`), `shallow` (email only), or `none`. `satisfiesAuthLevel(actual, required)` — deep covers shallow. Shallow unlocks voting/commenting/engage steps gated `'shallow'`; deep unlocks content creation, pledge dashboards, profile settings, anything `AuthProtectedPage`-guarded.

### 6.2 Client state & first paint

- **`hooks/useAuthState.ts`** — canonical `{userSignedIn, userInfo, isLoaded}`; listens to the `authStateChanged` event **and** cross-tab `storage` events on the `userInfo` key.
- **SSR first paint (no flicker):** the `dlogos_signed_in` cookie (set by the server beside the identity cookie, the same 30 days) is read in `MyApp.getInitialProps` → `initialAuthSignal` → `AppLayout` renders the right chrome (shell vs landing) before hydration.
- **`dlogos_user` cookie** (`utils/serverIdentity.ts`) — httpOnly identity JWT (`{profile_id, email, x_handle}`, signed with `DLOGOS_USER_COOKIE_SECRET`) set by `POST /api/v2/auth` and backfilled by `withApiSecurity`; read by `readServerIdentity` for SSR attribution.
- **Token resolution is fragmented (3 resolvers)** — `getFEAccessToken()` (Supabase session → custom JWT → throws), `useAccessToken()` (hook version), `useOptionalAccessToken()` (duplicated privately in `usePledges`/`useAdminSeedingOverview`; swallows errors → `null`, the "silently empty pledge dashboard" gotcha).

### 6.3 The custom anon JWT (how email-only users pass RLS)

`POST /api/v2/generate-jwt` (rate-limited 10/min) mints an HS256 JWT with `role: "anon"` (1h expiry, signed with `SUPABASE_JWT_SECRET`). The client stores it as `customSession` and auto-refreshes 5 min before expiry. This lets shallow (email-only) users pass Supabase RLS/API auth without a full account.

### 6.4 Server: `POST /api/v2/auth`

Action-driven: `shallow_login_email`, `deep_login_email`, `deep_login_google`, `deep_login_x`, `shallow_to_deep_x` (links X to an existing profile, verifying the handle matches), `logout`. Creates/links `profiles`, sets/clears the `dlogos_user` cookie, and calls `captureUnconfirmedVotes` to claim anonymous votes on upgrade.

### 6.5 OAuth + the vote-resume trick

`useTwitter`/`useGoogle` → `supabase.auth.signInWithOAuth(...)` with `redirectTo` a callback page (`/auth/signin-with-x-callback`, `signin-with-google-callback`, `link-x-callback`). Before bouncing, the flow stashes the in-progress vote in **`pendingNominationSign`** (localStorage, **10-min TTL**); the callback re-posts it after login. **Expired intent = silently lost vote** (a known edge). **Dynamic wallet auth is dead** — `@dynamic-labs` isn't installed; `dynamic_user_id` survives only as a legacy field.

### 6.6 Dialogs & guards

`QuickAuthDialog` (shallow gate: name+email), `AuthenticationDialog` (deep gate: email OTP / X / Google, can hand off to `OnboardingFlow`), `AuthProtectedPage` (requires signed-in + live Supabase session), `AdminProtectedPage` (client-side `isDLogosEmail` check — see §11.1). Server-side admin auth is separate (`requireAdmin`, §7).



---

## 7. The API surface

**In plain terms:** the website's backend is a set of HTTP endpoints under `/api/v2/*` (v1 is a single deprecated leftover). Every endpoint speaks the same response "envelope" so any client can handle success and failure the same way. A small set of wrapper functions decides who's allowed to call what — and picking the wrong wrapper is exactly how the known blog-security gap happened.

### 7.1 The response envelope

Every v2 endpoint returns `{ success, data, message, error }` (`utils/apiHelpers.ts`): `success` is the single source of truth; `data` is the clean payload; `message` is **user-facing** text to display verbatim (both success and failure); `error` is a **developer-facing** code/detail that must never leak internals. Helpers: `successResponse(data, message?)`, `errorResponse(error, message?)`. (Adoption is incremental — not every legacy route fills `message` yet; bring routes up to standard when you touch them.)

### 7.2 The auth wrappers (who can call what)

| Wrapper | What it does |
|---|---|
| `withApiSecurity(req,res,cfg)` | Base middleware: CORS → method allow-list → rate limit → origin check → bot detection → **auth only if `requireAuth: true`** (Supabase session / wallet / custom email JWT). Backfills the `dlogos_user` cookie. **Without `requireAuth: true` it authenticates nothing.** |
| `withPublicReadApi` | Preset: public + rate-limited (60/min), origin/bot/credentials OFF, no auth ever. |
| `requireAdmin` (`lib/api/adminGate.ts`) | The canonical admin gate: `withApiSecurity(requireAuth)` → resolve email → `isDLogosEmail` → returns `{adminEmail, serviceClient}` (service-role, RLS-bypassing). |
| `withProductApi` | Server-to-server: single Bearer token vs `PRODUCT_API_KEY`, length-safe `timingSafeEqual`. Used by 3 `/api/v2/product/*` routes (external orchestrator). |
| `createBackendServiceRoleClient` | Not a gate — a service-role Supabase client that **bypasses RLS**. Any route that calls it writes with full privileges, which is why wrapper choice matters. |

**Rate limiting is an in-memory `Map` = per warm serverless instance on Vercel, not global.** Validation is Zod-first (`schemas/*`, `safeParse` → `errorResponse`).

**Fragmentation to know:** three parallel admin-authz mechanisms coexist — `requireAdmin` (canonical, ~20 routes), manual `isDLogosEmail` (~50 routes), and `profiles.is_admin` (the 13 pledge routes only). Consolidating onto `requireAdmin` is the obvious cleanup.

### 7.3 Endpoint inventory (277 route files)

**277 route files** total: 9 top-level (sitemaps, `llms-full.txt`, `verify-password`), 1 in `/api/v1` (`metrics.ts`), 267 in `/api/v2` (71 admin, 3 product). Grouped by area:

- **Auth & identity:** `/v2/auth` (action-driven login), `/v2/generate-jwt`, `/v2/profiles/claim`, `/v2/admin/me`. (`/v2/auth/web3`, the wallet login, was retired 2026-10-14 to `legacy/pages-router/`.)
- **Podcasts:** `/v2/podcasts` (GET public list / PATCH admin), `/count`, `/batch-stats`, `/batch-vote-status`, `/[id]/favorites`, `/[id]/episodes-rss` (10-min cache + background sync), `/[id]/episodes-sync` (admin), `/[id]/moments`, `/[id]/activity`. Suggest-a-podcast → Slack.
- **Nominations & votes (the core loop):** `/[id]/nominations/[xHandle]/signatures` (**the vote endpoint** — GET public / POST+DELETE auth; 23505 = idempotent success), `.../signatures/[id]/comment|feature`, `.../catalysts`, `.../media`, `.../metadata` (page_config), `.../research`, `.../updates`, `.../videos` (Mux), `/nominations/hottest`, `/signatures/hottest`, `/nomination-shares`, `/nomination-page-views`, `/explore/featured-nominations` (admin-curated), `/add-voters` (admin, Apify), `/external/upload-votes` (**no wrapper**, own IP limit). Plus the **deprecated** `/podcast-nomination-votes/*` reader family (now backed by signatures).
- **Topics/questions:** `/v2/topics` (GET stats / POST submit → auto-classified), `/[id]/votes|comments|feature`, `/topics/generate-urgent` + `/recommendations` (**no wrapper**, hit OpenAI), `/topic-shares`.
- **Episodes:** `/[id]/generate` (enqueue worker job), `/[id]/transcript`, `/[id]/ask` (DeepSeek Q&A, auth), `/[id]/comments` + `/comments/[id]/like|report`, `/[id]/rating` (half-star), `/[id]/saves` + `/my-watchlist`, `/episode-activity/[profileId]`, `/transcribe` (Cloudflare Whisper). *(Fact-check has no API route — read via SSR loader.)*
- **Profiles/speakers/KOLs:** `/v2/profiles` (PUT own), `/[username]` + `/activity` + `/campaigns`, `/profiles/search` (plain search), `/kols` (list retired in the sweep's P3) + `/[xHandle]` + `/favorites`, suggest-a-speaker → Slack.
- **Search:** `/v2/search/nominations` (ES), `/v2/search/web-people` (LLM web search, `maxDuration 60`, feature-gated), `/v2/profiles/search`.
- **Petitions (legacy) & Campaigns (`campaigns` table):** `/v2/petitions/*` (sign, backers, pledge, schedule), `/v2/campaigns/[slug]/*` (24 routes: signatures, appearances, catalysts, podcasts+vote, speakers+vote, updates, videos, social feed).
- **Pledges/boosts/Stripe:** `/[id]/pledge` + `/pledge-status` + `/pledge-stats`, `/[id]/boost-checkout` + `/boost-summary` + `/boost-history`, `/v2/pledges/*` (detail, consent, retry, cancel-later, organizations), `/v2/stripe/webhook` (Stripe-signature auth; the finalizer).
- **Blog:** `/v2/blog/posts` (+`[id]`, `by-slug`), `/categories`, `/tags`, `/upload` — **writes currently on the public wrapper (known gap, §20).**
- **Notifications:** `/v2/notifications` + `[id]` (deep-auth; realtime is client-side).
- **Share/OG images:** `/v2/share-image/{generate,status,prewarm,upload}` (Go overlay service), `/v2/share-cards/templates/*`, `/v2/og-metadata`, `/v2/infographic-preview` (public, mock data).
- **Admin (71 files):** `/v2/admin/seed` + `/manage` (the seeding pipeline, §11), `/ai-prompts/*`, `/seeding-overview`, `/why-this-matters/*`, `/share-cards/templates/*`, `/social-feed/*`, `/campaign-milestone-tweets/*` + `/milestone-tweets/*`, `/pledges/*` (13, `profiles.is_admin`-gated), `/petitions/*`, `/nominations/*`, `/emails`. Plus **legacy** per-section seeders `/seed-nomination/*` + `/seed-page/*` (being retired).
- **Sitemaps/SEO/misc:** `/sitemap*.xml` (index + 6 sub-sitemaps), `/llms-full.txt`, `/v2/metrics` + `/v1/metrics` (**no server auth**, §20), `/v2/feedbacks`, `/v2/newsletter/subscribe`, `/v2/mux/webhook` (verifies `mux-signature` with `MUX_WEBHOOK_SECRET`; refuses every event while the secret is unset), `/v2/n8n/webhook`.

### 7.4 Webhooks & external entry points

- **Stripe** `/v2/stripe/webhook` — Stripe-signature auth; only pledge/boost finalizer (missed delivery → stuck pending, §20).
- **Mux** `/v2/mux/webhook` — signature verification **not implemented** (TODO in source).
- **n8n** `/v2/n8n/webhook` — app-authed, forwards to allow-listed n8n workflows.
- **Product/orchestrator** — 3 `/v2/product/*` routes, Bearer `PRODUCT_API_KEY` (feed Attio campaign records).
- **Bulk import** `/v2/external/upload-votes` — no wrapper, own IP limit.
- No cron endpoints and no on-demand revalidation routes (SEO uses ISR + sitemaps).

### 7.5 Server-side loaders that bypass the API ("direct DB, no API hop")

`lib/load-*.ts`, called from `getServerSideProps`/`getStaticProps`: `load-home` (`/`, `/explore`), `load-podcasts` (`/podcasts`), `load-podcast-detail` (`/podcasts/[slug]`), `load-profiles` (`/profiles/[username]`), `load-speakers` (`/speakers`), `load-petitions`, `load-blog`, `episodes/loadEpisodePage`. Plus the sitemap routes query Supabase directly.



---

## 8. Database & data model

**In plain terms:** one Postgres database (Supabase) holds everything. The most important fact to internalize: **a "vote" is a row in `nomination_signatures`**, and **every person — real user or scraped public figure — is a row in `profiles`** (identified by a `slug`, with `x_handle` an optional attribute). Two older tables (`podcast_nomination_votes`, `reserved_profiles`) are the previous generations; one is deprecated, one is dropped. The schema's source of truth is the migration files, applied in timestamp order.

**Scale:** ~286 migrations (2025-03 → 2026-07), ~91 live tables, ~60 callable RPCs, 22 edge functions, 3 cron jobs, 6 storage buckets.

### 8.1 Core tables by domain

**Identity**
- **`profiles`** — the single identity table. `id`, `slug` (canonical URL id, NOT NULL UNIQUE, auto-generated `name-<hex>`), `profile_type` (`'user'` | `'reserved'`), `x_handle` (optional, canonical `@lowercase`, CHECK-enforced), `supabase_user_id`, `username`, `node_type` ('kol' = speaker), `is_admin` (**exists but unused for authz**), `legacy_reserved_profile_id` (bridge to the dropped table), plus rich metadata (`wikidata_metadata`, `web_search_metadata`, `social_links`, `categories`). Triggers auto-generate the slug and enqueue an Apify X-profile scrape on insert. *`reserved_profiles` was dropped 2026-06-10 (migration `20260610100016`) — public figures now live here.*

**Podcasts**
- **`podcasts`** — catalog. `slug` (auto), `page_config jsonb` (v3 section order/visibility + `pledge_enabled`/`boost_enabled`), `episode_auto_process`. *No RLS — access rides on default grants; writes go through service-role routes.*
- `podcast_nomination_metadata` — per-(podcast, guest) page content: `why_this_matters`, `sources`, **`page_config jsonb`** (nomination section config), `custom_title`. UNIQUE(podcast_id, x_handle).
- `podcast_embedded_media` (renamed from `podcast_nomination_media`), `nomination_catalysts`, `nomination_updates`, `nomination_videos` (Mux), `nomination_sponsors`, `nomination_custom_share_templates`, `explore_featured_nominations` (16-slot admin carousel), `web_people_searches` (**service-role only** cache + daily-spend meter for web-people search).

**Nominations / votes / boosts**
- **`nomination_signatures`** — **THE source of truth for nominations + votes.** One row per signature per guest per podcast. `nominee_profile_id` (NOT NULL FK → profiles — the identity), `x_handle` (nullable = X-less nominee), `signer_id`, `email`, `comment`, `invite_code` (referral). UNIQUE **(podcast_id, nominee_profile_id, email)**. Triggers: `assert_x_handle_shape` (rejects slug-shaped handles), `sync_nominee_profile` (normalizes handle, auto-creates reserved profiles), and an AFTER-INSERT notification hook (Slack + in-app + milestone fan-out; email removed 2026-06 — Resend owns it).
- **`podcast_nomination_votes`** — **DEPRECATED, do not read/write.** The pre-2026 votes table; data migrated to signatures. Kept only so historical RPCs resolve.
- `nomination_shares` (durable share log, written by `useShare`), `nomination_boosts` (Stripe boosts, `status` pending/paid/failed/expired/refunded), milestone-tweet config/threshold/template/history quartet.

**Topics** — `topics` (`type` statement|question auto-classified, `speaker_profile_id`, `speaker_x_handle` nullable = podcast-level), `topic_votes` (unique per user; first voter on an AI topic becomes creator), `topic_comments` (single-level, trigger-enforced), `topic_shares`.

**Episodes & AI pipeline** (newest domain; all `episode_*` are RLS public-read, service-role-write)
- **`episodes`** — synced from RSS. `transcript_status`, `ai_summary` (+ generated_at), `speaker_map jsonb` (diarization → real name).
- **`episode_jobs`** — the worker's queue. `job_type` ('transcript','breakdown','factcheck','speakers'), claimed atomically via `claim_episode_job` (service-role only, `FOR UPDATE SKIP LOCKED`). Partial unique = one live job per (episode, type).
- `episode_transcript_segments`, `episode_takeaways`, `episode_chapters`, `episode_claims` (fact-check: verdict verified|context|disputed, `model` deepseek-chat), `episode_ratings` (0.5–5 half-steps), `episode_comments` (+ `_likes`, `_reports`), `episode_saves` (watchlist|favorite — RLS exposes favorites only to anon).

**Pledging/payments** — `podcast_pledges` (**REVOKE from anon/authenticated**; two-axis `status` × `conditional_status`; 90-day `expires_at`; manual disbursement columns), `podcast_pledge_transactions` (ledger), `podcast_pledge_events` (append-only audit, webhook-deduped), `verified_organizations` (501c3 recipients), `organization_suggestions`, `pledge_causes` (legacy). Full model: §12.

**Petitions (legacy)** — `petitions`, `petition_signatures`, `petition_speakers`, `petition_backers`, `petition_referrals`. **Campaigns (petition v2, the `campaigns` table the "petition" admin UI actually edits)** — `campaigns`, `campaign_signatures`, `campaign_videos`, `campaign_podcast_nominations`+votes, `campaign_speakers`+votes, `campaign_updates`, `campaign_social_moments`+`_config` (the admin social-feed).

**Blog** — `blog_categories`, `blog_tags`, `blog_posts` (`content_html` validated by `validateBlogHtml` on write; `created_by` admin|agent), `blog_post_tags`. Public bucket `blog-images`.

**Admin / AI / worker infra**
- **`app_configs`** — key-value config. `environment` ('production'/'testnet'/'development') — **this row, not `NODE_ENV`, gates prod-vs-testnet behavior**. Also `admin_management_disabled`, `ops_runner_seeding_debug` (seeding guardrails).
- **`ai_prompts`** — LLM prompt registry, one active row per key (12 keys). `system_prompt`/`user_prompt` ({{token}} templates), `provider`, `model`, `tools`, `model_params`. **Service-role only; no versioning** (PUT upserts the active row). Pairs 1:1 with `constants/ai_prompt_registry.ts`.
- **`background_jobs`** — durable ledger for ops-runner jobs (status/result/error). Service-role only; partial unique (type, dedupe_key).
- **`resend_segments`** — rebuildable cache (segment key → Resend UUID; registry is source of truth). Service-role only.
- `share_card_templates`, `notifications` (in the realtime publication, RLS `to = auth.uid()`).

### 8.2 RPCs (~60 callable)

Key ones: `create_nomination_signature` (the vote write path — idempotent), `get_podcast_nomination_votes` / `get_podcast_votes` / `_count` (deprecated *names*, now read signatures), `get_nomination_counts_v2` (profile-keyed aggregates), `get_nominations_momentum` (trending), `get_podcast_list`, `get_topics_with_stats`, `get_user_list` / `get_user_by_x_handle` / `get_*_activity_feed` (all rewritten to read `profiles` post-consolidation), `get_admin_seeding_overview` (seeding tracker — recreated 13× via drop-and-recreate; service-role only), `claim_episode_job` (worker), `create_podcast_pledge` / `confirm_podcast_pledge` (Stripe), `reparent_nominee_content` (claim/merge). `get_enriched_podcast_data` exists but has no live callers (legacy).

### 8.3 DB-side automation

- **Identity-sync triggers** keep `x_handle` ↔ `nominee_profile_id`/`speaker_profile_id` coherent across `nomination_signatures` + 7 content tables + topics/pledges/boosts, auto-creating reserved profiles for new handles. `assert_x_handle_shape` (on 11 tables) rejects slug-shaped values before they mint garbage profiles (added after a real 2026-06 prod incident).
- **Notification/webhook triggers** fire AFTER-INSERT via `pg_net` → edge functions (Slack, in-app fan-out, milestone tweets, image generation, Apify scrape) — all best-effort, never blocking the insert.
- **3 pg_cron jobs:** `email_sending_job` (unscheduled 2026-10-30, `20261030100100`; it drained the `email_queue` pgmq), `pledge_expiry_sweeper` (daily 13:00 UTC, expires overdue conditional pledges), `share_reminder_sweeper` (every 2h).

### 8.4 Storage buckets

`avatars`, `feedback-attachments`, `blog-images` (public; **upload currently unauthenticated — §20**), `generated-infographics` (public), `speaker-profile-images` (public), `seo-images` (public; the Go overlay service's share-image cache).

### 8.5 Migration & change rules (MUST FOLLOW)

- **Timestamp ordering is load-bearing** — deploys use `db push --include-all`, so an out-of-order file silently misapplies. Run `npm run migrations:check-order` before any migration PR (CI gate: `check-migrations.yml`).
- **Never apply DDL/data directly to staging or prod.** Ship a migration file → merge → CI deploys it. Validate on a Supabase preview branch. (Prod has historical drift from old manual SQL-editor patches — hence the defensive `IF EXISTS`/catalog-lookup patterns in recent migrations.)
- **Worker tables are service-role only** (`REVOKE ALL FROM public, anon, authenticated; GRANT ALL TO service_role`) — `ai_prompts`, `background_jobs`, `resend_segments`, `web_people_searches`.

### 8.6 Where types live (concept → type / schema / table)

| Concept | TS type | Zod schema | Table | Canonical id |
|---|---|---|---|---|
| Profile | `interfaces/profile.ts` | `schemas/profile.ts` | `profiles` | `slug` (URL), `id` (FK) |
| Podcast | `interfaces/podcast.ts` | `schemas/podcast.ts`, `admin-ops/podcasts.ts` | `podcasts` | `slug`/`id` |
| Vote | (hooks map signatures→votes) | `schemas/signature.ts` | `nomination_signatures` | `(podcast_id, nominee_profile_id, email)` |
| Topic | in `useTopics` | `schemas/topic.ts`, `seeding/topicsQuestions.ts` | `topics` | `id` |
| Episode | `interfaces/episode.ts` | `schemas/episode.ts` | `episodes` (+10 `episode_*`) | `(podcast slug, episode slug)` |
| Pledge | `interfaces/pledge.ts` | `schemas/podcast-pledge.ts` | `podcast_pledges` | `stripe_session_id` (reconcile) |
| AI prompt | `constants/ai_prompt_registry.ts` | registry `outputSchema` | `ai_prompts` | `key` |

**Rules:** hand-written domain entities in `interfaces/`; the API envelope + cross-cutting aliases in `types/`; runtime validation in `schemas/` (Zod v3); shared contract files (`schemas/seeding/*`, `schemas/admin-ops/*`) import **only zod**; ops-runner imports them, and the app's services and `db/`, through the `@/` alias. There are **no generated DB types** — `interfaces/` is kept in sync with migrations by hand (a consolidation candidate).



---

## 9. Backend services & pipelines

**In plain terms:** two small servers run beside the website. **ops-runner** is the admin side's workhorse — when an admin asks the AI to draft page content, saves edits, or when a fan action needs to sync to the email system, the website hands the job to ops-runner, which queues it, does it, and records the outcome so the admin UI can poll for status. **worker** is the episode factory — it watches a jobs table and turns published podcast episodes into transcripts, speaker names, summaries, chapters, and fact-checks. Around them, ~22 tiny "edge functions" inside Supabase fire automatically when data changes (Slack pings, confirmation emails, milestone tweets, in-app notifications).

Both are standalone npm projects at the repo root — **never imported by the Next app** (and vice versa); the app talks to ops-runner over HTTP through exactly one client module.

### 9.1 ops-runner — the request-driven backend tier

**Boot** (`ops-runner/src/main.ts`): checks `RUN_MODE` (only `http` implemented; `poll` reserved for absorbing `worker/` later) → hard-fails without `WORKER_API_KEY` → runs the **boot reaper** (marks every `background_jobs` row still `queued`/`running` as failed "orphaned by worker restart" — the in-memory queue is empty after a restart, so those rows could never finish; correct only because deployment is single-instance) → starts Express.

**Auth:** every route except `GET /health` requires `x-api-key` = `WORKER_API_KEY`. The comparison HMACs both sides with a fresh random key before `timingSafeEqual` — constant-time *and* length-safe. Fail-closed: no configured key ⇒ all requests 401.

**Envelope:** ops-runner responds `{success, error, data}` — the 3-field dialect (no `message`, unlike the app's 4-field envelope).

**Routes (develop):**

| Route | What it does |
|---|---|
| `GET /health` | Unauthenticated liveness (CI staging gate curls it) |
| `POST /jobs/:type` | Generic enqueue into the registry (non-durable path — no `background_jobs` row) |
| `GET /jobs/:id` | Durable job status `{status, result, stats, error}` |
| `POST /ai/generate` (+`/batch`) | `{promptKey, variables, providerOverride?, debug?}` → validates against the shared prompt registry → `ai-generate` job; dedupe = hash of inputs; 202 new / 200 deduped |
| `GET /ai/generations/:id` | Generation status (alias of job status) |
| `POST /admin/write` | `{operations: WriteOp[]}` → validated against `WRITE_TABLE_POLICY` (400 with per-op issues) → `admin-write` job |
| `GET /admin/writes/:id` | Write-job status |
| `POST /resend/supporter-event` | Fan-action email sync; if `DEBUG_RESEND_SYNC` off ⇒ `{skipped:true}`, no job; else durable job deduped on `sourceId` |

**Queue semantics (the durability model, deliberate):** `InMemoryQueue` = bounded-concurrency FIFO with dedupe (duplicate keys pending *or in-flight* are coalesced) — it is the **scheduler** and is lossy across restarts. The `background_jobs` table = the **durable record** (status/result/error); clients poll and re-submit; the boot reaper turns stranded rows into visible failures. `defineBackgroundJob({type, concurrency, work})` is the single factory (and the future swap point for a real message queue): `submit()` inserts the row race-safely (23505 fallback), injects `jobId`, and wraps status writes in retry so a DB blip can't strand a row.

**Durable jobs on develop:**

| Job | Concurrency | Work |
|---|---|---|
| `ai-generate` | 2 | Debug mode ⇒ 5–30s fake delay + schema-valid fixture (zero LLM cost); else `generateStructured` against the prompt's zod `outputSchema` |
| `admin-write` | 2 | Executes write ops **sequentially**; per-op results aggregated; any failure recorded in the job error |
| `resend-supporter-event` | **1** | Serial Resend lane — `recordSupporterEvent(eventKey, payload)` (see §16) |

**Services (`ops-runner/src/services/`):** `supabase` (lazy service-role client, 30s timeout fetch, needs Node 22); `llm/` (typed `LLMProvider` registry — providers register only when their key exists: **Claude** default `claude-opus-4-8` w/ server web-search tool, **OpenAI** default `gpt-5`, **Grok** default `grok-4` w/ x.ai Agent Tools web+X search; all wrapped in `withTiming`+`withLogging`); `prompts/` (`assemblePrompt` — fetches the active `ai_prompts` row, interpolates `{{tokens}}`, throws on missing vars); `structured/` (JSON-schema-in-prompt + balanced-JSON extraction + zod parse, 2 retries feeding the validation error back; **credit/quota errors fail fast, never retried**; `debugFixtures.ts` = a schema-valid dummy per prompt key, build-enforced by test); `writes/` (the Admin Write API core); `resend/` (§16); `slack.ts` + `email.ts` (scaffolding/stub — all real email is Resend's job).

**`WRITE_TABLE_POLICY` — the only tables admin writes can touch:**

| Table | Actions |
|---|---|
| `topics` | insert, update, delete |
| `nomination_catalysts` | insert, upsert, update, delete |
| `podcast_nomination_metadata` | upsert, update (cols: `why_this_matters, sources, custom_title, page_config`) |
| `podcast_embedded_media` | insert, update, delete |
| `nomination_updates` | insert, update, delete |
| `podcasts` | update (allowlisted columns), **merge** (shallow JSONB patch of `page_config` — safe because one save bundles all page_config ops into ONE sequential job) |

**Config keys:** `RUN_MODE`, `PORT` (8080), `WORKER_API_KEY`*, `QUEUE_CONCURRENCY` (2), `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`, `SLACK_WEBHOOK_URL`, `RESEND_API_KEY`, `DEBUG_RESEND_SYNC` (writes only when exactly `"true"`), `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GROK_API_KEY`, `GROK_BASE_URL`, `LLM_REQUEST_TIMEOUT_MS` (720s), `SUPABASE_REQUEST_TIMEOUT_MS` (30s).

**Deployment:** one DigitalOcean droplet, **two PM2 apps** — prod `ops-runner` :8080 tracks `main` → prod Supabase; staging `ops-runner-staging` :8081 tracks `develop` → staging Supabase (never share a DB: the boot reaper would cross-fail the other env's jobs). Secrets live in an `env` file *above* each clone; apply with `pm2 restart <app> --update-env`. The droplet holds a whole-repo clone with `node_modules → ops-runner/node_modules` symlinked, because `src/shared.ts` re-exports repo-root contract files that `import "zod"`. Full runbook: `deploy.md`.

### 9.2 The app ↔ ops-runner boundary

Exactly one module calls ops-runner: `services/opsRunner/client.ts` (server-only by convention; `OPS_RUNNER_URL` + `WORKER_API_KEY` never reach the browser). Surface: `submitGeneration`, `submitWrite`, `getJob`, `submitSupporterEvent` — each with a 20s abort ceiling. `runInBackground(promise)` = Vercel `waitUntil` when available, rejections always swallowed + logged — **side effects never block or fail a user action** (a platform rule).

**Shared contract files** (imported verbatim by both codebases): `schemas/seeding/*`, `schemas/admin-ops/*`, `constants/ai_prompt_registry.ts` (+ `constants/providers.ts`, `aiModels.ts`, `resend/*`). They may import **only zod v3**. ops-runner imports them, and the app's services and `db/`, through the `@/` alias (`ops-runner/tsconfig.json`; see `deploy.md`). The prompt registry currently defines **12 PromptKeys**: 5 nomination sections (`why_this_matters`, `topics_questions`, `embedded_media`, `updates`, `catalysts`) + 7 podcast sections (`description`, `categories`, `host_and_socials`, `similar_podcasts`, `clips_highlights`, `deep_dives`, `topics_questions`), each declaring `outputSchema` + `declaredVars`.

### 9.3 worker — the episode AI pipeline

Self-contained poller (`worker/`, deps only supabase-js + tsx, Node ≥22, Railway config in `worker/railway.json`). Loop: boot-reap jobs stuck `running` >30min → atomically claim from `episode_jobs` via the `claim_episode_job` RPC → dispatch → complete/fail (retry until `attempts ≥ 3`). One live job per (episode, type) enforced by a partial unique index.

| Job type | What it does | Writes |
|---|---|---|
| `transcript` | Waterfall: publisher RSS `<podcast:transcript>` first (parsed by MIME) → **Deepgram nova-3** ASR fallback (downloads the audio itself — CDNs 403 Deepgram's fetcher). Then inline speaker-ID; auto-enqueues `breakdown`. | `episode_transcript_segments`, `episodes.transcript_status` |
| `breakdown` | Map-reduce over ≤25k-char chunks → best 3–5 takeaways, ≤12 chapters, "episode in 30 seconds" summary. Auto-enqueues `factcheck`. | `episode_takeaways`, `episode_chapters`, `episodes.ai_summary` |
| `factcheck` | Extracts check-worthy claims → 4–8 most significant with verdicts `verified / context / disputed` + explanation + optional https source. **From model knowledge, no web search** — UI carries a disclaimer. | `episode_claims` |
| `speakers` | One LLM call over metadata + first 10–20min of transcript maps diarization labels ("Speaker 0") → real names (validated, junk-name regex), rewrites segments in place. | `episode_transcript_segments.speaker` |

**LLM client:** provider-switchable `llmJson()` — **DeepSeek primary** (`deepseek-chat`, JSON mode) when keyed, **Grok-4 fallback**, error if neither. **Jobs get enqueued by:** feed sync (`services/episodes/catalog.ts`, podcasts with `episode_auto_process=true`), the partner API's `POST /api/v2/partner/episodes/process` and the hub's breakdown request (the fan-facing `POST /api/v2/episodes/[id]/generate` is retired), or manual SQL. **Deploy caveat:** code + runbook are Railway-ready, but team state records the service was never actually deployed as of 2026-07 — verify in the Railway dashboard before assuming episodes process automatically.

### 9.4 What the pipeline powers — the episode page

**In plain terms:** on an episode page a listener can play the audio on a waveform, read an AI summary, skim chapters and takeaways, read a speaker-labeled transcript, see automatic fact-checks, *ask the episode questions*, rate it (half-stars), leave timestamped comments with replies/likes/reports, share a "moment" card, and save it to a watchlist.

| Feature | Component | Data / API |
|---|---|---|
| Waveform player | `EpisodeWaveformPlayer` (one hidden `<audio>` registered in `EpisodePlayerProvider` — chapters/transcript/comments all seek it; `?t=` deep-link) | `episodes.audio_url` |
| AI summary hero | `EpisodeHero` (`ai_summary` primary, RSS description fallback) | SSR |
| Takeaways + chapters | `EpisodeBreakdownSections` (timestamps seek player) | `episode_takeaways`, `episode_chapters` |
| Fact-checks | `EpisodeFactChecksSection` — Verified / Needs context / Disputed chips + "Fact checked automatically" attribution | `episode_claims` |
| Transcript | `EpisodeTranscriptSection` (paginated, real speaker names) | `GET /api/v2/episodes/[id]/transcript` |
| Ask the episode | `AskEpisodeSection` (lazy) | `POST /api/v2/episodes/[id]/ask` — authed, 10/min rate limit, DeepSeek answer + citations |
| Ratings & reviews | `RateThisEpisode`, `EpisodeReviewsSection` — 0.5–5 in half-star steps | `GET/POST /api/v2/episodes/[id]/rating` |
| Timestamped comments | `EpisodeCommentsSection` — replies, likes, report dialog | `/api/v2/episodes/[id]/comments`, `…/comments/[commentId]/like`, `…/report` |
| Share a moment | `MomentPopover` → via `useShare`; the server draws the moment card (registry `episode.moment`) | `shareImageAction` (Server Action) |
| Watchlist / favorites | `EpisodeSaveButton` + `useEpisodeSaves` (optimistic) | `/api/v2/episodes/[id]/saves`, `/api/v2/episodes/my-watchlist` |
| Follow-up campaigns | `EpisodeFollowUpsSection` — nominate this guest again | SSR |
| Kick off processing | fan-facing button | `POST /api/v2/episodes/[id]/generate` (inserts a transcript job) |

### 9.5 Supabase Edge Functions (22, Deno)

Fire on DB changes or invocation; the notification/side-effect layer:

| Function(s) | Fires on | Action |
|---|---|---|
| `auth-send-email` | Auth email hook (retiring) | Replaced 2026-10-30 by `services/auth` (`emails.ts`); kept deployed until the Send Email hook is switched off (deploy.md) |
| `nomination-signatures-slack-notifier` / `-email-sender` | New vote | Slack post; confirmation email + share URL + **milestone tweets** |
| `nomination-milestone-email-sender` / `-inapp-fanout` | Signature milestones | Milestone emails; in-app `notifications` rows (deduped) |
| `nomination-media-email-sender` / `-slack-notifier` | Nomination media submissions | Email / Slack (incl. status changes) |
| `podcast-moments-*`, `kol-moments-*` | Moments tables | Email / Slack |
| `podcast-nomination-votes-notifier` | Legacy votes table | Slack + email + milestone tweets (legacy path) |
| `signatures-*`, `campaign-signatures-email-sender`, `petitions-*-trigger` | Petition signatures | Emails/Slack (one has a **hardcoded webhook URL** — see §20) |
| `share-reminder-email-sender`, `email-sender`, `deep-login-email-sender` | Queues/profile events | Reminder emails; generic batch sender; welcome email (uncalled since 2026-10-30: `services/auth` sends it) |
| `image-generator-caller` | Invoked | Proxies to the Go share-image service (per-env base URLs) |
| `x-profile-fetcher` | Invoked | Scrapes X profiles via Apify, normalizes hi-res avatars |

### 9.6 External integrations — master table

| Service | Used for | Wired at | Called by |
|---|---|---|---|
| **Supabase** | DB, auth, storage, realtime, edge functions | `services/backendAuthService.ts`, `db/client.ts` (ops-runner through `@/db`), `worker/src/supabase.ts` | all runtimes |
| **Stripe** | Boost/pledge PaymentIntents; webhook finalizes pledges | `legacy/to-port/api/v2/podcasts/[id]/pledge.ts`, `app/api/v2/stripe/webhook/route.ts`, `services/pledges` | Next app |
| **Mux** | Fan video pitches (upload + processing status) | `legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/videos/*` | Next app |
| **PostHog** | Analytics + feature flags + admin metrics | `utils/analytics.ts`, `constants/analyticsEvents.ts` | Next app (browser); server reads for metrics |
| **OpenAI** | Topic classification (`gpt-5-nano`), recommendations, web-people search; ops-runner provider (`gpt-5`) | `utils/topicClassifier.ts`, `services/ai.ts`, ops-runner | app, ops-runner, 1 edge fn |
| **Anthropic Claude** | Seeding generation default (`claude-opus-4-8` + web search) | ops-runner `llm/providers/claude.ts` | ops-runner |
| **xAI Grok** | ops-runner provider (`grok-4`, web+X search); worker fallback | ops-runner, `worker/src/jobs/llm.ts` | ops-runner, worker |
| **DeepSeek** | Worker primary LLM; ask-the-episode Q&A | `worker/src/jobs/llm.ts`, `lib/llm/deepseek.ts` | worker, app |
| **Deepgram** | Episode ASR (nova-3, diarization) | `worker/src/transcripts/deepgram.ts` | worker |
| **Resend** | ALL email + contacts/segments/events | ops-runner `services/resend/*`, registry `constants/resend/`, edge functions | ops-runner, edge fns |
| **Elasticsearch** | Podcast/speaker search + signature reranking | `services/search` (`elasticsearch.ts`, `client.ts`); sync in `scripts/search-sync/` | Next app |
| **Apify** | X profile scraping (guest onboarding, self-heal) | `services/apify.ts`, edge `x-profile-fetcher` | app, edge fn |
| **Slack** | Ops notifications (incoming webhooks) | Edge functions (live); `lib/slack.ts` + ops-runner `slack.ts` are **unused scaffolding** | edge fns |
| **Twitter/X API** | OAuth login; milestone tweets | Supabase auth provider; edge functions | app, edge fns |
| **Go image service** | Screenshots `/og` → share images, cached in Storage | `pages/api/v2/share-image/*`, edge `image-generator-caller` | app, edge fn |
| **iframely** | Link-preview metadata | `components/RedirectLinkWarning.tsx` (key hardcoded — §20) | browser |
| **Dynamic (wallet), 0xSplits** | **Removed / docs-only** — no code references on develop; web3 pages are tombstones | — | none |
| **Airtable, Linear, Google Drive, Attio, Slack bot, PostHog API** | Campaign-ops provisioning | `feature/campaign-ops` branch only (§21) | ops-runner (branch) |

---

## 10. AI & LLM usage map

**In plain terms:** the platform uses AI in four distinct lanes, each with a deliberately chosen model: expensive high-quality drafting for admins, cheap bulk processing for episodes, fast interactive Q&A for listeners, and tiny classification calls. Costs are protected by debug fixtures (staging never burns credits by default) and fail-fast on quota errors.

| Lane | Model(s) | Where | Notes |
|---|---|---|---|
| Admin content seeding | **Claude Opus 4.8** default (+ web search); GPT-5, Grok-4 selectable per prompt | ops-runner `/ai/generate`, prompts from the `ai_prompts` table | Structured output validated against zod schemas; 2 retries; debug fixtures in non-prod |
| Episode pipeline | **DeepSeek chat** primary, Grok-4 fallback; **Deepgram nova-3** for ASR | `worker/` | JSON-mode map-reduce over transcript chunks |
| Ask-the-episode | **DeepSeek chat** (temp 0.3, ≤700 tokens, 45s timeout) | `legacy/app-router/api/v2/episodes/[id]/ask` | Retrieval over transcript segments + citations |
| Topic classification & search | **gpt-5-nano** (statement vs question, regex fallback); OpenAI for web-people search + wiki enrichment | `utils/topicClassifier.ts`, `services/webPeopleSearch/` | Tiny, per-submission calls |

Prompt text itself is **data, not code**: templates live in the `ai_prompts` DB table (edited via the admin Prompts UI, §11.5); the code-side registry (`constants/ai_prompt_registry.ts`) pins each key's output schema + allowed variables so a prompt edit can't break parsing.

---

## 11. Admin tooling & AI content seeding

**In plain terms:** the admin side is where the dLogos team curates content — and it's heavily AI-assisted. An admin clicks "Seed with AI" on a page, a model drafts the section, the admin reviews and edits, then saves. The write happens through a policy-checked queue on the worker server, so nothing the browser sends is trusted for what gets written or who it's attributed to.

### 11.1 Access model

You're an admin if your login email ends in `@dlogos.xyz` (`isDLogosEmail`, `utils/utils.ts` — plus a hardcoded backdoor email, a known cleanup item). There is no roles table; the same email check is repeated at every layer. `profiles.is_admin` exists but is used for authz in only one place (pledge routes). Client: `useIsAdmin`, `AdminProtectedPage`, and the admin pencil (`AdminEditButton`, parameterized by `context: podcast|nomination|speaker`). Server: `requireAdmin` (§7) re-checks and hands the route a service-role client.

### 11.2 The admin dashboard (`/admin`, 14 tabs)

`legacy/to-port/admin/index.tsx` (wrapped in `AdminProtectedPage`), default tab **Metrics**:

| Tab | Does |
|---|---|
| **Metrics** | PostHog-backed dashboard (`/api/v2/metrics`); event vocabulary in `metricEvents.ts`. Backing APIs lack server auth (§20). |
| **Podcasts / Profiles / Nominations** | Manual create, bulk voter/fan import (CSV/tweet, Apify), embed/deep-dive management, moderation queues. |
| **Petitions / Pledges / Tweets** | Legacy `campaigns` CRUD; pledge queue/verify/disburse/refund; milestone-tweet automation. |
| **Seeding** | The coverage tracker (`SeedingTrackerSection` → `get_admin_seeding_overview` RPC) — which sections are seeded per page, with deep links (`?admin_seed=<key>`) that auto-open the seed modal. |
| **AI** | Why-this-matters config + generator, legacy nomination seeding launcher. |
| **Blog** | Full CMS (`BlogPostEditor`, category/tag managers). Body HTML validated against `lib/blog/htmlAllowlist.ts` (`validateBlogHtml`) — a strict tag/class allowlist that doubles as design-system enforcement; `BLOG_AUTHORING_PROMPT` is the canonical LLM authoring prompt. |
| **Share Cards / Graphics / Sponsors / Emails** | Share-card template CRUD (carries a **false** "DEPRECATED" banner — actively used), infographic generation, nomination sponsors, read-only Resend send log. |

### 11.3 The AI seeding pipeline (end to end)

This is the centerpiece — document it well enough that a new engineer can add a section (§11.5).

```mermaid
flowchart LR
    A[Admin clicks Seed with AI] --> B[SeedingModal: Configure → Generate → Review]
    B -->|useSeedRunner| C["POST /api/v2/admin/seed"]
    C -->|guardrails: app_configs| D[services/opsRunner]
    D --> E["ops-runner POST /ai/generate"]
    E -->|debug?| F1[schema-valid fixture, 5-30s]
    E -->|real| F2[assemblePrompt from ai_prompts → LLM → zod-validated JSON]
    F2 --> G[Review UI: edit rows]
    G -->|deriveOpsQueue diff| H["POST /api/v2/admin/manage"]
    H --> I["ops-runner POST /admin/write"]
    I -->|WRITE_TABLE_POLICY| J[(DB)]
```

**Generate leg:** the unified **`SeedingModal`** (`components/admin/seeding/`: Configure → Generate → Review, state in `useSeedingFlow`) → `hooks/queries/useSeedRunner` (over `useBatchJobs`) → `POST /api/v2/admin/seed` (`requireAdmin`, 600 req/min for polling, `no-store`). The route checks **guardrails** (`services/appConfig` `getSeedingGuardrails` reads `app_configs`: `environment`, `admin_management_disabled`, `ops_runner_seeding_debug` — **fails safe to production**; non-prod defaults to debug fixtures = zero LLM cost), forwards the identifying context (ops-runner hydrates the variables, `campaigns/seeding/hydrateVariables.ts`), and calls ops-runner. ops-runner's `assemblePrompt` fetches the active `ai_prompts` row, interpolates `{{tokens}}`, calls the LLM, and forces the answer into the prompt key's zod `outputSchema` (2 retries; credit errors fail fast).

**Review & save leg:** admin edits drafts; on save `deriveOpsQueue(originals, drafts)` produces a `{inserts, updates, deletes}` diff → `hooks/queries/useSectionSaves` → `POST /api/v2/admin/manage` → attribution stamped **server-side** (`PostAsDlogos` toggle chooses brand vs admin identity) → ops-runner `/admin/write` → validated against **`WRITE_TABLE_POLICY`** (the write firewall — only 6 tables, specific actions, `.strict()` schemas) → DB. All `page_config`-writing sections bundle into **one** job so concurrent merges into `podcasts.page_config` can't race.

### 11.4 Registries (single source of truth)

- **`constants/ai_prompt_registry.ts`** — the 12 `PromptKey`s (5 nomination + 7 podcast) with `outputSchema` + `declaredVars`.
- **`constants/seedSectionRegistry.ts`** — `SEED_SECTIONS`: each section's `{promptKey, table, action, scope, buildWriteOps}` — the bridge from AI output to policy-checked writes.
- **`constants/seedTools.ts`** — tool registry (`web_search`, `x_search` per provider).
- **`schemas/seeding/*`** (generation output) + **`schemas/admin-ops/*`** (`.strict()` DB write contracts) — zod-only, shared with ops-runner.
- **ManageSection registries** (`components/admin/sections/registry/{nomination,podcast}/`) — client capability slots (`ai`/`manage`/`save`/`review`); a build-enforced test (`saveGateCoverage.test.ts`) fails if any section lacks `review.rowSchema`.

### 11.5 Adding a new seeding section (11-step checklist, all files verified)

1. Output zod schema → `schemas/seeding/<section>.ts` (+ index export).
2. Prompt registry entry → `constants/ai_prompt_registry.ts` (`PromptKey` + `{outputSchema, declaredVars}`).
3. Migration inserting the active `ai_prompts` row ({{tokens}} = declaredVars); run `migrations:check-order`.
4. Hydration resolver → `ops-runner/src/campaigns/seeding/hydrateVariables.ts`.
5. Write schema → `schemas/admin-ops/<table>.ts` (`.strict()`, columns match `buildWriteOps`).
6. Worker policy → `WRITE_TABLE_POLICY` entry in `ops-runner/src/services/writes/policy.ts` + test.
7. Row formatter → `constants/seedSectionRegistry.ts` (`SeedSection`).
8. Client adapter → `components/admin/sections/sectionAdapters.ts`.
9. Registry membership → `NOMINATION_SECTIONS`/`PODCAST_SECTIONS` with a review component.
10. Debug fixture → `ops-runner/src/services/structured/debugFixtures.ts` (**build-enforced** by `debugFixtures.test.ts`).
11. Admin tracker → `components/admin/seedingTracker/sections.ts` + a flag in the `get_admin_seeding_overview` RPC (drop-and-recreate migration).

### 11.6 Prompt management & the page-config section engine

- **Prompts are data:** the text lives in `ai_prompts` (edited via the admin Prompts UI inside the seeding modal); code knows only the key, required variables, and output shape. `GET|PUT /api/v2/admin/ai-prompts/[key]` — **PUT is an upsert** (edit the active row, or create it if the key was never seeded). No versioning.
- **Page layout is data too:** every guest page is assembled from `NOMINATION_SECTION_MANIFEST` (16 sections, `lib/nomination/sections.ts`) merged with per-page `podcast_nomination_metadata.page_config` overrides (visibility/order/titles). The renderer splices newer sections into old configs automatically. **Hidden sections render for nobody, admins included** (sole exception: sponsor in `?promo=1` mode). Editing surfaces: "Customize Layout", `EditableSectionHeading` (inline title override), `PasteFromClaudeModal` (paste a model's JSON, no generation).

### 11.7 Known inconsistencies (verified)

- **Why-this-matters** `/generate` writes **directly with no review** (unlike every other flow), and runs OpenAI *inside* the Next route rather than ops-runner.
- **No seed locking** — concurrent seeds of the same page can interleave (insert-only sections like `embedded_media` duplicate on re-seed).
- **Fake DEPRECATED banners** on `ShareCardGalleryPage`, `SocialFeedModal`, `SeedPageModal`, `seedNomination/reviews/*` — all actively used; verify call sites before deleting.
- **Two seeding stacks coexist** (unified `/seed`+`/manage`+ops-runner vs legacy `/seed-nomination/*`+`/seed-page/*`) — extend the unified one. (The seeding playbook's "Seeding modal rollout" — "wired to one entry point" — is now stale — the podcast surface uses it too.)



---

## 12. Payments — Stripe, pledges & boosts

**In plain terms:** there are two separate money products, both Stripe, both USD-only, and **neither pays the podcaster or guest directly.** A **boost** is an immediate chip-in that funds ads to promote a campaign. A **pledge** is conditional charitable backing toward getting a guest booked — split into a "send now" portion (charged immediately, to a nonprofit the fan picks) and a "send later" portion (charged only if the episode actually happens within 90 days). Money to nonprofits moves manually, outside the app.

### 12.1 The two products

**Boost** (`nomination_boosts`): fan pays $1–$1,000 via **Stripe Checkout** to fund promotion ("100% funds paid ads… no platform fees"). Immediate, no conditional leg, no refund path in-product. Anonymous boosting allowed. Status: `pending → paid | failed | expired | refunded`.

**Pledge** (`podcast_pledges`): conditional backing split by one of four presets (`100/0`, `20/80` default, `50/50`, `0/100`):
- **Send now** — charged immediately to a verified 501(c)(3) the fan picks (mirrored from every.org). Committed regardless of outcome.
- **Send later** — *not charged*; Stripe saves the payment method with recorded consent. Charged **only if an admin verifies the episode released within 90 days**. If it never ships, a daily cron sweeps the leg to `expired` and the card is simply never charged.
- 5% fee (min $0.50), apportioned pro-rata. Two-axis status: `status` (pending→confirmed) × `conditional_status` (active→scheduled_for_charge→charged).
- **Rollout:** per-podcast opt-in (`page_config.pledge_enabled`) AND the `/pledges` dashboard is hostname-gated to localhost/testnet — a soft launch, off in production.

### 12.2 Data model

- `podcast_pledges` (**service-role only**) + satellites `podcast_pledge_transactions` (charge/refund ledger), `podcast_pledge_events` (append-only audit, webhook-deduped), `verified_organizations` (every.org-sourced recipients), `organization_suggestions`.
- `nomination_boosts` — `amount_cents` (CHECK 100–100000), `stripe_checkout_session_id` UNIQUE, `status`, profile/email attribution.

### 12.3 Stripe integration

Server `stripe@18`, client `@stripe/react-stripe-js`. Pinned API version in `lib/pledging/stripe.ts`. Keys: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. Test vs live = which keys the env carries. Intent types: PaymentIntent (send-now, `setup_future_usage: off_session` when a later leg exists), SetupIntent (0/100), off-session PaymentIntent with Stripe idempotency keys (later charge/retry), Checkout Session (boost). Every intent carries metadata (`type`, `pledge_id`/`boost_id`, `flow_phase`) so the webhook can route it.

**The webhook** `POST /api/v2/stripe/webhook` (`bodyParser: false`, signature-verified) is the **primary finalizer** for both products. Handles `payment_intent.succeeded`/`payment_failed`, `setup_intent.succeeded`, `setup_intent.setup_failed`, `refund.created`/`refund.updated`/`refund.failed` (P4 — these REPLACED `charge.refunded`, and the Stripe endpoint's `enabled_events` must be updated or they are dark; see `deploy.md`), `payment_method.automatically_updated`, `checkout.session.completed` (boosts flip pending→paid, then fire the Resend `campaign.boosted` event), `checkout.session.expired`. Idempotency: transactions upserted by intent id, events deduped by a unique index on `stripe_event_id`, boost transitions guarded by `status='pending'`.

### 12.4 Happy-path pledge flow

```mermaid
sequenceDiagram
    actor Fan
    participant UI as PhaseOnePledgeFlow (Stripe Elements)
    participant API as POST /podcasts/[id]/pledge
    participant Stripe
    participant WH as Stripe webhook
    participant DB as podcast_pledges + ledger
    Fan->>UI: $25, 20/80 split, pick NAMI, consent
    UI->>API: prepare (zod-validated)
    API->>Stripe: PaymentIntent ($5 send-now, off_session)
    API->>DB: pending draft (consent snapshot, expires +90d)
    UI->>Stripe: confirmPayment
    par Webhook (primary finalizer)
        Stripe->>WH: payment_intent.succeeded
        WH->>DB: confirmed × active; ledger + org totals
    and In-flow poll (fallback)
        UI->>API: GET /pledge-status ×12 (reconcile from Stripe if pending)
    end
    Note over DB: admin verifies episode → scheduled_for_charge → admin charges → webhook → charged<br/>admin ACHs NAMI (net of 5%), marks disbursed w/ bank ref<br/>OR 90-day cron expires the later leg — card never charged
```

### 12.5 Lifecycle code & user surfaces

`services/pledges` owns all DB ops (then `lib/pledging/service.ts`): `finalizePledgeStatus`, `confirmEpisodeForNomination` (P4 — an admin attests the episode happened, which STAGES active pledges to `scheduled_for_charge`; it replaced `verifyReleaseForNomination`, which is deleted), `chargeLaterPledge` (admin clicks — **not automated**, and gated on the fail-closed `pledge_charging_enabled` switch), `markSendNow/LaterDisbursed` (records a bank reference; money moves externally). **`reconcilePendingPledgeIfNeeded`** is the *only* non-webhook finalizer — it runs inside the `/pledge-status` poll, called by the 12×1.2s status poll after `confirmPayment`. **There is no cron reconciliation for stuck pending pledges** (only the expiry sweeper) — a missed webhook leaves a charged-but-unrecorded pledge (§20). Surfaces: the pledge step in the post-vote share flow (`StepPledge` → `PhaseOnePledgeFlow`), `/pledges` dashboard, the boost card on guest pages (`NominationBoostCard` → hosted Checkout), and the admin Pledges tab (release/disbursement/refund queues).

### 12.6 On-chain remnants & analytics

Crypto pledging is **not live** — no 0xSplits or wallet SDK deps; the only "crypto" is Stripe's own stablecoin payment method. 0xSplits/Dynamic survive as a legacy notification and dead web3 pages. **Pledge and boost actions fire no dedicated PostHog events** (a tracked gap) — indirect signals only: the post-boost share carries `boost_amount_cents` through `useShare`, and boost-paid fires the Resend `campaign.boosted` supporter event.



---

## 13. Search

**In plain terms:** typing in the search bar queries Elasticsearch (a fast dedicated search engine) for podcasts and speakers, then re-orders results so shows with real dLogos activity beat random same-named podcasts. If someone isn't in our database at all, an AI-powered "From the web" search finds them on the open internet and creates a profile on the spot.

### 13.1 Search service (`services/search`)

- **One entry point, two engines.** `services/search` `searchPodcasts` / `searchSpeakers` / `searchNominations(db, input)` ask Elasticsearch first and fall back to a Drizzle read when it fails or finds nothing: the exact name or handle, any case, which an index serves (`nameIs`, `lower(name) =`, `x_handle in (...)`); never `%q%`, which read all 2.8M podcasts on every failed or empty search until 2026-10-29; `indexPodcast` / `indexSpeaker` / `indexPerson` are write effects. The client is `getSearchClient()` (`client.ts`: one per instance, loaded on first use, null in demo mode); the signature rerank reads `discovery.rankPodcasts`.
- **Indexes** are alias-based (`ELASTICSEARCH_PODCASTS_ALIAS` → `podcasts_active`, `..._SPEAKERS_ALIAS` → `speakers_active`) so reindexes are zero-downtime alias swaps. Hosted on Elastic Cloud (`ELASTICSEARCH_NODE` + API key).
- **`searchPodcasts`** — a bool `should` ladder (exact name boost 1000 → autocomplete → analyzed → fuzzy → search_text → categories → description) **plus two `rank_feature` clauses** (popularity, episode count). Then **signature-count reranking**: a 5-min-cached map of `nomination_signatures` counts per podcast runs an `msearch` and boosts podcasts with real votes (`compositeScore = _score × (1 + log(1+sigs)/8)`) — this is why searching "all in" surfaces the famous one.
- **`searchSpeakers`** — `@`-prefixed queries search handles only; plain queries search names + a low-boost `rank_feature` on follower count (so global celebrities don't swallow loose matches).
- **Known bug (`minimum_should_match`, g18):** in the *main* podcast query, rank_feature clauses sit in the same `should` as text clauses with `minimum_should_match: 1`, so on some ES versions every popular podcast "matches" (symptom: unrelated results). The fix is applied only in the sig-query branch on develop; **BLD-2301 restructures the main query but is not yet merged** (draft PR #1937).

### 13.2 Index population & self-heal

`scripts/search-sync/run.mjs` (modes full/incremental/smart/validate, alias swaps, timestamps in `app_configs`) — run manually or by cron, **not CI**, and paused by `app_configs.search_sync_mode` (`on` / `incremental` / `off`, seeded `off`; deploy.md, "The search sync's switch"). Additionally the app self-heals: newly-created podcasts and web-created speaker profiles (`search.indexPerson`, an `after()` effect of the mint) get indexed on the spot. **Drift gotcha:** an orphaned ES speaker doc (no backing `profiles` row) still surfaces in search but 404s on its profile page — and because `profiles/search` short-circuits on ES hits, the DB/Apify self-heal never runs for it.

### 13.3 Search UI & web-people

`legacy/pages-router/components/SearchOverlay.tsx` (cmd-K overlay: parallel podcast/profile/nomination search + `recentSearches`); the engage guest picker (`TestVotePicker`) uses the same endpoints. **Web-people search** ("From the web") lets a user find someone we don't know: `GET /api/v2/search/web-people` (feature-gated by `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED`, `maxDuration 60`, daily cap) calls an LLM with a web-search tool (Anthropic Haiku default, or OpenAI), enriches with Wikipedia images, and caches in the `web_people_searches` table. `POST /api/v2/profiles/from-web-search` then creates a `profile_type='reserved'` row (deduped by handle → wikidata id → fuzzy match) the user can immediately nominate. Analytics: `web_people_search_v1:performed` and `:nominee_created` (registry-keyed, chokepoint-fired).



---

## 14. SEO, sharing & OG images

**In plain terms:** every public page carries machine-readable metadata so Google, X, and AI assistants (ChatGPT, Claude) understand and rank it. When someone shares a dLogos link, the preview card is a custom-rendered image. And there is exactly one way to share anything — one hook that does the sharing *and* records it, so share numbers are trustworthy.

### 14.1 SEO subsystem

- **Base head:** `components/SEOHead.tsx` (title, description, canonical, Twitter/OG tags, robots; brand-aware) on all public pages. **Rich structured data (JSON-LD):** `components/GuestSEOHead.tsx` (a 5-entity schema.org `@graph` — WebPage, Person, VoteAction with live vote count, PodcastSeries, ItemList — the reference for LLM-search optimization), plus per-page episode/podcast/blog schemas. **All JSON-LD goes through `escapeForScriptTag`** (`lib/seo/JsonLdScript.tsx`) to prevent `</script>` breakout; builders live in `lib/seo/jsonld.ts`.
- **Canonical URLs & the 308 redirect:** guest pages are canonical on `profiles.slug`; legacy handle URLs 308-redirect to the slug URL. Root profile short URLs (`/paul-graham-ec5b6f`) rewrite to `/profiles/:username`.
- **Robots/noindex:** `public/robots.txt` allows AI crawlers (GPTBot, ChatGPT-User, anthropic-ai, Claude-Web) and advertises `/api/llms-full.txt`. Noindexed: `/og`, `/metrics`, blog drafts, petition pages, prototypes.
- **Sitemaps:** `sitemap.xml` index + 6 sub-sitemaps (static, podcasts, guests, speakers, blog, episodes) — all under `pages/api/`, rewritten from `/{name}.xml`. (Quirks: index `lastmod` is always request-time; `sitemap-episodes` can emit epoch-1970 `lastmod` on null `updated_at` — the old "Invalid Date" claim is stale.)
- **LLM index:** `/api/llms-full.txt` — a per-request markdown index of podcasts + speakers + blog posts, the deliberate answer-engine-optimization (AEO) surface. `public/llms.txt` is the short static companion.
- **Rendering for SEO:** guest pages SSR (the star surface), profiles ISR(300), podcast detail SSR with edge cache, episodes SSR with JSON-LD.
- **Stale docs to ignore:** `docs/archive/legacy/APP_SEO.md` (Mar 2026), `docs/archive/legacy/SEO_IMPLEMENTATION.md` (Sept 2025) — both predate `lib/seo/` and the slug-canonical URLs.

### 14.2 Images (MUST FOLLOW)

`next/image` takes every https host (`remotePatterns`), so a stored image URL goes in through `imageUrlOr(url, fallback)` / `renderableImage(url, kind)` (`lib/images/renderable.ts`). The image proxy is retired (2026-10-14; its route 404s): old rows that still hold a proxied URL are unwrapped on read by `unwrapProxiedImage` (docs/playbooks/page.md §9).

### 14.3 OG / share images

When someone pastes a link into X/WhatsApp, the preview image is custom-rendered: `legacy/pages-router/pages/og.tsx` (a bare, noindexed 1200×630 template page) is navigated to and screenshotted by an **external Go service** (headless Chrome). `legacy/pages-router/api/v2/share-image/generate` orchestrates it (Storage cache HEAD → Go service → cache in the `seo-images` bucket); `/prewarm` fetches with a bot UA so the crawler gets a warm cache; `resolveOgImageUrl` HEAD-checks candidates so a crawler is never handed a 404 for a not-yet-generated image. **The older `components/admin/shareCards/*` toolchain carries "DEPRECATED" banners but is actively used** (admin share-cards tab) — `lib/share-templates/` is the live layer.

### 14.4 The sharing chokepoint — `hooks/useShare.ts`

There is **one** way to share: `useShare({target, surface, url})` → `share(platform)`. It performs the share (X/FB/WhatsApp/Telegram/native/copy/…12 platforms) **and** fires the canonical `share_v1:*` event **and** (for guest targets) persists a `nomination_shares` row — together, so a share can't happen untracked. A `ShareTarget` union (`podcast`/`guest`/`profile`/`content`) picks the right event automatically. An **ESLint guard** (`no-restricted-syntax`) flags hand-rolled `navigator.share` outside the hook. 31 modern surfaces use it; the remaining violations are legacy petition/campaign components firing the parallel `campaign_v1:*`/`petition_v1:*` events. (Known gap: no spam guard — frantic tapping writes a row per tap.)



---

## 15. Analytics (PostHog)

**In plain terms:** every user action fires a named event to PostHog (our analytics tool). A helper automatically attaches who did it and silently drops events from staff accounts, so dashboards reflect real users.

- **`captureEvent(name, props?)`** (`utils/analytics.ts`) auto-enriches every event with `user_id/user_email/user_x_handle/user_username` and **suppresses events from `@dlogos.xyz` accounts** — don't re-implement that per call site. (Privacy note: enrichment attaches PII to *every* event, including public actions — a known consideration.) PostHog loads lazily in `_app.tsx` (`autocapture: true`, project 136456).
- **Naming:** `<feature>_v<major>:<event_snake_case>`. Event keys live in **`constants/analyticsEvents.ts`** (`ANALYTICS_EVENTS`) — the canonical registry (currently 11 keys: `share` ×4, `episode` ×4, `engage.quickVoteCreated`, `webPeopleSearch` ×2). **Coverage reality:** ~125 `captureEvent` call sites, but only 7 use the registry — 114 still pass inline literals (`petition_v1`, `campaign_v1`, `podcast_v1`, …). Migration is opportunistic: when you touch a `captureEvent` whose name isn't yet in the registry, add the key.
- **The index:** `docs/analytics-events.md` is the canonical human-facing event index (grouped by feature set). Register new/changed events there **in the same change**. If it belongs on the admin metrics dashboard, add it to `components/admin/metrics/metricEvents.ts` too.
- **Chokepoint doctrine (MUST FOLLOW):** capture at a single chokepoint an action *can't* be performed without, so coverage is structural. **Fully centralized:** sharing (`useShare`), episode saves + web-people search (their TanStack hooks). **Vote** is near-chokepoint (`engage_quick_vote:created` in `postNominationSignature.ts`, though legacy per-CTA captures remain). **Comment/boost/pledge** are still per-call-site (migration tracked in tech-debt).
- **Feature flags:** PostHog flags (`prototype-features`, `petition-features`) are consulted **only on the `dlogos.xyz` hostname** — dev/staging/preview force-enable everything. Prototypes are additionally excludable from prod builds via the `.preview.tsx` convention.



---

## 16. Notifications & email

**In plain terms:** when you sign a campaign or it hits a vote milestone, dLogos tells you three ways — an in-app bell/inbox, an email, and (for the team) a Slack ping. The in-app system was rebuilt; the old dropdown is dead code.

- **In-app (v2, the only live path):** the `NotificationBell` in `TopNavbar` (deep-authed users only) links to `/notifications` (`hooks/useNotifications`: SWR + a Supabase **realtime channel** `notifications:{userId}`, debounced). Rows come from the `notifications` table via `/api/v2/notifications`. **Extend v2, never v1** — the legacy `components/Notifications.tsx` dropdown is now a fully dead orphan (zero importers; `/api/v1/notifications` no longer exists), so the old g3/g9 gotchas are stale.
- **What generates rows:** the `nomination_signatures` trigger inserts a `NOMINATION_SIGNED` row for the signer, and on a milestone threshold fires the `nomination-milestone-inapp-fanout` edge function to notify **all** signers (chunked, deduped).
- **Email = Resend.** The go-forward system: app code calls `services/opsRunner.submitSupporterEvent({eventKey, payload, sourceId})` (fire-and-forget) → ops-runner's serial `resend-supporter-event` job → `recordSupporterEvent` updates the contact, sets segment memberships, and fires the event. Registry is `constants/resend/` (7 events: vote/boost/share/comment/question/topic/newsletter). Gated by `DEBUG_RESEND_SYNC` in the droplet env (default off). *Note: the per-signature email edge function was unwired from the trigger in 2026-06 — Resend owns campaign email now.* Legacy Deno edge functions still send auth/OTP, milestone, moment, and petition emails directly.
- **Slack:** DB triggers → edge functions post to incoming webhooks (one — `signatures-slack-notifier` — has a **hardcoded webhook URL in source**, §20). The centralized `lib/slack.ts` + `constants/slackChannels.ts` layer is **scaffolding with no production callers** (g2). (ops-runner's separate `src/services/slack/` is for campaign-ops, not app notifications.)



---

## 17. Prototypes

**In plain terms:** prototypes are throwaway-quality demo pages the team uses to explore product directions (new page designs, debate formats, swipe decks) without shipping them to real users. Two mechanisms keep them out of production: a filename convention that strips them from the production build entirely, and a feature flag that hides the rest on dlogos.xyz.

**The two gates:**
1. **`.preview.tsx` extension** — `next.config.js` drops the `preview.tsx` page extension when `VERCEL_ENV === "production"`, so these routes *don't exist* on dlogos.xyz (they do build locally and on preview deploys). Promoting one = renaming the file.
2. **PostHog `prototype-features` flag** — checked client-side, but **only enforced when `hostname === "dlogos.xyz"`**; everywhere else prototypes are default-visible. Only 5 pages actually check it (`/prototypes` gallery, `podcast-detail`, `pledge-builder`, `topics`, `speaker-profile`) — the other non-`.preview` prototypes are publicly loadable on prod by direct URL.

**Component libraries** live in the root `prototypes/` directory (`debate/`, `episode/`, `signal/`, `sponsored-nomination/`, `v3-dwarkesh/`, `v3-explore/`, `zeitgeist/` — not routable) and `components/prototypes/`; the routable pages are in `legacy/to-port/prototypes/`.

**Gallery:** `/prototypes` lists them all (plus three external Vercel/Netlify demos). Known quirk: it links `/prototypes/zeitgeist-topics`, which only exists as `.preview.tsx` → 404 in production even when the gallery is visible.

| Route | Demos | Gate | Data |
|---|---|---|---|
| `/prototypes/v3/dwarkesh` | V3 podcast page concept (zeitgeist bio, leaderboard, episode DNA) | none | mock |
| `/prototypes/v3/explore` | V3 explore surface concept | none | mock |
| `/prototypes/v3/podcast-v3-1` | Podcast page v3.1 iteration | none | mock |
| `/prototypes/signal` | X-thread → demand-signal leaderboard | none | mock |
| `/prototypes/dialogue-shaper` | 4-step vote→ask→pledge→champion flow (1,577 lines) | none | mock |
| `/prototypes/ds-simple` | Simplified dialogue-shaper (4,111 lines) — **uses real APIs**, progress in `ds-simple-progress` localStorage | none | **real** |
| `/prototypes/fan-home-dashboard` | Personalized fan home | none | mixed |
| `/prototypes/topics` | Daily zeitgeist topics | flag | mock |
| `/prototypes/explore-nominations` | Explore grid concept | none | mock |
| `/prototypes/landing` | Alternate landing | none | mock |
| `/prototypes/organizations`, `/organization-detail` | Organizations directory + detail | none | mock |
| `/prototypes/podcast-detail` | Podcast creator dashboard (1,917 lines) | flag | mock |
| `/prototypes/speaker-profile` | Speaker profile concept | flag | mock |
| `/prototypes/pledge-builder` | Pledge construction flow | flag | mock |
| `/prototypes/episode.preview` | AI-native episode page | `.preview` | mock |
| `/prototypes/debate.preview`, `/debate-2.preview` | Debate format w/ stake-a-side money (pairs with a preview-only Stripe checkout API route) | `.preview` | mock |
| `/prototypes/saylor-on-rogan.preview` | Sponsored-nomination page (sponsor bar, backers wall) | `.preview` | mock |
| `/prototypes/zeitgeist-topics.preview` (+ `[topicId]`) | Zeitgeist topics; "generate" button calls **real** `/api/v2/topics/generate-urgent` (OpenAI + web search) | `.preview` | mixed |

Historical note: one prototype already graduated — `legacy/to-port/prototypes/fan-home-dashboard.tsx` is imported directly by `legacy/pages-router/pages/index.tsx` as the signed-in `FanHomeView`.

---

## 18. Testing & quality

**In plain terms:** there are three independent test suites (website, ops-runner, worker) plus SQL-level database tests. There is **no browser end-to-end suite** — quality relies on unit/integration tests, a few clever "registry gate" tests that fail the build when a convention is violated, and Storybook for visual review. Coverage is honest-but-thin on the app side; the backend services are tested much more densely.

### 18.1 The three Jest projects

| Package | Config | Env | Test files | Character |
|---|---|---|---|---|
| App root | `jest.config.js` (next/jest, jsdom, `jest.setup.js`) | jsdom | **240** | API-route tests (node-mocks-http, 37 files), component/hook tests (`@testing-library/react`, 78 files), service/util/schema tests |
| `ops-runner/` | own (ts-jest, node) | node | **42** | queue, HTTP routes (supertest), LLM providers, write policy per table, Resend client/segments/events, config |
| `worker/` | own (ts-jest, node, env stub setup) | node | **10** | chunking, deepgram, factcheck grounding, llm, RSS parse, speakerId, summary, takeaways, transcript |

Run each from inside its own directory (`npm test`); they are separate npm projects.

### 18.2 App suite state on develop (honest posture)

- `testPathIgnorePatterns` does **not** yet exclude `worker/` or `.claude/` — a bare `npm test` from the main checkout scans both (phantom failures). Fixed on the un-merged PR #1935 branch.
- `coverageThreshold: global 70%` is still configured but aspirational (actual collected coverage ≈10%; scoped to `components/**`, `hooks/**`, `pages/api/**`) — and **no CI runs the app suite on develop at all** (§19.2). PR #1935 removes the phantom threshold and adds the CI gate.
- ~20 real pre-existing test failures exist on develop; all were fixed test-scoped on the PR branch (suite there: 241 suites / 1,272 tests green).
- There is no `typecheck` npm script on develop — use `npx tsc --noEmit` (script added by PR #1935). Note: `worker/` is not excluded from the app tsconfig on develop, so a bare typecheck also checks 27 worker files.

### 18.3 Build-enforced gate suites (conventions as tests)

- `components/admin/sections/registry/__tests__/saveGateCoverage.test.ts` — every admin manage-section must declare `review.rowSchema` (save-gating is structural).
- `ops-runner/src/__tests__/debugFixtures.test.ts` — every AI prompt key must have a schema-valid debug fixture (non-prod seeding depends on it).
- `ops-runner/src/__tests__/resendRegistry.test.ts` — validates the Resend registry; runs in CI on `constants/**` changes.

### 18.4 Database tests (pgTAP)

`npm run test:db` → `scripts/run-pgtap.sh` (needs local `supabase start`; counts `not ok` lines itself because psql exits 0 on failed assertions). **15 `.test.sql` files**: signature behavior, 4 *characterization* tests locking legacy RPC behavior during the votes migration, and 10 *identity* tests asserting the profiles-consolidation invariants (profile-keyed RPCs, x_handle shape, `reserved_profiles` dropped, slug rules). **Not run in CI** — local/manual only.

### 18.5 E2E & visual

- **No Playwright/Cypress suite.** Playwright exists as a dependency only for `scripts/aeo-audit/` — a headless crawl asserting SEO/AEO expectations (word counts, H1s, JSON-LD presence) per route; runnable manually (`npm run aeo:audit`) or via the disabled-by-default workflow.
- **Storybook** (`npm run storybook`, :6006, `@storybook/nextjs` v9): **76 co-located story files**, a11y + themes + autodocs addons. Role = design-system documentation & visual QA; not in CI.
- Supabase edge functions have no tests.

---

## 19. CI/CD, environments & deployment

**In plain terms:** merging code triggers all deploys automatically — the website to Vercel, database migrations to Supabase, backend to the droplet. The safety checks on pull requests are currently thin: migration ordering and backend tests are gated; **the website itself has no CI gate yet** (that's the in-flight PR #1935). Staging mirrors production end to end (own database, own backend), and local `.env.local` points at staging so a dev machine can't hurt prod by accident.

### 19.1 GitHub Actions inventory (9 workflows on develop; details in `CI.md`)

| Workflow | Trigger | Purpose |
|---|---|---|
| `check-migrations.yml` | PR → develop/main | **Gate:** fails if a new migration timestamp sorts before either branch head (out-of-order migrations apply silently — this is the protection) |
| `ci-ops-runner.yml` | PR → develop/main (paths: `ops-runner/**`, `schemas/**`, `constants/**`) | **Gate:** ops-runner typecheck + tests (symlinks root node_modules so shared contract files resolve zod) |
| `staging-health-gate.yml` | PR → main | **Gate:** curls staging ops-runner `/health` — prod promotion blocked if staging is down |
| `deploy-supabase-to-staging.yaml` / `-production.yaml` | push develop / main | `supabase db push --include-all` + deploy changed edge functions + set function secrets |
| `deploy-ops-runner.yml` / `-staging.yml` | push main / develop | SSH → droplet `deploy.sh` (fetch, reset, npm ci, pm2 restart, health check; prod also best-effort runs the Resend bootstrap) |
| `aeo-audit.yml` | manual only | Playwright SEO crawl, non-blocking |
| `claude.yml` | `@claude` mentions | Claude Code action on issues/PRs |

**Not on develop yet:** `ci-app.yml` (typecheck+lint+test+build gate for the Next app) and `lighthouse.yml` (warn-only Lighthouse on previews) — both arrive with PR #1935. Until it merges, a PR touching only `pages/`/`components/` is gated by nothing but migration order. Also: the "Supabase Preview" PR check comes from the Supabase GitHub integration (per-PR preview databases), not a workflow file.

### 19.2 Deployment topology

| Target | Prod | Staging | Notes |
|---|---|---|---|
| Next app | Vercel → **dlogos.xyz** (main) | **testnet.dlogos.xyz** (develop) | Also serves podcastshaper.com (middleware). "Prod looks stale" is usually the domain alias lagging → `vercel promote` |
| Supabase | project `dicjduxihmitmrniptqe` | project `nlwezarmekvpiyifvudk` | **Never changed by hand** — migrations only via merge; PRs get preview branches. 286 migrations, 22 edge functions (deployed selectively by git-diff) |
| ops-runner | droplet PM2 `ops-runner` :8080 (main) | `ops-runner-staging` :8081 (develop) | Two apps, one droplet; env files above the clones; plaintext HTTP + API key (known weakness, §20) |
| worker | Railway (main) | Railway (develop) | Isolated-monorepo mode (root dir `worker`); **actual deployment unverified** (§9.3) |
| Go OG image service | external (not in this repo) | — | App + edge fn call it via `IMAGE_GENERATOR_BASE_URL` |
| Elasticsearch | Elastic Cloud | (env-prefixed aliases) | Synced manually via `npm run search:sync` |

**Release flow:** feature PRs → `develop`; releases = PR `develop` → `main` merged with a **regular merge (never squash)**; merging fans out all prod deploys automatically. Back-ports use regular merges too.

### 19.3 The four "which environment am I in" mechanisms (know which one your feature uses)

| Mechanism | Governs |
|---|---|
| `hostname === "dlogos.xyz"` | PostHog feature flags enforce only in prod; default-on everywhere else |
| `VERCEL_ENV === "production"` | `.preview.tsx` prototype stripping |
| `app_configs.environment` DB row (`production`/`testnet`/`development`; **absent ⇒ production**, read failure ⇒ production) | Seeding guardrails: non-prod defaults to debug fixtures + admin-management on |
| `NODE_ENV` | Dev conveniences (PWA off in dev, etc.) |

### 19.4 Environment variables (names only)

- **Required to boot the app:** just `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (everything else warns/degrades). Full annotated template: `.env.local.example`.
- **Client (`NEXT_PUBLIC_*`):** site URLs, Stripe publishable key, PostHog key/host, web-people-search flag, Slack webhook trio (feedback/media/start-petition), Meta pixel, testnet banner flag.
- **Server, by integration:** Supabase service role + JWT secret + `DLOGOS_USER_COOKIE_SECRET`; Stripe secret + webhook secret; Elasticsearch node/key/aliases; AI keys (OpenAI, Anthropic, Grok, DeepSeek) + `WEB_PEOPLE_SEARCH_DAILY_CAP`; Mux; Resend; PostHog server-read keys; `OPS_RUNNER_URL` + `WORKER_API_KEY`; `FORCE_PASSWORD_PROTECTION`; image-generator base/key; Apify/X/Taddy/Podchaser ingestion keys; `PRODUCT_API_KEY` (server-to-server).
- **Local convention:** `.env.local` points at **staging** Supabase — a dev machine's service key can never touch prod data.

### 19.5 Dev workflow quick reference

`npm run dev` (app) · `npm run storybook` · `npx tsc --noEmit` (typecheck) · `npm test` (scoped — see §18.2 caveat) · `npm run test:db` (pgTAP, needs `supabase start`) · `npm run migrations:check-order` (before any migration PR) · `npm run search:sync` (ES) · `cd ops-runner && npm start|test|run typecheck` · `cd worker && npm start|test`. Node 22 everywhere (CI-pinned; app has no engines field). No pre-commit hooks — CI and review are the gates.

---

## 20. Known risks & tech debt (summary)

**In plain terms:** things a new engineer should know are broken, fragile, or owed — stated at the level of "what area, what kind of problem," without exploit specifics. The running detail lives in `docs/tech-debt.md` and the team's internal tracker; treat this as the map, not the manual.

### 20.1 Security posture (areas to harden — no specifics here)

- **Public wrappers on write/sensitive endpoints:** the blog *write* endpoints and image-upload sit on the public wrapper while writing with a service-role client; the metrics endpoints (`/v1/metrics`, `/v2/metrics`) have no server-side admin check (client-side only); a couple of AI-calling routes (`/topics/generate-urgent`, `/recommendations`) and `/image-proxy` have no wrapper. These are the "picked the wrong middleware" class — the fix is `requireAdmin`/auth on the write branches, keeping GET public. **Blog write auth is an actively-tracked fix.**
- **Secrets in source:** a hardcoded site password, a hardcoded admin-password page, a hardcoded Slack webhook URL (in an edge function), a hardcoded iframely key, and a backdoor email in `isDLogosEmail`. All should rotate + move to env.
- **Fragmented admin authz:** three parallel mechanisms (`requireAdmin`, manual `isDLogosEmail`, `profiles.is_admin`) — consolidate onto `requireAdmin`. The `@dlogos.xyz` string compare is duplicated across API/RPC/UI.
- **Webhook without signature verification:** the Mux webhook (TODO in source).
- **ops-runner transport** is plaintext HTTP gated only by an API key (droplet firewall constraint).

### 20.2 Correctness & durability

- **Pledge/boost finalization depends on the webhook.** A missed Stripe webhook leaves a charged-but-unrecorded pledge/boost (no cron reconciliation, only the in-flow status poll). §12.
- **Engage phantom votes:** the deferred-auth stash isn't cleared on modal close, so a later unrelated sign-in can post a stray vote; expired `pendingNominationSign` intents silently drop a vote.
- **No seed locking:** concurrent AI seeds of the same page can duplicate insert-only sections.
- **Rate limiting is per-serverless-instance** (in-memory Map), not global — any "rate limited" guarantee is per-warm-container.
- **Search `minimum_should_match` bug** (unrelated podcasts in results) — fix pending in PR #1937.
- **SWR staleness:** some hooks keep previous data after logout ("Voted" lingers); several older mutation hooks forgot rollback.
- **`nomination_shares` has no spam guard** (a row per tap).

### 20.3 Structural debt

- **Parallel generations everywhere** (see §2.4) — the ongoing cost of the platform's evolution; every area has a legacy and a canonical implementation. Extend the canonical one.
- **Hand-written `interfaces/` vs generated DB types**, **SWR vs TanStack**, **two API response conventions**, **section-key triplication** (page_config vs manage vs tracker ids) — all consolidation candidates in `docs/tech-debt.md`.
- **Fake DEPRECATED banners** on actively-used admin components — verify call sites before deleting anything so labeled.



---

## 21. In-flight work (as of July 2026)

**In plain terms:** a snapshot of what's being built right now, so you don't mistake a half-landed feature for the finished state. These are on branches/PRs, not fully on `develop`.

- **Frontend v2 refactor — Phase 0 (PR #1935).** Adds the missing app CI gate (`ci-app.yml`: typecheck + lint + test + build), warn-only Lighthouse, and stricter lint/tsconfig (exhaustive-deps as error, type-aware rules at warn, `noUnusedLocals`). Until it merges, **app code has no CI gate** — only migration order and ops-runner tests are checked. Blocked on an org-wide GitHub Actions billing issue. The master plan (`docs/archive/superpowers/plans/2026-07-02-frontend-v2-refactor-master.md`) sequences later phases: a typed `apiFetch` + toast chokepoint, killing SWR, a session store, a shadcn refresh, and god-component splits.
- **Search fix (PR #1937).** Restructures the `searchPodcasts` main query to fix the `minimum_should_match` bug (§13.1).
- **Campaign Ops program.** Auto-provisioning a campaign "war room" (Linear project + Google Drive folders + Slack channel/canvas + Attio list + PostHog dashboard) when an admin activates an Airtable row. The 6 integration services + a thin `campaign-activate` job exist on `feature/campaign-ops` — **none merged to develop.** The Airtable button → `POST /campaigns/activate` → durable job currently just fetches the row and logs it; wiring the 6 services is the remaining work.
- **General-purpose (X-less) nominations.** PRs 1–3 (X-less guest pages, engage identity, web-people search bridge) are largely landed; the profiles-consolidation and slug-first URLs are done. Architecture: `docs/features/nominations-discovery/architecture.md`.
- **Episode pipeline.** Code is Railway-ready but the `worker/` service's actual deployment is unverified (§9.3) — confirm episodes process automatically before assuming they do.
- **Pledging GA.** Built and testnet-gated; production rollout is pending (§12.1).
- **Host Studio** (approved spec) — a `/studio` portal + `podcast_members` claim model for podcasters; not yet built.
- **A large develop→main release is overdue** — ~124 commits sit on `develop` ahead of `main` (episode features, web-people search, general-purpose nominations, worker/AI pipeline).



---

## 22. Glossary (plain-English decoder)

| Term you'll see | What it actually means |
|---|---|
| **Nomination / campaign / signature / vote** | The same core object at different eras. A **vote = a row in `nomination_signatures`** (keyed by `nominee_profile_id`). UI says "vote", DB says "signature". |
| **Petition** | The *previous* generation of nominations. The "Petition" admin UI reads/writes a table literally named `campaigns`. Hidden from nav, noindexed, direct-URL only. |
| **Nominee / speaker / KOL / reserved profile** | A public figure. Lives in `profiles` with `profile_type='reserved'` until someone claims it. "KOL" = key opinion leader = speaker. |
| **Shallow vs deep login** | Shallow = name + email (vote/comment). Deep = real account (create/edit). |
| **Boost vs pledge** | Boost = immediate ad-spend chip-in. Pledge = conditional charitable backing (send-now + send-later legs). |
| **Engage modal** | The global pop-up that handles vote/comment/pitch/share flows (`EngageProvider`). The canonical way to nominate — replaced the `/podcasts/nominate` wizard. |
| **Seeding** | AI-drafting page content for admins to review and publish. |
| **page_config** | JSON on a page's metadata row controlling which sections show, in what order, with what titles. |
| **ops-runner** | The always-on backend server (droplet) that runs admin writes, AI generation, and email sync. |
| **worker** | The separate service (Railway) that turns episodes into transcripts + AI breakdowns. |
| **The envelope** | The standard API response shape `{success, data, message, error}`. |
| **Chokepoint** | A single place an action must pass through, so tracking/behavior is guaranteed (e.g. `useShare`, `captureEvent`, `imageUrlOr`). |
| **Shared contract files** | Zod schemas (`schemas/seeding/*`, `schemas/admin-ops/*`) + registries imported *verbatim* by both the app and ops-runner. |
| **v1 / v2 / v3** | Generations of a page or API. v3 is the current podcast page; v2 is the API version; v1 is deprecated. |
| **testnet** | Staging (`testnet.dlogos.xyz`, its own Supabase DB). |
| **podcastshaper** | A second brand served by the same app; its homepage is the nomination wizard. |

---

## 23. Where to go next (the docs map)

This guide is the whole-system map. For deeper, per-feature detail, and for the rules you must follow:

- **`CLAUDE.md`** (repo root) — the working rules, routing to the playbooks (`docs/README.md`) that hold the SOPs (envelope, analytics chokepoints, migration ordering, images, shared contracts, architecture-doc discipline). **Rules win over this guide.**
- **`docs/README.md`** — the index of per-feature deep-dives: `seeding.md`, `admin-ops-modal.md`, `analytics-event-tracking.md`, `resend-contact-sync.md`, `nominations-discovery.md`, `episodes.md`. Read the matching one before changing that feature.
- **`docs/tech-debt.md`** — the running debt log (what's owed, with the detail this guide summarizes in §20).
- **`docs/analytics-events.md`** — the canonical event index (§15).
- **`deploy.md`** — the full deployment/environment runbook (§19).
- **`CI.md`** — the GitHub Actions workflows, secrets, and path filters (§19).
- **`docs/archive/superpowers/specs/*` and `plans/*`** — design specs and implementation plans for in-flight and completed features (retired once a feature ships).

**Keep this guide honest:** when you materially change the system, update the matching section here in the same spirit the architecture docs are kept — the code is the source of truth, and a guide that drifts from it is worse than none.

---

_Generated from a parallel deep-research pass over the `develop` branch (9 subagents: routes, APIs, database, frontend, backend services, admin/seeding, payments, SEO/analytics/search, testing/CI). Every claim was verified against code; where the code and older docs disagreed, the code won._


