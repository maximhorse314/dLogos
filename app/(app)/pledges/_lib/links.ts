import { generateGuestPath } from "@/utils/utils";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";

/**
 * Where a pledge's controls lead, from the dashboard's own helpers
 * (`guestPath`, `nominationHref`, `pledgeEntryHref`) with one change: the
 * nominee is addressed by SLUG. `PledgeContract` carries only
 * `nominee_profile_id` and the legacy handle, so the dashboard resolves the
 * slugs once per list (`actions.ts` → `loadNomineeSlugs`) and every href here
 * prefers them; the handle stays the fallback while that read is in flight or
 * for a profile with no slug (migration §16: key people by id, link by slug).
 * Canonical paths — callers link through `SiteLink`.
 */

export interface PledgeLinkFields {
  podcast_slug: string;
  guest_x_handle?: string | null;
}

export function guestPath(pledge: PledgeLinkFields, nomineeSlug: string | null): string | null {
  return generateGuestPath(pledge.podcast_slug, { slug: nomineeSlug, x_handle: pledge.guest_x_handle ?? null });
}

/** "View campaign": the nomination, or the show for a podcast-level pledge. */
export function nominationHref(pledge: PledgeLinkFields, nomineeSlug: string | null): string {
  return guestPath(pledge, nomineeSlug) ?? `/podcasts/${pledge.podcast_slug}`;
}

/** The card's "Pledge more": the nomination page landing on its pledge flow
 *  (`#pledge`, which both routers' nomination pages honour). No hash on the
 *  show-level fallback — nothing there consumes it. */
export function pledgeEntryHref(pledge: PledgeLinkFields, nomineeSlug: string | null): string {
  const guestUrl = guestPath(pledge, nomineeSlug);
  return guestUrl ? `${guestUrl}#pledge` : `/podcasts/${pledge.podcast_slug}`;
}

/**
 * The detail pane's "Change pledge" / "Start a new pledge": the Pages
 * dashboard opened the pledge takeover in place (`ENGAGE_INTENTS.PLEDGE`). The
 * App Router's takeover is the `/nominate` flow, entered on its pledge
 * step for this pair and returning here. It needs the nominee's slug (the flow
 * takes no handles), so it is null until that is known — the caller falls
 * back to `pledgeEntryHref`.
 */
export function pledgeFlowHref(pledge: PledgeLinkFields, nomineeSlug: string | null): string | null {
  if (!nomineeSlug) return null;
  return nominateFlowHref({
    entry: "pledge",
    podcast: pledge.podcast_slug,
    guest: nomineeSlug,
    returnTo: "/pledges",
  });
}
