// Set env vars BEFORE any imports — frontendAuthService validates supabaseUrl at import time.
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

// Stub out the heavy V3 page component — we only test getServerSideProps prop shape.
jest.mock("@/components/podcast/v3/V3PodcastPage", () => ({ V3PodcastPage: () => null }));
// Stub hooks that import frontendAuthService at module-load (not needed for SSR test).
jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: null }) }));
jest.mock("@/hooks/usePodcast", () => ({ usePodcast: (_: any, p: any) => ({ podcast: p, updatePodcast: jest.fn(), mutatePodcast: jest.fn() }) }));

// Test file lives at __tests__/pages/podcasts/[slug]/ — page is at the
// mirror location under pages/. Use the @/ alias so the path is stable
// regardless of where this file sits in the test tree.
import { getServerSideProps } from "@/pages/pages/podcasts/[slug]/index";
import { podcastPageKeys, topicsKeys } from "@/lib/queryKeys";
import { PODCAST_ACTIVITY_LIMIT, TOPICS_PAGE_SIZE } from "@/lib/podcast/defaults";
import { submitSeedingEnsure } from "@/services/opsRunner";

// submitSeedingEnsure is the ops-runner chokepoint for the fire-and-forget
// topics auto-seed trigger — mocked so tests can assert whether it fired
// without a real ops-runner call. runInBackground is left real: it already
// swallows+logs rejections (see services/opsRunner/runInBackground.ts), which
// is exactly the "a rejected mock must not fail/delay the response" behavior
// under test below.
jest.mock("@/services/opsRunner", () => ({
  ...jest.requireActual("@/services/opsRunner"),
  submitSeedingEnsure: jest.fn().mockResolvedValue({ jobId: "job1", deduped: false }),
}));

const mockSubmitSeedingEnsure = submitSeedingEnsure as jest.Mock;

const BASE_BUNDLE = {
  podcast: {
    id: "p1",
    slug: "p",
    name: "P",
    image_url: "img",
    updated_at: "2026-05-01T00:00:00Z",
    page_config: null as any,
  },
  topNominees: [
    {
      x_handle: "sama",
      display_name: "Sam Altman",
      image_url: "s.jpg",
      bio: null,
      votes_count: 12,
      votes: [
        {
          id: "sig-1",
          voter_id: "voter-1",
          created_at: "2026-08-01T00:00:00Z",
          source: "app",
          content_url: null,
          voter: { id: "voter-1", x_handle: "afan", first_name: "Ada", last_name: "Fan", image_url: "ada.jpg" },
        },
      ],
    },
  ],
  totalNominees: 1,
  totalVoteCount: 12,
  topics: [] as any[],
  totalStatements: 0,
  totalQuestions: 0,
  heroTopics: [] as any[],
  showHeroTopics: false,
  totalTopics: 0,
  limits: { nominations: 12, topics: TOPICS_PAGE_SIZE, media: 12, episodes: 12, heroTopics: 3 },
  heroStats: { guestNominations: 1, totalVotes: 12, questionsCovered: 0 },
  media: [],
  totalMedia: 0,
  topFans: [
    { signer_id: "voter-2", points: 5, x_handle: "bfan", first_name: "Bo", last_name: "Fan", image_url: "bo.jpg" },
  ],
  activityFeed: [],
  episodeAutoProcess: false,
  episodes: [],
  totalEpisodes: 0,
};

const mockLoadPodcastDetail = jest.fn();

jest.mock("@/lib/load-podcast-detail", () => ({
  loadPodcastDetailWithTopNominees: (...args: any[]) => mockLoadPodcastDetail(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSubmitSeedingEnsure.mockResolvedValue({ jobId: "job1", deduped: false });
  mockLoadPodcastDetail.mockResolvedValue(BASE_BUNDLE);
});

// Mock supabase to short-circuit the embedded media queries + the SEO default-
// variant lookup (neither is the focus here). The chain ends with
// `.order(...).range(...)` (or `.order(...)` alone) returning a thenable
// result, so we make every chain method return `this` and only resolve on the
// final await. Episodes are no longer fetched here at all — they come straight
// from the mocked bundle's `episodes`/`totalEpisodes` above, so this file's
// getServerSideProps makes no episodes-table/RSS call of its own.
jest.mock("@/services/backendAuthService", () => {
  const chain: any = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    order: jest.fn(() => chain),
    range: jest.fn(() => chain),
    then: (resolve: any) => resolve({ data: [], error: null, count: 0 }),
  };
  const client = { from: jest.fn().mockReturnValue(chain) };
  return {
    createBackendSupabaseClient: () => client,
    // The og:image default-variant resolver only reaches this for a custom
    // slot code, which `page_config: null` above never produces — the chain
    // is never exercised, but the export must exist for the module to load.
    createBackendServiceRoleClient: () => client,
  };
});

it("returns initialTopNominees (for JSON-LD) and no list props that duplicate the cache", async () => {
  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);
  expect(r.props.initialTopNominees).toHaveLength(1);
  expect(r.props.initialTopNominees[0].display_name).toBe("Sam Altman");
  expect(r.props.initialTotalVoteCount).toBe(12);
  // Rows that are already seeded into the query cache are NOT also serialized
  // as props — the page used to ship both copies in __NEXT_DATA__.
  expect(r.props.initialTopTopics).toBeUndefined();
  expect(r.props.initialPodcastLinks).toBeUndefined();
});

