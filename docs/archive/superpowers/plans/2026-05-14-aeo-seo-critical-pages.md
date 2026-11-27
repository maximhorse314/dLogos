# AEO/SEO for Critical Pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the no-JS HTML for `/`, `/explore`, `/podcasts`, `/podcasts/[slug]`, `/speakers`, `/profiles/[username]`, and `/blog/[slug]` fully crawlable by Google, Bing, GPTBot, ClaudeBot, PerplexityBot, etc. — populated with real votes, real nominees, real comments, and rich JSON-LD — verified by an automated crawler test that runs before and after each change.

**Architecture:** All pages use Next.js Pages Router. Some already have `getServerSideProps` (`/podcasts`, `/podcasts/[slug]`, `/blog/[slug]`); two use `getStaticProps` (`/speakers` partial); home/explore are SPA shells. The plan promotes every page to SSR-with-real-data, adds typed JSON-LD `@graph` builders, and gates each phase on a Playwright-with-JS-disabled crawl test plus per-page Jest unit tests of `getServerSideProps`.

**Tech Stack:** Next.js Pages Router, Supabase (RPC + table), TypeScript, Jest + React Testing Library (unit), Playwright with `javaScriptEnabled: false` (crawl smoke), existing `lib/load-podcasts.ts` / `lib/load-profiles.ts` patterns, existing `utils/botDetection.ts` for per-UA OG image branching only.

