import { useState, useTransition } from "react";
import { loadPledgeBeneficiaryAction } from "../../_lib/moneyActions";
import { BENEFICIARY_UNREACHABLE_MESSAGE, type BeneficiaryRead, type NominationBeneficiaryState } from "../../_lib/beneficiary";

/**
 * The pledge card's beneficiary: the server's read from the step, and "Try again" after a failed
 * one (`loadPledgeBeneficiaryAction`, a transition: the notice stays and its button says it is
 * trying until the answer replaces it). `initial` is null until the step's data is in (the
 * frame's first paint): the state is "loading" and nothing is read.
 */
export function usePledgeBeneficiary(initial: BeneficiaryRead | null, pair: { podcast: string | null; guest: string | null }): {
  state: NominationBeneficiaryState;
  retrying: boolean;
} {
  /* A retry's answer, over the step's read. */
  const [retried, setRead] = useState<BeneficiaryRead | null>(null);
  const read = retried ?? initial;
  const [retrying, startRetry] = useTransition();
  const unreachable = { status: "unreachable", message: BENEFICIARY_UNREACHABLE_MESSAGE } as const;

  const retry = () =>
    startRetry(async () => {
      const next = pair.podcast && pair.guest ? await loadPledgeBeneficiaryAction({ podcast: pair.podcast, guest: pair.guest }).catch(() => null) : null;
      startRetry(() => setRead(next ?? unreachable));
    });

  if (!read) return { state: { status: "loading" }, retrying };
  return { state: read.status === "unreachable" ? { ...read, retry } : read, retrying };
}