it("seeds nominations/media/topics as InfiniteData ({pages,pageParams}), not the plain {data,pagination} shape", async () => {
  mockLoadPodcastDetail.mockResolvedValue({
    ...BASE_BUNDLE,
    // Order as the RPC returns it: votes DESC, then non-AI-suggested preferred
    // as a tiebreak — the "t3" row out-votes both and still trails them.
    topics: [
      { id: "t1", title: "What about AI?", type: "statement", votes_count: 3, source: null },
      { id: "t2", title: "Is this real?", type: "question", votes_count: 1 },
      { id: "t3", title: "An AI suggestion", type: "statement", votes_count: 40, source: "ai" },
    ],
    // Podcast-wide totals, deliberately LARGER than the merged slice above:
    // this is the shape of the real bug (page 1 of many), and the seed must
    // carry these, not the returned length.
    totalStatements: 80,
    totalQuestions: 59,
    totalTopics: 139,
  });

  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);

  const nominationsEntry = r.props.dehydratedState.queries.find(
    (q: any) => JSON.stringify(q.queryKey) === JSON.stringify(podcastPageKeys.nominations("p1")),
  );
  const mediaEntry = r.props.dehydratedState.queries.find(
    (q: any) => JSON.stringify(q.queryKey) === JSON.stringify(podcastPageKeys.media("p1")),
  );
  // Topics is seeded at ONE topicsKeys.list entry — no `type` filter, matching
  // exactly what useTopicsInfinite's merged ("All" tab) query builds
  // (podcast-wide: no speaker, no auth, sort "most_upvoted" to match
  // ShapeDiscussionSection's defaultSort here and the order the bundle RPC
  // returns the rows in).
  const topicsEntry = r.props.dehydratedState.queries.find(
    (q: any) =>
      JSON.stringify(q.queryKey) ===
      JSON.stringify(topicsKeys.list("p1", { sort: "most_upvoted", accessToken: null })),
  );
  // Exactly ONE topics key — not the old per-type pair. Any query whose key
  // starts with ["topics", "p1", ...] other than the merged one above is a
  // regression back to seeding two entries.
  const allTopicsEntries = r.props.dehydratedState.queries.filter(
    (q: any) => Array.isArray(q.queryKey) && q.queryKey[0] === "topics" && q.queryKey[1] === "p1",
  );
  expect(allTopicsEntries).toHaveLength(1);

  expect(nominationsEntry).toBeDefined();
  expect(Array.isArray(nominationsEntry.state.data.pages)).toBe(true);
  expect(nominationsEntry.state.data.pageParams).toEqual([1]);
  expect(nominationsEntry.state.data.pages[0].pagination.total_count).toBe(1);
  // The seeded page-1 nomination carries a real voter identity in `votes` (not
  // an empty array) so Featured Fans has data from first paint — see the
  // get_podcast_page_bundle "signatures" field + TopNominee.votes hydration.
  const seededNomination = nominationsEntry.state.data.pages[0].data[0];
  expect(seededNomination.votes).toHaveLength(1);
  expect(seededNomination.votes[0].voter).toMatchObject({ x_handle: "afan", first_name: "Ada", last_name: "Fan" });

  expect(mediaEntry).toBeDefined();
  expect(Array.isArray(mediaEntry.state.data.pages)).toBe(true);
  expect(mediaEntry.state.data.pageParams).toEqual([1]);

  // Episodes is also InfiniteData — seeded directly from the mocked bundle's
  // "episodes"/"totalEpisodes" (empty here), no separate episodes-table/RSS
  // call happens in getServerSideProps anymore.
  const episodesEntry = r.props.dehydratedState.queries.find(
    (q: any) => JSON.stringify(q.queryKey) === JSON.stringify(podcastPageKeys.episodes("p1")),
  );
  expect(episodesEntry).toBeDefined();
  expect(Array.isArray(episodesEntry.state.data.pages)).toBe(true);
  expect(episodesEntry.state.data.pageParams).toEqual([1]);
  expect(episodesEntry.state.data.pages[0].data).toEqual([]);

  expect(topicsEntry).toBeDefined();
  expect(topicsEntry.state.data.pageParams).toEqual([1]);
  // Merged: both types in one array, capped at TOPICS_PAGE_SIZE (only 3 rows
  // in this fixture, well under the cap).
  expect(topicsEntry.state.data.pages[0].topics).toEqual([
    expect.objectContaining({ id: "t1", title: "What about AI?", type: "statement", votes_count: 3 }),
    expect.objectContaining({ id: "t2", title: "Is this real?", type: "question", votes_count: 1 }),
    expect.objectContaining({ id: "t3", source: "ai" }),
  ]);
  // AI-sourced rows sort where votes/recency put them (a late tiebreak), not
  // necessarily last regardless of votes — the seeded order must be the RPC's
  // order verbatim, because that is what the "most_upvoted" key promises and
  // what page 2 continues.
  expect(topicsEntry.state.data.pages[0].topics.map((t: any) => t.id)).toEqual(["t1", "t2", "t3"]);

  // THE "Show more" BUG, pinned. total_count must be the podcast-wide total
  // (both types), not the length of the seeded slice: it is divided by `limit`
  // into total_pages, and total_pages is the ONLY thing useTopicsInfinite's
  // getNextPageParam consults. Seeding a slice length made total_pages 1, so
  // hasNextPage was false and "Show more" could never fetch page 2 — a
  // 139-topic podcast showed ten rows for the whole staleTime window.
  const topicsPage = topicsEntry.state.data.pages[0].pagination;
  expect(topicsPage.total_count).toBe(139);
  expect(topicsPage.total_count).not.toBe(
    topicsEntry.state.data.pages[0].topics.length,
  );
  // The limit is the one the RPC reported using, which is also the limit
  // ShapeDiscussionSection's "All" tab requests page 2 at — so page 2 resumes
  // exactly where this seeded page stopped. TOPICS_PAGE_SIZE is the single
  // source of both.
  expect(topicsPage.limit).toBe(TOPICS_PAGE_SIZE);
  // Sized to what the section renders, not "fetch it all": guard the number
  // itself so a future bump back to 50 has to be deliberate.
  expect(TOPICS_PAGE_SIZE).toBe(5);
  // And with a real total, another page genuinely exists.
  expect(topicsPage.total_pages).toBeGreaterThan(1);
});

