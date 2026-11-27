import { NODE_TYPE_FAN, NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import type { Profile } from "@/interfaces/petition";

export type ProfileViewKind = typeof NODE_TYPE_KOL | typeof NODE_TYPE_FAN;

/** A forced view, as the URL and `page_config.view_override` spell it. */
export type ProfileViewName = "speaker" | "fan";

/**
 * The query param that forces the view for one visit — `?v=speaker` /
 * `?v=fan`. A link sets it when its context decides how the person should be
 * seen: a nomination's nominee opens as a speaker even when they are not
 * renowned enough for `node_type` to say so, and a voter row opens as a fan
 * even when the voter is a speaker (Elon Musk voting). Read only by the App
 * Router profile page.
 */
export const PROFILE_VIEW_PARAM = "v";

/** The retired Pages profile route's `?view=fan`, read as an alias of `?v=` (old links still carry it). */
export const LEGACY_VIEW_PARAM = "view";

/** `?v=` narrowed to a view, or null for anything else (absent, garbage). */
export function parseProfileViewParam(raw: unknown): ProfileViewName | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "speaker" || value === "fan" ? value : null;
}

/** A profile path with its view forced (`/profiles/sama?v=fan`). */
export function withProfileView(path: string, view: ProfileViewName): string {
  return `${path}${path.includes("?") ? "&" : "?"}${PROFILE_VIEW_PARAM}=${view}`;
}

/**
 * WHICH VIEW RENDERS AT THIS PROFILE'S URL.
 *
 * Precedence, highest first:
 * 1. `forced` — the visit's `?v=` (App Router page only). It overrides
 *    everything, the admin's choice included: it is the linking context
 *    saying how this person should be seen right now.
 * 2. `page_config.view_override` — an admin's explicit "always show this one
 *    as speaker/fan", set from the profile's own Admin Hub or the Manage
 *    page's Page Layout card. Absent or an unrecognised value means no
 *    override was expressed.
 * 3. `node_type` (already resolved to "kol"/"fan" by whoever loaded the
 *    profile — see lib/load-profiles.ts and pages/api/v2/profiles/[username]/
 *    index.ts, both of which fall back to determineNodeType(x_follower_count)
 *    before this runs).
 *
 * THE ONE READER. isFanProfile/isKOLProfile (utils/utils.ts) and
 * loadProfileWithActivity's isKOL branch all call this rather than comparing
 * node_type inline, so the override takes effect everywhere the view is
 * chosen — including which per-view RPCs load — with zero duplicated logic.
 * Those callers never pass `forced`, so their behaviour is unchanged.
 *
 * NO EXTRA QUERY: `page_config` already rides along on every `select("*")`
 * profile read, so checking it here costs nothing beyond a property access.
 */
/**
 * A profile's node type as the page decides its default view with: someone who has been on a show (the
 * podcast index's public appearance, P5) is a speaker, else the stored type, else by followers. The
 * gate (`services/profiles/gate.ts`) and the speaker share card (`services/shareCards/resolve.ts`)
 * both read it; `services/profiles/layout.ts` `speakerViewByDefault` is the same rule in SQL.
 */
export function resolveNodeType({ nodeType, followers, appeared }: { nodeType: string | null; followers: number | null; appeared: boolean | null }): ProfileViewKind {
  if (appeared) return NODE_TYPE_KOL;
  if (nodeType) return nodeType === NODE_TYPE_KOL ? NODE_TYPE_KOL : NODE_TYPE_FAN;
  return (followers ?? 0) >= NODE_TYPE_THRESHOLD ? NODE_TYPE_KOL : NODE_TYPE_FAN;
}

export function resolveProfileViewKind(
  profile: Pick<Profile, "page_config" | "node_type">,
  forced?: ProfileViewName | null,
): ProfileViewKind {
  if (forced === "speaker") return NODE_TYPE_KOL;
  if (forced === "fan") return NODE_TYPE_FAN;
  const override = profile.page_config?.view_override;
  if (override === "speaker") return NODE_TYPE_KOL;
  if (override === "fan") return NODE_TYPE_FAN;
  return profile.node_type === NODE_TYPE_KOL ? NODE_TYPE_KOL : NODE_TYPE_FAN;
}
