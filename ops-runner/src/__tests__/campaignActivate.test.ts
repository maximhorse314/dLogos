jest.mock("../services/airtable", () => ({
  getAirtableClient: jest.fn(() => ({ __fakeAirtable: true })),
  getRecord: jest.fn(async () => ({
    id: "rec1",
    fields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
  })),
  updateRecord: jest.fn(async () => ({ id: "rec1", fields: {} })),
}));

jest.mock("../services/linear", () => ({
  getLinearClient: jest.fn(() => ({ __fakeLinear: true })),
  createProjectResource: jest.fn(async () => ({ id: "link1" })),
}));

jest.mock("../services/slack", () => ({
  getSlackClient: jest.fn(() => ({ __fakeSlack: true })),
}));

jest.mock("../services/googleDrive", () => ({
  getDriveDeps: jest.fn(() => ({ __fakeDrive: true })),
}));

jest.mock("../campaigns/hydrateCampaignVars", () => ({
  hydrateCampaignVars: jest.fn(async () => ({
    campaignName: "Ada Lovelace x The Analytical Show",
    guestName: "Ada Lovelace",
    hostPodcastName: "The Analytical Show",
    nominationPageUrl: "https://dlogos.xyz/nom1",
    podcastPageUrl: "https://dlogos.xyz/pod1",
    guestPageUrl: "https://dlogos.xyz/guest1",
    guestRecordId: "recGuest1",
    podcastRecordId: "recPodcast1",
  })),
}));

jest.mock("../campaigns/vote", () => ({
  resolveCampaignVote: jest.fn(async () => ({
    podcastId: "pod1",
    podcastSlug: "the-analytical-show",
    guestProfileId: "guest1",
    guestSlug: "ada-lovelace",
    guestXHandle: "@adalovelace",
    signatureId: "sig1",
    isNewSignature: true,
  })),
}));

jest.mock("@/services/seeding", () => ({
  platformProfileId: jest.fn(async () => "dlogos-profile-1"),
}));

jest.mock("../campaigns/seeding/runCampaignSeeding", () => ({
  // isPageFullySeeded/isSectionSeeded are real (jest.requireActual) — they're pure
  // functions over the report shape and writeSeedingStatusToAirtable.ts needs the
  // genuine implementation, not a hand-rolled stand-in.
  ...jest.requireActual("../campaigns/seeding/runCampaignSeeding"),
  runCampaignSeeding: jest.fn(async () => ({
    disabled: false,
    pages: [
      { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
      { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "seeded" }] },
      { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
    ],
  })),
}));

jest.mock("../campaigns/linear", () => ({
  buildLinearCampaignFromTemplate: jest.fn(async () => ({
    project: { id: "proj1", name: "LITE CAMPAIGN: Ada Lovelace x The Analytical Show", url: "https://linear.app/proj1" },
    milestones: {
      lite: { id: "milestoneLite1", name: "Tier 1 - Lite Campaign" },
      simple: { id: "milestoneSimple1", name: "Tier 2 - Simple Campaign" },
    },
    issues: {},
  })),
  generateLiteOverviewContent: jest.fn(async () => null),
}));

jest.mock("../campaigns/slack", () => ({
  postSeedingChannelNotification: jest.fn(async () => ({ ts: "seeding-notify-ts" })),
  SEEDING_MENTION_USER_IDS: ["U_DEFAULT_MENTION"],
}));

jest.mock("../campaigns/googleDrive", () => ({
  buildDriveCampaignFolders: jest.fn(async () => ({
    campaignFolderId: "drive1",
    campaignFolderUrl: "https://drive.google.com/drive/folders/drive1",
    subfolders: {},
  })),
}));

