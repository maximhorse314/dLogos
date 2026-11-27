jest.mock("../services/airtable", () => ({
  getAirtableClient: jest.fn(() => ({ __fakeAirtable: true })),
  getRecord: jest.fn(async () => ({
    id: "rec1",
    fields: {
      "Linear Project URL": "https://linear.app/dlogos/project/lite-campaign-ada-abc123",
      "Google Drive URL": "https://drive.google.com/drive/folders/drive1",
    },
  })),
  updateRecord: jest.fn(async () => ({ id: "rec1", fields: {} })),
}));

jest.mock("../services/linear", () => ({
  getLinearClient: jest.fn(() => ({ __fakeLinear: true })),
  enrichProject: jest.fn(async () => ({ id: "proj1", name: "x", url: "https://linear.app/proj1" })),
  createProjectResource: jest.fn(async () => ({ id: "link1" })),
}));

jest.mock("../services/slack", () => ({
  getSlackClient: jest.fn(() => ({ __fakeSlack: true })),
  listWorkspaceMemberIds: jest.fn(async () => ["U_MEMBER1", "U_MEMBER2"]),
}));

jest.mock("../services/posthog", () => ({
  getPosthogClient: jest.fn(() => ({ __fakePosthog: true })),
  createSubscription: jest.fn(async () => ({ id: 95328, nextDeliveryDate: "2026-08-11T16:00:00Z" })),
}));

jest.mock("../campaigns/hydrateCampaignVars", () => ({
  hydrateCampaignVars: jest.fn(async () => ({
    campaignName: "Ada Lovelace x The Analytical Show",
    guestName: "Ada Lovelace",
    hostPodcastName: "The Analytical Show",
    nominationPageUrl: "https://dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
    podcastPageUrl: "https://dlogos.xyz/podcasts/analytical-show",
    guestPageUrl: "https://dlogos.xyz/ada-lovelace",
    airtableRecordUrl: "https://airtable.com/appX/tblY/rec1",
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
    isNewSignature: false,
  })),
}));

jest.mock("@/services/seeding", () => ({
  platformProfileId: jest.fn(async () => "dlogos-profile-1"),
}));

jest.mock("../campaigns/seeding/runCampaignSeeding", () => ({
  runCampaignSeeding: jest.fn(async () => ({
    disabled: false,
    pages: [
      { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
      { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "already_seeded" }] },
      { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
    ],
  })),
}));

jest.mock("../campaigns/seeding/writeSeedingStatusToAirtable", () => ({
  writeSeedingStatusToAirtable: jest.fn(async () => undefined),
}));

jest.mock("../campaigns/linear", () => ({
  promoteLinearCampaignToSimple: jest.fn(async () => ({
    project: { id: "proj1", name: "LITE CAMPAIGN: X", url: "https://linear.app/proj1", content: "## Why this campaign\n\nBecause.", milestones: [] },
    simpleMilestone: { id: "milestoneSimple1", name: "Tier 2 - Simple Campaign" },
    issues: { campaignDirection: { id: "issue1", identifier: "GRO-1", url: "https://linear.app/issue1", title: "x" } },
  })),
  prependSlackConnectBanner: jest.fn((content: string) => `BANNER\n\n${content}`),
}));

jest.mock("../campaigns/slack", () => ({
  buildSlackCampaignChannel: jest.fn(async () => ({
    channel: { id: "C1", name: "ada-lovelace-x-the-analytical-show" },
    canvas: { canvasId: "F1" },
  })),
  updateCampaignChannelCanvas: jest.fn(async () => undefined),
  postCampaignPageUrls: jest.fn(async () => ({ ts: "urls-ts" })),
  postCampaignSeedingReport: jest.fn(async () => ({ status: { ts: "status-ts" }, detail: null })),
}));

jest.mock("../campaigns/posthog", () => ({
  buildPostHogCampaignFromTemplate: jest.fn(async () => ({
    dashboard: { id: 42, name: "SIMPLE CAMPAIGN: Ada Lovelace x The Analytical Show" },
    insights: {
      activeShapers: { id: 1, shortId: "a", name: "Active Shapers" },
      totalVotes: { id: 2, shortId: "b", name: "Total Votes" },
    },
  })),
  buildPostHogDashboardUrl: jest.fn((id: number) => `https://us.posthog.com/project/999/dashboard/${id}`),
}));

