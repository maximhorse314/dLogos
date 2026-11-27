"use client";

import { useEffect, useRef, useState } from "react";
import { PitchView, type PitchKey } from "../PitchView";

/**
 * `PitchView`, live: it opens on the cold pitch and turns to the nominated one by itself once it
 * has been on screen for a moment, so the contrast plays without a click; the first click on a
 * tab ends that. Loaded late by `LazyPitchToggle` (`lazy.tsx`); until then the server's cold pitch
 * is on screen.
 */

const AUTO_TURN_MS = 1600;

export function PitchToggle() {
  const ref = useRef<HTMLDivElement>(null);
  const [key, setKey] = useState<PitchKey>("cold");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const card = ref.current;
    if (!card || touched) return undefined;
    let timer = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        window.clearTimeout(timer);
        if (entry.isIntersecting) timer = window.setTimeout(() => setKey("nominated"), AUTO_TURN_MS);
      },
      { threshold: 0.6 },
    );
    observer.observe(card);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [touched]);

  return (
    <PitchView
      pitch={key}
      mailRef={ref}
      onPick={(next) => {
        setTouched(true);
        setKey(next);
      }}
    />
  );
}
