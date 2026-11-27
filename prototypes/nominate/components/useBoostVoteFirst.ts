import { useCallback, useRef, useState } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useQuickVote } from "@/hooks/useQuickVote";
import { shallowLoginEmail } from "@/utils/auth/shallowLoginEmail";
import { commitVote } from "./commit";
import { BOOST_TAKEOVER_COPY as COPY } from "./boostLogic";
import {
  pledgeDisplayName,
  pledgeIdentityState,
  type PledgeIdentityFields,
} from "./pledgeLogic";
import type { Show, Speaker } from "./data";

/**
 * The vote a boost is keyed to, written at "Continue to payment" (t123).
 *
 * `usePledgeVoteFirst`'s twin with ONE deliberate difference, and it is the
 * product ruling this file exists for: NO OTP. A pledge saves a card that
 * dLogos charges months later off-session, so its owner needs a verified
 * account to revoke, renew and be notified — the OTP is what makes that
 * account theirs. A boost is guest checkout: the money moves now, inside
 * Stripe's own form, Stripe issues the receipt, and there is nothing to
 * revoke afterwards. So the identity a boost needs is exactly what a plain
 * vote needs, and a plain vote on dLogos has always accepted a typed name and
 * email — the shallow tier.
 *
 * FOR A VISITOR WITH NO SESSION, `ensure` therefore does what the nomination
 * page's own sign form does: `shallowLoginEmail` first (mints the profile row
 * and writes `userInfo`, so the vote, the boost row's attribution and every
 * later read agree on one profile), then the vote through the ONE chokepoint
 * (`commitVote` -> `lib/nomination/postNominationSignature`), so a boost-path
 * vote carries the same analytics, Pixel Lead, favourites broadcast and
 * share-image refresh as every other vote.
 *
 * WHY THE VOTE IS NOT A SIDE EFFECT and why it runs BEFORE checkout: same
 * reasons as the pledge hook's, stated there. A boost is a claim about a
 * nomination this fan backs; the vote is that backing. And "Continue" is the
 * fan's own act, so an abandoned checkout leaves a real vote behind — that is
 * intent, not a mistake, and votes are free.
 *
 * IDEMPOTENT AND SKIPPED, exactly as the pledge hook: an existing signature
 * satisfies the precondition with no write, and a 409 on the race counts as
 * success.
 */

export type BoostVoteFirstStatus = "idle" | "working" | "done" | "failed";

export interface UseBoostVoteFirstArgs {
  speaker: Speaker | null;
  show: Show | null;
  /** The one public-name toggle, which governs this write and the boost's listing alike. */
  isPublic: boolean;
  /** Only the boost entry reads. `ensure` is unreachable from every other entry. */
  enabled?: boolean;
  /** Fires once the signature is genuinely recorded (or already existed). */
  onVoted?: (speaker: Speaker, show: Show) => void;
}

export function useBoostVoteFirst({
  speaker,
  show,
  isPublic,
  enabled = true,
  onVoted,
}: UseBoostVoteFirstArgs) {
  const { userInfo, isLoaded } = useAuthState();
  const [status, setStatus] = useState<BoostVoteFirstStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);

  /* Read-only (d12): does a signature already exist for this fan and pair? */
  const { hasVoted } = useQuickVote({
    podcastId: show?.id ?? undefined,
    xHandle: speaker?.handle ?? undefined,
    enabled: Boolean(enabled && isLoaded && userInfo?.email && show?.id && speaker?.handle),
  });

  /**
   * Make sure a vote exists. Typed fields (a visitor with no session) mint a
   * shallow identity first; a signed-in fan passes null and their stored
   * identity is used.
   *
   * Returns whether the flow may advance. `false` always leaves a sentence.
   */
  const ensure = useCallback(
    async (fields: PledgeIdentityFields | null): Promise<boolean> => {
      if (!speaker || !show) {
        setStatus("failed");
        setMessage(COPY.votingUnresolvable);
        return false;
      }
      if (inFlight.current) return false;

      if (hasVoted) {
        setStatus("done");
        setMessage(null);
        onVoted?.(speaker, show);
        return true;
      }

      inFlight.current = true;
      setStatus("working");
      setMessage(null);

      try {
        const typed = fields ? pledgeIdentityState(fields) : null;
        const identity = typed?.value ?? null;

        if (fields && !identity) {
          setStatus("failed");
          setMessage(COPY.votingFailed);
          return false;
        }

        /*
         * THE SHALLOW MINT, for a fan we hold nothing for. The sign form does this
         * before its own vote for the same reason: the signatures route accepts
         * an unauthenticated POST, but a profile row keyed to this email is what
         * lets the boost's attribution (email -> profile) and the vote land on one
         * person instead of two. A failure here is a failure to identify the fan,
         * so it stops the submission with the same sentence a failed vote would.
         */
        if (identity && !userInfo?.email) {
          const outcome = await shallowLoginEmail({
            firstName: identity.firstName,
            lastName: identity.lastName,
            email: identity.email,
          });
          // No code step in the prototype: an email with an account signs in elsewhere.
          if (outcome.status === "code_sent") throw new Error(outcome.message);
        }

        const email = identity?.email ?? userInfo?.email ?? undefined;
        if (!email) {
          setStatus("failed");
          setMessage(COPY.votingFailed);
          return false;
        }
        const firstName = identity?.firstName ?? userInfo?.first_name ?? "";
        const lastName = identity?.lastName ?? userInfo?.last_name ?? "";

        const outcome = await commitVote({
          speaker,
          show,
          // A boost is not a comment. The vote is cast bare; "Add your voice"
          // is still there afterwards.
          comment: "",
          user: { email, first_name: firstName, last_name: lastName },
          listing: {
            isPublic,
            displayName: pledgeDisplayName({ firstName, lastName }, isPublic),
          },
        });

        if (outcome.ok) {
          setStatus("done");
          setMessage(null);
          onVoted?.(speaker, show);
          return true;
        }

        setStatus("failed");
        setMessage(
          outcome.reason === "unresolvable" || outcome.reason === "needs-review"
            ? COPY.votingUnresolvable
            : COPY.votingFailed
        );
        return false;
      } catch (error) {
        console.error("[useBoostVoteFirst] could not record the vote:", error);
        setStatus("failed");
        setMessage(COPY.votingFailed);
        return false;
      } finally {
        inFlight.current = false;
      }
    },
    [speaker, show, isPublic, userInfo, onVoted, hasVoted]
  );

  /** What the session already knows about this fan, or null. */
  const knownIdentity: PledgeIdentityFields | null =
    isLoaded && userInfo?.email
      ? { firstName: userInfo.first_name ?? "", lastName: userInfo.last_name ?? "", email: userInfo.email }
      : null;

  return {
    status,
    message,
    working: status === "working",
    knownIdentity,
    /**
     * Must the step ask who is boosting? ONLY for a visitor with no session at
     * all — any session (shallow included) already carries a name and an
     * email, which is everything a boost-path vote needs. Answers false until
     * the auth read has loaded, so the fields never flash for a signed-in fan.
     */
    needsIdentity: isLoaded && !userInfo?.email,
    hasExistingVote: hasVoted,
    ensure,
  };
}
