import { buildLiteOverviewContent, prependSlackConnectBanner } from "../campaigns/linear/template";
import type { CampaignVars } from "../campaigns/types";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
  campaignType: "1",
  nominationPageUrl: "https://dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
};

const START = new Date("2026-08-10T00:00:00Z");

describe("buildLiteOverviewContent", () => {
  it("renders the fallback AI sections and the deterministic sections when overview is null", () => {
    const out = buildLiteOverviewContent(VARS, { overview: null, startDate: START });

    expect(out).toContain("## Why this campaign");
    expect(out).toContain("_Generation unavailable — fill in manually._");
    expect(out).toContain("## Lite campaign goal");
    expect(out).toContain("## Campaign details");
    expect(out).toContain("## Operating model");
    expect(out).toContain("## Promotion gate");
    expect(out).toContain("## Source of truth");
    expect(out).toContain("## Operating rule");
    // Placeholders substituted (the promotion-gate boilerplate names the host/podcast).
    expect(out).toContain("The Analytical Show's host/show team is onboard");
    expect(out).toContain(VARS.nominationPageUrl as string);
    expect(out).not.toContain("[Host / Podcast Name]");
    expect(out).not.toContain("[Nomination Page URL]");
    // No situational sections when there's nothing to say.
    expect(out).not.toContain("## Editorial guardrails");
    expect(out).not.toContain("## Debate / conversation spine");
    expect(out).not.toContain("## Proof threshold");
    // No Slack-connect banner — Lite has no channel at all.
    expect(out).not.toContain("ACTION REQUIRED");
  });

  it("renders the generated why/goal text when overview is provided", () => {
    const out = buildLiteOverviewContent(VARS, {
      overview: {
        why_this_campaign: "Because it matters right now.",
        lite_campaign_goal: "Get visible public demand.",
        editorial_guardrails: [],
        debate_spine: "",
        proof_threshold: [],
      },
      startDate: START,
    });

    expect(out).toContain("Because it matters right now.");
    expect(out).toContain("Get visible public demand.");
  });

  it("renders situational sections only when they're present", () => {
    const out = buildLiteOverviewContent(VARS, {
      overview: {
        why_this_campaign: "Why.",
        lite_campaign_goal: "Goal.",
        editorial_guardrails: ["Do not declare a verdict."],
        debate_spine: "Core proposition: X vs Y.",
        proof_threshold: ["6+ audience questions", "1 credible show-side bridge"],
      },
      startDate: START,
    });

    expect(out).toContain("## Editorial guardrails");
    expect(out).toContain("Do not declare a verdict.");
    expect(out).toContain("## Debate / conversation spine");
    expect(out).toContain("Core proposition: X vs Y.");
    expect(out).toContain("## Proof threshold before direct show-side handoff");
    expect(out).toContain("6+ audience questions");
  });

  it("computes Lite timing lines from the tier registry's due-date offsets", () => {
    const out = buildLiteOverviewContent(VARS, { overview: null, startDate: START });

    expect(out).toContain("## Lite timing");
    expect(out).toMatch(/\*\*L0:\*\* August 10, 2026/);
    expect(out).toMatch(/\*\*L\+1:\*\* August 11, 2026/);
    expect(out).toMatch(/\*\*L\+5:\*\* August 15, 2026/);
  });
});

describe("prependSlackConnectBanner", () => {
  it("prepends the ACTION REQUIRED notice ahead of the existing content, verbatim", () => {
    const existing = "## Why this campaign\n\nBecause it matters.\n\n## Campaign details\n...";
    const out = prependSlackConnectBanner(existing, { name: "ada-lovelace-x-show", url: "https://slack.com/app_redirect?channel=C1" });

    expect(out).toContain("ACTION REQUIRED");
    expect(out).toContain("#ada-lovelace-x-show");
    expect(out).toContain("https://slack.com/app_redirect?channel=C1");
    // The original content is untouched, not regenerated.
    expect(out).toContain(existing);
    expect(out.indexOf("ACTION REQUIRED")).toBeLessThan(out.indexOf("Why this campaign"));
  });
});
