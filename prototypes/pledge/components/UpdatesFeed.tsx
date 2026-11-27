"use client";

import React from "react";
import { SectionShell } from "./SectionShell";
import type { UpdateEntry } from "./types";

interface UpdatesFeedProps {
  updates: UpdateEntry[];
}

/**
 * The live page's Updates section, unchanged in character — campaign news —
 * with pot events joining the feed as tagged entries. Every pot promise is
 * dated and every outcome posted (including silence), but the section
 * belongs to the nomination, not to the pot.
 */
export function UpdatesFeed({ updates }: UpdatesFeedProps) {
  // Ledger order: newest on top.
  const entries = [...updates].reverse();

  return (
    <SectionShell id="updates" title="Updates">
      {entries.length === 0 ? (
        <div className="font-dm-sans rounded-2xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15">
          The ledger starts with the founding pledge.
        </div>
      ) : (
        <ol className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-white/[0.03] sm:p-7">
          {entries.map((entry, i) => (
            <li key={entry.id} className="relative flex gap-4 pb-6 last:pb-0">
              {i < entries.length - 1 && (
                <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-gray-200 dark:bg-white/10" />
              )}
              <span className="relative z-10 mt-1.5 flex-shrink-0">
                {entry.pending ? (
                  <span className="relative flex h-[11px] w-[11px]">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
                    <span className="relative inline-flex h-[11px] w-[11px] rounded-full bg-amber-400" />
                  </span>
                ) : (
                  <span
                    className={`block h-[11px] w-[11px] rounded-full ${
                      entry.kind === "news"
                        ? "bg-dld-violet"
                        : entry.kind === "delivered" || entry.kind === "milestone" || entry.kind === "opened"
                          ? "bg-amber-400"
                          : "bg-gray-300 dark:bg-gray-600"
                    }`}
                  />
                )}
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
                  {entry.dateLabel}
                  {entry.kind !== "news" && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-700 dark:bg-dld-gold3/15 dark:text-dld-gold2">
                      PLEDGE
                    </span>
                  )}
                  {entry.pending && <span className="ml-2 text-amber-600 dark:text-amber-400">pending</span>}
                </div>
                <div className="font-dm-sans mt-0.5 text-sm font-semibold text-gray-900 dark:text-white">
                  {entry.title}
                </div>
                {entry.detail && (
                  <p className="font-dm-sans mt-0.5 text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
                    {entry.detail}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </SectionShell>
  );
}
