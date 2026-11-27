// DEPRECATED (architecture v2, 2026-10-14): the pledge engine's client hooks over its HTTP routes; App Router code reads and writes pledges through Server Actions over services/pledges (CLAUDE.md §3 rules 4 and 8). Pages, admin and prototype callers only. Do not use from app/. See docs/features/api/route-ledger.md.
import { useCallback, useState, useRef } from "react";
import useSWRMutation from "swr/mutation";

import { getFEAccessToken } from "@/utils/auth";
import type { PledgeContract, PreparedPledgeIntent, PledgeStatusResponse } from "@/interfaces/pledge";
import { readAttribution } from "@/lib/attribution";
import type { Attribution } from "@/schemas/attribution";

interface PreparePledgeData {
  total_amount_cents: number;
  split_now_percent: number;
  split_later_percent: number;
  /**
   * `recipient_organization_id` IS DELIBERATELY ABSENT (D4).
   *
   * The beneficiary belongs to the NOMINATION, is set by an admin, and is resolved
   * server-side by `resolveBeneficiary`; the field is gone from the wire schema entirely.
   * Declaring it here would invite a caller to believe it still steers where the earmark
   * goes, which is exactly the input this phase removed from a money path.
   */
  x_handle?: string;
  /** O3. Public surfaces only; identity still reaches the receiving charity either way. */
  is_public: boolean;
  /**
   * Idempotency key for this checkout attempt, reserved server-side before Stripe is
   * called. Declared here so the wire field is compiler-enforced: it previously reached
   * the API by structural pass-through only, so dropping it at a call site would have
   * surfaced as a runtime 400 rather than a type error.
   */
  attempt_key: string;
}

const postJson = async <TResponse, TPayload>(
  url: string,
  payload: TPayload,
  accessToken: string
): Promise<TResponse> => {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();
  if (!response.ok || !result.success) {
    // The envelope carries both halves: `message` is written for the fan and is
    // safe to render verbatim, `error` is a stable code to branch on or log.
    // Throwing the code put "pledge_not_enabled_for_podcast" in front of fans,
    // so the sentence wins. The code rides along on the Error instead of being
    // lost: nothing branches on it today, but that is what the field is for.
    /*
     * A MESSAGE-LESS REFUSAL IS NOT A SENTENCE A FAN CAN READ. `withApiSecurity`'s own
     * 401 answers `{success:false, error:"Authentication required"}` with no `message` at
     * all, so the fallback chain below reached for `result.error` and put a DEVELOPER
     * string in front of a fan whose session had simply expired (g161, the same defect
     * the admin hub fixed by mapping status to a sentence at the fetch layer). Mapped
     * here rather than at each call site: every pledge POST goes through this helper.
     */
    const authSentence =
      response.status === 401
        ? "Please sign in to pledge. Nothing was saved."
        : response.status === 403
          ? "This account cannot pledge on this nomination."
          : null;
    const failure = new Error(
      result.message || authSentence || result.error || `HTTP error! status: ${response.status}`
    );
    (failure as Error & { code?: string }).code = result.error;
    throw failure;
  }

  return result.data as TResponse;
};

const preparePledgeAction = async (
  url: string,
  { arg }: { arg: { data: PreparePledgeData; accessToken: string } }
) => postJson<PreparedPledgeIntent, PreparePledgeData>(url, arg.data, arg.accessToken);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface UsePodcastPledgeReturn {
  preparePledgeIntent: (data: PreparePledgeData) => Promise<PreparedPledgeIntent | null>;
  /**
   * The last failure sentence, readable in the SAME TICK as the rejection that produced
   * it — unlike `error`, which is state and therefore one render behind. Callers that
   * decide what to show a fan immediately after an awaited call must read this.
   */
  readLastError: () => string | null;
  /**
   * Affirm the pledge's terms.
   *
   * Takes the PREPARED INTENT rather than a payload the caller assembles, and that is the
   * point: the intent carries the server's own stored sentence, so echoing it is the only
   * thing a caller CAN do. Under v1 the caller composed the numbers and the sentence and
   * posted them, which is how a locally recomposed string could disagree with the hashed
   * one and refuse every confirm for that pledge.
   */
  recordConsent: (
    intent: Pick<PreparedPledgeIntent, "pledge_id" | "consent_text">
  ) => Promise<boolean>;
  waitForPledgeConfirmation: (pledgeId: string) => Promise<PledgeContract | null>;
  /**
   * The same wait, with the three answers kept apart.
   *
   * `waitForPledgeConfirmation` collapses "the webhook has not landed yet" and
   * "the pledge failed" into one `null`, and the caller then has to guess. It
   * guessed wrong: `PhaseOnePledgeFlow` renders a timeout as failure and offers
   * the same Confirm button — after `stripe.confirmSetup` has already succeeded —
   * so a 14.4-second webhook lag is reported to the fan as a failed pledge and
   * invites them to submit a second one.
   *
   * Additive rather than a change of the existing signature, because that
   * component and its five suites keep working against the old shape while the
   * takeover lands. `waitForPledgeConfirmation` now delegates here, so there is
   * one poll loop and not two.
   */
  awaitPledgeOutcome: (pledgeId: string) => Promise<PledgeOutcome>;
  isPreparing: boolean;
  error: string | null;
}

