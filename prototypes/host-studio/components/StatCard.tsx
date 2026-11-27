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
}

const DELTA_TONE = {
  up: "text-emerald-600 dark:text-emerald-400",
  down: "text-rose-600 dark:text-rose-400",
  flat: "text-gray-400 dark:text-gray-500",
} as const;

const DELTA_GLYPH = { up: "▲", down: "▼", flat: "" } as const;

/**
 * One number, one label, one signed change. Shared by Overview and Pledges so
 * a figure looks identical wherever it appears.
 */
export function StatCard({ label, value, delta, deltaLabel, note }: StatCardProps) {
  const dir = delta === undefined ? null : deltaDirection(delta);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900">
      <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">{label}</div>
      <div className="font-author mt-2 text-[28px] font-semibold tracking-[-0.02em] tabular-nums text-gray-900 dark:text-white">
        {value}
      </div>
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
    </div>
  );
}
