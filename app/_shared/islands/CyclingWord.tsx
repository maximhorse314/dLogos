"use client";

import React, { useEffect, useRef, useState } from "react";
import s from "./cyclingWord.module.css";
import { GRAIN_SPREAD_MS, grainsFor } from "@/lib/landing/logic";

/** The claim the headline makes about a conversation, restated seven ways. */
export const HERO_WORDS = ["important", "timely", "absurd", "fun", "nourishing", "dream", "transformative"];

const GRAIN_OUT_MS = 460;
const OUT_PHASE_MS = GRAIN_SPREAD_MS + GRAIN_OUT_MS;
const DWELL_MS = 2400;

/**
 * A phrase that dissolves grain by grain, then the next one settles in —
 * `prototypes/delphi-landing/components/CyclingWord.tsx`, copied. The first
 * word is on screen at first paint (SSR) and cycling starts after mount, so the
 * server and the first client render agree; reduced motion keeps it still. It
 * only cycles while the phrase is on screen and the tab is visible: a phrase out
 * of view finishes its current change and rests, so the page can go idle.
 */
export function CyclingWord({ prefix = "", words }: { prefix?: string; words: string[] }) {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<"idle" | "out" | "in">("idle");
  const slot = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    const el = slot.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    let inView = true;
    const update = () => setSeen(inView && document.visibilityState === "visible");
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    // Read here, not into state: a reader who asked for less motion keeps the
    // first phrase, and the server render never needs to know.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    if (phase === "out") {
      const t = setTimeout(() => {
        setIndex((prev) => (prev + 1) % words.length);
        setPhase("in");
      }, OUT_PHASE_MS);
      return () => clearTimeout(t);
    }
    if (!seen) return undefined;
    const t = setTimeout(() => setPhase("out"), DWELL_MS);
    return () => clearTimeout(t);
  }, [phase, index, words.length, seen]);

  const phrase = `${prefix}${words[index]}`;
  const prefixGrains = Array.from(prefix).length;
  const wordClass = phase === "out" ? `${s.word} ${s.wordOut}` : phase === "in" ? `${s.word} ${s.wordIn}` : s.word;

  return (
    <span ref={slot} className={s.wordSlot}>
      <span className={s.wordSizer}>{phrase}</span>
      <span key={`${index}-${phase}`} className={wordClass}>
        {grainsFor(phrase, phase === "out" ? "out" : "in").map((grain, i) => (
          <span
            key={i}
            className={i < prefixGrains ? `${s.grain} ${s.grainPrefix}` : s.grain}
            style={{ "--grain-delay": `${grain.delayMs}ms`, "--grain-drift": String(grain.drift) } as React.CSSProperties}
          >
            {grain.char}
          </span>
        ))}
      </span>
    </span>
  );
}
