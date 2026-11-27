import {
  postCampaignPageUrls,
  postCampaignSeedingReport,
  postSeedingChannelNotification,
  formatSeedingStatusLines,
  formatSeedingDetail,
} from "../campaigns/slack/seedingReport";
import type { SlackDeps } from "../services/slack";
import type { CampaignVars } from "../campaigns/types";
import type { CampaignSeedingReport } from "../campaigns/seeding/runCampaignSeeding";

function fakeSlack() {
  let tsCounter = 0;
  const postMessage: jest.Mock = jest.fn(() => Promise.resolve({ ts: `ts-${++tsCounter}` }));
  const web = { chat: { postMessage } };
  return { deps: { web } as unknown as SlackDeps, postMessage };
}

function vars(overrides: Partial<CampaignVars> = {}): CampaignVars {
  return { campaignName: "Guest x Podcast", guestName: "Guest", hostPodcastName: "Podcast", ...overrides };
}

describe("postCampaignPageUrls", () => {
  it("posts podcast, nomination, guest links in that order using Slack mrkdwn", async () => {
    const { deps, postMessage } = fakeSlack();
    await postCampaignPageUrls(deps, "C1", vars({
      podcastPageUrl: "https://dlogos.xyz/podcasts/the-show",
      nominationPageUrl: "https://dlogos.xyz/podcasts/the-show/guests/guest",
      guestPageUrl: "https://dlogos.xyz/guest",
    }));
    const text = postMessage.mock.calls[0][0].text;
    const podcastIdx = text.indexOf("<https://dlogos.xyz/podcasts/the-show|Podcast>");
    const nominationIdx = text.indexOf("<https://dlogos.xyz/podcasts/the-show/guests/guest|Nomination>");
    const guestIdx = text.indexOf("<https://dlogos.xyz/guest|Guest>");
    expect(podcastIdx).toBeGreaterThanOrEqual(0);
    expect(nominationIdx).toBeGreaterThan(podcastIdx);
    expect(guestIdx).toBeGreaterThan(nominationIdx);
  });

  it("shows a pending placeholder for a link that isn't resolved yet", async () => {
    const { deps, postMessage } = fakeSlack();
    await postCampaignPageUrls(deps, "C1", vars());
    expect(postMessage.mock.calls[0][0].text).toContain("Podcast: _pending…_");
  });
});

