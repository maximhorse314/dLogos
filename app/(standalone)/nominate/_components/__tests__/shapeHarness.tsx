import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { CommentStepIsland, type ShapeData } from "../islands/CommentStepIsland";
import { PublishShapeViewer, type ShapeViewerData } from "../islands/ShapeViewer";
import { PublishStepData, StepDataProvider } from "../islands/StepData";

/**
 * Shape's frame as the page renders it (`FramedStepPage` → `ShapeFrame`): the island under the
 * step's data channel with `data` published, and the viewer part's answer when `viewer` is given
 * (it renders in the island's `sub` slot). `mode: "write"` presses the Write a comment tab.
 * Not a test file (jest matches `*.test.tsx`).
 */
export function renderShape(
  data: ShapeData,
  { step = "comment", viewer = null, mode = "record" }: { step?: "comment" | "backingComment"; viewer?: ShapeViewerData | null; mode?: "write" | "record" } = {},
) {
  const view = render(
    <StepDataProvider>
      <PublishStepData data={data} />
      <CommentStepIsland step={step} chip={null} title={null} sub={viewer ? <PublishShapeViewer data={viewer} /> : null} />
    </StepDataProvider>,
  );
  if (mode === "write") fireEvent.click(screen.getByRole("tab", { name: "Write a comment" }));
  return view;
}
