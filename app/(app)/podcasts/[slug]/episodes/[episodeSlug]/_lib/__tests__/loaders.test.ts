const cacheLife = jest.fn();
const MISS_LIFE = { stale: 30, revalidate: 30, expire: 300 };
const connection = jest.fn(async () => {});
const getEpisodeGate = jest.fn();
const getEpisodeLive = jest.fn();
const getEpisodePageContent = jest.fn();
const getEpisodeViewer = jest.fn();
const syncEpisodeCatalogOnMiss = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: unknown) => cacheLife(profile) }));
jest.mock("next/server", () => ({ connection: () => connection() }));
jest.mock("next/navigation", () => ({ unstable_rethrow: jest.fn() }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/episodes", () => ({
  getEpisodeGate: (...args: unknown[]) => getEpisodeGate(...args),
  getEpisodeLive: (...args: unknown[]) => getEpisodeLive(...args),
  getEpisodePageContent: (...args: unknown[]) => getEpisodePageContent(...args),
  getEpisodePageOnward: jest.fn(),
  getEpisodeViewer: (...args: unknown[]) => getEpisodeViewer(...args),
  isSyncStale: (at: string | null) => at === null,
  syncEpisodeCatalogOnMiss: (...args: unknown[]) => syncEpisodeCatalogOnMiss(...args),
}));
jest.mock("@/app/_shared/sections/episode/timing", () => ({ timedQuery: (_label: string, promise: Promise<unknown>) => promise }));

import { loadEpisodeContent, loadEpisodeGate, loadEpisodeLive, loadEpisodeViewer } from "../loaders";

const FRESH = "2026-10-10T00:00:00Z";
const PODCAST = {
  id: "pod-1",
  slug: "jre",
  name: "The Joe Rogan Experience",
  image_url: "https://img/jre.jpg",
  feed_url: "https://feed/jre.xml",
  last_episodes_synced_at: FRESH,
  episode_auto_process: false,
};
const EPISODE = { id: "ep-1", podcast_id: "pod-1", slug: "2521-aravind", title: "#2521 - Aravind Srinivas", transcript_status: "ready" };

// The services return plain data and throw on a failed read.
const ok = (data: unknown) => data;
const fail = () => Promise.reject(new Error("read failed"));

let n = 0;
const pair = (): [string, string] => [`show-${++n}`, `episode-${n}`];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadEpisodeGate through the service", () => {
  it("returns the show and the episode and caches them in the entity tier", async () => {
    getEpisodeGate.mockResolvedValueOnce(ok({ podcast: PODCAST, episode: EPISODE }));
    const [slug, episodeSlug] = pair();
    await expect(loadEpisodeGate(slug, episodeSlug)).resolves.toEqual({
      kind: "ok",
      podcast: { id: "pod-1", slug: "jre", name: "The Joe Rogan Experience", image_url: "https://img/jre.jpg" },
      episode: EPISODE,
      catalog: { podcastId: "pod-1", lastSyncedAt: FRESH },
    });
    expect(getEpisodeGate).toHaveBeenCalledWith(expect.anything(), { podcastSlug: slug, episodeSlug });
    expect(cacheLife).toHaveBeenCalledWith("entity");
    expect(connection).not.toHaveBeenCalled();
  });

  it("an unknown show is a 404 held as a miss (30 s), with no sync", async () => {
    getEpisodeGate.mockResolvedValueOnce(ok(null));
    await expect(loadEpisodeGate(...pair())).resolves.toEqual({ kind: "missing" });
    expect(cacheLife).toHaveBeenCalledWith(MISS_LIFE);
    expect(cacheLife).not.toHaveBeenCalledWith("seconds");
    expect(connection).not.toHaveBeenCalled();
  });

  it("a miss on a fresh catalog is a 404 after one uncached read, per request", async () => {
    getEpisodeGate.mockResolvedValue(ok({ podcast: PODCAST, episode: null }));
    await expect(loadEpisodeGate(...pair())).resolves.toEqual({ kind: "missing" });
    expect(connection).toHaveBeenCalled();
    expect(getEpisodeGate).toHaveBeenCalledTimes(2);
    expect(syncEpisodeCatalogOnMiss).not.toHaveBeenCalled();
  });

  it("a miss on a stale catalog syncs the feed once and reads again", async () => {
    const stale = { ...PODCAST, last_episodes_synced_at: null };
    getEpisodeGate
      .mockResolvedValueOnce(ok({ podcast: stale, episode: null }))
      .mockResolvedValueOnce(ok({ podcast: stale, episode: null }))
      .mockResolvedValueOnce(ok({ podcast: { ...stale, last_episodes_synced_at: FRESH }, episode: EPISODE }));
    syncEpisodeCatalogOnMiss.mockResolvedValueOnce({ synced: 1 });
    const result = await loadEpisodeGate(...pair());
    expect(result.kind).toBe("ok");
    expect(syncEpisodeCatalogOnMiss).toHaveBeenCalledWith(expect.anything(), { id: "pod-1", feed_url: "https://feed/jre.xml", episode_auto_process: false });
  });

  it("a failed read is unavailable, never a 404, and is held only seconds", async () => {
    getEpisodeGate.mockImplementationOnce(fail);
    await expect(loadEpisodeGate(...pair())).resolves.toEqual({ kind: "unavailable" });
    // Held seconds inside the cache (a per-request hole at build), never the entity tier.
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(cacheLife).not.toHaveBeenCalledWith("entity");
  });
});

