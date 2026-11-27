import { Suspense } from "react";
import { ViewerSwap } from "@/app/_shared/islands/viewer/ViewerSwap";
import { railFor } from "@/lib/nominate/logic";
import { loadPledgeAmounts, loadPledgeBeneficiary, loadPledgeStats, loadRecentPledges } from "../../_lib/pledgeReads";
import { flowHref } from "../../_lib/state";
import { loadNominateViewerPart } from "../../_lib/viewerActions";
import { Hole, pairModelOf, StepPairChip, type StepRouteProps } from "../StepPage";
import type { PairModel } from "../Steps";
import { PledgeForm, PublishPledgeViewer } from "../islands/PledgeForm";
import { RecentPledgePulse } from "../islands/PledgePending";
import type { PledgeData } from "../islands/PledgeStepIsland";
import { RecentPledgeLine } from "../islands/pledgeLazy";

/*
 * STEP: PLEDGE, A STATIC FRAME WITH DATA HOLES (docs/routes/nominate.md, "Card steps: a static
 * frame"). The form (`PledgeForm`, the step's main chunk with its press) is in the static shell,
 * built at deploy, pulsing until the step's data is published (`pledgeData`): the board's totals,
 * the show's own ladder and the nomination's beneficiaries, which the form's state needs (the
 * headline, the rungs, the cause, the receipt and the press all follow the chosen amount). The
 * pair chip and the recent backers are holes of their own. The viewer's part is the smallest
 * piece: who the signed-in fan is (`PublishPledgeViewer`), never the card.
 */

/** What the pledge form needs from the step's model, read per request with the step (live). */
export async function pledgeData(model: PairModel): Promise<PledgeData> {
  const { state, entry, speaker, show, hostname } = model;
  // The journey's Pledge (C1): Shape follows it either way, attached to the pledge's vote
  // after a pledge, writing the vote after a skip.
  const journey = entry.kind === "nominate" || entry.kind === "quick" || entry.kind === "voted";
  const [stats, pledgeAmounts, beneficiary] = await Promise.all([loadPledgeStats(speaker, show), loadPledgeAmounts(show), loadPledgeBeneficiary(speaker, show)]);
  return {
    speaker,
    show: { ...show, pledgeAmounts: pledgeAmounts ?? show.pledgeAmounts ?? null },
    entryKind: entry.kind === "voted" ? "voted" : "pledge",
    stats,
    beneficiary,
    hostname,
    state: { ...state, door: false },
    afterStep: railFor(entry).includes("backingComment") || journey ? "backingComment" : "rally",
    skipStep: journey ? "comment" : undefined,
  };
}

export function PledgeFrame({ route }: { route: StepRouteProps }) {
  return (
    <PledgeForm
      chip={<StepPairChip step="pledge" route={route} />}
      recent={
        <Hole
          step="pledge"
          route={route}
          pulse={<RecentPledgePulse />}
          render={async ({ speaker, show }) => <RecentPledgeLine pledges={await loadRecentPledges(speaker, show)} />}
        />
      }
      viewer={
        // No space: who the signed-in fan is, handed to the form.
        <Suspense>
          <PledgeViewer route={route} />
        </Suspense>
      }
    />
  );
}

/**
 * The signed-in fan, hint-gated (`ViewerSwap`): their name and address, and whether their vote on
 * the pair exists (`loadNominateViewerPart("pledge")`, `PublishPledgeViewer` with a `BackingViewer`).
 * Signed out (or no answer), the swap's child says so; while it waits, its pending child does.
 */
async function PledgeViewer({ route }: { route: StepRouteProps }) {
  const model = await pairModelOf("pledge", route);
  if (!model) return null;
  return (
    <ViewerSwap load={loadNominateViewerPart.bind(null, "pledge", flowHref(model.state))} pending={<PublishPledgeViewer signal="waiting" />}>
      <PublishPledgeViewer signal="out" />
    </ViewerSwap>
  );
}
