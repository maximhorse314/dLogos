/** @jest-environment node */
import { loadSidebarFavorites } from "../favorites";

const svc = {
  listSpeakerFavorites: jest.fn(),
  listNominationFavorites: jest.fn(),
  listFavoritePodcastsWithStats: jest.fn(),
  getFavoritesStamp: jest.fn(),
};
jest.mock("@/services/favorites", () => ({
  listSpeakerFavorites: (...a: unknown[]) => svc.listSpeakerFavorites(...a),
  listNominationFavorites: (...a: unknown[]) => svc.listNominationFavorites(...a),
  listFavoritePodcastsWithStats: (...a: unknown[]) => svc.listFavoritePodcastsWithStats(...a),
  getFavoritesStamp: (...a: unknown[]) => svc.getFavoritesStamp(...a),
}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));

const listFavoriteEpisodes = jest.fn();
const getFavoriteEpisodesStamp = jest.fn();
jest.mock("@/services/episodes", () => ({
  listFavoriteEpisodes: (...a: unknown[]) => listFavoriteEpisodes(...a),
  getFavoriteEpisodesStamp: (...a: unknown[]) => getFavoriteEpisodesStamp(...a),
}));

const SPEAKER_FAVORITE = {
  id: "sf-1",
  profile_id: "user-1",
  speaker_profile_id: "don-id",
  x_handle: "don",
  created_at: "2026-10-02T00:00:00Z",
  updated_at: "2026-10-02T00:00:00Z",
  speaker: { id: "don-id", slug: "don-lee", first_name: "Don", last_name: "Lee", x_handle: "don", bio: "Writer. Host.", image_url: null },
};
const NOMINATION_FAVORITE = {
  id: "nf-1",
  profile_id: "user-1",
  podcast_id: "pod-1",
  nominee_profile_id: "ann-id",
  created_at: "2026-10-03T00:00:00Z",
  updated_at: "2026-10-03T00:00:00Z",
  podcast: { id: "pod-1", name: "The Show", slug: "the-show", image_url: null },
  nominee: { id: "ann-id", slug: "ann", first_name: "Ann", last_name: "Ray", x_handle: null, image_url: undefined },
};

beforeEach(() => {
  listFavoriteEpisodes.mockReset().mockResolvedValue([]);
  getFavoriteEpisodesStamp.mockReset().mockResolvedValue("episodes:0:");
  svc.getFavoritesStamp.mockReset().mockResolvedValue("nominations:1:t|podcasts:0:|speakers:1:t");
  svc.listSpeakerFavorites.mockReset().mockResolvedValue([SPEAKER_FAVORITE]);
  svc.listNominationFavorites.mockReset().mockResolvedValue([NOMINATION_FAVORITE]);
  svc.listFavoritePodcastsWithStats.mockReset().mockResolvedValue([]);
});