import { runCampaignPromote, campaignPromoteJob, CAMPAIGN_PROMOTE_TYPE } from "../queue/jobs/campaignPromote";
import { getRegistration } from "../queue/registry";
import { getAirtableClient, getRecord, updateRecord } from "../services/airtable";
import { getLinearClient, enrichProject, createProjectResource } from "../services/linear";
import { getSlackClient } from "../services/slack";
import { getPosthogClient, createSubscription } from "../services/posthog";
import { hydrateCampaignVars } from "../campaigns/hydrateCampaignVars";
import { resolveCampaignVote } from "../campaigns/vote";
import { promoteLinearCampaignToSimple, prependSlackConnectBanner } from "../campaigns/linear";
import { buildSlackCampaignChannel, updateCampaignChannelCanvas, postCampaignPageUrls, postCampaignSeedingReport } from "../campaigns/slack";
import { buildPostHogCampaignFromTemplate } from "../campaigns/posthog";
import { runCampaignSeeding } from "../campaigns/seeding/runCampaignSeeding";
import { writeSeedingStatusToAirtable } from "../campaigns/seeding/writeSeedingStatusToAirtable";

describe("campaign-promote job", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getRecord as jest.Mock).mockResolvedValue({
      id: "rec1",
      fields: {
        "Linear Project URL": "https://linear.app/dlogos/project/lite-campaign-ada-abc123",
        "Google Drive URL": "https://drive.google.com/drive/folders/drive1",
      },
    });
    (promoteLinearCampaignToSimple as jest.Mock).mockResolvedValue({
      project: { id: "proj1", name: "LITE CAMPAIGN: X", url: "https://linear.app/proj1", content: "## Why this campaign\n\nBecause.", milestones: [] },
      simpleMilestone: { id: "milestoneSimple1", name: "Tier 2 - Simple Campaign" },
      issues: { campaignDirection: { id: "issue1", identifier: "GRO-1", url: "https://linear.app/issue1", title: "x" } },
    });
    (runCampaignSeeding as jest.Mock).mockResolvedValue({
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
        { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "already_seeded" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
      ],
    });
  });

  it("registers the job type with a submit()", () => {
    expect(CAMPAIGN_PROMOTE_TYPE).toBe("campaign-promote");
    expect(getRegistration(CAMPAIGN_PROMOTE_TYPE)).toBeDefined();
    expect(typeof campaignPromoteJob.submit).toBe("function");
  });

  it("fails fast when the record has no Linear Project URL — it was never activated", async () => {
    (getRecord as jest.Mock).mockResolvedValueOnce({ id: "rec1", fields: {} });
    await expect(runCampaignPromote("rec1")).rejects.toThrow(/no "Linear Project URL"/);
    expect(promoteLinearCampaignToSimple).not.toHaveBeenCalled();
  });

  it("adds the Simple milestone's issues to the SAME project via the stored URL", async () => {
    await runCampaignPromote("rec1");

    expect(promoteLinearCampaignToSimple).toHaveBeenCalledWith(
      { __fakeLinear: true },
      "https://linear.app/dlogos/project/lite-campaign-ada-abc123",
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
    );
  });

  it("re-seeds (gap-fill) and writes the status back to Airtable", async () => {
    await runCampaignPromote("rec1");

    expect(runCampaignSeeding).toHaveBeenCalledWith({
      podcastId: "pod1",
      xHandle: "@adalovelace",
      profileId: "guest1",
      attributionId: "dlogos-profile-1",
      isNewNomination: false,
      campaignFields: expect.objectContaining({ "Linear Project URL": expect.any(String) }),
    });
    expect(writeSeedingStatusToAirtable).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { nominationRecordId: "rec1", guestRecordId: "recGuest1", podcastRecordId: "recPodcast1" },
      expect.objectContaining({ disabled: false }),
    );
  });

  it("creates the dedicated Slack channel with Drive/Linear/nomination/podcast/guest links already known", async () => {
    await runCampaignPromote("rec1");

    expect(getSlackClient).toHaveBeenCalled();
    expect(buildSlackCampaignChannel).toHaveBeenCalledWith(
      { __fakeSlack: true },
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
      expect.objectContaining({
        inviteUserIds: expect.arrayContaining(["U_MEMBER1", "U_MEMBER2"]),
        links: expect.objectContaining({
          Linear: "https://linear.app/proj1",
          "Google Drive": "https://drive.google.com/drive/folders/drive1",
          Podcast: "https://dlogos.xyz/podcasts/analytical-show",
          Nomination: "https://dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
          Guest: "https://dlogos.xyz/ada-lovelace",
        }),
      }),
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { "Slack Channel URL": "https://slack.com/app_redirect?channel=C1" } },
    );
  });

  it("creates the PostHog dashboard and writes its URL back", async () => {
    await runCampaignPromote("rec1");

    expect(buildPostHogCampaignFromTemplate).toHaveBeenCalledWith(
      { __fakePosthog: true },
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { "Posthog Dashboard URL": "https://us.posthog.com/project/999/dashboard/42" } },
    );
  });

  it("attaches the Slack channel and PostHog dashboard as project resources (Drive/pages were already attached at Lite time)", async () => {
    await runCampaignPromote("rec1");

    expect(createProjectResource).toHaveBeenCalledWith(
      { __fakeLinear: true },
      { projectId: "proj1", url: "https://slack.com/app_redirect?channel=C1", label: "Campaign Slack Channel" },
    );
    expect(createProjectResource).toHaveBeenCalledWith(
      { __fakeLinear: true },
      { projectId: "proj1", url: "https://us.posthog.com/project/999/dashboard/42", label: "Campaign PostHog Dashboard" },
    );
    expect(createProjectResource).toHaveBeenCalledTimes(2);
  });

  it("re-renders the overview by prepending the banner to the EXISTING content, never regenerating it", async () => {
    await runCampaignPromote("rec1");

    expect(prependSlackConnectBanner).toHaveBeenCalledWith(
      "## Why this campaign\n\nBecause.",
      { name: "ada-lovelace-x-the-analytical-show", url: "https://slack.com/app_redirect?channel=C1" },
    );
    expect(enrichProject).toHaveBeenCalledWith(
      { __fakeLinear: true },
      "proj1",
      { content: "BANNER\n\n## Why this campaign\n\nBecause." },
    );
  });

  it("updates the canvas, posts page-urls + the seeding report to the new dedicated channel, and subscribes PostHog", async () => {
    await runCampaignPromote("rec1");

    expect(updateCampaignChannelCanvas).toHaveBeenCalledWith(
      { __fakeSlack: true },
      "F1",
      expect.objectContaining({ campaignName: "Ada Lovelace x The Analytical Show" }),
      expect.objectContaining({ Linear: "https://linear.app/proj1", PostHog: "https://us.posthog.com/project/999/dashboard/42" }),
    );
    expect(postCampaignPageUrls).toHaveBeenCalledWith({ __fakeSlack: true }, "C1", expect.anything());
    // Same builder #page-seeding uses (Phase 3's shared postSeedingStatusAndDetail) —
    // just pointed at the new dedicated channel instead.
    expect(postCampaignSeedingReport).toHaveBeenCalledWith(
      { __fakeSlack: true },
      "C1",
      expect.anything(),
      expect.objectContaining({ disabled: false }),
    );
    expect(createSubscription).toHaveBeenCalledWith(
      { __fakePosthog: true },
      expect.objectContaining({ dashboardId: 42, slackChannelId: "C1" }),
    );
  });

  it("writes Campaign Tier: Simple and Lifecycle: Live when seeding fully succeeded", async () => {
    await runCampaignPromote("rec1");

    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { "Campaign Tier": "Simple" } },
    );
    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { Lifecycle: "Live" } },
    );
  });

  it("writes Lifecycle: Live with Issues when a seeding section failed", async () => {
    (runCampaignSeeding as jest.Mock).mockResolvedValueOnce({
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
        { page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "boom" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
      ],
    });

    await runCampaignPromote("rec1");

    expect(updateRecord).toHaveBeenCalledWith(
      { __fakeAirtable: true },
      { table: expect.any(String), recordId: "rec1", fields: { Lifecycle: "Live with Issues" } },
    );
  });

  it("re-resolves the vote (idempotent) rather than trusting stale stored values", async () => {
    await runCampaignPromote("rec1");
    expect(hydrateCampaignVars).toHaveBeenCalled();
    expect(resolveCampaignVote).toHaveBeenCalled();
  });
});
