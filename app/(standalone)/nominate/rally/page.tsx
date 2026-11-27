import { FramedStepPage, type StepRouteProps } from "../_components/StepPage";
import { RallyFrame } from "../_components/frames/RallyFrame";

/** Rally: the share step. A static frame built at deploy; the query string's data streams into its holes. */
export default function RallyStepPage(route: StepRouteProps) {
  return (
    <FramedStepPage step="rally" route={route}>
      <RallyFrame route={route} />
    </FramedStepPage>
  );
}