/**
 * What the confirmation poll ended as.
 *
 * "pending" is the honest name for a card that is saved and a pledge that is not
 * recorded YET: the webhook is the only thing that confirms a pledge, and it is
 * asynchronous. Nothing in the product can make that instantaneous, so the state
 * gets a name instead of being reported as a failure.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export type PledgeOutcome =
  | { kind: "confirmed"; pledge: PledgeContract }
  | { kind: "failed"; message: string }
  | { kind: "pending"; message: string }
  /**
   * The status READ failed — a 500, a 401, a dropped connection — so we do not know
   * what the pledge is.
   *
   * Its own kind rather than `failed`, and the distinction is not academic: this
   * branch is reached only AFTER `stripe.confirmSetup` has succeeded, so the card may
   * well be saved. Folding it into `failed` made it retryable and re-armed Confirm
   * against an unknown card state. Callers give it pending semantics — still
   * recording, retry suppressed — and it says plainly that the check did not
   * complete.
   */
  | { kind: "unverified"; message: string };

/** 12 polls at 1200ms. Unchanged; what changed is what the caller is told at the end. */
const CONFIRMATION_POLL_ATTEMPTS = 12;
const CONFIRMATION_POLL_INTERVAL_MS = 1200;

const PLEDGE_STILL_CONFIRMING_MESSAGE =
  "Your card is saved. We are still recording the pledge, and nothing further is needed from you.";

/**
 * The read did not complete, so this says what we know (the card went through) and
 * what we do not (whether the pledge is recorded) without guessing either way, and
 * points at the one place that can answer.
 */
