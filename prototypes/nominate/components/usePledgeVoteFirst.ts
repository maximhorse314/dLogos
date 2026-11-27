import { useCallback, useMemo, useRef, useState } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useQuickVote } from "@/hooks/useQuickVote";
import { getAuthLevel } from "@/utils/userStorage";
import { commitVote } from "./commit";
import {
  PLEDGE_TAKEOVER_COPY as COPY,
  pledgeDisplayName,
  pledgeIdentityState,
  pledgeNeedsIdentity,
  type PledgeIdentityFields,
} from "./pledgeLogic";
import type { Show, Speaker } from "./data";

/**
 * THE VERIFIED IDENTITY that has to exist before a pledge can be prepared (AR-1).
 *
 * A pledge row is keyed on a profile, and the pledge route is `requireAuth: true`. So a
 * fan who arrives with no verified identity completes the email OTP challenge first.
 * That establishes a Supabase user, the auth API links that user to the profile, and the
 * signature makes the pledge a claim about a nomination this person backs. A typed email
 * alone is never enough to own or manage money.
 *
 * WHY THE VOTE IS NOT A SIDE EFFECT HERE. Everywhere else in this codebase a vote's
 * consequences are best-effort — analytics, share images, the favourites broadcast — and
 * failing them must never fail the vote. This is the reverse: the vote is the
 * PRECONDITION, so its failure fails the submission with a sentence rather than being
 * swallowed and letting the fan meet a 401 on the payment step.
 *
 * WHY IT RUNS AT "CONTINUE TO PAYMENT" RATHER THAN AT "CONFIRM PLEDGE". The pay step
 * arms `preparePledgeIntent`, which is authenticated AND enforces the server's own
 * has-voted gate (`pledge.ts`, P5-R2's server half) before it will create a draft or
 * touch Stripe. Both of those need the vote to already exist, so the only order that
 * works is: identity, vote, prepare, consent, card. Deferring the vote to the card
 * submit would put the prepare in front of it and the server would refuse — the vote
 * gate is left standing on purpose, and this is what satisfies it rather than
 * weakening it.
 *
 * THE WRITE GOES THROUGH THE ONE VOTE CHOKEPOINT (`commitVote` ->
 * `lib/nomination/postNominationSignature`), so a pledge-path vote carries the same
 * analytics event, the same Meta Pixel Lead, the same favourites broadcast and the same
 * share-image refresh as every other vote on the platform. A second signatures POST
 * here would be the fragmentation that chokepoint exists to end.
 *
 * IT IS IDEMPOTENT, AND IT IS ALSO SKIPPED. Two different guarantees, and the second one
 * is the fix for a live defect:
 *
 *  - SKIPPED. `ensure` reads whether this fan's signature already exists and, when it
 *    does, writes nothing and reports success. The requirement is "a vote exists", not
 *    "this request created one". Writing anyway is not free: a pledge-path vote carries
 *    `sync_existing_listing`, and against an EXISTING signature that branch of the
 *    signatures route (`signatures/index.ts`, the existing-signature block) demands a
 *    Supabase-verified profile that owns the row and answers 401 or 403 otherwise. The
 *    chokepoint turns any non-409 refusal into a throw, so an established voter met
 *    "We could not record your vote" on a vote they had already cast.
 *  - IDEMPOTENT, for the race the read cannot close. If the write goes out anyway and the
 *    server answers 409 / `already_signed`, the chokepoint reports `alreadySigned` and
 *    this hook treats it as SUCCESS. A concurrent 23505 refetches and follows the same
 *    verified path.
 */

export type PledgeVoteFirstStatus = "idle" | "working" | "done" | "failed";

export interface UsePledgeVoteFirstArgs {
  speaker: Speaker | null;
  show: Show | null;
  /** The one public-name toggle, which governs this write and the pledge's alike. */
  isPublic: boolean;
  /**
   * Whether this entry has a pledge stage at all. The hook is mounted by every entry, so
   * without it the has-voted read would go out on journeys that never pledge. Only the
   * READ is gated: `ensure` is unreachable from those entries anyway, and a read that did
   * not run answers "no vote known", which writes — the safe direction.
   */
  enabled?: boolean;
  /** Fires once the signature is genuinely recorded (or already existed). */
  onVoted?: (speaker: Speaker, show: Show) => void;
}

