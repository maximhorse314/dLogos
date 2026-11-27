import { useRef, useState } from "react";
import {
  createPledgeAttemptKeyStore,
  pledgeAttemptIdentity,
  prepareAndCommitPledge,
  type ConfirmWithSecret,
  type LocalPledgeMirror,
  type PledgeConfirmationOutcome,
  type PledgeEventContext,
  type PrepareAndCommitOutcome,
} from "@/lib/pledging/commitPledge";
import { readAttribution } from "@/lib/attribution";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";
import type { Show, Speaker } from "@/lib/nominate/data";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { affirmPledgeConsentAction, notePledgeOutcomeAction, pledgeOutcomeAction, preparePledgeAction } from "../../_lib/moneyActions";
import { beneficiaryOptions, type BeneficiaryRead } from "../../_lib/beneficiary";
import { usePledgeBeneficiary } from "./usePledgeBeneficiary";
import { noteFlowWrite } from "../islands/flowExit";

/**
 * THE PLEDGE STEP'S PRESS (one press, one screen, D6). The order of the money calls belongs to
 * `lib/pledging/commitPledge.ts` (prepare, consent, card, verdict); this hook supplies the calls,
 * each a Server Action over `services/pledges` (`_lib/moneyActions.ts`) with the fan's Supabase
 * access token, and owns the states the step renders. The server captures what it sees; the
 * chokepoint forwards only the browser-only outcomes (`notePledgeOutcomeAction`).
 *
 * The attempt key is keyed on the TERMS: the server reserves an attempt row on it and hands back
 * the SetupIntent it already made, so a second press with the same terms reuses the reservation
 * and any changed term mints a new one. Nothing is shown before the server confirms it: money is
 * never optimistic.
 */

export type PledgeCommitStatus =
  /** Nothing in flight. The fan may press. Also where a declined card or refused consent lands. */
  | "idle"
  /** The press is running: prepare, consent, card. */
  | "submitting"
  /** The prepare was refused (saving off, pledging closed here). The server's sentence is shown. */
  | "unavailable"
  /** The card is saved and the confirmation has not landed. Not a failure. */
  | "confirming"
  | "confirmed";

export interface UsePledgeCommitArgs {
  /** Null until the step's data is in (the frame's first paint): nothing can be committed. */
  speaker: Speaker | null;
  show: Show | null;
  /** The nomination's beneficiaries, read with the step on the server (null until then). */
  beneficiary: BeneficiaryRead | null;
  amountCents: number | null;
  isPublic: boolean;
  /** Fires once, with the confirmed contract. */
  onConfirmed?: (pledge: PledgeContract) => void;
  /** The local pledge mirror (S7), threaded through the chokepoint. */
  recordLocalPledge?: (entry: LocalPledgeMirror) => void;
}

/** The verdict poll: 12 looks, 1.2 s apart (the webhook is what confirms a pledge). */
const OUTCOME_POLLS = 12;
const OUTCOME_POLL_MS = 1200;
const SURFACE = "nominate_page";