const PLEDGE_UNVERIFIED_MESSAGE =
  "Your card went through. We could not check whether the pledge finished recording, so please open your pledges page in a moment rather than pledging again.";

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function usePodcastPledge(podcastId: string): UsePodcastPledgeReturn {
  const [error, setError] = useState<string | null>(null);
  /*
   * THE SAME FACT, READABLE IN THE SAME TICK.
   *
   * `error` is state: `setError` schedules a render, so a caller that awaits a failing
   * prepare and then asks "what did the server say?" in the same tick reads the PREVIOUS
   * value — null on a first attempt. That is what put the generic transport-failure
   * fallback in front of fans whose real refusal was an expired session: the sentence
   * existed, and the reader was one render too early (Ankit's testnet report).
   *
   * The ref is written before `setError` on every failure path, so `readLastError()` is
   * true at the moment of the rejection. The state stays for rendering; the ref is for
   * asking.
   */
  const lastErrorRef = useRef<string | null>(null);
  const readLastError = useCallback(() => lastErrorRef.current, []);

  const { trigger: preparePledge, isMutating: isPreparing } = useSWRMutation(
    `/api/v2/podcasts/${podcastId}/pledge`,
    preparePledgeAction,
    { populateCache: false, revalidate: false }
  );

  const getAccessToken = useCallback(async () => getFEAccessToken(), []);

  const preparePledgeIntent = useCallback(
    async (pledgeData: PreparePledgeData): Promise<PreparedPledgeIntent | null> => {
      if (!podcastId) {
        setError("Podcast ID is required");
        return null;
      }

      setError(null);
      lastErrorRef.current = null;

      try {
        const accessToken = await getAccessToken();
        return (await preparePledge({
          data: pledgeData,
          accessToken,
        })) ?? null;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "An unexpected error occurred";
        lastErrorRef.current = errorMessage;
        setError(errorMessage);
        console.error("Error preparing pledge:", err);
        return null;
      }
    },
    [getAccessToken, podcastId, preparePledge]
  );

  const recordConsent = useCallback(
    async (intent: Pick<PreparedPledgeIntent, "pledge_id" | "consent_text">) => {
      try {
        const accessToken = await getAccessToken();
        // The v2 wire is just the echo. The server re-derives the operative text from the
        // pledge row and verifies this against it, so sending the server's own sentence
        // proves what was displayed; sending a locally composed one could only ever
        // disagree. Omitted when the server did not supply one, in which case the server
        // records its own and nothing is lost.
        // Where the fan came from, recorded on the pledge's consent_affirmed event for
        // reporting. Optional on the wire: the server drops a malformed record rather than
        // refusing the affirmation it rides on.
        const attribution = readAttribution();
        const payload: { consentText?: string; attribution?: Attribution } = {
          ...(intent.consent_text ? { consentText: intent.consent_text } : {}),
          ...(attribution ? { attribution } : {}),
        };
        await postJson<{ recorded: boolean }, typeof payload>(
          `/api/v2/pledges/${intent.pledge_id}/consent`,
          payload,
          accessToken
        );
        return true;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Failed to record consent";
        lastErrorRef.current = errorMessage;
        setError(errorMessage);
        return false;
      }
    },
    [getAccessToken]
  );

  const awaitPledgeOutcome = useCallback(
    async (pledgeId: string): Promise<PledgeOutcome> => {
      try {
        const accessToken = await getAccessToken();

        for (let attempt = 0; attempt < CONFIRMATION_POLL_ATTEMPTS; attempt += 1) {
          const statusResponse = await fetch(
            `/api/v2/podcasts/${podcastId}/pledge-status?pledge_id=${encodeURIComponent(pledgeId)}`,
            {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
              },
            }
          );

          const statusResult = await statusResponse.json();
          if (!statusResponse.ok || !statusResult.success) {
            // Same rule as postJson above: this reaches the fan, so prefer the
            // sentence and keep the code on the Error.
            const failure = new Error(
              statusResult.message || statusResult.error || "Failed to fetch pledge status"
            );
            (failure as Error & { code?: string }).code = statusResult.error;
            throw failure;
          }

          const status = statusResult.data as PledgeStatusResponse;
          if (status.status === "confirmed") {
            const detailResponse = await fetch(`/api/v2/pledges/${pledgeId}`, {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
              },
            });
            const detailResult = await detailResponse.json();
            if (!detailResponse.ok || !detailResult.success) {
              const failure = new Error(
                detailResult.message || detailResult.error || "Failed to fetch pledge detail"
              );
              (failure as Error & { code?: string }).code = detailResult.error;
              throw failure;
            }
            return { kind: "confirmed", pledge: detailResult.data.pledge as PledgeContract };
          }

          if (status.status === "failed" || status.conditional_status === "failed") {
            return {
              kind: "failed",
              message: "Your pledge could not be recorded. Nothing was charged.",
            };
          }

          await sleep(CONFIRMATION_POLL_INTERVAL_MS);
        }

        /*
         * Out of polls, not out of luck. Reaching here means every status read
         * succeeded and none of them said confirmed OR failed, i.e. the webhook
         * has not arrived yet. It is NOT an error and must not be stored as one:
         * `setError` would put a failure sentence in front of a fan whose card
         * went through.
         */
        return { kind: "pending", message: PLEDGE_STILL_CONFIRMING_MESSAGE };
      } catch (err) {
        /*
         * The READ failed, which is not the same as the pledge failing.
         *
         * This is reached only after `confirmSetup` succeeded, so the card may be
         * saved and we cannot tell: a 500 or a 401 on the status endpoint says
         * nothing about the pledge row. Reported as `unverified` so the caller
         * suppresses retry rather than re-arming Confirm against an unknown card
         * state, which is what folding it into `failed` did.
         *
         * The server's sentence is still preserved on `error` the way every other
         * call in this hook preserves it.
         */
        const errorMessage = err instanceof Error ? err.message : "Failed to confirm pledge";
        lastErrorRef.current = errorMessage;
        setError(errorMessage);
        console.error("Error waiting for pledge confirmation:", err);
        return { kind: "unverified", message: PLEDGE_UNVERIFIED_MESSAGE };
      }
    },
    [getAccessToken, podcastId]
  );

  /**
   * The pre-P5 shape, preserved exactly: confirmed pledge or null.
   *
   * Delegating rather than duplicating the loop is the point — `PhaseOnePledgeFlow`
   * and its five suites keep their contract while the takeover reads the richer
   * outcome, and there is still only one poll implementation to reason about.
   */
  const waitForPledgeConfirmation = useCallback(
    async (pledgeId: string): Promise<PledgeContract | null> => {
      const outcome = await awaitPledgeOutcome(pledgeId);
      return outcome.kind === "confirmed" ? outcome.pledge : null;
    },
    [awaitPledgeOutcome]
  );

  return {
    preparePledgeIntent,
    readLastError,
    recordConsent,
    waitForPledgeConfirmation,
    awaitPledgeOutcome,
    isPreparing,
    error,
  };
}
