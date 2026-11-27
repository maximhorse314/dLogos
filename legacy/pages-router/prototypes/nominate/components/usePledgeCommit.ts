import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePodcastPledge } from "@/hooks/usePodcastPledge";
import { useNominationBeneficiary } from "@/components/podcast/pledging/useNominationBeneficiary";
import {
  commitPledge,
  createPledgeAttemptKeyStore,
  pledgeAttemptIdentity,
  preparePledgeAttempt,
  type CommitPledgeOutcome,
  type LocalPledgeMirror,
  type PledgeEventContext,
} from "@/lib/pledging/commitPledge";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";
import type { Show, Speaker } from "./data";
import type { NominateSurface } from "./NominateFlow";

/**
 * The pledge takeover's own commit, in the shape the flow's other commits take
 * (`useVoteCommit`, `useVoiceCommit`): the hook owns the I/O and the states, the
 * step components render them, and the ORDER of the money calls belongs to
 * `lib/pledging/commitPledge.ts` rather than to this file.
 *
 * Three mechanisms are carried from `PhaseOnePledgeFlow` because breaking any of
 * them breaks a payment:
 *
 *  - The prepare call is pinned in a REF. Its identity changes whenever the auth
 *    context or the SWR mutation hook re-renders, and re-running the prepare
 *    effect unmounts `<Elements>`, which strands the live PaymentElement and makes
 *    Stripe refuse the confirm.
 *  - The attempt key is keyed on the TERMS, also in a ref. The server reserves an
 *    attempt row on it, so stepping back to edit and returning unchanged must
 *    reuse the reservation while any changed term mints a new one.
 *  - The effect depends only on primitives. An object in the dependency list is
 *    the same remount hazard by another route.
 */

export type PledgeCommitStatus =
  | "idle"
  /** Asking the server for a SetupIntent. */
  | "preparing"
  /** The refusal state P5 actually ships in: saving is off, so nothing is prepared. */
  | "unavailable"
  /** An intent exists; the payment form is live. */
  | "ready"
  | "submitting"
  /** The card is saved and the confirmation has not landed. Not a failure. */
  | "confirming"
  | "confirmed";

export interface UsePledgeCommitArgs {
  speaker: Speaker | null;
  show: Show | null;
  /** True while the fan is on the pay step. Nothing is prepared before that. */
  armed: boolean;
  amountCents: number | null;
  isPublic: boolean;
  surface: NominateSurface;
  /** Fires once, with the confirmed contract. */
  onConfirmed?: (pledge: PledgeContract) => void;
  /** Track B's `localPledge` writer (S7), threaded through the chokepoint. */
  recordLocalPledge?: (entry: LocalPledgeMirror) => void;
}

