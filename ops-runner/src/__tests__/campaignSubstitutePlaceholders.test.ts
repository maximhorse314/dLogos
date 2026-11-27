import { substitutePlaceholders } from "../campaigns/substitutePlaceholders";
import type { CampaignVars } from "../campaigns/types";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
  campaignType: "1",
  nominationPageUrl: "https://lite.dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
  primaryAngle: "Why machines will one day compose music",
  whyNowTrigger: "Bicentennial of the Analytical Engine paper",
  communityNiche: "Tech history, Builders",
  campaignLaunchDate: "July 21, 2026",
  campaignPriority: "P1",
  decayRate: "Fast",
  seedingReadiness: "0/3 ⚠️ speaker lookup not built",
  slackChannelName: "ada-lovelace-x-the-analytical-show",
  slackChannelUrl: "https://slack.com/app_redirect?channel=C1",
};

describe("substitutePlaceholders", () => {
  it("replaces every known bracket token with its var value", () => {
    const out = substitutePlaceholders(
      "Guest: [Guest Name], Host: [Host / Podcast Name], Angle: [Primary Angle]",
      VARS
    );
    expect(out).toBe(
      "Guest: Ada Lovelace, Host: The Analytical Show, Angle: Why machines will one day compose music"
    );
  });

  it("replaces every occurrence of a repeated token", () => {
    const out = substitutePlaceholders("[Guest Name] x [Host / Podcast Name] — about [Guest Name]", VARS);
    expect(out).toBe("Ada Lovelace x The Analytical Show — about Ada Lovelace");
  });

  it("leaves a token with no value as the literal placeholder", () => {
    const out = substitutePlaceholders("CTA: [Campaign CTA]", VARS);
    expect(out).toBe("CTA: [Campaign CTA]");
  });

  it("leaves unrecognized bracket text untouched", () => {
    const out = substitutePlaceholders("Not a token: [Something Else]", VARS);
    expect(out).toBe("Not a token: [Something Else]");
  });

  it("substitutes the seeding readiness and Slack channel tokens", () => {
    const out = substitutePlaceholders(
      "Status: [Seeding Readiness] — #[Slack Channel Name] ([Slack Channel URL])",
      VARS
    );
    expect(out).toBe(
      "Status: 0/3 ⚠️ speaker lookup not built — #ada-lovelace-x-the-analytical-show (https://slack.com/app_redirect?channel=C1)"
    );
  });
});
