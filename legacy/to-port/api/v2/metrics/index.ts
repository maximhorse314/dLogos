import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { fetch as undiciFetch, Agent } from "undici";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import {
  VOTE_EVENTS,
  SHARE_EVENTS,
  SHAPING_EVENTS,
  SIGNUP_EVENT,
  VISIT_EVENT,
  sqlEventList,
  sqlHostFilter,
} from "@/components/admin/metrics/metricEvents";

// Configuration
// POSTHOG_API_HOST decouples the server-side query host from the client ingestion host.
// Falls back to NEXT_PUBLIC_POSTHOG_HOST if the server-specific override isn't set.
const POSTHOG_API_HOST =
  process.env.POSTHOG_API_HOST ||
  process.env.NEXT_PUBLIC_POSTHOG_HOST ||
  "https://us.posthog.com";
const POSTHOG_PROJECT_ID = process.env.POSTHOG_PROJECT_ID;
const POSTHOG_API_KEY = process.env.POSTHOG_QUERY_READ_KEY;
const POSTHOG_API_URL = POSTHOG_PROJECT_ID
  ? `${POSTHOG_API_HOST}/api/projects/${POSTHOG_PROJECT_ID}/query/`
  : null;

const FETCH_TIMEOUT_MS = 30000;
const undiciAgent = new Agent({
  connect: { family: 4 },
  keepAliveTimeout: FETCH_TIMEOUT_MS,
  keepAliveMaxTimeout: FETCH_TIMEOUT_MS,
});

const ALLOWED_METRICS = [
  "uniqueActiveUsers",
  "activeShapers",
  "totalVotes",
  "voterSharing",
  "uniqueVoters",
  "signups",
  "funnel",
  "acquisition",
] as const;

const ALLOWED_TIMESERIES = ["daily", "cumulative"] as const;

// Types
export type AllowedMetric = (typeof ALLOWED_METRICS)[number];
export type AllowedTimeseries = (typeof ALLOWED_TIMESERIES)[number];

export interface DailyValue {
  date: string;
  value: number;
}

export interface DailyVoterSharing {
  date: string;
  uniqueVoters: number;
  uniqueSharers: number;
}

export interface SingleMetricSeries {
  daily?: DailyValue[];
  cumulative?: DailyValue[];
}

export interface VoterSharingMetric {
  uniqueVoters: number;
  uniqueSharers: number;
  percentageShared: number;
  daily?: DailyVoterSharing[];
  cumulative?: DailyVoterSharing[];
}

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
  // Conversion rate for this step, and the label of the denominator it's
  // measured against. Sign-ups and Sharers are both measured against Voters
  // (they are parallel voter outcomes, not a strict linear chain), so the UI
  // must show the denominator to avoid implying "Sign-ups → Sharers".
  conversionRate: number | null;
  conversionOf: string | null;
}

export interface FunnelResult {
  steps: FunnelStep[];
}

export interface AcquisitionSource {
  source: string;
  people: number;
}

export interface AcquisitionReferrer {
  domain: string;
  people: number;
}

export interface AcquisitionDailyTraffic {
  date: string;
  pageviews: number;
  visitors: number;
}

export interface AcquisitionTopPodcast {
  podcastId: string;
  votes: number;
}

export interface AcquisitionResult {
  sources: AcquisitionSource[];
  referrers: AcquisitionReferrer[];
  dailyTraffic: AcquisitionDailyTraffic[];
  topPodcasts: AcquisitionTopPodcast[];
}

export interface MetricsResponse {
  uniqueActiveUsers?: SingleMetricSeries | number;
  activeShapers?: SingleMetricSeries | number;
  totalVotes?: SingleMetricSeries | number;
  voterSharing?: VoterSharingMetric;
  uniqueVoters?: SingleMetricSeries | number;
  signups?: SingleMetricSeries | number;
  funnel?: FunnelResult;
  acquisition?: AcquisitionResult;
}

