// components/admin/hub/access.ts
//
// Which rail sections a hub shows, for which viewer. ONE place, read by the rail
// (AdminHubModal) and by every cross-section button (Overview's Seed, Share
// Cards' "Use in composer"), so a button can never lead to a section the rail
// hid. The server gates are the real boundary; this only keeps the UI honest.
import { useHubData } from "./HubDataSourceContext";
import { seedAvailableFor, manageAvailableFor } from "./sections/seedManageContext";
import type { HubEntity, HubSectionId, HubViewer } from "./types";

/**
 * What a podcast manager's hub leaves out: everything else an admin has on the
 * page, a manager has too. Milestones and Composer post from dLogos's own X
 * account, so their routes stay admin-only (`requireAdmin`) until a manager can
 * link their own account to post from. Causes decide where pledged money goes,
 * and the beneficiaries route is `requireAdmin` too.
 */
export const MANAGER_HIDDEN_SECTIONS: readonly HubSectionId[] = ["milestones", "compose", "causes", "catalysts"];

/**
 * Causes are pledge recipients: a nomination's own, or a podcast's defaults that every
 * nomination on the show without its own falls back to. So the section is offered on
 * nominations and podcasts, never on a speaker. Catalysts, the people invited to champion a
 * nomination, are offered on nominations only, and to admins only for the same reason.
 * A manager never gets it: the beneficiaries route is
 * `requireAdmin` (dLogos admins only), and a tab whose every call answers 403
 * reads as a broken hub. `viewer` is the server's answer
 * (`/api/v2/admin/hub/access`), and in fan view the hub is not mounted at all.
 */
export function hiddenSectionsFor(entity: HubEntity, viewer: HubViewer): HubSectionId[] {
  const hidden = new Set<HubSectionId>(viewer === "manager" ? MANAGER_HIDDEN_SECTIONS : []);
  if (entity.kind !== "nomination" && entity.kind !== "podcast") hidden.add("causes");
  // A catalyst champions one nomination, and the catalysts route is `requireAdmin`.
  if (entity.kind !== "nomination") hidden.add("catalysts");
  if (!seedAvailableFor(entity)) hidden.add("seed");
  if (!manageAvailableFor(entity)) hidden.add("manage");
  return Array.from(hidden);
}

/** Is this section on the rail for the hub that is open? */
export function useHubSectionAvailable(id: HubSectionId): boolean {
  const { entity, viewer } = useHubData();
  return !hiddenSectionsFor(entity, viewer).includes(id);
}
