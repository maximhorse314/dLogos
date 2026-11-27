// On-demand catalyst research: every threshold and cap in one place.
// Spec: docs/archive/superpowers/specs/2026-09-28-catalyst-research-design.md §4.5.
// Shared contract file: imported by the Next app AND ops-runner (via
// ops-runner/src/shared.ts), so it imports nothing.

/** A nomination with at least this many taggable catalysts is never researched. */
export const CATALYST_MIN_TAGGABLE = 6;
/** Catalyst tags one share step offers at most, so the share buttons stay in view. */
export const CATALYST_TAGS_SHOWN = 6;
/** New catalysts one research run saves at most. */
export const CATALYST_MAX_SAVED = 6;
/** Candidates Gemini is asked for; checking drops some. */
export const CATALYST_MAX_CANDIDATES = 10;
/** A researched catalyst needs at least this many X followers. */
export const CATALYST_MIN_FOLLOWERS = 10_000;
/** Research runs started across all nominations in any 24 hours. */
export const CATALYST_RESEARCH_DAILY_CAP = 50;
export const CATALYST_RESEARCH_RETRY_FAILED_HOURS = 6;
export const CATALYST_RESEARCH_RETRY_EMPTY_DAYS = 30;
/** A run still "running" after this long was lost (ops-runner's queue is in memory). */
export const CATALYST_RESEARCH_STALE_RUNNING_MINUTES = 15;
export const CATALYST_RESEARCH_POLL_INTERVAL_MS = 5_000;
export const CATALYST_RESEARCH_POLL_WINDOW_MS = 90_000;

/** nomination_catalyst_research.status */
export type CatalystResearchStatus = "running" | "done" | "failed" | "skipped";

/** What POST .../catalysts/research answers. */
export type CatalystResearchTriggerStatus = "ready" | "claimed" | "running" | "done" | "cooldown" | "capped";

/** Why a candidate was not saved; recorded on the research row. */
export type CatalystRejectionReason =
  | "no_handle"
  | "not_found"
  | "name_mismatch"
  | "below_follower_floor"
  | "is_nominee"
  | "is_platform"
  | "already_catalyst"
  | "duplicate"
  | "over_cap"
  | "lookup_unavailable";

/**
 * Who may add a catalyst by X handle (the share step's +), by their role on the show (`podcastRole`,
 * lib/guard/roles.ts): the action's guard and the button's server gate read this one list. Meant to be
 * public; for now staff, the show's managers and its hosts (the engineer's call, 2026-10-21).
 */
export const CATALYST_ADDERS = ["admin", "manager", "host"] as const;
