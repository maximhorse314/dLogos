// Set env vars BEFORE any imports — frontendAuthService validates supabaseUrl at import time.
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

export {}; // force module scope — see topFansStaticRender.test.tsx's identical `require`-only top-level declarations

/**
 * Static-render proof for the Topics SWR→TanStack migration.
 *
 * Renders the REAL, unmodified getServerSideProps + V3PodcastPage +
 * ShapeDiscussionSection + useTopicsInfinite chain through
 * ReactDOMServer.renderToStaticMarkup — the same technique as
 * topFansStaticRender.test.tsx. The ONLY thing mocked is the backend RPC layer
 * (get_podcast_page_bundle); everything from there up runs unmodified, so this
 * proves the SSR-seeded topicsKeys.list() cache entry is what
 * useTopicsInfinite (inside ShapeDiscussionSection) actually reads on first
 * paint — a real topic title from the mocked bundle must appear in the static
 * HTML with no client fetch involved.
 */
// `require`d (not `import`ed) deliberately — see the identical gotcha called
// out at the top of getServerSideProps.test.ts / topFansStaticRender.test.tsx:
// ES `import`s are hoisted above plain statements, which would run
// V3PodcastPage's real dependency chain before the process.env assignments.
const ReactDOMServer = require("react-dom/server");
const { QueryClient, QueryClientProvider, HydrationBoundary } = require("@tanstack/react-query");
// Type-only module (no runtime deps), safe to load before the env assignments
// matter — and the mocked bundle must echo the REAL per-type page size, since
// that number is what the seed's pagination.limit is asserted against below.
const { TOPICS_PAGE_SIZE } = require("@/lib/podcast/defaults");

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: null, isLoading: false }) }));

// The activity feed is assembled in JS (deliberately — see the
// get_podcast_page_bundle migration comment), so it is stubbed at that seam
// rather than through the RPC mock below. Its rows still travel the real path:
// loadPodcastDetailWithTopNominees -> getServerSideProps seed ->
// podcastPageKeys.activityFeed -> usePodcastActivity -> V3ActivityFeed.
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

// `marked` is ESM-only and unrelated to this proof (pulled in transitively via
// ShapeDiscussionSection); Jest's default transform can't parse node_modules ESM.
jest.mock("marked", () => ({ marked: (s: string) => s, Marked: class {} }));

// Best-effort network safety net for the handful of ancillary client hooks
// V3PodcastPage mounts — they read from the hydrated cache for their
// SSR-seeded keys and otherwise degrade to empty/loading state harmlessly for
// a static (non-hydrating, no-effects) render. Also covers /api/v2/autoseed,
// which ShapeDiscussionSection's useAutoSeedMissingInfo would otherwise call.
global.fetch = jest.fn().mockResolvedValue({
  ok: true,
  json: async () => ({ success: true, data: {} }),
}) as any;

