import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import type {
  ConditionalPledgeStatus,
  PledgeContract,
  PledgeStatus,
} from "@/interfaces/pledge";
import { PhaseOnePledgeFlow } from "@/components/podcast/pledging/PhaseOnePledgeFlow";
import { PledgeConfirmedSummary } from "@/components/podcast/pledging/PledgeConfirmedSummary";
import type { PledgeResult } from "@/components/podcast/v3/universal-share/types";

interface PledgeStepContentProps {
  selectedSpeaker: UserIdentity | null;
  selectedPodcast: Podcast | null;
  pledgeResult: PledgeResult | null;
  /** When true, render the read-only confirmed-pledge summary. */
  showSummary: boolean;
  /**
   * THE PLEDGE'S ACTUAL STATE, for the summary panel.
   *
   * Without it the summary assumed "live" and rendered one emerald "Pledge confirmed" panel for
   * every state a pledge can be in -- failed, revoked, expired, refunded, charging, or waiting on
   * a re-affirmation. `PledgeResult` carries only amounts, ids, splits and an expiry, which is
   * why the state had to arrive separately. This is the ONE live mount of that summary, so
   * leaving it unpassed meant the fix Track C shipped could not reach a fan.
   */
  pledgeOutcome?: {
    status: PledgeStatus;
    conditionalStatus: ConditionalPledgeStatus;
    reaffirmationRequiredAt?: string | null;
  } | null;
  /** Called when the user clicks "Pledge more" on the summary view. */
  onPledgeMore: () => void;
  onPledgeInitiated: (pledge: PledgeContract) => void;
  onSkip: () => void;
  onSubStepChange?: (subStep: number) => void;
}

export default function PledgeStepContent({
  selectedSpeaker,
  selectedPodcast,
  pledgeResult,
  showSummary,
  pledgeOutcome,
  onPledgeMore,
  onPledgeInitiated,
  onSkip,
  onSubStepChange,
}: PledgeStepContentProps) {
  if (showSummary && pledgeResult) {
    return (
      <PledgeConfirmedSummary
        pledgeResult={pledgeResult}
        outcome={pledgeOutcome ?? undefined}
        onPledgeMore={onPledgeMore}
      />
    );
  }

  return (
    <PhaseOnePledgeFlow
      podcast={selectedPodcast}
      speaker={selectedSpeaker}
      onConfirmed={onPledgeInitiated}
      onSkip={onSkip}
      onSubStepChange={onSubStepChange}
    />
  );
}
