/** @jest-environment node */
// The page's bundle loaders (`loaders/bundles.ts`) over `services/podcasts`' statements (the statements
// themselves, and every part's bytes against the frozen reads before them, run on PGlite:
// services/__tests__/pglite/podcastOracle.pglite.ts): the cache tier, the parts each region reads, and
// what each part degrades to when its statement fails (held seconds, never a 500). React's `cache()` does
// not dedupe outside a request render, so the one-read-per-request dedupe is the waves test's
// (services/__tests__/pglite/podcastWaves.pglite.ts).
const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const getPodcastBoard = jest.fn();
const getPodcastEpisodes = jest.fn();
const getPodcastSections = jest.fn();
const getPodcastLive = jest.fn();
const getPodcastViewer = jest.fn();
jest.mock("@/services/podcasts", () => ({
  getPodcastBoard: (...a: unknown[]) => getPodcastBoard(...a),
  getPodcastEpisodes: (...a: unknown[]) => getPodcastEpisodes(...a),
  getPodcastSections: (...a: unknown[]) => getPodcastSections(...a),
  getPodcastLive: (...a: unknown[]) => getPodcastLive(...a),
  getPodcastViewer: (...a: unknown[]) => getPodcastViewer(...a),
}));
jest.mock("@/app/_shared/sections/voices", () => ({ loadVoicesEmbedsCached: async (page: unknown) => ({ embedded: page }) }));

import {
  loadFeaturedEpisodes,
  loadFeaturedReads,
  loadHeroStats,
  loadHeroTopics,
  loadHighlights,
  loadLatestEpisodes,
  loadLivePledgeSummary,
  loadNominations,
  loadPlay,
  loadPledgeSummary,
  loadPodcastActivity,
  loadPodcastViewer,
  loadProcessedGuids,
  loadSimilarFacts,
  loadTopFans,
  loadTopics,
} from "../loaders/bundles";

let n = 0;
const show = () => `show-${++n}`;
const fail = () => Promise.reject(new Error("connection reset"));

