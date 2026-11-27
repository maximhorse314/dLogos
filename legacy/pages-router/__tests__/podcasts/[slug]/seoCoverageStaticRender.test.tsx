// Set env vars BEFORE any imports — frontendAuthService validates supabaseUrl at import time.
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

export {}; // force module scope — see topicsStaticRender.test.tsx

/**
 * Whole-page SEO coverage proof.
 *
 * The sibling static-render tests each prove ONE section (topics, top fans,
 * episodes). This one is the crawler's-eye view: with every section visible, it
 * asserts that a bot receiving only the server HTML — no JS, no hydration, no
 * client fetch — sees real content for EVERY data category the page carries:
 * nominee names, community-highlight media, podcast identity (name /
 * description / host / categories / tags) and the hero stat numbers.
 *
 * Only the backend RPC layer is mocked; getServerSideProps, V3PodcastPage and
 * every section component below it run unmodified.
 */
const ReactDOMServer = require("react-dom/server");
const { QueryClient, QueryClientProvider, HydrationBoundary } = require("@tanstack/react-query");
const { TOPICS_PAGE_SIZE } = require("@/lib/podcast/defaults");

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: null, isLoading: false }) }));

const ACTIVITY_ACTOR = "Marguerite Ashworth";
jest.mock("@/lib/podcast/assembleActivity", () => ({
  assemblePodcastActivity: jest.fn().mockResolvedValue([
    {
      id: "act-1",
      type: "vote",
      actor: { name: "Marguerite Ashworth", image_url: null, x_handle: "marguerite" },
      target: { name: "Grigori Perelman", image_url: null, x_handle: "grigori" },
      created_at: "2026-09-01T00:00:00Z",
    },
  ]),
}));

jest.mock("marked", () => ({ marked: (s: string) => s, Marked: class {} }));

global.fetch = jest.fn().mockResolvedValue({
  ok: true,
  json: async () => ({ success: true, data: {} }),
}) as any;

// Distinctive strings — each stands for one data category a crawler must see.
const NOMINEE_NAME = "Grigori Perelman";
const HIGHLIGHT_DESC = "Clip about Poincare conjecture";
const HIGHLIGHT_SUBMITTER_NAME = "Community Contributor";
const PODCAST_NAME = "The Conjecture Pod";
const PODCAST_DESC = "Long-form talks about unsolved problems.";
const HOST_NAME = "Sofia Kovalevskaya";
const CATEGORY = "Mathematics";
const TAG = "number-theory";
const TOPIC_TITLE = "Should AI regulate itself?";
const EPISODE_TITLE = "Episode 1: The Millennium Prizes";

function mockBuildBundle() {
  return {
    podcast: {
      id: "p1",
      slug: "the-pod",
      name: PODCAST_NAME,
      image_url: "img.jpg",
      description: PODCAST_DESC,
      host: HOST_NAME,
      categories: [CATEGORY],
      tags: [TAG],
      feed_url: "https://example.com/feed.xml",
      updated_at: "2026-09-01T00:00:00Z",
      page_config: {
        // Every section on, so one render covers the whole page.
        sections: [
          { id: "guest_suggestions", visible: true, order: 1 },
          { id: "topics_questions", visible: true, order: 2 },
          { id: "community_highlights", visible: true, order: 3 },
          { id: "latest_episodes", visible: true, order: 4 },
          { id: "top_fans", visible: true, order: 5 },
        ],
      },
    },
    nominations: [
      {
        nominee_profile_id: "prof-1",
        slug: "grigori-perelman",
        x_handle: "grigori",
        first_name: "Grigori",
        last_name: "Perelman",
        image_url: null,
        bio: null,
        total_count: 42,
        period_count: 42,
        first_signed_at: "2026-08-01T00:00:00Z",
        latest_signed_at: "2026-09-01T00:00:00Z",
        signatures: [],
      },
    ],
    total_nominees: 1,
    topics: [{ id: "topic-1", title: TOPIC_TITLE, type: "statement", votes_count: 7 }],
    hero_topics: [],
    total_topics: 139,
    total_statements: 80,
    total_questions: 59,
    limits: { nominations: 12, topics: TOPICS_PAGE_SIZE, media: 12, episodes: 12, hero_topics: 3 },
    media: [
      {
        id: "media-1",
        podcast_id: "p1",
        asset_url: "https://youtube.com/watch?v=abc",
        asset_type: "media",
        description: HIGHLIGHT_DESC,
        status: "approved",
        show_on_podcast: true,
        order: 1,
        created_at: "2026-09-01T00:00:00Z",
        updated_at: "2026-09-01T00:00:00Z",
        creator_id: "submitter-1",
        submitter: {
          id: "submitter-1",
          first_name: "Community",
          last_name: "Contributor",
          x_handle: null,
          image_url: null,
          slug: "community-contributor",
        },
      },
    ],
    total_media: 1,
    episodes: [
      {
        id: "ep-1",
        guid: "guid-1",
        title: EPISODE_TITLE,
        description: "About the seven problems.",
        date_published: "2026-08-20T00:00:00Z",
        duration_seconds: 3600,
        audio_url: "https://example.com/1.mp3",
        episode_url: "https://example.com/1",
        image_url: null,
        slug: "episode-1",
        categories: [],
        tags: [],
        youtube_url: null,
      },
    ],
    total_episodes: 1,
    field_counts: [{ field: null, nomination_count: 7 }],
    nomination_signatures_count: 123,
    topics_count: 139,
    hero_flags: {
      show_stats: true,
      show_stat_nominations: true,
      show_stat_votes: true,
      show_stat_questions: true,
      show_activity_feed: true,
      show_topics_questions: false,
    },
    top_fans: [
      { signer_id: "fan-1", first_name: "Old", last_name: "Fan", x_handle: "oldfan", image_url: null, points: 9 },
    ],
  };
}