import {
  runCampaignActivate,
  campaignActivateJob,
  CAMPAIGN_ACTIVATE_TYPE,
} from "../queue/jobs/campaignActivate";
import { getRegistration } from "../queue/registry";
import { getAirtableClient, getRecord, updateRecord } from "../services/airtable";
import { getLinearClient, createProjectResource } from "../services/linear";
import { getSlackClient } from "../services/slack";
import { getDriveDeps } from "../services/googleDrive";
import { hydrateCampaignVars } from "../campaigns/hydrateCampaignVars";
import { resolveCampaignVote } from "../campaigns/vote";
import { buildLinearCampaignFromTemplate, generateLiteOverviewContent } from "../campaigns/linear";
import { postSeedingChannelNotification } from "../campaigns/slack";
import { config } from "../config";
import { buildDriveCampaignFolders } from "../campaigns/googleDrive";
import { runCampaignSeeding } from "../campaigns/seeding/runCampaignSeeding";

describe("campaign-activate job", () => {
  it("registers the job type with a submit()", () => {
    expect(CAMPAIGN_ACTIVATE_TYPE).toBe("campaign-activate");
    expect(getRegistration(CAMPAIGN_ACTIVATE_TYPE)).toBeDefined();
    expect(typeof campaignActivateJob.submit).toBe("function");
  });

  it("runCampaignActivate fetches the row, builds the Lite Linear campaign, and writes the project URL back", async () => {
    const out = await runCampaignActivate("rec1");

    expect(getAirtableClient).toHaveBeenCalled();
    expect(getRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1" }
    );
    expect(hydrateCampaignVars).toHaveBeenCalledWith(
      { airtable: { __fakeAirtable: true } },
      { id: "rec1", fields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] } }
    );
    expect(resolveCampaignVote).toHaveBeenCalledWith(
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" })
    );
    expect(getLinearClient).toHaveBeenCalled();
    expect(buildLinearCampaignFromTemplate).toHaveBeenCalledWith(
      { __fakeLinear: true },
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
      null,
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { "Linear Project URL": "https://linear.app/proj1" } }
    );
    expect(out).toEqual({
      recordId: "rec1",
      mode: "full",
      fields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
    });
  });

  it("generates the Lite overview content off the resolved vote's ids before building the Linear project, and threads its result through", async () => {
    (generateLiteOverviewContent as jest.Mock).mockClear();
    (generateLiteOverviewContent as jest.Mock).mockResolvedValueOnce({
      why_this_campaign: "Because it matters.",
      lite_campaign_goal: "Get visible public demand.",
      editorial_guardrails: [],
      debate_spine: "",
      proof_threshold: [],
    });

    await runCampaignActivate("rec1");

    expect(generateLiteOverviewContent).toHaveBeenCalledWith({
      podcastId: "pod1",
      profileId: "guest1",
      campaignFields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
    });
    expect(buildLinearCampaignFromTemplate).toHaveBeenCalledWith(
      { __fakeLinear: true },
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
      expect.objectContaining({ why_this_campaign: "Because it matters." }),
    );
  });

  it("runCampaignActivate builds the Drive campaign folders and writes the folder URL back", async () => {
    await runCampaignActivate("rec1");

    expect(getDriveDeps).toHaveBeenCalled();
    expect(buildDriveCampaignFolders).toHaveBeenCalledWith(
      { __fakeDrive: true },
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" })
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { "Google Drive URL": "https://drive.google.com/drive/folders/drive1" } }
    );
  });

  it("runCampaignSeeding runs with the resolved vote's ids and posts the shared #page-seeding notification", async () => {
    await runCampaignActivate("rec1");

    expect(runCampaignSeeding).toHaveBeenCalledWith({
      podcastId: "pod1",
      xHandle: "@adalovelace",
      profileId: "guest1",
      attributionId: "dlogos-profile-1",
      isNewNomination: true,
      // Raw Airtable fields now flow through; the block is composed per section
      // inside hydrateVariables (campaignContext.FIELDS_BY_PROMPT).
      campaignFields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
    });
  });

  it("calls runCampaignSeeding with an empty xHandle for an X-less guest (all pages still seed, keyed on profileId)", async () => {
    (resolveCampaignVote as jest.Mock).mockResolvedValueOnce({
      podcastId: "pod1",
      podcastSlug: "the-analytical-show",
      guestProfileId: "guest1",
      guestSlug: "ada-lovelace",
      guestXHandle: null,
      signatureId: "sig1",
      isNewSignature: true,
    });
    (runCampaignSeeding as jest.Mock).mockClear();

    await runCampaignActivate("rec1");

    expect(runCampaignSeeding).toHaveBeenCalledWith({
      podcastId: "pod1",
      xHandle: "",
      profileId: "guest1",
      attributionId: "dlogos-profile-1",
      isNewNomination: true,
      campaignFields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
    });
  });

  it("writes the seeding status back onto NOMINATIONS/PODCASTS/CONTACTS", async () => {
    (updateRecord as jest.Mock).mockClear();

    await runCampaignActivate("rec1");

    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: "NOMINATIONS", recordId: "rec1", fields: { "Page Seeding Status": true } }
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: "PODCASTS", recordId: "recPodcast1", fields: { "Page Seeded": true } }
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: "CONTACTS", recordId: "recGuest1", fields: { "Page Seeding Status": true } }
    );
    // The guest's real page URL is a separate vote-fact PATCH (writeGuestPageUrlToAirtable),
    // not merged into the seeding-status write above.
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: "CONTACTS", recordId: "recGuest1", fields: { "dLogos URL": "https://dlogos.xyz/guest1" } }
    );
  });

  describe("#seeding channel notification", () => {
    const originalSeedingChannelId = config.slackSeedingChannelId;
    afterEach(() => {
      config.slackSeedingChannelId = originalSeedingChannelId;
    });

    it("is skipped when no seeding channel is configured (default)", async () => {
      config.slackSeedingChannelId = null;
      (postSeedingChannelNotification as jest.Mock).mockClear();

      await runCampaignActivate("rec1");

      expect(postSeedingChannelNotification).not.toHaveBeenCalled();
    });

    it("posts to the configured #page-seeding channel with no campaign-channel link (Lite has no dedicated channel)", async () => {
      config.slackSeedingChannelId = "C-SEEDING";
      (postSeedingChannelNotification as jest.Mock).mockClear();

      await runCampaignActivate("rec1");

      expect(postSeedingChannelNotification).toHaveBeenCalledWith(
        { __fakeSlack: true },
        expect.objectContaining({
          channelId: "C-SEEDING",
          vars: expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
          campaignChannelUrl: undefined,
          report: expect.objectContaining({ disabled: false }),
        })
      );
    });

    it("mentions the default roster, and lets config override it (empty list = nobody)", async () => {
      config.slackSeedingChannelId = "C-SEEDING";
      const originalMentions = config.slackSeedingMentionUserIds;
      try {
        for (const [configured, expected] of [
          [null, ["U_DEFAULT_MENTION"]],
          [["U_OVERRIDE"], ["U_OVERRIDE"]],
          [[], []],
        ] as [string[] | null, string[]][]) {
          config.slackSeedingMentionUserIds = configured;
          (postSeedingChannelNotification as jest.Mock).mockClear();
          await runCampaignActivate("rec1");
          expect(postSeedingChannelNotification).toHaveBeenCalledWith(
            { __fakeSlack: true },
            expect.objectContaining({ mentionUserIds: expected }),
          );
        }
      } finally {
        config.slackSeedingMentionUserIds = originalMentions;
      }
    });

    it("does not fail the activation when the notification itself throws", async () => {
      config.slackSeedingChannelId = "C-SEEDING";
      (postSeedingChannelNotification as jest.Mock).mockRejectedValueOnce(new Error("slack down"));

      await expect(runCampaignActivate("rec1")).resolves.toEqual(
        expect.objectContaining({ recordId: "rec1", mode: "full" }),
      );
    });
  });

  it("still attempts Drive even when Linear's client fails closed synchronously", async () => {
    // getLinearClient throwing synchronously (e.g. missing LINEAR_API_KEY) must not
    // prevent the Drive leg — declared after Linear in source order — from ever being
    // started. Before the async-IIFE fix, this throw would abort runCampaignActivate
    // before the drivePromise line ran at all.
    (getLinearClient as jest.Mock).mockImplementationOnce(() => {
      throw new Error("Linear not configured: set LINEAR_API_KEY");
    });

    await expect(runCampaignActivate("rec1")).rejects.toThrow("Linear not configured");

    expect(buildDriveCampaignFolders).toHaveBeenCalled();
  });

  it("lets Drive finish its own work when the Linear leg fails (Promise.allSettled, not Promise.all)", async () => {
    (getLinearClient as jest.Mock).mockImplementationOnce(() => {
      throw new Error("Linear not configured: set LINEAR_API_KEY");
    });
    (updateRecord as jest.Mock).mockClear();

    await expect(runCampaignActivate("rec1")).rejects.toThrow("linear: Linear not configured");

    // Drive's own write-back landed despite Linear failing.
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { "Google Drive URL": "https://drive.google.com/drive/folders/drive1" } }
    );
  });

  describe("Drive folder as a Linear project resource", () => {
    it("attaches the drive folder url to the linear project once both resolve", async () => {
      await runCampaignActivate("rec1");

      expect(createProjectResource).toHaveBeenCalledWith(
        { __fakeLinear: true },
        {
          projectId: "proj1",
          url: "https://drive.google.com/drive/folders/drive1",
          label: "Campaign Drive Folder",
        }
      );
    });

    it("skips attaching a resource when Drive failed (nothing to link)", async () => {
      (getDriveDeps as jest.Mock).mockImplementationOnce(() => {
        throw new Error("Google Drive not configured");
      });
      (createProjectResource as jest.Mock).mockClear();

      await expect(runCampaignActivate("rec1")).rejects.toThrow();

      expect(createProjectResource).not.toHaveBeenCalled();
    });

    it("never throws from a resource-attach failure — activation still completes", async () => {
      (createProjectResource as jest.Mock).mockRejectedValueOnce(new Error("Linear rate limited"));

      await expect(runCampaignActivate("rec1")).resolves.toEqual({
        recordId: "rec1",
        mode: "full",
        fields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
      });
    });
  });

  describe("Lifecycle status write-back", () => {
    it("writes Live when every leg succeeds and every seeding section succeeded", async () => {
      await runCampaignActivate("rec1");

      expect(updateRecord).toHaveBeenCalledWith(
        { __fakeAirtable: true },
        { table: expect.any(String), recordId: "rec1", fields: { Lifecycle: "Live" } }
      );
    });

    it("writes Live with Issues when a leg rejects", async () => {
      (getDriveDeps as jest.Mock).mockImplementationOnce(() => {
        throw new Error("Google Drive not configured");
      });

      await expect(runCampaignActivate("rec1")).rejects.toThrow();

      expect(updateRecord).toHaveBeenCalledWith(
        { __fakeAirtable: true },
        { table: expect.any(String), recordId: "rec1", fields: { Lifecycle: "Live with Issues" } }
      );
    });

    it("writes Live with Issues when the seeding leg resolves but a section inside it failed (not a leg-level rejection)", async () => {
      (runCampaignSeeding as jest.Mock).mockResolvedValueOnce({
        disabled: false,
        pages: [
          { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
          { page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "LLM boom" }] },
          { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
        ],
      });

      const out = await runCampaignActivate("rec1"); // does NOT throw — seeding leg itself resolved

      expect(out).toEqual({ recordId: "rec1", mode: "full", fields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] } });
      expect(updateRecord).toHaveBeenCalledWith(
        { __fakeAirtable: true },
        { table: expect.any(String), recordId: "rec1", fields: { Lifecycle: "Live with Issues" } }
      );
    });

    it("never throws from a Lifecycle write failure — activation still completes", async () => {
      const original = (updateRecord as jest.Mock).getMockImplementation();
      (updateRecord as jest.Mock).mockImplementation((_deps, args) => {
        if ("Lifecycle" in (args.fields ?? {})) return Promise.reject(new Error("Airtable rate limited"));
        return Promise.resolve({ id: "rec1", fields: {} });
      });

      try {
        await expect(runCampaignActivate("rec1")).resolves.toEqual({
          recordId: "rec1",
          mode: "full",
          fields: { Guests: ["recGuest1"], Podcast: ["recPodcast1"] },
        });
      } finally {
        (updateRecord as jest.Mock).mockImplementation(original);
      }
    });
  });

  it("fails the whole activation before starting Linear/Drive when the vote can't be resolved", async () => {
    // Unlike a mid-flight leg failure (the test above), the vote resolution is a HARD
    // GATE that runs BEFORE the parallel legs — a podcast/guest dLogos can't resolve
    // must never spin up a Linear project or Drive folder for it. Snapshot call counts
    // first (this suite's earlier tests already called these mocks) and assert no NEW
    // calls happened, rather than asserting zero calls outright.
    const before = {
      linear: (buildLinearCampaignFromTemplate as jest.Mock).mock.calls.length,
      drive: (buildDriveCampaignFolders as jest.Mock).mock.calls.length,
    };
    (resolveCampaignVote as jest.Mock).mockRejectedValueOnce(
      new Error('campaign vote: no dLogos podcast match for "The Analytical Show"')
    );

    await expect(runCampaignActivate("rec1")).rejects.toThrow("no dLogos podcast match");

    expect((buildLinearCampaignFromTemplate as jest.Mock).mock.calls.length).toBe(before.linear);
    expect((buildDriveCampaignFolders as jest.Mock).mock.calls.length).toBe(before.drive);
  });
});

