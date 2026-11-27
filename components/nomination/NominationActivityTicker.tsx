"use client";

import { useEffect, useRef, useState } from "react";
import {
  activityVerb,
  relativeAge,
  type NominationActivity,
} from "@/lib/nomination/activityTypes";
import c from "./nominationActivityTicker.module.css";

/** How long each line holds before the next. */
export const ACTIVITY_ROTATE_MS = 4500;

/**
 * A NOMINATION'S OWN LIVE ACTIVITY, one line at a time.
 *
 * Extracted from the landing's featured poster so every card surface renders
 * the identical line — the poster, the landing grid, /explore's grid and rails,
 * /speakers' rail and the fan dashboard. The poster keeping a private copy is
 * precisely how six surfaces drift.
 *
 * THREE THINGS ARE LOAD-BEARING:
 *
 *  1. Every line is laid out and only OPACITY changes (see the stylesheet), so
 *     the card cannot resize as the ticker advances.
 *  2. Rotation runs on a `setInterval`, never `requestAnimationFrame` or an
 *     `animationend` callback: rAF is paused in a hidden tab, so anything gated
 *     on one deadlocks permanently (g50). Timers still fire when throttled.
 *  3. Ages resolve against the payload's own `asOf`, never the wall clock.
 *     These pages are SSR/statically generated and CDN-cached, so a `Date.now()`
 *     read during render disagrees between server and client (g116).
 *
 * A nomination with no usable activity renders NOTHING but its reserved height:
 * a card that has been quiet says so by staying quiet, rather than inventing a
 * pulse.
 */
export function NominationActivityTicker({
  activity,
  asOf,
  reserveHeight = true,
  size = "grid",
  rotateMs = ACTIVITY_ROTATE_MS,
}: {
  activity: readonly NominationActivity[] | undefined;
  /** The snapshot the payload was built at. Ages are relative to it. */
  asOf: string | undefined;
  /**
   * Keep the line's height when there is nothing to show. TRUE on card
   * surfaces, where a row of cards must bottom out flat; false on the featured
   * poster, which stands alone.
   */
  reserveHeight?: boolean;
  size?: "grid" | "rail";
  rotateMs?: number;
}) {
  const rows = (activity ?? []).filter((row) => activityVerb(row.kind) !== null);
  const [index, setIndex] = useState(0);
  // A ref, not state: pausing must not tear down and restart the interval (that
  // would let a flurry of pointer events reset the rotateMs clock instead of
  // just holding it), and the interval callback reads it fresh on every tick.
  const pausedRef = useRef(false);

  useEffect(() => {
    if (rows.length <= 1) return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    // Reduced motion holds the FIRST line rather than hiding the ticker: the
    // information is the point, the movement is the decoration.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (!pausedRef.current) setIndex((i) => i + 1);
    }, rotateMs);
    return () => window.clearInterval(id);
  }, [rows.length, rotateMs]);

  const pause = () => {
    pausedRef.current = true;
  };
  const resume = () => {
    pausedRef.current = false;
  };

  const classes = [c.ticker, size === "rail" ? c.tickerRail : null, reserveHeight ? null : c.tickerFlat]
    .filter(Boolean)
    .join(" ");

  if (rows.length === 0 || !asOf) {
    if (!reserveHeight) return null;
    // Reserved, and announced as empty so a verification pass can tell a quiet
    // nomination from a broken ticker.
    return <div className={classes} data-nomination-activity="empty" aria-hidden="true" />;
  }

  const activeIndex = index % rows.length;

  return (
    <div
      className={classes}
      data-nomination-activity="live"
      onPointerEnter={pause}
      onPointerDown={pause}
      onPointerLeave={resume}
      onPointerUp={resume}
      onPointerCancel={resume}
    >
      {rows.map((row, i) => (
        <span
          key={row.id}
          className={i === activeIndex ? `${c.line} ${c.lineActive}` : c.line}
          aria-hidden={i !== activeIndex}
        >
          <span className={c.name}>{row.actorName}</span> {activityVerb(row.kind)}
          <span className={c.age}>{relativeAge(row.createdAt, asOf)}</span>
        </span>
      ))}
    </div>
  );
}

export default NominationActivityTicker;
