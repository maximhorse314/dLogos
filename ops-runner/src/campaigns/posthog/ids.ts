// The PostHog Slack app's bot user id in the dLogos workspace. Confirmed live
// (2026-07-22) via conversations.members + users.info on #analytics. A dashboard
// subscription silently fails to deliver if PostHog's Slack app isn't a member of the
// target channel (confirmed: it was NOT a member of a fresh #campaigns channel) — so
// every campaign Slack channel must invite this id alongside the human team roster.
export const POSTHOG_SLACK_BOT_USER_ID = "U098J5BKDL5";

// The org's one connected Slack integration in PostHog itself (project settings >
// integrations), confirmed live (2026-07-22) via GET /integrations/ — required by
// createSubscription's target_type:"slack". Distinct from POSTHOG_SLACK_BOT_USER_ID
// above (that's PostHog's bot identity *inside Slack*; this is the integration record
// *inside PostHog*).
export const POSTHOG_SLACK_INTEGRATION_ID = 117197;
