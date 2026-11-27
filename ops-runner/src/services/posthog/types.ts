// The injected dependency the service surface talks through — one authorized
// request to the PostHog API. Injected (not imported) so createInsight/createDashboard
// are unit-testable with a fake, mirroring ResendDeps.
export interface PosthogDeps {
  request<T>(path: string, init: { method: string; body?: unknown }): Promise<T>;
}

// A PostHog InsightVizNode, passed through verbatim. Kept as an opaque passthrough
// on purpose: the per-campaign metric taxonomy (which queries) belongs with the
// future activation job's registry, not here. Tighten to a modeled TrendsQuery/etc.
// when a concrete need appears.
export type PostHogQuery = Record<string, unknown>;

export interface InsightSpec {
  name: string;
  query: PostHogQuery;
  description?: string;
  /** Dashboard ids to tile this insight onto at creation. */
  dashboards?: number[];
  tags?: string[];
}

export interface DashboardSpec {
  name: string;
  description?: string;
  tags?: string[];
  pinned?: boolean;
}

export interface CreatedInsight {
  id: number;
  shortId: string;
  name: string | null;
}

export interface CreatedDashboard {
  id: number;
  name: string;
}

export interface ActionStep {
  event: string;
}

export interface ActionSpec {
  name: string;
  steps: ActionStep[];
}

export interface CreatedAction {
  id: number;
  name: string;
}

export interface SubscriptionSpec {
  dashboardId: number;
  /** Insight IDs from the dashboard to include (required by PostHog, max 6). */
  insightIds: number[];
  /** Display title for the subscription, e.g. "Guest Name x Podcast Name". */
  title?: string;
  /** Slack channel id, e.g. "C0123456789". */
  slackChannelId: string;
  /** Slack channel name without the "#", e.g. "campaigns". */
  slackChannelName: string;
  /** ID of the org's connected Slack integration (see PostHog org settings > integrations). */
  integrationId: number;
  frequency: "daily" | "weekly" | "monthly";
  // ISO datetime — its time-of-day (and, for weekly/monthly, its day) anchors delivery.
  // The delivery worker appears to run on an hourly cron, not to-the-minute: a
  // startDate whose hour has already ticked over today lands the first delivery
  // *tomorrow*, not "in N minutes" — pick a startDate in a not-yet-elapsed hour today
  // to get same-day delivery (confirmed live against project 136456).
  startDate: string;
  // Number of deliveries before the subscription stops. Omit for indefinite recurrence.
  // CAVEAT (confirmed live): count:1 paired with a near-future startDate was rejected
  // ("Subscription schedule has reached its end date") — the count->until_date math
  // seems to not tolerate a startDate that hasn't had its first occurrence yet. Omit
  // count and use untilDate instead, or only set count once the schedule has run once.
  count?: number;
  summaryEnabled?: boolean;
  /** Free-text guidance for the AI summary, max 500 chars. */
  summaryPromptGuide?: string;
}

export interface CreatedSubscription {
  id: number;
  nextDeliveryDate: string | null;
}