describe("postCampaignSeedingReport", () => {
  // Same disabled copy as postSeedingChannelNotification — both go through the same
  // shared postSeedingStatusAndDetail builder now, so this can't drift by destination.
  it("posts a single disabled notice and no thread when seeding was skipped", async () => {
    const { deps, postMessage } = fakeSlack();
    const report: CampaignSeedingReport = { disabled: true, pages: [] };
    const out = await postCampaignSeedingReport(deps, "C1", vars(), report);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage.mock.calls[0][0].text).toContain("admin management disabled");
    expect(out.detail).toBeNull();
  });

  it("marks a page green with N/M when every section is already_seeded or seeded", async () => {
    const { deps, postMessage } = fakeSlack();
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }, { sectionId: "categories", status: "seeded" }] },
        { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "already_seeded" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
      ],
    };
    await postCampaignSeedingReport(deps, "C1", vars(), report);
    const statusText = postMessage.mock.calls[0][0].text;
    expect(statusText).toContain("🟢 Podcast (2/2)");
    expect(statusText).toContain("🟢 Nomination (1/1)");
    expect(statusText).toContain("🟢 Guest (1/1)");
  });

  it("marks a page red when a section failed, and posts thread details only for touched sections", async () => {
    const { deps, postMessage } = fakeSlack();
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
        {
          page: "nomination",
          sections: [
            { sectionId: "why_this_matters", status: "already_seeded" },
            { sectionId: "catalysts", status: "failed", error: "LLM boom" },
            { sectionId: "updates", status: "seeded" },
          ],
        },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
      ],
    };
    const out = await postCampaignSeedingReport(deps, "C1", vars(), report);

    expect(postMessage.mock.calls[0][0].text).toContain("🔴 Nomination (2/3)");
    expect(postMessage).toHaveBeenCalledTimes(2);
    const detailCall = postMessage.mock.calls[1][0];
    expect(detailCall.thread_ts).toBe(out.status.ts);
    expect(detailCall.text).toContain("❌ catalysts: LLM boom");
    expect(detailCall.text).toContain("✅ updates");
    expect(detailCall.text).not.toContain("description"); // already_seeded, not touched
    expect(detailCall.text).not.toContain("why_this_matters"); // already_seeded, not touched
  });

  it("posts no thread reply when nothing was missing anywhere", async () => {
    const { deps, postMessage } = fakeSlack();
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
        { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "already_seeded" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
      ],
    };
    await postCampaignSeedingReport(deps, "C1", vars(), report);
    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  // The whole point of the destination refactor: postCampaignSeedingReport already
  // takes an arbitrary channelId, so re-seeding into a DIFFERENT dedicated channel
  // (e.g. the future Simple-tier channel, once a campaign is promoted) is just this
  // same call with a different id — no new function, no copy-pasted posting logic.
  it("posts to whatever channelId it's given — the same shape regardless of which dedicated channel", async () => {
    const { deps, postMessage } = fakeSlack();
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [{ page: "podcast", sections: [{ sectionId: "description", status: "failed", error: "boom" }] }],
    };
    await postCampaignSeedingReport(deps, "C-SIMPLE-TIER-CHANNEL", vars(), report);
    expect(postMessage.mock.calls[0][0].channel).toBe("C-SIMPLE-TIER-CHANNEL");
    expect(postMessage.mock.calls[0][0].text).toContain("*Seeding*");
  });

  it("hyperlinks the page names beside the dots, same as the shared channel", async () => {
    const { deps, postMessage } = fakeSlack();
    await postCampaignSeedingReport(
      deps,
      "C1",
      vars({
        podcastPageUrl: "https://dlogos.xyz/podcasts/the-show",
        nominationPageUrl: "https://dlogos.xyz/podcasts/the-show/guests/ada",
        guestPageUrl: "https://dlogos.xyz/ada",
      }),
      {
        disabled: false,
        pages: [
          { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
          { page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "boom" }] },
          { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "seeded" }] },
        ],
      },
    );

    const text = postMessage.mock.calls[0][0].text;
    expect(text).toContain("🟢 <https://dlogos.xyz/podcasts/the-show|Podcast> (1/1)");
    expect(text).toContain("🔴 <https://dlogos.xyz/podcasts/the-show/guests/ada|Nomination> (0/1)");
    expect(text).toContain("🟢 <https://dlogos.xyz/ada|Guest> (1/1)");
  });
});

