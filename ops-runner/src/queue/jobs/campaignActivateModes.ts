/**
 * How much of the campaign-activation pipeline one run performs. One Airtable trigger,
 * three amounts of work (see runCampaignActivate in ./campaignActivate.ts):
 *   vote          — resolve the podcast + guest (creating the guest profile when missing)
 *                   and cast the nomination vote. Nothing else.
 *   vote-and-seed — the above + AI seeding + the Airtable "Page Seeded" checkboxes + the
 *                   shared seeding-channel notification.
 *   full          — the above + Linear, Drive, the campaign Slack channel, PostHog, and the
 *                   Lifecycle write-back. The default when no mode is sent.
 *
 * Deliberately its OWN module, separate from the job: the HTTP route, the MCP tool and the
 * job all need this vocabulary, and their tests mock the job module (to keep the Linear/
 * Slack/Drive/PostHog SDKs out of the test process). Living here means a mocked job can't
 * replace the mode list with a stale hand-written copy — every caller and every test sees
 * the real one. Pure data + one type guard, no imports, no side effects.
 */
export const CAMPAIGN_ACTIVATE_MODES = ["vote", "vote-and-seed", "full"] as const;

export type CampaignActivateMode = (typeof CAMPAIGN_ACTIVATE_MODES)[number];

export const DEFAULT_CAMPAIGN_ACTIVATE_MODE: CampaignActivateMode = "full";

export function isCampaignActivateMode(value: unknown): value is CampaignActivateMode {
  return typeof value === "string" && (CAMPAIGN_ACTIVATE_MODES as readonly string[]).includes(value);
}