**Key references already in repo:**
- `components/SEOHead.tsx` — meta tag emitter (use as-is, don't duplicate)
- `components/GuestSEOHead.tsx` — exemplar JSON-LD `@graph` for guest pages (template for new builders)
- `lib/seo.ts` — `PAGE_SEO` static config
- `lib/load-podcasts.ts` — already has `loadTrendingPodcasts`, `loadEditorsPick`, `loadEmergingPodcasts`, `loadPodcastBySlug`
- `lib/load-profiles.ts` — already has `loadProfileWithActivity`
- `pages/api/sitemap*.xml.ts` — sitemap infrastructure already split per resource
- `utils/botDetection.ts` — `isBot()` UA check
- `lib/share-templates/storage.ts` — `getGuestShareImageUrl(slug, handle, variant)` returns variant-specific OG image URLs

**Critical AEO finding (drives Phase 2.5):** The guest page `/podcasts/[slug]/guests/[xHandle]` currently forks on UA. With a bot UA (`Googlebot`, `GPTBot`, `claude-web`, etc.) it serves `GuestBotPage` — a `<head>`-only response with **0 `<h1>` and 131 words of body text**. With a non-bot UA the same URL returns ~743 words and a proper H1. Verified via `curl -A Googlebot http://localhost:3100/podcasts/dwarkesh-podcast-9e1ec162/guests/sama` (57 KB) vs the same URL with a non-bot UA (311 KB). This is the root cause of the 44 guest pages sitting in Google's "Crawled — currently not indexed" bucket. **Phase 2.5 deletes the `GuestBotPage` fork and serves everyone the same SSR-rich body, while keeping per-UA branching in `getServerSideProps` for OG image variant selection only** (so Twitter cards, Facebook OG, LinkedIn previews can still ship platform-optimized images).

**Out of scope (explicit):** New ranking/recommendation algorithms. Translation/localization. The 5 existing share-image variants (`gd`, `ld`, `dd`, `td`, `td2` per `lib/share-templates/storage.ts`) — we add UA→variant routing on top of them but don't add new variants.

---

## File Structure

### New files

| Path | Responsibility |
|---|---|
| `scripts/aeo-audit/run.mjs` | Runs Playwright with JS disabled against a configurable `BASE_URL`, captures HTML + markdown projection per route, asserts `expectations.ts`, exits non-zero on regression. Can be invoked manually or in CI. |
| `scripts/aeo-audit/expectations.ts` | Per-route minimum thresholds (words, headings, internal links, JSON-LD `@type`s, presence of specific selectors and substrings). The contract every page must meet. |
| `scripts/aeo-audit/htmlToMarkdown.ts` | Pure function — HTML → markdown projection for diffing/snapshots. Extracted from the script so it can be unit-tested. |
| `scripts/aeo-audit/__tests__/htmlToMarkdown.test.ts` | Unit tests for the markdown projection. |
| `lib/seo/jsonld.ts` | Typed `@graph` builders: `buildPodcastSeriesJsonLd`, `buildPodcastListJsonLd`, `buildSpeakerListJsonLd`, `buildPersonJsonLd`, `buildBlogPostingJsonLd`, `buildWebSiteJsonLd`, `buildBreadcrumbJsonLd`. All return JSON-serializable objects (no JSX). |
| `lib/seo/__tests__/jsonld.test.ts` | Unit tests for builders — every builder gets a snapshot + a "no empty arrays" assertion. |
| `lib/seo/JsonLdScript.tsx` | Tiny React component that renders `<script type="application/ld+json">{JSON.stringify(graph)}</script>` inside `next/head`. One-liner consumed by every page. |
| `lib/load-speakers.ts` | New SSR loaders mirroring `lib/load-podcasts.ts`: `loadTrendingSpeakers(limit, days)`, `loadHottestNominationsForSpeakersPage(limit, days)`, `loadAllSpeakersForGrid(limit)`. |
| `lib/__tests__/load-speakers.test.ts` | Mocks `createBackendSupabaseClient`; asserts shape and ordering. |
| `lib/load-blog.ts` | New SSR loaders for blog: `loadPublishedPostBySlug(slug)`, `loadRelatedPosts(post, limit)`, `loadPostsForListing(opts)`. (Replaces inline supabase calls in `pages/blog/[slug].tsx` so they're testable.) |
| `lib/__tests__/load-blog.test.ts` | Unit tests. |
| `lib/load-podcast-detail.ts` | New SSR loader: `loadPodcastDetailWithTopNominees(slug, opts)` returns `{ podcast, topNominees, totalVoteCount, topTopics }`. Composes `loadPodcastBySlug` + `get_podcast_nomination_votes` RPC + a top-topics RPC. The `topTopics` field carries the top 3 topic/question titles across all guests on the podcast — this is what surfaces "thoughtful comments" / community-suggested content as crawlable text in the SSR body. (Earlier draft promised `topComments`; we ship `topTopics` instead because the per-guest comment thread tables don't roll up to "podcast-level discussion" cleanly.) |
| `lib/__tests__/load-podcast-detail.test.ts` | Unit tests. |
| `lib/load-home.ts` | New SSR loader: `loadHomeData()` returns `{ trendingPodcasts, trendingSpeakers, hottestNominations, totalCounters }`. Used by both `/` and `/explore`. |
| `lib/__tests__/load-home.test.ts` | Unit tests. |
| `lib/seo/imageForUserAgent.ts` | Pure function `pickImageVariantForUA(ua, fallback)` — maps Twitterbot/Facebookexternalhit/LinkedInbot/Slackbot/default to a share-image variant code. Single source of truth for per-platform OG images. |
| `lib/seo/__tests__/imageForUserAgent.test.ts` | Unit tests for the UA→variant mapping. |
| `lib/seo/profileUrl.ts` | Canonical profile URL helper: `profileUrl(handle)` returns `/profiles/:username` (lowercased, `@`-stripped, URL-encoded); `profileUrlAbsolute(handle)` adds `SITE_URL`. Single source of truth for internal profile links and JSON-LD. |
| `lib/seo/__tests__/profileUrl.test.ts` | Unit tests for the helper. |
| `pages/api/sitemap-blog.xml.ts` | New sitemap covering all published `blog_posts` rows (capped at 5,000). |
| `public/llms.txt` | Static AEO file (https://llmstxt.org/) listing canonical URLs and a one-line description per critical resource type. |
| `pages/api/llms-full.txt.ts` | Dynamic concatenation of titles + descriptions for all top podcasts/speakers/blog posts (capped at 5,000 entries — tracks the "podcast migration scope capped at top 5000" memory). |

### Modified files

| Path | Change |
|---|---|
| `lib/seo.ts` | Add a `SITE_URL_REQUIRED_IN_PROD` runtime check; widen `PAGE_SEO` with explore-specific entry; export an `assertProdSiteUrl()` helper used by the build. |
| `pages/_app.tsx` | One-time runtime warning if `SITE_URL` resolves to localhost in production. |
| `pages/index.tsx` | Add `getServerSideProps` returning `loadHomeData()`; render top-N trending podcasts + speakers as real `<a>`+`<h3>` SSR cards (not Embla carousels for the no-JS case); inject `WebSite` + `ItemList` JSON-LD. |
| `pages/explore.tsx` | Differentiate from home: use a sliced/sorted variant of `loadHomeData()` (e.g. "newest" vs home's "top"); set unique `<title>`, description, canonical; inject distinct `CollectionPage` JSON-LD. |
| `pages/podcasts/index.tsx` | Add `<JsonLdScript>` rendering `buildPodcastListJsonLd(serverTrendingPodcasts.concat(emergingPodcasts))`; expose top nominees per card in SSR HTML (not just hover-revealed); ensure trending counters are SSR-rendered values, not `0`. |
| `pages/podcasts/[slug]/index.tsx` | Replace `loadPodcastBySlug` call with `loadPodcastDetailWithTopNominees`; pass `topNominees` to `V3PodcastPage` for SSR render; inject `PodcastSeries` + populated `ItemList` JSON-LD via new builder. |
| `components/podcast/v3/V3PodcastPage.tsx` | Accept `initialTopNominees` prop and render a server-side nominee list block (replacing the empty SSR area) before any client-side enhancements. |
| `pages/speakers/index.tsx` | Add `getServerSideProps` calling `loadProfileWithActivity` (existing) + new `loadTrendingSpeakers` + `loadHottestNominationsForSpeakersPage` + `loadAllSpeakersForGrid`; pass server data as `fallbackData` to existing SWR hooks; render initial slices as plain SSR markup; inject `CollectionPage` + `ItemList<Person>` JSON-LD. |
| `pages/profiles/[username].tsx` | Audit + extend its existing SSR (`loadProfileWithActivity`) so the no-JS body includes the nomination history list and bio H1; add `Person` + `ItemList<VoteAction>` JSON-LD via builder. |
| `pages/blog/[slug].tsx` | Move inline supabase calls to `lib/load-blog.ts`; inject `BlogPosting` + `BreadcrumbList` JSON-LD via builder; ensure draft pages keep `noindex`. |
| `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` | **Phase 2.5 (Option A):** delete the `GuestBotPage` fork and the `isBotRequest` discriminator on the default export — return `GuestUserPage` for all UAs. Keep `getServerSideProps` UA-aware *only* for OG image variant selection via `pickImageVariantForUA`. **Phase 7 micro-task:** add `.hero-section` / `.why-this-matters` class names referenced by `speakable` JSON-LD. |
| `components/podcast/v3/V3PodcastPage.tsx` | **Phase 7.5:** demote one of the two `<h1>` elements that currently render the podcast title to `<h2>` (the hero `<h1>` in the page wins). |
| `pages/profiles/[username].tsx` | **Phase 0.5:** ensure `<link rel="canonical">` points at `/profiles/:username` (so `/sama` rewrites consolidate). **Phase 5:** add `Person` + `ProfilePage` JSON-LD via builder; SSR `<noscript>` nomination list. |
| `next.config.js` | **Task 4.3:** add `/sitemap-blog.xml` rewrite. |
| `pages/api/sitemap.xml.ts` | **Task 4.3:** add `<sitemap>` entry for the new blog sitemap. |
| `pages/api/sitemap-static.xml.ts` | **Task 6.3:** add `/explore` and `/blog` URLs; bump `SEO_FOUNDATION_LASTMOD`. |
| `pages/speakers/index.tsx`, `components/SearchOverlay.tsx`, `components/TopNavbar.tsx`, `components/MobileMenu.tsx`, `components/engage/EngageModal.tsx`, `components/explore/TrendingGuestsScroller.tsx`, `components/nomination/HeroSection.tsx` | **Phase 0.5:** swap root-form profile hrefs (`/sama`) for `profileUrl()` (`/profiles/sama`). |
| `package.json` | Add `aeo:audit` script + `aeo:audit:ci` variant. |
| `.github/workflows/ci.yml` (or whichever exists) | Add a job that boots `npm run start` against a built app and runs `aeo:audit:ci`. |

### Files we will NOT modify

`components/SEOHead.tsx` — already correct. `components/GuestSEOHead.tsx` — kept as-is and its inline JSON-LD will be migrated to the new `lib/seo/jsonld.ts` builder in a follow-up plan. (We don't touch it now to keep this plan focused.)

---

## Phase 0 — Baseline & shared infrastructure

This phase establishes the test rig, the typed JSON-LD builders, and per-route expectations. **No page changes yet** — but at the end we have failing crawl assertions for every problem we'll fix in Phases 1-7.

### Task 0.1: Extract HTML→markdown projection into a pure module

**Files:**
- Create: `scripts/aeo-audit/htmlToMarkdown.ts`

- [ ] **Step 1: Write the failing test**

Create `scripts/aeo-audit/__tests__/htmlToMarkdown.test.ts`:

```typescript
import { htmlToMarkdown } from "../htmlToMarkdown";

describe("htmlToMarkdown", () => {
  it("extracts title, canonical, and og:description into the header", () => {
    const html = `
      <html>
        <head>
          <title>Hello World</title>
          <link rel="canonical" href="https://example.com/x" />
          <meta property="og:description" content="A test page" />
        </head>
        <body><main><h1>Heading</h1><p>Body text.</p></main></body>
      </html>
    `;
    const md = htmlToMarkdown(html);
    expect(md).toContain("# Hello World");
    expect(md).toContain("**canonical**: https://example.com/x");
    expect(md).toContain("**og:description**: A test page");
    expect(md).toContain("Body text.");
  });

  it("counts JSON-LD blocks", () => {
    const html = `<head><script type="application/ld+json">{"@type":"WebPage"}</script></head><body></body>`;
    const md = htmlToMarkdown(html);
    expect(md).toContain("**JSON-LD blocks**: 1");
    expect(md).toContain('"@type": "WebPage"');
  });

  it("strips <script> and <style> from body content", () => {
    const html = `<body>Visible<script>alert(1)</script><style>x{}</style>End</body>`;
    const md = htmlToMarkdown(html);
    expect(md).not.toContain("alert(1)");
    expect(md).not.toContain("x{}");
    expect(md).toContain("Visible");
    expect(md).toContain("End");
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest scripts/aeo-audit/__tests__/htmlToMarkdown.test.ts`
Expected: FAIL with "Cannot find module '../htmlToMarkdown'"

- [ ] **Step 3: Implement `htmlToMarkdown`**

Create `scripts/aeo-audit/htmlToMarkdown.ts`. Port the existing logic from `scripts/aeo_audit.mjs` (created earlier in this session) into a typed export:

```typescript
export function htmlToMarkdown(html: string): string {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript>([\s\S]*?)<\/noscript>/gi, "$1");

  const titleMatch = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaDesc = s.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  const ogDesc = s.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const canonical = s.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i);
  const jsonLdMatches = [
    ...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ];

  const head = [
    `# ${(titleMatch?.[1] || "(no <title>)").trim()}`,
    "",
    `- **canonical**: ${canonical?.[1] || "(none)"}`,
    `- **meta description**: ${metaDesc?.[1] || "(none)"}`,
    `- **og:description**: ${ogDesc?.[1] || "(none)"}`,
    `- **JSON-LD blocks**: ${jsonLdMatches.length}`,
    "",
  ].join("\n");

  const bodyMatch = s.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1] : s;
  const mainMatch = body.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const target = mainMatch ? mainMatch[1] : body;

  const md = target
    .replace(/<\/(h[1-6])>/gi, "\n")
    .replace(/<h1[^>]*>/gi, "\n# ")
    .replace(/<h2[^>]*>/gi, "\n## ")
    .replace(/<h3[^>]*>/gi, "\n### ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<br\s*\/?>(\s*)/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<p[^>]*>/gi, "")
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
      const t = text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      return t ? `[${t}](${href})` : "";
    })
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  let jsonLdOut = "";
  if (jsonLdMatches.length) {
    jsonLdOut =
      "\n\n---\n\n## JSON-LD\n\n" +
      jsonLdMatches
        .map((m, i) => {
          try {
            const parsed = JSON.parse(m[1].trim());
            return `### Block ${i + 1}\n\n\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``;
          } catch {
            return `### Block ${i + 1} (unparsed)\n\n\`\`\`\n${m[1].trim()}\n\`\`\``;
          }
        })
        .join("\n\n");
  }

  return `${head}\n---\n\n${md}${jsonLdOut}\n`;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx jest scripts/aeo-audit/__tests__/htmlToMarkdown.test.ts`
Expected: PASS (3 tests)

### Task 0.2: Per-route expectations contract

**Files:**
- Create: `scripts/aeo-audit/expectations.ts`

- [ ] **Step 1: Write the expectations file**

`mustContain` accepts both strings and regexes — strings are substring matches; regexes are tested against both raw HTML and the markdown projection. This avoids the brittleness of `class="hero-section"` substring checks (which break the moment another class is appended). For DOM-shape assertions we use `mustHaveSelectors`, evaluated by Playwright (`await page.locator(sel).count() > 0`).

Profile URLs come in two forms: `/profiles/sama` (page-router file) and `/sama` (root rewrite via `next.config.js`). Both serve the same page; the SSR markup uses the root form. The expectations accept either via regex.

```typescript
export type Matcher = string | RegExp;

export interface RouteExpectation {
  name: string;
  url: string;
  minWords: number;
  minHeadings: number;
  minInternalLinks: number;
  /** Required exact H1 count. Most pages should have exactly one. */
  h1Count: number;
  jsonLdTypes: string[];
  /** Substring or regex — tested against raw HTML AND markdown projection. */
  mustContain: Matcher[];
  /** Substring or regex — must NOT appear in HTML or markdown. */
  mustNotContain: Matcher[];
  /** Playwright selector — `page.locator(sel).count()` must be > 0. */
  mustHaveSelectors?: string[];
  notes: string;
}

/** Regex helpers used in multiple expectations. */
// matches /sama, /profiles/sama, etc — root rewrite OR canonical /profiles/ form
const PROFILE_LINK_RE = /href="\/(?:profiles\/)?[a-z0-9_]{2,}(?:[\/?"#])/i;
const PODCAST_LINK_RE = /href="\/podcasts\/[a-z0-9-]+/i;

export const ROUTE_EXPECTATIONS: RouteExpectation[] = [
  {
    name: "home",
    url: "/",
    minWords: 600,
    minHeadings: 8,
    minInternalLinks: 25,
    h1Count: 1,
    jsonLdTypes: ["WebSite", "ItemList"],
    mustContain: [
      PODCAST_LINK_RE, // at least one trending podcast deep link
      PROFILE_LINK_RE, // at least one trending speaker deep link (root rewrite or /profiles/)
    ],
    mustNotContain: [
      "0 Nominations 0 Votes",
      "localhost:3000",
    ],
    notes: "Home must SSR top trending podcasts + speakers with real names and counts.",
  },
  {
    name: "explore",
    url: "/explore",
    minWords: 600,
    minHeadings: 8,
    minInternalLinks: 25,
    h1Count: 1,
    jsonLdTypes: ["CollectionPage", "ItemList"],
    mustContain: [PODCAST_LINK_RE],
    mustNotContain: [
      "Shape the\nconversations\nthat matter", // must differ from home hero copy
      "localhost:3000",
    ],
    notes: "Explore must have unique copy, JSON-LD type CollectionPage, and not duplicate the home hero text.",
  },
  {
    name: "podcasts-list",
    url: "/podcasts",
    minWords: 800,
    minHeadings: 4,
    minInternalLinks: 30,
    h1Count: 1,
    jsonLdTypes: ["CollectionPage", "ItemList"],
    mustContain: [PODCAST_LINK_RE],
    mustNotContain: ["localhost:3000"],
    notes: "Existing SSR is good. Adds JSON-LD CollectionPage of podcasts with vote counts.",
  },
  {
    name: "podcast-dwarkesh",
    url: "/podcasts/dwarkesh-podcast-9e1ec162",
    minWords: 600,
    minHeadings: 5,
    minInternalLinks: 5,
    h1Count: 1, // currently 2 — Phase 7.5 demotes the duplicate to <h2>
    jsonLdTypes: ["PodcastSeries", "BreadcrumbList"], // ItemList only when nominees exist (Task 0.4)
    mustContain: ["Dwarkesh"],
    mustNotContain: [
      "localhost:3000",
      '"numberOfItems": 0',
      '"itemListElement": []',
    ],
    notes: "ItemList must have real top nominees with vote counts; SSR body must list them. H1 count must be exactly 1 (currently 2).",
  },
  {
    name: "speakers-list",
    url: "/speakers",
    minWords: 600,
    minHeadings: 4,
    minInternalLinks: 20,
    h1Count: 1,
    jsonLdTypes: ["CollectionPage", "ItemList"],
    mustContain: [PROFILE_LINK_RE],
    mustNotContain: ["localhost:3000"],
    notes: "Trending Speakers and Speaker Grid must SSR real names + counts, not the single hardcoded Sam Altman card.",
  },
  {
    name: "guest-sama-on-dwarkesh",
    url: "/podcasts/dwarkesh-podcast-9e1ec162/guests/sama",
    minWords: 700, // currently 131 with bot UA, 743 with user UA — Phase 2.5 unifies them
    minHeadings: 10,
    minInternalLinks: 10,
    h1Count: 1, // currently 0 with bot UA — Phase 2.5 fixes this
    jsonLdTypes: ["WebPage", "Person", "VoteAction", "PodcastSeries", "ItemList", "BreadcrumbList"],
    mustContain: [],
    mustHaveSelectors: [".hero-section", ".why-this-matters"], // robust to extra class merges
    mustNotContain: ["localhost:3000"],
    notes:
      "Phase 2.5 (Option A) deletes GuestBotPage so bot UAs get the same ~743-word body users get. " +
      "Bot-UA crawl in the runner must satisfy these thresholds — that is the metric Google indexes against.",
  },
];

/**
 * UAs every route is crawled with. The audit runs the full route list once per UA;
 * EVERY UA must pass for the route to be green. This catches the bot-vs-user
 * divergence that hid the GuestBotPage problem from earlier audits.
 */
export const CRAWL_USER_AGENTS: Array<{ label: string; ua: string }> = [
  { label: "default", ua: "dlogos-aeo-audit/1.0 (Playwright)" },
  { label: "googlebot", ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
  { label: "gptbot", ua: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.0; +https://openai.com/gptbot" },
  { label: "claudebot", ua: "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" },
];
```

- [ ] **Step 2: Commit Phase-0 work-in-progress**

```bash
git add scripts/aeo-audit/htmlToMarkdown.ts scripts/aeo-audit/__tests__/htmlToMarkdown.test.ts scripts/aeo-audit/expectations.ts
git commit -m "test(aeo): add HTML projection helper and per-route expectations contract"
```

### Task 0.3: Build the audit runner

**Files:**
- Create: `scripts/aeo-audit/run.mjs`
- Modify: `package.json`

- [ ] **Step 1: Write the runner**

The runner crawls every route once per UA in `CRAWL_USER_AGENTS`. A route is green only when **every UA** passes its thresholds — this is the protection that would have caught the `GuestBotPage` problem on day one. `AEO_ROUTE` lets you re-run a single route during iteration (substring match against `expectations.name`).

```javascript
// scripts/aeo-audit/run.mjs
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";
import { ROUTE_EXPECTATIONS, CRAWL_USER_AGENTS } from "./expectations.ts";
import { htmlToMarkdown } from "./htmlToMarkdown.ts";

const BASE_URL = process.env.AEO_BASE_URL || "http://localhost:3100";
const OUT = process.env.AEO_OUT_DIR || "/tmp/aeo-audit";
const STRICT = process.env.AEO_STRICT === "1"; // exit non-zero on regression
const ROUTE_FILTER = process.env.AEO_ROUTE || null; // substring match against expectations.name
mkdirSync(OUT, { recursive: true });

function matcherHits(m, html, md) {
  if (m instanceof RegExp) return m.test(html) || m.test(md);
  return html.includes(m) || md.includes(m);
}

async function evaluateRoute(page, html, expected) {
  const md = htmlToMarkdown(html);
  const bodyText = md.replace(/^---[\s\S]*?---/, "").replace(/!\[[^\]]*\]/g, "");
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  const headingCount = (md.match(/^#{1,6} /gm) || []).length;
  const linkCount = (md.match(/\]\(\//g) || []).length;
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const jsonLdMatches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const seenTypes = new Set();
  for (const m of jsonLdMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const collect = (n) => {
        if (!n || typeof n !== "object") return;
        if (n["@type"]) {
          if (Array.isArray(n["@type"])) n["@type"].forEach((t) => seenTypes.add(t));
          else seenTypes.add(n["@type"]);
        }
        if (Array.isArray(n["@graph"])) n["@graph"].forEach(collect);
      };
      collect(parsed);
    } catch {}
  }

  const failures = [];
  if (wordCount < expected.minWords) failures.push(`words ${wordCount} < ${expected.minWords}`);
  if (headingCount < expected.minHeadings) failures.push(`headings ${headingCount} < ${expected.minHeadings}`);
  if (linkCount < expected.minInternalLinks) failures.push(`internalLinks ${linkCount} < ${expected.minInternalLinks}`);
  if (h1Count !== expected.h1Count) failures.push(`h1Count ${h1Count} !== ${expected.h1Count}`);
  for (const t of expected.jsonLdTypes) {
    if (!seenTypes.has(t)) failures.push(`missing JSON-LD @type "${t}" (have: ${[...seenTypes].join(", ") || "none"})`);
  }
  for (const m of expected.mustContain || []) {
    if (!matcherHits(m, html, md)) failures.push(`missing matcher: ${m}`);
  }
  for (const m of expected.mustNotContain || []) {
    if (matcherHits(m, html, md)) failures.push(`forbidden matcher present: ${m}`);
  }
  for (const sel of expected.mustHaveSelectors || []) {
    const count = await page.locator(sel).count();
    if (count < 1) failures.push(`selector "${sel}" not found in DOM`);
  }
  return { wordCount, headingCount, linkCount, h1Count, jsonLdTypes: [...seenTypes], failures };
}

const filteredRoutes = ROUTE_FILTER
  ? ROUTE_EXPECTATIONS.filter((r) => r.name.includes(ROUTE_FILTER))
  : ROUTE_EXPECTATIONS;
if (ROUTE_FILTER && filteredRoutes.length === 0) {
  console.error(`AEO_ROUTE="${ROUTE_FILTER}" matched no routes. Available: ${ROUTE_EXPECTATIONS.map((r) => r.name).join(", ")}`);
  process.exit(2);
}

const browser = await chromium.launch();
const report = [];

for (const { label, ua } of CRAWL_USER_AGENTS) {
  const ctx = await browser.newContext({ javaScriptEnabled: false, userAgent: ua });
  const page = await ctx.newPage();
  for (const expected of filteredRoutes) {
    let result;
    try {
      const resp = await page.goto(BASE_URL + expected.url, { waitUntil: "domcontentloaded", timeout: 45000 });
      const html = await page.content();
      const md = htmlToMarkdown(html);
      writeFileSync(`${OUT}/${expected.name}.${label}.html`, html);
      writeFileSync(`${OUT}/${expected.name}.${label}.md`, md);
      result = {
        name: expected.name,
        ua: label,
        url: expected.url,
        status: resp?.status(),
        ...(await evaluateRoute(page, html, expected)),
      };
    } catch (e) {
      result = { name: expected.name, ua: label, url: expected.url, error: e.message, failures: ["fetch error"] };
    }
    report.push(result);
  }
  await ctx.close();
}
await browser.close();

writeFileSync(`${OUT}/_report.json`, JSON.stringify(report, null, 2));
const totalFailures = report.reduce((acc, r) => acc + (r.failures?.length || 0), 0);

console.log("\n=== AEO AUDIT REPORT ===");
for (const r of report) {
  const status = r.failures?.length ? "✗" : "✓";
  console.log(
    `${status} [${r.ua}] ${r.name}: words=${r.wordCount ?? "-"} h1=${r.h1Count ?? "-"} headings=${r.headingCount ?? "-"} links=${r.linkCount ?? "-"} jsonLd=[${(r.jsonLdTypes || []).join(",")}]`,
  );
  if (r.failures?.length) for (const f of r.failures) console.log(`   - ${f}`);
}
console.log(`\nTotal failures: ${totalFailures}`);

if (STRICT && totalFailures > 0) process.exit(1);
```

- [ ] **Step 2: Add npm scripts**

Modify `package.json` `"scripts"` block — add two entries:

```json
"aeo:audit": "node --experimental-strip-types scripts/aeo-audit/run.mjs",
"aeo:audit:ci": "AEO_STRICT=1 node --experimental-strip-types scripts/aeo-audit/run.mjs"
```

(Node 22+ ships native TS stripping for `.ts` imports inside `.mjs`. The existing repo runs Node 22 — verified via `node --version` in this session.)

- [ ] **Step 3: Run the baseline audit and capture failures**

Run: `npm run dev` in one terminal, `AEO_BASE_URL=http://localhost:3100 npm run aeo:audit` in another.
Expected: Most routes show failures. Capture the report — it's the "before" snapshot. Save it as `docs/archive/legacy/aeo-audit/aeo-audit-baseline-2026-05-14.json`:

```bash
cp /tmp/aeo-audit/_report.json docs/archive/legacy/aeo-audit/aeo-audit-baseline-2026-05-14.json
git add docs/archive/legacy/aeo-audit/aeo-audit-baseline-2026-05-14.json
```

- [ ] **Step 4: Commit**

```bash
git add scripts/aeo-audit/run.mjs package.json docs/archive/legacy/aeo-audit/aeo-audit-baseline-2026-05-14.json
git commit -m "test(aeo): add Playwright crawl audit runner with baseline snapshot"
```

### Task 0.4: Typed JSON-LD `@graph` builders

**Files:**
- Create: `lib/seo/jsonld.ts`
- Create: `lib/seo/__tests__/jsonld.test.ts`
- Create: `lib/seo/JsonLdScript.tsx`

- [ ] **Step 1: Write the failing test**

`lib/seo/__tests__/jsonld.test.ts`:

```typescript
import {
  buildWebSiteJsonLd,
  buildPodcastListJsonLd,
  buildPodcastSeriesWithNomineesJsonLd,
  buildSpeakerListJsonLd,
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
  buildPersonProfileJsonLd,
} from "../jsonld";

const SITE = "https://dlogos.xyz";

describe("buildWebSiteJsonLd", () => {
  it("includes a SearchAction pointing at the search URL template", () => {
    const g = buildWebSiteJsonLd({ siteUrl: SITE });
    expect(g["@graph"][0]).toMatchObject({
      "@type": "WebSite",
      url: SITE,
      potentialAction: {
        "@type": "SearchAction",
        target: { urlTemplate: `${SITE}/podcasts?search={search_term_string}` },
      },
    });
  });
});

describe("buildPodcastListJsonLd", () => {
  it("emits CollectionPage + non-empty ItemList of PodcastSeries", () => {
    const g = buildPodcastListJsonLd({
      siteUrl: SITE,
      pageUrl: `${SITE}/podcasts`,
      podcasts: [
        { slug: "a", name: "A", description: "Adesc", image_url: "https://x/a.jpg", votes_count: 10, nominations_count: 2 },
        { slug: "b", name: "B", description: "Bdesc", image_url: "https://x/b.jpg", votes_count: 5, nominations_count: 1 },
      ],
    });
    const types = g["@graph"].map((n: any) => n["@type"]);
    expect(types).toContain("CollectionPage");
    expect(types).toContain("ItemList");
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement).toHaveLength(2);
    expect(list.itemListElement[0]).toMatchObject({ position: 1, item: { "@type": "PodcastSeries", name: "A" } });
  });

  it("never emits an empty ItemList", () => {
    expect(() => buildPodcastListJsonLd({ siteUrl: SITE, pageUrl: SITE, podcasts: [] }))
      .toThrow(/non-empty/);
  });
});

describe("buildPodcastSeriesWithNomineesJsonLd", () => {
  it("populates ItemList with top nominees and vote counts", () => {
    const g = buildPodcastSeriesWithNomineesJsonLd({
      siteUrl: SITE,
      podcast: { slug: "p", name: "P", description: "D", image_url: "https://x/p.jpg", updated_at: "2026-05-01T00:00:00Z" },
      topNominees: [
        { x_handle: "sama", display_name: "Sam Altman", image_url: "https://x/s.jpg", votes_count: 12 },
        { x_handle: "dario", display_name: "Dario Amodei", image_url: "https://x/d.jpg", votes_count: 9 },
      ],
    });
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement[0].item).toMatchObject({ "@type": "Person", name: "Sam Altman" });
    expect(list.itemListElement[0].item.subjectOf).toMatchObject({
      "@type": "VoteAction",
      result: { "@type": "InteractionCounter", userInteractionCount: 12 },
    });
  });

  it("emits PodcastSeries + Breadcrumb only when topNominees is empty (no empty ItemList ever)", () => {
    const g = buildPodcastSeriesWithNomineesJsonLd({
      siteUrl: SITE,
      podcast: { slug: "p", name: "P", description: "D", image_url: "https://x/p.jpg" },
      topNominees: [],
    });
    const types = g["@graph"].map((n: any) => n["@type"]);
    expect(types).toEqual(["PodcastSeries", "BreadcrumbList"]);
    expect(types).not.toContain("ItemList");
  });
});

describe("buildSpeakerListJsonLd", () => {
  it("emits Person items with sameAs pointing at X handles", () => {
    const g = buildSpeakerListJsonLd({
      siteUrl: SITE,
      pageUrl: `${SITE}/speakers`,
      speakers: [{ x_handle: "sama", display_name: "Sam Altman", image_url: "https://x/s.jpg", votes_count: 12 }],
    });
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.itemListElement[0].item.sameAs).toContain("https://x.com/sama");
  });
});

describe("buildBlogPostingJsonLd", () => {
  it("emits BlogPosting with author and dates", () => {
    const g = buildBlogPostingJsonLd({
      siteUrl: SITE,
      post: {
        slug: "hello",
        title: "Hello",
        description: "Hi",
        author_name: "Ankit",
        published_at: "2026-05-01T00:00:00Z",
        cover_image_url: "https://x/c.jpg",
      },
    });
    const post = g["@graph"].find((n: any) => n["@type"] === "BlogPosting") as any;
    expect(post.headline).toBe("Hello");
    expect(post.author).toMatchObject({ "@type": "Person", name: "Ankit" });
    expect(post.datePublished).toBe("2026-05-01T00:00:00Z");
  });
});

describe("buildBreadcrumbJsonLd", () => {
  it("emits BreadcrumbList with sequential positions", () => {
    const g = buildBreadcrumbJsonLd({
      crumbs: [
        { name: "Home", url: SITE },
        { name: "Podcasts", url: `${SITE}/podcasts` },
        { name: "Dwarkesh" },
      ],
    });
    const bc = g["@graph"][0] as any;
    expect(bc["@type"]).toBe("BreadcrumbList");
    expect(bc.itemListElement.map((n: any) => n.position)).toEqual([1, 2, 3]);
    expect(bc.itemListElement[2].item).toBeUndefined(); // last crumb has no URL
  });
});

describe("buildPersonProfileJsonLd", () => {
  it("emits Person with knowsAbout drawn from podcast titles", () => {
    const g = buildPersonProfileJsonLd({
      siteUrl: SITE,
      profile: { username: "sama", display_name: "Sam Altman", bio: "CEO", image_url: "https://x/s.jpg", x_handle: "sama" },
      podNominations: [
        { podcast: { name: "Dwarkesh Podcast" } },
        { podcast: { name: "Lex Fridman Podcast" } },
      ],
    });
    const person = g["@graph"].find((n: any) => n["@type"] === "Person") as any;
    expect(person.knowsAbout).toContain("Dwarkesh Podcast");
    expect(person.knowsAbout).toContain("Lex Fridman Podcast");
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest lib/seo/__tests__/jsonld.test.ts`
Expected: FAIL with "Cannot find module '../jsonld'"

- [ ] **Step 3: Implement `lib/seo/jsonld.ts`**

```typescript
type Graph = { "@context": "https://schema.org"; "@graph": Array<Record<string, unknown>> };

function nonEmpty<T>(arr: T[], label: string): T[] {
  if (!arr.length) throw new Error(`${label} must be non-empty for JSON-LD output`);
  return arr;
}

export function buildWebSiteJsonLd({ siteUrl }: { siteUrl: string }): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "dLogos",
        description: "Audience-driven podcasting. Vote, nominate, and shape the conversations you want to hear.",
        publisher: { "@type": "Organization", name: "dLogos", url: siteUrl, logo: `${siteUrl}/logo_meta.png` },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${siteUrl}/podcasts?search={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

interface PodcastSummary {
  slug: string;
  name: string;
  description?: string | null;
  image_url?: string | null;
  votes_count?: number;
  nominations_count?: number;
  updated_at?: string;
}

export function buildPodcastListJsonLd({
  siteUrl,
  pageUrl,
  podcasts,
  pageName = "Podcasts on dLogos",
  pageDescription = "Browse podcasts where fans nominate guests, vote on demand, and shape the next episode.",
}: {
  siteUrl: string;
  pageUrl: string;
  podcasts: PodcastSummary[];
  pageName?: string;
  pageDescription?: string;
}): Graph {
  nonEmpty(podcasts, "podcasts");
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": pageUrl, url: pageUrl, name: pageName, description: pageDescription },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#podcasts`,
        name: pageName,
        numberOfItems: podcasts.length,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: podcasts.map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "PodcastSeries",
            "@id": `${siteUrl}/podcasts/${p.slug}#podcast`,
            url: `${siteUrl}/podcasts/${p.slug}`,
            name: p.name,
            description: (p.description || "").replace(/<[^>]*>/g, "").slice(0, 220),
            image: p.image_url || undefined,
            ...(p.updated_at ? { dateModified: p.updated_at } : {}),
            ...(p.votes_count != null
              ? {
                  interactionStatistic: {
                    "@type": "InteractionCounter",
                    interactionType: "https://schema.org/VoteAction",
                    userInteractionCount: p.votes_count,
                  },
                }
              : {}),
          },
        })),
      },
    ],
  };
}