// Validation
const QuerySchema = z.object({
  duration: z
    .string()
    .optional()
    .default("7")
    .transform((val) => {
      const days = parseInt(val, 10);
      if (isNaN(days) || days <= 0)
        throw new Error("Duration must be a positive number");
      if (days > 90) throw new Error("Duration cannot exceed 90 days");
      return days;
    }),
  metrics: z
    .string()
    .optional()
    .default(ALLOWED_METRICS.slice(0, 3).join(","))
    .transform((val) => val.split(",").map((v) => v.trim()))
    .refine(
      (arr): arr is AllowedMetric[] =>
        arr.every((v) => ALLOWED_METRICS.includes(v as AllowedMetric)),
      (arr) => ({
        message: `Unsupported metric(s): ${arr
          .filter((v) => !ALLOWED_METRICS.includes(v as AllowedMetric))
          .join(", ")}`,
      })
    ),
  timeseries: z
    .string()
    .optional()
    .transform((val) =>
      val ? (val.split(",").map((v) => v.trim()) as AllowedTimeseries[]) : []
    )
    .refine(
      (arr): arr is AllowedTimeseries[] =>
        arr.every((v) => ALLOWED_TIMESERIES.includes(v)),
      (arr) => ({
        message: `Unsupported timeseries option(s): ${arr
          .filter((v) => !ALLOWED_TIMESERIES.includes(v as AllowedTimeseries))
          .join(", ")}`,
      })
    ),
});

// Data Helpers
// PostHog returns results in nested array format: result.results[0][fieldIndex]
function extractNumericValueFromPostHogResult(result: any, fieldIndex = 0): number {
  const value = result?.results?.[0]?.[fieldIndex];
  return typeof value === "number" ? value : Number(value ?? 0);
}

// Generates consecutive date range for chart continuity (no gaps)
function generateDateRangeForDays(days: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 0; i < days; i++) {
    const date = new Date(today);
    date.setDate(today.getDate() - (days - 1 - i));
    dates.push(date.toISOString().split("T")[0]);
  }

  return dates;
}

// Ensures chart continuity by padding missing dates with zero values
function fillMissingDaysInTimeSeries<T extends { date: string }>(
  dailyData: T[],
  days: number,
  createEmptyRow: (date: string) => T
): T[] {
  const dataMap = new Map<string, T>();
  dailyData.forEach((row) => {
    const normalizedDate = row.date.split("T")[0];
    dataMap.set(normalizedDate, { ...row, date: normalizedDate });
  });

  const dateRange = generateDateRangeForDays(days);
  return dateRange.map((date) =>
    dataMap.get(date) ?? createEmptyRow(date)
  );
}

// Detects numeric fields and accumulates them chronologically (excludes 'date' field)
function buildCumulativeTimeSeriesFromDailyData<T extends { date: string }>(dailyData: readonly T[]): T[] {
  if (dailyData.length === 0) return [];

  const sortedData = [...dailyData].sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const numericKeys = Object.keys(sortedData[0]).filter(
    (k) => k !== "date" && typeof (sortedData[0] as any)[k] === "number"
  ) as (keyof T)[];

  const totals: Record<string, number> = {};
  numericKeys.forEach((key) => {
    totals[key as string] = 0;
  });

  return sortedData.map((row) => {
    const nextRow: any = { date: row.date };
    numericKeys.forEach((key) => {
      totals[key as string] += Number(row[key]) || 0;
      nextRow[key] = totals[key as string];
    });
    return nextRow as T;
  });
}

// Query Builders
// Shared WHERE clause for all queries: time range + host allowlist filter
export function buildPostHogBaseWhereClause(days: number): string {
  return `timestamp >= now() - INTERVAL ${days} DAY AND timestamp <= now() AND ${sqlHostFilter()}`;
}

