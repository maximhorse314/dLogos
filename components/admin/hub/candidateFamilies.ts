// components/admin/hub/candidateFamilies.ts
//
// The gallery's tiles per entity kind, read from the share-image registry
// (`lib/share-templates/registry.ts`) and built by its fact builders
// (`builders.ts`): the hub keeps no list of its own. Shared by the live source and
// the mock (the prod snapshot), so the two cannot disagree about what the gallery
// holds. The podcast and speaker compositions are the public share sections' own
// (`lib/share-templates/shared/families.ts`), re-exported.
//
// Every page-scope entry of the nomination is a tile (the five tones, the link
// cards, the preview-only families). Not in the gallery:
// - fan entries (one fan's comment, vote, pledge, boost): drawn per invite code, and
//   the hub has no fan;
// - `nomination.pitch`: Spin's pitch, whose words come from the spin pool, so a tile
//   would have to invent them.

import { shareImageEntry, shareImagesOf, type ShareImageKey } from "@/lib/share-templates/registry";
import { buildShareImage, type NominationFacts } from "@/lib/share-templates/builders";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import { podcastFamilies, speakerFamilies } from "@/lib/share-templates/shared/families";
import type { HubCandidateFamily } from "./types";

export { podcastFamilies, speakerFamilies };

const NOT_IN_GALLERY: ReadonlySet<ShareImageKey> = new Set<ShareImageKey>(["nomination.pitch"]);

/**
 * A nomination page's facts plus the pledging display gate.
 *
 * `pledgingUi` is `lib/pledging/pledgingUi.ts`'s answer, passed in because that
 * module answers through a hook. False: the money families are not offered at all
 * (absent, not withheld), because on a host where pledging is dark their existence
 * is not a fact an admin should be shown.
 */
export type NominationFamilyParts = NominationFacts & { pledgingUi: boolean };

/** The outcome facts (confirmed, episode, video, journey) have no live source today. */
export const EMPTY_OUTCOME_PARTS: Pick<NominationFacts, "confirmedOn" | "episode" | "video" | "priorShows"> = {
  confirmedOn: null,
  episode: { episodeTitle: null, thumbnailUrl: null },
  video: { thumbnailUrl: null, fan: null },
  priorShows: [],
};

/** No pledge position: production's own state while pledging is dark. The founding ask still stands. */
export const EMPTY_PLEDGE_PARTS: Pick<NominationFacts, "pledge" | "pledgeBacker"> = {
  pledge: { totalAmountCents: null, backerCount: null, backers: [], privateBackerCount: null, beneficiary: null },
  pledgeBacker: { amountLabel: null, backerName: null },
};

export function nominationFamilies({ pledgingUi, ...facts }: NominationFamilyParts): HubCandidateFamily[] {
  // What the server's draw reads for a nomination (services/shareCards/draw/facts.ts).
  const serverFacts: NominationFacts = { card: facts.card, customTitle: facts.customTitle };
  return shareImagesOf("nomination", { scope: "page" })
    .filter((key) => !NOT_IN_GALLERY.has(key))
    .filter((key) => pledgingUi || !shareImageEntry(key).template.startsWith("nomination-pledge"))
    .map((key) => {
      const item = buildShareImage(key, facts);
      const composable = candidateAvailability(buildShareImage(key, serverFacts)).available;
      return { id: key.slice("nomination.".length), kind: item.kind, label: shareImageEntry(key).label, item, composable };
    });
}