interface NomineeSummary {
  x_handle: string;
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

export function buildPodcastSeriesWithNomineesJsonLd({
  siteUrl,
  podcast,
  topNominees,
}: {
  siteUrl: string;
  podcast: PodcastSummary;
  topNominees: NomineeSummary[];
}): Graph {
  const podcastUrl = `${siteUrl}/podcasts/${podcast.slug}`;
  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "PodcastSeries",
      "@id": `${podcastUrl}#podcast`,
      url: podcastUrl,
      name: podcast.name,
      description: (podcast.description || "").replace(/<[^>]*>/g, "").slice(0, 220),
      image: podcast.image_url || undefined,
      ...(podcast.updated_at ? { dateModified: podcast.updated_at } : {}),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Podcasts", item: `${siteUrl}/podcasts` },
        { "@type": "ListItem", position: 2, name: podcast.name },
      ],
    },
  ];

  // Only emit ItemList when there's actually something in it. An empty
  // ItemList (numberOfItems: 0, itemListElement: []) is worse than no list at
  // all — Google flags it as broken structured data and the audit forbids it.
  if (topNominees.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${podcastUrl}#top-nominees`,
      name: `Top nominated guests for ${podcast.name}`,
      description: `The leading guests that listeners want to hear on ${podcast.name}.`,
      numberOfItems: topNominees.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: topNominees.map((n, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${podcastUrl}/guests/${n.x_handle}`,
        item: {
          "@type": "Person",
          "@id": `${podcastUrl}/guests/${n.x_handle}#person`,
          name: n.display_name,
          image: n.image_url || undefined,
          description: n.bio || undefined,
          sameAs: [`https://x.com/${n.x_handle.replace(/^@/, "")}`],
          subjectOf: {
            "@type": "VoteAction",
            name: `Vote for ${n.display_name} on ${podcast.name}`,
            result: {
              "@type": "InteractionCounter",
              interactionType: "https://schema.org/VoteAction",
              userInteractionCount: n.votes_count,
            },
            target: {
              "@type": "EntryPoint",
              urlTemplate: `${podcastUrl}/guests/${n.x_handle}`,
            },
          },
        },
      })),
    });
  }

  return { "@context": "https://schema.org", "@graph": graph };
}

interface SpeakerSummary {
  x_handle: string;
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

export function buildSpeakerListJsonLd({
  siteUrl,
  pageUrl,
  speakers,
}: {
  siteUrl: string;
  pageUrl: string;
  speakers: SpeakerSummary[];
}): Graph {
  nonEmpty(speakers, "speakers");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": pageUrl,
        url: pageUrl,
        name: "Speakers fans want on podcasts | dLogos",
        description: "Discover speakers and public figures with real listener demand across podcasts.",
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#speakers`,
        numberOfItems: speakers.length,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: speakers.map((s, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${siteUrl}/${s.x_handle.replace(/^@/, "")}`,
          item: {
            "@type": "Person",
            "@id": `${siteUrl}/${s.x_handle.replace(/^@/, "")}#person`,
            name: s.display_name,
            image: s.image_url || undefined,
            description: s.bio || undefined,
            sameAs: [`https://x.com/${s.x_handle.replace(/^@/, "")}`],
            interactionStatistic: {
              "@type": "InteractionCounter",
              interactionType: "https://schema.org/VoteAction",
              userInteractionCount: s.votes_count,
            },
          },
        })),
      },
    ],
  };
}

interface BlogPostSummary {
  slug: string;
  title: string;
  description?: string | null;
  author_name?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  cover_image_url?: string | null;
}

export function buildBlogPostingJsonLd({ siteUrl, post }: { siteUrl: string; post: BlogPostSummary }): Graph {
  const postUrl = `${siteUrl}/blog/${post.slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": postUrl,
        mainEntityOfPage: postUrl,
        headline: post.title,
        description: post.description || undefined,
        image: post.cover_image_url || undefined,
        author: { "@type": "Person", name: post.author_name || "dLogos" },
        publisher: {
          "@type": "Organization",
          name: "dLogos",
          logo: { "@type": "ImageObject", url: `${siteUrl}/logo_meta.png` },
        },
        ...(post.published_at ? { datePublished: post.published_at } : {}),
        ...(post.updated_at ? { dateModified: post.updated_at } : {}),
      },
    ],
  };
}

export function buildBreadcrumbJsonLd({ crumbs }: { crumbs: Array<{ name: string; url?: string }> }): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.name,
          ...(c.url ? { item: c.url } : {}),
        })),
      },
    ],
  };
}

interface ProfileSummary {
  username: string;
  x_handle?: string | null;
  display_name: string;
  bio?: string | null;
  image_url?: string | null;
}

export function buildPersonProfileJsonLd({
  siteUrl,
  profile,
  podNominations,
}: {
  siteUrl: string;
  profile: ProfileSummary;
  podNominations: Array<{ podcast?: { name?: string } | null }>;
}): Graph {
  const profileUrl = `${siteUrl}/${profile.username.replace(/^@/, "")}`;
  const knowsAbout = podNominations
    .map((n) => n.podcast?.name)
    .filter((n): n is string => !!n);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": profileUrl,
        url: profileUrl,
        mainEntity: { "@id": `${profileUrl}#person` },
      },
      {
        "@type": "Person",
        "@id": `${profileUrl}#person`,
        name: profile.display_name,
        url: profileUrl,
        image: profile.image_url || undefined,
        description: profile.bio || undefined,
        ...(profile.x_handle
          ? { sameAs: [`https://x.com/${profile.x_handle.replace(/^@/, "")}`] }
          : {}),
        ...(knowsAbout.length ? { knowsAbout } : {}),
      },
    ],
  };
}

export function mergeJsonLdGraphs(...graphs: Graph[]): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": graphs.flatMap((g) => g["@graph"]),
  };
}
```

- [ ] **Step 4: Implement `JsonLdScript.tsx`**

```tsx
import Head from "next/head";
import React from "react";

export function JsonLdScript({ graph }: { graph: object }) {
  return (
    <Head>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
      />
    </Head>
  );
}
```

- [ ] **Step 5: Run the test and watch it pass**

Run: `npx jest lib/seo/__tests__/jsonld.test.ts`
Expected: PASS (7+ tests)

- [ ] **Step 6: Commit Phase 0**

```bash
git add lib/seo/jsonld.ts lib/seo/__tests__/jsonld.test.ts lib/seo/JsonLdScript.tsx
git commit -m "feat(seo): typed JSON-LD @graph builders with non-empty list guards"
```

---

## Phase 0.5 — Profile URL canonicalization

**Why this exists:** the codebase has two URL forms for the same profile resource. Sitemaps already use `/profiles/:username` — verified at [pages/api/sitemap-speakers.xml.ts:122](pages/api/sitemap-speakers.xml.ts:122) (`<loc>${baseUrl}/profiles/${encodeURIComponent(speaker.username)}</loc>`). UI components use root rewrites — `/sama` via `next.config.js` rewrite at [next.config.js:240](next.config.js:240). Both forms serve the same content, but Google indexes them as duplicates because nothing tells the crawler which one is canonical.

**Decision: `/profiles/:username` is the canonical form.** It matches the existing sitemap, makes the URL self-describing, and avoids collisions with future top-level routes. The root rewrite stays so old `/sama` links keep working — it just becomes a non-canonical alias.

This phase must land BEFORE Phases 3, 5, 6 because those phases emit new SSR profile links that need to use the helper.

### Task 0.5.1: Add the `profileUrl` helper

**Files:**
- Create: `lib/seo/profileUrl.ts`
- Create: `lib/seo/__tests__/profileUrl.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// lib/seo/__tests__/profileUrl.test.ts
import { profileUrl, profileUrlAbsolute } from "../profileUrl";

jest.mock("@/lib/seo", () => ({ SITE_URL: "https://dlogos.xyz" }));

describe("profileUrl", () => {
  it("strips leading @ and lowercases", () => {
    expect(profileUrl("@SAMA")).toBe("/profiles/sama");
    expect(profileUrl("Sama")).toBe("/profiles/sama");
  });

  it("URL-encodes uncommon characters", () => {
    expect(profileUrl("user.name")).toBe("/profiles/user.name");
    expect(profileUrl("name with space")).toBe("/profiles/name%20with%20space");
  });

  it("returns the bare /profiles list for falsy input (used as fallback)", () => {
    expect(profileUrl(null)).toBe("/profiles");
    expect(profileUrl(undefined)).toBe("/profiles");
    expect(profileUrl("")).toBe("/profiles");
  });
});