describe("loadSidebarFavorites", () => {
  it("reads speakers and nominations through their services with the sidebar's limits", async () => {
    await loadSidebarFavorites("user-1", null);

    expect(svc.listSpeakerFavorites).toHaveBeenCalledWith("db", { profileId: "user-1", limit: 10 });
    expect(svc.listNominationFavorites).toHaveBeenCalledWith("db", { profileId: "user-1", limit: 50 });
    expect(svc.listFavoritePodcastsWithStats).toHaveBeenCalledWith("db", { profileId: "user-1", limit: 10 });
    expect(listFavoriteEpisodes).toHaveBeenCalledWith("db", { profileId: "user-1", limit: 12 });
  });

  it("maps hearted episodes with a page to sidebar rows (`services/episodes`)", async () => {
    listFavoriteEpisodes.mockResolvedValue([
      {
        created_at: "2026-10-05T00:00:00Z",
        episode: { id: "ep-1", slug: "ep", title: "Episode", image_url: null, podcast: { slug: "show", name: "Show", image_url: null } },
      },
      { created_at: "2026-10-06T00:00:00Z", episode: { id: "ep-2", slug: "orphan", title: "No show", image_url: null, podcast: null } },
    ]);
    const favorites = (await loadSidebarFavorites("user-3", null)).items!;
    expect(favorites[0]).toMatchObject({ key: "episodes-ep-1", type: "episodes", creator: "Show", href: "/podcasts/show/episodes/ep" });
    expect(favorites.some((f) => f.key === "episodes-ep-2")).toBe(false);
  });

  it("maps both lists to sidebar rows, newest first", async () => {
    const favorites = (await loadSidebarFavorites("user-1", null)).items!;

    expect(favorites).toEqual([
      expect.objectContaining({
        key: "nominations-nf-1",
        type: "nominations",
        name: "Ann Ray",
        href: "/podcasts/the-show/guests/ann",
        addedAt: Date.parse("2026-10-03T00:00:00Z"),
      }),
      expect.objectContaining({
        key: "speakers-sf-1",
        type: "speakers",
        name: "Don Lee",
        creator: "Writer",
        addedAt: Date.parse("2026-10-02T00:00:00Z"),
      }),
    ]);
  });

  it("a failed service list is logged and empty; the other lists still render", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    svc.listSpeakerFavorites.mockRejectedValue(new Error("connection reset"));

    const favorites = (await loadSidebarFavorites("user-1", null)).items!;

    expect(favorites.map((f) => f.key)).toEqual(["nominations-nf-1"]);
    expect(error).toHaveBeenCalledWith("[sidebar] speaker favorites failed", expect.any(Error));
    error.mockRestore();
  });

  it("a favourite show carries its live numbers and top nominees, ordered by when it was starred", async () => {
    svc.listFavoritePodcastsWithStats.mockResolvedValue([
      {
        id: "pod-9",
        name: "Show",
        slug: "show",
        image_url: null,
        host: "Ada",
        favorited_at: "2026-10-04T00:00:00Z",
        nomineesCount: 3,
        votesCount: 7,
        topNominees: [{ first_name: "Ann", last_name: "Ray", x_handle: null, votes: 4 }],
      },
    ]);

    const favorites = (await loadSidebarFavorites("user-2", null)).items!;

    expect(favorites[0]).toMatchObject({
      key: "podcasts-pod-9",
      href: "/podcasts/show",
      creator: "Ada",
      nomineesCount: 3,
      votesCount: 7,
      topNominees: [{ first_name: "Ann", votes: 4 }],
      addedAt: Date.parse("2026-10-04T00:00:00Z"),
    });
  });
});

describe("loadSidebarFavorites: the browser's kept copy", () => {
  const STAMP = "nominations:1:t|podcasts:0:|speakers:1:t|episodes:0:";

  it("answers with the stamp it read, so the browser can keep the lists", async () => {
    const answer = await loadSidebarFavorites("user-1", null);
    expect(answer.stamp).toBe(STAMP);
    expect(answer.items).toHaveLength(2);
  });

  it("reads no list while the browser's stamp is current", async () => {
    expect(await loadSidebarFavorites("user-1", STAMP)).toEqual({ stamp: STAMP, items: null });
    expect(svc.listSpeakerFavorites).not.toHaveBeenCalled();
    expect(svc.listNominationFavorites).not.toHaveBeenCalled();
    expect(svc.listFavoritePodcastsWithStats).not.toHaveBeenCalled();
    expect(listFavoriteEpisodes).not.toHaveBeenCalled();
  });

  it("reads the lists again once a favourite was added or removed (the stamp moved)", async () => {
    getFavoriteEpisodesStamp.mockResolvedValue("episodes:1:2026-10-16");
    const answer = await loadSidebarFavorites("user-1", STAMP);
    expect(answer.stamp).toBe("nominations:1:t|podcasts:0:|speakers:1:t|episodes:1:2026-10-16");
    expect(answer.items).toHaveLength(2);
    expect(svc.listSpeakerFavorites).toHaveBeenCalled();
  });

  it("reads the stamp before the lists, so a change made during the read is never kept as current", async () => {
    const order: string[] = [];
    svc.getFavoritesStamp.mockImplementation(async () => (order.push("stamp"), "s"));
    svc.listSpeakerFavorites.mockImplementation(async () => (order.push("list"), []));
    await loadSidebarFavorites("user-1", null);
    expect(order).toEqual(["stamp", "list"]);
  });

  it("an answer with a failed read is not kept (no stamp)", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    svc.listSpeakerFavorites.mockRejectedValue(new Error("connection reset"));
    expect((await loadSidebarFavorites("user-1", null)).stamp).toBeNull();

    svc.listSpeakerFavorites.mockResolvedValue([SPEAKER_FAVORITE]);
    svc.getFavoritesStamp.mockRejectedValue(new Error("connection reset"));
    const answer = await loadSidebarFavorites("user-1", STAMP);
    expect(answer.stamp).toBeNull();
    expect(answer.items).toHaveLength(2);
    expect(error).toHaveBeenCalledWith("[sidebar] favorites stamp failed", expect.any(Error));
    error.mockRestore();
  });
});