describe("postSeedingChannelNotification", () => {
  it("names the campaign, links its channel, and includes the same status lines", async () => {
    const { deps, postMessage } = fakeSlack();
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
        { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "failed", error: "boom" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "already_seeded" }] },
      ],
    };
    await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars({ campaignName: "Ada Lovelace x The Deep Dive" }),
      report,
      campaignChannelUrl: "https://slack.com/app_redirect?channel=C1",
    });

    // 2 calls, not 1: the main message plus the thread reply this report earns (its
    // nomination section failed). See the thread-reply cases below.
    expect(postMessage).toHaveBeenCalledTimes(2);
    const call = postMessage.mock.calls[0][0];
    expect(call.channel).toBe("C-SEEDING");
    expect(call.text).toContain("Ada Lovelace x The Deep Dive");
    expect(call.text).toContain("<https://slack.com/app_redirect?channel=C1|campaign channel>");
    // No page urls on these vars, so the labels stay plain — the dots and counts are
    // what this case is pinning.
    expect(call.text).toContain("🟢 Podcast (1/1)");
    expect(call.text).toContain("🔴 Nomination (0/1)");
    expect(call.text).toContain("🟢 Guest (1/1)");
  });

  it("carries the disabled note through unchanged, with no thread reply", async () => {
    const { deps, postMessage } = fakeSlack();
    const out = await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars(),
      report: { disabled: true, pages: [] },
      campaignChannelUrl: "https://slack.com/app_redirect?channel=C1",
    });
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage.mock.calls[0][0].text).toContain("admin management disabled");
    expect(out.detail).toBeNull();
  });

  // The three asks that made this channel's message actionable: hyperlinked page names,
  // an @-mention that actually notifies, and the per-section reason in a thread. Before
  // these, a reader saw "🔴 Nomination (0/5)" with no way to reach the page or find out
  // why — the reason only existed in the per-campaign channel.
  it("hyperlinks each page name beside its dot using that page's real URL", async () => {
    const { deps, postMessage } = fakeSlack();
    await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars({
        podcastPageUrl: "https://dlogos.xyz/podcasts/the-show",
        nominationPageUrl: "https://dlogos.xyz/podcasts/the-show/guests/ada",
        guestPageUrl: "https://dlogos.xyz/ada",
      }),
      report: {
        disabled: false,
        pages: [
          { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
          { page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "boom" }] },
          { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "seeded" }] },
        ],
      },
    });

    const text = postMessage.mock.calls[0][0].text;
    expect(text).toContain("🟢 <https://dlogos.xyz/podcasts/the-show|Podcast> (1/1)");
    expect(text).toContain("🔴 <https://dlogos.xyz/podcasts/the-show/guests/ada|Nomination> (0/1)");
    // Report page id is `speaker`, display label is "Guest" — the url map is keyed by
    // the former, so getting that wrong silently drops the guest link.
    expect(text).toContain("🟢 <https://dlogos.xyz/ada|Guest> (1/1)");
  });

  it("falls back to a plain page name when that page's URL is unknown", async () => {
    const { deps, postMessage } = fakeSlack();
    await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars({ podcastPageUrl: "https://dlogos.xyz/podcasts/the-show" }),
      report: {
        disabled: false,
        pages: [
          { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
          { page: "nomination", sections: [{ sectionId: "catalysts", status: "seeded" }] },
        ],
      },
    });

    const text = postMessage.mock.calls[0][0].text;
    expect(text).toContain("🟢 <https://dlogos.xyz/podcasts/the-show|Podcast> (1/1)");
    expect(text).toContain("🟢 Nomination (1/1)");
    expect(text).not.toContain("Nomination>");
  });

  it("mentions the given user ids as real Slack mentions, after the campaign name", async () => {
    const { deps, postMessage } = fakeSlack();
    await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars({ campaignName: "Ada Lovelace x The Deep Dive" }),
      report: { disabled: false, pages: [{ page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] }] },
      campaignChannelUrl: "https://slack.com/app_redirect?channel=C1",
      mentionUserIds: ["U0BGW5Y79GX", "U0OTHER"],
    });

    const text: string = postMessage.mock.calls[0][0].text;
    // `<@id>` is the only form Slack notifies on — a literal "@sufyan" pings nobody.
    expect(text).toContain("<@U0BGW5Y79GX>");
    expect(text).toContain("<@U0OTHER>");
    expect(text.indexOf("Ada Lovelace x The Deep Dive")).toBeLessThan(text.indexOf("<@U0BGW5Y79GX>"));
  });

  it("mentions nobody when no ids are given (or the list is empty)", async () => {
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [{ page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] }],
    };
    for (const mentionUserIds of [undefined, []]) {
      const { deps, postMessage } = fakeSlack();
      await postSeedingChannelNotification(deps, { channelId: "C-SEEDING", vars: vars(), report, mentionUserIds });
      expect(postMessage.mock.calls[0][0].text).not.toContain("cc ");
    }
  });

  it("posts the per-section breakdown as a thread reply under the main message", async () => {
    const { deps, postMessage } = fakeSlack();
    const out = await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars(),
      report: {
        disabled: false,
        pages: [
          {
            page: "nomination",
            sections: [
              { sectionId: "catalysts", status: "failed", error: "Missing template variable: x_handle" },
              { sectionId: "embedded_media", status: "no_content" },
              { sectionId: "updates", status: "seeded" },
              { sectionId: "why_this_matters", status: "already_seeded" },
            ],
          },
        ],
      },
      campaignChannelUrl: "https://slack.com/app_redirect?channel=C1",
    });

    expect(postMessage).toHaveBeenCalledTimes(2);
    const detailCall = postMessage.mock.calls[1][0];
    expect(detailCall.channel).toBe("C-SEEDING");
    expect(detailCall.thread_ts).toBe(out.status.ts);
    expect(detailCall.text).toContain("❌ catalysts: Missing template variable: x_handle");
    expect(detailCall.text).toContain("⚠️ embedded_media");
    expect(detailCall.text).toContain("✅ updates");
    expect(detailCall.text).not.toContain("why_this_matters"); // already_seeded, not touched
    expect(out.detail).not.toBeNull();
  });

  it("posts no thread reply when every section already had data", async () => {
    const { deps, postMessage } = fakeSlack();
    const out = await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars(),
      report: {
        disabled: false,
        pages: [{ page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] }],
      },
    });
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(out.detail).toBeNull();
  });

  // vote-and-seed creates no campaign channel, so there is nothing to link to. The
  // notification must still be identical in every other respect.
  it("omits the campaign-channel link entirely when there is no campaign channel", async () => {
    const { deps, postMessage } = fakeSlack();
    await postSeedingChannelNotification(deps, {
      channelId: "C-SEEDING",
      vars: vars({ campaignName: "Ada Lovelace x The Deep Dive", podcastPageUrl: "https://dlogos.xyz/podcasts/x" }),
      report: {
        disabled: false,
        pages: [{ page: "podcast", sections: [{ sectionId: "description", status: "failed", error: "boom" }] }],
      },
      mentionUserIds: ["U0BGW5Y79GX"],
    });

    expect(postMessage).toHaveBeenCalledTimes(2); // main + thread, same as a full run
    const text: string = postMessage.mock.calls[0][0].text;
    expect(text).toContain("*Ada Lovelace x The Deep Dive*");
    expect(text).not.toContain("campaign channel");
    expect(text).not.toContain("_pending…_");
    expect(text).toContain("<@U0BGW5Y79GX>");
    expect(text).toContain("🔴 <https://dlogos.xyz/podcasts/x|Podcast> (0/1)");
  });
});

