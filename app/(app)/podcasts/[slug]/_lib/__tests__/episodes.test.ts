// "Latest Episodes" past its first read (a "More" swap) over `services/episodes` (the reads themselves run on
// PGlite: services/__tests__/pglite/episodes.pglite.ts): the slice it shapes, the cache tier, the held failure.
// The first read is the page's episodes statement (bundles.test.ts).
const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const listPageRssEpisodes = jest.fn();
jest.mock("@/services/episodes", () => ({
  listPageRssEpisodes: (...a: unknown[]) => listPageRssEpisodes(...a),
}));

import { loadEpisodes } from "../loaders/episodes";

let n = 0;
const podcast = () => `pod-${++n}`;
const page = (guids: string[], hasMore: boolean) => ({
  episodes: guids.map((guid) => ({ guid, title: guid })),
  pagination: { page: 1, limit: 12, total_count: 99, total_pages: 9, has_more: hasMore },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("loadEpisodes", () => {
  it("reads the first page of the show's episodes, capped at 50, in the content tier", async () => {
    listPageRssEpisodes.mockResolvedValueOnce(page(["g-0", "g-1"], true));
    const id = podcast();
    await expect(loadEpisodes(id, "jre", 120)).resolves.toEqual({ episodes: [{ guid: "g-0", title: "g-0" }, { guid: "g-1", title: "g-1" }], hasMore: true });
    expect(listPageRssEpisodes).toHaveBeenCalledWith("db", { podcastId: id, page: 1, limit: 50 });
    expect(cacheLife).toHaveBeenCalledWith("content");
  });

  it("holds a failed read for seconds and degrades it to no episodes, without throwing in the cache", async () => {
    listPageRssEpisodes.mockRejectedValueOnce(new Error("canceling statement due to statement timeout"));
    await expect(loadEpisodes(podcast(), "jre", 12)).resolves.toEqual({ episodes: [], hasMore: false });
    expect(cacheLife).toHaveBeenLastCalledWith("seconds");
  });
});
