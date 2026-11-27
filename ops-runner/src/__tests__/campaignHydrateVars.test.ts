jest.mock("../services/airtable", () => ({
  getRecord: jest.fn(),
}));

import { hydrateCampaignVars } from "../campaigns/hydrateCampaignVars";
import { getRecord } from "../services/airtable";
import type { AirtableDeps, AirtableRecord } from "../services/airtable";
import { config } from "../config";

const mockGetRecord = getRecord as jest.Mock;
const fakeAirtable = {} as unknown as AirtableDeps;

describe("hydrateCampaignVars", () => {
  beforeEach(() => mockGetRecord.mockReset());

  it("dereferences Guests/Podcast links and maps NOMINATIONS fields to their real Airtable field names", async () => {
    mockGetRecord.mockImplementation(async (_deps: AirtableDeps, input: { table: string; recordId: string }) => {
      if (input.table === "CONTACTS")
        return {
          id: input.recordId,
          fields: {
            "Contact Name": "Ada Lovelace",
            "Topics of Interest": ["Wildcard", "Time-Sensitive"],
            "X Handle": "adalovelace",
          },
        };
      if (input.table === "PODCASTS")
        return { id: input.recordId, fields: { "Podcast Name": "The Analytical Show" } };
      throw new Error(`unexpected table ${input.table}`);
    });

    // "Context / Why Now?", "Tags", and "Decay Speed" do NOT exist as fields on the real
    // NOMINATIONS table (confirmed live via the Airtable meta API, 2026-07-22) — the real
    // fields are "[AI] Why Now Hook" and "[AI] Decay Speed"; NOMINATIONS has no niche field
    // at all, so communityNiche is sourced from the linked guest's CONTACTS record instead.
    const record: AirtableRecord = {
      id: "recNom1",
      fields: {
        Guests: ["recGuest1"],
        Podcast: ["recPodcast1"],
        "Campaign Type (Lite Code)": "1",
        "dLogos URL": "https://lite.dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
        "Conversation Angles": "Why machines compose music",
        "[AI] Why Now Hook": "Bicentennial of the Analytical Engine paper",
        Priority: "P1",
        "[AI] Decay Speed": "Fast",
        "Seeding Readiness": "0/3 ⚠️ speaker lookup not built",
      },
    };

    const vars = await hydrateCampaignVars({ airtable: fakeAirtable }, record);

    expect(vars).toEqual({
      campaignName: "Ada Lovelace x The Analytical Show",
      guestName: "Ada Lovelace",
      hostPodcastName: "The Analytical Show",
      guestXHandle: "adalovelace",
      campaignType: "1",
      nominationPageUrl: "https://lite.dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
      primaryAngle: "Why machines compose music",
      whyNowTrigger: "Bicentennial of the Analytical Engine paper",
      communityNiche: "Wildcard, Time-Sensitive",
      campaignLaunchDate: expect.any(String),
      campaignPriority: "P1",
      decayRate: "Fast",
      seedingReadiness: "0/3 ⚠️ speaker lookup not built",
      airtableRecordUrl: `https://airtable.com/${config.airtableBaseId}/${config.airtableCampaignsTableId}/recNom1`,
      guestRecordId: "recGuest1",
      podcastRecordId: "recPodcast1",
    });
    expect(mockGetRecord).toHaveBeenCalledTimes(2);
    expect(mockGetRecord).toHaveBeenCalledWith(fakeAirtable, { table: "CONTACTS", recordId: "recGuest1" });
    expect(mockGetRecord).toHaveBeenCalledWith(fakeAirtable, { table: "PODCASTS", recordId: "recPodcast1" });
  });

  it("falls back to Lite URL when dLogos URL is missing, and default names when links are absent", async () => {
    const record: AirtableRecord = {
      id: "recNom2",
      fields: { "Lite URL": "https://lite.dlogos.xyz/fallback" },
    };

    const vars = await hydrateCampaignVars({ airtable: fakeAirtable }, record);

    expect(vars.guestName).toBe("Unknown Guest");
    expect(vars.hostPodcastName).toBe("Unknown Podcast");
    expect(vars.campaignName).toBe("Unknown Guest x Unknown Podcast");
    expect(vars.nominationPageUrl).toBe("https://lite.dlogos.xyz/fallback");
    expect(vars.guestXHandle).toBeUndefined();
    expect(vars.airtableRecordUrl).toBe(`https://airtable.com/${config.airtableBaseId}/${config.airtableCampaignsTableId}/recNom2`);
    expect(mockGetRecord).not.toHaveBeenCalled();
  });
});
