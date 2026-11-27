/** @jest-environment node */
// The landing is built at deploy. A section that falls back inside its read (the cards' money)
// gives this request the thinner landing, held for seconds, never baked in for the deploy.
import { loadLanding, loadLandingNumbers } from "../loaders";
import { countNominations, countPodcasts, getNominationHighlights } from "@/services/discovery";
import { moneyFor } from "@/app/_shared/lib/browseCards";

const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/app/_shared/lib/hiddenNominations", () => ({ ...jest.requireActual("@/app/_shared/lib/hiddenNominations"), loadHiddenNominations: async () => [] }));
jest.mock("@/app/_shared/lib/browseCards", () => ({ ...jest.requireActual("@/app/_shared/lib/browseCards"), moneyFor: jest.fn() }));
// The offer rule is `pledgeOffers.ts`'s; here the read answers or fails.
const readPledgeOffersNow = jest.fn();
jest.mock("@/app/_shared/lib/pledgeOffers", () => ({
  readPledgeOffersNow: (pairs: unknown) => readPledgeOffersNow(pairs),
}));

const ok = <T>(data: T) => data;
const ROW = {
  podcast: { id: "jre-id", slug: "jre", name: "JRE", imageUrl: null, categories: [] },
  nominee: { id: "saylor-id", slug: "michael-saylor", xHandle: "saylor", name: "Michael Saylor", imageUrl: null },
  votes: 900,
  recentVotes: 0,
  firstVoteAt: null,
  lastVoteAt: null,
};
jest.mock("@/services/discovery", () => ({
  rankNominations: async () => ok([ROW]),
  rankPodcasts: async () => ok([]),
  rankSpeakers: async () => ok([]),
  getSiteTotals: async () => ok({ podcasts: 1, speakers: 1, nominations: 1, votes: 900, profiles: 1 }),
  getNominationHighlights: jest.fn(),
  countNominations: jest.fn(),
  listNominationActivity: async () => ok(new Map([["jre-id:saylor-id", [{ kind: "vote", at: "2026-10-16T00:00:00Z" }]]])),
  countPodcasts: jest.fn(),
  countSpeakers: async () => ok(new Map()),
}));

const seconds = () => cacheLife.mock.calls.some(([profile]) => profile === "seconds");

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("over the services", () => {
  beforeEach(() => {
    (moneyFor as jest.Mock).mockResolvedValue(jest.requireActual("@/app/_shared/lib/browseCards").NO_MONEY);
    (getNominationHighlights as jest.Mock).mockResolvedValue(ok({ comments: [], topics: [] }));
  });

  it("a full answer keeps the deploy tier", async () => {
    const data = await loadLanding();
    expect(cacheLife.mock.calls).toEqual([["deploy"]]);
    expect(data.nominees.some((n) => n.slug === "michael-saylor")).toBe(true);
  });

  it("the cards' money failed: served without it, held for seconds", async () => {
    (moneyFor as jest.Mock).mockRejectedValue(new Error("57014 statement timeout"));
    const data = await loadLanding();
    expect(seconds()).toBe(true);
    expect(data.nominees.some((n) => n.slug === "michael-saylor")).toBe(true);
  });

  it("a featured card's highlights failed: held for seconds", async () => {
    (getNominationHighlights as jest.Mock).mockRejectedValue(new Error("db"));
    await loadLanding();
    expect(seconds()).toBe(true);
  });
});

describe("the numbers (content tier)", () => {
  beforeEach(() => {
    (moneyFor as jest.Mock).mockResolvedValue(jest.requireActual("@/app/_shared/lib/browseCards").NO_MONEY);
    (getNominationHighlights as jest.Mock).mockResolvedValue(ok({ comments: [], topics: [] }));
    (countPodcasts as jest.Mock).mockResolvedValue(ok(new Map()));
    readPledgeOffersNow.mockResolvedValue(new Map([["jre:michael-saylor", true]]));
  });

  it("reads every card's count and ticker together, held for the content tier", async () => {
    (countNominations as jest.Mock).mockResolvedValue(ok(new Map([["jre-id:saylor-id", { votes: 950, votes7d: 3, votes30d: 9 }]])));
    const numbers = await loadLandingNumbers();
    expect(cacheLife.mock.calls).toEqual([["content"], ["deploy"]]);
    expect(numbers.nominations["jre-id:saylor-id"]).toEqual({ votes: 950, activity: [{ kind: "vote", at: "2026-10-16T00:00:00Z" }] });
    expect(numbers.asOf).toEqual(expect.any(String));
    // The cards' pledge offers, one read with the counts: their Vote links the step the flow opens.
    // (A card both featured and hot is passed twice; `readPledgeOffersNow` reads each pair once.)
    expect(readPledgeOffersNow).toHaveBeenCalledTimes(1);
    const asked = readPledgeOffersNow.mock.calls[0][0] as { podcastSlug: string; nomineeSlug: string }[];
    expect(new Set(asked.map((p) => `${p.podcastSlug}:${p.nomineeSlug}`))).toEqual(new Set(["jre:michael-saylor"]));
    expect(numbers.offers).toEqual({ "jre:michael-saylor": true });
  });

  it("the offers read failed: the counts stand, no offers (the votes take the door), held for seconds", async () => {
    (countNominations as jest.Mock).mockResolvedValue(ok(new Map([["jre-id:saylor-id", { votes: 950, votes7d: 3, votes30d: 9 }]])));
    readPledgeOffersNow.mockRejectedValue(new Error("57014 statement timeout"));
    const numbers = await loadLandingNumbers();
    expect(seconds()).toBe(true);
    expect(numbers.nominations["jre-id:saylor-id"]).toEqual({ votes: 950, activity: [{ kind: "vote", at: "2026-10-16T00:00:00Z" }] });
    expect(numbers.offers).toEqual({});
  });

  it("a count read failed: no numbers (the cards keep their built counts), held for seconds", async () => {
    (countNominations as jest.Mock).mockRejectedValue(new Error("57014 statement timeout"));
    const numbers = await loadLandingNumbers();
    expect(seconds()).toBe(true);
    expect(numbers.nominations).toEqual({});
  });
});
