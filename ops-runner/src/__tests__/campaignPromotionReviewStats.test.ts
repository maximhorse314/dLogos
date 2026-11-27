jest.mock("@/services/nominations", () => ({ getNominationCounts: jest.fn() }));
jest.mock("../services/airtable", () => ({
  getAirtableClient: jest.fn(() => ({ __fakeAirtable: true })),
  findRecords: jest.fn(),
}));

import { getNominationCounts } from "@/services/nominations";
import { findRecords } from "../services/airtable";
import {
  countVerifiedVotes,
  countCatalystsAgreed,
  gatherPromotionReviewStats,
  formatPromotionReviewMessage,
} from "../campaigns/promotionReviewStats";
import type { CampaignVars } from "../campaigns/types";

describe("countVerifiedVotes", () => {
  it("is the nomination's signature count (services/nominations), for the podcast + guest pair", async () => {
    (getNominationCounts as jest.Mock).mockResolvedValue({ signatureCount: 7 });

    const out = await countVerifiedVotes("pod1", "guest1");

    expect((getNominationCounts as jest.Mock).mock.calls[0][1]).toEqual({ podcastId: "pod1", nomineeProfileId: "guest1" });
    expect(out).toBe(7);
  });

  it("fails when the count read fails", async () => {
    (getNominationCounts as jest.Mock).mockRejectedValue(new Error("boom"));
    const reported = jest.spyOn(console, "error").mockImplementation(() => undefined); // callService reports it
    await expect(countVerifiedVotes("pod1", "guest1")).rejects.toMatchObject({ code: "internal" });
    expect(reported).toHaveBeenCalled();
    reported.mockRestore();
  });
});

describe("countCatalystsAgreed", () => {
  it("filters OUTREACH_LOG by Nomination link + Success, and counts the results", async () => {
    (findRecords as jest.Mock).mockResolvedValue([{ id: "o1", fields: {} }, { id: "o2", fields: {} }]);

    const out = await countCatalystsAgreed("recNom1");

    expect(findRecords).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: "OUTREACH_LOG", filterByFormula: 'AND(FIND("recNom1", ARRAYJOIN({Nomination})), {Success})' },
    );
    expect(out).toBe(2);
  });

  it("returns 0 when nothing matches", async () => {
    (findRecords as jest.Mock).mockResolvedValue([]);
    expect(await countCatalystsAgreed("recNom1")).toBe(0);
  });
});

describe("gatherPromotionReviewStats", () => {
  it("runs both counts and combines them", async () => {
    (getNominationCounts as jest.Mock).mockResolvedValue({ signatureCount: 200 });
    (findRecords as jest.Mock).mockResolvedValue([{ id: "o1", fields: {} }, { id: "o2", fields: {} }, { id: "o3", fields: {} }]);

    const out = await gatherPromotionReviewStats("pod1", "guest1", "recNom1");
    expect(out).toEqual({ verifiedVotes: 200, catalystsAgreed: 3 });
  });
});

describe("formatPromotionReviewMessage", () => {
  const VARS: CampaignVars = {
    campaignName: "Ada Lovelace x The Analytical Show",
    guestName: "Ada Lovelace",
    hostPodcastName: "The Analytical Show",
    nominationPageUrl: "https://dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
    podcastPageUrl: "https://dlogos.xyz/podcasts/analytical-show",
    guestPageUrl: "https://dlogos.xyz/ada-lovelace",
    airtableRecordUrl: "https://airtable.com/appX/tblY/rec1",
  };

  it("includes the campaign name, both stats, and all known page links", () => {
    const out = formatPromotionReviewMessage(VARS, { verifiedVotes: 212, catalystsAgreed: 4 });

    expect(out).toContain("Ada Lovelace x The Analytical Show");
    expect(out).toContain("Verified votes: *212*");
    expect(out).toContain("Catalysts agreed to push: *4*");
    expect(out).toContain("<https://dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace|link>");
    expect(out).toContain("<https://dlogos.xyz/podcasts/analytical-show|link>");
    expect(out).toContain("<https://dlogos.xyz/ada-lovelace|link>");
    expect(out).toContain("<https://airtable.com/appX/tblY/rec1|open>");
  });

  it("states host/show onboard and PostHog as untracked rather than guessing", () => {
    const out = formatPromotionReviewMessage(VARS, { verifiedVotes: 1, catalystsAgreed: 0 });
    expect(out).toContain("not tracked automatically");
    expect(out).toContain("not available yet");
  });

  it("omits a page link line when that page's url isn't known", () => {
    const out = formatPromotionReviewMessage({ ...VARS, guestPageUrl: undefined }, { verifiedVotes: 1, catalystsAgreed: 0 });
    expect(out).not.toContain("Guest page:");
  });

  it("makes clear this is informational, not a hard gate", () => {
    const out = formatPromotionReviewMessage(VARS, { verifiedVotes: 1, catalystsAgreed: 0 });
    expect(out).toContain("not a hard gate");
  });
});