jest.mock("@/services/backendAuthService", () => {
  const bundle = mockBuildBundle();
  const chain: any = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    in: jest.fn(() => Promise.resolve({ data: [], error: null })),
    order: jest.fn(() => chain),
    range: jest.fn(() => chain),
    then: (resolve: any) => resolve({ data: [], error: null, count: 0 }),
  };
  const client = {
    from: jest.fn().mockReturnValue(chain),
    rpc: jest.fn((name: string) => {
      if (name === "get_podcast_page_bundle") {
        return Promise.resolve({ data: bundle, error: null });
      }
      return Promise.resolve({ data: null, error: { message: `unmocked rpc ${name}` } });
    }),
  };
  return {
    createBackendSupabaseClient: () => client,
    createBackendServiceRoleClient: () => client,
  };
});

jest.mock("@/services/opsRunner", () => ({
  ...jest.requireActual("@/services/opsRunner"),
  submitSeedingEnsure: jest.fn().mockResolvedValue({ jobId: "job1", deduped: false }),
}));

describe("whole-page SEO coverage (no JS, server HTML only)", () => {
  function renderPage(props: any) {
    const { V3PodcastPage } = require("@/components/podcast/v3/V3PodcastPage");
    const { initialPodcast, initialUrl, shareImageUrl, initialTotalVoteCount, initialHeroStats, dehydratedState } = props;
    return ReactDOMServer.renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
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
  }

  const runSsr = () => {
    const { getServerSideProps } = require("@/pages/pages/podcasts/[slug]/index");
    return getServerSideProps({
      params: { slug: "the-pod" },
      res: { setHeader: jest.fn() },
    } as any);
  };

  let html = "";
  let props: any;

  beforeAll(async () => {
    const result: any = await runSsr();
    props = result.props;
    html = renderPage(props);
  });

  it("podcast identity: name, description, host, categories, tags", () => {
    expect(html).toContain(PODCAST_NAME);
    expect(html).toContain(PODCAST_DESC);
    expect(html).toContain(HOST_NAME);
    expect(html).toContain(CATEGORY);
    expect(html).toContain(TAG);
  });

  it("nominations: a real nominee name renders from the hydrated cache", () => {
    expect(html).toContain(NOMINEE_NAME);
  });

  // CommunityHighlightsV2 renders each clip/link as an embed PLUS a caption
  // (MediaMetaBlock, under every card type) carrying the row's description,
  // submitter name, and submission date — all read straight off the
  // SSR-seeded podcastPageKeys.media row (get_podcast_page_bundle's "media"
  // key joins `submitter` from `profiles`), no client fetch. This used to be
  // embed-only: the submitter name came from a `useEffect` + `profileService`
  // call that never resolves during a static/server render, so a crawler saw
  // images with no attributing text for the whole section.
  it("community highlights: embed, description, and submitter name all reach the markup", () => {
    // Rendered as an embed thumbnail derived from the clip's asset_url — proof
    // the seeded row reached the component on the server.
    expect(html).toContain("youtube.com/vi/abc/maxresdefault.jpg");
    expect(html).toContain(HIGHLIGHT_DESC);
    expect(html).toContain(HIGHLIGHT_SUBMITTER_NAME);
  });

  it("topics and episodes render real titles", () => {
    expect(html).toContain(TOPIC_TITLE);
    expect(html).toContain(EPISODE_TITLE);
  });

  it("activity feed and top fans render real names", () => {
    expect(html).toContain(ACTIVITY_ACTOR);
    expect(html).toContain("Old Fan");
  });

  it("hero stat numbers come from the bundle, not zeros", () => {
    expect(props.initialHeroStats).toEqual(
      expect.objectContaining({ guestNominations: 7, totalVotes: 123, questionsCovered: 139 }),
    );
    expect(html).toContain("123");
  });

  it("SEO props are populated for the document head", () => {
    expect(props.initialUrl).toContain("/podcasts/the-pod");
    expect(typeof props.shareImageUrl).toBe("string");
    expect(props.shareImageUrl.length).toBeGreaterThan(0);
  });
});
