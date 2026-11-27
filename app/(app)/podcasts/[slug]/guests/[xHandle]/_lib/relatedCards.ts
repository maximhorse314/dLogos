import type { NominationCardData } from "@/lib/nomination/nominationCardData";
import { extractNameFromXHandle, generateDisplayName, generateGuestPath } from "@/utils/utils";
import type { NominationDiscovery } from "./types";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * The Related section's two card lists — the Pages route's
 * `realMoreVoicesOnPodcast` / `realWhereElseShouldAppear` memos as one pure
 * function. Two deliberate fixes over the original: "Where else" links are
 * slug-first (the original built `/guests/<handle>`, an empty segment for an
 * X-less nominee), and card ids fall back to the profile id so X-less rows
 * don't collide on `…-null`.
 */
export function buildRelatedCards({
  podcast,
  nominee,
  xHandle,
  discovery,
}: {
  podcast: any;
  nominee: any;
  /** The nominee's handle without "@", when they have one. */
  xHandle: string | null;
  discovery: NominationDiscovery;
}): { moreVoicesOnPodcast: NominationCardData[]; whereElseShouldAppear: NominationCardData[] } {
  return {
    moreVoicesOnPodcast: moreVoices(podcast, discovery.otherNominees),
    whereElseShouldAppear: whereElse(podcast, nominee, xHandle, discovery.crossPodcastVotes),
  };
}

function moreVoices(podcast: any, otherNominees: any[]): NominationCardData[] {
  if (!podcast || !otherNominees?.length) return [];

  const podcastImage = imageUrlOr(podcast.image_url, "");

  return otherNominees
    .slice(0, 3)
    .map((nom): NominationCardData | null => {
      // X-less rows with no slug have no page to link to — drop them.
      const href = generateGuestPath(podcast.slug, { slug: nom.nominee?.slug, x_handle: nom.x_handle });
      if (!href) return null;

      const nomineeName = nom.nominee ? generateDisplayName(nom.nominee) : extractNameFromXHandle(nom.x_handle || "");
      return {
        id: `${podcast.id}-${nom.nominee?.id ?? nom.x_handle}`,
        speakerName: nomineeName,
        speakerImage: imageUrlOr(nom.nominee?.image_url, ""),
        podcastName: podcast.name,
        podcastImage,
        podcastId: podcast.id,
        speakerHandle: (nom.x_handle || "").replace("@", ""),
        description: `Help bring ${nomineeName} to ${podcast.name}`,
        votes: nom.votes_count || 0,
        href,
      };
    })
    .filter((card): card is NominationCardData => card !== null);
}

function whereElse(podcast: any, nominee: any, xHandle: string | null, crossPodcastVotes: any[]): NominationCardData[] {
  if (!nominee || !podcast || !crossPodcastVotes?.length) return [];

  const nomineeName = generateDisplayName(nominee);
  const nomineeImage = imageUrlOr(nominee.image_url, "");
  const speakerHandle = (xHandle || "").toLowerCase();

  return crossPodcastVotes
    .filter((nom) => nom.podcast && nom.podcast_id !== podcast.id)
    .sort((a, b) => (b.votes_count ?? 0) - (a.votes_count ?? 0))
    .slice(0, 3)
    .map((nom): NominationCardData | null => {
      const pod = nom.podcast;
      const href = generateGuestPath(pod.slug, { slug: nominee.slug, x_handle: xHandle });
      if (!href) return null;
      return {
        id: `${pod.id}-${nominee.id ?? speakerHandle}`,
        speakerName: nomineeName,
        speakerImage: nomineeImage,
        podcastName: pod.name,
        podcastImage: imageUrlOr(pod.image_url, ""),
        podcastId: pod.id,
        speakerHandle,
        description: `Vote to see ${nomineeName} on ${pod.name}`,
        votes: nom.votes_count ?? 0,
        href,
      };
    })
    .filter((card): card is NominationCardData => card !== null);
}
