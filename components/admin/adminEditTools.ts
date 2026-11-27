// components/admin/adminEditTools.ts
//
// Which of the Admin Hub's tools THIS page's pencil can actually open.
//
// The hub's Tools section is the pencil's dropdown re-homed (spec §9), and every
// one of those items opens a modal that AdminEditButton owns. So the hub does not
// re-mount any of them: it asks the pencil to open its own. This module is the
// map, kept pure so the gates can be asserted without rendering a 5,000-line page.
//
// TWO RULES IT EXISTS TO HOLD:
//
// 1. THE GATES ARE THE DROPDOWN'S OWN. Each id below is available exactly when the
//    matching DropdownMenuItem renders. A hub button for an item the pencil is
//    hiding would be a control that opens a modal the page deliberately withheld —
//    on a nomination page the Manage gate is the X-less-nominee guard, and
//    "un-gated in the hub" would mean editing ANOTHER nominee's rows.
//
// 2. THE TOGGLES ARE NOT HERE. `toggle-pledges` / `toggle-boost` are live switches
//    in the pencil, showing and setting current state. A hub button can only fire
//    an intent, so it could not say whether pledging is on — and a control labelled
//    "Enable pledges" that silently disables them is worse than no control. They
//    stay on the pencil, and the hub's registry entries for them go unlisted on a
//    live page (see `HubToolHost` in the hub's types).

export type AdminToolId =
  | "seed"
  | "manage"
  | "layout"
  | "embed-media"
  | "deep-dive"
  | "hosts"
  | "sponsors"
  | "replace-photo"
  | "hosts-podcast"
  | "add-votes"
  | "add-csv"
  | "add-tweet"
  | "bulk-create";

export interface AdminToolGates {
  context: "podcast" | "speaker" | "nomination";
  hasPodcast: boolean;
  /** A nominee identity of ANY kind — profile id or handle. Seeding needs only this. */
  hasSpeakerIdentity: boolean;
  /** Something Manage's section reads can name the nominee by: a handle, or profile id + slug. */
  hasNomineeLookup: boolean;
  /** Something to key the photo upload on (slug or handle). */
  hasPhotoTarget: boolean;
  /** The speaker surface's unified Seed/Manage: needs the full profile row. */
  hasSpeakerSeeding: boolean;
  hasHostsPodcastTarget: boolean;
  /** The nomination page wired `onSeedNominationSuccess` — the seedability signal. */
  seedNomination: boolean;
  /** A non-podcast caller still wiring the legacy SeedPageModal. */
  legacySeed: boolean;
  layoutEdit: boolean;
  manageHosts: boolean;
  manageSponsors: boolean;
  embedMedia: boolean;
  /** The Add Votes item's whole gate: the flag AND a podcast AND a nominee. */
  addVotes: boolean;
  addVoterCSV: boolean;
  addVoterTweet: boolean;
  bulkNominations: boolean;
}

export function availableAdminTools(g: AdminToolGates): AdminToolId[] {
  const nomination = g.context === "nomination";
  const podcast = g.context === "podcast";
  const speaker = g.context === "speaker";
  const nominationSeeding = nomination && g.seedNomination && g.hasPodcast;

  const can: Record<AdminToolId, boolean> = {
    seed:
      (nominationSeeding && g.hasSpeakerIdentity) ||
      (podcast && g.hasPodcast) ||
      (speaker && g.hasSpeakerSeeding) ||
      g.legacySeed,
    manage:
      (nominationSeeding && g.hasNomineeLookup) ||
      (podcast && g.hasPodcast) ||
      (speaker && g.hasSpeakerSeeding),
    layout: g.layoutEdit,
    // The podcast page's unified Manage modal owns clips and deep dives, so the
    // pencil hides both there.
    "embed-media": g.embedMedia && !podcast,
    "deep-dive": g.embedMedia && !podcast,
    hosts: g.manageHosts,
    sponsors: g.manageSponsors,
    "replace-photo": g.hasPhotoTarget,
    "hosts-podcast": speaker && g.hasHostsPodcastTarget,
    "add-votes": g.addVotes,
    "add-csv": g.addVoterCSV,
    "add-tweet": g.addVoterTweet,
    "bulk-create": g.bulkNominations,
  };

  return (Object.keys(can) as AdminToolId[]).filter((id) => can[id]);
}
