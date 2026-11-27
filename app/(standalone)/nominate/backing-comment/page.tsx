import { FramedStepPage, type StepRouteProps } from "../_components/StepPage";
import { ShapeFrame, shapeData } from "../_components/frames/ShapeFrame";

/** Shape after a pledge or boost: words on the vote the money wrote. A static frame; the pair and its copy stream in. */
export default function BackingCommentStepPage(route: StepRouteProps) {
  return (
    <FramedStepPage step="backingComment" route={route} publish={shapeData}>
      <ShapeFrame step="backingComment" route={route} />
    </FramedStepPage>
  );
}