describe("the live counts, by the route's slugs", () => {
  it("reads the service's live statement", async () => {
    const counts = { favorites: 2, watchlist: 1, notes: 4, rating: { average: 4.5, count: 2 } };
    getEpisodeLive.mockResolvedValueOnce(ok(counts));
    await expect(loadEpisodeLive("jre", "x")).resolves.toEqual(counts);
    expect(getEpisodeLive).toHaveBeenCalledWith(expect.anything(), { podcastSlug: "jre", episodeSlug: "x" });
  });

  it("degrades to zeros on a failure", async () => {
    getEpisodeLive.mockImplementationOnce(fail);
    await expect(loadEpisodeLive("jre", "y")).resolves.toEqual({ favorites: 0, watchlist: 0, notes: 0, rating: { average: null, count: 0 } });
  });
});

describe("the content statement", () => {
  it("dates the discussion as of the read and caches it in the content tier", async () => {
    const comment = { id: "c1", created_at: "2026-10-01T00:00:00Z" };
    getEpisodePageContent.mockResolvedValueOnce(ok({ breakdown: { takeaways: [], chapters: [], claims: [] }, ratings: { average: null, count: 0, reviews: [] }, comments: [comment], campaignGuest: null }));
    const content = await loadEpisodeContent(...pair());
    expect(content.comments[0]).toEqual(expect.objectContaining({ id: "c1", ago: expect.any(String) }));
    expect(cacheLife).toHaveBeenCalledWith("content");
  });

  it("a failed read degrades to the empty parts, held seconds", async () => {
    getEpisodePageContent.mockImplementationOnce(fail);
    await expect(loadEpisodeContent(...pair())).resolves.toEqual({
      breakdown: { takeaways: [], chapters: [], claims: [] },
      ratings: { average: null, count: 0, reviews: [] },
      comments: [],
      campaignGuest: null,
    });
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });
});

describe("the viewer's statement", () => {
  it("is null when it failed, so every viewer hole keeps its default", async () => {
    getEpisodeViewer.mockImplementationOnce(fail);
    await expect(loadEpisodeViewer("jre", "z", "p-1")).resolves.toBeNull();
    expect(getEpisodeViewer).toHaveBeenCalledWith(expect.anything(), { podcastSlug: "jre", episodeSlug: "z", profileId: "p-1" });
  });
});
