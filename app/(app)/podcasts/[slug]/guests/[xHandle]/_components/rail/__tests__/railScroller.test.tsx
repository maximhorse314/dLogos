/**
 * THE RAIL IS ITS OWN SCROLLER (Brian, 2026-10-08).
 *
 * The rail sticks under the section nav, never grows past the window, and scrolls by
 * itself when the pointer is over it, as the Pages route's rail did. Its predecessor
 * (`RailSticky`, 2026-10-07) let a tall rail ride the page until its bottom showed and
 * pinned it there, which left the top of the vote card above the window on the way back
 * up and moved the whole page on a wheel over the rail.
 */
import { render, screen } from "@testing-library/react";
import { RailScroller } from "../RailScroller";

const OFFSET = "calc(var(--shell-top, 0px) + 47px + 2.5rem)";

it("sticks at the offset and caps its height to the window below it", () => {
  render(<RailScroller offset={OFFSET}><div>rail</div></RailScroller>);
  const el = screen.getByTestId("rail-scroller");
  expect(el.style.position).toBe("sticky");
  expect(el.style.top).toBe(OFFSET);
  expect(el.style.maxHeight).toBe(`calc(100vh - ${OFFSET})`);
});

it("scrolls on its own, without a visible scrollbar", () => {
  render(<RailScroller offset="40px"><div>rail</div></RailScroller>);
  const el = screen.getByTestId("rail-scroller");
  expect(el.style.overflowY).toBe("auto");
  expect(el.style.scrollbarWidth).toBe("none");
  expect(el.className).toContain("[&::-webkit-scrollbar]:hidden");
});
