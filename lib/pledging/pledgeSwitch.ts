/**
 * WHERE PLEDGING IS ON, in one rule.
 *
 * Two switches exist. The show's, `podcasts.page_config.pledge_enabled`, covers every
 * nomination on the show. A nomination's own, `podcast_nomination_metadata.pledge_enabled`,
 * is NULL ("use the show") or a boolean that overrides the show for that one nomination.
 * A show that never set its switch follows the GLOBAL DEFAULT, `app_configs`
 * `pledge_enabled_by_default` (services/appConfig/pledgeGating.ts), off unless an admin
 * turned it on.
 *
 * The reads are `services/pledges/switchReads.ts`; this file is the pure rule.
 *
 * `effectivePledgeEnabled` is the TypeScript half of the rule; the SQL half is
 * `public.nomination_pledge_enabled(podcast_id, nominee_profile_id)`
 * (supabase/migrations/20261014130000_nomination_pledge_enabled.sql), which the
 * nomination page RPCs call. Both must say the same thing: change one, change the other.
 *
 * Off stops NEW pledges only. Existing pledges keep their own lifecycle.
 */

/** A nomination's own setting: `true` / `false` override the show, `null` uses it. */
export type NominationPledgeOverride = boolean | null;

/**
 * The show's switch: a stored boolean is the show's own choice and wins either way;
 * anything else (absent, or a value that is not a boolean) follows the global default.
 */
export function showPledgeSetting(
  pageConfig: unknown,
  enabledByDefault: boolean,
): { enabled: boolean; isDefault: boolean } {
  const stored = (pageConfig as { pledge_enabled?: unknown } | null | undefined)?.pledge_enabled;
  return typeof stored === "boolean" ? { enabled: stored, isDefault: false } : { enabled: enabledByDefault, isDefault: true };
}

/** The show's switch, resolved: its own stored boolean, else the global default (off unless given). */
export function showPledgeEnabled(pageConfig: unknown, enabledByDefault = false): boolean {
  return showPledgeSetting(pageConfig, enabledByDefault).enabled;
}

/** A stored override: anything but a boolean reads as "use the show". */
export function parsePledgeOverride(value: unknown): NominationPledgeOverride {
  return typeof value === "boolean" ? value : null;
}

/** THE rule: the nomination's override when it has one, else the show's switch. */
export function effectivePledgeEnabled(
  showFlag: boolean,
  override: NominationPledgeOverride | undefined,
): boolean {
  return override ?? showFlag;
}

export interface NominationPledging {
  /** The show's switch, resolved through the global default. */
  show: boolean;
  /** True when the show never set its own switch and `show` is the global default. */
  showIsDefault: boolean;
  /** The nomination's own setting; null = use the show. */
  override: NominationPledgeOverride;
  /** What fans get. */
  effective: boolean;
}

// ── The /admin list (GET /api/v2/admin/pledges/switches) ─────────────────────

export interface PledgeSwitchShow {
  podcast_id: string;
  name: string | null;
  slug: string | null;
  image_url: string | null;
}

export interface PledgeSwitchNomination {
  podcast_id: string;
  podcast_name: string | null;
  podcast_slug: string | null;
  podcast_image_url: string | null;
  nominee_profile_id: string;
  nominee_name: string | null;
  nominee_slug: string | null;
  nominee_image_url: string | null;
  /** The nomination's own setting. Never null in this list: only overrides are listed. */
  override: boolean;
  show_pledge_enabled: boolean;
  effective: boolean;
}

export interface PledgeSwitchList {
  shows: PledgeSwitchShow[];
  nominations: PledgeSwitchNomination[];
  /** True when either list reached PLEDGE_SWITCH_LIST_LIMIT, so it may be cut. */
  truncated: boolean;
}
