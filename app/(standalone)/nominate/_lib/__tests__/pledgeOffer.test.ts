/**
 * The pledge offer (C1): keyed by the URL's slugs, its database facts (one batched read,
 * `findPledgeOfferFactsBySlugs`, through the shared `app/_shared/lib/pledgeOffers.ts`) cached at the
 * content tier, a failed or timed-out read held seconds and read as no offer (fails closed). Whether
 * the nomination takes pledges is its own override, else the show's switch, else the global default:
 * that rule runs on rows in `services/__tests__/pglite/nominatePledgeReads.pglite.ts`; here each
 * fact is a service answer and this file pins how the loader combines and caches them.
 */
const cacheLife = jest.fn();
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile), unstable_cache: (fn: unknown) => fn }));
jest.mock("@/services/podcastCatalog", () => ({}));
jest.mock("@/services/elasticsearchService", () => ({}));

type Fact<T> = T | "timeout";
let takesPledges: Fact<boolean> = true;
let hasBeneficiary: Fact<boolean> = true;
let gating: Fact<{ savingEnabled: boolean } | null> = { savingEnabled: true };
const factsBySlugs = jest.fn();

const answer = async <T,>(fact: Fact<T>): Promise<T> => {
  if (fact === "timeout") throw new Error("TimeoutError: The operation was aborted due to timeout");
  return fact;
};

jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/appConfig/pledgeGating", () => ({ readPledgeGating: async () => (gating === "timeout" ? null : gating) }));
jest.mock("@/services/pledges", () => ({
  ...jest.requireActual("@/services/pledges"),
  findPledgeOfferFactsBySlugs: async (_db: unknown, pairs: unknown[]) => {
    factsBySlugs(pairs);
    const [pledgeEnabled, beneficiary] = await Promise.all([answer(takesPledges), answer(hasBeneficiary)]);
    return pairs.map(() => ({ pledgeEnabled, hasBeneficiary: beneficiary }));
  },
}));

import { loadJourneyPledgeOffer } from "../pledgeReads";

let n = 0;
/** A fresh pair per test: the loader is wrapped in React `cache()`. */
const pair = () => [`show-${++n}`, `guest-${n}`] as const;

beforeEach(() => {
  cacheLife.mockClear();
  factsBySlugs.mockClear();
  takesPledges = true;
  hasBeneficiary = true;
  gating = { savingEnabled: true };
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe("loadJourneyPledgeOffer", () => {
  it("offers a pledge when every fact holds, read by the URL's slugs, at the content tier", async () => {
    const [show, guest] = pair();
    await expect(loadJourneyPledgeOffer(show, guest, "localhost")).resolves.toBe(true);
    expect(factsBySlugs).toHaveBeenCalledWith([{ podcastSlug: show, nomineeSlug: guest }]);
    expect(cacheLife).toHaveBeenCalledWith("content");
  });

  it("asks nothing on a host without the pledging UI", async () => {
    const [show, guest] = pair();
    await expect(loadJourneyPledgeOffer(show, guest, "example.com")).resolves.toBe(false);
    expect(factsBySlugs).not.toHaveBeenCalled();
  });

  it("a pair with no beneficiary is an answer: no offer, held as long as the tier", async () => {
    hasBeneficiary = false;
    const [show, guest] = pair();
    await expect(loadJourneyPledgeOffer(show, guest, "localhost")).resolves.toBe(false);
    expect(cacheLife).toHaveBeenLastCalledWith("content");
  });

  it("a nomination that does not take pledges, or a paused saving switch, offers nothing", async () => {
    takesPledges = false;
    const [show, guest] = pair();
    await expect(loadJourneyPledgeOffer(show, guest, "localhost")).resolves.toBe(false);

    takesPledges = true;
    gating = { savingEnabled: false };
    const [show2, guest2] = pair();
    await expect(loadJourneyPledgeOffer(show2, guest2, "localhost")).resolves.toBe(false);
  });

  it.each([
    ["the nomination's switch", () => (takesPledges = "timeout")],
    ["the beneficiary", () => (hasBeneficiary = "timeout")],
    ["the gates", () => (gating = "timeout")],
  ])("a failed read of %s offers nothing and is held seconds", async (_label, stall) => {
    stall();
    const [show, guest] = pair();
    await expect(loadJourneyPledgeOffer(show, guest, "localhost")).resolves.toBe(false);
    // The shortest lifetime in an entry wins: the body's tier, then the held failure's seconds.
    expect(cacheLife).toHaveBeenLastCalledWith("seconds");
  });
});
