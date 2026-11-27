"use client";

import React from "react";

const KEYS: Array<{ key: string; title: string; detail: string }> = [
  { key: "→", title: "Vote for it", detail: "Backs the room" },
  { key: "←", title: "Not for me", detail: "Tunes tomorrow's ten" },
  { key: "↑", title: "All in", detail: "Vote + pledge + rally" },
  { key: "↓", title: "Later", detail: "Saves to your list" },
  { key: "↵", title: "Open full room", detail: "Leaves the deck" },
];

/** Desktop-only affordance — on touch the gestures are the instruction. */
export function KeyLegend() {
  return (
    // Above the deck stage so a card flung left can never paint over it.
    <aside className="relative z-10 hidden lg:block">
      <div className="rounded-xl border border-gray-200 p-4 dark:border-dld-white/10">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400 dark:text-gray-600">
          Swipe or press
        </h2>
        <ul className="mt-3 flex flex-col gap-3">
          {KEYS.map((k) => (
            <li key={k.key} className="flex items-start gap-3">
              <kbd className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-gray-200 bg-gray-50 text-xs text-gray-600 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-gray-400">
                {k.key}
              </kbd>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-gray-800 dark:text-gray-200">
                  {k.title}
                </span>
                <span className="block text-[11px] text-gray-500 dark:text-gray-500">{k.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
