import { ViewerSwap } from "@/app/_shared/islands/viewer/ViewerSwap";
import { railFor } from "@/lib/nominate/logic";
import { loadNominateViewerPart } from "../../_lib/viewerActions";
import { flowHref } from "../../_lib/state";
import { Hole, StepPairChip, stepOwnSignature, type StepRouteProps } from "../StepPage";
import { commentVariant, type PairModel } from "../Steps";
import { ShapeSub, ShapeSubPulse, ShapeTitle, ShapeTitlePulse } from "../ShapeCopy";
import { CommentStepIsland, type ShapeData } from "../islands/CommentStepIsland";

/*
 * SHAPE (`/nominate/comment`, and `/nominate/backing-comment` after a pledge or boost) AS A
 * STATIC FRAME (docs/routes/nominate.md, "Card steps: a static frame"). The frame is the step's
 * client root (`CommentStepIsland`: the card, the Write / Record tabs, the box, the recorder's
 * first state, Back, Skip and Add your voice), built at deploy. The holes: the pair chip, the
 * title on `/comment` (its variant comes from the entry; after money it is always "Add your
 * voice.") and the line under it, whose signed-in version is the comment viewer part's.
 */

/**
 * What Shape's controls need, published once (`FramedStepPage`). `existing` is `?sig=`'s vote;
 * a signed-in fan's own comes from the viewer part (`awaitsViewer`).
 */
export async function shapeData(model: PairModel): Promise<ShapeData> {
  const { state, entry, speaker, show, step } = model;
  const variant = commentVariant(model);
  const own = await stepOwnSignature(model);
  return {
    variant,
    entryKind: entry.kind as ShapeData["entryKind"],
    speaker,
    show,
    existing: own,
    // The journey's vote is written here; every other variant attaches to one that may be the viewer's.
    awaitsViewer: variant !== "vote" && own === null,
    // Back to the step before Shape: Pledge on a journey that offers one (C1), else the picker.
    // None after a pledge: money that moved is not re-entered.
    backHref:
      entry.kind === "nominate" && step !== "backingComment" ? flowHref({ ...state, step: railFor(entry).includes("pledge") ? "pledge" : "vote", door: false }) : null,
    rallyState: state,
  };
}

export function ShapeFrame({ step, route }: { step: "comment" | "backingComment"; route: StepRouteProps }) {
  const backing = step === "backingComment";
  return (
    <CommentStepIsland
      step={step}
      chip={<StepPairChip step={step} route={route} />}
      title={
        backing ? (
          // Every comment after money (pledge, boost) says the same.
          <ShapeTitle variant="pledge" />
        ) : (
          <Hole step={step} route={route} pulse={<ShapeTitlePulse />} render={(model) => <ShapeTitle variant={commentVariant(model)} />} />
        )
      }
      sub={<Hole step={step} route={route} pulse={<ShapeSubPulse backing={backing} />} render={(model) => <ShapeSubHole model={model} />} />}
    />
  );
}

/**
 * The line under the title. The journey's vote, and a voice entry with its vote in hand
 * (`?sig=`), read nothing of the viewer. Otherwise it is Shape's viewer part: signed in, the
 * answer says whether the fan's own pledge / boost is recorded and hands the controls the fan's
 * own vote (`PublishShapeViewer`); meanwhile it pulses (a voice entry's line, the same for
 * everyone, stays).
 */
async function ShapeSubHole({ model }: { model: PairModel }) {
  const own = await stepOwnSignature(model);
  const variant = commentVariant(model);
  const signedOut = <ShapeSub variant={variant} speaker={model.speaker} show={model.show} own={own} />;
  if (variant === "vote" || (own && variant === "voice")) return signedOut;
  return (
    <ViewerSwap
      load={loadNominateViewerPart.bind(null, "comment", flowHref(model.state))}
      pending={variant === "voice" ? signedOut : <ShapeSubPulse backing={model.step === "backingComment"} />}
    >
      {signedOut}
    </ViewerSwap>
  );
}
