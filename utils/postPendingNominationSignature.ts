import type { PendingNominationSign } from "@/utils/pendingNominationSign";
import { castVoteAction } from "@/app/_shared/votes/actions";
import { afterVoteInBrowser, referrerCode } from "@/app/_shared/votes/voteInBrowser";

/**
 * Casts the vote a pending-sign intent names, resumed after an OAuth round-trip (the X and Google
 * sign-in callbacks), through the shared vote action (`castVoteAction`, surface `oauth_resume`).
 * The vote is the signed-in fan's: the identity cookie the sign-in just set, never an address
 * from the browser. Still an in-app vote: the provider is how the fan signed in, not where the
 * vote came from. An address that had already voted is success. Throws with the user message
 * when the vote did not land.
 */
export async function postPendingNominationSignature(
  pending: PendingNominationSign,
  user: { first_name: string; last_name: string },
): Promise<void> {
  if (!pending.podcastSlug || !pending.guestSlug) throw new Error("This pairing can't be voted for yet.");
  const result = await castVoteAction({
    podcast: pending.podcastSlug,
    guest: pending.guestSlug,
    web: null,
    comment: pending.comment?.trim() ?? "",
    firstName: user.first_name,
    lastName: user.last_name,
    username: null,
    referrerCode: referrerCode(),
    isPublic: pending.isPublic,
    surface: "oauth_resume",
  });
  if (!result.success || !result.data) throw new Error(result.message);
  afterVoteInBrowser(result.data, { id: pending.podcastId, slug: pending.podcastSlug });
}
