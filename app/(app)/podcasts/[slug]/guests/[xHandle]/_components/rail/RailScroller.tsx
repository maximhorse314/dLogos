import type { ReactNode } from "react";

/**
 * The rail's own scroller (Brian, 2026-10-08), the Pages route's rail: it sticks under the
 * section nav, never grows past the window below it, and a rail taller than that scrolls
 * by itself when the pointer is over it, with no visible scrollbar. The page keeps scrolling
 * the main column; once the rail reaches its end, the wheel carries on into the page.
 *
 * The box clips, so it pads for what the cards draw past their edges: `px-7` for the vote
 * card's shadow, which reaches 28px past each side (`-mx-7` keeps the cards where they were),
 * and `pb-24` for the 56px below the last card.
 */
export function RailScroller({ offset, children }: { offset: string; children: ReactNode }) {
  return (
    <div
      data-testid="rail-scroller"
      className="-mx-7 px-7 pb-24 [&::-webkit-scrollbar]:hidden"
      style={{
        position: "sticky",
        top: offset,
        maxHeight: `calc(100vh - ${offset})`,
        overflowY: "auto",
        scrollbarWidth: "none",
      }}
    >
      {children}
    </div>
  );
}
