import { log } from "../../log";
import type {
  PosthogDeps,
  InsightSpec,
  DashboardSpec,
  CreatedInsight,
  CreatedDashboard,
  ActionSpec,
  CreatedAction,
  SubscriptionSpec,
  CreatedSubscription,
} from "./types";

export { getPosthogClient, isPosthogConfigured } from "./client";
export type {
  PosthogDeps,
  PostHogQuery,
  InsightSpec,
  DashboardSpec,
  CreatedInsight,
  CreatedDashboard,
  ActionSpec,
  ActionStep,
  CreatedAction,
  SubscriptionSpec,
  CreatedSubscription,
} from "./types";

/**
 * Create a dashboard. Generic on purpose — it knows nothing about campaigns; a caller
 * supplies the name. (JSON.stringify drops undefined fields, so optional keys are absent.)
 */
export async function createDashboard(
  deps: PosthogDeps,
  spec: DashboardSpec
): Promise<CreatedDashboard> {
  const res = await deps.request<{ id: number; name: string }>("/dashboards/", {
    method: "POST",
    body: {
      name: spec.name,
      description: spec.description,
      tags: spec.tags,
      pinned: spec.pinned,
    },
  });
  log.info("posthog dashboard created", { id: res.id, name: res.name });
  return { id: res.id, name: res.name };
}

/**
 * Create an insight. The `query` (a PostHog InsightVizNode) is passed through verbatim,
 * and `dashboards` tiles it onto existing dashboards at creation. The service does not
 * define what a "campaign insight" is — that taxonomy lives with the future job.
 */
export async function createInsight(
  deps: PosthogDeps,
  spec: InsightSpec
): Promise<CreatedInsight> {
  const res = await deps.request<{ id: number; short_id: string; name: string | null }>(
    "/insights/",
    {
      method: "POST",
      body: {
        name: spec.name,
        query: spec.query,
        description: spec.description,
        dashboards: spec.dashboards,
        tags: spec.tags,
      },
    }
  );
  log.info("posthog insight created", {
    id: res.id,
    shortId: res.short_id,
    dashboards: spec.dashboards ?? [],
  });
  return { id: res.id, shortId: res.short_id, name: res.name };
}

/**
 * Look up an existing Action by exact name (Actions are how PostHog natively expresses
 * "any of these event names, deduped by person" — the primitive a Trends/Funnels series
 * references instead of listing events inline). Returns null if none matches, so callers
 * can create-if-missing rather than duplicate.
 */
export async function findActionByName(deps: PosthogDeps, name: string): Promise<CreatedAction | null> {
  const res = await deps.request<{ results: { id: number; name: string }[] }>(
    `/actions/?search=${encodeURIComponent(name)}`,
    { method: "GET" }
  );
  const match = res.results.find((a) => a.name === name);
  return match ? { id: match.id, name: match.name } : null;
}

/** Create an Action (an OR-of-event-names grouping). See findActionByName for why. */
export async function createAction(deps: PosthogDeps, spec: ActionSpec): Promise<CreatedAction> {
  const res = await deps.request<{ id: number; name: string }>("/actions/", {
    method: "POST",
    body: { name: spec.name, steps: spec.steps },
  });
  log.info("posthog action created", { id: res.id, name: res.name });
  return { id: res.id, name: res.name };
}

/**
 * Subscribe a dashboard to a recurring Slack delivery. `target_value` follows PostHog's
 * "<channel_id>|#<channel_name>" convention (confirmed against live subscriptions on
 * this project) — both the id and the name are required. `integrationId` is the org's
 * already-connected Slack integration (PostHog org settings > integrations), not
 * something this call creates.
 */
export async function createSubscription(
  deps: PosthogDeps,
  spec: SubscriptionSpec
): Promise<CreatedSubscription> {
  const res = await deps.request<{ id: number; next_delivery_date: string | null }>("/subscriptions/", {
    method: "POST",
    body: {
      resource_type: "dashboard",
      dashboard: spec.dashboardId,
      dashboard_export_insights: spec.insightIds,
      title: spec.title,
      target_type: "slack",
      target_value: `${spec.slackChannelId}|#${spec.slackChannelName}`,
      integration_id: spec.integrationId,
      frequency: spec.frequency,
      interval: 1,
      start_date: spec.startDate,
      count: spec.count,
      summary_enabled: spec.summaryEnabled,
      summary_prompt_guide: spec.summaryPromptGuide,
    },
  });
  log.info("posthog subscription created", { id: res.id, dashboardId: spec.dashboardId });
  return { id: res.id, nextDeliveryDate: res.next_delivery_date };
}
