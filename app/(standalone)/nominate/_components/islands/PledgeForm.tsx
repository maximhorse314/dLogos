"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import type { BackingViewer } from "../../_lib/backingViewer";
import { PledgeStepIsland, type PledgeData } from "./PledgeStepIsland";
import { useStepData } from "./StepData";

/*
 * THE PLEDGE STEP'S FORM IN ITS FRAME (docs/routes/nominate.md, "Card steps: a static frame").
 * Imported by the frame (`frames/PledgeFrame.tsx`), so it is the step's main chunk with the press,
 * hydrated at once. ONE card (`PledgeStepIsland`): in the static shell (built at deploy) and
 * until the step's facts hole publishes `PledgeData` (`useStepData`), it renders with `data` null,
 * its data pulsing and its controls pending; then the same tree takes the data, nothing remounts.
 * It takes the frame's holes as slots: the pair chip and the recent backers.
 *
 * THE VIEWER, THE SMALLEST PIECE. The signed-in fan's part (`loadNominateViewerPart("pledge")`,
 * a `ViewerSwap` in the frame's `viewer` slot) answers with who they are (`BackingViewer`), not a
 * card: `PublishPledgeViewer` hands it here. The swap's signed-out child says "out" and its pending
 * child "waiting"; while it waits the form keeps both geometries by the layout hint
 * (`viewerPending`), so a signed-in fan never sees the identity fields first. A swap that answers
 * nothing for a signed-in fan (a refused read) shows its signed-out child: the fields, as before.
 */

/** What the viewer part says about the fan: who they are, signed out, or not answered yet. */
export type PledgeViewerSignal = BackingViewer | "out" | "waiting";

const SignalContext = createContext<(signal: PledgeViewerSignal) => () => void>(() => () => {});

/** Rendered by the frame's `ViewerSwap` (each of its three children) and by the viewer part: says what it knows, renders nothing. */
export function PublishPledgeViewer({ signal }: { signal: PledgeViewerSignal }) {
  const register = useContext(SignalContext);
  useLayoutEffect(() => register(signal), [register, signal]);
  return null;
}

export function PledgeForm({ chip, recent, viewer }: { chip: ReactNode; recent: ReactNode; viewer: ReactNode }) {
  const data = useStepData<PledgeData>();
  // Every signal mounted now: the swap mounts its signed-out and pending children together while it waits.
  const [signals, setSignals] = useState<PledgeViewerSignal[]>([]);
  const register = useCallback((signal: PledgeViewerSignal) => {
    setSignals((list) => [...list, signal]);
    return () =>
      setSignals((list) => {
        const at = list.indexOf(signal);
        return at < 0 ? list : list.filter((_, i) => i !== at);
      });
  }, []);
  const fan = signals.find((signal): signal is BackingViewer => typeof signal === "object") ?? null;
  const answered = fan !== null || (signals.includes("out") && !signals.includes("waiting"));

  return (
    <SignalContext.Provider value={register}>
      <PledgeStepIsland data={data} viewer={fan} viewerPending={!answered} chip={chip} recent={recent} />
      {viewer}
    </SignalContext.Provider>
  );
}
