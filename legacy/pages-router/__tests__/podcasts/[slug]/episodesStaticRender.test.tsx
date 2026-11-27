// Set env vars BEFORE any imports — frontendAuthService validates supabaseUrl at import time.
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

// Keeps this file a module (own scope) rather than a global script — without
// this, its top-level `const`s (ReactDOMServer, etc., declared via `require`
// below, deliberately not `import`) collide with topFansStaticRender.test.tsx's
// identically-named top-level consts under tsc, which treats two script files
// with no import/export as sharing one global scope.
export {};

/**
 * Static-render proof for folding "Latest Episodes" into get_podcast_page_bundle.
 *
 * Renders the REAL, unmodified getServerSideProps + V3PodcastPage component
 * tree (no stubbing of V3PodcastPage) through ReactDOMServer.renderToStaticMarkup.
 * The ONLY thing mocked is the backend RPC/table layer — everything from there
 * up (loadPodcastDetailWithTopNominees, getServerSideProps, V3PodcastPage,
 * V3LatestEpisodes) runs unmodified.
 *
 * Two things this proves together:
 *  1. A real episode title from the bundle's "episodes" key appears in the
 *     static HTML — i.e. episodes reach the page purely through the RPC bundle.
 *  2. The mocked Supabase client's `.from("episodes")` chain is never invoked
 *     (getServerSideProps no longer calls the retired getEpisodesFirstPage,
 *     which used to do a table read plus, on a never-synced podcast, a live
 *     RSS `fetch`) — proving the hot path makes exactly ONE backend call
 *     (the `get_podcast_page_bundle` RPC) for all of page 1, not a second
 *     network/DB round trip for episodes.
 */
// `require`d (not `import`ed) deliberately — see the identical gotcha in
// topFansStaticRender.test.tsx / getServerSideProps.test.ts: ES `import`s are
// hoisted above the process.env assignments above by Babel.
const ReactDOMServer = require("react-dom/server");
const { QueryClient, QueryClientProvider, HydrationBoundary } = require("@tanstack/react-query");

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: null }) }));
jest.mock("marked", () => ({ marked: (s: string) => s, Marked: class {} }));

// Best-effort network safety net for the handful of ancillary client hooks
// V3PodcastPage mounts that aren't the focus of this proof. Also lets the
// test assert this is NEVER called with an RSS-shaped request — proving no
// live feed fetch happens on this path.
const fetchMock = jest.fn().mockResolvedValue({
  ok: true,
  json: async () => ({ success: true, data: {} }),
});
global.fetch = fetchMock as any;

const REAL_EPISODE_TITLE = "How AI Will Reshape Podcasting — Live Deep Dive";

function mockBuildBundle() {
  return {
    podcast: {
      id: "p1",
      slug: "the-pod",
      name: "The Pod",
      image_url: "img.jpg",
      description: "d",
      feed_url: "https://example.com/feed.xml",
      updated_at: "2026-09-01T00:00:00Z",
      page_config: {
        sections: [
          { id: "guest_suggestions", visible: true },
          { id: "latest_episodes", visible: true },
        ],
      },
    },
    nominations: [],
    total_nominees: 0,
    topics: [],
    hero_topics: [],
    total_topics: 0,
    total_statements: 0,
    total_questions: 0,
    limits: { nominations: 12, topics: 5, media: 12, episodes: 12, hero_topics: 3 },
    media: [],
    total_media: 0,
    field_counts: [{ field: null, nomination_count: 0 }],
    nomination_signatures_count: 0,
    topics_count: 0,
    hero_flags: {
      show_stats: true,
      show_stat_nominations: true,
      show_stat_votes: true,
      show_stat_questions: false,
      show_activity_feed: false, // keep assemblePodcastActivity out of scope
    },
    // The bundle's own "episodes" key — what get_podcast_page_bundle's plain
    // `episodes` table read now returns, column set matching EPISODE_COLUMNS.
    episodes: [
      {
        id: "ep-1",
        guid: "guid-1",
        title: REAL_EPISODE_TITLE,
        description: "d",
        date_published: "2026-08-15T00:00:00Z",
        duration_seconds: 3600,
        audio_url: "https://example.com/ep1.mp3",
        episode_url: "https://example.com/ep1",
        image_url: "https://example.com/ep1.jpg",
        slug: "how-ai-will-reshape-podcasting",
        categories: ["ai"],
        tags: [],
        youtube_url: null,
      },
    ],
    total_episodes: 1,
  };
}

jest.mock("@/services/backendAuthService", () => {
  const bundle = mockBuildBundle();
  // Tracks every table this mocked client's `.from(...)` is asked to read —
  // asserted below to prove `episodes` is never one of them.
  const fromCalls: string[] = [];
  const chain: any = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    in: jest.fn(() => Promise.resolve({ data: [], error: null })),
    order: jest.fn(() => chain),
    range: jest.fn(() => chain),
    then: (resolve: any) => resolve({ data: [], error: null, count: 0 }),
  };
  const client = {
    from: jest.fn((table: string) => {
      fromCalls.push(table);
      return chain;
    }),
    rpc: jest.fn((name: string) => {
      if (name === "get_podcast_page_bundle") {
        return Promise.resolve({ data: bundle, error: null });
      }
      return Promise.resolve({ data: null, error: { message: `unmocked rpc ${name}` } });
    }),
  };
  (client as any).__fromCalls = fromCalls;
  return {
    createBackendSupabaseClient: () => client,
    createBackendServiceRoleClient: () => client,
    __mockClient: client,
  };
});

describe("episodes static render (get_podcast_page_bundle fold-in)", () => {
  it("renders a real episode title from the bundle, with zero table/RSS calls for episodes", async () => {
    const { getServerSideProps } = require("@/pages/pages/podcasts/[slug]/index");
    const { V3PodcastPage } = require("@/components/podcast/v3/V3PodcastPage");
    const { __mockClient } = require("@/services/backendAuthService");

    const result: any = await getServerSideProps({
      params: { slug: "the-pod" },
      res: { setHeader: jest.fn() },
    } as any);

    expect(result.props).toBeDefined();
    const {
      initialPodcast, initialUrl, shareImageUrl,
      initialTotalVoteCount, initialHeroStats, dehydratedState,
    } = result.props;

    const queryClient = new QueryClient();

    const html = ReactDOMServer.renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <V3PodcastPage
            podcast={initialPodcast}
            initialUrl={initialUrl}
            shareImageUrl={shareImageUrl}
            initialTotalVoteCount={initialTotalVoteCount}
            initialHeroStats={initialHeroStats}
          />
        </HydrationBoundary>
      </QueryClientProvider>
    );

    // (1) The real episode title reached the static HTML purely through the
    // bundle RPC — no separate episodes fetch was needed to render it.
    expect(html).toContain(REAL_EPISODE_TITLE);

    // (2) The mocked Supabase client's `.from(...)` was never asked to read
    // the `episodes` table — proving getServerSideProps makes no table read
    // (and, by extension, no live RSS `fetch` fallback either — that fallback
    // only ever ran once a table read came back empty) for episodes.
    expect(__mockClient.__fromCalls).not.toContain("episodes");

    // Global fetch (the seam the old live-RSS fallback used) was never asked
    // to hit anything RSS/feed-shaped.
    const fetchedUrls = fetchMock.mock.calls.map((c: any[]) => String(c[0]));
    expect(fetchedUrls.some((u) => u.includes("feed.xml"))).toBe(false);
  });
});
