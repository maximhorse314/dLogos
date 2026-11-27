/**
 * One-off, real-Slack-workspace smoke test for the campaign channel builder — creates
 * one real channel + canvas + invites (team roster + PostHog's Slack app, mirroring
 * runCampaignActivate's invite list) + welcome post. Isolated from Airtable/Linear/the
 * PostHog dashboard (fixture CampaignVars, no DB/API reads) so the Slack leg can be
 * verified without also creating a real Linear project.
 *
 * Run:
 *   SLACK_BOT_TOKEN=xoxb-… SLACK_CAMPAIGN_TEAM_IDS=U0123,U0456 \
 *     npx tsx src/scripts/smoke-test-slack-campaign.ts
 */
import { getSlackClient } from "../services/slack";
import { buildSlackCampaignChannel } from "../campaigns/slack";
import { POSTHOG_SLACK_BOT_USER_ID } from "../campaigns/posthog/ids";
import { config } from "../config";
import type { CampaignVars } from "../campaigns/types";

const FIXTURE_VARS: CampaignVars = {
  campaignName: "SMOKE TEST x Ops Runner",
  guestName: "Smoke Test",
  hostPodcastName: "Ops Runner",
  campaignType: "Internal Test",
  campaignLaunchDate: new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }),
};

async function main() {
  const deps = getSlackClient();
  const inviteUserIds = [...config.slackCampaignTeamIds, POSTHOG_SLACK_BOT_USER_ID];
  const out = await buildSlackCampaignChannel(deps, FIXTURE_VARS, {
    inviteUserIds,
    links: { "Smoke test": "this channel was created by smoke-test-slack-campaign.ts" },
  });
  console.log("Created channel:", out.channel);
  console.log("Created canvas:", out.canvas);
  console.log(`Invited: ${inviteUserIds.join(", ")}`);
}

main().catch((err) => {
  console.error("smoke test failed:", err);
  process.exit(1);
});
