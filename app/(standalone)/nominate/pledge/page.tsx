import { FramedStepPage, type StepRouteProps } from "../_components/StepPage";
import { pledgeData, PledgeFrame } from "../_components/frames/PledgeFrame";

/** The pledge step. A static frame (built at deploy); its data streams into holes, and a signed-in fan's identity loads hint-gated. */
export default function PledgeStepPage(route: StepRouteProps) {
  return (
    <FramedStepPage step="pledge" route={route} publish={pledgeData}>
      <PledgeFrame route={route} />
    </FramedStepPage>
  );
}
