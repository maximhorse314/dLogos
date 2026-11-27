"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Pause, Play } from "lucide-react";
import s from "./pledges.module.css";

/**
 * THE LEDGER'S MOTION (docs/archive/superpowers/specs/2026-10-07-pledges-section-ledger-design.md, L2/L3).
 *
 * The row heads and details are server markup passed in; this island owns which row is open
 * and the line beside it.
 *
 * The line's CSS animation IS the timer: its `animationend` opens the next row, and a hold
 * pauses the animation (`animation-play-state`), so the line and the timer can never
 * disagree. In a hidden tab the animation simply waits; no state is committed by a callback
 * that might never come (g50).
 *
 * - Nothing moves in the server render or on hydration (g116): reduced motion is read through
 *   useSyncExternalStore, whose server snapshot is "not known yet".
 * - Holds: a mouse over the causes, focus inside them, a press on them, the list out of view
 *   (in view until an observer says otherwise, g258), and Pause. A finger passing over is not
 *   a hold. The pause control sits outside the held list, so Play always plays.
 * - A pick stops the rotation on that row, its line drawn full, until Play.
 * - Reduced motion: no rotation, the open row's line drawn full, no pause control.
 * - One row: no line, no pause, no buttons.
 */

export interface CauseLedgerRow {
  id: string;
  head: ReactNode;
  detail: ReactNode;
}

type Mode = "auto" | "paused" | "picked";
type LineState = "idle" | "running" | "held" | "full";
type Holds = { hover: boolean; focus: boolean; press: boolean };

const DEFAULT_INTERVAL_MS = 6500;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}
const readReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION).matches;
/** The server cannot know, and null keeps the server render and hydration still. */
const readReducedMotionOnServer = () => null;

/** Only a mouse hovers. A finger or a pen passing over is on its way somewhere else. */
const isHover = (event: ReactPointerEvent) => event.pointerType !== "touch" && event.pointerType !== "pen";

export function CauseLedger({
  label,
  footer,
  pauseLabel,
  playLabel,
  rows,
  intervalMs = DEFAULT_INTERVAL_MS,
}: {
  label: string;
  /** Shown under the rows when there is a choice to make. */
  footer: string | null;
  pauseLabel: string;
  playLabel: string;
  rows: CauseLedgerRow[];
  intervalMs?: number;
}) {
  const several = rows.length > 1;
  const reduced = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, readReducedMotionOnServer);
  const motion = reduced === null ? "pending" : reduced ? "off" : "on";
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("auto");
  const [inView, setInView] = useState(true);
  const [holds, setHolds] = useState<Holds>({ hover: false, focus: false, press: false });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!several || !el || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [several]);

  const hold = (patch: Partial<Holds>) =>
    setHolds((current) => {
      const next = { ...current, ...patch };
      return next.hover === current.hover && next.focus === current.focus && next.press === current.press
        ? current
        : next;
    });

  const held = holds.hover || holds.focus || holds.press || !inView || mode === "paused";
  const line: LineState =
    motion === "off" || mode === "picked" ? "full" : motion === "pending" ? "idle" : held ? "held" : "running";

  const advance = () => {
    if (motion !== "on" || mode !== "auto") return;
    setActive((index) => (index + 1) % rows.length);
  };

  return (
    <div
      ref={root}
      data-ledger
      className={several ? s.ledger : `${s.ledger} ${s.single}`}
      style={{ ["--ledger-ms" as string]: `${intervalMs}ms` }}
    >
      <div className={s.ledgerHead}>
        <span className={s.ledgerLabel}>{label}</span>
        {several && motion === "on" ? (
          <button
            type="button"
            className={s.ledgerPause}
            aria-label={mode === "auto" ? pauseLabel : playLabel}
            onClick={() => setMode((current) => (current === "auto" ? "paused" : "auto"))}
          >
            {mode === "auto" ? (
              <Pause aria-hidden className={s.ledgerPauseIcon} />
            ) : (
              <Play aria-hidden className={s.ledgerPauseIcon} />
            )}
          </button>
        ) : null}
      </div>

      <ul
        data-ledger-rows
        className={s.rows}
        onPointerEnter={(event) => {
          if (isHover(event)) hold({ hover: true });
        }}
        onPointerLeave={(event) => hold(isHover(event) ? { hover: false, press: false } : { press: false })}
        onPointerDown={() => hold({ press: true })}
        onPointerUp={() => hold({ press: false })}
        onPointerCancel={() => hold({ press: false })}
        onFocus={() => hold({ focus: true })}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hold({ focus: false });
        }}
      >
        {rows.map((row, index) => {
          const open = index === active;
          const detailId = `cause-${row.id}`;
          return (
            <li key={row.id} data-ledger-row data-open={open} className={s.row}>
              {several ? (
                <span className={s.line} aria-hidden>
                  {open ? <i data-ledger-fill data-state={line} className={s.fill} onAnimationEnd={advance} /> : null}
                </span>
              ) : null}
              {several ? (
                <button
                  type="button"
                  className={s.rowHead}
                  aria-expanded={open}
                  aria-controls={detailId}
                  onClick={() => {
                    setActive(index);
                    setMode("picked");
                  }}
                >
                  {row.head}
                </button>
              ) : (
                <div className={s.rowHead}>{row.head}</div>
              )}
              <div id={detailId} className={s.detail} data-open={open} inert={!open}>
                <div className={s.detailClip}>
                  <div className={s.detailIn}>{row.detail}</div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {footer ? <p className={s.ledgerFoot}>{footer}</p> : null}
    </div>
  );
}
