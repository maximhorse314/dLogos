import { FramedStepPage, type StepRouteProps } from "../_components/StepPage";
import { DoneFrame, doneData } from "../_components/frames/DoneFrame";

/** Done: what to vote on next. Its frame is the static shell; the pair and the deck stream in. */
export default function DoneStepPage(route: StepRouteProps) {
  return (
    <FramedStepPage step="done" route={route} publish={doneData}>
      <DoneFrame route={route} />
    </FramedStepPage>
  );
}