describe("formatSeedingDetail", () => {
  it("returns null for a disabled report and for one where nothing was touched", () => {
    expect(formatSeedingDetail({ disabled: true, pages: [] })).toBeNull();
    expect(
      formatSeedingDetail({
        disabled: false,
        pages: [{ page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] }],
      }),
    ).toBeNull();
  });

  it("groups touched sections under their page heading in podcast/nomination/guest order", () => {
    const detail = formatSeedingDetail({
      disabled: false,
      pages: [
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "seeded" }] },
        { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
        { page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "boom" }] },
      ],
    });
    expect(detail).not.toBeNull();
    const text = detail as string;
    expect(text.indexOf("*Podcast*")).toBeLessThan(text.indexOf("*Nomination*"));
    expect(text.indexOf("*Nomination*")).toBeLessThan(text.indexOf("*Guest*"));
  });

  // Both channels must show the same thing — the shared channel's copy is the only
  // place this detail exists for a vote-and-seed run.
  it("is the exact text both channels post", async () => {
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [{ page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "boom" }] }],
    };
    const campaign = fakeSlack();
    await postCampaignSeedingReport(campaign.deps, "C1", vars(), report);
    const shared = fakeSlack();
    await postSeedingChannelNotification(shared.deps, { channelId: "C-SEEDING", vars: vars(), report });

    expect(campaign.postMessage.mock.calls[1][0].text).toBe(formatSeedingDetail(report));
    expect(shared.postMessage.mock.calls[1][0].text).toBe(formatSeedingDetail(report));
  });
});

