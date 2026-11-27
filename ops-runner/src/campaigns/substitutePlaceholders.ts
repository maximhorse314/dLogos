import type { CampaignVars } from "./types";

// Bracket token -> CampaignVars key, exactly matching the placeholder spelling used in
// the Linear "Simple Campaign Template 2" project overview + its issue bodies.
const PLACEHOLDER_KEYS: Record<string, keyof CampaignVars> = {
  "[Campaign Name]": "campaignName",
  "[Guest Name]": "guestName",
  "[Host / Podcast Name]": "hostPodcastName",
  "[Campaign Type]": "campaignType",
  "[Nomination Page URL]": "nominationPageUrl",
  "[Campaign CTA]": "campaignCta",
  "[Primary Angle]": "primaryAngle",
  "[Why Now Trigger]": "whyNowTrigger",
  "[Community / Niche]": "communityNiche",
  "[Campaign Launch Date]": "campaignLaunchDate",
  "[Campaign Priority]": "campaignPriority",
  "[Decay Rate]": "decayRate",
  "[Seeding Readiness]": "seedingReadiness",
  "[Slack Channel Name]": "slackChannelName",
  "[Slack Channel URL]": "slackChannelUrl",
};

/**
 * Replace every known `[Bracket Token]` in `text` with its value from `vars`. A token
 * with no value (undefined/empty) is left as the literal placeholder — never silently
 * blanked — so a gap in the source data stays visible to whoever reads the issue.
 */
export function substitutePlaceholders(text: string, vars: CampaignVars): string {
  let out = text;
  for (const [token, key] of Object.entries(PLACEHOLDER_KEYS)) {
    const value = vars[key];
    if (!value) continue;
    out = out.split(token).join(value);
  }
  return out;
}