const heroEntryOf = (r: any) =>
  r.props.dehydratedState.queries.find(
    (q: any) => JSON.stringify(q.queryKey) === JSON.stringify(topicsKeys.hero("p1", null)),
  );

it("seeds the hero's top-topic cards at the anonymous hero key when the hero shows them", async () => {
  mockLoadPodcastDetail.mockResolvedValue({
    ...BASE_BUNDLE,
    showHeroTopics: true,
    heroTopics: [{ id: "h1", title: "Why does compute keep winning?", type: "statement", votes_count: 42 }],
  });

  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);

  const heroEntry = heroEntryOf(r);
  expect(heroEntry).toBeDefined();
  // Plain Topic[] — the same shape the hero's queryFn resolves to, so the
  // seeded entry is indistinguishable from a fetched one.
  expect(heroEntry.state.data).toEqual([
    expect.objectContaining({ id: "h1", title: "Why does compute keep winning?" }),
  ]);
});

it("seeds no hero-topics entry when page_config.hero.show_topics_questions is off", async () => {
  // The default (DEFAULT_V3_HERO.show_topics_questions === false): the bundle
  // omits `hero_topics` entirely, so there is nothing to serialize — and
  // V3PodcastPage gates the matching useQuery on the same flag, so the absence
  // of a seed does not turn into a cold fetch on every load.
  mockLoadPodcastDetail.mockResolvedValue({ ...BASE_BUNDLE, showHeroTopics: false, heroTopics: [] });

  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);

  expect(heroEntryOf(r)).toBeUndefined();
});