// Counts distinct person_id; when includeDaily=true, groups by day for time series
function buildPostHogQueryForUniqueActiveUsers(days: number, includeDaily: boolean): string {
  const baseWhere = buildPostHogBaseWhereClause(days);
  const dailySelect = includeDaily ? "toDate(timestamp) as day," : "";
  const groupBy = includeDaily ? "GROUP BY day ORDER BY day ASC" : "";

  return `SELECT ${dailySelect} count(DISTINCT person_id) AS value FROM events WHERE ${baseWhere} ${groupBy}`;
}

// Filters by SHAPING_EVENTS (from metricEvents.ts) to count users who performed shaping actions
export function buildPostHogQueryForActiveShapers(days: number, includeDaily: boolean): string {
  const baseWhere = buildPostHogBaseWhereClause(days);
  const dailySelect = includeDaily ? "toDate(timestamp) as day," : "";
  const groupBy = includeDaily ? "GROUP BY day ORDER BY day ASC" : "";

  return `SELECT ${dailySelect} COUNT(DISTINCT person_id) AS value FROM events WHERE ${baseWhere} AND event IN (${sqlEventList(SHAPING_EVENTS)}) ${groupBy}`;
}

// Counts all vote events (not distinct users) using validated VOTE_EVENTS vocabulary
export function buildPostHogQueryForTotalVotes(days: number, includeDaily: boolean): string {
  const baseWhere = buildPostHogBaseWhereClause(days);
  const dailySelect = includeDaily ? "toDate(timestamp) as day," : "";
  const groupBy = includeDaily ? "GROUP BY day ORDER BY day ASC" : "";

  return `SELECT ${dailySelect} count(*) AS value FROM events WHERE ${baseWhere} AND event IN (${sqlEventList(VOTE_EVENTS)}) ${groupBy}`;
}

function buildPostHogQueryForVoterSharing(days: number, includeDaily: boolean): string {
  const baseWhere = buildPostHogBaseWhereClause(days);

  if (includeDaily) {
    return `SELECT toDate(timestamp) AS day, COUNT(DISTINCT multiIf(event IN (${sqlEventList(VOTE_EVENTS)}), person_id, NULL)) AS uniqueVoters, COUNT(DISTINCT multiIf(event IN (${sqlEventList(SHARE_EVENTS)}), person_id, NULL)) AS uniqueSharers FROM events WHERE ${baseWhere} GROUP BY day ORDER BY day ASC`;
  } else {
    return `SELECT COUNT(DISTINCT multiIf(event IN (${sqlEventList(VOTE_EVENTS)}), person_id, NULL)) AS uniqueVoters, COUNT(DISTINCT multiIf(event IN (${sqlEventList(SHARE_EVENTS)}), person_id, NULL)) AS uniqueSharers FROM events WHERE ${baseWhere}`;
  }
}

// Counts distinct voters (person_id) over validated VOTE_EVENTS vocabulary
export function buildPostHogQueryForUniqueVoters(days: number, includeDaily: boolean): string {
  const baseWhere = buildPostHogBaseWhereClause(days);
  const dailySelect = includeDaily ? "toDate(timestamp) as day," : "";
  const groupBy = includeDaily ? "GROUP BY day ORDER BY day ASC" : "";

  return `SELECT ${dailySelect} count(DISTINCT person_id) AS value FROM events WHERE ${baseWhere} AND event IN (${sqlEventList(VOTE_EVENTS)}) ${groupBy}`;
}

// Counts signup events
export function buildPostHogQueryForSignups(days: number, includeDaily: boolean): string {
  const baseWhere = buildPostHogBaseWhereClause(days);
  const dailySelect = includeDaily ? "toDate(timestamp) as day," : "";
  const groupBy = includeDaily ? "GROUP BY day ORDER BY day ASC" : "";

  return `SELECT ${dailySelect} count(*) AS value FROM events WHERE ${baseWhere} AND event = '${SIGNUP_EVENT}' ${groupBy}`;
}

