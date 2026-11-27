import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";
import type { TeaserNomination } from "@/services/discovery/teaserTypes";
import { artThumb } from "./hooks";
import { identityToSpeaker, podcastObjectToShow, type LiveShow, type LiveSpeaker } from "./liveData";
import type { TeaserPair } from "./SocketTeaser";

/**
 * The teaser API's nominations as the sockets' rotating pairs. The face is the
 * curated public/faces photo (same-origin, no proxy); the show plate is the
 * real artwork, sized down. A pair with no artwork is dropped: a teaser with
 * one half blank shows nothing about what goes there.
 */
export function toTeaserPairs(nominations: TeaserNomination[] | undefined): TeaserPair[] {
  return (nominations ?? [])
    .filter((n) => n.face && n.show.imageUrl)
    .map((n) => ({
      key: n.key,
      speakerSrc: n.face,
      showSrc: artThumb(n.show.imageUrl as string, 440),
      speakerName: n.speaker.name,
      showName: n.show.name,
      nomination: n,
    }));
}

/**
 * A rotating pair as the engage quick-vote target (what the landing hero's
 * "Vote now" hands the flow). Image URLs stay RAW; the flow resolves them.
 */
export function teaserVoteTarget(n: TeaserNomination): SignatureTarget {
  const [first, ...rest] = n.speaker.name.trim().split(/\s+/);
  return {
    speaker: {
      id: n.speaker.profileId,
      x_handle: n.speaker.handle ?? undefined,
      slug: n.speaker.slug ?? undefined,
      first_name: first,
      last_name: rest.join(" ") || undefined,
      image_url: n.speaker.imageUrl || undefined,
    },
    podcast: {
      id: n.show.id,
      slug: n.show.slug,
      name: n.show.name,
      image_url: n.show.imageUrl || undefined,
    } as SignatureTarget["podcast"],
  };
}

/** A rotating pair as the flow's own picks (what the modal and /nominate fill the sockets with). */
export function teaserPicks(n: TeaserNomination): { speaker: LiveSpeaker; show: LiveShow } | null {
  const target = teaserVoteTarget(n);
  const speaker = identityToSpeaker(target.speaker);
  const show = podcastObjectToShow(target.podcast);
  return speaker && show ? { speaker, show } : null;
}