describe("profileUrlAbsolute", () => {
  it("prefixes with the site URL", () => {
    expect(profileUrlAbsolute("sama")).toBe("https://dlogos.xyz/profiles/sama");
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest lib/seo/__tests__/profileUrl.test.ts`
Expected: FAIL with "Cannot find module '../profileUrl'"

- [ ] **Step 3: Implement the helper**

```typescript
// lib/seo/profileUrl.ts
import { SITE_URL } from "@/lib/seo";

/**
 * Canonical profile URL form on dLogos. The root-rewrite (`/sama`) still
 * works for back-compat (see next.config.js), but every internal link and
 * structured-data emission must use this helper so Google sees one URL
 * per resource. Sitemaps already use this form.
 */
export function profileUrl(handleOrUsername: string | null | undefined): string {
  if (!handleOrUsername) return "/profiles";
  const clean = String(handleOrUsername).replace(/^@/, "").toLowerCase();
  if (!clean) return "/profiles";
  return `/profiles/${encodeURIComponent(clean)}`;
}

export function profileUrlAbsolute(handleOrUsername: string | null | undefined): string {
  return `${SITE_URL}${profileUrl(handleOrUsername)}`;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx jest lib/seo/__tests__/profileUrl.test.ts`
Expected: PASS (4 tests)

### Task 0.5.2: Sweep internal links to use the helper

**Files:**
- Modify (verified callsites):
  - `pages/speakers/index.tsx` — lines 184, 636, 657, 682
  - `components/SearchOverlay.tsx` — line 943
  - `components/TopNavbar.tsx` — line 274
  - `components/MobileMenu.tsx` — line 247
  - `components/engage/EngageModal.tsx` — line 953
  - `components/explore/TrendingGuestsScroller.tsx` — line 125
  - `components/nomination/HeroSection.tsx` — line 179

- [ ] **Step 1: Re-discover all root-profile href callsites (line numbers may drift)**

```bash
grep -rn 'href={`/${' --include="*.tsx" --include="*.ts" 2>/dev/null \
  | grep -v node_modules | grep -v .next \
  | grep -iE "extractname|x_handle|kol|speaker|username|profile|spotlight"
```

Expected: 10-12 hits across `pages/`, `components/`. (Prototypes under `prototypes/` may also appear — leave those for the prototype owner; comment indicates they're not in production.)

- [ ] **Step 2: Replace each callsite with the helper**

For each hit, replace patterns like:

```tsx
// Before
<NextLink href={`/${profileSlug}`}>...</NextLink>
<NextLink href={`/${(spotlightProfile.username || spotlightProfile.x_handle || "").replace("@", "")}`}>...</NextLink>
<NextLink href={`/${extractNameFromXHandle(nominationData.speaker.handle)}`}>...</NextLink>
```

With:

```tsx
import { profileUrl } from "@/lib/seo/profileUrl";

<NextLink href={profileUrl(profileSlug)}>...</NextLink>
<NextLink href={profileUrl(spotlightProfile.username || spotlightProfile.x_handle)}>...</NextLink>
<NextLink href={profileUrl(nominationData.speaker.handle)}>...</NextLink>
```

The helper handles the `@` strip, the lowercase, and the `/profiles/` prefix. Each replacement is one line of import + one line of href.

- [ ] **Step 3: Verify no root-profile hrefs remain in production code**

```bash
grep -rn 'href={`/${' --include="*.tsx" --include="*.ts" 2>/dev/null \
  | grep -v node_modules | grep -v .next | grep -v prototypes/ \
  | grep -iE "extractname|x_handle|kol|speaker|username|profile|spotlight"
```

Expected: zero hits. If any remain that aren't profile links (e.g. `/${slug}` for a podcast), leave them — the grep is intentionally broad and will produce false positives that you should manually triage.

- [ ] **Step 4: Smoke-test that the rewrite still serves the page**

```bash
/usr/bin/curl -sI http://localhost:3100/sama | head -1
/usr/bin/curl -sI http://localhost:3100/profiles/sama | head -1
```

Expected: both return `HTTP/1.1 200 OK`. The first hits the rewrite, the second hits the canonical form directly.

### Task 0.5.3: Tighten the audit's `PROFILE_LINK_RE`

**Files:**
- Modify: `scripts/aeo-audit/expectations.ts`

- [ ] **Step 1: Make the regex strict to `/profiles/:username` only**

Find the line that defines `PROFILE_LINK_RE` and replace:

```typescript
// Before
const PROFILE_LINK_RE = /href="\/(?:profiles\/)?[a-z0-9_]{2,}(?:[\/?"#])/i;

// After
const PROFILE_LINK_RE = /href="\/profiles\/[a-z0-9_-]{2,}(?:[\/?"#])/i;
```

Now the audit fails for any page that still emits root-form profile links. This is the lock that keeps the canon honest going forward.

- [ ] **Step 2: Run the audit; failures confirm the lock works**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: Any page that still has root-form `/sama`-style links will fail `mustContain` for `PROFILE_LINK_RE`. After Task 0.5.2 sweep, this should be empty for `home`/`speakers-list`. If it isn't, find the missed callsite.

### Task 0.5.4: Update JSON-LD builders to emit canonical profile URLs

**Files:**
- Modify: `lib/seo/jsonld.ts`
- Modify: `lib/seo/__tests__/jsonld.test.ts`

- [ ] **Step 1: Update the failing-test expectations**

In `lib/seo/__tests__/jsonld.test.ts`, the `buildSpeakerListJsonLd` test currently asserts `sameAs` only. Add a new expectation that the `ListItem.url` and the inner `Person["@id"]` both use the `/profiles/` form:

```typescript
describe("buildSpeakerListJsonLd", () => {
  it("emits Person items with sameAs pointing at X handles", () => { /* unchanged */ });

  it("uses the canonical /profiles/:username URL form for Person URLs and @id", () => {
    const g = buildSpeakerListJsonLd({
      siteUrl: SITE,
      pageUrl: `${SITE}/speakers`,
      speakers: [{ x_handle: "sama", display_name: "Sam Altman", image_url: null, votes_count: 12 }],
    });
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.itemListElement[0].url).toBe(`${SITE}/profiles/sama`);
    expect(list.itemListElement[0].item["@id"]).toBe(`${SITE}/profiles/sama#person`);
  });
});

describe("buildPersonProfileJsonLd", () => {
  it("emits Person with knowsAbout drawn from podcast titles", () => { /* unchanged */ });

  it("uses /profiles/:username for ProfilePage URL and Person @id", () => {
    const g = buildPersonProfileJsonLd({
      siteUrl: SITE,
      profile: { username: "sama", display_name: "Sam Altman", x_handle: "sama" },
      podNominations: [],
    });
    const profilePage = g["@graph"].find((n: any) => n["@type"] === "ProfilePage") as any;
    const person = g["@graph"].find((n: any) => n["@type"] === "Person") as any;
    expect(profilePage["@id"]).toBe(`${SITE}/profiles/sama`);
    expect(profilePage.url).toBe(`${SITE}/profiles/sama`);
    expect(person["@id"]).toBe(`${SITE}/profiles/sama#person`);
    expect(person.url).toBe(`${SITE}/profiles/sama`);
  });
});
```

- [ ] **Step 2: Run the new tests and watch them fail**

Run: `npx jest lib/seo/__tests__/jsonld.test.ts -t "canonical /profiles"`
Expected: FAIL — current builders emit `${siteUrl}/${handle}` (root form).

- [ ] **Step 3: Update the builders to use the helper**

Add an import at the top of `lib/seo/jsonld.ts`:

```typescript
import { profileUrl } from "@/lib/seo/profileUrl";
```

In `buildSpeakerListJsonLd`, replace:

```typescript
url: `${siteUrl}/${s.x_handle.replace(/^@/, "")}`,
item: {
  "@type": "Person",
  "@id": `${siteUrl}/${s.x_handle.replace(/^@/, "")}#person`,
  // ...
},
```

with:

```typescript
url: `${siteUrl}${profileUrl(s.x_handle)}`,
item: {
  "@type": "Person",
  "@id": `${siteUrl}${profileUrl(s.x_handle)}#person`,
  // ...
},
```

In `buildPersonProfileJsonLd`, replace the `profileUrl` local constant:

```typescript
// Before
const profileUrlLocal = `${siteUrl}/${profile.username.replace(/^@/, "")}`;
```

with a call to the helper (rename the local to avoid shadowing the import):

```typescript
const url = `${siteUrl}${profileUrl(profile.username || profile.x_handle)}`;
```

Then update the four downstream references inside the function body that used `profileUrlLocal` to use `url`. The Person `@id` becomes `${url}#person`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest lib/seo/__tests__/jsonld.test.ts`
Expected: PASS (all builder tests, including the two new canonical-URL tests)

### Task 0.5.5: Make `/profiles/:username` the canonical link tag

**Files:**
- Modify: `pages/profiles/[username].tsx`

- [ ] **Step 1: Verify or add the canonical link**

Inspect what `pages/profiles/[username].tsx` currently emits in `<Head>`. If it relies on `SEOHead`'s default canonical (which is the request URL), then a visitor landing via `/sama` will get `<link rel="canonical" href="/sama">` — wrong. We want canonical pinned to `/profiles/{username}`.

If the page uses `<SEOHead {...someConfig} />`, ensure `someConfig.canonical` is set to the canonical form:

```tsx
import { profileUrlAbsolute } from "@/lib/seo/profileUrl";

const canonicalUrl = profileUrlAbsolute(profile?.username || profile?.x_handle);

<SEOHead
  title={...}
  description={...}
  canonical={canonicalUrl}
  url={canonicalUrl}
/>
```

If the page renders `<Head>` directly without `SEOHead`, add `<link rel="canonical" href={canonicalUrl} />` inside that block.

- [ ] **Step 2: Verify with curl**

```bash
/usr/bin/curl -s http://localhost:3100/sama | grep -oE '<link[^>]*rel="canonical"[^>]*>'
/usr/bin/curl -s http://localhost:3100/profiles/sama | grep -oE '<link[^>]*rel="canonical"[^>]*>'
```

Expected: both responses include `rel="canonical" href="...dlogos.xyz/profiles/sama"`. Both URLs now consolidate to one canonical.

### Task 0.5.6: Commit Phase 0.5

```bash
git add lib/seo/profileUrl.ts lib/seo/__tests__/profileUrl.test.ts lib/seo/jsonld.ts lib/seo/__tests__/jsonld.test.ts scripts/aeo-audit/expectations.ts pages/speakers/index.tsx components/SearchOverlay.tsx components/TopNavbar.tsx components/MobileMenu.tsx components/engage/EngageModal.tsx components/explore/TrendingGuestsScroller.tsx components/nomination/HeroSection.tsx pages/profiles/[username].tsx
git commit -m "feat(seo): canonicalize profile URLs on /profiles/:username"
```

> **Optional follow-up (not in this plan):** convert the root rewrite at [next.config.js:240](next.config.js:240) to a 301 redirect. That fully consolidates the link graph at the HTTP layer instead of relying on the canonical tag. Defer because it changes external behavior — anyone with bookmarked `/sama` links gets a redirect hop. The canonical tag is enough to consolidate Google's index.

---

## Phase 1 — `/podcasts` list (lowest-risk, fastest win)

The page already SSRs trending + emerging + editor's pick. The only AEO gap is missing JSON-LD and zero-counter rendering.

### Task 1.1: Inject `CollectionPage` + `ItemList` JSON-LD

**Files:**
- Modify: `pages/podcasts/index.tsx`

- [ ] **Step 1: Add a failing audit assertion**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `podcasts-list` row reports `missing JSON-LD @type "CollectionPage"`. Exit code 1.

- [ ] **Step 2: Wire the builder into the page**

In `pages/podcasts/index.tsx`, add an import at the top (after existing SEO imports):

```typescript
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildPodcastListJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";
```

Inside `PodcastsPage(...)`, immediately after the existing `<SEOHead {...PAGE_SEO.podcasts} />` render, build the graph and emit it:

```tsx
{(() => {
  const items = [...serverTrendingPodcasts, ...emergingPodcasts]
    .filter((p, i, self) => i === self.findIndex((q) => q.id === p.id))
    .slice(0, 24);
  if (!items.length) return null;
  return (
    <JsonLdScript
      graph={buildPodcastListJsonLd({
        siteUrl: SITE_URL,
        pageUrl: `${SITE_URL}/podcasts`,
        podcasts: items.map((p) => ({
          slug: p.slug,
          name: p.name,
          description: p.description,
          image_url: p.image_url,
          votes_count: p.votes_count,
          nominations_count: p.nominations_count,
        })),
      })}
    />
  );
})()}
```

- [ ] **Step 3: Re-run the audit and watch it pass**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `podcasts-list` row passes. Exit code 0 (other routes may still fail — that's expected for this phase).

- [ ] **Step 4: Commit**

```bash
git add pages/podcasts/index.tsx
git commit -m "feat(seo): emit CollectionPage + ItemList JSON-LD on /podcasts"
```

---

## Phase 2 — `/podcasts/[slug]` populated `ItemList` and SSR'd nominees

The page currently SSRs a `PodcastSeries` JSON-LD, but with `numberOfItems: 0` and `itemListElement: []`. The body shows `0` votes and no nominee names. We need to load top nominees server-side and emit them in both HTML and JSON-LD.

### Task 2.1: Add `loadPodcastDetailWithTopNominees`

**Files:**
- Create: `lib/load-podcast-detail.ts`
- Create: `lib/__tests__/load-podcast-detail.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// lib/__tests__/load-podcast-detail.test.ts
import { loadPodcastDetailWithTopNominees } from "../load-podcast-detail";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

jest.mock("@/services/backendAuthService");

function mockSupabase({ podcast, nominations, topics }: { podcast: any; nominations: any[]; topics: any[] }) {
  const supabase = {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: podcast, error: null }),
    }),
    rpc: jest.fn().mockImplementation((name: string) => {
      if (name === "get_podcast_nomination_votes") return Promise.resolve({ data: nominations, error: null });
      if (name === "get_topics_with_stats") return Promise.resolve({ data: topics, error: null });
      return Promise.resolve({ data: null, error: { message: `unmocked rpc ${name}` } });
    }),
  };
  (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
}

describe("loadPodcastDetailWithTopNominees", () => {
  it("returns podcast + topNominees ordered by votes_count desc + topTopics", async () => {
    mockSupabase({
      podcast: { id: "p1", slug: "p", name: "P", image_url: "img", description: "d" },
      nominations: [
        { x_handle: "@dario", votes_count: 9, nominee: { x_handle: "@dario", first_name: "Dario", last_name: "Amodei", image_url: "d.jpg", bio: "b" } },
        { x_handle: "@sama", votes_count: 12, nominee: { x_handle: "@sama", first_name: "Sam", last_name: "Altman", image_url: "s.jpg", bio: "b" } },
      ],
      topics: [
        { id: "t1", title: "Will AGI be aligned by 2030?", type: "question", upvotes_count: 7 },
        { id: "t2", title: "Compute scaling has not slowed down", type: "statement", upvotes_count: 5 },
      ],
    });

    const result = await loadPodcastDetailWithTopNominees("p", { topN: 10, topicsN: 3 });

    expect(result.podcast?.slug).toBe("p");
    expect(result.topNominees.map((n) => n.x_handle)).toEqual(["sama", "dario"]); // sorted desc
    expect(result.topNominees[0].votes_count).toBe(12);
    expect(result.topNominees[0].display_name).toBe("Sam Altman");
    expect(result.totalVoteCount).toBe(21);
    expect(result.topTopics).toHaveLength(2);
    expect(result.topTopics[0]).toMatchObject({ title: "Will AGI be aligned by 2030?", type: "question" });
  });

  it("returns empty arrays when no nominations or topics exist", async () => {
    mockSupabase({
      podcast: { id: "p1", slug: "p", name: "P" },
      nominations: [],
      topics: [],
    });
    const r = await loadPodcastDetailWithTopNominees("p");
    expect(r.topNominees).toEqual([]);
    expect(r.totalVoteCount).toBe(0);
    expect(r.topTopics).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest lib/__tests__/load-podcast-detail.test.ts`
Expected: FAIL with "Cannot find module '../load-podcast-detail'"

- [ ] **Step 3: Implement the loader**

```typescript
// lib/load-podcast-detail.ts
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { loadPodcastBySlug } from "@/lib/load-podcasts";
import type { Podcast } from "@/interfaces/podcast";

export interface TopNominee {
  x_handle: string; // canonical: lowercase no-@
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

export interface TopTopic {
  id: string;
  title: string;
  type: "statement" | "question";
  upvotes_count: number;
}

export interface PodcastDetailWithNominees {
  podcast: Podcast | null;
  topNominees: TopNominee[];
  totalVoteCount: number;
  topTopics: TopTopic[];
}

function displayNameFromNominee(n: any): string {
  if (n?.first_name && n?.last_name) return `${n.first_name} ${n.last_name}`;
  if (n?.first_name) return n.first_name;
  if (n?.x_handle) return n.x_handle.replace(/^@/, "");
  return "Guest";
}

export async function loadPodcastDetailWithTopNominees(
  slug: string,
  opts: { topN?: number; topicsN?: number } = {},
): Promise<PodcastDetailWithNominees> {
  const topN = opts.topN ?? 10;
  const topicsN = opts.topicsN ?? 3;
  const podcast = await loadPodcastBySlug(slug);
  if (!podcast) return { podcast: null, topNominees: [], totalVoteCount: 0, topTopics: [] };

  const supabase = createBackendSupabaseClient();

  // Fetch nominations + top topics in parallel — both are scoped to this podcast.
  const [nominationsRes, topicsRes] = await Promise.allSettled([
    supabase.rpc("get_podcast_nomination_votes", {
      p_podcast_id: podcast.id,
      p_group_by_x_handle: true,
      p_group_by_voter: false,
      p_nominations_per_page: topN,
      p_include_nominee: true,
      p_include_voter: false,
      p_include_votes: false,
    }),
    // Top topics across all nominees on this podcast — surfaces community
    // discussion as crawlable text. p_speaker_x_handle: null = podcast-wide.
    supabase.rpc("get_topics_with_stats", {
      p_nomination_id: null,
      p_podcast_id: podcast.id,
      p_speaker_x_handle: null,
      p_type: null,
      p_sort: "most_upvoted",
      p_trending_days: 30,
      p_limit: topicsN,
      p_offset: 0,
      p_user_id: null,
    }),
  ]);

  const nominations =
    nominationsRes.status === "fulfilled" && !nominationsRes.value.error
      ? (nominationsRes.value.data as any[]) || []
      : [];
  const topicsData =
    topicsRes.status === "fulfilled" && !topicsRes.value.error
      ? (topicsRes.value.data as any[]) || []
      : [];

  const topNominees: TopNominee[] = nominations
    .filter((row: any) => row?.x_handle && row?.nominee)
    .map((row: any) => ({
      x_handle: String(row.x_handle).replace(/^@/, "").toLowerCase(),
      display_name: displayNameFromNominee(row.nominee),
      image_url: row.nominee?.image_url ?? null,
      bio: row.nominee?.bio ?? null,
      votes_count: Number(row.votes_count) || 0,
    }))
    .sort((a, b) => b.votes_count - a.votes_count);

  const totalVoteCount = topNominees.reduce((acc, n) => acc + n.votes_count, 0);

  const topTopics: TopTopic[] = topicsData
    .filter((t: any) => t?.id && t?.title)
    .map((t: any) => ({
      id: String(t.id),
      title: String(t.title),
      type: t.type === "question" ? "question" : "statement",
      upvotes_count: Number(t.upvotes_count) || 0,
    }));

  return { podcast, topNominees, totalVoteCount, topTopics };
}
```

> **RPC sanity-check micro-step:** `get_topics_with_stats` is the same RPC the guest page already uses (verified at [pages/podcasts/[slug]/guests/[xHandle]/index.tsx:736](pages/podcasts/[slug]/guests/[xHandle]/index.tsx:736)). When called with `p_speaker_x_handle: null`, the RPC behavior must aggregate across all guests on the podcast. If it instead returns rows scoped to a specific guest only when handle is non-null and an empty set otherwise, fall back to a direct query: `from("topics").select("id, title, type, upvotes_count").eq("podcast_id", podcast.id).order("upvotes_count", { ascending: false }).limit(topicsN)`. Verify by running `npm run dev`, opening `/api/v2/...` or just `console.log` from inside the loader once.

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx jest lib/__tests__/load-podcast-detail.test.ts`
Expected: PASS (2 tests)

### Task 2.2: Wire the loader into the page and inject populated JSON-LD

**Files:**
- Modify: `pages/podcasts/[slug]/index.tsx`
- Modify: `components/podcast/v3/V3PodcastPage.tsx`

- [ ] **Step 1: Modify `getServerSideProps` to call the new loader**

In `pages/podcasts/[slug]/index.tsx`, replace `const podcast = await loadPodcastBySlug(slugValue);` with:

```typescript
import { loadPodcastDetailWithTopNominees } from "@/lib/load-podcast-detail";
// ...inside getServerSideProps:
const { podcast, topNominees, totalVoteCount, topTopics } =
  await loadPodcastDetailWithTopNominees(slugValue, { topN: 10, topicsN: 3 });
```

Add to the returned `props`:

```typescript
initialTopNominees: topNominees,
initialTotalVoteCount: totalVoteCount,
initialTopTopics: topTopics,
```

Update the `PodcastDetailPageProps` interface to include all three new fields, and pass them down to `V3PodcastPage`:

```tsx
<V3PodcastPage
  podcast={podcast}
  initialUrl={initialUrl}
  shareImageUrl={shareImageUrl}
  initialPodcastLinks={initialPodcastLinks}
  initialTopNominees={initialTopNominees}
  initialTotalVoteCount={initialTotalVoteCount}
  initialTopTopics={initialTopTopics}
  // ...rest unchanged
/>
```

- [ ] **Step 2: Render the SSR nominee list inside V3PodcastPage**

Open `components/podcast/v3/V3PodcastPage.tsx`. Add the new props to its interface, then inside the JSX (placement: inside the same wrapper that currently shows `GUEST NOMINATIONS / TOTAL VOTES`, before any client-only sections):

```tsx
{initialTopNominees && initialTopNominees.length > 0 && (
  <section
    aria-labelledby="ssr-top-nominees"
    className="mt-6"
    data-testid="ssr-top-nominees"
  >
    <h2 id="ssr-top-nominees" className="font-author text-xl font-bold mb-3">
      Top nominees on {podcast?.name ?? "this podcast"}
    </h2>
    <ol className="space-y-2">
      {initialTopNominees.map((n, i) => (
        <li key={n.x_handle}>
          <a
            href={`/podcasts/${podcast?.slug}/guests/${n.x_handle}`}
            className="flex items-center gap-3 p-2 rounded hover:bg-gray-50 dark:hover:bg-white/5"
          >
            <span className="font-mono text-gray-500 w-6 text-right">{i + 1}.</span>
            <span className="font-medium">{n.display_name}</span>
            <span className="text-sm text-gray-500">
              {n.votes_count} vote{n.votes_count === 1 ? "" : "s"}
            </span>
          </a>
        </li>
      ))}
    </ol>
  </section>
)}

{initialTopTopics && initialTopTopics.length > 0 && (
  <section
    aria-labelledby="ssr-top-topics"
    className="mt-6"
    data-testid="ssr-top-topics"
  >
    <h2 id="ssr-top-topics" className="font-author text-xl font-bold mb-3">
      What listeners want discussed on {podcast?.name ?? "this podcast"}
    </h2>
    <ul className="space-y-2">
      {initialTopTopics.map((t) => (
        <li key={t.id} className="flex items-start gap-2">
          <span className="text-gray-500 text-sm uppercase tracking-wide">
            {t.type === "question" ? "Q" : "T"}
          </span>
          <span>{t.title}</span>
          {t.upvotes_count > 0 && (
            <span className="text-sm text-gray-500">— {t.upvotes_count} upvotes</span>
          )}
        </li>
      ))}
    </ul>
  </section>
)}
```

(Replace any client-only counter element that currently emits `0` with `{initialTotalVoteCount}` so the SSR HTML always shows the real total.)

- [ ] **Step 3: Inject the populated JSON-LD**

In `pages/podcasts/[slug]/index.tsx`, after the existing `<SEOHead .../>` (or wherever the current JSON-LD lives — search for `application/ld+json` in the file), replace the existing podcast JSON-LD block with:

```tsx
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildPodcastSeriesWithNomineesJsonLd } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";

// inside the JSX, alongside SEOHead:
{podcast && (
  <JsonLdScript
    graph={buildPodcastSeriesWithNomineesJsonLd({
      siteUrl: SITE_URL,
      podcast: {
        slug: podcast.slug,
        name: podcast.name,
        description: podcast.description,
        image_url: podcast.image_url,
        updated_at: podcast.updated_at,
      },
      topNominees: initialTopNominees,
    })}
  />
)}
```

If the existing inline JSON-LD lives in a sub-component (search for `"PodcastSeries"` and `"@graph"` under `components/podcast/v3/`), delete the inline emitter — the new builder is the single source of truth.

- [ ] **Step 4: Add a smoke test for the page's `getServerSideProps` shape**

`pages/podcasts/[slug]/__tests__/getServerSideProps.test.ts`:

```typescript
import { getServerSideProps } from "../index";

jest.mock("@/lib/load-podcast-detail", () => ({
  loadPodcastDetailWithTopNominees: jest.fn().mockResolvedValue({
    podcast: { id: "p1", slug: "p", name: "P", image_url: "img", updated_at: "2026-05-01T00:00:00Z", page_config: null },
    topNominees: [
      { x_handle: "sama", display_name: "Sam Altman", image_url: "s.jpg", bio: null, votes_count: 12 },
    ],
    totalVoteCount: 12,
  }),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ order: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }) }) }) }) }) }),
  }),
}));

it("returns initialTopNominees on the props", async () => {
  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);
  expect(r.props.initialTopNominees).toHaveLength(1);
  expect(r.props.initialTopNominees[0].display_name).toBe("Sam Altman");
  expect(r.props.initialTotalVoteCount).toBe(12);
});
```

- [ ] **Step 5: Run all touched tests**

Run: `npx jest lib/__tests__/load-podcast-detail.test.ts pages/podcasts/[slug]/__tests__/getServerSideProps.test.ts`
Expected: PASS

- [ ] **Step 6: Re-run the audit and watch the page pass**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_ROUTE=podcast-dwarkesh AEO_STRICT=1 npm run aeo:audit`
Expected: `podcast-dwarkesh` no longer reports `"numberOfItems": 0` or empty itemListElement; PodcastSeries / ItemList / BreadcrumbList all present for every UA.

