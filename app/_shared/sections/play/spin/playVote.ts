import { getUserInfo } from "@/utils/userStorage";
import { announceVoteCast, voteCastOf } from "@/lib/nomination/voteCastEvent";
import { voteTarget, type SpinVoteOutcome } from "@/lib/spin/spinVote";
import type { SpinLanding } from "@/lib/spin/types";
import { castVoteAction } from "@/app/_shared/votes/actions";
import { afterVoteInBrowser, referrerCode } from "@/app/_shared/votes/voteInBrowser";

/**
 * A Spin or Swipe yes, written through the site's one vote action (`castVoteAction`, the nominate
 * flow's), with the fan's why in the same request (the Slack alert reads the row as it is inserted,
 * g99) and the play surface on its server-side event. A pairing nobody asked for yet becomes a real
 * nomination here. Returns a reason instead of throwing: each failure asks the screen for something
 * different.
 */
export async function castPlayVote(landing: SpinLanding, comment: string, surface: string): Promise<SpinVoteOutcome> {
  const voter = getUserInfo();
  if (!voter?.email) return { ok: false, reason: "needs-auth" };
  const target = voteTarget(landing);
  if (!target?.speaker.slug || !target.podcast.slug) return { ok: false, reason: "unresolvable" };
  const result = await castVoteAction({
    podcast: target.podcast.slug,
    guest: target.speaker.slug,
    web: null,
    comment: comment.trim(),
    firstName: voter.first_name ?? "",
    lastName: voter.last_name ?? "",
    username: voter.username ?? null,
    referrerCode: referrerCode(),
    surface,
  }).catch(() => null);
  if (!result?.success || !result.data) {
    if (result?.error === "sign_in") return { ok: false, reason: "needs-auth" };
    if (result?.error === "nominee_unresolvable") return { ok: false, reason: "unresolvable" };
    return { ok: false, reason: "failed" };
  }
  afterVoteInBrowser(result.data, { id: target.podcast.id, slug: target.podcast.slug });
  // Every board on the page shows a new vote at once (hooks/useJustVoted.ts).
  if (!result.data.alreadySigned) announceVoteCast(voteCastOf(target));
  return { ok: true, alreadySigned: result.data.alreadySigned, number: result.data.signatureNumber, signatureId: result.data.signatureId };
}
