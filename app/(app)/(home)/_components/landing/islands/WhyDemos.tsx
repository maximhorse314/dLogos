"use client";

import { useEffect, useState } from "react";
import type { OrbitPod } from "@/lib/landing/data";
import { ACTIONS, ActionsView, OmniDemandView, OrbitView, StatChipView, type Tally } from "../WhyDemoViews";
import { useReveal, useRotator, useScramble } from "./motionHooks";

/**
 * The "Why dLogos" demos, live: the motion over `WhyDemoViews`. Loaded late by `lazy.tsx`; until
 * then each demo's server-rendered first moment is on screen.
 */

function ScrambleChip({ name, votes, inView }: { name: string; votes: number; inView: boolean }) {
  return <StatChipView name={name} votes={votes} display={useScramble(votes, inView)} />;
}

export function OmniDemandDemo({ tally }: { tally: Tally }) {
  const [ref, inView] = useReveal<HTMLDivElement>();
  return <OmniDemandView tally={tally} ref={ref} chip={(n) => <ScrambleChip key={n.name} name={n.name} votes={n.votes} inView={inView} />} />;
}

const CYCLE_MS = 1700;

export function ActionsDemo() {
  const [ref, inView] = useReveal<HTMLDivElement>();
  const [tick, setTick] = useState(-1);

  // One travelling highlight, from the first cell on reveal. Reduced motion
  // leaves every cell at rest (the Pages demo's honest still frame).
  useEffect(() => {
    if (!inView) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const start = window.setTimeout(() => setTick(0), 0);
    const id = window.setInterval(() => setTick((n) => n + 1), CYCLE_MS);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
  }, [inView]);

  return <ActionsView ref={ref} inView={inView} lit={tick >= 0 ? tick % ACTIONS.length : -1} />;
}

const ORBIT_ROTATE_MS = 7000;

export function OrbitDemo({ orbitPods }: { orbitPods: OrbitPod[] }) {
  const pod = orbitPods[useRotator(orbitPods.length, ORBIT_ROTATE_MS)];
  return pod ? <OrbitView pod={pod} /> : null;
}
