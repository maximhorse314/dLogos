import { useEffect, useRef } from "react";
import type { useAnimationControls } from "framer-motion";
import * as sound from "@/lib/spin/sound";
import type { SpinPull } from "./useSpinMachine";
import type { SpinPhase } from "@/lib/spin/types";

function buzz(ms: number | number[]): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no haptics here */
  }
}

/**
 * One sound and one haptic per beat of a pull, and the shake when the pair locks: /spin and a page's own Spin
 * feel the same. `shake` is the controls of whatever shakes (the reels).
 */
export function useBeatFeedback({
  phase,
  pull,
  reducedMotion,
  shake,
}: {
  phase: SpinPhase;
  pull: SpinPull | null;
  reducedMotion: boolean;
  shake?: ReturnType<typeof useAnimationControls>;
}): void {
  const lastPhase = useRef(phase);
  useEffect(() => {
    if (lastPhase.current === phase) return;
    lastPhase.current = phase;
    if (phase === "leftLocked") {
      // A held person did not land just now; they never left.
      if (pull?.held !== "speaker") {
        sound.thunk();
        buzz(18);
      }
    } else if (phase === "locked") {
      sound.thunk();
      buzz(30);
      if (!reducedMotion && shake) void shake.start({ x: [0, -8, 7, -5, 3, 0], transition: { duration: 0.34 } });
    } else if (phase === "stamp") {
      if (pull?.landing.card.verdict === "jackpot") sound.jackpot();
      else sound.stampHit();
      buzz([20, 40, 60]);
    } else if (phase === "voice") {
      sound.cheer();
      buzz([30, 30, 30, 30, 80]);
    } else if (phase === "yes" || phase === "pledged") {
      sound.jackpot();
      buzz([20, 20, 20, 20, 20, 120]);
    } else if (phase === "pledge" || phase === "share") {
      sound.whoosh();
    } else if (phase === "summary") {
      sound.cheer();
      buzz([30, 30, 60]);
    }
  }, [phase, pull, reducedMotion, shake]);
}