// Builds a single HogQL query with per-step distinct person counts for the conversion funnel:
// Visitors → Voters → Sign-ups → Sharers
export function buildPostHogQueryForFunnel(days: number): string {
  const where = buildPostHogBaseWhereClause(days);
  return `SELECT
    count(DISTINCT if(event = '${VISIT_EVENT}', person_id, NULL)) AS visitors,
    count(DISTINCT if(event IN (${sqlEventList(VOTE_EVENTS)}), person_id, NULL)) AS voters,
    count(DISTINCT if(event = '${SIGNUP_EVENT}', person_id, NULL)) AS signups,
    count(DISTINCT if(event IN (${sqlEventList(SHARE_EVENTS)}), person_id, NULL)) AS sharers
  FROM events WHERE ${where}`;
}

function parseFunnelFromPostHogResult(result: any): FunnelResult {
  const r = result?.results?.[0] ?? [0, 0, 0, 0];
  const [visitors, voters, signups, sharers] = r.map((n: any) => Number(n) || 0);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return {
    steps: [
      { key: "visitors", label: "Visitors", count: visitors, conversionRate: null, conversionOf: null },
      { key: "voters", label: "Voters", count: voters, conversionRate: pct(voters, visitors), conversionOf: "visitors" },
      { key: "signups", label: "Sign-ups", count: signups, conversionRate: pct(signups, voters), conversionOf: "voters" },
      { key: "sharers", label: "Sharers", count: sharers, conversionRate: pct(sharers, voters), conversionOf: "voters" },
    ],
  };
}

// Builds four HogQL sub-queries for the acquisition panel:
// utm sources, referring domains, daily traffic, and top podcasts by votes.
// All queries are scoped to the dlogos.xyz host allowlist and the given day window.
export function buildAcquisitionQueries(days: number) {
  const where = buildPostHogBaseWhereClause(days);
  const pv = `event = '${VISIT_EVENT}' AND ${where}`;
  return {
    sources: `SELECT properties.utm_source AS src, count(DISTINCT person_id) AS people FROM events WHERE ${where} AND properties.utm_source IS NOT NULL GROUP BY src ORDER BY people DESC LIMIT 12`,
    referrers: `SELECT properties.$referring_domain AS ref, count(DISTINCT person_id) AS people FROM events WHERE ${pv} GROUP BY ref ORDER BY people DESC LIMIT 12`,
    daily: `SELECT toDate(timestamp) AS d, count() AS pv, count(DISTINCT person_id) AS people FROM events WHERE ${pv} GROUP BY d ORDER BY d ASC`,
    topPodcasts: `SELECT properties.podcast_id AS podcast_id, count() AS votes FROM events WHERE ${where} AND event IN (${sqlEventList(VOTE_EVENTS)}) AND properties.podcast_id IS NOT NULL GROUP BY podcast_id ORDER BY votes DESC LIMIT 10`,
  };
}

async function processAcquisition(days: number): Promise<AcquisitionResult> {
  const qs = buildAcquisitionQueries(days);
  const [sources, referrers, daily, topPodcasts] = await Promise.all([
    queryPostHog(qs.sources, `acq_sources_${days}`),
    queryPostHog(qs.referrers, `acq_referrers_${days}`),
    queryPostHog(qs.daily, `acq_daily_${days}`),
    queryPostHog(qs.topPodcasts, `acq_top_${days}`),
  ]);
  return {
    sources: (sources.results || []).map((r: any[]) => ({ source: String(r[0] ?? "(unknown)"), people: Number(r[1]) || 0 })),
    referrers: (referrers.results || []).map((r: any[]) => ({ domain: String(r[0] ?? "(direct)"), people: Number(r[1]) || 0 })),
    dailyTraffic: (daily.results || []).map((r: any[]) => ({ date: String(r[0]), pageviews: Number(r[1]) || 0, visitors: Number(r[2]) || 0 })),
    topPodcasts: (topPodcasts.results || []).map((r: any[]) => ({ podcastId: String(r[0]), votes: Number(r[1]) || 0 })),
  };
}

