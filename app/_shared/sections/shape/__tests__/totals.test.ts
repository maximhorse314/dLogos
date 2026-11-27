/** @jest-environment node */
const cacheLife = jest.fn();
const countTopicTabs = jest.fn();
const readTopicsPage = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/topics", () => ({ listTopicsWithStats: jest.fn(), listTopicSpeakerNames: jest.fn(), countTopicTabs: (...a: unknown[]) => countTopicTabs(...a), readTopicsPage: (...a: unknown[]) => readTopicsPage(...a) }));

import { loadShapePairCached, loadShapeTotals, loadShapeTotalsCached } from "../load";

let n = 0;
const pod = () => `pod-${++n}`;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("Shape totals", () => {
  it("reads the four tab counts in one call and caches them in the content tier", async () => {
    countTopicTabs.mockResolvedValueOnce({ all: 9, statements: 5, questions: 4, featured: 1 });
    const podcastId = pod();
    await expect(loadShapeTotalsCached(podcastId, null, null, "the-show")).resolves.toEqual({ all: 9, topics: 5, questions: 4, featured: 1 });
    expect(countTopicTabs).toHaveBeenCalledWith("db", { podcastId, speakerProfileId: null, speakerXHandle: null });
    expect(cacheLife).toHaveBeenCalledWith("content");
  });

  it("reports a failed read as unknown counts, never 0, and holds that answer seconds", async () => {
    countTopicTabs.mockRejectedValueOnce(new Error("canceling statement due to statement timeout"));
    await expect(loadShapeTotalsCached(pod(), null, null, "the-show")).resolves.toEqual({ all: null, topics: null, questions: null, featured: null });
    // The shortest lifetime in an entry wins: seconds over the tier's content.
    expect(cacheLife).toHaveBeenLastCalledWith("seconds");
  });

  it("scopes a nominee by profile id, per request", async () => {
    countTopicTabs.mockResolvedValueOnce({ all: 2, statements: 1, questions: 1, featured: 0 });
    const podcastId = pod();
    await expect(loadShapeTotals(podcastId, "nominee-1", null, "the-show")).resolves.toEqual({ all: 2, topics: 1, questions: 1, featured: 0 });
    expect(countTopicTabs).toHaveBeenCalledWith("db", { podcastId, speakerProfileId: "nominee-1", speakerXHandle: null });
  });

  it("reads a nomination's first paint by the route's slugs: rows and counts in one statement", async () => {
    readTopicsPage.mockResolvedValueOnce({ rows: [{ id: "t1" }], counts: { all: 1, statements: 1, questions: 0, featured: 0 } });
    await expect(loadShapePairCached("jre/michael-saylor", null, "most_upvoted", 4, "jre")).resolves.toEqual({ rows: [{ id: "t1" }], totals: { all: 1, topics: 1, questions: 0, featured: 0 } });
    const pair = { pair: { podcastSlug: "jre", nomineeSlug: "michael-saylor" } };
    expect(readTopicsPage).toHaveBeenCalledWith("db", { rows: { ...pair, type: null, sort: "most_upvoted", trendingDays: 7, limit: 4, offset: 0, userId: null }, counts: pair });
    expect(countTopicTabs).not.toHaveBeenCalled();
  });
});
