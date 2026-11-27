import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { BOOST_TAKEOVER_COPY as COPY, boostBoardLine } from "@/lib/nominate/boostLogic";
import { loadBoostSummary } from "../../_lib/pledgeReads";
import s from "../nominate.module.css";
import { Hole, StepPairChip, type StepRouteProps } from "../StepPage";
import type { PairModel } from "../Steps";
import { BoostActions, BoostAmountLadder, BoostIdentity, BoostPublicToggle, BoostStepIsland, type BoostData } from "../islands/BoostStepIsland";

/** What the boost step's controls need: the pair (the vote and the boost row) and the URL's state (Back, Rally, Shape after the payment). */
export function boostData({ speaker, show, state }: PairModel): BoostData {
  return { speaker, show, state };
}

/**
 * STEP: BOOST, ITS STATIC FRAME (docs/routes/nominate.md, "Card steps: a static frame"). The card,
 * its copy, the amount ladder, the identity block, the public toggle and the forward row are built
 * at deploy; the holes are the pair chip and the board line (the boost totals, live). The controls
 * wait, pulsing, for `boostData`; the signed-in fan's piece is the identity block's viewer swap.
 */
export function BoostFrame({ route }: { route: StepRouteProps }) {
  return (
    <BoostStepIsland chip={<StepPairChip step="boost" route={route} />}>
      <div className={s.stepCardPledge} data-testid="boost-amount-step">
        <h2 className={s.stepTitlePledge}>{COPY.amountTitle}</h2>
        <p className={`${s.stepSub} ${s.stepSubLead}`}>{COPY.amountLead}</p>
        <Hole
          step="boost"
          route={route}
          pulse={<BoardLinePulse />}
          render={async ({ speaker, show }) => <BoardLine line={boostBoardLine(await loadBoostSummary(speaker, show))} />}
        />
        <BoostAmountLadder />
        <p className={s.pledgeNote}>{COPY.chargedToday}</p>
        <BoostIdentity />
        <BoostPublicToggle />
        <BoostActions />
      </div>
    </BoostStepIsland>
  );
}

/** The board's totals, only once the read has answered; an empty board keeps the line's box (`.boostBoardLine`), so nothing moves. */
function BoardLine({ line }: { line: string | null }) {
  return line ? (
    <p className={s.boostBoardLine} data-testid="boost-board-line">
      {line}
    </p>
  ) : (
    <p className={s.boostBoardLine} aria-hidden="true" />
  );
}

function BoardLinePulse() {
  return (
    <p className={s.boostBoardLine}>
      <TextBone text="$12,500 from 120 boosters so far." />
    </p>
  );
}
