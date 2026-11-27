import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { writeLocalBoostCents } from "@/lib/nomination/localBoost";
import { BOOST_TAKEOVER_COPY as COPY } from "@/lib/nominate/boostLogic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { boostStatusAction, startBoostCheckoutAction } from "../../_lib/moneyActions";
import { noteFlowWrite } from "../islands/flowExit";

/**
 * THE BOOST STEP'S PAYMENT: Stripe's embedded Checkout over two Server Actions
 * (`_lib/moneyActions.ts`, `services/boosts`). `startBoostCheckoutAction` inserts the
 * pending `nomination_boosts` row and returns the session's client secret; `<EmbeddedCheckout>`
 * renders Stripe's form; `redirect_on_completion: 'never'` hands control back to `onComplete`.
 * `paid` is written by nobody but the Stripe webhook, so `boostStatusAction` is polled until the
 * server has recorded it: the celebration fires on the server's row, never on the client's
 * callback.
 *
 * Two mechanisms carried from `ChipInEmbeddedCheckout`, both load-bearing: the provider's
 * callbacks are ref-stable (the provider re-initialises, and so mints another pending row,
 * whenever its `options` identity changes), and the secret is fetched once per armed session (a
 * retry hands the provider a new object on purpose).
 */

export type BoostCommitStatus =
  | "idle"
  /** Waiting on Stripe's form to mount (the secret is fetched inside the provider). */
  | "preparing"
  /** The checkout could not be started. The server's sentence, where it sent one. */
  | "unavailable"
  /** Stripe's form is live. */
  | "ready"
  /** Stripe reported completion; the webhook has not written `paid` yet. */
  | "confirming"
  /** The server's row reads paid. */
  | "confirmed";

export interface UseBoostCommitArgs {
  speaker: LiveSpeaker;
  show: LiveShow;
  /** True while the fan is on the pay step. Nothing is created before that. */
  armed: boolean;
  amountCents: number | null;
  /** The name to store on the boost row, as the fan is listed publicly. Null = anonymous. */
  displayName: string | null;
  /** Fires once, with the recorded boost. */
  onConfirmed?: (boost: { amountCents: number; boostId: string }) => void;
}

/** How long, and how often, the paid flip is polled before giving up on it. */
const PAID_POLL_INTERVAL_MS = 1200;
const PAID_POLL_MAX_ATTEMPTS = 15;

export function useBoostCommit({ speaker, show, armed, amountCents, displayName, onConfirmed }: UseBoostCommitArgs) {
  const [status, setStatus] = useState<BoostCommitStatus>(() => (armed && amountCents ? "preparing" : "idle"));
  const [message, setMessage] = useState<string | null>(null);
  const [boost, setBoost] = useState<{ amountCents: number; boostId: string } | null>(null);
  /** The pending row this session was created for; read at completion. */
  const boostIdRef = useRef<string | null>(null);
  /** Bumped to force a fresh session (the fan pressed "Try again"). */
  const [attempt, setAttempt] = useState(0);

  /* Latest values in refs, so the two Stripe callbacks can stay identity-stable. */
  const termsRef = useRef({ podcast: show.slug, guest: speaker.slug ?? null, podcastId: show.id, nomineeProfileId: speaker.profileId ?? null, nomineeHandle: speaker.handle ?? null, amountCents, displayName });
  useEffect(() => {
    termsRef.current = { podcast: show.slug, guest: speaker.slug ?? null, podcastId: show.id, nomineeProfileId: speaker.profileId ?? null, nomineeHandle: speaker.handle ?? null, amountCents, displayName };
  }, [show.slug, show.id, speaker.slug, speaker.profileId, speaker.handle, amountCents, displayName]);
  const onConfirmedRef = useRef(onConfirmed);
  useEffect(() => {
    onConfirmedRef.current = onConfirmed;
  }, [onConfirmed]);

  /*
   * Adjusted as it renders, not in an effect: disarmed resets, so a trip back to the amount step
   * starts clean; a new session (armed, another amount, a retry) starts `preparing`.
   */
  const [session, setSession] = useState({ armed, amountCents, attempt });
  if (session.armed !== armed || session.amountCents !== amountCents || session.attempt !== attempt) {
    setSession({ armed, amountCents, attempt });
    if (!armed) {
      if (session.armed) {
        setStatus("idle");
        setMessage(null);
      }
    } else if (amountCents) {
      setStatus("preparing");
      setMessage(null);
    }
  }
  useEffect(() => {
    if (!armed) boostIdRef.current = null;
  }, [armed]);

  /**
   * Stripe calls this once per provider init to get the session: the moment the pending row is
   * created, and where a refusal is caught (a throw leaves the provider empty and `unavailable`
   * states the sentence instead of a blank frame).
   */
  const fetchClientSecret = useCallback(async (): Promise<string> => {
    const terms = termsRef.current;
    const result = terms.guest && terms.amountCents
      ? await startBoostCheckoutAction({ podcast: terms.podcast, guest: terms.guest, amountCents: terms.amountCents, displayName: terms.displayName }).catch(() => null)
      : null;
    if (!result?.success || !result.data) {
      setStatus("unavailable");
      setMessage(result?.message ?? COPY.payRefusedBody);
      throw new Error(result?.error ?? "Could not start checkout");
    }
    // The boost's row exists from here (pending until the webhook marks it paid).
    noteFlowWrite();
    boostIdRef.current = result.data.boostId;
    setStatus("ready");
    return result.data.clientSecret;
  }, []);

  /** Stripe's completion callback: payment succeeded per Stripe; now wait for the webhook to say so. */
  const onComplete = useCallback(() => {
    const boostId = boostIdRef.current;
    const terms = termsRef.current;
    setStatus("confirming");
    setMessage(null);
    if (!boostId || !terms.guest) return;
    const guest = terms.guest;

    let attempts = 0;
    const poll = async () => {
      while (attempts < PAID_POLL_MAX_ATTEMPTS) {
        attempts += 1;
        const result = await boostStatusAction({ podcast: terms.podcast, guest, boostId }).catch(() => null);
        const row = result?.success ? result.data : null;
        if (row?.status === "paid") {
          const recorded = { amountCents: row.amountCents || terms.amountCents || 0, boostId };
          /* The local mirror, written on the server's confirmation and never before. */
          if (terms.podcastId) writeLocalBoostCents(terms.podcastId, terms.nomineeProfileId, terms.nomineeHandle, recorded.amountCents);
          setBoost(recorded);
          setStatus("confirmed");
          onConfirmedRef.current?.(recorded);
          return;
        }
        if (row?.status === "failed" || row?.status === "expired") {
          setStatus("unavailable");
          setMessage(COPY.payRefusedBody);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, PAID_POLL_INTERVAL_MS));
      }
      // Stripe said paid; the webhook is late. Stay in `confirming`: the step says so, offers Rally, never a second payment.
    };
    void poll();
  }, []);

  /* One options object per armed session: the provider's identity contract. */
  const checkoutOptions = useMemo(
    () => ({ fetchClientSecret, onComplete }),
    // `attempt` is here on purpose: a retry must hand the provider a NEW object.
    [fetchClientSecret, onComplete, attempt],
  );

  const retry = useCallback(() => {
    boostIdRef.current = null;
    setAttempt((n) => n + 1);
  }, []);

  return {
    status,
    message,
    boost,
    /** Handed to `<EmbeddedCheckoutProvider options>`, only while armed. */
    checkoutOptions,
    retry,
    preparing: status === "preparing",
    /** A refusal to state, or null. */
    error: status === "unavailable" ? message : null,
  };
}
