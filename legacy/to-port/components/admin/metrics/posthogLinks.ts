// PostHog asset URLs backing the in-app admin Metrics sections (project 136456).
// The "dLogos Admin Metrics" dashboard + per-section insights are the canonical
// PostHog source for these metrics; the "via PostHog" tags link out to them so
// it's clear which sections are PostHog-tracked (vs the DB-sourced Nominations
// panel) and where to see the underlying data.
const POSTHOG_PROJECT_URL = "https://us.posthog.com/project/136456";

export const POSTHOG_LINKS = {
  dashboard: `${POSTHOG_PROJECT_URL}/dashboard/1723156`,
  insights: {
    totalVotes: `${POSTHOG_PROJECT_URL}/insights/jrbICqBt`,
    activeShapers: `${POSTHOG_PROJECT_URL}/insights/sdgJ3sdG`,
    funnel: `${POSTHOG_PROJECT_URL}/insights/QrkSZeMz`,
    topSources: `${POSTHOG_PROJECT_URL}/insights/CVIP4xaE`,
    dailyVisitors: `${POSTHOG_PROJECT_URL}/insights/trZdR7JG`,
    votesPerDay: `${POSTHOG_PROJECT_URL}/insights/7ZfQufFr`,
  },
} as const;