export function usePledgeVoteFirst({
  speaker,
  show,
  isPublic,
  enabled = true,
  onVoted,
}: UsePledgeVoteFirstArgs) {
  const { userInfo, isLoaded } = useAuthState();
  const [status, setStatus] = useState<PledgeVoteFirstStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  /** Guards a double press of Continue against writing two signatures. */
  const inFlight = useRef(false);

  /*
   * DOES A VOTE ALREADY EXIST? Read here, at the seam that would otherwise write one.
   *
   * `useQuickVote` READ-ONLY, which is its sanctioned use (d12) — its write methods are the
   * deprecated second vote path (g122) and are not touched. It is the same key
   * `usePledgeVoteGate` builds, so SWR dedupes the two into one request: this is not a
   * second read, it is the same read placed where the decision is made.
   *
   * WHY HERE AND NOT ONLY AT THE CALL SITE. The flow's gate LATCHES its first resolved
   * answer so the step cannot rearrange itself mid-form, which is right for what the step
   * SAYS and wrong for what it WRITES: a gate that resolved before the read landed keeps
   * saying "needs-vote" for a fan who has voted, and the write that follows is the one the
   * server refuses. This read is unlatched, so the write is decided on the freshest answer
   * available at the moment Continue is pressed.
   *
   * A read that could not run answers `false`, which writes — the safe direction, since the
   * write is idempotent and the server gate is the backstop.
   */
  const { hasVoted } = useQuickVote({
    podcastId: show?.id ?? undefined,
    xHandle: speaker?.handle ?? undefined,
    enabled: Boolean(enabled && isLoaded && userInfo?.email && show?.id && speaker?.handle),
  });

  /**
   * Make sure a vote exists. Typed fields are accepted only after the caller completes
   * the OTP challenge and passes the explicit verified capability.
   *
   * Returns whether the flow may advance. `false` always leaves a sentence in `message`.
   */
  const ensure = useCallback(
    async (
      fields: PledgeIdentityFields | null,
      options: { verifiedIdentity?: boolean } = {}
    ): Promise<boolean> => {
      if (!speaker || !show) {
        setStatus("failed");
        setMessage(COPY.votingUnresolvable);
        return false;
      }
      if (inFlight.current) return false;

      /*
       * A VOTE THAT ALREADY EXISTS SATISFIES THE PRECONDITION, so nothing is written.
       *
       * Placed before the in-flight guard and before any state change: there is no request
       * to guard and no "Recording your vote" to show for a vote recorded weeks ago. The
       * status goes straight to `done`, which is what freezes the public-name toggle — the
       * listing on an existing signature is not this flow's to change (the endpoint will
       * not update it), so offering the choice would be offering something that cannot
       * happen.
       */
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
        /*
         * The typed fields win over anything held, because they are what the fan just
         * told us. A signed-in fan types nothing and their stored identity is used.
         */
        const typed = fields ? pledgeIdentityState(fields) : null;
        const identity = typed?.value ?? null;

        if (fields && !identity) {
          // The step gates Continue on the same validator, so this is belt and braces
          // rather than the fan's first feedback.
          setStatus("failed");
          setMessage(COPY.votingFailed);
          return false;
        }

        if (identity && !options.verifiedIdentity) {
          // An email string is identity data, not authentication. The caller must finish
          // the OTP challenge before this hook can create or reuse a money-owning profile.
          setStatus("failed");
          setMessage(COPY.identityVerificationRequired);
          return false;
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
          // A pledge is not a comment. The vote is cast bare and "Add your voice" is
          // still there afterwards, rather than this step growing a second purpose.
          comment: "",
          user: { email, first_name: firstName, last_name: lastName },
          listing: {
            isPublic,
            displayName: pledgeDisplayName({ firstName, lastName }, isPublic),
            // Verified by the OTP step above, so the route may align an existing
            // signature's listing with this pledge's choice.
            syncExisting: true,
          },
        });

        /*
         * `ok` COVERS `alreadySigned`, deliberately and explicitly: the chokepoint reports
         * a 409 (and an `already_signed` body on installations that answer 4xx) as a
         * successful post, because the fan asked for a vote to exist and one does. Only a
         * request that failed to establish that is a failure.
         */
        if (outcome.ok) {
          setStatus("done");
          setMessage(null);
          onVoted?.(speaker, show);
          return true;
        }

        setStatus("failed");
        /*
         * An auth refusal is the one failure whose remedy is not "try again": the address
         * has to be proved before a vote can be written under it, so it is named as that
         * rather than swept into the generic sentence.
         */
        if (outcome.reason === "needs-auth") {
          setMessage(COPY.identityVerificationRequired);
          return false;
        }
        /*
         * "unresolvable" is the one reason with its own sentence, because it is the one a
         * retry cannot fix. `needs-review` folds into it deliberately: it is only
         * produced for a speaker pulled out of web search, and `canPledgeFor` degrades a
         * pledge entry for such a speaker to the full journey, so it cannot be reached
         * from here. A string for an unreachable branch is a string nothing polices.
         */
        setMessage(
          outcome.reason === "unresolvable" || outcome.reason === "needs-review"
            ? COPY.votingUnresolvable
            : COPY.votingFailed
        );
        return false;
      } catch (error) {
        console.error("[usePledgeVoteFirst] could not record the vote:", error);
        setStatus("failed");
        setMessage(COPY.votingFailed);
        return false;
      } finally {
        inFlight.current = false;
      }
    },
    [speaker, show, isPublic, userInfo, onVoted, hasVoted]
  );

  /**
   * What the session already knows about this fan, or null when it knows nothing.
   *
   * A shallow session carries the name and email from the vote they cast, so the fields
   * can open prefilled instead of asking them to retype what we hold — and the code is
   * then sent to the address their existing signature is keyed on. It reads the same
   * `userInfo` that `ensure` falls back to, so the prefilled email and the one a vote
   * would be written under cannot disagree.
   */
  const knownIdentity = useMemo<PledgeIdentityFields | null>(() => {
    if (!isLoaded || !userInfo?.email) return null;
    return {
      firstName: userInfo.first_name ?? "",
      lastName: userInfo.last_name ?? "",
      email: userInfo.email,
    };
  }, [isLoaded, userInfo?.email, userInfo?.first_name, userInfo?.last_name]);

  return {
    status,
    /** A sentence to render, or null. Never a generic over a real one. */
    message,
    working: status === "working",
    knownIdentity,
    /**
     * Must the step ask who is pledging, and email them a code?
     *
     * ONLY FOR A VISITOR WITH NO SESSION. The rule and the reason it is not
     * `supabase_user_id` live in `pledgeNeedsIdentity`; the short version is that a card
     * cannot be saved against an unproved address, and a fan who is signed in has already
     * proved one at the auth layer.
     */
    needsIdentity: pledgeNeedsIdentity({ isLoaded, authLevel: getAuthLevel(userInfo) }),
    /**
     * Does a signature already exist for this fan and this pairing?
     *
     * Exposed because it is a fact about the fan the step may want to state, not only a
     * decision `ensure` makes privately. False also means "not known", which is why
     * nothing renders a claim from it.
     */
    hasExistingVote: hasVoted,
    ensure,
  };
}