// Routes to the appropriate query builder based on metric type.
// "funnel" and "acquisition" are short-circuited in processMetric before this is called,
// but they must appear here so the switch remains exhaustive over AllowedMetric.
function buildPostHogQueryForMetric(
  metric: AllowedMetric,
  days: number,
  timeseries: AllowedTimeseries[]
): string {
  const includeDaily = timeseries.includes("daily");

  switch (metric) {
    case "uniqueActiveUsers":
      return buildPostHogQueryForUniqueActiveUsers(days, includeDaily);
    case "activeShapers":
      return buildPostHogQueryForActiveShapers(days, includeDaily);
    case "totalVotes":
      return buildPostHogQueryForTotalVotes(days, includeDaily);
    case "voterSharing":
      return buildPostHogQueryForVoterSharing(days, includeDaily);
    case "uniqueVoters":
      return buildPostHogQueryForUniqueVoters(days, includeDaily);
    case "signups":
      return buildPostHogQueryForSignups(days, includeDaily);
    case "funnel":
      return buildPostHogQueryForFunnel(days);
    case "acquisition":
      // acquisition fires 4 parallel sub-queries in processMetric; return daily traffic
      // as a harmless placeholder (this path is never reached at runtime).
      return buildAcquisitionQueries(days).daily;
    default:
      throw new Error(`Unsupported metric: ${metric satisfies never}`);
  }
}

// Response Parsers
// PostHog daily results format: [[date, value], [date, value], ...]
function parseDailyValueDataFromPostHogResult(result: any): DailyValue[] {
  return (result.results || []).map((r: any) => ({
    date: String(r[0]),
    value: Number(r[1]) || 0,
  }));
}

// PostHog voter sharing results format: [[date, uniqueVoters, uniqueSharers], ...]
function parseDailyVoterSharingDataFromPostHogResult(result: any): DailyVoterSharing[] {
  return (result.results || []).map((r: any) => ({
    date: String(r[0]),
    uniqueVoters: Number(r[1]) || 0,
    uniqueSharers: Number(r[2]) || 0,
  }));
}

// Returns number for aggregate queries, SingleMetricSeries when timeseries requested
function parseSingleMetricFromPostHogResult(
  result: any,
  timeseries: AllowedTimeseries[],
  days: number
): SingleMetricSeries | number {
  if (!timeseries.includes("daily")) {
    return extractNumericValueFromPostHogResult(result);
  }

  const rawDailyData = parseDailyValueDataFromPostHogResult(result);
  const dailyData = fillMissingDaysInTimeSeries(
    rawDailyData,
    days,
    (date: string) => ({ date, value: 0 })
  );

  const response: SingleMetricSeries = { daily: dailyData };

  if (timeseries.includes("cumulative")) {
    response.cumulative = buildCumulativeTimeSeriesFromDailyData<DailyValue>(dailyData);
  }

  return response;
}

// Rounds to 2 decimal places; returns 0 to avoid division by zero
function calculateVoterSharingPercentage(voters: number, sharers: number): number {
  if (voters === 0) return 0;
  return Math.round((sharers / voters) * 100 * 100) / 100;
}

