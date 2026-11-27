import React, { useEffect, useState } from "react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { GRAIN_SPREAD_MS, grainsFor } from "./logic";

/**
 * The claim the headline makes about a conversation, restated seven ways. The
 * order is the argument: important is the reason to bother, timely is why now,
 * absurd is the pairing no booker would reach for, fun is why anyone listens,
 * nourishing is what it leaves you with, dream is what a fan actually wants,
 * transformative is what a booked one is worth. The slot sizes itself to the
 * phrase on screen, so word length costs no layout.
 */
export const HERO_WORDS = [
  "important",
  "timely",
  "absurd",
  "fun",
  "nourishing",
  "dream",
  "transformative",
];

/** Mirrors the two grain animations in landing.module.css. */
const GRAIN_OUT_MS = 460;
/** A word is gone once the last grain has finished leaving. */
const OUT_PHASE_MS = GRAIN_SPREAD_MS + GRAIN_OUT_MS;
/** Measured from the first grain arriving, so a word sits still ~1.6s. */
const DWELL_MS = 2400;

/**
 * A phrase that dissolves grain by grain, then the next one settles in. Worn
 * by the hero headline and, at body size, by the footer's tagline.
 *
 * The `prefix` dissolves WITH the word rather than sitting still beside it.
 * That is what removes the jitter: the slot is only as wide as the phrase it
 * holds, so a centred line re-centres whenever the word's length changes, and
 * a static prefix would visibly hop on every swap. Fading the whole line means
 * the width changes while none of it is painted.
 *
 * Phases are driven by timers rather than animationend, since a background tab
 * pauses the animation and the callback would never fire (g50) — a paused line
 * is fine, a deadlocked one is not.
 */
export function CyclingWord({ prefix = "", words }: { prefix?: string; words: string[] }) {
  const [index, setIndex] = useState(0);
  // "idle" is the first word only: it is already on screen at first paint, so
  // it must not animate in on top of the hero's own entrance.
  const [phase, setPhase] = useState<"idle" | "out" | "in">("idle");
  const [cycling, setCycling] = useState(false);

  // Enabled after mount so SSR and the first client render agree, and so a
  // reader who asked for less motion keeps a still headline.
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setCycling(true);
  }, []);

  useEffect(() => {
    if (!cycling) return undefined;
    if (phase === "out") {
      const t = setTimeout(() => {
        setIndex((prev) => (prev + 1) % words.length);
        setPhase("in");
      }, OUT_PHASE_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setPhase("out"), DWELL_MS);
    return () => clearTimeout(t);
  }, [cycling, phase, index, words.length]);

  // The whole line is one dissolving unit, so the prefix is part of the phrase
  // rather than a sibling of it.
  const phrase = `${prefix}${words[index]}`;
  // Marks which grains belong to the prefix. Desktop holds them still (the line
  // is left-aligned there, so nothing before the word can move and there is no
  // hop to hide); the ≤720px centred line dissolves them with the rest.
  const prefixGrains = Array.from(prefix).length;
  const wordClass = phase === "out" ? `${s.word} ${s.wordOut}` : phase === "in" ? `${s.word} ${s.wordIn}` : s.word;

  return (
    <span className={s.wordSlot}>
      {/* ONE sizer, carrying the current phrase, so the slot is exactly as wide
          as what is on screen. Sizing it to the longest word in the list
          removes the reflow but parks that width beside every short word, which
          at 375px left ~165px of dead space after "Make". */}
      <span className={s.wordSizer}>{phrase}</span>
      {/* Re-keyed per phase so the animation always restarts from its first frame. */}
      <span key={`${index}-${phase}`} className={wordClass}>
        {grainsFor(phrase, phase === "out" ? "out" : "in").map((grain, i) => (
          <span
            key={i}
            className={i < prefixGrains ? `${s.grain} ${s.grainPrefix}` : s.grain}
            // Both values are STRINGS. A numeric custom property serializes on
            // the server and is dropped on the client, which hydration reports
            // as "extra attributes from the server: style".
            style={
              {
                "--grain-delay": `${grain.delayMs}ms`,
                "--grain-drift": String(grain.drift),
              } as React.CSSProperties
            }
          >
            {grain.char}
          </span>
        ))}
      </span>
    </span>
  );
}