// One Airtable trigger, three amounts of work. These pin the boundaries — what each mode
// must do AND what it must not touch, since the whole risk of a mode flag is a leg firing
// in a mode that was supposed to skip it (Linear/Drive objects are not idempotent).
describe("activation modes", () => {
  const originalSeedingChannelId = config.slackSeedingChannelId;

  // Snapshot-and-compare rather than clearAllMocks: several mocks here are configured at
  // module scope (jest.mock factories), and clearing them wholesale would strip the
  // implementations the earlier tests rely on.
  function callCounts() {
    return {
      linear: (buildLinearCampaignFromTemplate as jest.Mock).mock.calls.length,
      drive: (buildDriveCampaignFolders as jest.Mock).mock.calls.length,
      seeding: (runCampaignSeeding as jest.Mock).mock.calls.length,
      sharedNotify: (postSeedingChannelNotification as jest.Mock).mock.calls.length,
      driveResource: (createProjectResource as jest.Mock).mock.calls.length,
      airtableWrites: (updateRecord as jest.Mock).mock.calls.length,
    };
  }

  afterEach(() => {
    config.slackSeedingChannelId = originalSeedingChannelId;
  });

  it("defaults to full mode when no mode is passed — the pre-mode behaviour", async () => {
    const before = callCounts();
    const out = await runCampaignActivate("rec1");
    const after = callCounts();

    expect(out.mode).toBe("full");
    expect(after.linear).toBe(before.linear + 1);
    expect(after.drive).toBe(before.drive + 1);
    expect(after.seeding).toBe(before.seeding + 1);
  });

  describe("vote", () => {
    it("resolves the vote and stops — no seeding, no integrations, no notification", async () => {
      config.slackSeedingChannelId = "C-SEEDING";
      const before = callCounts();
      const out = await runCampaignActivate("rec1", "vote");
      const after = callCounts();

      expect(out).toEqual(expect.objectContaining({ recordId: "rec1", mode: "vote" }));
      expect(resolveCampaignVote).toHaveBeenCalled();
      for (const key of ["seeding", "linear", "drive", "sharedNotify", "driveResource"] as const) {
        expect({ [key]: after[key] }).toEqual({ [key]: before[key] });
      }
    });

    // The guest's dLogos URL and the nomination's own dLogos URL + Campaign Tier are the
    // Airtable writes a vote-only run makes: they're vote facts (the profile and the real
    // nomination page both exist now, and every activated campaign starts "Lite"), not
    // seeding facts. Lifecycle is NOT written — a vote-only row has no Linear project or
    // Drive folder, so "Live" would be a lie.
    it("writes the guest's dLogos URL to CONTACTS and the nomination's dLogos URL + Campaign Tier (Lite) to NOMINATIONS, but never Lifecycle or Linear Project URL", async () => {
      (updateRecord as jest.Mock).mockClear();
      await runCampaignActivate("rec1", "vote");

      const writes = (updateRecord as jest.Mock).mock.calls.map((c) => c[1]);
      expect(writes).toEqual([
        expect.objectContaining({
          table: "CONTACTS",
          recordId: "recGuest1",
          fields: { "dLogos URL": "https://dlogos.xyz/guest1" },
        }),
        expect.objectContaining({
          table: "NOMINATIONS",
          recordId: "rec1",
          fields: { "dLogos URL": "https://dlogos.xyz/nom1", "Campaign Tier": "Lite" },
        }),
      ]);
      const fieldNames = writes.flatMap((w) => Object.keys((w as { fields: object }).fields));
      expect(fieldNames).not.toContain("Lifecycle");
      expect(fieldNames).not.toContain("Linear Project URL");
    });
  });

  describe("vote-and-seed", () => {
    it("seeds and notifies the shared channel, but starts neither Linear nor Drive", async () => {
      config.slackSeedingChannelId = "C-SEEDING";
      const before = callCounts();
      const out = await runCampaignActivate("rec1", "vote-and-seed");
      const after = callCounts();

      expect(out.mode).toBe("vote-and-seed");
      expect(after.seeding).toBe(before.seeding + 1);
      expect(after.sharedNotify).toBe(before.sharedNotify + 1);
      for (const key of ["linear", "drive", "driveResource"] as const) {
        expect({ [key]: after[key] }).toEqual({ [key]: before[key] });
      }
    });

    it("carries the same notification whether the run is vote-and-seed or full — no campaign-channel link either way", async () => {
      config.slackSeedingChannelId = "C-SEEDING";
      (postSeedingChannelNotification as jest.Mock).mockClear();

      await runCampaignActivate("rec1", "vote-and-seed");

      const [, input] = (postSeedingChannelNotification as jest.Mock).mock.calls[0];
      expect(input.channelId).toBe("C-SEEDING");
      expect(input.campaignChannelUrl).toBeUndefined();
      expect(input.report).toEqual(expect.objectContaining({ disabled: false }));
      expect(input.vars).toEqual(
        expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
      );
      expect(input.mentionUserIds).toEqual(["U_DEFAULT_MENTION"]);
    });

    it("still ticks the Airtable Page Seeded checkboxes, but never writes Lifecycle", async () => {
      (updateRecord as jest.Mock).mockClear();
      await runCampaignActivate("rec1", "vote-and-seed");

      const writes = (updateRecord as jest.Mock).mock.calls.map((c) => c[1] as { fields: Record<string, unknown> });
      const fieldNames = writes.flatMap((w) => Object.keys(w.fields));
      expect(fieldNames).toContain("Page Seeding Status");
      expect(fieldNames).toContain("Page Seeded");
      expect(fieldNames).toContain("dLogos URL");
      expect(fieldNames).toContain("Campaign Tier");
      expect(fieldNames).not.toContain("Lifecycle");
    });

    // A skipped leg is not a failed leg: with Linear/Drive excluded from the tally, a
    // clean seed must not throw just because they didn't run.
    it("succeeds without treating the two skipped legs as failures", async () => {
      await expect(runCampaignActivate("rec1", "vote-and-seed")).resolves.toEqual(
        expect.objectContaining({ mode: "vote-and-seed" }),
      );
    });

    it("still fails the run when the seeding leg itself rejects", async () => {
      (runCampaignSeeding as jest.Mock).mockRejectedValueOnce(new Error("seeding exploded"));
      await expect(runCampaignActivate("rec1", "vote-and-seed")).rejects.toThrow("seeding exploded");
    });
  });
});
