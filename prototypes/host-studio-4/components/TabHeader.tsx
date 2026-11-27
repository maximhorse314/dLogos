"use client";

import React from "react";

interface TabHeaderProps {
  /** The gold-rule eyebrow over the title, where the tab has one. */
  eyebrow?: string;
  /** The tab's h2. */
  title: string;
  sub?: React.ReactNode;
  /** A quieter second line under the sub. */
  note?: React.ReactNode;
  /** Stats rail + actions, stacked top-right. TabStats first, buttons below. */
  right?: React.ReactNode;
}

/**
 * The one header band every tab opens with: eyebrow + statement + sub on the
 * left, the TabStats rail and the tab's actions stacked on the right.
 *
 * Before this existed each tab authored its own band and they drifted four
 * ways at once — two heading sizes coexisted, half the tabs opened with no
 * band at all, and `items-end` let the right column's height push the title
 * DOWN by however tall the stats happened to be, so the first line of every
 * tab sat at a different y. `items-start` pins the left block to the same
 * first line on every tab regardless of what the right column carries.
 */
export function TabHeader({ eyebrow, title, sub, note, right }: TabHeaderProps) {
  return (
    <div data-tab-header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-xl">
        {eyebrow && <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">{eyebrow}</span>}
        <h2 className={`font-author hs4-h-sec text-gray-900 dark:text-white ${eyebrow ? "mt-2" : ""}`}>
          {title}
        </h2>
        {sub && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{sub}</p>}
        {note && <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">{note}</p>}
      </div>
      {right && <div className="flex flex-shrink-0 flex-col items-end gap-3">{right}</div>}
    </div>
  );
}
