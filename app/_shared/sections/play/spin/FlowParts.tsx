"use client";

import React, { useEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { getInitials } from "@/utils/utils";
import { reelImage } from "./Reels";
import s from "./spin.module.css";
import type { SpinLanding } from "@/lib/spin/types";

/** Every step after a yes arrives and leaves the same way, so the flow reads as one movement. */
export const STEP_MOTION = {
  initial: { opacity: 0, y: 28, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -18, transition: { duration: 0.14 } },
  transition: { type: "spring" as const, stiffness: 380, damping: 30 },
};

/** Room for three columns. Read on the client only: these panels never render on the server. */
const WIDE = "(min-width: 900px)";
export function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide;
}

export function MiniMark({ name, url, loaded, round = false, size = 52 }: { name: string; url: string; loaded: Set<string>; round?: boolean; size?: number }) {
  const radius = round ? "rounded-full" : size < 44 ? "rounded-[9px]" : "rounded-[12px]";
  const inner = round ? "rounded-full" : size < 44 ? "rounded-[7px]" : "rounded-[9px]";
  return (
    <span
      className={`block flex-none ${radius}`}
      style={{
        width: size,
        height: size,
        padding: size < 44 ? 2 : 2.5,
        background: round ? "linear-gradient(90deg, #947845, #ffcc5f, #e0c995)" : "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)",
      }}
    >
      <span className={`flex h-full w-full items-center justify-center overflow-hidden bg-[#0b0814] ${inner}`}>
        {loaded.has(url) ? (
          // eslint-disable-next-line @next/next/no-img-element -- a reel frame: the exact URL the spin preloaded (the loaded set), so it paints the frame it lands
          <img src={reelImage(url)} alt={name} draggable={false} className="h-full w-full object-cover" style={{ objectPosition: "50% 16%" }} />
        ) : (
          <span className="text-[13px] font-semibold text-white/70">{getInitials(name)}</span>
        )}
      </span>
    </span>
  );
}

/** The pair, centred on its own, with the receipt of what has happened so far under it. */
export function PairHeader({ landing, loaded, receipt }: { landing: SpinLanding; loaded: Set<string>; receipt: string }) {
  return (
    <>
      <div className="flex flex-none items-center gap-2.5" data-spin-voice-pair>
        <MiniMark name={landing.speaker.name} url={landing.speaker.imageUrl} loaded={loaded} round />
        <BlinkerArrow size="sm" />
        <MiniMark name={landing.show.name} url={landing.show.imageUrl} loaded={loaded} />
      </div>
      <span
        className="mt-2 inline-flex flex-none items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-[3px] text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-300"
        data-spin-counted
      >
        <Check className="h-3 w-3" aria-hidden />
        {receipt}
      </span>
    </>
  );
}

/**
 * A headline that does not sit still: the lines take turns, each one rising
 * in as the last one leaves. On a timer, never an animation's end (a hidden
 * tab pauses those). The box is as tall as its tallest line, so nothing under
 * it moves when the words change, and a shorter line sits in the middle of it.
 */
export function RotatingLine({ lines, className, every = 2600, still = false }: { lines: string[]; className: string; every?: number; still?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (still || lines.length < 2) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % lines.length), every);
    return () => clearInterval(t);
  }, [every, lines.length, still]);
  return (
    <div className={`relative grid w-full items-center ${className}`} data-spin-rotating aria-live="off">
      {/* Every line is laid out (invisibly) in the same cell, so the box is sized by the tallest one. */}
      {lines.map((line) => (
        <span key={line} className="invisible col-start-1 row-start-1" aria-hidden>
          {line}
        </span>
      ))}
      <AnimatePresence initial={false}>
        <motion.span
          key={lines[i]}
          className="col-start-1 row-start-1"
          initial={{ opacity: 0, y: "0.5em", filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: "-0.45em", filter: "blur(6px)" }}
          transition={{ duration: 0.34, ease: [0.2, 0, 0, 1] }}
        >
          {lines[i]}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

/**
 * A wide screen's edge: one column that runs forever, DOWN the left side or
 * UP the right (three copies on a track that moves by one). It runs past the
 * button's zone to the bottom of the screen and holds still under a cursor.
 */
/**
 * Does one copy of a wall's content fit its box? A looping wall repeats its content to
 * run forever, which with only a comment or two shows the same words stacked on top of
 * each other. When one copy fits, the wall should just sit still, centred. Starts at
 * "fits" so the first paint never shows repeats; a long list switches to the loop once measured.
 */
export function useFits(box: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>, contentKey: unknown): boolean {
  const [fits, setFits] = useState(true);
  useEffect(() => {
    const b = box.current;
    const c = content.current;
    if (!b || !c) return;
    const check = () => {
      // clientHeight includes the box's padding; only the content area can hold the words.
      const cs = getComputedStyle(b);
      const room = b.clientHeight - parseFloat(cs.paddingTop || "0") - parseFloat(cs.paddingBottom || "0");
      setFits(c.scrollHeight <= room + 1);
    };
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check);
    ro.observe(b);
    ro.observe(c);
    return () => ro.disconnect();
  }, [box, content, contentKey]);
  return fits;
}

/** A wall that sits still, centred: no loop, no fade at the edges (there is nothing running off them). */
export const STILL_WALL_STYLE: React.CSSProperties = { maskImage: "none", WebkitMaskImage: "none" };

export function SideRail({ side, seconds, label, children }: { side: "left" | "right"; seconds: number; label: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  const one = useRef<HTMLDivElement | null>(null);
  const fits = useFits(box, one, seconds);
  if (fits) {
    return (
      <div ref={box} className="-mb-[146px] flex min-h-0 flex-col justify-center pb-[146px]" data-spin-rail={side} data-spin-rail-still aria-label={label}>
        <div ref={one} className="flex flex-col gap-3">
          {children}
        </div>
      </div>
    );
  }
  return (
    <div ref={box} className={`${s.wall} ${side === "left" ? s.wallDown : ""} -mb-[146px] min-h-0`} data-spin-rail={side} aria-label={label}>
      <div className={s.wallTrack} style={{ ["--wall-dur" as string]: `${seconds}s`, ["--wall-shift" as string]: "-33.3333%" }}>
        {[0, 1, 2].map((n) => (
          <div key={n} ref={n === 0 ? one : undefined} className="flex flex-col gap-3 pb-3" aria-hidden={n > 0 || undefined}>
            {children}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The three-column frame a step uses with width to spare, or the single phone column without it. */
export function StepFrame({
  wide,
  left,
  right,
  children,
  name,
  centerClass = "",
}: {
  wide: boolean;
  left?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  name: string;
  centerClass?: string;
}) {
  const rails = wide && (left || right);
  return (
    <motion.div
      className={
        rails
          ? "relative z-10 grid h-full w-full grid-cols-[minmax(180px,340px)_minmax(400px,520px)_minmax(180px,340px)] justify-center gap-8 px-6"
          : "relative z-10 h-full w-full"
      }
      {...STEP_MOTION}
      data-spin-step={name}
      data-spin-layout={wide ? "wide" : "stacked"}
    >
      {rails && (left ?? <div />)}
      <div
        className={
          rails
            ? `flex min-h-0 flex-col items-center justify-center pb-3 pt-1 ${centerClass}`
            : `mx-auto flex h-full w-full flex-col items-center px-5 pb-3 pt-1 ${wide ? "max-w-[600px] justify-center" : "max-w-[520px]"} ${centerClass}`
        }
      >
        {children}
      </div>
      {rails && (right ?? <div />)}
    </motion.div>
  );
}
