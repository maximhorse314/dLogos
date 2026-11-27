import type { CampaignVars } from "../types";
import type { PostHogQuery } from "../../services/posthog/types";
import type { CampaignActions } from "./actions";

export interface InsightTemplate {
  key: string;
  // Same bracket-token convention as the Linear/Slack templates (substituted via
  // substitutePlaceholders).
  name: string;
  buildQuery: (vars: CampaignVars, actions: CampaignActions) => PostHogQuery;
}

const DATE_RANGE = { date_from: "-30d" };

// Every series filters on $current_url containing the nomination page URL. No
// campaign-specific PostHog property exists (or is needed) — the nomination page URL
// from Airtable is already a unique key, and PostHog attaches $current_url to every
// client-captured event (not just $pageview).
function urlFilter(vars: CampaignVars) {
  return [
    { key: "$current_url", type: "event", value: vars.nominationPageUrl ?? "", operator: "icontains" },
  ];
}

function eventsNode(event: string, math: "total" | "dau") {
  return { kind: "EventsNode", event, name: event, math };
}

function actionsNode(actionId: number, name: string, math: "total" | "dau") {
  return { kind: "ActionsNode", id: actionId, name, math };
}

function trendsQuery(
  series: Record<string, unknown>[],
  vars: CampaignVars,
  display: "BoldNumber" | "ActionsLineGraph" | "ActionsBarValue",
  extra: Record<string, unknown> = {}
): PostHogQuery {
  return {
    kind: "InsightVizNode",
    source: {
      kind: "TrendsQuery",
      series,
      properties: urlFilter(vars),
      interval: "day",
      dateRange: DATE_RANGE,
      trendsFilter: { display },
      ...extra,
    },
  };
}

// Listed in the intended dashboard display order (row 1: votesPerDay/dailyVisitors,
// row 2: totalVotes/activeShapers, row 3: funnel/topSources). NOT creation order —
// see index.ts for why the array gets reversed before creating.
export const INSIGHT_TEMPLATES: InsightTemplate[] = [
  {
    key: "votesPerDay",
    name: "Votes per Day – [Guest Name] x [Host / Podcast Name] (30d)",
    buildQuery: (vars, actions) =>
      trendsQuery([actionsNode(actions.vote.id, "Vote events", "total")], vars, "ActionsLineGraph"),
  },
  {
    key: "dailyVisitors",
    name: "Daily Visitors – [Guest Name] x [Host / Podcast Name] (30d)",
    buildQuery: (vars) => trendsQuery([eventsNode("$pageview", "dau")], vars, "ActionsLineGraph"),
  },
  {
    key: "totalVotes",
    name: "Total Votes – [Guest Name] x [Host / Podcast Name] (30d)",
    buildQuery: (vars, actions) =>
      trendsQuery([actionsNode(actions.vote.id, "Vote events", "total")], vars, "BoldNumber"),
  },
  {
    key: "activeShapers",
    name: "Active Shapers – [Guest Name] x [Host / Podcast Name] (30d)",
    buildQuery: (vars, actions) =>
      trendsQuery([actionsNode(actions.shaping.id, "Shaping events", "dau")], vars, "BoldNumber"),
  },
  {
    key: "funnel",
    name: "Conversion Funnel – [Guest Name] x [Host / Podcast Name] (30d)",
    buildQuery: (vars, actions) => ({
      kind: "InsightVizNode",
      source: {
        kind: "FunnelsQuery",
        series: [
          { kind: "EventsNode", event: "$pageview", name: "Visited" },
          { kind: "ActionsNode", id: actions.vote.id, name: "Voted" },
          { kind: "EventsNode", event: "auth_v1:signup_success", name: "Signed up" },
          { kind: "ActionsNode", id: actions.sharer.id, name: "Shared" },
        ],
        properties: urlFilter(vars),
        dateRange: DATE_RANGE,
        // "unordered" = did all 4 within the window, any order — matches the source
        // dashboard's independent per-stage counts more closely than a strict
        // sequential funnel would (a signup isn't required to happen after a vote).
        funnelsFilter: { funnelOrderType: "unordered" },
      },
    }),
  },
  {
    key: "topSources",
    name: "Top Sources — utm – [Guest Name] x [Host / Podcast Name] (30d)",
    buildQuery: (vars) =>
      trendsQuery([{ kind: "EventsNode", event: null, name: "All events", math: "dau" }], vars, "ActionsBarValue", {
        breakdownFilter: { breakdown: "utm_source", breakdown_type: "event" },
      }),
  },
];