export function usePledgeCommit({ speaker, show, beneficiary: initialBeneficiary, amountCents, isPublic, onConfirmed, recordLocalPledge }: UsePledgeCommitArgs) {
  const pair = { podcast: show?.slug ?? null, guest: speaker?.slug ?? null };
  const { state: beneficiaryState, retrying: beneficiaryRetrying } = usePledgeBeneficiary(initialBeneficiary, pair);
  const options = beneficiaryOptions(beneficiaryState.status === "ready" ? beneficiaryState.beneficiary : null);
  /* The cause the fan picked (null: the primary). A pick no longer in the list falls back to the primary. */
  const [pickedOrganizationId, setPickedOrganizationId] = useState<string | null>(null);
  const beneficiary = options.find((option) => option.organization.id === pickedOrganizationId) ?? options[0] ?? null;

  const [status, setStatus] = useState<PledgeCommitStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pledge, setPledge] = useState<PledgeContract | null>(null);

  /* The server's last sentence, readable in the same tick as the refusal that produced it. */
  const lastError = useRef<string | null>(null);
  const attemptKeys = useRef(createPledgeAttemptKeyStore());

  const organizationId = beneficiary?.organization.id;
  const termsComplete = Boolean(show?.id && pair.podcast && pair.guest && amountCents && organizationId);

  const commit = async (confirmWithSecret: ConfirmWithSecret): Promise<PrepareAndCommitOutcome | null> => {
    if (!termsComplete || !speaker || !show?.id || !pair.podcast || !pair.guest || !amountCents || !organizationId) return null;
    const { podcast, guest } = pair;
    setStatus("submitting");
    setMessage(null);
    lastError.current = null;

    const terms = {
      podcastId: show.id,
      amountCents,
      organizationId,
      beneficiaryAssignmentId: beneficiary?.assignment_id,
      isPublic,
      nomineeIdentifier: speaker.slug ?? speaker.handle ?? null,
    };
    const context: PledgeEventContext = {
      podcastId: show.id,
      nomineeSlug: speaker.slug ?? null,
      nomineeProfileId: speaker.profileId ?? null,
      xHandle: speaker.handle ? `@${speaker.handle}` : null,
      amountCents,
      isPublic,
      surface: SURFACE,
    };
    const money = { podcast, guest, amountCents, isPublic };
    const attemptKey = attemptKeys.current.resolve(pledgeAttemptIdentity(terms));

    const preparePledgeIntent = async (): Promise<PreparedPledgeIntent | null> => {
      const result = await preparePledgeAction(await fanAccessToken(), { podcast, guest, amountCents, organizationId, isPublic, attemptKey });
      if (result.success && result.data) {
        // The pledge's row exists from here (a draft until confirmed).
        noteFlowWrite();
        return result.data;
      }
      lastError.current = result.message ?? null;
      return null;
    };

    const recordConsent = async (intent: Pick<PreparedPledgeIntent, "pledge_id" | "consent_text">): Promise<boolean> => {
      const result = await affirmPledgeConsentAction(await fanAccessToken(), {
        ...money,
        pledgeId: intent.pledge_id,
        ...(intent.consent_text ? { consentText: intent.consent_text } : {}),
        // Where the fan came from, for reporting; the server drops a malformed record.
        attribution: readAttribution() ?? undefined,
      });
      if (!result.success) lastError.current = result.message ?? null;
      return result.success;
    };

    /* A read that fails throws: past the card, the chokepoint reports it as unverified (retry suppressed). */
    const awaitOutcome = async (pledgeId: string): Promise<PledgeConfirmationOutcome> => {
      for (let attempt = 0; attempt < OUTCOME_POLLS; attempt += 1) {
        const result = await pledgeOutcomeAction(await fanAccessToken(), { ...money, pledgeId });
        if (!result.success || !result.data) throw new Error(result.message ?? "pledge_status_failed");
        if (result.data.kind === "confirmed") return { kind: "confirmed", pledge: result.data.pledge };
        if (result.data.kind === "failed") return { kind: "failed" };
        await new Promise((resolve) => setTimeout(resolve, OUTCOME_POLL_MS));
      }
      return { kind: "pending" };
    };

    let outcome: PrepareAndCommitOutcome;
    try {
      outcome = await prepareAndCommitPledge(
        {
          preparePledgeIntent,
          recordConsent,
          confirmWithSecret,
          awaitOutcome,
          serverMessage: () => lastError.current,
          recordLocalPledge,
          serverCaptured: true,
          track: (event, props) =>
            void notePledgeOutcomeAction({
              ...money,
              event,
              reason: props.reason,
              errorCode: (props.error_code as string | undefined) ?? null,
              pledgeId: props.pledge_id,
              verified: props.verified,
            }),
        },
        { context, terms, attemptKey },
      );
    } catch {
      // The button cannot be left latched: a fault in the chokepoint itself ends the press.
      setStatus("idle");
      setMessage(lastError.current ?? "Something went wrong before your pledge was taken. Nothing was charged. Please try again.");
      return null;
    }

    if (outcome.kind === "confirmed") {
      setPledge(outcome.pledge);
      setStatus("confirmed");
      onConfirmed?.(outcome.pledge);
      return outcome;
    }
    if (outcome.kind === "pending") {
      // The card is saved: offering the press again would invite a second pledge.
      setStatus("confirming");
      setMessage(outcome.message);
      return outcome;
    }
    if (outcome.kind === "refused") {
      // Saving is off or pledging is closed here: the server's own sentence, never a dead end.
      setStatus("unavailable");
      setMessage(outcome.message);
      return outcome;
    }
    // A declined card, a refused consent or a failed setup: nothing is saved; the fan may press again.
    setStatus("idle");
    setMessage(outcome.message);
    return outcome;
  };

  return {
    status,
    beneficiaryState,
    beneficiaryRetrying,
    beneficiary,
    /** Every cause the fan can pick, primary first. */
    beneficiaryOptions: options,
    /** Pick a cause by organization id. The next press prepares with it. */
    pickBeneficiary: setPickedOrganizationId,
    message,
    pledge,
    submitting: status === "submitting",
    /** A refusal to state, or null. Never a generic over the server's own words. */
    error: status === "idle" ? message : null,
    /** False while a press runs and once the card is saved; true after a refusal, so it is never a dead end. */
    canSubmit: termsComplete && (status === "idle" || status === "unavailable"),
    commit,
  };
}
