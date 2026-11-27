// Corrected PostHog event vocabulary for the admin metrics dashboard.
// Validated 2026-06-15 against project 136456 — engage_quick_vote:created is the
// dominant vote event (~800/30d); the old podcast_v1:* list counted only 10.
//
// Single source of truth: imported by both the metrics API (server) and the
// dashboard UI (client) so the two can never drift apart again.

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";

export const METRICS_HOST_ALLOWLIST = ["dlogos.xyz"] as const;

export const VOTE_EVENTS = [
  ANALYTICS_EVENTS.engage.quickVoteCreated,
  "campaign_v1:speaker_upvoted",
  "campaign_v1:podcast_upvoted",
  "quick_vote:created",
  "podcast_v1:nomination_vote_toggle",
  "x_bot_v1:vote_add",
  "admin_v1:vote_add",
] as const;

export const NOMINATE_EVENTS = [
  "campaign_v1:speaker_nominated",
  "campaign_v1:podcast_nominated",
  "campaign_v1:nomination_created",
  "campaign_v1:signature_created",
  "podcast_v1:nomination_submit_success",
  "x_bot_v1:nomination_add",
  "admin_v1:nomination_add",
] as const;

export const SHARE_EVENTS = [
  // Canonical share_v1 taxonomy — keys from constants/analyticsEvents.ts (the
  // event-name registry). Every share routes through the chokepoint hooks/useShare.ts.
  ANALYTICS_EVENTS.share.guest,
  ANALYTICS_EVENTS.share.podcast,
  ANALYTICS_EVENTS.share.profile,
  ANALYTICS_EVENTS.share.content,
  // Campaign funnel signals (still emitted alongside the canonical events).
  "campaign_v1:spread_share_click",
  "campaign_v1:spread_complete",
  "campaign_v1:share_modal_action",
  "campaign_v1:final_share_complete",
  // Legacy event names — no longer emitted, retained so the dashboard keeps
  // counting historical share data across the taxonomy cutover.
  "nomination:share_action",
  "media_v1:media_share",
  "podcast_v1:guest_share_success",
  "podcast_v1:guest_share_copy_link",
  "podcast_v1:nomination_share_click",
] as const;

export const SIGN_EVENTS = [
  "campaign_v1:sign_success",
  "campaign_v1:signature_created",
  "petition_v1:petition_sign",
] as const;

/** A sign-in that made the account (a new profile, or a reserved one adopted by X): the sign-up metric. */
export const SIGNUP_EVENT = ANALYTICS_EVENTS.auth.signupSuccess;
/** A returning account's sign-in: kept apart from sign-ups so the funnel never counts it as one. */
export const SIGNIN_EVENT = ANALYTICS_EVENTS.auth.signinSuccess;
/** Every successful sign-in, new or returning. */
export const AUTH_EVENTS = [SIGNUP_EVENT, SIGNIN_EVENT] as const;
export const VISIT_EVENT = "$pageview";

export const COMMENT_FAVORITE_EVENTS = [
  "podcast_v1:vote_comment_submit",
  "podcast_v1:favorite_toggle",
  ANALYTICS_EVENTS.speakers.favoriteToggle,
] as const;

/**
 * Pledging (P5). Every one fires from the client write chokepoint
 * `lib/pledging/commitPledge.ts`, so this list is the whole pledge funnel rather
 * than a sample of it.
 *
 * `refused` belongs inside the list, not outside it: while `pledge_saving_enabled`
 * is false a refusal is the ORDINARY outcome, and a funnel counting only successes
 * would show pledging as unused rather than as switched off.
 *
 * Deliberately NOT folded into SHAPING_EVENTS. That set answers "did this fan shape
 * a conversation"; a pledge is a money action, and adding it would silently change
 * every existing shaping number.
 */
export const PLEDGE_EVENTS = [
  ANALYTICS_EVENTS.pledge.prepared,
  ANALYTICS_EVENTS.pledge.committed,
  ANALYTICS_EVENTS.pledge.pending,
  ANALYTICS_EVENTS.pledge.refused,
] as const;

export const SHAPING_EVENTS = [
  ...VOTE_EVENTS,
  ...NOMINATE_EVENTS,
  ...SHARE_EVENTS,
  ...SIGN_EVENTS,
  ...COMMENT_FAVORITE_EVENTS,
] as const;

// SQL helpers (HogQL). Quote-and-join an event list, and build the host filter.
export const sqlEventList = (events: readonly string[]): string =>
  events.map((e) => `'${e}'`).join(", ");

export const sqlHostFilter = (): string =>
  `properties.$host IN (${METRICS_HOST_ALLOWLIST.map((h) => `'${h}'`).join(", ")})`;

// BLD-2242 — vote-to-share-by-page KPI. Votes-by-page stay DB-canonical
// (get_nominations_momentum reads nomination_signatures); only shares-by-page
// come from PostHog, since nomination_shares is separately-tracked tech debt
// (see gotcha g121) and deliberately not touched here.
export const GUEST_SHARE_EVENT = ANALYTICS_EVENTS.share.guest;
export const PRIMARY_VOTE_EVENT = ANALYTICS_EVENTS.engage.quickVoteCreated;

// `days: null` means "all time" — omit the lower timestamp bound entirely
// rather than passing some arbitrarily-large interval.
// Inlined rather than importing buildPostHogBaseWhereClause from
// pages/api/v2/metrics/index.ts — that module imports FROM this file
// (VOTE_EVENTS/SHARE_EVENTS/etc.), so importing back here would be circular.
function buildWindowWhereClause(days: number | null): string {
  const lowerBound = days === null ? "" : `timestamp >= now() - INTERVAL ${days} DAY AND `;
  return `${lowerBound}timestamp <= now() AND ${sqlHostFilter()}`;
}

/**
 * Per-nomination-page share counts. Keyed by nominee_slug when present
 * (the primary key going forward), falling back to nominee_x_handle for
 * events captured before the BLD-2242 cutover — both are coalesced into one
 * `nominee_key` column here so callers get one row per page regardless of
 * which property the underlying event happened to carry.
 */
export function buildPostHogQueryForSharesByPage(days: number | null): string {
  const where = buildWindowWhereClause(days);
  return `SELECT
    properties.podcast_id AS podcast_id,
    coalesce(properties.nominee_slug, properties.nominee_x_handle) AS nominee_key,
    count() AS shares
  FROM events
  WHERE ${where} AND event = '${GUEST_SHARE_EVENT}'
    AND coalesce(properties.nominee_slug, properties.nominee_x_handle) IS NOT NULL
  GROUP BY podcast_id, nominee_key`;
}

/** Global (not by-page) counts for the vote-to-share hero ratio. */
export function buildPostHogQueryForVoteShareHero(days: number | null): string {
  const where = buildWindowWhereClause(days);
  return `SELECT
    count(if(event = '${PRIMARY_VOTE_EVENT}', 1, NULL)) AS total_votes,
    count(if(event = '${GUEST_SHARE_EVENT}', 1, NULL)) AS total_shares
  FROM events WHERE ${where} AND event IN ('${PRIMARY_VOTE_EVENT}', '${GUEST_SHARE_EVENT}')`;
}
