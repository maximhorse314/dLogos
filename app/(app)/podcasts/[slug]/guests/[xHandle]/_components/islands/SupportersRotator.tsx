"use client";

import { useEffect, useRef, useState } from "react";
import {
  SUPPORTERS_ROTATE_MS,
  SUPPORTERS_SLIDE_MS,
  SUPPORTERS_VISIBLE,
  SUPPORTER_GAP_PX,
  SUPPORTER_ROW_PX,
} from "../../_lib/railSupporters";

/**
 * THE VOTE CARD'S ROTATING SUPPORTERS LIST — the motion half of the original's `RecentVotesList`
 * (Brian's vote-card round, 2026-09-28). The rows, the header and "See all" are server markup
 * passed in; this island only holds the three-row viewport and moves the list up one row every
 * `SUPPORTERS_ROTATE_MS`, through the whole sorted set and around again. What makes that safe:
 *
 *  1. Every row is laid out at a fixed height and only a transform moves, so the card never
 *     changes height. The server renders the first rows again after the last (hidden from
 *     assistive tech) so the wrap slides on instead of jumping back.
 *  2. The DOM order never changes, only the transform, so a screen reader reads a stable list,
 *     and nothing is live-announced.
 *  3. It runs on timers, never `requestAnimationFrame` or `transitionend`: a hidden tab pauses
 *     rAF, and anything gated on one deadlocks (g50).
 *  4. It starts after mount (the first render matches the server), holds while the pointer or
 *     focus is inside (the sort select included), never starts under prefers-reduced-motion, and
 *     does not run at all with three rows or fewer.
 *
 * A new order is a new body from the `SwapRegion`; `resetKey` restarts it from the top when React
 * reuses this instance for it.
 */

const STEP_PX = SUPPORTER_ROW_PX + SUPPORTER_GAP_PX;

export function SupportersRotator({
  count,
  resetKey,
  header,
  footer,
  children,
}: {
  /** Real rows in the list (the copies after them not counted). */
  count: number;
  resetKey: string;
  header: React.ReactNode;
  footer: React.ReactNode;
  /** The list: the rows, then (above three) copies of the first three. */
  children: React.ReactNode;
}) {
  const rotates = count > SUPPORTERS_VISIBLE;

  // How many rows have moved past the top. Reaching `count` shows the copies of the first rows,
  // which is when it snaps back to 0 with no transition.
  const [step, setStep] = useState(0);
  const [sliding, setSliding] = useState(false);
  // Refs, not state: holding must not restart the interval, and the tick reads them fresh.
  const hold = useRef({ hover: false, focus: false, press: false });

  // A new order (or a new set of rows) starts again from the top, in the same render.
  const [shownKey, setShownKey] = useState(resetKey);
  if (shownKey !== resetKey) {
    setShownKey(resetKey);
    setSliding(false);
    setStep(0);
  }

  useEffect(() => {
    if (!rotates) return;
    if (typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      const h = hold.current;
      if (h.hover || h.focus || h.press) return;
      setSliding(true);
      // Never past the copies: a throttled background tab can deliver a tick before the snap.
      setStep((s) => Math.min(s + 1, count));
    }, SUPPORTERS_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [rotates, resetKey, count]);

  // The wrap: once the copy of the first row is on top, jump back to the real one unseen.
  const atEnd = rotates && step >= count;
  useEffect(() => {
    if (!atEnd) return;
    const id = window.setTimeout(() => {
      setSliding(false);
      setStep(0);
    }, SUPPORTERS_SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [atEnd]);

  const slots = Math.max(1, Math.min(SUPPORTERS_VISIBLE, count));
  const viewportPx = slots * SUPPORTER_ROW_PX + (slots - 1) * SUPPORTER_GAP_PX;

  return (
    <div
      data-supporters-list
      onPointerEnter={() => {
        hold.current.hover = true;
      }}
      onPointerLeave={() => {
        hold.current.hover = false;
      }}
      onPointerDown={(e) => {
        // Touch only: a mouse is already covered by hover, and a mouse press that ends outside
        // (the select's own popup) would never deliver the pointerup that releases it.
        if (e.pointerType !== "mouse") hold.current.press = true;
      }}
      onPointerUp={() => {
        hold.current.press = false;
      }}
      onPointerCancel={() => {
        hold.current.press = false;
      }}
      onFocus={() => {
        hold.current.focus = true;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hold.current.focus = false;
      }}
    >
      {header}
      {/* Hidden while a new order loads: the header's skeleton stands in (SwapRegion). */}
      <div className="mt-3.5 overflow-hidden group-data-[loading=replace]/swap:hidden" style={{ height: viewportPx }}>
        <div
          style={{
            transform: `translateY(${-step * STEP_PX}px)`,
            transition: sliding ? `transform ${SUPPORTERS_SLIDE_MS}ms cubic-bezier(0.2, 0, 0, 1)` : "none",
          }}
        >
          {children}
        </div>
      </div>
      {footer}
    </div>
  );
}