const BOARD = {
  rows: [
    {
      podcast: { id: "pod-1", slug: "pod", name: "Pod", imageUrl: null },
      nominee: { id: "ada", slug: "ada-1", xHandle: "ada", name: "Ada L", firstName: "Ada", lastName: "L", imageUrl: null, bio: null, followers: 3, categories: [] },
      votes: 7,
      recentVotes: 0,
      firstVoteAt: null,
      lastVoteAt: null,
      status: { status: "accepted", url: null, note: null },
      tags: [],
      voters: [{ id: "s1", displayName: "Anonymous", firstName: null, lastName: null, comment: null, isPublic: false, isFeatured: false, signatureNumber: 1, createdAt: null, source: "app", contentUrl: null, signer: null }],
    },
  ],
  total: 1,
  pledges: [{ podcast_id: "pod-1", nominee_profile_id: "ada", nominee_slug: "ada-1", total_amount_cents: 2500, backer_count: 2 }],
  boosts: [{ podcast_id: "pod-1", nominee_profile_id: "ada", x_handle: null, amount_cents: 300, profile_id: "fan" }],
  hidden: [],
  topFans: Array.from({ length: 12 }, (_, i) => ({ signer_id: `f${i}`, points: 12 - i, first_name: null, last_name: null, x_handle: null, image_url: null })),
  heroTopics: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("the board statement", () => {
  it("the board, the pledge line, Featured Fans and the hero's topics from the board statement; content tier", async () => {
    getPodcastBoard.mockResolvedValue(BOARD);
    const s = show();
    const [board, summary, fans, topics] = await Promise.all([loadNominations(s, 12), loadPledgeSummary(s), loadTopFans(s), loadHeroTopics(s)]);
    expect(getPodcastBoard).toHaveBeenCalledWith("db", { podcastSlug: s, limit: 12, extras: true });
    expect(board.total).toBe(1);
    expect(board.rows[0]).toMatchObject({ nominee_profile_id: "ada", votes_count: 7, pledge_total_cents: 2500, boost_total_cents: 300, votes: [{ voter_id: null, voter: null }] });
    expect(summary).toEqual({ totalAmountCents: 2500, nominationCount: 1 });
    expect(fans).toHaveLength(10);
    expect(topics).toEqual([]);
    expect(cacheLife).toHaveBeenCalledWith("content");
  });

  it("a later page reads the board alone (no extras)", async () => {
    getPodcastBoard.mockResolvedValue(BOARD);
    await loadNominations(show(), 24);
    expect(getPodcastBoard).toHaveBeenCalledWith("db", expect.objectContaining({ limit: 24, extras: false }));
  });

  it("a failed statement: an empty board, no pledge line, no fans, no topics; held seconds", async () => {
    getPodcastBoard.mockImplementation(fail);
    const s = show();
    await expect(loadNominations(s, 12)).resolves.toEqual({ rows: [], total: 0 });
    await expect(loadPledgeSummary(s)).resolves.toBeNull();
    await expect(loadTopFans(s)).resolves.toEqual([]);
    await expect(loadHeroTopics(s)).resolves.toEqual([]);
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });
});

describe("the episodes statement", () => {
  const EPISODE = { id: "e1", slug: "one", title: "One" };
  const READS = {
    counts: { favorites: 2, watchlist: 1, notes: 3, rating: { average: 4, count: 1 } },
    ratings: { average: 4, count: 1, reviews: [] },
    campaignGuest: null,
    breakdown: { takeaways: [], chapters: [], claims: [] },
    comments: [{ id: "c1", created_at: "2026-10-01T00:00:00.000Z" }],
  };

  it("the Featured Episode and its reads, Latest Episodes and the processed guids from one read", async () => {
    getPodcastEpisodes.mockResolvedValue({
      featured: [{ episode: EPISODE, ...READS }],
      latest: { rss_show: true, rss_total: 1, rss_feed: null, rss_rows: [{ id: "e1", guid: "g1", title: "One", slug: "one", has_breakdown: true }] },
      processed: [{ guid: "g1" }],
    });
    const s = show();
    const [featured, reads, latest, processed] = await Promise.all([loadFeaturedEpisodes(s), loadFeaturedReads(s, "e1"), loadLatestEpisodes(s), loadProcessedGuids(s)]);
    expect(featured).toEqual([EPISODE]);
    expect(reads.stats).toEqual({ favorites: 2, watchlist: 1, notes: 3 });
    expect(reads.comments[0]).toHaveProperty("ago");
    expect(latest.episodes.map((e) => e.guid)).toEqual(["g1"]);
    expect(processed).toEqual(["g1"]);
  });

  it("a show never synced whose live feed is dead lists no episodes, cached in the content tier (never held as a failure)", async () => {
    getPodcastEpisodes.mockResolvedValue({ featured: [], latest: { rss_show: true, rss_total: 0, rss_feed: "https://feed.test/dead", rss_rows: null }, processed: null });
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Not Found", { status: 404 }));
    jest.spyOn(console, "warn").mockImplementation(() => {});
    await expect(loadLatestEpisodes(show())).resolves.toEqual({ episodes: [], hasMore: false });
    expect(fetchSpy).toHaveBeenCalledWith("https://feed.test/dead", expect.anything());
    expect(cacheLife).toHaveBeenCalledWith("content");
    expect(cacheLife).not.toHaveBeenCalledWith("seconds");
  });

  it("a layout without Latest Episodes reads none; a failed statement features nothing", async () => {
    getPodcastEpisodes.mockResolvedValueOnce({ featured: [], latest: null, processed: null });
    const s = show();
    await expect(loadLatestEpisodes(s)).resolves.toEqual({ episodes: [], hasMore: false });
    getPodcastEpisodes.mockImplementation(fail);
    const t = show();
    await expect(loadFeaturedEpisodes(t)).resolves.toEqual([]);
    await expect(loadFeaturedReads(t, "e1")).resolves.toMatchObject({ comments: [], campaignGuest: null });
    await expect(loadProcessedGuids(t)).resolves.toEqual([]);
  });
});

describe("the sections statement", () => {
  it("Highlights (with their embeds), Topics (its rows' speakers only), the cards and the play modules", async () => {
    getPodcastSections.mockResolvedValue({
      highlights: { media: { rows: [], total: 0 }, links: { rows: [], total: 0 } },
      topics: { rows: [{ id: "t1", speaker_x_handle: "@Ada" }], counts: { all: 1, statements: 1, questions: 0, featured: 0 }, names: { ada: "Ada L", other: "Not shown" } },
      similar: { other: { imageUrl: null, host: "H", nominees: 2, votes: 5 } },
      play: { spin: null, swipe: { rooms: [], asOf: "x" }, hidden: [] },
      playShown: { spin: true, swipe: true },
    });
    const s = show();
    const [highlights, topics, similar, play] = await Promise.all([loadHighlights(s), loadTopics(s), loadSimilarFacts(s), loadPlay(s)]);
    expect(highlights).toHaveProperty("embedded");
    expect(topics.names).toEqual({ ada: "Ada L" });
    expect(topics.totals).toEqual({ all: 1, topics: 1, questions: 0, featured: 0 });
    expect(similar).toEqual({ other: { imageUrl: null, host: "H", nominations: 2, votes: 5 } });
    expect(play.swipe).toEqual({ rooms: [], asOf: "x" });
  });

  it("a failed statement: no highlights, no cards, no play; Topics throws to its boundary", async () => {
    getPodcastSections.mockImplementation(fail);
    const s = show();
    await expect(loadHighlights(s)).resolves.toMatchObject({ media: { rows: [] } });
    await expect(loadSimilarFacts(s)).resolves.toEqual({});
    await expect(loadPlay(s)).resolves.toEqual({ spin: null, swipe: null });
    await expect(loadTopics(s)).rejects.toThrow("[shape] rows failed");
  });
});

describe("live and viewer", () => {
  it("the counts and the pledge line's figure from one live read; a failure states no count", async () => {
    getPodcastLive.mockResolvedValue({ counts: { nominees: 2, votes: 9, topics: 1 }, pledges: [], hidden: [], activity: { rows: [], nextCursor: null } });
    const s = show();
    await expect(loadHeroStats(s)).resolves.toEqual({ guestNominations: 2, totalVotes: 9, questionsCovered: 1, known: { guestNominations: true, totalVotes: true } });
    await expect(loadLivePledgeSummary(s)).resolves.toEqual({ summary: null });
    getPodcastLive.mockImplementation(fail);
    const t = show();
    await expect(loadHeroStats(t)).resolves.toMatchObject({ known: { guestNominations: false, totalVotes: false } });
    await expect(loadLivePledgeSummary(t)).resolves.toBeNull();
  });

  it("the activity feed is a part of the live read, by the slug; a failure is no activity", async () => {
    const row = {
      id: "v1",
      rawId: "v1",
      kind: "vote",
      createdAt: "2026-10-02T00:00:00.000Z",
      actor: { id: "a", name: "Fan", username: null, xHandle: null, slug: null, imageUrl: null },
      podcast: { id: "pod-1", slug: "pod", name: "Pod", imageUrl: null },
      nominee: { id: "n", slug: "ada", xHandle: "ada", name: "Ada", imageUrl: null },
      topic: null,
      detail: null,
      platform: null,
      mediaType: null,
    };
    getPodcastLive.mockResolvedValue({ counts: { nominees: 0, votes: 0, topics: 0 }, pledges: [], hidden: [], activity: { rows: [row], nextCursor: null } });
    const s = show();
    await expect(loadPodcastActivity(s)).resolves.toHaveLength(1);
    expect(getPodcastLive).toHaveBeenLastCalledWith("db", { podcastSlug: s });
    getPodcastLive.mockImplementation(fail);
    await expect(loadPodcastActivity(show())).resolves.toEqual([]);
  });

  it("a visitor with no key reads nothing; a failed viewer read is no viewer state", async () => {
    await expect(loadPodcastViewer(show(), null, null)).resolves.toEqual({ favorite: false, voted: [], favoriteEpisodes: [], featured: {} });
    expect(getPodcastViewer).not.toHaveBeenCalled();
    getPodcastViewer.mockImplementation(fail);
    await expect(loadPodcastViewer(show(), "me", "me@example.com")).resolves.toEqual({ favorite: false, voted: [], favoriteEpisodes: [], featured: {} });
  });
});
