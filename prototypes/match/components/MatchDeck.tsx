"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform, type PanInfo } from "framer-motion";
import { Bookmark, ThumbsUp, X, Zap } from "lucide-react";
import { MatchCard } from "./MatchCard";
import type { MatchAction, MatchItem } from "./types";

interface MatchDeckProps {
  stack: MatchItem[];
  /** 1-based position of the top card in the run. */
  position: number;
  total: number;
  /** True while the deepen flow owns the screen — gestures and keys go quiet. */
  locked?: boolean;
  onDecide: (action: MatchAction) => void;
  onOpenRoom: (item: MatchItem) => void;
}

/** Where a committed card flies to: [x, y, rotate]. */
const FLING: Record<MatchAction, [number, number, number]> = {
  vote: [640, -60, 18],
  skip: [-640, -60, -18],
  allIn: [0, -720, 0],
  save: [0, 640, 0],
};

/** How long a committed card takes to leave, in seconds. */
const FLING_SECONDS = 0.26;

/** Drag distance that commits. Down needs more travel — it's the easiest accidental drag. */
const THRESHOLD = { horizontal: 120, up: 120, down: 150 };

// Stamps sit below the card's own header row — at `top-6` they landed straight
// on top of the status chip.
const STAMPS: Record<MatchAction, { label: string; className: string }> = {
  vote: { label: "Booked it", className: "border-emerald-400 text-emerald-400 -rotate-12 left-6 top-20" },
  skip: { label: "Nope", className: "border-rose-400 text-rose-400 rotate-12 right-6 top-20" },
  allIn: {
    label: "All in",
    className: "border-dld-gold3 text-dld-gold2 left-1/2 top-20 -translate-x-1/2 -rotate-3",
  },
  save: {
    label: "Later",
    className: "border-teal-400 text-teal-400 left-1/2 bottom-20 -translate-x-1/2 rotate-3",
  },
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function MatchDeck({
  stack,
  position,
  total,
  locked = false,
  onDecide,
  onOpenRoom,
}: MatchDeckProps) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-320, 320], [-16, 16]);
  // A committed card dissolves on its way out. Without this it stays fully
  // opaque while it travels past the edge of the stage, reading as a bug.
  const flyOpacity = useMotionValue(1);
  const [flinging, setFlinging] = useState(false);

  // Stamps only respond to the dominant axis, so a diagonal drag doesn't light
  // up two contradictory verdicts at once.
  const voteOpacity = useTransform<number, number>([x, y], ([xv, yv]) =>
    Math.abs(xv) > Math.abs(yv) ? clamp01((xv - 30) / 110) : 0
  );
  const skipOpacity = useTransform<number, number>([x, y], ([xv, yv]) =>
    Math.abs(xv) > Math.abs(yv) ? clamp01((-xv - 30) / 110) : 0
  );
  const allInOpacity = useTransform<number, number>([x, y], ([xv, yv]) =>
    Math.abs(yv) >= Math.abs(xv) ? clamp01((-yv - 30) / 110) : 0
  );
  const saveOpacity = useTransform<number, number>([x, y], ([xv, yv]) =>
    Math.abs(yv) >= Math.abs(xv) ? clamp01((yv - 40) / 130) : 0
  );

  const top = stack[0];
  const busy = locked || flinging || !top;

  // Kept in a ref so the keyboard listener never has to re-bind on every decision.
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flightRef = useRef<Array<{ stop: () => void }>>([]);

  /** Kill the fly-out and put the stage back at neutral for the next card. */
  const resetFlight = useCallback(() => {
    // Stopping first is load-bearing: a still-running animation would otherwise
    // keep driving x/y right past the reset below and park the card off-stage.
    flightRef.current.forEach((a) => a.stop());
    flightRef.current = [];
    x.set(0);
    y.set(0);
    flyOpacity.set(1);
  }, [flyOpacity, x, y]);

  useEffect(
    () => () => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
      flightRef.current.forEach((a) => a.stop());
    },
    []
  );

  const fling = useCallback(
    (action: MatchAction) => {
      if (busyRef.current) return;
      setFlinging(true);
      // `rotate` is derived from x, so flinging x carries the tilt with it.
      const [tx, ty] = FLING[action];
      const opts = { duration: FLING_SECONDS, ease: "easeIn" as const };
      flightRef.current = [
        animate(x, tx, opts),
        animate(y, ty, opts),
        animate(flyOpacity, 0, { duration: FLING_SECONDS * 0.85, ease: "easeIn" as const }),
      ];

      // The decision commits on a timer, NOT on the animation's completion.
      // Framer drives motion values off requestAnimationFrame, which the browser
      // pauses in a background tab — hanging the commit there would leave the
      // deck stuck mid-swipe for anyone who switches away. Timers still fire.
      commitTimer.current = setTimeout(() => {
        // Snap back to neutral before the next card takes the top slot,
        // otherwise it mounts already flung off-screen.
        resetFlight();
        setFlinging(false);
        onDecide(action);
      }, FLING_SECONDS * 1000);
    },
    [flyOpacity, onDecide, resetFlight, x, y]
  );

  // Belt and braces: whatever happened to the card that just left — a stopped
  // animation, a backgrounded tab, a dismissed flow — the incoming top card
  // starts at neutral rather than inheriting its predecessor's offset.
  const topId = top?.id;
  useEffect(() => {
    if (!flinging) resetFlight();
  }, [topId, flinging, resetFlight]);

  const handleDragEnd = useCallback(
    (_: unknown, info: PanInfo) => {
      const { x: dx, y: dy } = info.offset;
      const horizontal = Math.abs(dx) > Math.abs(dy);
      if (horizontal && Math.abs(dx) > THRESHOLD.horizontal) {
        fling(dx > 0 ? "vote" : "skip");
      } else if (!horizontal && dy < -THRESHOLD.up) {
        fling("allIn");
      } else if (!horizontal && dy > THRESHOLD.down) {
        fling("save");
      }
      // Anything short of a threshold springs home via dragSnapToOrigin.
    },
    [fling]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busyRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      const map: Record<string, MatchAction> = {
        ArrowRight: "vote",
        ArrowLeft: "skip",
        ArrowUp: "allIn",
        ArrowDown: "save",
      };
      const action = map[e.key];
      if (action) {
        e.preventDefault();
        fling(action);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fling]);

  return (
    <div className="flex flex-col items-center">
      {/* `isolate` keeps the cards' z-index local to the stage. Without it a
          flung card paints over the side rails and the app's own sidebar. */}
      <div className="relative isolate z-0 h-[580px] w-full max-w-[420px]">
        {stack.length === 0 && (
          <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-gray-300 text-sm text-gray-400 dark:border-dld-white/10 dark:text-gray-600">
            Deck cleared.
          </div>
        )}

        {/* Rendered back-to-front so the top card is last in the DOM. */}
        {stack
          .map((item, depth) => ({ item, depth }))
          .reverse()
          .map(({ item, depth }) => {
            const isTop = depth === 0;
            return (
              <motion.div
                key={item.id}
                className={`absolute inset-0 ${isTop && !busy ? "cursor-grab active:cursor-grabbing" : ""}`}
                style={
                  isTop
                    ? { x, y, rotate, opacity: flyOpacity, zIndex: 10 }
                    : { zIndex: 10 - depth }
                }
                // Depth is scale + offset only. Fading a card as it's promoted
                // to the top would briefly let the one behind show through it.
                animate={{ scale: 1 - depth * 0.035, translateY: depth * 14 }}
                transition={{ type: "spring", stiffness: 320, damping: 32 }}
                drag={isTop && !busy}
                dragSnapToOrigin
                dragElastic={0.7}
                onDragEnd={isTop ? handleDragEnd : undefined}
              >
                <div className="relative h-full">
                  <MatchCard
                    item={item}
                    position={position + depth}
                    total={total}
                    interactive={isTop && !busy}
                    onOpenRoom={onOpenRoom}
                  />
                  {/* Scrim instead of opacity — keeps every card's own surface opaque. */}
                  {!isTop && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 rounded-2xl bg-white/60 dark:bg-black/50"
                      style={{ opacity: depth * 0.42 }}
                    />
                  )}
                  {isTop &&
                    (Object.keys(STAMPS) as MatchAction[]).map((action) => (
                      <motion.span
                        key={action}
                        aria-hidden
                        style={{
                          opacity:
                            action === "vote"
                              ? voteOpacity
                              : action === "skip"
                                ? skipOpacity
                                : action === "allIn"
                                  ? allInOpacity
                                  : saveOpacity,
                        }}
                        className={`font-author pointer-events-none absolute rounded-lg border-[3px] px-3 py-1 text-lg font-black uppercase tracking-wider ${STAMPS[action].className}`}
                      >
                        {STAMPS[action].label}
                      </motion.span>
                    ))}
                </div>
              </motion.div>
            );
          })}
      </div>

      {/* Action bar — the same four verdicts, for anyone not dragging */}
      <div className="mt-6 flex items-center justify-center gap-3">
        <DeckButton label="Not for me (←)" onClick={() => fling("skip")} disabled={busy}>
          <X className="h-5 w-5" aria-hidden />
        </DeckButton>
        <DeckButton label="Save for later (↓)" onClick={() => fling("save")} disabled={busy}>
          <Bookmark className="h-4 w-4" aria-hidden />
        </DeckButton>
        <DeckButton
          label="Vote (→)"
          onClick={() => fling("vote")}
          disabled={busy}
          className="h-16 w-16 border-dld-violet/40 text-dld-violet hover:bg-dld-violet hover:text-white dark:text-violet-300"
        >
          <ThumbsUp className="h-6 w-6" aria-hidden />
        </DeckButton>
        <DeckButton
          label="All in (↑)"
          onClick={() => fling("allIn")}
          disabled={busy}
          className="border-dld-gold3/50 text-dld-gold2 hover:bg-dld-gold3/15"
        >
          <Zap className="h-5 w-5" aria-hidden />
        </DeckButton>
      </div>
    </div>
  );
}

interface DeckButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}

function DeckButton({ label, onClick, disabled, className = "", children }: DeckButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`flex h-12 w-12 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm transition hover:border-gray-300 hover:text-gray-900 disabled:pointer-events-none disabled:opacity-40 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-gray-400 dark:hover:text-white ${className}`}
    >
      {children}
    </button>
  );
}
