/** @jest-environment node */
const listPodcastCardsBySlug = jest.fn();
jest.mock("@/services/podcasts", () => ({ listPodcastCardsBySlug: (...a: unknown[]) => listPodcastCardsBySlug(...a) }));
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const listPodcastsByVotes = jest.fn();
const listSpeakersByVotes = jest.fn();
const showSpeakers = jest.fn();
jest.mock("@/services/discovery", () => ({
  listSpeakersForShows: (...a: unknown[]) => showSpeakers(...a),
  listPodcastsByVotes: (...a: unknown[]) => listPodcastsByVotes(...a),
  listSpeakersByVotes: (...a: unknown[]) => listSpeakersByVotes(...a),
}));
const pickRooms = jest.fn();
jest.mock("@/services/spin", () => ({ listPickRooms: (...a: unknown[]) => pickRooms(...a) }));
const siteDeck = jest.fn();
jest.mock("@/app/_shared/sections/play/load", () => ({ loadSwipeDeckFor: (...a: unknown[]) => siteDeck(...a) }));
import { loadOnboardingPodcasts, loadOnboardingSpeakers, loadOnboardingSwipeDeck, loadPodcastTotals, loadSpeakersFromShows } from "../actions";

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `30.0.0.${++ipSeq}` });
});

const show = (id: string, votes: number, nominations: number) => ({ id, slug: id, name: id, imageUrl: null, categories: [], votes, nominations, votesWindow: 0 });
const person = (id: string, votes: number, podcasts: number) => ({ id, slug: id, xHandle: id, name: id, imageUrl: null, followers: 0, categories: [], votes, podcasts, votes7d: 0, votes30d: 0 });

describe("the onboarding grids (the discovery rankings, a page at a time)", () => {
  it("reads only the page's own rows, and one more to know whether another follows", async () => {
    listPodcastsByVotes.mockResolvedValueOnce([show("s1", 50, 2), show("s2", 30, 1), show("s3", 10, 1)]);
    const page = await loadOnboardingPodcasts({ page: 1, limit: 2 });
    expect(listPodcastsByVotes).toHaveBeenCalledWith("db", { limit: 3, offset: 0 });
    expect(page).toMatchObject({ success: true, data: { hasMore: true } });
    expect(page.success && page.data.rows.map((p) => [p.id, p.votes_count, p.nominations_count])).toEqual([
      ["s1", 50, 2],
      ["s2", 30, 1],
    ]);
  });

  it("does the same for people, further down the ranking", async () => {
    listSpeakersByVotes.mockResolvedValueOnce([person("b", 3, 1)]);
    const page = await loadOnboardingSpeakers({ page: 2, limit: 1 });
    expect(listSpeakersByVotes).toHaveBeenCalledWith("db", { limit: 2, offset: 1 });
    expect(page.success && page.data).toEqual({ rows: [expect.objectContaining({ id: "b", x_handle: "@b", votes_count: 3, podcasts_count: 1 })], hasMore: false });
  });

  it("goes far down the ranking (the grids load as the fan scrolls), and refuses a bad page", async () => {
    listPodcastsByVotes.mockResolvedValueOnce([]);
    expect(await loadOnboardingPodcasts({ page: 300, limit: 24 })).toEqual({ success: true, data: { rows: [], hasMore: false }, error: null });
    expect(listPodcastsByVotes).toHaveBeenCalledWith("db", { limit: 25, offset: 299 * 24 });
    listPodcastsByVotes.mockClear();
    expect(await loadOnboardingPodcasts({ page: 0, limit: 10 })).toMatchObject({ success: false, error: "invalid_input" });
    expect(await loadOnboardingPodcasts({ page: 501, limit: 10 })).toMatchObject({ success: false, error: "invalid_input" });
    expect(listPodcastsByVotes).not.toHaveBeenCalled();
  });
});