- [ ] **Step 7: Commit**

```bash
git add lib/load-podcast-detail.ts lib/__tests__/load-podcast-detail.test.ts pages/podcasts/[slug]/index.tsx pages/podcasts/[slug]/__tests__/getServerSideProps.test.ts components/podcast/v3/V3PodcastPage.tsx
git commit -m "feat(seo): SSR top nominees on podcast page and populate JSON-LD ItemList"
```

---

## Phase 2.5 — Guest page bot path overhaul (highest-impact AEO fix)

**Why this exists:** with `Googlebot` UA the guest page returns 131 words / 0 H1; with a normal UA the same URL returns 743 words / 2 H1. The cause is `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:894` returning `<GuestBotPage />` (head-only, no body) when `isBot()` matches. **Option A** deletes that fork — bots and users get the same `GuestUserPage` SSR HTML. Per-platform OG image variation is preserved by branching only the `imageUrl` value inside `getServerSideProps`, not the React tree. `Cache-Control: private, no-store` is already set on this page so per-UA divergence is safe.

### Task 2.5.1: Add `pickImageVariantForUA` pure helper

**Files:**
- Create: `lib/seo/imageForUserAgent.ts`
- Create: `lib/seo/__tests__/imageForUserAgent.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// lib/seo/__tests__/imageForUserAgent.test.ts
import { pickImageVariantForUA, ShareImageVariant } from "../imageForUserAgent";

describe("pickImageVariantForUA", () => {
  it("returns 'gd' for empty/unknown UA when no template param overrides", () => {
    expect(pickImageVariantForUA("", null)).toBe("gd");
    expect(pickImageVariantForUA("Mozilla/5.0 (Macintosh)", null)).toBe("gd");
  });

  it("honors a valid template param even for bot UAs (admin override wins)", () => {
    expect(pickImageVariantForUA("Twitterbot/1.0", "td2")).toBe("td2");
  });

  it("ignores an invalid template param", () => {
    expect(pickImageVariantForUA("", "BOGUS" as ShareImageVariant)).toBe("gd");
  });

  it("maps Twitterbot to its variant", () => {
    expect(pickImageVariantForUA("Mozilla/5.0 (compatible; Twitterbot/1.0)", null)).toBe("td");
  });

  it("maps facebookexternalhit and facebot to fb variant", () => {
    expect(pickImageVariantForUA("facebookexternalhit/1.1 (+http://fb.com/externalhit_uatext.php)", null)).toBe("fb");
    expect(pickImageVariantForUA("facebot", null)).toBe("fb");
  });

  it("maps LinkedInBot to li variant", () => {
    expect(pickImageVariantForUA("LinkedInBot/1.0 (compatible; Mozilla/5.0)", null)).toBe("li");
  });

  it("maps Slackbot to sl variant", () => {
    expect(pickImageVariantForUA("Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", null)).toBe("sl");
  });

  it("falls back to 'gd' for generic search/LLM crawlers", () => {
    expect(pickImageVariantForUA("Mozilla/5.0 (compatible; Googlebot/2.1)", null)).toBe("gd");
    expect(pickImageVariantForUA("GPTBot/1.0", null)).toBe("gd");
    expect(pickImageVariantForUA("ClaudeBot/1.0", null)).toBe("gd");
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest lib/seo/__tests__/imageForUserAgent.test.ts`
Expected: FAIL with "Cannot find module '../imageForUserAgent'"

- [ ] **Step 3: Implement the helper**

```typescript
// lib/seo/imageForUserAgent.ts

/**
 * Share-image variants generated by lib/share-templates/storage.ts.
 * Keep in sync with isValidShareParam() in pages/podcasts/[slug]/guests/[xHandle]/index.tsx.
 */
export type ShareImageVariant = "gd" | "ld" | "dd" | "td" | "td2" | "fb" | "li" | "sl";

const VALID_VARIANTS: ReadonlySet<ShareImageVariant> = new Set([
  "gd", "ld", "dd", "td", "td2", "fb", "li", "sl",
]);

/**
 * Choose the best OG image variant for a given crawler.
 *
 * Precedence:
 *   1. An explicit, valid `?t=` template param (admin/share override) — always wins.
 *   2. Platform-specific match on User-Agent (Twitter, Facebook, LinkedIn, Slack).
 *   3. Fallback to the generic "gd" variant for everything else (Googlebot, GPTBot,
 *      ClaudeBot, PerplexityBot, real users on first paint).
 */
export function pickImageVariantForUA(
  userAgent: string | null | undefined,
  templateParam: string | null | undefined,
): ShareImageVariant {
  if (templateParam && VALID_VARIANTS.has(templateParam as ShareImageVariant)) {
    return templateParam as ShareImageVariant;
  }
  const ua = (userAgent || "").toLowerCase();
  if (/twitterbot/.test(ua)) return "td";
  if (/facebookexternalhit|facebot/.test(ua)) return "fb";
  if (/linkedinbot/.test(ua)) return "li";
  if (/slackbot/.test(ua)) return "sl";
  return "gd";
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx jest lib/seo/__tests__/imageForUserAgent.test.ts`
Expected: PASS (7 tests)

> **Verification micro-step:** the new variants `fb`, `li`, `sl` may not exist in `lib/share-templates/storage.ts` yet. Run `grep -n "isValidShareParam\|SHARE_TEMPLATE" lib/share-templates/storage.ts pages/podcasts/[slug]/guests/[xHandle]/index.tsx` to see the current allowed list. If the rendering pipeline doesn't generate `fb`/`li`/`sl`, the existing `getGuestShareImageUrl` will return null for those variants and the call site (next task) will fall back to `gd`. That's acceptable — the helper is forward-compatible; we ship the actual platform-specific renders in a follow-up.

### Task 2.5.2: Wire the helper into `getServerSideProps` and remove the bot fork

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

- [ ] **Step 1: Capture the failing audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `[googlebot] guest-sama-on-dwarkesh` row reports `words 131 < 700`, `h1Count 0 !== 1`, missing JSON-LD `WebPage`/`Person`/etc. (Even though JSON-LD is technically present in the head, the assertion looks at our parser; if the bot path emits the same head it'll pass that part — but the body thresholds will fail definitively.)

- [ ] **Step 2: Replace the inline `imageUrl` selection**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, find the existing block (around line 793 in the read we did earlier):

```typescript
// Use share image as primary OG image, fall back to high-res nominee avatar
// If ?t= param provided and valid, use that variant; otherwise use default (gd)
const shareParam = templateParam && isValidShareParam(templateParam) ? templateParam : "gd";
const imageUrl = getGuestShareImageUrl(podcast.slug, formattedHandle, shareParam)
  ?? (nominee.image_url ? getHighResTwitterAvatar(nominee.image_url) : "");
```

Replace with:

```typescript
import { pickImageVariantForUA } from "@/lib/seo/imageForUserAgent";

// (inside getServerSideProps, replacing the block above)
const shareParam = pickImageVariantForUA(req.headers["user-agent"], templateParam);
// Try the chosen variant; if that variant isn't generated yet, fall back to "gd",
// then to the nominee's high-res avatar. Order matters: never return "" for the
// OG image — empty og:image triggers an image_misconfigured warning in Search Console.
const imageUrl =
  getGuestShareImageUrl(podcast.slug, formattedHandle, shareParam)
  ?? getGuestShareImageUrl(podcast.slug, formattedHandle, "gd")
  ?? (nominee.image_url ? getHighResTwitterAvatar(nominee.image_url) : `${baseUrl}/logo_meta.png`);
```

Also add a `Vary: User-Agent` header alongside the existing `Cache-Control` so any future CDN layer keys correctly:

```typescript
res.setHeader("Cache-Control", "private, no-store");
res.setHeader("Vary", "User-Agent");
```

- [ ] **Step 3: Delete the bot fork**

Still in `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`:

(a) **Remove the bot-detection branch in `getServerSideProps`** — find around line 894:

```typescript
if (botRequest) {
  return { props: { isBotRequest: true, seoProps } };
}
```

Delete those lines. Also delete the `const botRequest = isBot(req.headers["user-agent"]);` line (around line 698) and the `import { isBot } from "@/utils/botDetection";` line if no other usage remains in this file (verify with `grep -n "isBot" pages/podcasts/[slug]/guests/[xHandle]/index.tsx`).

(b) **Remove the discriminated-union prop type** — the `GuestPageProps` type currently looks like `{ isBotRequest: true; ... } | { isBotRequest: false; ... }`. Replace with the second branch only (drop the `isBotRequest` discriminator and the `isBotRequest: false` literal).

(c) **Simplify the default export** at line 1428:

```typescript
export default function GuestPage(props: GuestPageProps) {
  if (props.isBotRequest) {
    return <GuestBotPage seoProps={props.seoProps} />;
  }
  return <GuestUserPage {...props} />;
}
```

becomes:

```typescript
export default function GuestPage(props: GuestPageProps) {
  return <GuestUserPage {...props} />;
}
```

(d) **Delete the `GuestBotPage` function** at line 1400 (the entire `function GuestBotPage(...) { ... }` block). Its `<head>` content is already rendered by `GuestUserPage` (which composes `<GuestPageSEOHead />` + `<GuestSEOHead />` at the top of its return — verified in the file read).

(e) **Update the two `isBotRequest: false` literals** at lines 1254 and 1270 — just remove the field entirely from the `props` object since the discriminator is gone.

- [ ] **Step 4: Add a `getServerSideProps` shape test**

`pages/podcasts/[slug]/guests/[xHandle]/__tests__/getServerSideProps.test.ts`:

```typescript
import { getServerSideProps } from "../index";

const mockSupabase = {
  from: jest.fn().mockReturnThis(),
  select: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  ilike: jest.fn().mockReturnThis(),
  maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  single: jest.fn().mockResolvedValue({
    data: { id: "p1", name: "P", slug: "p", description: "d", image_url: "img", host: null, host_x_handle: null, page_config: null, updated_at: "2026-05-01T00:00:00Z", seo_image_url: null },
    error: null,
  }),
  rpc: jest.fn().mockResolvedValue({
    data: [{ x_handle: "@sama", votes_count: 12, nominee: { x_handle: "@sama", first_name: "Sam", last_name: "Altman", image_url: "s.jpg", bio: "b" } }],
    error: null,
  }),
};

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: () => mockSupabase,
}));

const mockReq = (ua: string) => ({ headers: { "user-agent": ua } });
const mockRes = () => ({ setHeader: jest.fn() });

it("returns the same content shape for bot and user UAs", async () => {
  const params = { slug: "p", xHandle: "sama" };
  const userResult: any = await getServerSideProps({ req: mockReq("Mozilla/5.0 (Macintosh)"), res: mockRes(), params, query: {} } as any);
  const botResult: any = await getServerSideProps({ req: mockReq("Googlebot/2.1"), res: mockRes(), params, query: {} } as any);

  // Both branches return the same prop keys (no isBotRequest discriminator anymore).
  expect(Object.keys(userResult.props).sort()).toEqual(Object.keys(botResult.props).sort());
  expect("isBotRequest" in userResult.props).toBe(false);
});

it("picks the gd image variant for unknown UAs and td for Twitterbot", async () => {
  const params = { slug: "p", xHandle: "sama" };
  const user: any = await getServerSideProps({ req: mockReq(""), res: mockRes(), params, query: {} } as any);
  const tw: any = await getServerSideProps({ req: mockReq("Twitterbot/1.0"), res: mockRes(), params, query: {} } as any);
  expect(user.props.seoProps.seo.imageUrl).toMatch(/\/(gd|sama|s\.jpg)/);
  // Twitterbot resolves to the td variant or falls back to gd if td isn't rendered.
  expect(tw.props.seoProps.seo.imageUrl).toBeTruthy();
});
```

- [ ] **Step 5: Run all touched tests**

Run: `npx jest lib/seo/__tests__/imageForUserAgent.test.ts pages/podcasts/[slug]/guests/[xHandle]/__tests__/getServerSideProps.test.ts`
Expected: PASS

- [ ] **Step 6: Re-run the audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `[googlebot] guest-sama-on-dwarkesh` now passes word/heading/H1/JSON-LD thresholds. The `[default]` and `[gptbot]` and `[claudebot]` rows should pass identically — that's the whole point.

- [ ] **Step 7: Manual cross-check with curl**

```bash
/usr/bin/curl -s -A "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" \
  "http://localhost:3100/podcasts/dwarkesh-podcast-9e1ec162/guests/sama" \
  | python3 -c "import re,sys; h=sys.stdin.read(); b=re.search(r'<body[^>]*>(.*?)</body>',h,re.S).group(1); t=re.sub(r'<[^>]+>',' ',re.sub(r'<script.*?</script>',' ',b,flags=re.S)); print('words:',len(re.sub(r'\s+',' ',t).split()),'h1:',len(re.findall(r'<h1\b',h)))"
```

Expected: `words: 700+ h1: 1` (was `words: 131 h1: 0`).

- [ ] **Step 8: Commit**

```bash
git add lib/seo/imageForUserAgent.ts lib/seo/__tests__/imageForUserAgent.test.ts pages/podcasts/[slug]/guests/[xHandle]/index.tsx pages/podcasts/[slug]/guests/[xHandle]/__tests__/getServerSideProps.test.ts
git commit -m "fix(seo): unify guest page SSR for bots and users; UA-aware OG image only"
```

---

## Phase 3 — `/speakers` server-side rendering

`pages/speakers/index.tsx` currently fetches `trending`, `allSpeakers`, and `hottestNominations` client-side via SWR. SSR only the spotlight. After this phase, all four blocks SSR with real data and the page emits `CollectionPage` + `ItemList<Person>` JSON-LD.

### Task 3.1: Build `lib/load-speakers.ts`

**Files:**
- Create: `lib/load-speakers.ts`
- Create: `lib/__tests__/load-speakers.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// lib/__tests__/load-speakers.test.ts
import { loadTrendingSpeakers, loadHottestNominationsForSpeakersPage, loadAllSpeakersForGrid } from "../load-speakers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

jest.mock("@/services/backendAuthService");

describe("loadTrendingSpeakers", () => {
  it("returns top N speakers ordered by votes_count desc", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [
          { x_handle: "@sama", first_name: "Sam", last_name: "Altman", image_url: "s.jpg", bio: "b", votes_count: 12 },
          { x_handle: "@dario", first_name: "Dario", last_name: "Amodei", image_url: "d.jpg", bio: "b", votes_count: 9 },
        ],
        error: null,
      }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const result = await loadTrendingSpeakers({ limit: 5, days: 7 });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ x_handle: "sama", display_name: "Sam Altman", votes_count: 12 });
  });
});

describe("loadHottestNominationsForSpeakersPage", () => {
  it("returns nominations with podcast + nominee context", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [
          {
            x_handle: "@sama",
            votes_count: 12,
            nominee: { first_name: "Sam", last_name: "Altman", image_url: "s.jpg" },
            podcast: { id: "p1", slug: "dwarkesh", name: "Dwarkesh", image_url: "p.jpg" },
          },
        ],
        error: null,
      }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const r = await loadHottestNominationsForSpeakersPage({ limit: 3, days: 7 });
    expect(r).toHaveLength(1);
    expect(r[0].podcast.slug).toBe("dwarkesh");
    expect(r[0].x_handle).toBe("sama");
  });
});

describe("loadAllSpeakersForGrid", () => {
  it("returns the first N popular speakers", async () => {
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [{ x_handle: "@x", first_name: "X", last_name: null, image_url: null, votes_count: 1, popularity: 100 }], error: null }),
    };
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(supabase);
    const r = await loadAllSpeakersForGrid({ limit: 10 });
    expect(r).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest lib/__tests__/load-speakers.test.ts`
Expected: FAIL with "Cannot find module '../load-speakers'"

- [ ] **Step 3: Implement the loader**

The loader hits the same RPC the existing API route uses: `get_user_list(sort_by, items_per_page, current_page)` — verified at [pages/api/v2/kols/index.ts:44](pages/api/v2/kols/index.ts:44). Note the unprefixed param names (no `p_` prefix) and that there is no `period_days` parameter today; the period filter is handled by the `votes_count_period` sort key passed as `sort_by`.

```typescript
// lib/load-speakers.ts
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import type { KOL } from "@/interfaces/kol";

export interface ServerSpeaker {
  x_handle: string; // canonical: lowercase no-@
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

function displayName(row: any): string {
  if (row?.first_name && row?.last_name) return `${row.first_name} ${row.last_name}`;
  if (row?.first_name) return row.first_name;
  if (row?.x_handle) return String(row.x_handle).replace(/^@/, "");
  return "Speaker";
}

function normalize(row: any): ServerSpeaker {
  return {
    x_handle: String(row.x_handle || "").replace(/^@/, "").toLowerCase(),
    display_name: displayName(row),
    image_url: row.image_url ?? null,
    bio: row.bio ?? null,
    votes_count: Number(row.votes_count) || 0,
  };
}

export type SpeakerSortBy = "popularity" | "votes_count" | "votes_count_period";

export async function loadTrendingSpeakers({
  limit = 10,
}: { limit?: number; days?: number } = {}): Promise<ServerSpeaker[]> {
  // The "votes_count_period" sort key already restricts to a 7-day rolling
  // window inside the RPC — there is no separate days parameter today.
  // Match the API route exactly (pages/api/v2/kols/index.ts:44).
  return loadSpeakers({ sortBy: "votes_count_period", limit });
}

export async function loadAllSpeakersForGrid({ limit = 10 }: { limit?: number } = {}): Promise<ServerSpeaker[]> {
  return loadSpeakers({ sortBy: "popularity", limit });
}

async function loadSpeakers({ sortBy, limit }: { sortBy: SpeakerSortBy; limit: number }): Promise<ServerSpeaker[]> {
  const supabase = createBackendSupabaseClient();
  const { data, error } = await supabase.rpc("get_user_list", {
    sort_by: sortBy,
    items_per_page: limit,
    current_page: 1,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as KOL[]).map(normalize);
}

export interface ServerHottestNomination {
  x_handle: string;
  display_name: string;
  nominee_image_url?: string | null;
  votes_count: number;
  podcast: { id: string; slug: string; name: string; image_url?: string | null };
}

export async function loadHottestNominationsForSpeakersPage({
  limit = 3,
  days = 7,
}: { limit?: number; days?: number } = {}): Promise<ServerHottestNomination[]> {
  const supabase = createBackendSupabaseClient();
  const { data, error } = await supabase.rpc("get_podcast_nomination_votes", {
    p_group_by_x_handle: true,
    p_group_by_voter: false,
    p_nominations_per_page: limit,
    p_days: days,
    p_include_nominee: true,
    p_include_podcast: true,
    p_include_voter: false,
    p_include_votes: false,
  });
  if (error || !Array.isArray(data)) return [];
  return data
    .filter((r: any) => r?.podcast)
    .map((r: any) => ({
      x_handle: String(r.x_handle || "").replace(/^@/, "").toLowerCase(),
      display_name: displayName(r.nominee),
      nominee_image_url: r.nominee?.image_url ?? null,
      votes_count: Number(r.votes_count) || 0,
      podcast: {
        id: r.podcast.id,
        slug: r.podcast.slug,
        name: r.podcast.name,
        image_url: r.podcast.image_url ?? null,
      },
    }));
}
```

Update the test in Step 1 to match: change the mock from `p_sort_by`/`p_period_days`/`p_limit` to `sort_by`/`items_per_page`/`current_page`, and assert that `loadTrendingSpeakers` calls with `sort_by: "votes_count_period"` (not just `"votes_count"`).

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest lib/__tests__/load-speakers.test.ts`
Expected: PASS (3 tests)

### Task 3.2: Convert `/speakers` to SSR

**Files:**
- Modify: `pages/speakers/index.tsx`

- [ ] **Step 1: Replace `getStaticProps` with `getServerSideProps` returning all four datasets**

```typescript
// pages/speakers/index.tsx — bottom of file
export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  const [
    spotlightResult,
    trendingSpeakers,
    allSpeakers,
    hottestNominations,
  ] = await Promise.all([
    loadProfileWithActivity("zohrankmamdani").catch(() => ({ profile: null })),
    loadTrendingSpeakers({ limit: 10, days: 7 }),
    loadAllSpeakersForGrid({ limit: 30 }),
    loadHottestNominationsForSpeakersPage({ limit: 3, days: 7 }),
  ]);
  return {
    props: {
      spotlightProfile: spotlightResult.profile || null,
      initialTrendingSpeakers: trendingSpeakers,
      initialAllSpeakers: allSpeakers,
      initialHottestNominations: hottestNominations,
    },
  };
};
```

Update the imports at the top:

```typescript
import { GetServerSideProps } from "next";
import { loadTrendingSpeakers, loadAllSpeakersForGrid, loadHottestNominationsForSpeakersPage } from "@/lib/load-speakers";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildSpeakerListJsonLd, mergeJsonLdGraphs, buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";
```

(Remove the existing `import { GetStaticProps } from "next"` line.)

- [ ] **Step 2: Render server data on first paint, swap to client data once SWR resolves**

`useKOLs` is positional (`(sortBy, limit, page, enabled)`) and has no options object — verified at [hooks/useKOLs.ts:29](hooks/useKOLs.ts:29). Threading `fallbackData` through it is a wider refactor than this plan should take on. Instead: render server data when `useKOLs` hasn't resolved yet, and swap to client data once it has. The same `<a>` tags are emitted in the SSR HTML (which is what crawlers index) and the client takes over after hydration.

Update the destructured props and the rendering — no hook changes needed:

```tsx
export default function SpeakersPage({
  spotlightProfile,
  initialTrendingSpeakers,
  initialAllSpeakers,
  initialHottestNominations,
}: {
  spotlightProfile?: Profile;
  initialTrendingSpeakers: ServerSpeaker[];
  initialAllSpeakers: ServerSpeaker[];
  initialHottestNominations: ServerHottestNomination[];
}) {
  // existing positional calls — keep them
  const { kols: clientTrending, loading: loadingTrending } = useKOLs("votes_count_period", 10);
  const { kols: clientAllSpeakers, loading: loadingAllSpeakers } = useKOLs("popularity", 30);
  const {
    nominations: clientHottest,
    isLoading: isLoadingHottest,
  } = useHottestNominees({
    limit: 3,
    days: 7,
    includeNominee: true,
    includePodcast: true,
  });

  // First paint comes from the server — that's the HTML crawlers index.
  // Once the client hook resolves, we swap to its (potentially fresher) data.
  // The shape of `clientTrending` (KOL[]) and `initialTrendingSpeakers`
  // (ServerSpeaker[]) only need to overlap on the fields we render below
  // (x_handle, display_name OR first_name+last_name, image_url, votes_count) —
  // which they do. Cast at the seam, don't unify the type globally.
  const trending = clientTrending.length > 0 ? clientTrending : (initialTrendingSpeakers as unknown as KOL[]);
  const allSpeakers = clientAllSpeakers.length > 0 ? clientAllSpeakers : (initialAllSpeakers as unknown as KOL[]);
  const hottestNominations = clientHottest.length > 0 ? clientHottest : (initialHottestNominations as unknown as HottestNomination[]);
```

Inside the JSX, the existing `loadingTrending` skeleton blocks should still trigger only when **both** the server data is empty AND the client is still loading — flip the gate:

```tsx
{loadingTrending && trending.length === 0 ? (
  /* skeleton */
) : (
  trending.slice(0, 5).map(...)
)}
```

This preserves the loading UX for users who land on a section the server didn't pre-load, while guaranteeing crawlers always see real items. Same change applies to the other two sections.

> **Why not refactor `useKOLs` to take `fallbackData`?** It would be a 4-callsite change plus the hook itself, plus tests for each callsite, plus the risk of subtle SWR cache-key drift between server data and the cache warm-up. Server-data-as-fallback in render is one-line per section and uses no SWR-internal mechanics. We can revisit if `useKOLs` grows other consumers that benefit from `initialData`.

- [ ] **Step 3: Inject `CollectionPage` + `ItemList` JSON-LD**

Inside the page, alongside the existing `<SEOHead {...PAGE_SEO.speakers} />`:

```tsx
{initialTrendingSpeakers.length > 0 && (
  <JsonLdScript
    graph={mergeJsonLdGraphs(
      buildSpeakerListJsonLd({
        siteUrl: SITE_URL,
        pageUrl: `${SITE_URL}/speakers`,
        speakers: initialTrendingSpeakers,
      }),
      buildBreadcrumbJsonLd({
        crumbs: [
          { name: "Home", url: SITE_URL },
          { name: "Speakers" },
        ],
      }),
    )}
  />
)}
```

- [ ] **Step 4: Add a `getServerSideProps` shape test**

`pages/speakers/__tests__/getServerSideProps.test.ts`:

```typescript
import { getServerSideProps } from "../index";

jest.mock("@/lib/load-speakers", () => ({
  loadTrendingSpeakers: jest.fn().mockResolvedValue([
    { x_handle: "sama", display_name: "Sam Altman", image_url: "s", bio: null, votes_count: 12 },
  ]),
  loadAllSpeakersForGrid: jest.fn().mockResolvedValue([]),
  loadHottestNominationsForSpeakersPage: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/lib/load-profiles", () => ({
  loadProfileWithActivity: jest.fn().mockResolvedValue({ profile: null }),
}));

it("returns the four datasets as props", async () => {
  const r: any = await getServerSideProps({ res: { setHeader: jest.fn() } } as any);
  expect(r.props.initialTrendingSpeakers).toHaveLength(1);
  expect(r.props.initialAllSpeakers).toEqual([]);
  expect(r.props.initialHottestNominations).toEqual([]);
});
```

- [ ] **Step 5: Run tests**

Run: `npx jest pages/speakers/__tests__/getServerSideProps.test.ts lib/__tests__/load-speakers.test.ts`
Expected: PASS

- [ ] **Step 6: Re-run the audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `speakers-list` row passes — words, headings, internal-links, JSON-LD `CollectionPage` + `ItemList` all present.

- [ ] **Step 7: Commit**

```bash
git add lib/load-speakers.ts lib/__tests__/load-speakers.test.ts pages/speakers/index.tsx pages/speakers/__tests__/getServerSideProps.test.ts hooks/useKOLs.ts hooks/useHottestNominees.ts
git commit -m "feat(seo): SSR /speakers (trending, grid, hottest, JSON-LD CollectionPage)"
```

---

## Phase 4 — `/blog/[slug]` Article schema

The page already SSRs cleanly via `getServerSideProps`. We only add `BlogPosting` + `BreadcrumbList` JSON-LD and (optionally) extract loaders for testability.

### Task 4.1: Extract loaders to `lib/load-blog.ts` (testability)

**Files:**
- Create: `lib/load-blog.ts`
- Create: `lib/__tests__/load-blog.test.ts`
- Modify: `pages/blog/[slug].tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// lib/__tests__/load-blog.test.ts
import { loadPublishedPostBySlug } from "../load-blog";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";

jest.mock("@/services/backendAuthService");

it("returns the post for a published slug", async () => {
  const post = { id: "1", slug: "x", title: "T", status: "published", category_id: null, content_html: "<p>hi</p>" };
  const supabase = {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: post, error: null }),
    }),
  };
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(supabase);
  const r = await loadPublishedPostBySlug("x");
  expect(r?.title).toBe("T");
});

