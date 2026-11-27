import { FramedStepPage, type StepRouteProps } from "../_components/StepPage";
import { ShapeFrame, shapeData } from "../_components/frames/ShapeFrame";

/** Step two, Shape: the vote and the fan's words. A static frame; the pair and its copy stream in. */
export default function CommentStepPage(route: StepRouteProps) {
  return (
    <FramedStepPage step="comment" route={route} publish={shapeData}>
      <ShapeFrame step="comment" route={route} />
    </FramedStepPage>
  );
}
