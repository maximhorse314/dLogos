"use client";

import React, { useMemo } from "react";
import { Sheet, SheetBody } from "./Sheet";
import { domainOptions } from "@/lib/swipe/swipeLogic";
import s from "./swipe.module.css";
import type { SwipeFilter, SwipeRoom, SwipeSort } from "@/lib/swipe/types";

const SORTS: Array<{ sort: SwipeSort; label: string }> = [
  { sort: "for-you", label: "For you" },
  { sort: "top", label: "Most votes" },
  { sort: "new", label: "Newest" },
];

interface FilterSheetProps {
  open: boolean;
  rooms: readonly SwipeRoom[];
  filter: SwipeFilter;
  onPick: (next: SwipeFilter) => void;
  onClose: () => void;
}

/**
 * What the deck shows, and in what order. The categories are the shows' own,
 * offered only where at least two nominations share one, with how many each
 * opens. Picking anything restarts the deck on it.
 */
export function FilterSheet({ open, rooms, filter, onPick, onClose }: FilterSheetProps) {
  const domains = useMemo(() => domainOptions(rooms), [rooms]);
  return (
    <Sheet open={open} onClose={onClose} title="Show me" name="filter">
      <SheetBody>
        <div className={s.segment} role="radiogroup" aria-label="Order">
          {SORTS.map((o) => (
            <button key={o.sort} type="button" role="radio" aria-checked={filter.sort === o.sort} onClick={() => onPick({ ...filter, sort: o.sort })} data-swipe-sort={o.sort}>
              {o.label}
            </button>
          ))}
        </div>
        {domains.length > 0 && (
          <>
            <span className={s.label}>Category</span>
            <div className={s.chipGrid} role="radiogroup" aria-label="Category">
              <button type="button" role="radio" className={s.chip} aria-checked={filter.domain === null} onClick={() => onPick({ ...filter, domain: null })} data-swipe-domain="all">
                Everything
                <span className={s.chipCount}>{rooms.length}</span>
              </button>
              {domains.map((d) => (
                <button
                  key={d.domain}
                  type="button"
                  role="radio"
                  className={s.chip}
                  aria-checked={filter.domain === d.domain}
                  onClick={() => onPick({ ...filter, domain: d.domain })}
                  data-swipe-domain={d.domain}
                >
                  {d.domain}
                  <span className={s.chipCount}>{d.rooms}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </SheetBody>
    </Sheet>
  );
}