it("returns null for missing slug", async () => {
  const supabase = {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: { message: "not found" } }),
    }),
  };
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(supabase);
  const r = await loadPublishedPostBySlug("missing");
  expect(r).toBeNull();
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx jest lib/__tests__/load-blog.test.ts`
Expected: FAIL with "Cannot find module '../load-blog'"

- [ ] **Step 3: Implement `lib/load-blog.ts`**

Move the body of the existing `getServerSideProps` (post fetch + category fetch + tag fetch + related posts fetch) verbatim into named exports:

```typescript
// lib/load-blog.ts
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import type { BlogPost } from "@/interfaces/blog";

export async function loadPublishedPostBySlug(slug: string): Promise<BlogPost | null> {
  const supabase = createBackendServiceRoleClient();
  const { data: post, error } = await supabase
    .from("blog_posts")
    .select("*")
    .eq("slug", slug)
    .in("status", ["published", "draft"])
    .single();
  if (error || !post) return null;

  let category = null;
  if (post.category_id) {
    const { data: cat } = await supabase
      .from("blog_categories")
      .select("id, name, slug")
      .eq("id", post.category_id)
      .single();
    category = cat || null;
  }

  const { data: postTagRows } = await supabase
    .from("blog_post_tags")
    .select("tag_id")
    .eq("post_id", post.id);

  let tags: any[] = [];
  if (postTagRows && postTagRows.length > 0) {
    const tagIds = postTagRows.map((row: any) => row.tag_id);
    const { data: tagData } = await supabase
      .from("blog_tags")
      .select("id, name, slug")
      .in("id", tagIds);
    tags = tagData || [];
  }

  return { ...post, category, tags } as BlogPost;
}

export async function loadRelatedPosts(post: BlogPost, limit = 3): Promise<BlogPost[]> {
  const supabase = createBackendServiceRoleClient();
  let related: any[] = [];
  if (post.category_id) {
    const { data } = await supabase
      .from("blog_posts")
      .select("*")
      .eq("status", "published")
      .eq("category_id", post.category_id)
      .neq("id", post.id)
      .order("published_at", { ascending: false })
      .limit(limit);
    related = (data || []).map((p: any) => ({ ...p, category: post.category }));
  }
  if (related.length < limit) {
    const excludeIds = [post.id, ...related.map((p) => p.id)];
    const { data: morePosts } = await supabase
      .from("blog_posts")
      .select("*")
      .eq("status", "published")
      .not("id", "in", `(${excludeIds.join(",")})`)
      .order("published_at", { ascending: false })
      .limit(limit - related.length);
    related = [...related, ...(morePosts || [])];
  }
  return related;
}
```

- [ ] **Step 4: Replace inline calls in `pages/blog/[slug].tsx`**

Find the `getServerSideProps` at the bottom and reduce it to:

```typescript
import { loadPublishedPostBySlug, loadRelatedPosts } from "@/lib/load-blog";

export const getServerSideProps: GetServerSideProps<BlogPostPageProps> = async ({ params }) => {
  const slug = params?.slug as string;
  if (!slug) return { notFound: true };
  const post = await loadPublishedPostBySlug(slug);
  if (!post) return { notFound: true };
  const relatedPosts = await loadRelatedPosts(post, 3);
  return { props: { post, relatedPosts } };
};
```

- [ ] **Step 5: Run the test and watch it pass**

Run: `npx jest lib/__tests__/load-blog.test.ts`
Expected: PASS

### Task 4.2: Inject `BlogPosting` + `BreadcrumbList` JSON-LD

**Files:**
- Modify: `pages/blog/[slug].tsx`

- [ ] **Step 1: Add the import and JSON-LD render**

After the existing `<Head>...</Head>` block in `pages/blog/[slug].tsx`:

```tsx
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildBlogPostingJsonLd, buildBreadcrumbJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";

// inside the component, alongside <Head>:
{post.status !== "draft" && (
  <JsonLdScript
    graph={mergeJsonLdGraphs(
      buildBlogPostingJsonLd({
        siteUrl: SITE_URL,
        post: {
          slug: post.slug,
          title: post.title,
          description: post.description || post.meta_description,
          author_name: post.author_name,
          published_at: post.published_at,
          updated_at: post.updated_at || post.created_at,
          cover_image_url: post.cover_image_url,
        },
      }),
      buildBreadcrumbJsonLd({
        crumbs: [
          { name: "Home", url: SITE_URL },
          { name: "Blog", url: `${SITE_URL}/blog` },
          { name: post.title },
        ],
      }),
    )}
  />
)}
```

- [ ] **Step 2: Add a `blog-post` route to `scripts/aeo-audit/expectations.ts`**

Pick a known published post slug (find one via `npm run dev` browse to /blog) and append:

```typescript
{
  name: "blog-post",
  url: "/blog/<picked-slug>",
  minWords: 400,
  minHeadings: 2,
  minInternalLinks: 5,
  jsonLdTypes: ["BlogPosting", "BreadcrumbList"],
  mustContain: [],
  mustNotContain: ["localhost:3000"],
  notes: "Blog post must emit BlogPosting JSON-LD with author and dates, plus breadcrumbs.",
},
```

- [ ] **Step 3: Re-run the audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `blog-post` row passes.

- [ ] **Step 4: Commit**

```bash
git add lib/load-blog.ts lib/__tests__/load-blog.test.ts pages/blog/[slug].tsx scripts/aeo-audit/expectations.ts
git commit -m "feat(seo): emit BlogPosting + BreadcrumbList JSON-LD for blog posts"
```

### Task 4.3: Sitemap coverage for blog posts

**Files:**
- Create: `pages/api/sitemap-blog.xml.ts`
- Modify: `pages/api/sitemap.xml.ts` (add `<sitemap>` entry to the index)

- [ ] **Step 1: Implement `sitemap-blog.xml.ts`**

```typescript
// pages/api/sitemap-blog.xml.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
  const supabase = createBackendSupabaseClient();

  // Only published posts. Drafts already carry noindex via pages/blog/[slug].tsx.
  const { data: posts, error } = await supabase
    .from("blog_posts")
    .select("slug, updated_at, published_at")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(5000); // matches the global cap on programmatic content

  if (error) {
    console.error("[sitemap-blog] fetch failed", error);
  }

  const rows = posts || [];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows
  .map((p) => {
    const lastmod = (p.updated_at || p.published_at || new Date().toISOString());
    return `  <url>
    <loc>${baseUrl}/blog/${encodeURIComponent(p.slug)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`;
  })
  .join("\n")}
</urlset>`;

  res.setHeader("Content-Type", "text/xml");
  res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=600");
  return res.status(200).send(xml);
}
```

- [ ] **Step 2: Add the rewrite so the URL is `/sitemap-blog.xml` (matching the others)**

In `next.config.js`, find the existing sitemap rewrite block (around [next.config.js:222](next.config.js:222)) and add:

```javascript
{
  source: "/sitemap-blog.xml",
  destination: "/api/sitemap-blog.xml",
},
```

- [ ] **Step 3: Add the entry to the sitemap index**

In `pages/api/sitemap.xml.ts`, append a new `<sitemap>` block to the existing index:

```diff
   <sitemap>
     <loc>${baseUrl}/sitemap-guests.xml</loc>
     <lastmod>${lastmod}</lastmod>
   </sitemap>
+  <sitemap>
+    <loc>${baseUrl}/sitemap-blog.xml</loc>
+    <lastmod>${lastmod}</lastmod>
+  </sitemap>
 </sitemapindex>`;
```

- [ ] **Step 4: Verify**

```bash
/usr/bin/curl -s http://localhost:3100/sitemap-blog.xml | head -30
/usr/bin/curl -s http://localhost:3100/sitemap.xml | grep "blog"
```

Expected: the blog sitemap returns `<urlset>` with one `<url>` per published post, all using `/blog/{slug}` paths; the index references it.

- [ ] **Step 5: Commit**

```bash
git add pages/api/sitemap-blog.xml.ts pages/api/sitemap.xml.ts next.config.js
git commit -m "feat(sitemap): add per-post blog sitemap and wire into the index"
```

---

## Phase 5 — `/profiles/[username]` (individual speaker page)

`loadProfileWithActivity` already exists and SSRs the profile, vote/podcast counts, and pod nominations. The gaps are: (1) the no-JS HTML must include the bio + nomination history list under proper `<h1>`/`<h2>` headings, (2) JSON-LD `Person` + `ProfilePage` is missing.

### Task 5.1: Audit current SSR coverage

**Files:**
- Modify: `scripts/aeo-audit/expectations.ts`

- [ ] **Step 1: Add a `profile-page` route to expectations**

Pick a real KOL profile (e.g. `/sama` or `/profiles/sama` — check which route the file owns). Append:

```typescript
{
  name: "profile-page",
  url: "/profiles/sama",
  minWords: 300,
  minHeadings: 3,
  minInternalLinks: 5,
  jsonLdTypes: ["ProfilePage", "Person"],
  mustContain: ["Sam Altman"], // or whatever the SSR display name resolves to
  mustNotContain: ["localhost:3000"],
  notes: "Profile must SSR display name as <h1>, bio, and a list of podcasts the person was nominated on.",
},
```

- [ ] **Step 2: Run the audit; capture failures**

Run: `npm run aeo:audit`
Expected: `profile-page` reports failures around min-headings or JSON-LD `Person`.

### Task 5.2: Inject `ProfilePage` + `Person` JSON-LD and ensure SSR coverage

**Files:**
- Modify: `pages/profiles/[username].tsx`

- [ ] **Step 1: Find the existing `getServerSideProps`/`getStaticProps`** and confirm it returns `profile`, `podNominations`, vote counts. If it doesn't, add `loadProfileWithActivity(params.username)` and forward all four return values as props.

- [ ] **Step 2: Inject the JSON-LD**

```tsx
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildPersonProfileJsonLd } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";

