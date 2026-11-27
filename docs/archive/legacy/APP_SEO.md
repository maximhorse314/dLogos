# dLogos SEO/AEO Audit Report

> **Date**: 2026-03-26
> **Scope**: Nomination Page, Speaker Inner Page, Podcast Inner Page
> **Focus**: Rendering strategy, crawlability, indexability, structured data, strengths, weaknesses, opportunities

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Global SEO Infrastructure](#global-seo-infrastructure)
3. [Page 1: Nomination Page](#page-1-nomination-page)
4. [Page 2: Speakers Page](#page-2-speakers-page)
5. [Page 3: Podcast Inner Page](#page-3-podcast-inner-page)
6. [Cross-Page Comparison Matrix](#cross-page-comparison-matrix)
7. [AEO (Answer Engine Optimization) Analysis](#aeo-answer-engine-optimization-analysis)
8. [Sitemap & Crawl Architecture](#sitemap--crawl-architecture)
9. [Priority Recommendations](#priority-recommendations)

---

## Executive Summary

| Dimension | Nomination Page | Speakers Page | Podcast Inner Page |
|-----------|:-:|:-:|:-:|
| Rendering | ISR (60s) | ISG + ISR (3600s) | SSR (300s cache) |
| Meta Tags | Excellent | Good | Good (V2) / Partial (V3) |
| JSON-LD Structured Data | Excellent | None | Good |
| Canonical URL | Server-generated | Static config | Server-generated |
| OG Image | Dynamic SEO image | Static fallback | Dynamic per podcast |
| Keywords | Dynamic + topic-enriched | Static config | Dynamic (V2) / None (V3) |
| Sitemap Coverage | Yes (top 1000) | No (speakers page itself only) | Yes (all podcasts) |
| Content Available to Crawlers | Full (SSG HTML) | Minimal (shell only) | Full (SSR HTML) |

**Overall**: The Nomination Page is the SEO star of the app. The Speakers Page is the weakest link. The Podcast Inner Page is solid but has a V3 variant regression.

---

## Global SEO Infrastructure

### `_document.tsx` - Base HTML Shell

**What it provides:**
- `<Html lang="en">` - correct language attribute
- `og:site_name`, `og:type`, `og:locale`, `twitter:site`, `twitter:card` as global fallbacks
- `<meta name="fragment" content="!">` - AJAX crawling hint (deprecated but harmless)
- Google Fonts preconnect + stylesheet links (Playfair Display, DM Sans)
- Local font preloads (Author Regular/Medium/Bold via `.woff2`)
- Vercel Analytics component

**Issues:**
- Theme color conflict: `_document.tsx` sets `#8B5CF6`, `SEOHead` sets `#000000`, Nomination Page sets `#8b5cf6`. Only one wins per page.
- Stripe script loads on every page (even non-payment pages) - minor performance cost.

### `_app.tsx` - App Wrapper

**What it provides:**
- Viewport meta tag
- Duplicate font preloads (Author Regular/Medium/Bold loaded again - already in `_document.tsx`)

**Issue:** Font preloads appear in both `_document.tsx` and `_app.tsx`, causing duplicate `<link rel="preload">` tags in the HTML. Browsers handle this gracefully but it bloats the `<head>`.

### `SEOHead` Component (`components/SEOHead.tsx`)

Reusable component providing:
- `<title>`, `<meta name="description">`, `<meta name="keywords">`
- `<link rel="canonical">`
- `<meta name="robots" content="index,follow">`
- Full OG tags: `og:type`, `og:site_name`, `og:url`, `og:title`, `og:description`, `og:image`
- Full Twitter tags: `twitter:card`, `twitter:url`, `twitter:creator`, `twitter:title`, `twitter:description`, `twitter:image`
- PWA tags: `application-name`, `apple-mobile-web-app-capable`, manifest, favicons, splash screens

All tags use `key` attributes, so page-level overrides work correctly via Next.js Head deduplication.

### `lib/seo.ts` - Page SEO Config

Centralized SEO config for static pages (home, podcasts, speakers, faq, podcasters, about, learn pages). Each entry defines `title`, `description`, `canonical`, `url`, `keywords`, `image`.

### `robots.txt`

```
User-agent: *
Allow: /
Disallow: /api/
Disallow: /_next/
Disallow: /admin/

# AI crawlers explicitly allowed
User-agent: GPTBot, ChatGPT-User, CCBot, anthropic-ai, Claude-Web
Allow: /
Crawl-delay: 0

Sitemap: https://dlogos.xyz/sitemap.xml
```

**Strengths:** Explicitly welcomes AI crawlers (GPTBot, ChatGPT-User, Claude-Web, anthropic-ai). Blocks API/internal routes. Sitemap declared.

**Issues:**
- `robots.txt` references `https://dlogos.xyz/sitemap.xml` but the domain in some code references `dlogos.org`. Ensure consistency.
- The `Allow: /podcasts/` and `Allow: /profiles/` directives after the global `Allow: /` are redundant (already allowed by wildcard).

### `next.config.js` Highlights

- `poweredByHeader: false` - good (hides `X-Powered-By: Next.js`)
- `compress: true` - gzip enabled
- `staticPageGenerationTimeout: 120` - generous for ISG builds
- Domain redirect: `app.dlogos.xyz` -> `dlogos.xyz` (301)
- Campaign redirect: `/campaigns/:slug` -> `/petitions/:slug` (301)
- Profile rewrite: `/:username` -> `/profiles/:username` (transparent)
- Sitemap rewrites: `/sitemap.xml` -> `/api/sitemap.xml` etc.
- Cache headers set for image proxy (30 days) and profile pages (1 hour + 24h stale)

---

## Page 1: Nomination Page

**Route:** `/podcasts/[slug]/guests/[xHandle]`
**File:** `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

### Rendering Strategy: ISR (Incremental Static Regeneration)

| Aspect | Detail |
|--------|--------|
| `getStaticPaths` | Pre-generates top 500 nominations at build time |
| `fallback` | `true` - non-prebuilt pages generate on first request, show loading skeleton |
| `getStaticProps` | Fetches all data server-side, returns full props |
| `revalidate` | **60 seconds** - pages regenerate in background every minute |
| Error revalidate | **60 seconds** - errors also retry quickly |

**What this means for crawlers:**
- Top 500 pages: Instant HTML response with full content baked in. Google/Bing/AI crawlers see complete content immediately.
- Long-tail pages: First request triggers generation (crawler may see skeleton). Subsequent requests get cached HTML.
- Content freshness: Vote counts, topics, questions update within 60 seconds.

### Data Fetched at Build/Regeneration Time

1. **Podcast** - name, slug, description, image, seo_image_url, updated_at
2. **Nomination** - nominee profile, votes array with voter info
3. **Signature count** - from `nomination_signatures` table
4. **Embedded media** - approved media + links for this nomination
5. **Nomination metadata** - `why_this_matters`, `hook`, `sources`
6. **Top 5 topics** (statements) - with vote counts, for SEO meta tags and structured data
7. **Top 5 questions** - with vote counts, for SEO meta tags and structured data
8. **Other nominees** - top 10 other guests on this podcast (for related nominations)
9. **Emerging podcasts** - top 15 by Spotify rank (for cross-linking)

### Meta Tags (What Google Sees)

Rendered by `GuestPageSEOHead` (inline component):

| Tag | Value | Source |
|-----|-------|--------|
| `<title>` | `Get {DisplayName} on {PodcastName} \| dLogos` | Server-generated |
| `meta description` | `Vote to get {Name} on {Podcast}! Join {N} supporters...` + podcast description snippet | Server-generated |
| `meta keywords` | `{Name}, {Podcast}, {Podcast} podcast, {Name} {Podcast}, vote {Name}, ...` + topic titles + question titles | Dynamic, enriched with UGC |
| `link canonical` | `https://dlogos.xyz/podcasts/{slug}/guests/{xHandle}` | Server-generated |
| `meta robots` | `index, follow, max-image-preview:large` | Hardcoded |
| `og:type` | `article` | Hardcoded |
| `og:image` | Custom nomination SEO image (verified via HEAD request), falls back to nominee avatar | Dynamic |
| `og:image:width/height` | `1200x630` | Hardcoded |
| `og:image:alt` | `Vote for {Name} on {Podcast}` | Dynamic |
| `og:image:type` | `image/jpeg` | Hardcoded |
| `og:site_name` | `dLogos` | Hardcoded |
| `twitter:card` | `summary_large_image` | Hardcoded |
| `twitter:creator` | `@{nominee_handle}` or `@dLogosxyz` | Dynamic |
| `article:section` | `Podcast Guest Voting` | Hardcoded |
| `article:modified_time` | Latest timestamp across podcast, nomination, topics, media | Computed |
| `article:tag` | Top 5 topic titles + top 5 question titles | From UGC data |
| `al:ios:url`, `al:android:url`, `al:web:url` | canonical URL | App links |
| `theme-color` | `#8b5cf6` | Hardcoded |

### JSON-LD Structured Data (What Search Engines & LLMs Parse)

Rendered by `GuestSEOHead` component (`components/GuestSEOHead.tsx`). Uses `@graph` array with **5 entities**:

#### 1. `WebPage`
```json
{
  "@type": "WebPage",
  "name": "Vote for {Name} on {Podcast} | dLogos",
  "description": "Join {N} people voting for {Name}...",
  "url": "canonical URL",
  "image": "SEO image URL",
  "dateModified": "latest timestamp",
  "mainEntity": { "@id": "#person" },
  "breadcrumb": {
    "itemListElement": [
      { "name": "Podcasts", "item": "/podcasts" },
      { "name": "{Podcast}", "item": "/podcasts/{slug}" },
      { "name": "{Name}" }
    ]
  },
  "speakable": {
    "cssSelector": ["h1", ".hero-section", ".why-this-matters"]
  }
}
```

#### 2. `Person` (the nominee)
```json
{
  "@type": "Person",
  "name": "{DisplayName}",
  "image": "nominee image URL",
  "description": "bio or generated description",
  "sameAs": ["https://x.com/{handle}"],
  "knowsAbout": ["topic1", "topic2", "question1", ...]
}
```

#### 3. `VoteAction`
```json
{
  "@type": "VoteAction",
  "name": "Vote for {Name} on {Podcast}",
  "description": "Cast your vote... {N} people have voted.",
  "object": { "@id": "#person" },
  "target": {
    "urlTemplate": "canonical URL",
    "actionPlatform": ["DesktopWebPlatform", "MobileWebPlatform"]
  },
  "result": {
    "interactionType": "VoteAction",
    "userInteractionCount": N
  }
}
```

#### 4. `PodcastSeries`
```json
{
  "@type": "PodcastSeries",
  "name": "{Podcast}",
  "description": "cleaned podcast description",
  "image": "podcast image",
  "url": "/podcasts/{slug}"
}
```

#### 5. `ItemList` (Discussion Topics + Questions)
```json
{
  "@type": "ItemList",
  "name": "Discussion topics for {Name} on {Podcast}",
  "numberOfItems": N,
  "itemListElement": [
    { "@type": "ListItem", "name": "topic title", "description": "..." }
  ]
}
```

### Strengths

1. **Best-in-class ISR**: 60-second revalidation ensures content freshness without sacrificing performance. Top 500 pages pre-built for instant crawl.
2. **Rich structured data**: 5-entity `@graph` covers WebPage, Person, VoteAction, PodcastSeries, and ItemList - well above average.
3. **Speakable specification**: Targets `h1`, `.hero-section`, `.why-this-matters` - optimized for voice search / featured snippets.
4. **Breadcrumb markup**: Proper 3-level hierarchy for search result display.
5. **Dynamic keywords enriched with UGC**: Topic and question titles from community are injected into `meta keywords` and `article:tag` - creates a long-tail keyword surface that grows with user engagement.
6. **`article:modified_time`**: Computed from the latest timestamp across all data sources - signals freshness to Google.
7. **`max-image-preview:large`**: Explicitly allows Google to show large image previews in search results.
8. **Dynamic OG image**: Custom SEO images verified via HEAD request at build time, with intelligent fallback chain.
9. **Full data pre-rendered**: Vote counts, topics, questions, why-this-matters, supporters - all in the initial HTML.

### Weaknesses

1. **`fallback: true` exposes skeleton to first-visit crawlers**: If a long-tail page hasn't been generated yet, the first visitor (potentially Googlebot) sees a loading skeleton, not content. `fallback: "blocking"` would be safer for SEO - it would make Googlebot wait for the page to generate before receiving a response.
2. **No `Cache-Control` header set in `getStaticProps`**: Unlike the Podcast page which sets `s-maxage=300`, the ISR Nomination page relies entirely on Next.js default ISR behavior. No explicit CDN cache headers.
3. **Duplicate SEO Head components**: `GuestPageSEOHead` (inline in the page file) handles meta tags, while `GuestSEOHead` (imported component) handles JSON-LD. This split means:
   - Two separate `<Head>` blocks rendered
   - Risk of title/description divergence between meta tags and structured data
   - The inline `GuestPageSEOHead` duplicates logic that could use the shared `SEOHead` component
4. **Missing `og:site_name` in V3**: The inline `GuestPageSEOHead` does set `og:site_name`, but doesn't use `key` attributes on all tags, risking duplication with `_document.tsx` defaults.
5. **No `hreflang` tags**: If the platform serves international audiences, missing hreflang could cause issues.
6. **SEO image HEAD check at build time**: This adds latency to every ISR regeneration and can fail silently. A pre-computed/cached approach would be more robust.
7. **`Person.knowsAbout`** uses topic titles which may include user-submitted low-quality content that could dilute the schema quality.

### Opportunities

1. **Switch `fallback: true` to `fallback: "blocking"`** - ensures crawlers always see full content on first visit.
2. **Add FAQ structured data**: Many nomination pages have user questions. Adding `FAQPage` schema with top questions would enable FAQ rich results in Google.
3. **Add `HowTo` or `Guide` schema** for the voting process - could trigger how-to rich results.
4. **Add `dateCreated`** to the WebPage schema using the first vote timestamp.
5. **Add podcast host `Person` entity** to the structured data graph for cross-entity richness.
6. **Add `review` or `endorsement` markup** from supporter comments.
7. **Consolidate SEO components**: Merge `GuestPageSEOHead` and `GuestSEOHead` into a single component.
8. **Add internal linking signals**: The related nominations and emerging podcasts sections create good internal link equity, but they load client-side for non-prebuilt pages.

---

## Page 2: Speakers Page

**Route:** `/speakers`
**File:** `pages/speakers/index.tsx`

### Rendering Strategy: ISG (Initial Static Generation) + ISR

| Aspect | Detail |
|--------|--------|
| `getStaticProps` | Fetches spotlight profile data at build time |
| `revalidate` | **3600 seconds** (1 hour), 300 seconds on error |
| No `getStaticPaths` | Single page, not dynamic |

**What this means for crawlers:**
- Page HTML is generated at build time with only the spotlight profile data.
- All speaker data (trending, hottest nominees, all speakers grid, "speakers you may like") is fetched **client-side** via SWR hooks.
- **Crawlers see an empty shell** with headings but no actual speaker data in the initial HTML.

### Data Fetched Server-Side (in HTML)

1. **Spotlight profile** only - a single hardcoded profile (`zohrankmamdani`) fetched via `loadProfileWithActivity`

### Data Fetched Client-Side Only (INVISIBLE to crawlers)

1. **Trending speakers** - `useKOLs("votes_count")` - fetched via client-side API call
2. **All speakers grid** - `useKOLs("popularity")` - fetched via client-side API call
3. **Hottest nominees this week** - `useHottestNominees({ limit: 3, days: 7 })` - client-side API call
4. **Selected KOL data** - `useKOLByHandle()` - client-side on search interaction
5. **KOL favorites** - `useKOLFavorite()` - client-side per-card

### Meta Tags

Uses `SEOHead` with static config from `lib/seo.ts`:

| Tag | Value |
|-----|-------|
| `<title>` | `Speakers Fans Want on Podcasts \| dLogos` |
| `meta description` | `Discover speakers and public figures with real listener demand across podcasts...` |
| `link canonical` | `https://dlogos.xyz/speakers` |
| `meta keywords` | `podcast speakers, vote for podcast guests, speaker nominations, podcast demand signals, audience-driven podcasting` |
| `og:image` | `https://dlogos.xyz/logo_meta.jpg` (generic logo) |
| `meta robots` | `index,follow` |

### JSON-LD Structured Data

**None.** The Speakers page has zero structured data.

### What Google Actually Indexes

When Googlebot crawls `/speakers`, it receives HTML containing:
- The `<head>` with meta tags (good)
- An `<h1>` with "Discover Speakers" (good)
- A subtitle paragraph (good)
- Section headings: "Trending Speakers", "Hottest Nominees This Week", "Speaker Spotlight", "Search All Speakers", "Speakers You May Like" (good)
- The spotlight profile card (the only real content from SSR)
- **Empty grids with loading skeletons or nothing** for all dynamic sections
- A CTA section "Don't see your favorite speaker?" (static text, good)

**Google effectively sees a page with headings but almost no speaker content.**

### Strengths

1. **Clean meta tags**: Title, description, and keywords are well-crafted for search intent.
2. **Canonical URL properly set** via centralized config.
3. **Good heading hierarchy**: h1 -> section headers create clear document outline.
4. **CTA sections are static HTML**: "Don't see your favorite speaker?" and "Want to nominate someone?" sections render server-side with internal links.
5. **ISR with 1-hour revalidation** is appropriate for a listing page.

### Weaknesses

1. **CRITICAL: All speaker data is client-side rendered.** Google's JS rendering budget is limited. The trending speakers, hottest nominees, speaker grid, and carousel are ALL invisible to crawlers. This is the single biggest SEO problem across all three pages.
2. **No structured data whatsoever.** A page listing speakers should have `ItemList` schema with `Person` entries, and potentially `CollectionPage` type.
3. **Static OG image**: Uses the generic `logo_meta.jpg`. Should use a dynamic image showing popular speakers.
4. **Hardcoded spotlight profile**: `zohrankmamdani` is hardcoded in `getStaticProps`. This should rotate or be data-driven.
5. **`"use client"` directive at top of file**: This is a Next.js Pages Router file, not App Router. The `"use client"` directive does nothing here and is misleading. More importantly, it signals the development intent was fully client-side rendering.
6. **No `lastmod` in sitemap**: The static sitemap uses a fixed `SEO_FOUNDATION_LASTMOD` date, not reflecting actual content changes.
7. **Speaker profile pages not linked for crawlers**: The speaker cards link to `/{x_handle}` profile pages, but since they render client-side, crawlers can't discover these links.
8. **Missing `og:type`**: Uses default `website` from SEOHead, but `CollectionPage` or `ProfilePage` would be more semantically accurate.
9. **No pagination or "view all" for speakers**: Only 10 speakers shown in the grid. The rest are inaccessible to crawlers.

### Opportunities

1. **Move speaker data fetching to `getStaticProps`**: Fetch trending speakers, hottest nominees, and the initial speaker grid server-side. Pass as props. This is the single highest-impact change.
2. **Add `ItemList` + `Person` structured data**: Create a `SpeakersStructuredData` component similar to `PodcastStructuredData`.
3. **Add `CollectionPage` schema** for the page itself.
4. **Generate dynamic OG image** showing top 3-5 speaker faces in a collage.
5. **Create individual `/speakers/[handle]` pages** (currently only `/profiles/:username` exists via rewrite) with dedicated SEO.
6. **Add an `<sr-only>` summary paragraph** (like PodcastPageV2 does) listing top speakers by name for crawler content.
7. **Increase `getStaticProps` data**: Fetch top 20 trending + top 20 popular speakers server-side as initial data, then hydrate with SWR for freshness.

---

## Page 3: Podcast Inner Page

**Route:** `/podcasts/[slug]`
**File:** `pages/podcasts/[slug]/index.tsx`

### Rendering Strategy: SSR (Server-Side Rendering)

| Aspect | Detail |
|--------|--------|
| `getServerSideProps` | Fetches data on EVERY request |
| `Cache-Control` | `public, s-maxage=300, stale-while-revalidate=600` |
| No build-time generation | Every request hits the server (cached at CDN for 5 min) |

**What this means for crawlers:**
- Every crawl request gets fresh, server-rendered HTML with full podcast data.
- CDN caches responses for 5 minutes (`s-maxage=300`), then serves stale for 10 minutes while revalidating.
- No fallback/skeleton concern - the response is always complete or a 404.

### Data Fetched Server-Side

1. **Full podcast data** via `loadPodcastBySlug` - ALL columns from podcasts table
2. **Approved embedded media** (type: media) - videos, clips shown on podcast page
3. **Approved embedded links** - external links curated for the podcast
4. **Canonical URL** - computed from base URL + slug

### Rendering: Two Variants

The page conditionally renders **V2** or **V3** based on `podcast.page_config.page_variant`:

#### V2 (`PodcastPageV2`)

**Meta Tags:**
| Tag | Value |
|-----|-------|
| `<title>` | `{hero_title} \| dLogos` or `Help {Podcast} Find Their Next Great Guest \| dLogos` |
| `meta description` | `hero_description` or stripped HTML description, max ~200 chars |
| `link canonical` | `https://dlogos.xyz/podcasts/{slug}` |
| `meta keywords` | Dynamic: `{name}, {name} podcast, {name} guests, vote for {name} guests, podcast guest nominations, audience-driven podcasting, podcast listener demand` |
| `og:image` | `seo_image_url` or `image_url` from podcast |
| Uses `SEOHead` component | Full tag set including robots, PWA, twitter:creator |

**Structured Data:** `PodcastStructuredData` component renders:
- `PodcastSeries` with name, description, image, language, dateModified, sameAs
- `ItemList` with top 3 nominated guests as `Person` entities with `VoteAction` interaction stats

**Hidden SEO Content:**
```html
<section class="sr-only">
  <p>{blufSummary.opening}</p>
  <p>{blufSummary.momentum}</p>
</section>
```
This provides a screen-reader and crawler-friendly text summary of the podcast's nomination activity.

#### V3 (`V3PodcastPage`)

**Meta Tags:**
| Tag | Value |
|-----|-------|
| `<title>` | `{hero_title} \| {name}` or `{name} -- dLogos` |
| `meta description` | `podcast.description?.slice(0, 160)` or fallback |
| `link canonical` | Computed from `initialUrl` |
| `meta keywords` | **MISSING** - not rendered |
| `og:image` | `seo_image_url` or `image_url` |
| Direct `<Head>` tags | No `SEOHead` component used |

**Structural differences from V2:**
- No `keywords` meta tag
- No `robots` meta tag (relies on `_document.tsx` or absence)
- No `twitter:creator` set (missing `@dlogosxyz`)
- No PWA tags
- No `og:site_name` (relies on `_document.tsx` fallback)
- Overrides favicon/apple-touch-icon to podcast image (nice touch)

**Structured Data:** Same `PodcastStructuredData` component, but passes `nominations.slice(0, 5)` (top 5 vs V2's top 3).

### Nomination Data in Both Variants

Nominations (the core content of the page) are fetched **client-side** via the `usePodcastNominations` hook in both V2 and V3. This means:
- The nomination leaderboard renders client-side
- Crawler sees the structured data (JSON-LD) with top nominees but not the visual leaderboard
- Internal links to `/podcasts/{slug}/guests/{handle}` pages are client-rendered

### Strengths

1. **SSR guarantees fresh, complete HTML** on every crawl. No fallback/skeleton risk.
2. **Smart CDN caching**: 5-minute cache with 10-minute stale-while-revalidate balances freshness and performance.
3. **`PodcastStructuredData` is excellent**: `PodcastSeries` + `ItemList` with `Person` entities and `InteractionCounter` for vote counts. Well-structured `@graph`.
4. **V2 has comprehensive meta tags** via the shared `SEOHead` component.
5. **V2 has sr-only summary text** for crawlers.
6. **Dynamic keywords (V2)** include podcast name variations and generic terms.
7. **Podcast-specific favicon** in V3 is a nice brand touch.
8. **Canonical URLs properly generated** from server environment.

### Weaknesses

1. **V3 meta tag regression**: V3 dropped the `SEOHead` component in favor of inline `<Head>` tags, losing:
   - `meta keywords`
   - `meta robots`
   - `twitter:creator`
   - `og:site_name`
   - All PWA tags
   - This is a significant SEO regression if V3 is enabled for high-traffic podcasts.

2. **Nominations are client-rendered**: The most valuable content (who fans are nominating) only exists in JSON-LD structured data for crawlers. The visual leaderboard, vote buttons, and nominee cards are invisible to crawlers.

3. **SSR vs ISR trade-off**: Every Googlebot request hits the server. Under heavy crawl load, this could cause:
   - Increased server costs
   - Slower TTFB during Supabase query execution
   - Potential timeout if `loadPodcastBySlug` is slow
   ISR would be more efficient for podcast pages that don't change every 5 minutes.

4. **No `lastmod` on individual podcast sitemap entries**: The sitemap uses `podcast.updated_at`, but this may not reflect nomination activity changes.

5. **Missing `BreadcrumbList` structured data**: Unlike the Nomination page which has proper breadcrumbs, the Podcast page has none.

6. **No `datePublished` / `dateCreated`** in structured data.

7. **V2 description truncation is crude**: `stripHtml(podcast.description)` may leave broken sentences. Should truncate at sentence boundaries.

### Opportunities

1. **Fix V3 meta tag parity**: V3 should use `SEOHead` component (like V2 does) or at minimum include all the tags V2 has.
2. **Switch from SSR to ISR**: `getStaticPaths` with top podcasts + `fallback: "blocking"` + `revalidate: 300` would give the same 5-minute freshness with better performance.
3. **Server-side render top nominations**: Fetch top 5-10 nominations in `getServerSideProps`/`getStaticProps` and render them in the initial HTML. This would make the core page content visible to crawlers.
4. **Add `BreadcrumbList`** structured data: `Home > Podcasts > {PodcastName}`.
5. **Add `FAQPage` schema** if the podcast has community questions.
6. **Add `datePublished`** from podcast creation date.
7. **Add `potentialAction` with `SearchAction`** for the nomination search functionality.
8. **Generate podcast-specific OG images** dynamically showing the podcast artwork + top nominee faces + vote count.

---

## Cross-Page Comparison Matrix

| Feature | Nomination Page | Speakers Page | Podcast Inner Page |
|---------|:-:|:-:|:-:|
| **Rendering** | ISR 60s | ISG + ISR 3600s | SSR + CDN 300s |
| **Core content in HTML** | Yes (full) | No (client-side) | Partial (podcast meta only) |
| **`<title>` dynamic** | Yes | No (static) | Yes |
| **`meta description` dynamic** | Yes (with UGC) | No (static) | Yes |
| **`meta keywords`** | Yes (enriched) | Yes (static) | V2: Yes / V3: No |
| **`meta robots`** | Yes | Yes | V2: Yes / V3: No |
| **Canonical URL** | Server-generated | Static config | Server-generated |
| **OG Image** | Dynamic (verified) | Static logo | Dynamic per podcast |
| **`og:type`** | `article` | `website` | `website` |
| **Twitter tags** | Full + creator | Full | V2: Full / V3: Partial |
| **JSON-LD count** | 5 entities | 0 entities | 2 entities |
| **BreadcrumbList** | Yes | No | No |
| **Speakable** | Yes | No | No |
| **VoteAction** | Yes | No | Via ItemList |
| **Person schema** | Yes | No | Yes (in ItemList) |
| **Internal links in HTML** | Related nominations + podcasts (SSR) | CTA links only (static) | Nomination links (client only) |
| **Sitemap entry** | Yes (top 1000) | Yes (page itself) | Yes (all podcasts) |
| **Sitemap `lastmod`** | No | Fixed date | Yes (`updated_at`) |

---

## AEO (Answer Engine Optimization) Analysis

AEO targets AI-powered search engines (ChatGPT Search, Perplexity, Google AI Overviews, Claude).

### What AI Crawlers See

#### Nomination Page - EXCELLENT for AEO
- **Full content in HTML**: AI crawlers get vote counts, nominee info, topics, questions, why-this-matters context, supporter data.
- **Structured data**: The `@graph` with Person, VoteAction, PodcastSeries, and ItemList gives AI systems rich entity relationships to understand.
- **Speakable specification**: Directly tells AI which sections to surface for voice/conversational answers.
- **Topic/question content**: AI can answer "What do people want to ask {Name} about on {Podcast}?" from the structured data.
- **`article:tag`**: Topic titles help AI categorize and relate content.

#### Speakers Page - POOR for AEO
- **Almost no content**: AI crawlers see headings and a CTA, but no actual speaker data.
- **No structured data**: AI systems have no entity graph to work with.
- **Can answer**: "What is dLogos speakers page?" (from meta description) but nothing about specific speakers.

#### Podcast Inner Page - MODERATE for AEO
- **Structured data is good**: AI can extract podcast name, description, and top nominees from JSON-LD.
- **Visual content is missing**: The nomination leaderboard, topics, activity feed - all client-rendered.
- **V2's sr-only text helps**: The BLUF summary gives AI crawlers a narrative to work with.
- **Can answer**: "Who are the top nominated guests for {Podcast}?" from structured data, but not "What topics are fans suggesting?"

### robots.txt AEO Configuration

The `robots.txt` explicitly allows:
- `GPTBot` (ChatGPT Search)
- `ChatGPT-User` (ChatGPT browsing)
- `CCBot` (Common Crawl, used by many AI models)
- `anthropic-ai` (Claude)
- `Claude-Web` (Claude web browsing)

All with `Crawl-delay: 0` - no throttling. This is **best practice** for AEO.

### Missing AI Crawlers

Consider adding:
- `PerplexityBot` - Perplexity AI search
- `Applebot` - Apple's Siri/Spotlight
- `Bytespider` - TikTok/ByteDance search
- `Google-Extended` - Google's Gemini training (may want to block)
- `Meta-ExternalAgent` - Meta AI
- `cohere-ai` - Cohere search

---

## Sitemap & Crawl Architecture

### Sitemap Index Structure

```
/sitemap.xml (index)
  /sitemap-static.xml     - 8 static pages
  /sitemap-podcasts.xml   - All podcasts
  /sitemap-speakers.xml   - Speakers with activity
  /sitemap-guests.xml     - Top 1000 nominations
```

All sitemaps are API routes with:
- `Content-Type: text/xml`
- `Cache-Control: public, s-maxage=1200, stale-while-revalidate=600` (20-minute cache)

### Sitemap Gaps

| Issue | Detail |
|-------|--------|
| **Guest sitemap limited to 1000** | Only top 1000 nominations. Long-tail pages not in sitemap. Google may not discover them. |
| **No `lastmod` on guest entries** | Guest sitemap has `changefreq: daily` but no `lastmod`. Google ignores `changefreq` and relies on `lastmod`. |
| **Speakers sitemap points to `/profiles/` URLs** | `<loc>https://dlogos.xyz/profiles/{username}</loc>` - but the actual user-facing URL is `/{username}` (via rewrite). Sitemap should use the canonical user-facing URL. |
| **Static sitemap `lastmod` is hardcoded** | `SEO_FOUNDATION_LASTMOD = "2026-03-12"` - never updates automatically. |
| **No `/speakers` page in speakers sitemap** | The speakers sitemap only has individual speaker profiles, not the `/speakers` listing page itself (it's in static sitemap though). |
| **Guest sitemap has no `lastmod`** | Missing `updated_at` or vote timestamp. Could use nomination's `first_vote_at` or latest vote date. |
| **Podcast sitemap missing `lastmod` for some** | Uses `podcast.updated_at` which may be null for some podcasts. |

### Crawl Budget Considerations

- **~1000+ guest pages** (ISR, 60s revalidate) - high crawl demand
- **All podcast pages** (SSR, every request) - each Googlebot visit triggers a server request
- **Speaker profile pages** (via rewrite) - unknown count
- **API routes blocked** in robots.txt - good

The SSR podcast pages are the biggest crawl budget concern. Each Googlebot visit requires a full server-side render with Supabase queries.

---

## Priority Recommendations

### P0 - Critical (Do First)

1. **Speakers Page: Move core data to `getStaticProps`**
   - Fetch trending speakers, hottest nominees, and initial speaker grid server-side
   - Pass as `initialData` props, hydrate with SWR for client freshness
   - Impact: Speakers page goes from ~0% to ~80% crawlable content

2. **V3 Podcast Page: Restore full meta tags**
   - Either use `SEOHead` component (like V2) or add missing tags: `keywords`, `robots`, `twitter:creator`, `og:site_name`
   - Impact: Any podcast using V3 variant currently has degraded SEO

3. **Nomination Page: Switch `fallback: true` to `fallback: "blocking"`**
   - Ensures long-tail pages are fully rendered before serving to crawlers
   - Impact: Eliminates skeleton-page indexing for non-prebuilt nominations

### P1 - High Impact

4. **Podcast Page: Pre-render top nominations server-side**
   - Fetch top 10 nominations in `getServerSideProps` and pass as props
   - Render them in the initial HTML (even if also client-hydrated)
   - Impact: Core page content becomes visible to crawlers

5. **Speakers Page: Add structured data**
   - Create `SpeakersStructuredData` component with `CollectionPage` + `ItemList` + `Person` entities
   - Impact: Enables rich results and AI understanding of the speakers directory

6. **Fix sitemap speaker URLs**
   - Change from `/profiles/{username}` to `/{username}` (the canonical user-facing URL)
   - Impact: Prevents crawl confusion between rewritten and canonical URLs

7. **Add `lastmod` to guest sitemap**
   - Use `first_vote_at` or latest activity timestamp
   - Impact: Google prioritizes crawling recently-updated nominations

### P2 - Medium Impact

8. **Consider ISR for Podcast Pages**
   - Switch from SSR to ISR with `getStaticPaths` (top podcasts) + `fallback: "blocking"` + `revalidate: 300`
   - Impact: Reduces server load, improves TTFB for crawlers

9. **Add FAQ structured data to Nomination Pages**
   - Use community questions as `FAQPage` schema entries
   - Impact: Potential FAQ rich results in Google

10. **Add BreadcrumbList to Podcast Pages**
    - `Home > Podcasts > {PodcastName}`
    - Impact: Better search result display

11. **Expand guest sitemap beyond 1000**
    - Paginated sitemaps or higher limit
    - Impact: Long-tail nomination pages become discoverable

12. **Consolidate Nomination Page SEO components**
    - Merge `GuestPageSEOHead` and `GuestSEOHead` into one component
    - Impact: Reduces divergence risk, cleaner code

### P3 - Nice to Have

13. Add PerplexityBot, Applebot, Meta-ExternalAgent to robots.txt
14. Remove duplicate font preloads between `_document.tsx` and `_app.tsx`
15. Add `datePublished`/`dateCreated` to structured data across all pages
16. Generate dynamic OG images for Speakers and Podcast pages
17. Add `potentialAction: SearchAction` for podcast nomination search
18. Fix `"use client"` directive on Speakers page (does nothing in Pages Router)
19. Deferred-load Stripe script only on pages that need it
