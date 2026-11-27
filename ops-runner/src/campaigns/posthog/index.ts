import { createDashboard, createInsight } from "../../services/posthog";
import type { PosthogDeps, CreatedDashboard, CreatedInsight } from "../../services/posthog/types";
import { config } from "../../config";
import { log } from "../../log";
import { substitutePlaceholders } from "../substitutePlaceholders";
import type { CampaignVars } from "../types";
import { ensureCampaignActions } from "./actions";
import { INSIGHT_TEMPLATES } from "./template";

/** The dashboard's own PostHog URL — the API response has no url field, only id. */
export function buildPostHogDashboardUrl(dashboardId: number): string {
  return `${config.posthogHost.replace(/\/$/, "")}/project/${config.posthogProjectId}/dashboard/${dashboardId}`;
}

export interface BuiltPostHogCampaign {
  dashboard: CreatedDashboard;
  insights: Record<string, CreatedInsight>;
}

/**
 * Create the campaign's PostHog dashboard + its 6 insights (Active Shapers, Total
 * Votes, Votes per Day, Daily Visitors, Top Sources, Conversion Funnel — same
 * vocabulary as the "Campaign Insights" admin dashboard, rebuilt as PostHog primitives
 * — Actions + Trends/Funnels — instead of raw HogQL). Mirrors
 * buildLinearCampaignFromTemplate/buildSlackCampaignChannel's shape.
 */
export async function buildPostHogCampaignFromTemplate(
  deps: PosthogDeps,
  vars: CampaignVars
): Promise<BuiltPostHogCampaign> {
  const actions = await ensureCampaignActions(deps);

  const dashboard = await createDashboard(deps, {
    name: `SIMPLE CAMPAIGN: ${vars.campaignName}`,
    description: substitutePlaceholders("Nomination page: [Nomination Page URL]", vars),
  });

  // PostHog gives each newly-tiled insight order:0 and pushes existing tiles down
  // (confirmed live: 6 insights tiled in template order came back in exact reverse
  // display order) — so creating in reverse is what lands them in INSIGHT_TEMPLATES'
  // intended order once all 6 are on the dashboard.
  const insights: Record<string, CreatedInsight> = {};
  for (const template of [...INSIGHT_TEMPLATES].reverse()) {
    insights[template.key] = await createInsight(deps, {
      name: substitutePlaceholders(template.name, vars),
      query: template.buildQuery(vars, actions),
      dashboards: [dashboard.id],
    });
  }

  log.info("posthog campaign built from template", {
    dashboardId: dashboard.id,
    insightCount: Object.keys(insights).length,
  });

  return { dashboard, insights };
}