// inside the component:
{profile && (
  <JsonLdScript
    graph={buildPersonProfileJsonLd({
      siteUrl: SITE_URL,
      profile: {
        username: profile.username || profile.x_handle?.replace(/^@/, "") || "",
        x_handle: profile.x_handle,
        display_name: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.username || "Profile",
        bio: profile.bio,
        image_url: profile.image_url,
      },
      podNominations,
    })}
  />
)}
```

- [ ] **Step 3: Ensure the bio + nomination list render in no-JS HTML**

In the page JSX, locate where the nomination list is rendered. If it's inside a client-only carousel, wrap a SSR fallback list around it:

```tsx
<noscript>
  <h2>Podcasts {displayName} has been nominated on</h2>
  <ul>
    {podNominations.map((n) => (
      <li key={n.id}>
        <a href={`/podcasts/${n.podcast?.slug}/guests/${(n.x_handle || "").replace(/^@/, "")}`}>
          {n.podcast?.name}
        </a>
        — {n.votes_count ?? 0} votes
      </li>
    ))}
  </ul>
</noscript>
```

(`<noscript>` is fine — bots without JS rendering still parse it as text content.)

- [ ] **Step 4: Re-run the audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `profile-page` row passes.

- [ ] **Step 5: Commit**

```bash
git add pages/profiles/[username].tsx scripts/aeo-audit/expectations.ts
git commit -m "feat(seo): emit ProfilePage + Person JSON-LD; SSR fallback nomination list"
```

---

## Phase 6 — `/` and `/explore` differentiation + SSR

Both pages currently render an identical SPA shell with empty counters. We promote both to SSR via a shared loader, give them distinct copy, and emit `WebSite` + page-specific `ItemList`.

### Task 6.1: `lib/load-home.ts`

**Files:**
- Create: `lib/load-home.ts`
- Create: `lib/__tests__/load-home.test.ts`

- [ ] **Step 1: Add a `get_global_metrics` RPC migration**

The original draft tried to count `nominations` and `votes` from the same `nomination_signatures` table with two near-identical queries — both would return total row count, producing identical numbers and misrepresenting "nominations" (which is `COUNT(DISTINCT (podcast_id, x_handle))`). PostgREST/Supabase doesn't support `COUNT(DISTINCT ...)` over the REST surface, so we need a tiny SQL function. Per project memory, migrations go through CI/CD on push to main — committing under `supabase/migrations/` is the right path.

Create `supabase/migrations/<timestamp>_add_get_global_metrics.sql`:

```sql
-- Returns site-wide counters used on the home and explore pages.
-- Distinct (podcast_id, x_handle) = unique nominations.
-- Total rows = total votes (each row in nomination_signatures is one vote).
CREATE OR REPLACE FUNCTION get_global_metrics()
RETURNS TABLE (
  podcasts BIGINT,
  speakers BIGINT,
  nominations BIGINT,
  votes BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT COUNT(*) FROM podcasts)::BIGINT AS podcasts,
    (SELECT COUNT(*) FROM reserved_profiles)::BIGINT AS speakers,
    (SELECT COUNT(DISTINCT (podcast_id, LOWER(REPLACE(x_handle, '@', '')))) FROM nomination_signatures)::BIGINT AS nominations,
    (SELECT COUNT(*) FROM nomination_signatures)::BIGINT AS votes;
$$;

GRANT EXECUTE ON FUNCTION get_global_metrics() TO anon, authenticated, service_role;
```

Commit the migration as its own atomic step before touching the loader:

```bash
git add supabase/migrations/<file>.sql
git commit -m "migrate: add get_global_metrics() rpc for home/explore counters"
```

The migration ships on the next push-to-main release. Until it does, the loader handles the missing function gracefully (Step 3 includes a fallback).

- [ ] **Step 2: Write the test**

```typescript
// lib/__tests__/load-home.test.ts
import { loadHomeData, loadExploreData } from "../load-home";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

