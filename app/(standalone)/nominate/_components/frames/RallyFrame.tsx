import { Suspense } from "react";
import { ViewerSwap } from "@/app/_shared/islands/viewer/ViewerSwap";
import { skeletonId, skeletonTarget, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { loadNominateViewerPart } from "../../_lib/viewerActions";
import { flowHref } from "../../_lib/state";
import { Hole, pairModelOf, StepPairChip, stepOwnSignature, type StepRouteProps } from "../StepPage";
import type { PairModel } from "../Steps";
import { GoToStep } from "../islands/GoToStep";
import { PublishStepData } from "../islands/StepData";
import { PublishRallySignedOut, RallyActions, RallyControls, RallyCopy, RallyMessage, RallySharePrimary, RallyTones } from "../islands/RallyControls";
import { RallyAmountChoice, RallyCatalysts, RallyDeck, RallyPlatforms } from "../islands/rallyLazy";
import { rallyAmountHeld, rallyCopyFollowsViewer, rallyData, rallySignedOutCopy, rallyViewerMode } from "./rallyData";
import s from "../nominate.module.css";

/*
 * STEP THREE, RALLY: THE STATIC FRAME (docs/routes/nominate.md, "Card steps: a static frame").
 * Built at deploy: the card, "Customize your message", the textarea, the tone chips, Share on X,
 * Back and the exit. Holes: the pair chip, the title and lead (the signed-out copy; a signed-in
 * fan's own money in the URL can change it), and the step's data (`RallyFacts`), which the
 * controls (`RallyControls`) and the lazy parts (the deck, the amount choice, the catalysts, the
 * platform buttons) read, each pulsing in its own place until then.
 */
export function RallyFrame({ route }: { route: StepRouteProps }) {
  return (
    <div className={s.stepWrap} {...skeletonId("nominate-step")} {...skeletonTarget("nominate-step")}>
      <StepPairChip step="rally" route={route} />
      <div className={s.stepCard}>
        <RallyControls>
          <h2 className={s.stepTitle}>
            <Hole step="rally" route={route} pulse={<TextBone text={TITLE_BONE} />} render={(model) => <CopyHole model={model} field="title" />} />
          </h2>
          <p className={`${s.stepSub} ${s.stepSubLead}`}>
            <Hole step="rally" route={route} pulse={<TextBone text={LEAD_BONE} />} render={(model) => <CopyHole model={model} field="lead" />} />
          </p>

          {/* THE CARD LEADS (Brian, 2026-09-26): the image comes first, the message that travels with it second. */}
          <RallyDeck />

          {/* Customize your message (Ankit, 2026-09-29): one open section, no toggle. */}
          <section className={s.messageCard} aria-labelledby="rally-customize-title">
            <div className={s.messageHead}>
              <h3 id="rally-customize-title" className={s.messageTitle}>
                Customize your message
              </h3>
            </div>
            <RallyMessage />
            <RallyTones />
            {/* Its line is held for a hinted signed-in fan whose own money is in the URL (it comes with their data). */}
            <Hole step="rally" route={route} pulse={<RallyAmountChoice />} render={(model) => <RallyAmountChoice held={rallyAmountHeld(model)} />} />
            <RallyCatalysts />
          </section>

          {/* Sized to its own label rather than to the card: a full-bleed bar for four words read as a banner. */}
          <div className={s.sharePrimaryRow}>
            <RallySharePrimary />
          </div>
          <RallyPlatforms />
          <RallyActions />
          {/* A side effect with no output: publishes the step's data to its controls (signed in: the viewer part's). */}
          <Suspense>
            <RallyFacts route={route} />
          </Suspense>
        </RallyControls>
      </div>
    </div>
  );
}

/** The longest realistic title and lead (`rallyCopyFor`), for their pulses. */
const TITLE_BONE = "Almost done! Take the next step. Share today.";
const LEAD_BONE = "You have voted. The next step is to share far and wide, so everyone sees this dialogue.";

async function CopyHole({ model, field }: { model: PairModel; field: "title" | "lead" }) {
  const own = await stepOwnSignature(model);
  return (
    <RallyCopy field={field} signedOut={rallySignedOutCopy(model)[field]} followsViewer={rallyCopyFollowsViewer(model, own)} bone={field === "title" ? TITLE_BONE : LEAD_BONE} />
  );
}

/**
 * The step's data for its controls. The money cards are the fan's own pledge / boost and the
 * voter's comment and code their own signature, so beyond a `?sig=` vote with no money in the
 * URL the signed-in fan's data is the viewer part's (`loadNominateViewerPart("rally")`), hint-gated:
 * a hinted signed-in visitor never gets the signed-out data first. "You have voted" is never shown
 * unearned: no vote on record sends the fan to Shape to write one.
 */
async function RallyFacts({ route }: { route: StepRouteProps }) {
  const model = await pairModelOf("rally", route);
  if (!model) return null;
  const own = await stepOwnSignature(model);
  const mode = rallyViewerMode(model, own);
  if (mode === "none") return <PublishStepData data={await rallyData(model, own, null)} />;
  const load = loadNominateViewerPart.bind(null, "rally", flowHref(model.state));
  if (mode === "goto") {
    return (
      <ViewerSwap load={load}>
        <GoToStep href={flowHref({ ...model.state, step: "comment", door: false })} signedOut />
      </ViewerSwap>
    );
  }
  return (
    <ViewerSwap load={load}>
      <PublishRallySignedOut data={await rallyData(model, own, null)} />
    </ViewerSwap>
  );
}
