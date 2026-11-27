import { useCallback, useEffect, useRef, useState } from "react";

import type { PublicBeneficiaryResponse } from "@/interfaces/pledge";

/**
 * Reads the beneficiary a dLogos admin assigned to this nomination (D4).
 *
 * The fan does not choose it, so this is a read, not a picker: the server
 * resolver is authoritative and ignores anything the client sends with the
 * pledge. What the flow needs from it is the legal name to show, the EIN and
 * assignment id that go into the consent preimage, and `set_by_role`, which is
 * the only thing that licenses saying "chosen by the show".
 *
 * Lives beside the flow rather than in `hooks/` because it is the flow's own
 * read of its own step, and it is small enough that a shared hook would only
 * add a place for it to drift.
 *
 * The response shape is NOT re-declared here. It was, and it had already drifted
 * within one phase: the endpoint returns the organization's `image_url` and the
 * local copy omitted it, so the money-flow row drew initials over an available
 * logo. `PublicBeneficiaryResponse` is the one declaration.
 */

export type NominationBeneficiary = PublicBeneficiaryResponse;

/**
 * Two different failures, deliberately not collapsed.
 *
 * `unconfigured` is a statement about the nomination: no beneficiary is set, so
 * it cannot take pledges. `unreachable` is a statement about us: the read did
 * not complete, and we do not know what is configured. Saying "not accepting
 * pledges yet" when a fan's connection dropped is a false claim about someone
 * else's campaign, so only the first branch is allowed to make it.
 */
export type NominationBeneficiaryState =
  | { status: "loading" }
  | { status: "ready"; beneficiary: NominationBeneficiary }
  | { status: "unconfigured"; message: string }
  | { status: "unreachable"; message: string; retry: () => void };

/** The nomination genuinely has no beneficiary. A claim about configuration. */
export const NO_BENEFICIARY_MESSAGE = "This nomination is not accepting pledges yet.";

/** The read failed. A claim about the request, and retryable. */
export const BENEFICIARY_UNREACHABLE_MESSAGE =
  "We could not load the pledge details. Please try again.";

interface BeneficiaryEnvelope {
  success?: boolean;
  data?: NominationBeneficiary | null;
  message?: string | null;
  error?: string | null;
}

export function beneficiaryQuery(input: {
  nomineeProfileId?: string | null;
  nomineeXHandle?: string | null;
}): string | null {
  if (input.nomineeProfileId) {
    return `nominee_profile_id=${encodeURIComponent(input.nomineeProfileId)}`;
  }

  // The handle is the legacy attribute and an X-less nominee has none, so it is
  // the fallback rather than the key. A pledge against a podcast-level default
  // is not reachable from this flow, which always has a nominee.
  const handle = input.nomineeXHandle?.replace(/^@/, "");
  return handle ? `nominee_x_handle=${encodeURIComponent(handle)}` : null;
}

export function useNominationBeneficiary(input: {
  podcastId?: string | null;
  nomineeProfileId?: string | null;
  nomineeXHandle?: string | null;
  /**
   * Bump to re-read. The admin control on the Pledges section changes the assignment through a
   * different route entirely, so without this the card keeps naming the previous organization
   * until a reload.
   *
   * A TOKEN RATHER THAN A `refresh` ON THE STATE: the state is a discriminated union whose
   * `unconfigured` arm is exactly where a beneficiary is most likely to be SET, and only the
   * `unreachable` arm carries a callback today. Threading a fresh callback through every arm
   * would change a contract two surfaces read; an optional input changes none of it.
   */
  reloadToken?: number;
  /**
   * The answer getServerSideProps already has, so the first render is `ready` instead of
   * `loading`.
   *
   * WHAT THIS IS WORTH. Every sentence the Pledges section writes about the recipient is
   * gated on this read: the subtitle returns null while it is pending, and the cause
   * window does not render at all. Without a seed the section server-rendered with no
   * organization named anywhere in it, so the one page on the site that asks people for
   * money never told a crawler who the money was for.
   *
   * It is spent once. A retry, a `reloadToken` bump, or a change of nomination all go to
   * the network as before — the admin control that reassigns the beneficiary depends on
   * that, and a seed held past its first pass would answer with the old organization.
   */
  initialBeneficiary?: NominationBeneficiary | null;
}): NominationBeneficiaryState {
  const {
    podcastId,
    nomineeProfileId,
    nomineeXHandle,
    reloadToken = 0,
    initialBeneficiary = null,
  } = input;
  const [state, setState] = useState<NominationBeneficiaryState>(
    initialBeneficiary
      ? { status: "ready", beneficiary: initialBeneficiary }
      : { status: "loading" }
  );
  /** The seed, until the effect below spends it. Never re-read after that. */
  const seedRef = useRef<NominationBeneficiary | null>(initialBeneficiary);
  /** Bumped by the retry control, which is the only thing that re-runs the read. */
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);

  useEffect(() => {
    const query = beneficiaryQuery({ nomineeProfileId, nomineeXHandle });

    /*
     * THE SEED IS SPENT ON THE FIRST PASS, whatever happens next.
     *
     * Cleared before the guards below rather than after, so that a seed which somehow
     * arrived without the ids to refresh it cannot survive into a later run and answer
     * for a different nomination.
     *
     * Nothing is SET here: `useState` above already holds it, which is what put it in
     * the server's HTML. Setting it again would only cost a render.
     */
    if (seedRef.current) {
      seedRef.current = null;
      if (podcastId && query) return;
    }

    if (!podcastId || !query) {
      // Nothing to ask about: this is a configuration fact, not a failed request.
      setState({ status: "unconfigured", message: NO_BENEFICIARY_MESSAGE });
      return;
    }

    let cancelled = false;
    setState({ status: "loading" });

    fetch(`/api/v2/podcasts/${podcastId}/beneficiary?${query}`)
      .then(async (response) => {
        // Tracked separately from the parsed body: a 502 or 504 from a proxy
        // answers with HTML, so `json()` throws and an empty envelope looks
        // exactly like a well-formed refusal. Treating that as a refusal is how
        // a gateway blip becomes the claim that someone's campaign is closed.
        let parsed = true;
        const envelope: BeneficiaryEnvelope = await response.json().catch(() => {
          parsed = false;
          return {};
        });
        if (cancelled) return;

        // Our API always answers in the envelope, so a non-ok response we could
        // not parse did not come from it. Same treatment as a dropped request:
        // we do not know what is configured, and the fan can try again.
        if (!response.ok && !parsed) {
          setState({ status: "unreachable", message: BENEFICIARY_UNREACHABLE_MESSAGE, retry });
          return;
        }

        // The server answered in its own envelope. Its sentence is the operative
        // one (404 carries `pledge_no_beneficiary` and its message), so this
        // branch may state a fact about the nomination.
        if (!response.ok || !envelope.success || !envelope.data) {
          setState({
            status: "unconfigured",
            message: envelope.message?.trim() || NO_BENEFICIARY_MESSAGE,
          });
          return;
        }

        setState({ status: "ready", beneficiary: envelope.data });
      })
      .catch(() => {
        if (cancelled) return;
        // The request never completed, so we do not know what is configured and
        // must not claim the nomination is closed to pledges. Retryable.
        setState({ status: "unreachable", message: BENEFICIARY_UNREACHABLE_MESSAGE, retry });
      });

    return () => {
      cancelled = true;
    };
  }, [podcastId, nomineeProfileId, nomineeXHandle, attempt, reloadToken, retry]);

  return state;
}