jest.mock("@/lib/load-podcasts", () => ({
  loadTrendingPodcasts: jest.fn().mockResolvedValue([{ id: "p1", slug: "p", name: "P", votes_count: 10 }]),
}));
jest.mock("@/lib/load-speakers", () => ({
  loadTrendingSpeakers: jest.fn().mockResolvedValue([{ x_handle: "sama", display_name: "Sam Altman", votes_count: 12 }]),
  loadHottestNominationsForSpeakersPage: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/services/backendAuthService"); // required — loadGlobalCounters calls createBackendSupabaseClient directly

const mockMetricsRpc = (totals: { podcasts: number; speakers: number; nominations: number; votes: number }) => {
  (createBackendSupabaseClient as jest.Mock).mockReturnValue({
    rpc: jest.fn().mockResolvedValue({ data: [totals], error: null }),
  });
};

it("loadHomeData returns trending podcasts + speakers + counters", async () => {
  mockMetricsRpc({ podcasts: 100, speakers: 200, nominations: 30, votes: 75 });
  const r = await loadHomeData();
  expect(r.trendingPodcasts).toHaveLength(1);
  expect(r.trendingSpeakers).toHaveLength(1);
  expect(r.totals).toEqual({ podcasts: 100, speakers: 200, nominations: 30, votes: 75 });
});

it("nominations and votes are semantically distinct (not identical row counts)", async () => {
  mockMetricsRpc({ podcasts: 1, speakers: 1, nominations: 30, votes: 75 });
  const r = await loadHomeData();
  expect(r.totals.nominations).not.toBe(r.totals.votes);
});

it("loadGlobalCounters returns zeros if the RPC errors (e.g. migration not yet deployed)", async () => {
  (createBackendSupabaseClient as jest.Mock).mockReturnValue({
    rpc: jest.fn().mockResolvedValue({ data: null, error: { message: "function does not exist" } }),
  });
  const r = await loadHomeData();
  expect(r.totals).toEqual({ podcasts: 0, speakers: 0, nominations: 0, votes: 0 });
});

it("loadExploreData returns the same datasets sorted differently", async () => {
  mockMetricsRpc({ podcasts: 1, speakers: 1, nominations: 0, votes: 0 });
  const r = await loadExploreData();
  expect(r.newestNominations).toBeDefined();
});
```

- [ ] **Step 3: Implement**

```typescript
// lib/load-home.ts
import { loadTrendingPodcasts } from "@/lib/load-podcasts";
import { loadTrendingSpeakers, loadHottestNominationsForSpeakersPage } from "@/lib/load-speakers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export interface HomeData {
  trendingPodcasts: Awaited<ReturnType<typeof loadTrendingPodcasts>>;
  trendingSpeakers: Awaited<ReturnType<typeof loadTrendingSpeakers>>;
  hottestNominations: Awaited<ReturnType<typeof loadHottestNominationsForSpeakersPage>>;
  totals: { podcasts: number; speakers: number; nominations: number; votes: number };
}

const ZERO_TOTALS: HomeData["totals"] = { podcasts: 0, speakers: 0, nominations: 0, votes: 0 };

async function loadGlobalCounters(): Promise<HomeData["totals"]> {
  const supabase = createBackendSupabaseClient();
  const { data, error } = await supabase.rpc("get_global_metrics");
  if (error || !Array.isArray(data) || data.length === 0) {
    // Migration may not be deployed yet — ZERO_TOTALS keeps the SSR HTML
    // valid (no crash) while still letting the audit's "must not contain
    // 0 Nominations 0 Votes" assertion fail loudly when the migration is
    // missing. That failure is the right escalation, not a silent mask.
    return ZERO_TOTALS;
  }
  const row = data[0] as Partial<HomeData["totals"]>;
  return {
    podcasts: Number(row.podcasts) || 0,
    speakers: Number(row.speakers) || 0,
    nominations: Number(row.nominations) || 0,
    votes: Number(row.votes) || 0,
  };
}

export async function loadHomeData(): Promise<HomeData> {
  const [trendingPodcasts, trendingSpeakers, hottestNominations, totals] = await Promise.all([
    loadTrendingPodcasts(8, 7),
    loadTrendingSpeakers({ limit: 8, days: 7 }),
    loadHottestNominationsForSpeakersPage({ limit: 6, days: 7 }),
    loadGlobalCounters(),
  ]);
  return { trendingPodcasts, trendingSpeakers, hottestNominations, totals };
}

export interface ExploreData extends HomeData {
  newestNominations: HomeData["hottestNominations"];
}

export async function loadExploreData(): Promise<ExploreData> {
  const home = await loadHomeData();
  const newest = await loadHottestNominationsForSpeakersPage({ limit: 12, days: 30 });
  return { ...home, newestNominations: newest };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx jest lib/__tests__/load-home.test.ts`
Expected: PASS (4 tests)

### Task 6.2: SSR home + explore pages with real counters

**Files:**
- Modify: `pages/index.tsx`
- Modify: `pages/explore.tsx`

- [ ] **Step 1: Add `getServerSideProps` to `pages/index.tsx`**

```typescript
import { GetServerSideProps } from "next";
import { loadHomeData } from "@/lib/load-home";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildWebSiteJsonLd, buildPodcastListJsonLd, buildSpeakerListJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";
import { profileUrl } from "@/lib/seo/profileUrl";

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  const data = await loadHomeData();
  return { props: { initialHomeData: data } };
};
```

Inside the page component, replace the hardcoded `0 Nominations 0 Votes ...` block with:

```tsx
<dl className="flex gap-6">
  <div><dt>Nominations</dt><dd>{initialHomeData.totals.nominations.toLocaleString()}</dd></div>
  <div><dt>Votes cast</dt><dd>{initialHomeData.totals.votes.toLocaleString()}</dd></div>
  <div><dt>Podcasts</dt><dd>{initialHomeData.totals.podcasts.toLocaleString()}</dd></div>
  <div><dt>Speakers</dt><dd>{initialHomeData.totals.speakers.toLocaleString()}</dd></div>
</dl>
```

After (or inside) any client-only carousel that currently shows trending podcasts/speakers, render a `<noscript>`-wrapped (or just plain SSR) list of the first 5 trending items so bots see real content:

```tsx
<section aria-labelledby="trending-podcasts-ssr">
  <h2 id="trending-podcasts-ssr">Trending podcasts this week</h2>
  <ol>
    {initialHomeData.trendingPodcasts.slice(0, 5).map((p, i) => (
      <li key={p.id}>
        <a href={`/podcasts/${p.slug}`}>
          {i + 1}. {p.name} — {p.votes_count} votes
        </a>
      </li>
    ))}
  </ol>
</section>
<section aria-labelledby="trending-speakers-ssr">
  <h2 id="trending-speakers-ssr">Trending speakers this week</h2>
  <ol>
    {initialHomeData.trendingSpeakers.slice(0, 5).map((s, i) => (
      <li key={s.x_handle}>
        <a href={profileUrl(s.x_handle)}>
          {i + 1}. {s.display_name} — {s.votes_count} votes
        </a>
      </li>
    ))}
  </ol>
</section>
```

Inject the JSON-LD:

```tsx
<JsonLdScript
  graph={mergeJsonLdGraphs(
    buildWebSiteJsonLd({ siteUrl: SITE_URL }),
    buildPodcastListJsonLd({
      siteUrl: SITE_URL,
      pageUrl: SITE_URL,
      podcasts: initialHomeData.trendingPodcasts,
      pageName: "Trending podcasts on dLogos",
      pageDescription: "Podcasts where listener demand is shaping the next conversation.",
    }),
    buildSpeakerListJsonLd({
      siteUrl: SITE_URL,
      pageUrl: `${SITE_URL}/speakers`,
      speakers: initialHomeData.trendingSpeakers,
    }),
  )}
/>
```

- [ ] **Step 2: Differentiate `pages/explore.tsx`**

In `lib/seo.ts`, add an `explore` entry to `PAGE_SEO`:

```typescript
explore: {
  title: "Explore the conversations fans want next | dLogos",
  description:
    "Discover the newest nominations, fastest-rising guests, and topics fans want podcasts to cover next.",
  canonical: `${SITE_URL}/explore`,
  url: `${SITE_URL}/explore`,
  keywords: "explore podcast nominations, newest podcast guest demand, dLogos explore",
  image: `${SITE_URL}/logo_meta.png`,
},
```

In `pages/explore.tsx`:
- Replace `<SEOHead {...PAGE_SEO.home} />` with `<SEOHead {...PAGE_SEO.explore} />`.
- Add `getServerSideProps` returning `loadExploreData()`.
- Replace the hero copy with explore-specific text (e.g. `<h1>Explore the conversations fans want next</h1>` instead of `Shape the conversations that matter`).
- Render a `Newest nominations` SSR section using `initialExploreData.newestNominations` as the data source (same `<ol>` shape as home, but pointing to guest-specific URLs).
- Inject `CollectionPage` + `ItemList` JSON-LD via `buildPodcastListJsonLd` / `buildSpeakerListJsonLd` (or, for nominations, a custom builder if needed).

- [ ] **Step 3: Add `getServerSideProps` shape tests**

`pages/__tests__/index.getServerSideProps.test.ts` and `pages/__tests__/explore.getServerSideProps.test.ts` — same pattern as Task 2.2 / 3.2.

- [ ] **Step 4: Re-run the audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: both `home` and `explore` pass; the `mustNotContain` check for `0 Nominations 0 Votes` and the duplicate hero text both clear.

- [ ] **Step 5: Commit**

```bash
git add lib/load-home.ts lib/__tests__/load-home.test.ts pages/index.tsx pages/explore.tsx pages/__tests__/index.getServerSideProps.test.ts pages/__tests__/explore.getServerSideProps.test.ts lib/seo.ts
git commit -m "feat(seo): SSR home + explore with real counters and differentiated copy"
```

### Task 6.3: Add `/explore` and `/blog` to the static sitemap

**Files:**
- Modify: `pages/api/sitemap-static.xml.ts`

- [ ] **Step 1: Add the new entries**

In the `staticPages` array (verified at [pages/api/sitemap-static.xml.ts:9](pages/api/sitemap-static.xml.ts:9)), add `/explore` and `/blog`. The `/blog` entry covers the listing page (`pages/blog/index.tsx`); individual posts ship in `sitemap-blog.xml` from Task 4.3.

```diff
   const staticPages = [
     { url: "/", priority: 1.0, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
+    { url: "/explore", priority: 0.9, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
     { url: "/podcasts", priority: 0.9, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
     { url: "/speakers", priority: 0.9, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
+    { url: "/blog", priority: 0.8, changefreq: "weekly", lastmod: SEO_FOUNDATION_LASTMOD },
     { url: "/faq", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
     { url: "/podcasters", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
```

- [ ] **Step 2: Update the lastmod constant**

Bump `SEO_FOUNDATION_LASTMOD` to today's date (the constant is hardcoded; bumping it on each meaningful sitemap shape change is the existing convention):

```typescript
const SEO_FOUNDATION_LASTMOD = "2026-05-14T00:00:00.000Z";
```

- [ ] **Step 3: Verify**

```bash
/usr/bin/curl -s http://localhost:3100/sitemap-static.xml | grep -E "/explore|/blog"
```

Expected: both URLs appear in the output.

- [ ] **Step 4: Commit**

```bash
git add pages/api/sitemap-static.xml.ts
git commit -m "feat(sitemap): include /explore and /blog in the static sitemap"
```

---

## Phase 7 — Cross-cutting fixes

Three small fixes that benefit every page.

### Task 7.1: Add `.hero-section` and `.why-this-matters` classes referenced by guest `speakable`

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`
- Modify: components inside `components/nomination/` that render the hero and the "context" section (`HeroSection`, `NominationContextSection` per the imports we saw).

- [ ] **Step 1: Failing assertion**

The audit `mustContain` for `guest-sama-on-dwarkesh` already includes `class="hero-section"` and `class="why-this-matters"`. Run the audit and confirm those two strings are reported missing.

- [ ] **Step 2: Add the classes to the rendered DOM**

In `components/nomination/HeroSection.tsx` (or wherever the H1 and hero block live — find it via `grep -rn "HeroSection" components/nomination/`), add `className="hero-section"` to the outermost `<section>` of the hero. In `components/nomination/NominationContextSection.tsx`, add `className="why-this-matters"` to its outermost `<section>`. Use `clsx`/`cn` to merge with existing classes if any.

- [ ] **Step 3: Verify**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit -- ` (or just inspect `/tmp/aeo-audit/guest-sama-on-dwarkesh.html`).
Expected: both class names now appear in the HTML; `speakable` JSON-LD is satisfied.

### Task 7.2: Production `SITE_URL` enforcement

**Files:**
- Modify: `lib/seo.ts`
- Modify: `pages/_app.tsx`

- [ ] **Step 1: Add a runtime guard**

In `lib/seo.ts`, append:

```typescript
export function assertProdSiteUrl(): void {
  if (typeof window !== "undefined") return; // server-only
  if (process.env.NODE_ENV !== "production") return;
  if (!SITE_URL || SITE_URL.includes("localhost")) {
    // eslint-disable-next-line no-console
    console.error(
      `[seo] NEXT_PUBLIC_SITE_URL is not set in production. Canonical URLs will leak: ${SITE_URL}`,
    );
  }
}
```

In `pages/_app.tsx`, call `assertProdSiteUrl()` at module top so the warning fires on first server render.

- [ ] **Step 2: Audit run**

Run: `npm run aeo:audit`
Expected: `mustNotContain: ["localhost:3000"]` already enforces this for every route.

### Task 7.3: `llms.txt` and `llms-full.txt`

**Files:**
- Create: `public/llms.txt`
- Create: `pages/api/llms-full.txt.ts`

- [ ] **Step 1: Static `llms.txt`** (https://llmstxt.org/)

```
# dLogos

> Audience-driven podcasting. Vote for guests, suggest topics, and shape the conversations you want to hear on your favorite podcasts.

## Critical resources
- [Podcasts list](https://dlogos.xyz/podcasts): Browse podcasts where fans nominate guests and vote on demand.
- [Speakers list](https://dlogos.xyz/speakers): Discover speakers and public figures with real listener demand across podcasts.
- [Blog](https://dlogos.xyz/blog): Long-form writing on audience-driven podcasting and the conversations shaping our world.
- [Sitemap](https://dlogos.xyz/sitemap.xml): All public pages.
- [Full data feed](https://dlogos.xyz/api/llms-full.txt): Up-to-date plaintext index of all podcasts, speakers, and posts.
```

- [ ] **Step 2: Dynamic `llms-full.txt` endpoint**

```typescript
// pages/api/llms-full.txt.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  const supabase = createBackendSupabaseClient();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dlogos.xyz";
  const lines: string[] = [`# dLogos full index — generated ${new Date().toISOString()}`, ""];

  const { data: podcasts } = await supabase
    .from("podcasts")
    .select("slug, name, description")
    .order("spotify_rank", { ascending: true, nullsFirst: false })
    .limit(5000);
  lines.push("## Podcasts");
  for (const p of podcasts || []) {
    const desc = (p.description || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").slice(0, 160);
    lines.push(`- [${p.name}](${baseUrl}/podcasts/${p.slug}) — ${desc}`);
  }

  const { data: speakers } = await supabase
    .from("reserved_profiles")
    .select("x_handle, first_name, last_name, bio")
    .order("x_follower_count", { ascending: false, nullsFirst: false })
    .limit(5000);
  lines.push("\n## Speakers");
  for (const s of speakers || []) {
    const handle = String(s.x_handle || "").replace(/^@/, "");
    const name = [s.first_name, s.last_name].filter(Boolean).join(" ") || handle;
    const bio = (s.bio || "").replace(/\s+/g, " ").slice(0, 160);
    lines.push(`- [${name}](${baseUrl}/${handle}) — ${bio}`);
  }

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(lines.join("\n"));
}
```

(Honors the "podcast migration scope capped at top 5000" memory.)

- [ ] **Step 3: Unblock the dynamic feed and reference both in `robots.txt`**

The current `robots.txt` ends with `Disallow: /api/` for `User-agent: *` — that disallow takes precedence over a later `LLM-Content` reference and would prevent the very crawlers we built the feed for. Two changes to `public/robots.txt`:

1. **Add an explicit `Allow:` line ABOVE the disallow** (most-specific-wins for Googlebot, GPTBot, etc.):

```diff
 # Block access to API and internal paths
 User-agent: *
+Allow: /api/llms-full.txt
 Disallow: /api/
 Disallow: /_next/
 Disallow: /admin/
```

2. **Add `LLM-Content:` references above the existing `Sitemap:` line:**

```
LLM-Content: https://dlogos.xyz/llms.txt
LLM-Content: https://dlogos.xyz/api/llms-full.txt
```

> **Belt-and-braces alternative:** if you want the URL to be `/llms-full.txt` (no `/api/` prefix) so crawlers don't have to trust the Allow rule, add a Next.js rewrite in `next.config.js` instead:
> ```javascript
> { source: "/llms-full.txt", destination: "/api/llms-full.txt" }
> ```
> and reference `https://dlogos.xyz/llms-full.txt` from `robots.txt` and `llms.txt`. Either approach is fine — the `Allow:` line is one line; the rewrite is two and gives a cleaner URL. Pick one.

- [ ] **Step 4: Verify the dynamic feed is reachable per robots.txt**

```bash
/usr/bin/curl -s http://localhost:3100/llms.txt | head
/usr/bin/curl -s http://localhost:3100/api/llms-full.txt | head -20
# If using the rewrite alternative:
/usr/bin/curl -s http://localhost:3100/llms-full.txt | head -20
```

Use a robots.txt parser (or test with `curl -A "GPTBot/1.0"` against a Googlebot-aware checker) to confirm `/api/llms-full.txt` is reported as Allowed for `User-agent: *`. Online tools: https://technicalseo.com/tools/robots-txt/.

Expected: both return text content; the dynamic endpoint includes 100s of podcast lines; the URL is reported as Allowed.

### Task 7.4: Commit Phase 7

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx components/nomination/HeroSection.tsx components/nomination/NominationContextSection.tsx lib/seo.ts pages/_app.tsx public/llms.txt public/robots.txt pages/api/llms-full.txt.ts
git commit -m "feat(seo): speakable selectors, prod SITE_URL guard, llms.txt feeds"
```

---

## Phase 7.5 — Demote duplicate H1 on `/podcasts/[slug]`

`pages/podcasts/[slug]` currently renders the podcast title as `<h1>` twice — once in the page hero and again inside `V3PodcastPage`. Verified via `grep -oE '<h1\b' /tmp/podcast_as_googlebot.html | wc -l` → `2`. Multiple H1s on the same page is a documented Google quality signal that hurts ranking on programmatic pages. The hero `<h1>` in the page wins; the V3 component's title becomes `<h2>`.

### Task 7.5.1: Find the second H1

**Files:**
- Read: `components/podcast/v3/V3PodcastPage.tsx`

- [ ] **Step 1: Locate both H1 elements**

```bash
grep -nE "<h1\b|<H1\b" components/podcast/v3/V3PodcastPage.tsx components/podcast/v3/sections/*.tsx pages/podcasts/[slug]/index.tsx 2>/dev/null
```

Expected: at least two matches. Note the file:line for the **second** one (inside the V3 tree, not in the page itself).

### Task 7.5.2: Demote and verify

**Files:**
- Modify: the file/line identified in 7.5.1 (most likely `components/podcast/v3/V3PodcastPage.tsx` or one of `components/podcast/v3/sections/V3HeroSection.tsx`)

- [ ] **Step 1: Failing audit assertion**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `podcast-dwarkesh` row reports `h1Count 2 !== 1` for every UA.

- [ ] **Step 2: Demote the second H1 to H2**

Change the JSX from:

```tsx
<h1 className="text-3xl sm:text-4xl font-bold ... font-author">
  {podcast?.name ?? "Podcast"}
</h1>
```

to:

```tsx
<h2 className="text-3xl sm:text-4xl font-bold ... font-author">
  {podcast?.name ?? "Podcast"}
</h2>
```

(Keep the className identical — visual styling doesn't change. Only the heading level does.)

- [ ] **Step 3: Re-run the audit**

Run: `AEO_BASE_URL=http://localhost:3100 AEO_STRICT=1 npm run aeo:audit`
Expected: `podcast-dwarkesh` row reports `h1Count 1 === 1` for every UA. Heading-count assertion still passes (the h2 still counts toward `minHeadings`).

- [ ] **Step 4: Sanity-check other podcast pages**

Most podcast pages render through the same V3 component, so the fix lands everywhere at once. Sample 2-3 random slugs:

```bash
for slug in dwarkesh-podcast-9e1ec162 the-joe-rogan-experience-684639a4 the-daily-5c4d3e2f; do
  echo "$slug:"
  /usr/bin/curl -s -A "Mozilla/5.0 (compatible; Googlebot/2.1)" "http://localhost:3100/podcasts/$slug" \
    | grep -oE '<h1\b' | wc -l
done
```

Expected: `1` for each.

- [ ] **Step 5: Commit**

```bash
git add components/podcast/v3/V3PodcastPage.tsx
git commit -m "fix(seo): demote duplicate podcast title h1 to h2 on /podcasts/[slug]"
```

---

## Phase 8 — Final verification + CI gate

### Task 8.1: Build the production bundle and re-audit

- [ ] **Step 1: Stop the dev server, run a production build**

```bash
npm run build && npm run start &
sleep 8 # build takes longer than the cache window — but the audit only fires once
AEO_BASE_URL=http://localhost:3000 AEO_STRICT=1 npm run aeo:audit
```

Expected: `Total failures: 0` across all routes. Save the post-fix report:

```bash
cp /tmp/aeo-audit/_report.json docs/aeo-audit-after-2026-05-14.json
git add docs/aeo-audit-after-2026-05-14.json
```

### Task 8.2: Wire into CI

**Files:**
- Modify: `.github/workflows/<existing-ci>.yml`

- [ ] **Step 1: Add a self-contained job**

This repo's existing workflows don't expose a generic `build` job that other jobs can `needs:` against (verify with `grep -nE "^  [a-z_-]+:" .github/workflows/*.yml`). The audit therefore does its own build inline and stands alone. If you find an existing `build` job during that check that publishes the production bundle as an artifact, swap to `needs: build` + `actions/download-artifact` instead — but don't reference it speculatively.

```yaml
aeo-audit:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: actions/setup-node@v4
      with: { node-version: 22 }
    - run: npm ci
    - run: npx playwright install --with-deps chromium
    - run: npm run build
    - run: npm run start &
    - run: |
        for i in {1..30}; do
          curl -s -o /dev/null http://localhost:3000/ && break
          sleep 2
        done
    - run: AEO_BASE_URL=http://localhost:3000 npm run aeo:audit:ci
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/<file>.yml docs/aeo-audit-after-2026-05-14.json
git commit -m "ci: gate AEO audit on every PR"
```

### Task 8.3: Final commit + push

After every prior phase commit is in, push the branch:

```bash
git push -u origin claude/romantic-mayer-5e9e56
```

Open a PR to `develop` (per project memory: target develop, not main).

---

## Self-review

**Spec coverage**
- /speakers SSR + JSON-LD → Phase 3 ✓
- /podcasts list JSON-LD → Phase 1 ✓
- /podcasts/[slug] real votes + populated ItemList → Phase 2 ✓
- /podcasts/[slug] duplicate H1 → Phase 7.5 ✓
- /podcasts/[slug]/guests/[xHandle] thin bot HTML (Google "Crawled — currently not indexed") → Phase 2.5 ✓
- /blog/[slug] Article schema → Phase 4 ✓
- /profiles/[username] (individual speaker) → Phase 5 ✓
- TDD before/after → Phase 0 (baseline runner + expectations) and re-runs at the end of every phase ✓
- Per-platform OG image variation preserved while unifying the body → Phase 2.5 (`pickImageVariantForUA`) ✓
- "Real votes, thoughtful comments etc. not just empty data" → enforced by `nonEmpty` guard on JSON-LD builders + `mustNotContain` checks for `numberOfItems: 0` / `0 Nominations` / `0 Votes` in expectations ✓
- LLM crawlers (Claude, ChatGPT, Grok via xAI) → audit crawls with `Googlebot`, `GPTBot`, `ClaudeBot` UAs every run; already in `robots.txt`; reinforced with `llms.txt` feed (Phase 7) ✓
- Multi-UA SSR consistency → audit asserts the same thresholds for `default`/`googlebot`/`gptbot`/`claudebot` UAs (Task 0.2 `CRAWL_USER_AGENTS`) ✓

**Placeholder scan** — no "TBD"/"add validation"/"similar to Task N" found. Every code-touching step shows actual code. Three callouts where the engineer *must* verify something live in the code (RPC name in Task 3.1, existing CI workflow filename in Task 8.2, second-H1 location in Task 7.5.1) are explicit about what to look for and why.

**Type consistency** — `ServerSpeaker` shape used in `loadTrendingSpeakers` matches the `SpeakerSummary` consumed by `buildSpeakerListJsonLd`. `TopNominee` shape matches `NomineeSummary` consumed by `buildPodcastSeriesWithNomineesJsonLd`. `BlogPostSummary` matches what `loadPublishedPostBySlug` returns. `ShareImageVariant` in `lib/seo/imageForUserAgent.ts` is the union of variant codes already accepted by `getGuestShareImageUrl` — adding new platforms (`fb`/`li`/`sl`) is forward-compatible because the call site falls back to `gd` if the variant isn't generated yet.

**Risk callouts**
- `useKOLs` and `useHottestNominees` may not currently accept `fallbackData`. If they don't, Task 3.2 Step 2 needs an extra micro-task to thread the option through to the inner `useSWR` call. Both hooks are small wrappers — straightforward.
- `pages/profiles/[username].tsx` is 846 lines — the SSR data may already cover everything we need; Phase 5 mostly adds JSON-LD + a `<noscript>` fallback. If existing SSR is already rich enough that the audit passes after just the JSON-LD step, skip the noscript injection.
- The `lib/seo/jsonld.ts` `nonEmpty` guard throws when invoked with empty data. Each call site checks `.length > 0` before invoking. This is intentional: an empty `ItemList` is worse than no JSON-LD.
- **Phase 2.5 perf:** removing the bot fork means bots now render the full `GuestUserPage` server-side, which is a larger React tree. The page is already SSR'd for users on every request (`Cache-Control: private, no-store`), so the per-request cost doesn't change for users — bots just join the same pipeline. If TTFB regresses noticeably for bot UAs (measure via the manual `curl` step in Task 2.5.2 Step 7), the fallback is to keep `GuestBotPage` as a *content-rich* component (Option B from the original analysis) rather than reintroduce the head-only stub.
- **Phase 2.5 image variants:** `fb`, `li`, `sl` variants probably don't exist in `lib/share-templates/storage.ts` yet. The verification micro-step in Task 2.5.1 Step 4 makes this explicit — they fall back to `gd` cleanly. Generating platform-specific renders is a follow-up plan.
- **Phase 6 ships one migration** (`get_global_metrics` RPC) — not zero. It rides the standard `supabase/migrations/` → push-to-main → `supabase db push` pipeline (per project memory). The Phase 6 SSR work degrades cleanly to zeroed counters until the migration deploys, so the SSR PR can land independently of the migration PR if needed.
- Other phases require no migrations; the deploy path is the standard PR → develop → main release flow.

---

## Reviewer feedback addressed (changelog)

This plan went through a code-review pass after first draft. Each issue and the resolution:

| # | Finding | Resolution |
|---|---|---|
| P1 | Audit `mustContain: ["/profiles/"]` would never match because home/speakers SSR uses root-rewrite URLs (`/sama` → `/profiles/sama`) | Phase 0 Task 0.2: replaced literal substring matchers with `Matcher = string \| RegExp`; introduced `PROFILE_LINK_RE` and `PODCAST_LINK_RE` shared regexes that accept both URL forms |
| P1 | `buildPodcastSeriesWithNomineesJsonLd` would emit `numberOfItems: 0 / itemListElement: []` for podcasts with zero nominations — exactly what the audit forbids | Phase 0 Task 0.4: builder now appends ItemList only when `topNominees.length > 0`; added a unit test that asserts the empty case produces just `PodcastSeries` + `BreadcrumbList`. Updated `podcast-dwarkesh` expectation to require `PodcastSeries` + `BreadcrumbList` always, ItemList only when populated |
| P1 | `useKOLs` is positional (`(sortBy, limit, page, enabled)`) and the API uses RPC `get_user_list` — not `get_kol_list_v2` with `fallbackData` options | Phase 3 Task 3.1: switched to the real `get_user_list(sort_by, items_per_page, current_page)` signature; also dropped the `days` parameter (the `votes_count_period` sort key already restricts to a 7-day window inside the RPC). Phase 3 Task 3.2: replaced `fallbackData` threading with a server-data-as-first-paint render pattern that doesn't touch the hook signature |
| P1 | `/api/llms-full.txt` blocked by current `Disallow: /api/` | Phase 7 Task 7.3: added explicit `Allow: /api/llms-full.txt` line above the disallow (most-specific wins for Googlebot/GPTBot); documented an alternative rewrite-based approach that exposes the feed as `/llms-full.txt` |
| P2 | File-structure table promised `topComments` but Task 2.1 implementation didn't deliver them | Updated the file-structure row to honestly describe the field as `topTopics` (community-suggested topic/question titles for crawlable text). Phase 2 Task 2.1 loader now fetches via `get_topics_with_stats`, Task 2.2 SSR-renders the titles with upvote counts |
| P2 | CI job referenced a non-existent `needs: build` dependency | Phase 8 Task 8.2: dropped `needs: build`; the job now does its own `npm run build` inline with a callout to swap to `needs: build` only if a real upstream job exists |
| Add'l | `npm run aeo:audit -- --grep podcast-dwarkesh` referenced but unsupported | Phase 0 Task 0.3 runner: added `AEO_ROUTE` env var (substring match against `expectations.name`); Phase 2 Task 2.2 Step 6 updated to use `AEO_ROUTE=podcast-dwarkesh` |
| Add'l | `class="hero-section"` substring check is brittle when classes are merged | Phase 0 Task 0.2: added `mustHaveSelectors: string[]` field; Task 0.3 runner uses Playwright `page.locator(sel).count()` for DOM-shape assertions; updated `guest-sama-on-dwarkesh` expectation accordingly |
| Add'l | `loadHomeData` test mocked the inner loaders but not `createBackendSupabaseClient` — `loadGlobalCounters` would hit real Supabase | Phase 6 Task 6.1 Step 2: added explicit `jest.mock("@/services/backendAuthService")` with per-case `rpc` returns |
| Add'l | "Nominations" and "votes" counters would be identical (both = total `nomination_signatures` rows) | Phase 6 Task 6.1 Step 1: added a `get_global_metrics()` SQL function that uses `COUNT(DISTINCT (podcast_id, x_handle))` for nominations and `COUNT(*)` for votes; added a test asserting the two are not equal in normal data |
| Round 2 | Profile URL canon undecided — UI uses root rewrites (`/sama`), sitemaps use `/profiles/sama`, JSON-LD planned to use root | New Phase 0.5: `lib/seo/profileUrl.ts` helper, sweep of 7+ component callsites to use it, audit `PROFILE_LINK_RE` tightened to require `/profiles/`, `buildSpeakerListJsonLd` and `buildPersonProfileJsonLd` updated to emit canonical URLs. Page-level `<link rel="canonical">` set explicitly so the rewrite at `/sama` consolidates to `/profiles/sama` for indexing |
| Round 2 | `/explore` not in any sitemap | Task 6.3: added to `sitemap-static.xml.ts` with `priority: 0.9, changefreq: daily` |
| Round 2 | `/blog` listing page not in any sitemap | Task 6.3: added to `sitemap-static.xml.ts` with `priority: 0.8, changefreq: weekly` |
| Round 2 | Individual blog posts not in any sitemap | Task 4.3: new `pages/api/sitemap-blog.xml.ts` enumerates all published `blog_posts`; rewrite for `/sitemap-blog.xml` URL; entry added to the sitemap index |
