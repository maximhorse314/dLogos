"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { V3ResponsiveModal } from "@/components/v3";
import { formatCount, impressionRows, pageViewRows, totalImpressions } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface ImpressionsBoxProps {
  studio: StudioState;
}

/**
 * The impressions breakdown, opened from the stat rail's Impressions cell.
 *
 * v1 of that number is the dLogos pages: the surface we actually serve and
 * can therefore count. It leads, and everything the campaigns bought
 * elsewhere is named beside it as the wider total — that ordering is the
 * honest one, because the pages figure is measured and the rest is estimated
 * from the money at the rate fans are quoted on the boost slider.
 *
 * The rows are built to SUM to the headline (see impressionRows) rather than
 * carrying a total of their own, so a host who adds the column finds it right.
 */
export function ImpressionsBox({ studio }: ImpressionsBoxProps) {
  const [open, setOpen] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);
  const { pledges, socialImpressions, campaigns } = studio.data;

  const rows = impressionRows(pledges.chargedCents, socialImpressions, campaigns);
  const total = totalImpressions(rows);
  const pageRows = pageViewRows(socialImpressions, campaigns);
  const pagesTotal = pageRows.reduce((n, r) => n + r.value, 0);

  return (
    <>
      {/* Just the trigger: the number itself is a stat on the rail, so a
          second copy of it here would be the same fact stated twice. */}
      <button
        type="button"
        data-impressions-open
        onClick={() => setOpen(true)}
        className="text-[12.5px] font-medium text-dld-violet hover:underline dark:text-violet-300"
      >
        See the breakdown →
      </button>

      <V3ResponsiveModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Where the impressions came from"
        maxWidth="max-w-2xl"
      >
        <div data-impressions-modal className="space-y-6 px-6 pb-8">
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {rows.map((r) => {
              // Only the pages row opens: it is the one row that is itself a
              // sum of things the host can act on, one page at a time.
              const expandable = r.key === "pages";
              return (
                <li key={r.key} data-impression-detail={r.key} className="py-3">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      {expandable ? (
                        <button
                          type="button"
                          aria-expanded={pagesOpen}
                          data-impression-expand="pages"
                          onClick={() => setPagesOpen((v) => !v)}
                          className="flex items-center gap-1.5 text-left text-sm font-medium text-gray-900 hover:text-dld-violet dark:text-white"
                        >
                          {pagesOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" />
                          )}
                          {r.label}
                        </button>
                      ) : (
                        <div className="text-sm font-medium text-gray-900 dark:text-white">{r.label}</div>
                      )}
                      <div className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                        {r.detail}
                      </div>
                    </div>
                    <span className="font-mono flex-shrink-0 text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                      {formatCount(r.value)}
                    </span>
                  </div>

                  {expandable && pagesOpen && (
                    <ul
                      data-impression-pages
                      className="mt-3 space-y-1.5 rounded-lg border border-gray-100 bg-gray-50 p-3 dark:border-white/5 dark:bg-white/[0.03]"
                    >
                      {pageRows.map((p) => (
                        <li key={p.key} data-impression-page={p.key} className="flex items-center gap-3">
                          <span className="min-w-0 flex-1 truncate text-xs text-gray-700 dark:text-gray-200">
                            {p.label}
                          </span>
                          <span className="font-mono flex-shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                            {formatCount(p.value)}
                          </span>
                        </li>
                      ))}
                      <li className="flex items-center gap-3 border-t border-gray-200 pt-1.5 dark:border-white/10">
                        <span className="min-w-0 flex-1 text-xs font-semibold text-gray-900 dark:text-white">
                          Every page
                        </span>
                        <span
                          data-impression-pages-total
                          className="font-mono flex-shrink-0 text-xs font-semibold tabular-nums text-gray-900 dark:text-white"
                        >
                          {formatCount(pagesTotal)}
                        </span>
                      </li>
                    </ul>
                  )}
                </li>
              );
            })}
            <li className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1 text-sm font-semibold text-gray-900 dark:text-white">Total</span>
              <span className="font-mono flex-shrink-0 text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                {formatCount(total)}
              </span>
            </li>
          </ul>

          <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            Illustrative. Boosted reach is an estimate at about 100 people per dollar, the same figure fans see on
            the boost slider. Tagged posts are counted from mentions of the show and links to dlogos.xyz.
          </p>
        </div>
      </V3ResponsiveModal>
    </>
  );
}