it("seeds the activity feed at the key usePodcastActivity actually reads", async () => {
  mockLoadPodcastDetail.mockResolvedValue({
    ...BASE_BUNDLE,
    activityFeed: [
      {
        id: "a1",
        type: "vote",
        actor: { name: "Ada Fan", image_url: null, x_handle: "afan" },
        target: { name: "Sam Altman", image_url: null, x_handle: "sama" },
        created_at: "2026-08-01T00:00:00Z",
      },
    ],
  });

  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);

  // The limit and the (absent) guest scoping are BOTH key inputs; the podcast
  // page's hook passes the same PODCAST_ACTIVITY_LIMIT. Before this, the feed
  // was seeded at a key nothing subscribed to — the hook was on SWR with its
  // own URL key — so these rows were dead weight in __NEXT_DATA__.
  const activityEntry = r.props.dehydratedState.queries.find(
    (q: any) =>
      JSON.stringify(q.queryKey) ===
      JSON.stringify(podcastPageKeys.activityFeed("p1", { limit: PODCAST_ACTIVITY_LIMIT })),
  );
  expect(activityEntry).toBeDefined();
  expect(activityEntry.state.data).toHaveLength(1);
  expect(activityEntry.state.data[0]).toMatchObject({ id: "a1", type: "vote" });
});

it("seeds the top_fans leaderboard as a plain array (no pagination/InfiniteData)", async () => {
  const r: any = await getServerSideProps({
    params: { slug: "p" },
    res: { setHeader: jest.fn() },
  } as any);

  const topFansEntry = r.props.dehydratedState.queries.find(
    (q: any) => JSON.stringify(q.queryKey) === JSON.stringify(podcastPageKeys.topFans("p1")),
  );
  expect(topFansEntry).toBeDefined();
  expect(topFansEntry.state.data).toEqual([
    { signer_id: "voter-2", points: 5, x_handle: "bfan", first_name: "Bo", last_name: "Fan", image_url: "bo.jpg" },
  ]);
});

describe("fire-and-forget topics auto-seed", () => {
  const withTopicsSectionVisible = (over: Partial<typeof BASE_BUNDLE> = {}) => ({
    ...BASE_BUNDLE,
    podcast: {
      ...BASE_BUNDLE.podcast,
      page_config: { sections: [{ id: "topics_questions", visible: true }] },
    },
    topics: [],
    totalStatements: 0,
    totalQuestions: 0,
    totalTopics: 0,
    ...over,
  });

  it("fires when total_topics is 0 and the topics_questions section is visible", async () => {
    mockLoadPodcastDetail.mockResolvedValue(withTopicsSectionVisible());

    await getServerSideProps({ params: { slug: "p" }, res: { setHeader: jest.fn() } } as any);

    expect(mockSubmitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["podcast"],
      podcast_id: "p1",
      sections: ["podcast_topics_questions"],
    });
  });

  it("does not fire when the podcast already has topics", async () => {
    mockLoadPodcastDetail.mockResolvedValue(
      withTopicsSectionVisible({
        topics: [{ id: "t1", title: "x", type: "statement", votes_count: 0 }],
        totalStatements: 1,
        totalTopics: 1,
      }),
    );

    await getServerSideProps({ params: { slug: "p" }, res: { setHeader: jest.fn() } } as any);

    expect(mockSubmitSeedingEnsure).not.toHaveBeenCalled();
  });

  it("does not fire when the topics_questions section is hidden", async () => {
    // BASE_BUNDLE's page_config is null → DEFAULT_V3_SECTIONS' topics_questions
    // default (visible: false) applies, even though total_topics is 0.
    mockLoadPodcastDetail.mockResolvedValue(BASE_BUNDLE);

    await getServerSideProps({ params: { slug: "p" }, res: { setHeader: jest.fn() } } as any);

    expect(mockSubmitSeedingEnsure).not.toHaveBeenCalled();
  });

  it("a rejected seed call never fails or delays getServerSideProps", async () => {
    mockLoadPodcastDetail.mockResolvedValue(withTopicsSectionVisible());
    mockSubmitSeedingEnsure.mockRejectedValue(new Error("ops-runner unreachable"));

    const r: any = await getServerSideProps({ params: { slug: "p" }, res: { setHeader: jest.fn() } } as any);

    expect(r.props).toBeDefined();
    expect(r.notFound).toBeUndefined();
    expect(mockSubmitSeedingEnsure).toHaveBeenCalled();
  });
});
