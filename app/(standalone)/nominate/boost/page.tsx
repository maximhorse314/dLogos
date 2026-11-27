import { FramedStepPage, type StepRouteProps } from "../_components/StepPage";
import { boostData, BoostFrame } from "../_components/frames/BoostFrame";

/** The boost step. Its frame is in the static shell; the pair, the totals and the step's data stream in, and a signed-in fan's piece loads hint-gated. */
export default function BoostStepPage(route: StepRouteProps) {
  return (
    <FramedStepPage step="boost" route={route} publish={boostData}>
      <BoostFrame route={route} />
    </FramedStepPage>
  );
}
