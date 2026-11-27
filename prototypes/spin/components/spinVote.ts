import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import { SPIN_SURFACE, voteTarget, type SpinVoteOutcome } from "@/lib/spin/spinVote";
import type { SpinLanding } from "@/lib/spin/types";

export * from "@/lib/spin/spinVote";

/* The prototype's own vote path (the retired signatures route); production votes through `castVoteAction`. */

export interface SpinVoter {
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
}

/**
 * Cast the vote, with the fan's why in the same request (a comment added in a
 * second call misses the Slack alert, which reads the row as it is inserted:
 * g99). Returns a reason instead of throwing: each failure asks the screen
 * for something different.
 */
export async function castSpinVote(
  landing: SpinLanding,
  voter: SpinVoter | null,
  comment: string,
  /** Where the vote came from, on its analytics event. Swipe shares this path with its own surface. */
  surface: string = SPIN_SURFACE
): Promise<SpinVoteOutcome> {
  if (!voter?.email) return { ok: false, reason: "needs-auth" };
  const target = voteTarget(landing);
  if (!target) return { ok: false, reason: "unresolvable" };
  try {
    const result = await postNominationSignature(
      target,
      {
        email: voter.email,
        first_name: voter.first_name ?? undefined,
        last_name: voter.last_name ?? undefined,
        username: voter.username ?? undefined,
      },
      { comment: comment.trim() || undefined, isPublic: true, surface }
    );
    return {
      ok: true,
      alreadySigned: result.alreadySigned,
      number: result.signature?.signature_number ?? null,
      signatureId: result.signature?.id ?? null,
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

