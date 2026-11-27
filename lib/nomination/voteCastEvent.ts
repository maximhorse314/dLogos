import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

/** A vote's pair as the browser names it: the speaker and the show. */
export interface SignatureTarget {
  speaker: UserIdentity;
  podcast: Podcast;
}

/**
 * A vote was just counted. The vote's caller (Spin, Swipe, the onboarding deck, the legacy boards' Vote buttons)
 * announces it, and a board on the page shows it at once: the row's count steps up and
 * the row glows, instead of waiting for the board's next refetch (hooks/useJustVoted.ts).
 *
 * Swipe counts a vote on screen the moment the fan swipes and writes it a few seconds later, so the fan can take it
 * back. It announces the vote as `pending` at the swipe, and retracts it if the fan undoes it or the write fails.
 */
export const NOMINATION_VOTE_CAST_EVENT = "dlogos:nomination-vote-cast";
export const NOMINATION_VOTE_UNCAST_EVENT = "dlogos:nomination-vote-uncast";

export interface NominationVoteCast {
  podcastId: string;
  podcastName: string;
  podcastSlug: string;
  podcastImageUrl: string | null;
  /** The nominee's profile slug; null only for a legacy target that carries a handle alone. */
  nomineeSlug: string | null;
  /** "@lowercase", or null for an X-less nominee. */
  nomineeXHandle: string | null;
  nomineeName: string;
  nomineeImageUrl: string | null;
  /** Counted on screen but not written yet (Swipe's undo window). A board shows it and refetches once it is written. */
  pending?: boolean;
}

/** What a board needs to show a vote, from the target the vote is written against. */
export function voteCastOf(target: SignatureTarget): NominationVoteCast {
  const handle = target.speaker.x_handle?.replace(/^@/, "").toLowerCase();
  return {
    podcastId: target.podcast.id,
    podcastName: target.podcast.name,
    podcastSlug: target.podcast.slug,
    podcastImageUrl: target.podcast.image_url ?? null,
    nomineeSlug: target.speaker.slug ?? null,
    nomineeXHandle: handle ? `@${handle}` : null,
    nomineeName:
      `${target.speaker.first_name ?? ""} ${target.speaker.last_name ?? ""}`.trim() || (handle ? `@${handle}` : target.speaker.slug ?? ""),
    nomineeImageUrl: target.speaker.image_url ?? null,
  };
}

export function announceVoteCast(cast: NominationVoteCast): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<NominationVoteCast>(NOMINATION_VOTE_CAST_EVENT, { detail: cast }));
}

/** A vote shown as pending that will not be written after all (undone, or its write failed). */
export function announceVoteUncast(cast: NominationVoteCast): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<NominationVoteCast>(NOMINATION_VOTE_UNCAST_EVENT, { detail: cast }));
}
