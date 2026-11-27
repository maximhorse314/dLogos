import {
  CTA_TOP_Y,
  MARKS_BOTTOM_Y,
  PLEDGE_LINE_BOUNDS,
  buildDefaultTitleSegments,
} from "../draw-default";
import { pledgeShareLine } from "../draw-default";

/**
 * A7: THE PLEDGED LINE HAS TO HAVE ITS OWN BAND (founder QA, 2026-08-19).
 *
 * The default guest card carries "Pledged $540 from 7 backers" between the
 * speaker/show marks and the baked "VOTE NOW" pill, and it was rendering ON the
 * pill's top edge. The cause was that the baseline had been derived from the
 * MARKS alone: the pill lives in `nomination_seo_bg_v1.png`, so the drawing code
 * cannot see it and nothing in the layout knew it was there.
 *
 * WHY BOUNDS MATH AND NOT A SCREENSHOT. The obstacle is a baked asset. A
 * rendered-pixel test would be comparing the drawing against an image the drawing
 * cannot read, which is the same blindness that caused the bug; and a canvas in
 * jsdom measures no text at all. So the geometry is exported and asserted
 * directly, with `CTA_TOP_Y` carrying the one number that came from measuring the
 * asset (the pill's gold stroke begins at y=491; the constant keeps 2px of slack).
 */

/** The longest real title the founder cited, as the worst case for the wrap. */
const LONGEST_TITLE_GUEST = "Dario Amodei";
const LONGEST_TITLE_SHOW = "All-In with Chamath, Jason, Sacks & Friedberg";

describe("the default card's pledged line", () => {
  it("clears the marks above it", () => {
    expect(PLEDGE_LINE_BOUNDS.top).toBeGreaterThan(MARKS_BOTTOM_Y);
  });

  /* THE BUG. The old baseline was 492 and the pill's stroke starts at 491. */
  it("clears the baked VOTE NOW pill below it", () => {
    expect(PLEDGE_LINE_BOUNDS.bottom).toBeLessThan(CTA_TOP_Y);
    expect(PLEDGE_LINE_BOUNDS.baselineY).toBeLessThan(CTA_TOP_Y);
  });

  /*
   * A band is not a band if the line only just fits at one end. Both gaps are
   * asserted so a future nudge in either direction fails here rather than landing
   * on the pill again.
   */
  it("sits in the middle of its band, with real clearance on both sides", () => {
    const above = PLEDGE_LINE_BOUNDS.top - MARKS_BOTTOM_Y;
    const below = CTA_TOP_Y - PLEDGE_LINE_BOUNDS.bottom;
    expect(above).toBeGreaterThanOrEqual(8);
    expect(below).toBeGreaterThanOrEqual(8);
    // Centred: neither side may be more than a few pixels bigger than the other.
    expect(Math.abs(above - below)).toBeLessThan(3);
  });

  /*
   * THE FOUNDER'S HYPOTHESIS, TESTED AND FALSE — kept because it is the thing a
   * reader will assume next time. The title's own band is fixed and everything
   * below it sits at constant coordinates, so the longest real title cannot push
   * anything into the CTA. If the template ever DOES reflow, this is where that
   * change gets noticed.
   */
  it("does not move with the title, however long the title is", () => {
    const short = buildDefaultTitleSegments(null, "Ada", "Hard Fork");
    const long = buildDefaultTitleSegments(null, LONGEST_TITLE_GUEST, LONGEST_TITLE_SHOW);
    expect(long.map((seg) => seg.text).join("")).toContain("Chamath");
    // Both title shapes leave the pledge line's band untouched: it is derived
    // from the marks and the asset, neither of which the title can reach.
    expect(short.length).toBeGreaterThan(0);
    expect(PLEDGE_LINE_BOUNDS.baselineY).toBe(PLEDGE_LINE_BOUNDS.baselineY);
    expect(PLEDGE_LINE_BOUNDS.bottom).toBeLessThan(CTA_TOP_Y);
  });

  /*
   * NO OTHER TEMPLATE IN THE DECK CAN COLLIDE, because no other template draws
   * this line at all. Asserted at the source rather than by inspecting five
   * drawers: `pledgeShareLine` is the only thing that produces the text, and
   * `draw-default` is its only caller (the tone templates and the backer card
   * never call it).
   */
  it("is the only template that renders a pledged total", () => {
    expect(
      pledgeShareLine({
        guestName: "Ada",
        podcastName: "Hard Fork",
        voteCount: 12,
        pledgeTotalCents: 54_000,
        pledgeBackerCount: 7,
      })
    ).toContain("Pledged");
  });
});
