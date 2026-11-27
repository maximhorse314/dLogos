import { VOTER_PAIR_LAYOUT } from "../../nomination/draw-voter-card";

/**
 * THE CHEVRON HAS TO SIT IN THE MIDDLE OF THE GAP (founder review, 2026-08-25).
 *
 * The authored template placed the speaker circle at top 409 (centre y 471) and
 * the show plate at top 411 (centre y 477.5) — two marks on axes 6.5px apart —
 * and put the chevron's box at centre x 206 when the real gap between the marks
 * (181 -> 251) is centred on x 216. The arrow read as hugging the speaker, which
 * is exactly what the review reported.
 *
 * Both were corrected in the port, and both are pinned here, because they are the
 * kind of thing a later nudge to one constant silently undoes. Bounds math rather
 * than a rendered comparison, for the same reason `defaultCardLayout.test.ts`
 * gives: a canvas in jsdom measures nothing at all, so the alignment a reviewer
 * would check by eye is asserted as arithmetic on the constants the draw uses.
 */
describe("the voter card's speaker/show pair", () => {
  const { speaker, podcast, chevronCentreX } = VOTER_PAIR_LAYOUT;

  it("puts both marks on one centre line", () => {
    expect(speaker.centreY).toBe(podcast.centreY);
  });

  /* THE BUG. The template's own chevron box centred on 206 against a gap centred on 216. */
  it("centres the chevron in the real gap between the marks", () => {
    const gapCentre = (speaker.right + podcast.left) / 2;
    expect(chevronCentreX).toBeCloseTo(gapCentre, 5);
  });

  it("leaves the chevron equidistant from both marks", () => {
    const toSpeaker = chevronCentreX - speaker.right;
    const toPodcast = podcast.left - chevronCentreX;
    expect(toSpeaker).toBeGreaterThan(0);
    expect(toPodcast).toBeGreaterThan(0);
    expect(Math.abs(toSpeaker - toPodcast)).toBeLessThan(0.5);
  });

  it("keeps the marks apart, so the chevron has a gap to sit in", () => {
    expect(podcast.left).toBeGreaterThan(speaker.right);
  });

  /*
   * The artboard is 1200x675 and the canvas is 1200x630, so the port drops 22.5px
   * off each end. The pair is the lowest heavy element on the card; if a future
   * size change pushed it past the crop it would be silently clipped rather than
   * failing anywhere.
   */
  it("fits inside the cropped canvas", () => {
    const { headlineTop, pairTop, pairBottom, height } = VOTER_PAIR_LAYOUT.canvas;
    expect(headlineTop()).toBeGreaterThan(0);
    expect(pairTop()).toBeGreaterThan(headlineTop());
    expect(pairBottom()).toBeLessThan(height);
  });
});
