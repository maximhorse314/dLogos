import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getFEAccessToken } from "@/utils/auth";
import { useAuthState } from "@/hooks/useAuthState";
import { writeLocalBoostCents } from "@/lib/nomination/localBoost";
import { BOOST_TAKEOVER_COPY as COPY } from "./boostLogic";
import type { Show, Speaker } from "./data";

/**
 * The boost takeover's commit, in the shape the flow's other commits take
 * (`useVoteCommit`, `usePledgeCommit`): the hook owns the I/O and the states,
 * the step components render them.
 *
 * THE MONEY PATH IS STRIPE'S EMBEDDED CHECKOUT, not a PaymentIntent of our
 * own. `POST /boost-checkout` (embedded: true) inserts the pending
 * `nomination_boosts` row and returns a Checkout Session client secret;
 * `<EmbeddedCheckout>` renders Stripe's whole form; `redirect_on_completion:
 * 'never'` hands control back to `onComplete` in-page. `paid` is written by
 * NOBODY but the Stripe webhook, so completion here is Stripe's word that the
 * payment succeeded, and `GET /boost-status` is polled until the server has
 * recorded it — the celebration fires on the SERVER's row, not on the client's
 * callback.
 *
 * TWO MECHANISMS CARRIED FROM `ChipInEmbeddedCheckout`, both load-bearing:
 *  - `fetchClientSecret` and `onComplete` are REF-STABLE. `EmbeddedCheckoutProvider`
 *    re-initialises whenever its `options` identity changes, and every re-init
 *    POSTs a fresh session, i.e. mints another pending boost row. The step
 *    receives one memoised `options` object per armed session.
 *  - The secret is fetched ONCE per (armed, terms). Stepping back to change the
 *    amount and returning creates a new session on purpose — the old row stays
 *    pending and expires — while re-renders for any other reason never do.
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
  speaker: Speaker | null;
  show: Show | null;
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

export function useBoostCommit({
  speaker,
  show,
  armed,
  amountCents,
  displayName,
  onConfirmed,
}: UseBoostCommitArgs) {
  const { userInfo } = useAuthState();
  const podcastId = show?.id ?? "";
  const nomineeProfileId = speaker?.profileId ?? null;
  const nomineeHandle = speaker?.handle ?? null;

  const [status, setStatus] = useState<BoostCommitStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [boost, setBoost] = useState<{ amountCents: number; boostId: string } | null>(null);
  /** The pending row this session was created for; read at completion. */
  const boostIdRef = useRef<string | null>(null);
  /** Bumped to force a fresh session (the fan pressed "Try again"). */
  const [attempt, setAttempt] = useState(0);

  /* Latest values in refs, so the two Stripe callbacks can stay identity-stable. */
  const termsRef = useRef({ podcastId, nomineeProfileId, nomineeHandle, amountCents, displayName });
  useEffect(() => {
    termsRef.current = { podcastId, nomineeProfileId, nomineeHandle, amountCents, displayName };
  }, [podcastId, nomineeProfileId, nomineeHandle, amountCents, displayName]);
  const identityRef = useRef({ email: userInfo?.email ?? null, profileId: userInfo?.id ?? null });
  useEffect(() => {
    identityRef.current = { email: userInfo?.email ?? null, profileId: userInfo?.id ?? null };
  }, [userInfo?.email, userInfo?.id]);
  const onConfirmedRef = useRef(onConfirmed);
  useEffect(() => {
    onConfirmedRef.current = onConfirmed;
  }, [onConfirmed]);

  /* Reset when disarmed, so a trip back to the amount step starts clean. */
  useEffect(() => {
    if (armed) return;
    setStatus("idle");
    setMessage(null);
    boostIdRef.current = null;
  }, [armed]);

  useEffect(() => {
    if (!armed || !podcastId || !amountCents) return;
    setStatus("preparing");
    setMessage(null);
  }, [armed, podcastId, amountCents, attempt]);

  /**
   * Stripe calls this ONCE per provider init to get the session. It is the
   * moment the pending row is created, so it is also where a refusal is caught:
   * a throw here leaves the provider empty, and `unavailable` renders the
   * sentence instead of a blank frame.
   */
  const fetchClientSecret = useCallback(async (): Promise<string> => {
    const terms = termsRef.current;
    const identity = identityRef.current;
    let token = "";
    try {
      token = await getFEAccessToken();
    } catch {
      token = "";
    }
    try {
      const res = await fetch(`/api/v2/podcasts/${terms.podcastId}/boost-checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          amount_cents: terms.amountCents,
          nominee_profile_id: terms.nomineeProfileId,
          x_handle: terms.nomineeHandle,
          // The same email the vote was written under, so Stripe prefills it and
          // the server's email -> profile lookup lands the boost on that profile.
          email: identity.email,
          embedded: true,
          profile_id: identity.profileId,
          display_name: terms.displayName,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.data?.client_secret) {
        setStatus("unavailable");
        setMessage(typeof json?.message === "string" ? json.message : typeof json?.error === "string" ? json.error : COPY.payRefusedBody);
        throw new Error(json?.message || json?.error || "Could not start checkout");
      }
      boostIdRef.current = json.data.boost_id ?? null;
      setStatus("ready");
      return json.data.client_secret as string;
    } catch (error) {
      setStatus((current) => (current === "unavailable" ? current : "unavailable"));
      setMessage((current) => current ?? COPY.payRefusedBody);
      throw error;
    }
  }, []);

  /**
   * Stripe's completion callback. Payment succeeded per Stripe; now wait for
   * the webhook to say so on our side before calling it recorded.
   */
  const onComplete = useCallback(() => {
    const boostId = boostIdRef.current;
    const terms = termsRef.current;
    setStatus("confirming");
    setMessage(null);
    if (!boostId || !terms.podcastId) return;

    let cancelled = false;
    let attempts = 0;
    const poll = async () => {
      while (!cancelled && attempts < PAID_POLL_MAX_ATTEMPTS) {
        attempts += 1;
        try {
          const res = await fetch(
            `/api/v2/podcasts/${terms.podcastId}/boost-status?boost_id=${encodeURIComponent(boostId)}`
          );
          const json = await res.json();
          const row = json?.data as { status?: string; amount_cents?: number } | undefined;
          if (row?.status === "paid") {
            const recorded = { amountCents: row.amount_cents ?? terms.amountCents ?? 0, boostId };
            /* The local mirror, written on the SERVER's confirmation and never before. */
            writeLocalBoostCents(
              terms.podcastId,
              terms.nomineeProfileId,
              terms.nomineeHandle,
              recorded.amountCents
            );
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
        } catch {
          /* transient; the next tick retries */
        }
        await new Promise((resolve) => setTimeout(resolve, PAID_POLL_INTERVAL_MS));
      }
      // Stripe said paid; the webhook is late. Stay in `confirming` — the step
      // states it, offers rally, and never invites a second payment.
    };
    void poll();
    return () => {
      cancelled = true;
    };
  }, []);

  /* One options object per armed session: the provider's identity contract. */
  const checkoutOptions = useMemo(
    () => ({ fetchClientSecret, onComplete }),
    // `attempt` is here on purpose: a retry must hand the provider a NEW object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fetchClientSecret, onComplete, attempt]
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
