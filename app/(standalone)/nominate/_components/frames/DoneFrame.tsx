import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { ViewerSwap } from "@/app/_shared/islands/viewer/ViewerSwap";
import { skeletonId, skeletonTarget, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { loadRecommendations } from "../../_lib/data";
import { exitHref, flowHref, restartHref } from "../../_lib/state";
import { loadNominateViewerPart } from "../../_lib/viewerActions";
import s from "../nominate.module.css";
import { ChipVotedCheck, ChipVotedCheckPulse } from "../PairChip";
import { ImagePulse, pendingProps } from "../pulses";
import { Hole, StepPairChip, stepOwnSignature, type StepRouteProps } from "../StepPage";
import { claimsAVote, type PairModel } from "../Steps";
import { DoneExits, type DoneData } from "../islands/DoneExits";
import { GoToStep } from "../islands/GoToStep";
import { NextUpDeck } from "../islands/lazy";

/**
 * THE LAST STEP, DONE: real open nominations next to the one just voted for. The frame (the chip
 * row, the deck's column, the exits) is in the static shell; the pair chip, the "Vote recorded"
 * check and the next-up deck are holes; the exits wait for `doneData`. Docs: docs/routes/nominate.md.
 */
export function DoneFrame({ route }: { route: StepRouteProps }) {
  return (
    <div className={s.stepWrap} {...skeletonId("nominate-step")} {...skeletonTarget("nominate-step")}>
      <div className={s.pairChipRow}>
        <StepPairChip step="done" route={route} />
        <Hole step="done" route={route} pulse={<ChipVotedCheckPulse />} render={(model) => <VotedCheck model={model} />} />
      </div>
      <div className={s.nextWrap}>
        <Hole step="done" route={route} pulse={<DeckPulse />} render={(model) => <Deck model={model} />} />
        <DoneExits />
      </div>
    </div>
  );
}

/** The exits' hrefs. The nomination's page is the pair's by slug: after a vote it exists. */
export function doneData({ state, speaker, show }: PairModel): DoneData {
  return {
    dashboardHref: exitHref(state, "/"),
    newsHref: speaker.slug ? exitHref(state, `/podcasts/${show.slug}/guests/${speaker.slug}`) : null,
  };
}

/**
 * "Vote recorded" is never shown unearned: with `?sig=` on record (or an entry that claims no
 * vote) it shows; otherwise only the viewer part knows, and a fan with no vote on the pair is
 * sent to the step that writes one.
 */
async function VotedCheck({ model }: { model: PairModel }) {
  if (!claimsAVote(model.entry.kind) || (await stepOwnSignature(model))) return <ChipVotedCheck />;
  return (
    <ViewerSwap load={loadNominateViewerPart.bind(null, "done", flowHref(model.state))} pending={<ChipVotedCheckPulse />}>
      <ChipVotedCheckPulse />
      <GoToStep href={flowHref({ ...model.state, step: "comment", door: false })} signedOut />
    </ViewerSwap>
  );
}

async function Deck({ model }: { model: PairModel }) {
  const { state, speaker, show } = model;
  const deck = await loadRecommendations(speaker, show);
  return <NextUpDeck deck={deck ?? []} restartHref={restartHref(state)} exploreHref={exitHref(state, "/explore")} spinHref={exitHref(state, "/spin")} />;
}

/** The deck before its nominations: the title, one card and the count in their own classes. */
function DeckPulse() {
  return (
    <>
      <h2 className={s.nextTitle}>
        <TextBone text="More nominations you might like" />
      </h2>
      <div className={s.deck} aria-busy="true" aria-label="Loading more nominations">
        <span className={s.deckBack1} aria-hidden="true" />
        <span className={s.deckBack2} aria-hidden="true" />
        <div className={s.deckCard}>
          <span className={s.deckReason}>
            <TextBone text="Also wanted on this show" />
          </span>
          <div className={s.deckMarks}>
            <span className={s.deckPerson}>
              <span className={s.deckPersonInner}>
                <ImagePulse />
              </span>
            </span>
            <span className={s.chipArrow} aria-hidden="true">
              <BlinkerArrow size="sm" tone="gold" />
            </span>
            <span className={s.deckShow}>
              <span className={s.deckShowInner}>
                <ImagePulse />
              </span>
            </span>
          </div>
          <p className={s.deckTitle}>
            <TextBone text="Demis Hassabis on Lex Fridman Podcast" />
          </p>
          <div className={s.deckMeter}>
            <div className={s.deckMeterHead}>
              <span className={s.deckVotes}>
                <TextBone text="1,234 votes" />
              </span>
              <span className={s.deckTarget}>
                <TextBone text="2,500 next" />
              </span>
            </div>
            <div className={s.deckBar} />
          </div>
          <div className={s.deckActions}>
            <button type="button" {...pendingProps(false, s.btnSecondary)}>
              Skip
            </button>
            <button type="button" {...pendingProps(false, s.btnPrimary)}>
              Vote
            </button>
          </div>
        </div>
      </div>
      <p className={s.deckCount}>
        <TextBone text="1 of 10" />
      </p>
    </>
  );
}