export function usePledgeCommit({
  speaker,
  show,
  armed,
  amountCents,
  isPublic,
  surface,
  onConfirmed,
  recordLocalPledge,
}: UsePledgeCommitArgs) {
  const podcastId = show?.id ?? "";
  /*
   * Slug-first (d10). `fetchPodcastPledgeContext` resolves this field as a slug
   * BEFORE trying it as a handle, so the canonical identifier goes on the wire and
   * an X-less nominee is representable — which is the whole reason P1 keyed pledges
   * on the profile.
   */
  const nomineeIdentifier = speaker?.slug ?? speaker?.handle ?? null;

  const beneficiaryState = useNominationBeneficiary({
    podcastId: podcastId || undefined,
    nomineeProfileId: speaker?.profileId ?? undefined,
    nomineeXHandle: speaker?.handle ?? undefined,
  });
  const beneficiary = beneficiaryState.status === "ready" ? beneficiaryState.beneficiary : null;

  const {
    preparePledgeIntent,
    recordConsent,
    awaitPledgeOutcome,
    isPreparing,
    error: serverError,
    readLastError,
  } = usePodcastPledge(podcastId);

  const [status, setStatus] = useState<PledgeCommitStatus>("idle");
  const [intent, setIntent] = useState<PreparedPledgeIntent | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pledge, setPledge] = useState<PledgeContract | null>(null);

  const organizationId = beneficiary?.organization.id;
  const beneficiaryAssignmentId = beneficiary?.assignment_id;

  /* Pinned so a re-render of the auth context cannot re-run the prepare effect. */
  const prepareRef = useRef(preparePledgeIntent);
  useEffect(() => {
    prepareRef.current = preparePledgeIntent;
  }, [preparePledgeIntent]);

  /*
   * THE REF READS THE HOOK'S SYNCHRONOUS SENTENCE FIRST, and that ordering is the fix.
   *
   * This used to close over `serverError` alone — React STATE — assigned inside an effect
   * keyed on it. `preparePledge` asks for the sentence in the same tick as the rejection,
   * before that state has re-rendered and before this effect has re-run, so it read the
   * PREVIOUS value: null on a first attempt. The fan then saw `refusedBody`, whose own
   * docblock reserves it for a refusal that arrived with no sentence at all — a
   * transport failure — while the real reason (an expired session, the kill-switch,
   * pledging closed here) had been sitting in the rejection the whole time.
   *
   * `readLastError()` is written by the hook before its `setError`, so it is true at the
   * moment of the rejection. `serverError` stays as the fallback for anything that set
   * state without going through that path.
   */
  const serverMessageRef = useRef<() => string | null>(() => null);
  useEffect(() => {
    serverMessageRef.current = () => readLastError() ?? serverError ?? null;
  }, [serverError, readLastError]);

  /*
   * Keyed on the terms, never minted per render. The store belongs to the chokepoint
   * so its reuse-vs-mint rule is pinned by a test rather than by a closure living in
   * a render body.
   */
  const attemptKeys = useRef(createPledgeAttemptKeyStore());

  const context = useMemo<PledgeEventContext>(
    () => ({
      podcastId,
      nomineeSlug: speaker?.slug ?? null,
      nomineeProfileId: speaker?.profileId ?? null,
      xHandle: speaker?.handle ? `@${speaker.handle}` : null,
      amountCents: amountCents ?? 0,
      isPublic,
      surface,
    }),
    [podcastId, speaker?.slug, speaker?.profileId, speaker?.handle, amountCents, isPublic, surface]
  );
  const contextRef = useRef(context);
  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  /**
   * Bumped by `retry`, and a dependency of the prepare effect below.
   *
   * A refused prepare is a dead end without it: the effect only re-runs when one
   * of the terms changes, so a fan whose prepare failed for a reason that has
   * nothing to do with the terms (a 500, a dropped connection, a rate limit) had
   * no way to ask again except to change their amount.
   */
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;

    if (!armed || !podcastId || !amountCents || !organizationId) {
      /*
       * DISARMING CLEARS THE STATE, and this is A6's first half.
       *
       * "Change my pledge" takes the fan back to the amount step, which unarms
       * this hook. Without the reset, `status`, `intent` and `message` all
       * survive the round trip — so returning to the pay step paints the PREVIOUS
       * attempt's outcome for a frame before the fresh prepare starts. A previous
       * refusal reappears over a nomination that is fine, and a stale `intent`
       * puts the OLD amount's consent sentence beside the new amount.
       *
       * Guarded on `armed` alone: the other three conditions are terms that are
       * momentarily absent (a beneficiary read in flight), and clearing for those
       * would flush a prepared intent every time a query refetched.
       */
      if (!armed) {
        setStatus("idle");
        setIntent(null);
        setMessage(null);
      }
      return () => {
        cancelled = true;
      };
    }

    setStatus("preparing");
    setMessage(null);
    setIntent(null);

    const attemptKey = attemptKeys.current.resolve(
      pledgeAttemptIdentity({
        podcastId,
        amountCents,
        organizationId,
        beneficiaryAssignmentId,
        isPublic,
        nomineeIdentifier,
      })
    );

    void preparePledgeAttempt(
      {
        preparePledgeIntent: (payload) => prepareRef.current(payload),
        serverMessage: () => serverMessageRef.current(),
      },
      {
        context: contextRef.current,
        terms: {
          podcastId,
          amountCents,
          organizationId,
          beneficiaryAssignmentId,
          isPublic,
          nomineeIdentifier,
        },
        attemptKey,
      }
    ).then((outcome) => {
      if (cancelled) return;
      if (outcome.kind === "prepared") {
        setIntent(outcome.intent);
        setStatus("ready");
        return;
      }
      /*
       * The state this phase ships in. `pledge_saving_enabled` is false, so this
       * is the ordinary outcome, and the fan reads the SERVER's sentence rather
       * than a dead form or a generic. `unavailable` is deliberately not "error":
       * nothing went wrong, pledging is paused.
       */
      setStatus("unavailable");
      setMessage(outcome.message);
    });

    return () => {
      cancelled = true;
    };
    // Primitives only. `prepareRef`, `serverMessageRef` and `contextRef` are refs
    // precisely so their identities cannot reach this list and remount <Elements>.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    armed,
    podcastId,
    amountCents,
    organizationId,
    beneficiaryAssignmentId,
    isPublic,
    nomineeIdentifier,
    attempt,
  ]);

  const submit = useCallback(
    async (
      confirmSetup: () => Promise<{ error?: { message?: string; code?: string } | null }>
    ): Promise<CommitPledgeOutcome | null> => {
      if (!intent) return null;
      setStatus("submitting");
      setMessage(null);

      /*
       * THE BUTTON CANNOT BE LEFT LATCHED. `submitting` is set above and is only
       * cleared by one of the `setStatus` calls below, so ANY throw between the two
       * used to strand the fan on "Confirming your pledge" with `canSubmit` false —
       * a dead form for a pledge that was never taken. The chokepoint now converts a
       * thrown dep into a real outcome, and this catch is the second line: it covers
       * a fault in `commitPledge` itself, so the invariant "submitting always ends"
       * holds no matter what fails inside.
       */
      let outcome: CommitPledgeOutcome;
      try {
        outcome = await commitPledge(
          {
            recordConsent,
            confirmSetup,
            awaitOutcome: awaitPledgeOutcome,
            serverMessage: () => serverMessageRef.current(),
            recordLocalPledge,
          },
          { intent, context: contextRef.current }
        );
      } catch {
        // Nothing reached Stripe through a path that could have saved a card, so the
        // form goes back to `ready` and the fan may try again.
        setStatus("ready");
        setMessage(
          serverMessageRef.current() ??
            "Something went wrong before your pledge was taken. Nothing was charged. Please try again."
        );
        return null;
      }

      if (outcome.kind === "confirmed") {
        setPledge(outcome.pledge);
        setStatus("confirmed");
        setMessage(null);
        onConfirmed?.(outcome.pledge);
        return outcome;
      }

      if (outcome.kind === "pending") {
        /*
         * The card is saved. The old flow called this a failure and offered the
         * same button, which invites a second pledge for a card that already went
         * through — so the status says confirming and the form stops offering to
         * submit (`canSubmit` below is false once the card is saved).
         */
        setStatus("confirming");
        setMessage(outcome.message);
        return outcome;
      }

      setStatus("ready");
      setMessage(outcome.message);
      return outcome;
    },
    [intent, recordConsent, awaitPledgeOutcome, recordLocalPledge, onConfirmed]
  );

  return {
    status,
    beneficiaryState,
    beneficiary,
    intent,
    /** The pledge row's expiry. Null until an intent exists (S23). */
    expiresAt: intent?.expires_at ?? null,
    consentText: intent?.consent_text ?? null,
    message,
    pledge,
    preparing: status === "preparing" || isPreparing,
    submitting: status === "submitting",
    /** A refusal to state, or null. Never a generic over the server's own words. */
    error: status === "unavailable" || status === "confirming" ? null : message,
    /**
     * May the fan press Confirm? False once the card is saved, which is the
     * defect fix: past `confirmSetup` the only honest outcomes are confirmed and
     * not-yet-confirmed, and a retry would be a second attempt.
     */
    canSubmit: status === "ready",
    /**
     * Ask the server again, with the SAME attempt key.
     *
     * Reusing the key is the point: the reservation is idempotent, so a retry
     * after a refusal that never reached Stripe creates the intent, and a retry
     * after one that did hands back the intent already made. A fresh key would
     * turn every retry into a second reservation.
     */
    retry,
    /**
     * Is an intent prepared? The one thing that distinguishes "the form is here
     * and has nothing to affirm" from "there is no form" — see A6 in
     * `PledgePayStep`, where the two used to render the same warning.
     */
    prepared: status === "ready",
    submit,
  };
}
