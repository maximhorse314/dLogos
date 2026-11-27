import { findActionByName, createAction } from "../../services/posthog";
import type { PosthogDeps, CreatedAction } from "../../services/posthog/types";

// Event lists were originally mirrored from the "Campaign Insights" dashboard's HogQL
// (PostHog project 136456, dashboard 1887156), then verified against the actual app
// code (grepped every captureEvent/captureServerEvent call site) and corrected:
//   - Dropped 8 dead events that HogQL dashboard still counted but no code fires
//     anymore: x_bot_v1:vote_add, admin_v1:vote_add, podcast_v1:nomination_submit_success,
//     x_bot_v1:nomination_add, admin_v1:nomination_add, nomination:share_action,
//     media_v1:media_share, podcast_v1:guest_share_success, podcast_v1:guest_share_copy_link
//     (several explicitly marked retired in components/admin/metrics/metricEvents.ts).
//   - Dropped every campaign_v1:*/petition_v1:* event — those all belong to the
//     unrelated Supabase `campaigns` petitions feature (pages/petitions/[slug]), never
//     the guest nomination pages this campaign-ops program provisions dashboards for.
//   - Added share_v1:guest_share — the actual live event for sharing a nominee
//     (constants/analyticsEvents.ts ANALYTICS_EVENTS.share.guest, docs/analytics-events.md),
//     which superseded the dead guest-share events above but was missing from the
//     original list entirely.
const VOTE_EVENTS = ["engage_quick_vote:created", "quick_vote:created", "podcast_v1:nomination_vote_toggle"];

const SHARER_EVENTS = ["share_v1:content_share", "share_v1:guest_share"];

// Vote + sharer events, plus comment and favorite events — "everyone who shaped the
// conversation in some way" (matches "Active shapers" 30d).
const SHAPING_EVENTS = [
  ...VOTE_EVENTS,
  ...SHARER_EVENTS,
  "podcast_v1:vote_comment_submit",
  "podcast_v1:favorite_toggle",
  "speakers_v1:favorite_toggle",
];

const VOTE_ACTION_NAME = "campaign: vote events";
const SHARER_ACTION_NAME = "campaign: sharer events";
const SHAPING_ACTION_NAME = "campaign: shaping events";

export interface CampaignActions {
  vote: CreatedAction;
  sharer: CreatedAction;
  shaping: CreatedAction;
}

async function ensureAction(deps: PosthogDeps, name: string, events: string[]): Promise<CreatedAction> {
  const existing = await findActionByName(deps, name);
  if (existing) return existing;
  return createAction(deps, { name, steps: events.map((event) => ({ event })) });
}

/**
 * Create-if-missing the shared Actions every campaign insight references. Actions
 * aren't campaign-specific — the per-campaign scope comes from each insight's own
 * $current_url filter (see template.ts) — so these are provisioned once, globally, and
 * reused across every campaign dashboard, never recreated per activation.
 */
export async function ensureCampaignActions(deps: PosthogDeps): Promise<CampaignActions> {
  const [vote, sharer, shaping] = await Promise.all([
    ensureAction(deps, VOTE_ACTION_NAME, VOTE_EVENTS),
    ensureAction(deps, SHARER_ACTION_NAME, SHARER_EVENTS),
    ensureAction(deps, SHAPING_ACTION_NAME, SHAPING_EVENTS),
  ]);
  return { vote, sharer, shaping };
}
