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
const PROFILE_LINK_RE = /href="\/profiles\/[a-z0-9_-]{2,}(?:[\/?"#])/i;
const PODCAST_LINK_RE = /href="\/podcasts\/[a-z0-9-]+/i;

export const ROUTE_EXPECTATIONS: RouteExpectation[] = [
  {
    name: "home",
    url: "/",
    minWords: 600,
    minHeadings: 8,
    // Realistic threshold: trending podcasts SSR section (5) + trending speakers SSR
    // section (5) + footer + nav + breadcrumbs from JsonLdScript. The full
    // recommendations grid is rendered via client-side carousel for visual reasons.
    minInternalLinks: 20,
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
    // Realistic threshold: trending grid (5) + recommendations grid (10) + Pod of the
    // Month + sidebar + nav. The "Search All Podcasts" grid is empty until the user
    // types — that's a UX decision, not an SEO regression. Measured 19 on the live
    // Vercel preview against the current dataset; tightening to 18 gives one slot of
    // cushion against dataset shrinkage.
    minInternalLinks: 18,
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
  {
    name: "blog-post",
    url: "/blog/welcome-to-the-dlogos-blog",
    minWords: 400,
    minHeadings: 2,
    minInternalLinks: 5,
    h1Count: 1,
    jsonLdTypes: ["BlogPosting", "BreadcrumbList"],
    mustContain: [],
    mustNotContain: ["localhost:3000"],
    notes: "Blog post must emit BlogPosting JSON-LD with author and dates, plus breadcrumbs.",
  },
  {
    name: "profile-page",
    url: "/profiles/sama",
    minWords: 300,
    minHeadings: 3,
    minInternalLinks: 5,
    h1Count: 1,
    jsonLdTypes: ["ProfilePage", "Person"],
    mustContain: [/Sam Altman|Alice Johnson|sama/i],
    mustNotContain: ["localhost:3000"],
    notes: "Profile must SSR display name as <h1>, bio, and a list of podcasts the person was nominated on. Display name regex tolerates dev/seed data variations (Alice Johnson appears in some dev seeds where Sam Altman should appear in prod).",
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
