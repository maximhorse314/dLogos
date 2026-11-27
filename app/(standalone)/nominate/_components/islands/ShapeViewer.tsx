"use client";

import { createContext, useContext, useLayoutEffect } from "react";
import type { OwnSignature } from "@/services/votes";
import type { PledgeRecapFact } from "../PledgeRecap";

/**
 * SHAPE'S VIEWER DATA, for its controls. Shape's one viewer part (`loadNominateViewerPart("comment")`)
 * answers the line under the title (its signed-in copy) and, with it, this: the signed-in fan's
 * own vote to attach the words to and prefill from, and the recap of their own confirmed pledge.
 * `CommentStepIsland` provides the setter; the part's answer renders inside it (the line is a
 * slot of the island), so it reaches the island without a second call.
 */
export type ShapeViewerData = { existing: OwnSignature | null; pledgeRecap: PledgeRecapFact | null };

export const ShapeViewerContext = createContext<((data: ShapeViewerData) => void) | null>(null);

/** Rendered by the viewer part's answer: hands the viewer's data to the island, renders nothing. */
export function PublishShapeViewer({ data }: { data: ShapeViewerData }) {
  const publish = useContext(ShapeViewerContext);
  useLayoutEffect(() => publish?.(data), [publish, data]);
  return null;
}