// Aggregates totals from daily data and calculates sharing percentage
function parseVoterSharingMetricFromPostHogResult(
  result: any,
  timeseries: AllowedTimeseries[],
  days: number
): VoterSharingMetric {
  if (!timeseries.includes("daily")) {
    const uniqueVoters = extractNumericValueFromPostHogResult(result, 0);
    const uniqueSharers = extractNumericValueFromPostHogResult(result, 1);

    return {
      uniqueVoters,
      uniqueSharers,
      percentageShared: calculateVoterSharingPercentage(uniqueVoters, uniqueSharers),
    };
  }

  const rawDailyData = parseDailyVoterSharingDataFromPostHogResult(result);
  const dailyData = fillMissingDaysInTimeSeries(
    rawDailyData,
    days,
    (date: string) => ({ date, uniqueVoters: 0, uniqueSharers: 0 })
  );

  const uniqueVoters = dailyData.reduce((sum, d) => sum + d.uniqueVoters, 0);
  const uniqueSharers = dailyData.reduce((sum, d) => sum + d.uniqueSharers, 0);

  const response: VoterSharingMetric = {
    uniqueVoters,
    uniqueSharers,
    percentageShared: calculateVoterSharingPercentage(uniqueVoters, uniqueSharers),
    daily: dailyData,
  };

  if (timeseries.includes("cumulative")) {
    response.cumulative = buildCumulativeTimeSeriesFromDailyData<DailyVoterSharing>(dailyData);
  }

  return response;
}

// PostHog Client
// Exported so other metrics routes (e.g. nominations.ts, vote-share-summary.ts)
// reuse the same client/timeout/auth instead of duplicating it.
export async function queryPostHog(query: string, name: string): Promise<any> {
  if (!POSTHOG_API_KEY) throw new Error("PostHog Query Read key not set");
  if (!POSTHOG_PROJECT_ID) throw new Error("PostHog Project ID not set");
  if (!POSTHOG_API_URL) throw new Error("PostHog API URL not configured");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await undiciFetch(POSTHOG_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${POSTHOG_API_KEY}`,
      },
      body: JSON.stringify({ query: { kind: "HogQLQuery", query }, name }),
      dispatcher: undiciAgent,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`PostHog API error (${response.status}): ${errorText}`);
    }

    return response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`PostHog request timed out after ${FETCH_TIMEOUT_MS}ms`);
    }
    throw error;
  }
}

// Metric Processors
async function processMetric(
  metric: AllowedMetric,
  duration: number,
  timeseries: AllowedTimeseries[]
): Promise<{ metric: AllowedMetric; value: any }> {
  // funnel: single multi-step HogQL query, parsed into step objects
  if (metric === "funnel") {
    const result = await queryPostHog(buildPostHogQueryForFunnel(duration), `funnel_${duration}`);
    return { metric, value: parseFunnelFromPostHogResult(result) };
  }

  // acquisition: four parallel sub-queries, assembled into structured result
  if (metric === "acquisition") {
    return { metric, value: await processAcquisition(duration) };
  }

  const query = buildPostHogQueryForMetric(metric, duration, timeseries);
  const result = await queryPostHog(query, `${metric}_${duration}`);

  let value: any;

  if (metric === "voterSharing") {
    value = parseVoterSharingMetricFromPostHogResult(result, timeseries, duration);
  } else {
    value = parseSingleMetricFromPostHogResult(result, timeseries, duration);
  }

  return { metric, value };
}

// API Handler
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<MetricsResponse>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return;
  }

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  try {
    const parsed = QuerySchema.safeParse(req.query);
    if (!parsed.success) {
      const errorMessages = parsed.error.errors.map((e) => e.message).join(", ");
      return res.status(400).json(errorResponse(`Invalid query parameters: ${errorMessages}`));
    }

    const { duration, metrics, timeseries } = parsed.data;

    const results = await Promise.all(
      metrics.map((metric) => processMetric(metric, duration, timeseries))
    );

    const responseData: MetricsResponse = {};
    results.forEach(({ metric, value }) => {
      if (metric === "voterSharing") {
        responseData.voterSharing = value;
      } else if (metric === "funnel") {
        responseData.funnel = value;
      } else if (metric === "acquisition") {
        responseData.acquisition = value;
      } else {
        responseData[metric as keyof Omit<MetricsResponse, "voterSharing" | "funnel" | "acquisition">] = value;
      }
    });

    return res.status(200).json(successResponse(responseData));
  } catch (error) {
    console.error("[ERROR] Metrics API failed:", error);
    return res.status(500).json(errorResponse("internal_error", "Couldn't load metrics. Please try again."));
  }
}