describe("formatSeedingStatusLines", () => {
  it("renders one green/red line per page, podcast/nomination/guest order, for the canvas", () => {
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "nomination", sections: [{ sectionId: "why_this_matters", status: "already_seeded" }, { sectionId: "catalysts", status: "failed", error: "x" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "seeded" }] },
        { page: "podcast", sections: [{ sectionId: "description", status: "already_seeded" }] },
      ],
    };
    const lines = formatSeedingStatusLines(report).split("\n");
    expect(lines).toEqual(["🟢 Podcast (1/1)", "🔴 Nomination (1/2)", "🟢 Guest (1/1)"]);
  });

  it("returns a short disabled note instead of per-page lines", () => {
    expect(formatSeedingStatusLines({ disabled: true, pages: [] })).toContain("admin management disabled");
  });

  // The canvas is document_content markdown, so mrkdwn `<url|label>` renders there as
  // inert text. Passing no url map must keep its output exactly as it was before the map
  // existed — this is the guard on that.
  it("emits no links at all when given no page urls (the canvas caller)", () => {
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
        { page: "nomination", sections: [{ sectionId: "catalysts", status: "failed", error: "x" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "seeded" }] },
      ],
    };
    expect(formatSeedingStatusLines(report)).toBe("🟢 Podcast (1/1)\n🔴 Nomination (0/1)\n🟢 Guest (1/1)");
    expect(formatSeedingStatusLines(report)).not.toContain("<");
  });

  it("links only the pages it was given a url for", () => {
    const report: CampaignSeedingReport = {
      disabled: false,
      pages: [
        { page: "podcast", sections: [{ sectionId: "description", status: "seeded" }] },
        { page: "speaker", sections: [{ sectionId: "speaker_bio", status: "seeded" }] },
      ],
    };
    expect(formatSeedingStatusLines(report, { podcast: "https://dlogos.xyz/p" })).toBe(
      "🟢 <https://dlogos.xyz/p|Podcast> (1/1)\n🟢 Guest (1/1)",
    );
  });
});

// Regression: an empty generation used to be reported as `seeded`, so a nomination
// whose page was blank still showed "🟢 Nomination (5/5)" and "✅ <section>" in
// Slack — and wrote Lifecycle "Live". `no_content` must read as NOT done.
describe("no_content sections are not reported as seeded", () => {
  function reportWith(status: "seeded" | "no_content"): CampaignSeedingReport {
    return {
      disabled: false,
      pages: [
        {
          page: "nomination",
          sections: [
            { sectionId: "why_this_matters", status: "seeded" },
            { sectionId: "embedded_media", status },
          ],
        },
      ],
    };
  }

  it("excludes no_content from the done count and shows a red dot", () => {
    expect(formatSeedingStatusLines(reportWith("seeded"))).toContain("🟢 Nomination (2/2)");
    const line = formatSeedingStatusLines(reportWith("no_content"));
    expect(line).toContain("🔴 Nomination (1/2)");
  });

  it("renders no_content with its own marker, not ✅", async () => {
    const { deps, postMessage } = fakeSlack();
    await postCampaignSeedingReport(deps, "C1", vars(), reportWith("no_content"));
    const texts = postMessage.mock.calls.map((c: unknown[]) => (c[0] as { text: string }).text).join("\n");
    expect(texts).toContain("⚠️ embedded_media");
    expect(texts).not.toContain("✅ embedded_media");
  });
});
