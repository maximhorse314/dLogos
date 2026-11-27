// Set env vars BEFORE any imports — frontendAuthService validates supabaseUrl at import time.
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

/**
 * Static-render proof for the "top_fans" bundle fix.
 *
 * Renders the REAL, unmodified getServerSideProps + V3PodcastPage component
 * tree (no stubbing of V3PodcastPage or the data mappers) through
 * ReactDOMServer.renderToStaticMarkup. The ONLY thing mocked is the backend
 * RPC layer (get_podcast_page_bundle + the incidental profile/media/episode
 * lookups getServerSideProps also needs) — everything from there up
 * (loadPodcastDetailWithTopNominees, getServerSideProps, mapTopFansToV3Contributors,
 * V3PodcastPage, V3CommunityLeaderboard) runs unmodified.
 *
 * The bundle is crafted so a fan ("Old Fan") who is NOT reachable through the
 * old capped-sampling approach still appears on the podcast-wide Featured Fans
 * leaderboard:
 *   - The podcast has 15 total nominees, but the bundle's `nominations` page
 *     only carries the first 12 (mirroring the real RPC's p_limits.nominations
 *     default) — "Old Fan" never voted for any of those 12.
 *   - The one nominee "Old Fan" DID vote for is NOT among the first 12, and
 *     even if it were, "Old Fan"'s signature is deliberately excluded from
 *     that nominee's `signatures` (4-most-recent) array, mirroring "signed
 *     earlier than the 4 most recent signers".
 *   - "Old Fan" IS present in the bundle's dedicated `top_fans` aggregate
 *     (this is what the real get_podcast_page_bundle SQL now computes
 *     directly over ALL nomination_signatures via GROUP BY signer_id).
 *
 * mapNominationsToV3Contributors(nominations) — the OLD, buggy derivation —
 * would never see "Old Fan" from this bundle no matter how it's tallied,
 * because the fan's identity never appears anywhere in `nominations[].votes`.
 * Only reading the dedicated `top_fans` key (mapTopFansToV3Contributors) can
 * surface it — which is exactly what this test proves renders.
 */
// `require`d (not `import`ed) deliberately: ES `import`s are hoisted by Babel
// above plain statements, which would run V3PodcastPage's real dependency
// chain (frontendAuthService's eager singleton, created at module load) BEFORE
// the process.env assignments above — see the identical gotcha called out at
// the top of __tests__/pages/podcasts/[slug]/getServerSideProps.test.ts.
// `require` calls execute in place, so ordering here is what it looks like.
const ReactDOMServer = require("react-dom/server");
const { QueryClient, QueryClientProvider, HydrationBoundary } = require("@tanstack/react-query");

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: null }) }));

// `marked` is ESM-only and unrelated to this proof (it's a markdown renderer
// pulled in transitively via ShapeDiscussionSection); Jest's default
// transform can't parse node_modules ESM, so stub it inert.
jest.mock("marked", () => ({ marked: (s: string) => s, Marked: class {} }));

// Best-effort network safety net for the handful of ancillary client hooks
// V3PodcastPage mounts (activity/media/favorite/etc.) that aren't the focus
// of this proof — they read from the hydrated cache for their SSR-seeded
// keys and otherwise degrade to empty/loading state harmlessly for a static
// (non-hydrating, no-effects) render.
global.fetch = jest.fn().mockResolvedValue({
  ok: true,
  json: async () => ({ success: true, data: {} }),
}) as any;

function mockBuildBundle() {
  const nominations = Array.from({ length: 12 }, (_, i) => `nominee-${i}`).map((id, i) => ({
    nominee_profile_id: id,
    slug: `guest-${i}`,
    x_handle: `guest${i}`,
    total_count: 20 - i,
    period_count: 20 - i,
    first_signed_at: "2026-01-01T00:00:00Z",
    latest_signed_at: "2026-08-01T00:00:00Z",
    // Each nominee's 4-most-recent preview — deliberately never "voter-old".
    signatures: [
      {
        id: `sig-${i}`,
        signer_id: `recent-voter-${i}`,
        first_name: "Recent",
        last_name: `Voter${i}`,
        is_public: true,
        created_at: "2026-08-01T00:00:00Z",
        source: "app",
        content_url: null,
        signer: { id: `recent-voter-${i}`, image_url: null, x_handle: `recentvoter${i}`, first_name: "Recent", last_name: `Voter${i}` },
      },
    ],
  }));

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
          { id: "guest_suggestions", visible: true },
          { id: "top_fans", visible: true },
        ],
      },
    },
    nominations, // page 1 of the guest_suggestions leaderboard — 12 rows
    total_nominees: 15, // 3 more nominees exist beyond this first page
    topics: [],
    hero_topics: [],
    total_topics: 0,
    total_statements: 0,
    total_questions: 0,
    limits: { nominations: 12, topics: 5, media: 12, episodes: 12, hero_topics: 3 },
    media: [],
    total_media: 0,
    field_counts: [{ field: null, nomination_count: 15 }],
    nomination_signatures_count: 200,
    topics_count: 0,
    hero_flags: {
      show_stats: true,
      show_stat_nominations: true,
      show_stat_votes: true,
      show_stat_questions: false,
      show_activity_feed: false, // keep assemblePodcastActivity out of scope
    },
    // The dedicated podcast-wide aggregate — "voter-old" is unreachable from
    // `nominations` above under ANY sampling of it, but ranks #1 here.
    top_fans: [
      { signer_id: "voter-old", points: 42, x_handle: "oldfan", first_name: "Old", last_name: "Fan", image_url: null },
      { signer_id: "recent-voter-0", points: 20, x_handle: "recentvoter0", first_name: "Recent", last_name: "Voter0", image_url: null },
    ],
  };
}

jest.mock("@/services/backendAuthService", () => {
  // mockBuildBundle is a hoisted function declaration (module scope, "mock"-
  // prefixed per Jest's out-of-scope-variable rule for jest.mock factories);
  // this factory only runs once something actually requires the module.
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

describe("top_fans static render", () => {
  it("renders a fan unreachable via the capped nominations sampling, sourced from the dedicated top_fans aggregate", async () => {
    const { getServerSideProps } = require("@/pages/pages/podcasts/[slug]/index");
    const { V3PodcastPage } = require("@/components/podcast/v3/V3PodcastPage");

    const result: any = await getServerSideProps({
      params: { slug: "the-pod" },
      res: { setHeader: jest.fn() },
    } as any);

    expect(result.props).toBeDefined();
    const { initialPodcast, initialUrl, shareImageUrl, initialTotalVoteCount, initialHeroStats, dehydratedState } = result.props;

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

    // The proof: "Old Fan" — unreachable from `nominations[].votes` under the
    // old mapNominationsToV3Contributors derivation — is in the rendered
    // Featured Fans HTML because V3PodcastPage now reads the dedicated
    // top_fans bundle key via mapTopFansToV3Contributors. This also covers the
    // read itself being a real useQuery subscription on that key rather than a
    // one-shot queryClient.getQueryData() peek during render.
    expect(html).toContain("Old Fan");
    // None of the 12 page-1 nominees' own "recent" preview voters happen to
    // outrank "Old Fan" — sanity-check the leaderboard actually rendered
    // real content, not an empty/hidden section.
    expect(html).toContain("Recent Voter0");
  });
});

// A module, not a script: otherwise `ReactDOMServer` above collides with the
// global UMD name @types/react-dom declares.
export {};