function mockBuildBundle() {
  return {
    podcast: {
      id: "p1",
      slug: "the-pod",
      name: "The Pod",
      image_url: "img.jpg",
      description: "d",
      updated_at: "2026-09-01T00:00:00Z",
      page_config: {
        sections: [
          { id: "guest_suggestions", visible: false },
          { id: "topics_questions", visible: true },
        ],
        // Must be set here too, not just on the bundle's `hero_flags` echo
        // below: V3PodcastPage reads `podcast.page_config.hero` directly (the
        // raw stored config) to decide `showHeroTopics` and to build V3Hero's
        // `heroConfig` prop — a real podcast row has both agree (they're the
        // same page_config), so the mock keeps them in sync too.
        hero: { show_topics_questions: true },
      },
    },
    nominations: [],
    total_nominees: 0,
    // ONE merged (both types together) array, exactly as the RPC now returns
    // it — no more topics_statements/topics_questions pair. The per-type
    // totals below are deliberately far larger than this slice: this podcast
    // has 139 topics and we are seeding page 1.
    topics: [
      { id: "topic-1", title: "Should AI regulate itself?", type: "statement", votes_count: 7 },
      { id: "topic-2", title: "What is the future of podcasting?", type: "question", votes_count: 2 },
    ],
    hero_topics: [
      { id: "topic-hero", title: "Who should own model weights?", type: "question", votes_count: 91 },
    ],
    total_topics: 139,
    total_statements: 80,
    total_questions: 59,
    limits: { nominations: 12, topics: TOPICS_PAGE_SIZE, media: 12, episodes: 12, hero_topics: 3 },
    media: [],
    total_media: 0,
    field_counts: [{ field: null, nomination_count: 0 }],
    nomination_signatures_count: 0,
    topics_count: 139,
    hero_flags: {
      show_stats: true,
      show_stat_nominations: true,
      show_stat_votes: true,
      show_stat_questions: true,
      show_activity_feed: true, // assemblePodcastActivity is stubbed above
      // On, so this proof also covers the hero-topics seed; the off case (the
      // default) is asserted in getServerSideProps.test.ts.
      show_topics_questions: true,
    },
    top_fans: [],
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

// The bundle above has a non-zero total_topics, so the fire-and-forget
// auto-seed trigger (Task 2) never fires here — nothing to mock/assert on for
// that path in this proof, which is purely about the read side.
jest.mock("@/services/opsRunner", () => ({
  ...jest.requireActual("@/services/opsRunner"),
  submitSeedingEnsure: jest.fn().mockResolvedValue({ jobId: "job1", deduped: false }),
}));

describe("topics static render", () => {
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

  it("renders a real topic title from the SSR-seeded topicsKeys.list cache with no client fetch", async () => {
    const result: any = await runSsr();
    expect(result.props).toBeDefined();

    const html = renderPage(result.props);

    // The proof: a real topic + question title from the mocked bundle renders
    // in the static HTML — useTopicsInfinite (inside ShapeDiscussionSection)
    // read them straight from the SSR-seeded topicsKeys.list cache entry, not
    // from a client fetch (there is none on a static render).
    expect(html).toContain("Should AI regulate itself?");
    expect(html).toContain("What is the future of podcasting?");
  });

  it("seeds ONE merged entry with the real podcast-wide total, so another page is reachable", async () => {
    const { topicsKeys } = require("@/lib/queryKeys");
    const result: any = await runSsr();

    const mergedEntry = result.props.dehydratedState.queries.find(
      (q: any) =>
        JSON.stringify(q.queryKey) ===
        JSON.stringify(topicsKeys.list("p1", { sort: "most_upvoted", accessToken: null })),
    );
    expect(mergedEntry).toBeDefined();

    // No per-type LIST entries seeded — the "Topics"/"Questions" tabs are lazy
    // and fetch on their own once opened; only the merged "All" list key is
    // seeded here. (topicsKeys.hero is a separate, deliberately-distinct entry
    // — see its own test below — so it's excluded rather than counted as a
    // second "list" entry: its shape is ["topics", id, "hero", token], where
    // index 2 is literally the string "hero", never a `list` key's `source`.)
    const anyTopicsListEntries = result.props.dehydratedState.queries.filter(
      (q: any) =>
        Array.isArray(q.queryKey) &&
        q.queryKey[0] === "topics" &&
        q.queryKey[1] === "p1" &&
        q.queryKey[2] !== "hero",
    );
    expect(anyTopicsListEntries).toHaveLength(1);

    const page = mergedEntry.state.data.pages[0];
    // The bug: this used to be the SLICE length (2 here), which made
    // total_pages 1 and hasNextPage false — "Show more" could never fetch.
    expect(page.topics).toHaveLength(2);
    expect(page.pagination.total_count).toBe(139); // total_topics, both types
    // And the limit is the one the client requests page 2 at, so page 2
    // resumes where this page stopped instead of skipping rows.
    expect(page.pagination.limit).toBe(TOPICS_PAGE_SIZE);
    expect(page.pagination.total_pages).toBeGreaterThan(1);
  });

  it("seeds the hero's top topics at the key the hero query reads", async () => {
    const { topicsKeys } = require("@/lib/queryKeys");
    const result: any = await runSsr();

    const heroEntry = result.props.dehydratedState.queries.find(
      (q: any) => JSON.stringify(q.queryKey) === JSON.stringify(topicsKeys.hero("p1", null)),
    );
    expect(heroEntry).toBeDefined();
    expect(heroEntry.state.data).toEqual([
      expect.objectContaining({ title: "Who should own model weights?" }),
    ]);

    // V3Hero's "Top 3 cards" block used to be dead code (a literal
    // `{false && (...)}`), so this title rendered nowhere no matter what was
    // seeded. Now that the block is live and gated per-card on
    // heroConfig.show_topics_questions (on in this mock's page_config.hero),
    // the Questions card renders straight from this hydrated cache entry —
    // no client fetch involved in a static render.
    const html = renderPage(result.props);
    expect(html).toContain("Who should own model weights?");
  });

  it("renders the activity feed's real content in the static HTML", async () => {
    const result: any = await runSsr();
    const html = renderPage(result.props);

    // The feed used to be seeded at podcastPageKeys.activityFeed while
    // usePodcastActivity read SWR under a completely different key — so this
    // payload was serialized into __NEXT_DATA__, read by nobody, and the
    // browser cold-fetched the feed anyway. Same key now, so a static render
    // (no effects, no fetch) shows real rows.
    expect(html).toContain(ACTIVITY_ACTOR);
  });
});