describe("loadSpeakersFromShows", () => {
  it("reads the people nominated on the picked shows, in that order, each card counting their votes on every show", async () => {
    showSpeakers.mockResolvedValueOnce([
      { person: { id: "p1", slug: "ada", xHandle: "ada", name: "Ada L", imageUrl: null }, votes: 12, totalVotes: 40, wantedOn: { id: "s1", slug: "s1", name: "Body Protocol", imageUrl: null } },
      { person: { id: "p2", slug: "bo", xHandle: "", name: "Bo", imageUrl: null }, votes: 3, totalVotes: 3, wantedOn: { id: "s2", slug: "s2", name: "Ground Truth", imageUrl: null } },
    ]);
    const result = await loadSpeakersFromShows({ podcastIds: ["s1", "s2"] });
    expect(showSpeakers).toHaveBeenCalledWith("db", { podcastIds: ["s1", "s2"], limit: 18 });
    expect(result.success && result.data).toEqual([
      expect.objectContaining({ id: "p1", x_handle: "@ada", first_name: "Ada L", votes_count: 40 }),
      expect.objectContaining({ id: "p2", x_handle: undefined, votes_count: 3 }),
    ]);
  });

  it("answers a failed read with a message", async () => {
    showSpeakers.mockRejectedValueOnce(new Error("db down"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await loadSpeakersFromShows({ podcastIds: ["s1"] })).toMatchObject({ success: false });
  });

  it("refuses a malformed request", async () => {
    expect(await loadSpeakersFromShows({ podcastIds: "s1" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(showSpeakers).not.toHaveBeenCalled();
  });
});

describe("loadPodcastTotals", () => {
  it("rejects an empty slug", async () => {
    expect(await loadPodcastTotals("")).toMatchObject({ success: false, error: "invalid_input", message: "That show couldn't be found." });
    expect(listPodcastCardsBySlug).not.toHaveBeenCalled();
  });

  it("returns only the show's counts; an unknown show is not_found", async () => {
    listPodcastCardsBySlug.mockResolvedValueOnce({ jre: { imageUrl: null, host: null, nominees: 4, votes: 9 } });
    expect(await loadPodcastTotals("jre")).toEqual({ success: true, data: { nominations_count: 4, votes_count: 9 }, error: null });
    expect(listPodcastCardsBySlug).toHaveBeenCalledWith("db", { slugs: ["jre"] });
    listPodcastCardsBySlug.mockResolvedValueOnce({});
    expect(await loadPodcastTotals("nope")).toMatchObject({ success: false, error: "not_found" });
  });
});

describe("loadOnboardingSwipeDeck", () => {
  const room = (id: string, over: Record<string, unknown> = {}) => {
    const [podcastId, nomineeSlug] = id.split(":");
    return { id, podcastId, podcastSlug: podcastId, show: podcastId, showImageRaw: null, guest: nomineeSlug, guestImageRaw: null, nomineeSlug, nomineeProfileId: nomineeSlug, xHandle: nomineeSlug, votes: 1, votes7d: 0, domains: [], fresh: false, ...over };
  };

  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("rejects bad input", async () => {
    expect(await loadOnboardingSwipeDeck({ podcastIds: "p1", xHandles: [] })).toMatchObject({ success: false, error: "invalid_input" });
    expect(pickRooms).not.toHaveBeenCalled();
  });

  it("leads with the fan's matches, then the site's deck, each room once", async () => {
    pickRooms.mockResolvedValueOnce([room("p1:a"), room("s:b")]);
    siteDeck.mockResolvedValueOnce({ rooms: [room("s:b", { votes7d: 4 }), room("s:c")], asOf: "2026-10-20T00:00:00.000Z" });
    const result = await loadOnboardingSwipeDeck({ podcastIds: ["p1"], xHandles: ["@a"] });
    expect(pickRooms).toHaveBeenCalledWith("db", { podcastIds: ["p1"], xHandles: ["@a"], limit: 30 });
    expect(siteDeck).toHaveBeenCalledWith(null, null);
    expect(result.success && result.data.rooms.map((r) => [r.id, r.pick, r.votes7d])).toEqual([
      ["p1:a", 0, 0],
      ["s:b", 1, 4],
      ["s:c", undefined, 0],
    ]);
  });

  it("a failed match read leaves the site's deck; a failed site read leaves the matches", async () => {
    pickRooms.mockRejectedValueOnce(new Error("db down"));
    siteDeck.mockResolvedValueOnce({ rooms: [room("s:c")], asOf: "x" });
    const siteOnly = await loadOnboardingSwipeDeck({ podcastIds: ["p1"], xHandles: [] });
    expect(siteOnly.success && siteOnly.data.rooms.map((r) => r.id)).toEqual(["s:c"]);
    pickRooms.mockResolvedValueOnce([room("p1:a")]);
    siteDeck.mockResolvedValueOnce(null);
    const matchesOnly = await loadOnboardingSwipeDeck({ podcastIds: ["p1"], xHandles: [] });
    expect(matchesOnly.success && matchesOnly.data.rooms.map((r) => r.id)).toEqual(["p1:a"]);
  });

  it("says so when neither read answers", async () => {
    pickRooms.mockResolvedValueOnce([]);
    siteDeck.mockResolvedValueOnce(null);
    expect(await loadOnboardingSwipeDeck({ podcastIds: [], xHandles: [] })).toMatchObject({
      success: false,
      error: "internal",
      message: "Nominations aren't available right now.",
    });
  });
});
