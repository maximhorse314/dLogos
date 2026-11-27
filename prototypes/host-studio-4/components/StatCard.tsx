"use client";

import React from "react";
import { deltaDirection } from "./studioLogic";

interface StatCardProps {
  label: string;
  value: string;
  /** Signed change vs the previous equal window. Omit to render no chip. */
  delta?: number;
  /** Trailing words on the chip, e.g. "this period". */
  deltaLabel?: string;
  /** Optional clause under the value — used for the pledge vocabulary rules. */
  note?: string;
  /**
   * Optional control under the note. INSIDE the card, not after it: the rail's
   * cells are equal height, so anything rendered as a sibling is clipped by
   * the cell it belongs to.
   */
  action?: React.ReactNode;
}

/**
 * v4 keeps v3's restraint: it takes the mock's restraint: a rise is gold, a fall is simply quiet. The
 * glyph still states the direction, so nothing is hidden — the page just stops
 * shouting green and red at eight numbers at once.
 */
const DELTA_TONE = {
  up: "hs4-delta-up",
  down: "text-gray-500 dark:text-gray-400",
  flat: "text-gray-400 dark:text-gray-500",
} as const;

const DELTA_GLYPH = { up: "▲", down: "▼", flat: "" } as const;

/**
 * One number, one label, one signed change.
 *
 * v3 renders it as a CELL, not a card: the mock states its stats as one
 * hairline grid with a single outer border, so a stat carries no box of its
 * own. The container (StatRail) supplies the border, the radius and the
 * surface; this supplies the divider and the padding.
 */
export function StatCard({ label, value, delta, deltaLabel, note, action }: StatCardProps) {
  const dir = delta === undefined ? null : deltaDirection(delta);

  return (
    <div className="hs4-kpi h-full p-5">
      <div className="hs4-k">{label}</div>
      <div className="font-author hs4-v mt-2.5 tabular-nums">{value}</div>
      {dir && (
        <div className={`mt-1 text-xs font-medium tabular-nums ${DELTA_TONE[dir]}`}>
          {dir === "flat" ? (
            <>&mdash; no change{deltaLabel ? ` ${deltaLabel}` : ""}</>
          ) : (
            <>
              {DELTA_GLYPH[dir]} {delta! > 0 ? "+" : ""}
              {delta!.toLocaleString("en-US")}
              {deltaLabel ? ` ${deltaLabel}` : ""}
            </>
          )}
        </div>
      )}
      {note && <p className="mt-2 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">{note}</p>}
      {action && <div className="mt-2.5">{action}</div>}
    </div>
  );
}
