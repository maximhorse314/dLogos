// The live holes' reads come from one statement (`loadNominationLive`); each getter keeps what the
// page's own read used to give it, including the Supporters Comments tab's first paint on a page that
// shows no pledging (`?supporters_tab=comments`), which reads the commented supporters as before.
const live = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("next/server", () => ({ connection: async () => {} }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/nominations", () => ({ getNominationPageLive: (_db: unknown, query: unknown) => live(query) }));
jest.mock("@/services/pledges", () => ({ findBeneficiariesBySlug: jest.fn() }));

import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { createLiveData } from "../pageData";
import type { NominationCore } from "../types";

const core = (pledgeEnabled: boolean) =>
  ({
    podcast: { id: "p1" },
    resolvedNominee: { id: "n1" },
    ids: { podcastId: "p1", nomineeProfileId: "n1" },
    moneyFlagGates: { boosted: true, pledged: pledgeEnabled },
    pledgeEnabled,
    signatureCount: 3,
    pledgeStats: { unique_backers: 1 },
  }) as unknown as NominationCore;

const page = (rows: unknown[], total: number) => ({ rows, total });
const COMMENTED = [{ id: "s1", comment: "Yes" }];

function answer() {
  return {
    signature_count: 12,
    pledge_stats: null,
    supporters: [page([{ id: "s1" }, { id: "s2" }], 12), page([], 0), page(COMMENTED, 1)],
    boosting: { boost_enabled: true, boost_count: 0, total_amount_cents: 0, boosts: [], my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null },
    pledging: { pledge_enabled: false, podcast_id: "p1", nominee_profile_id: "n1", board: [] },
    pledge_totals_by_cause: [],
    pledge_activity: [],
  };
}

const keys = { podcastSlug: "lex", nomineeSlug: "sam-altman-d3a002" };
const signedOut = { profileId: null, email: null };

describe("the live data getters", () => {
  beforeEach(() => {
    live.mockReset();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("reads the Comments tab's first page on a page without pledging, in the same statement as All and Featured", async () => {
    live.mockResolvedValue(answer());
    const data = createLiveData(keys, core(false), signedOut, false);
    const [comments, counts] = await Promise.all([data.comments(), data.counts()]);
    // (`cache()` dedupes per request on the server; outside a render every getter calls through.)
    const query = live.mock.calls[0][0];
    expect(query.supporters).toEqual([
      { limit: NOMINATION_PAGE_LIMITS.signatures },
      { filter: { featuredOnly: true }, limit: NOMINATION_PAGE_LIMITS.featuredSignatures },
      { filter: { withComment: true }, limit: NOMINATION_PAGE_LIMITS.signatures },
    ]);
    expect(query.pair).toEqual(keys);
    expect(comments).toEqual({
      signatures: COMMENTED,
      pagination: { page: 1, limit: NOMINATION_PAGE_LIMITS.signatures, total: 1, totalPages: 1, hasMore: false },
    });
    expect(counts).toEqual({ signatureCount: 12 });
  });

  it("keeps each part's fallback when the read fails: no count, an empty Comments tab at its size, an all-zero boost board", async () => {
    live.mockRejectedValue(new Error("connection lost"));
    const data = createLiveData(keys, core(true), signedOut, true);
    expect(await data.counts()).toBeNull();
    expect(await data.comments()).toEqual({
      signatures: [],
      pagination: { page: 1, limit: NOMINATION_PAGE_LIMITS.signatures, total: 0, totalPages: 1, hasMore: false },
    });
    expect((await data.boosting()).boost_count).toBe(0);
    expect(await data.pledging()).toBeNull();
  });

  it("tallies the live counts, and the saved page's when the read failed", async () => {
    live.mockResolvedValue({ ...answer(), pledge_stats: { unique_backers: 4 } });
    expect(await createLiveData(keys, core(true), signedOut, true).tally()).toEqual({ signatureCount: 12, pledgeStats: { unique_backers: 4 } });
    // A page without pledging keeps the saved totals (it shows none).
    expect(await createLiveData(keys, core(true), signedOut, false).tally()).toEqual({ signatureCount: 12, pledgeStats: { unique_backers: 1 } });
    live.mockRejectedValue(new Error("connection lost"));
    expect(await createLiveData(keys, core(true), signedOut, true).tally()).toEqual({ signatureCount: 3, pledgeStats: { unique_backers: 1 } });
  });

  it("gates the pledge parts on a pledging decision still in flight, and only they wait for it", async () => {
    live.mockResolvedValue(answer());
    let decide!: (ready: boolean) => void;
    const data = createLiveData(keys, core(true), signedOut, new Promise<boolean>((r) => (decide = r)));
    let pledging: unknown = "pending";
    void data.pledging().then((p) => (pledging = p));
    expect(await data.counts()).toEqual({ signatureCount: 12 });
    expect(pledging).toBe("pending");
    decide(true);
    expect(await data.pledging()).toEqual({ board: [] });
    expect(await createLiveData(keys, core(true), signedOut, Promise.resolve(false)).pledging()).toBeNull();
  });
});
