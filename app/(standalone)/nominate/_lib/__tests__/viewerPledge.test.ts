/**
 * A returning pledger's own pledge, for the rally deck's pledge cards.
 *
 * Every share button on the nomination page opens the deck as a plain `rally` entry, with no
 * pledge id in the URL; only the hand-off straight after paying carries one. The deck therefore
 * has to find the viewer's pledge itself, or a fan who pledged sees their pledge cards once and
 * never again. What the row read may return (public, confirmed, standing; never a revoked or
 * expired pledge) runs on rows in `services/__tests__/pglite/nominatePledgeReads.pglite.ts`; here,
 * what the loaders ask and when they ask nothing.
 */
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
jest.mock("@/services/podcastCatalog", () => ({}));
jest.mock("@/services/elasticsearchService", () => ({}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));

const FACT = { amountCents: 500, organizationName: "Center For Humane Technology", organizationLogoUrl: null, backerName: "Ankit B.", backerImageUrl: null };
const standing = jest.fn(async (..._args: unknown[]) => FACT as typeof FACT | null);
const own = jest.fn(async (..._args: unknown[]) => FACT as typeof FACT | null);
jest.mock("@/services/pledges/backingFacts", () => ({
  getStandingPublicPledgeFact: (...a: unknown[]) => standing(...a),
  getBackerPledgeFact: (...a: unknown[]) => own(...a),
}));

import { loadConfirmedPledge, loadViewerPledge } from "../pledgeReads";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";

const show = { id: "00000000-0000-4000-8000-000000000001" } as unknown as LiveShow;
const speaker = { profileId: "11111111-1111-4111-8111-111111111111" } as unknown as LiveSpeaker;
const VIEWER = "22222222-2222-4222-8222-222222222222";
const PLEDGE = "77162dcf-5d7d-4ba9-a9ee-d677db90892d";

beforeEach(() => {
  standing.mockClear();
  own.mockClear();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  // Each read logs its timing line (`timedQuery`).
  jest.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("loadViewerPledge", () => {
  it("asks for the viewer's standing public pledge on this pair", async () => {
    expect(await loadViewerPledge(VIEWER, show, speaker)).toEqual(FACT);
    expect(standing).toHaveBeenCalledWith("db", { backerId: VIEWER, podcastId: show.id, nomineeProfileId: speaker.profileId });
  });

  it("reads nothing for a signed-out viewer or a nominee with no profile", async () => {
    expect(await loadViewerPledge(null, show, speaker)).toBeNull();
    expect(await loadViewerPledge(VIEWER, show, { profileId: null } as unknown as LiveSpeaker)).toBeNull();
    expect(standing).not.toHaveBeenCalled();
  });

  it("is null when the read fails, so the deck opens without a pledge card rather than breaking", async () => {
    standing.mockRejectedValueOnce(new Error("connection reset"));
    expect(await loadViewerPledge(VIEWER, show, speaker)).toBeNull();
    expect(console.log).toHaveBeenCalledWith("[nominate:q]", expect.stringContaining("\"error\":true"));
  });
});

describe("loadConfirmedPledge", () => {
  it("asks for the backer's own pledge by id on this pair", async () => {
    expect(await loadConfirmedPledge(PLEDGE, show, speaker, VIEWER)).toEqual(FACT);
    expect(own).toHaveBeenCalledWith("db", { pledgeId: PLEDGE, backerId: VIEWER, podcastId: show.id, nomineeProfileId: speaker.profileId });
  });

  it("reads nothing without a signed-in backer, so another fan's ?pl= never shows as the viewer's", async () => {
    expect(await loadConfirmedPledge(PLEDGE, show, speaker, null)).toBeNull();
    expect(own).not.toHaveBeenCalled();
  });
});
