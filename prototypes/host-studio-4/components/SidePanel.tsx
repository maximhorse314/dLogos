"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import styles from "../hostStudio4.module.css";

/** Must match the .sheet transition in hostStudio4.module.css. */
const EXIT_MS = 260;

/** Widths in px. Resizable between the bounds by the left-edge handle. */
const WIDTH_DEFAULT = 480;
const WIDTH_WIDE = 780;
const WIDTH_MIN = 400;
const WIDTH_MAX = 900;

interface SidePanelProps {
  /** data-attribute prefix, e.g. "guest-panel" — probes key off it. */
  name: string;
  /** The open record's id, so a probe can assert WHICH row is open. */
  id: string;
  /** Accessible name of the dialog. */
  label: string;
  /** What kind of thing this is, shown left of the chrome controls. */
  kicker: string;
  /** Controls that belong to the record rather than the panel (a stage select). */
  headerRight?: React.ReactNode;
  /** Handed out so the owner can scroll to top or to a section on open. */
  scrollRef?: React.MutableRefObject<HTMLDivElement | null>;
  /**
   * Pinned to the panel's floor, OUTSIDE the scroll area. For a composer,
   * which has to stay reachable while the thing above it scrolls; a record
   * drawer passes nothing and the panel is shaped exactly as before.
   */
  footer?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * THE studio side panel: one shell, every drawer.
 *
 * A right-hand sheet rather than a centred modal — the board behind stays
 * visible, so opening a row reads as expanding it, not leaving the page. The
 * left edge is a real drag handle (pointer-based resize) and the chevron
 * toggles between the reading width and a wide one: same affordance, two
 * speeds.
 *
 * Rendered only while a record is open; the exit animation runs first and the
 * owner's `onClose` fires on a TIMER of the same length, never on a
 * transition-end event, which a hidden tab pauses along with the animation
 * itself (g50).
 *
 * Portalled to <body>, the same escape hatch the app's modals use: the studio
 * root carries `isolation: isolate` and its bands are their own positioned
 * stacking contexts, so a fixed panel rendered INSIDE them can be out-painted
 * by chrome sitting later in a sibling context — which is exactly how the
 * masthead buttons ghosted through the first version.
 */
export function SidePanel({
  name,
  id,
  label,
  kicker,
  headerRight,
  scrollRef,
  footer,
  onClose,
  children,
}: SidePanelProps) {
  const [width, setWidth] = useState(WIDTH_DEFAULT);
  const [closing, setClosing] = useState(false);
  const [dragging, setDragging] = useState(false);

  const close = useCallback(() => {
    setClosing((already) => {
      if (already) return already;
      window.setTimeout(onClose, EXIT_MS);
      return true;
    });
  }, [onClose]);

  // Escape closes, from anywhere: the panel has no focus trap, so the listener
  // lives on the window rather than on the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  /**
   * Pointer-based resize from the left edge. Width follows the pointer's
   * distance from the RIGHT edge of the viewport (the panel's fixed side),
   * clamped so it can neither vanish nor cover the whole board.
   */
  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    setDragging(true);
    const clamp = (w: number) =>
      Math.min(Math.max(w, WIDTH_MIN), Math.min(WIDTH_MAX, window.innerWidth - 80));
    const onMove = (ev: PointerEvent) => setWidth(clamp(window.innerWidth - ev.clientX));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  const wide = width >= (WIDTH_DEFAULT + WIDTH_WIDE) / 2;

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      {/* Click-away. Deliberately light: this is a side sheet, not a modal —
          the board behind stays legible. */}
      <div
        onClick={close}
        {...{ [`data-${name}-backdrop`]: "" }}
        className={`${styles.sheetBackdrop} fixed inset-0 z-40 bg-black/25 ${closing ? "opacity-0" : ""}`}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        {...{
          [`data-${name}`]: id,
          [`data-${name}-wide`]: wide ? "true" : "false",
          [`data-${name}-closing`]: closing ? "true" : "false",
        }}
        style={{ width: `min(${width}px, 100vw)` }}
        className={`${styles.sheet} ${dragging ? "" : styles.sheetGliding} fixed bottom-0 right-0 top-0 z-50 flex ${
          closing ? "translate-x-full" : "translate-x-0"
        } flex-col border-l border-gray-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#17161d]`}
      >
        {/* Drag handle: the whole left edge. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          onPointerDown={startDrag}
          {...{ [`data-${name}-resize`]: "" }}
          className="group absolute bottom-0 left-0 top-0 z-10 hidden w-2 cursor-col-resize sm:block"
        >
          <div className="mx-auto h-full w-px bg-transparent transition-colors group-hover:bg-dld-violet/50" />
          {/* The visible grip, so the edge reads as draggable at rest. */}
          <div className="absolute left-0.5 top-1/2 h-10 w-1 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-white/20" />
        </div>

        <div className="flex items-center gap-1.5 border-b border-gray-100 py-2 pl-5 pr-3 dark:border-white/5">
          <button
            type="button"
            aria-label={wide ? "Narrow the panel" : "Widen the panel"}
            title={wide ? "Narrow" : "Widen"}
            onClick={() => setWidth(wide ? WIDTH_DEFAULT : WIDTH_WIDE)}
            {...{ [`data-${name}-expand`]: "" }}
            className="rounded p-1.5 text-gray-400 transition-colors hover:text-gray-900 dark:hover:text-white"
          >
            {wide ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </button>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-500 dark:text-gray-400">
            {kicker}
          </span>
          {headerRight}
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            {...{ [`data-${name}-close`]: "" }}
            className="rounded p-1.5 text-gray-400 transition-colors hover:text-gray-900 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-7 px-5 py-5 sm:px-6">{children}</div>
        </div>

        {footer && (
          <div
            {...{ [`data-${name}-footer`]: "" }}
            className="flex-shrink-0 border-t border-gray-100 px-5 py-4 sm:px-6 dark:border-white/5"
          >
            {footer}
          </div>
        )}
      </div>
    </>,
    document.body
  );
}
