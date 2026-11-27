import { callService } from "@/lib/services/callService";
import { listHiddenPairs, type HiddenPair } from "@/services/nominations";

/**
 * HIDDEN NOMINATIONS WHERE SQL CANNOT LEAVE THEM OUT (service map X4). An admin hides a nomination
 * with `podcast_nomination_metadata.page_config.hidden` (its page is a 404 for visitors and fans).
 * Drizzle reads leave such a pair out in SQL (`notHidden`, `services/nominations/hidden.ts`); the
 * reads that remain outside it (the frozen pledge reads, Spin's built pool) drop the pairs with
 * these, matched by profile id or slug. Deleted once those reads are on Drizzle.
 */

export type HiddenNomination = HiddenPair;

/** The hidden pairs (`nominations.listHiddenPairs`); throws on failure, as the rankings do. */
export async function loadHiddenNominations(): Promise<HiddenNomination[]> {
  return (await callService(listHiddenPairs, undefined)).data;
}

export const pairKey = (podcastId: string, nomineeProfileId: string) => `${podcastId}:${nomineeProfileId}`;

/** Is (show, guest) a hidden pair? The show by id or slug, the guest by profile id or slug. */
export function isHidden(hidden: readonly HiddenNomination[], show: { id?: string; slug?: string }, guest: string | null | undefined): boolean {
  const g = String(guest ?? "").trim().toLowerCase();
  if (!g) return false;
  return hidden.some(
    (h) =>
      ((show.id && h.podcastId === show.id) || (show.slug && h.podcastSlug === show.slug)) &&
      (h.nomineeProfileId === guest || (h.nomineeSlug !== null && h.nomineeSlug.toLowerCase() === g)),
  );
}

/** Does this link go to a hidden pair's page (`/podcasts/<show slug>/guests/<guest slug>`)? */
export function hiddenHref(hidden: readonly HiddenNomination[], href: string): boolean {
  const [, podcastSlug, guest] = href.split("?")[0].match(/^\/podcasts\/([^/]+)\/guests\/([^/]+)/) ?? [];
  return Boolean(podcastSlug) && isHidden(hidden, { slug: podcastSlug }, guest);
}

/** One show's hidden pairs (`by: "podcast"`) or one person's (`by: "nominee"`). */
export async function loadHiddenNominationsOf(by: "podcast" | "nominee", id: string): Promise<HiddenNomination[]> {
  return (await loadHiddenNominations()).filter((h) => (by === "podcast" ? h.podcastId : h.nomineeProfileId) === id);
}
