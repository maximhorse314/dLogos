/** @jest-environment node */

let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("next/server", () => ({ after: () => undefined }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async () => undefined }));
jest.mock("@/app/_shared/lib/inquiries", () => ({ requestSender: async () => null }));
jest.mock("@/services/feedback", () => ({}));
const searchPodcasts = jest.fn();
const searchSpeakers = jest.fn();
const searchNominations = jest.fn();
jest.mock("@/services/search", () => ({
  searchPodcasts: (...a: unknown[]) => searchPodcasts(...a),
  searchSpeakers: (...a: unknown[]) => searchSpeakers(...a),
  searchNominations: (...a: unknown[]) => searchNominations(...a),
}));
// The rows' own mapping is `searchRows.ts`'s; here a row is a card already.
jest.mock("@/app/_shared/lib/searchRows", () => ({
  podcastFromSearch: (row: unknown) => row,
  speakerFromSearch: (row: unknown) => row,
  nominationFromSearch: (row: unknown) => row,
}));

// The offer rule is `pledgeOffers.ts`'s; here a pair offers a pledge when its nominee is "michael-saylor".
const readPledgeOffers = jest.fn(async (pairs: { podcastSlug: string; nomineeSlug: string }[]) =>
  new Map(pairs.map((p) => [`${p.podcastSlug}|${p.nomineeSlug}`, p.nomineeSlug === "michael-saylor"])),
);
jest.mock("@/app/_shared/lib/pledgeOffers", () => ({
  offerKey: (p: { podcastSlug: string; nomineeSlug: string }) => `${p.podcastSlug}|${p.nomineeSlug}`,
  readPledgeOffers: (pairs: { podcastSlug: string; nomineeSlug: string }[]) => readPledgeOffers(pairs),
}));

import { searchBrowse } from "../actions";

let ipSeq = 0;
beforeEach(() => {
  requestHeaders = new Headers({ "x-forwarded-for": `41.0.0.${++ipSeq}` });
  jest.clearAllMocks();
  searchPodcasts.mockResolvedValue({ podcasts: [{ id: "p1" }] });
  searchSpeakers.mockResolvedValue({ profiles: [{ id: "s1" }] });
  searchNominations.mockResolvedValue({ nominations: [{ id: "n1" }], total: 1 });
});

describe("searchBrowse", () => {
  it("searches nominations alone, at the full result size, for the nominations index", async () => {
    const result = await searchBrowse({ scope: "nominations", query: "saylor" });
    expect(result).toMatchObject({ success: true, data: { nominations: [{ id: "n1" }], podcasts: [], speakers: [] } });
    expect(searchNominations).toHaveBeenCalledWith("db", { query: "saylor", limit: 24 });
    expect(searchPodcasts).not.toHaveBeenCalled();
    expect(searchSpeakers).not.toHaveBeenCalled();
  });

  it("keeps the other scopes as they were", async () => {
    await searchBrowse({ scope: "podcasts", query: "rogan" });
    expect(searchPodcasts).toHaveBeenCalledTimes(1);
    expect(searchSpeakers).not.toHaveBeenCalled();
    expect(searchNominations).not.toHaveBeenCalled();

    jest.clearAllMocks();
    await searchBrowse({ scope: "speakers", query: "rogan" });
    expect(searchSpeakers).toHaveBeenCalledTimes(1);
    expect(searchPodcasts).not.toHaveBeenCalled();
    expect(searchNominations).not.toHaveBeenCalled();

    jest.clearAllMocks();
    await searchBrowse({ scope: "everything", query: "rogan" });
    expect(searchPodcasts).toHaveBeenCalledTimes(1);
    expect(searchSpeakers).toHaveBeenCalledTimes(1);
    expect(searchNominations).toHaveBeenCalledWith("db", { query: "rogan", limit: 12 });
  });

  it("hands each votable nomination's pledge offer with the results, in one read", async () => {
    searchNominations.mockResolvedValue({
      nominations: [
        { id: "n1", podcastSlug: "jre", nomineeSlug: "michael-saylor" },
        { id: "n2", podcastSlug: "jre", nomineeSlug: "naval" },
        { id: "n3", podcastSlug: "jre", nomineeSlug: null },
      ],
      total: 3,
    });
    const result = await searchBrowse({ scope: "nominations", query: "jre" });
    expect(result).toMatchObject({ success: true, data: { voteOffers: { n1: true, n2: false } } });
    expect(readPledgeOffers).toHaveBeenCalledTimes(1);
    expect(readPledgeOffers).toHaveBeenCalledWith([
      { podcastSlug: "jre", nomineeSlug: "michael-saylor" },
      { podcastSlug: "jre", nomineeSlug: "naval" },
    ]);
  });

  it("refuses an unknown scope with a message", async () => {
    expect(await searchBrowse({ scope: "episodes", query: "rogan" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(searchNominations).not.toHaveBeenCalled();
  });
});
