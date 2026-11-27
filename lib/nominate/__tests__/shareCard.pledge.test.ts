/**
 * The three pledge templates (founder round, 2026-10-07), at the level that
 * decides whether they exist in the deck.
 *
 * The DRAWING is `lib/canvas-share/candidates/draw-pledge-card.ts`, verified in
 * a browser; what is pinned here is the minting rule, because that rule is the
 * honesty one: a pledge card is a claim about a fan's money, so it exists when
 * and only when a confirmed pledge does, and what each template says without
 * the figure is decided, not improvised.
 */
import {
  PLEDGE_LEAD_SLIDE_ID,
  initialSlideIndex,
  pledgeCardSlides,
  pledgeSlideId,
  shareCardSlides,
  shareSlideAlt,
  type BackingFacts,
} from "../shareCard";

const NO_BACKING: BackingFacts = { pledgeAmountCents: null, boostAmountCents: null, backerName: null };
const PLEDGED: BackingFacts = {
  ...NO_BACKING,
  pledgeAmountCents: 2_500,
  backerName: "Sarah K.",
  beneficiary: { name: "Against Malaria Foundation", logoUrl: null },
};
/* The confirmed row came back without its cause (a failed read): the amount is real, the cause is not known. */
const PLEDGED_NO_CAUSE: BackingFacts = { ...PLEDGED, beneficiary: null };

const pledgeSlides = (facts: BackingFacts, includeAmount: boolean) =>
  shareCardSlides(facts, includeAmount).filter((s) => s.kind === "pledge");

describe("shareCardSlides mints the pledge templates", () => {
  it("mints exactly three pledge slides for a confirmed pledge, in deck order", () => {
    const slides = pledgeSlides(PLEDGED, true);
    expect(slides.map((s) => s.id)).toEqual(["pledge-cause", "pledge-figure", "pledge-pair"]);
    expect(slides.map((s) => (s.kind === "pledge" ? s.template : null))).toEqual(["cause", "figure", "pair"]);
    for (const slide of slides) expect(slide).toMatchObject({ kind: "pledge", withAmount: true });
  });

  it("mints none without a confirmed pledge", () => {
    for (const cents of [null, 0, -1, Number.NaN]) {
      expect(pledgeSlides({ ...NO_BACKING, pledgeAmountCents: cents }, true)).toEqual([]);
    }
  });

  it("never mints the old single pledge backer slide", () => {
    const slides = shareCardSlides(PLEDGED, true);
    expect(slides.some((s) => s.kind === "backer")).toBe(false);
    expect(slides.some((s) => s.id === "pledge")).toBe(false);
  });

  it("keeps the boost card on the backer renderer, behind the pledge templates", () => {
    const slides = shareCardSlides({ ...PLEDGED, boostAmountCents: 1_500 }, true);
    const ids = slides.map((s) => s.id);
    expect(ids.indexOf("boost")).toBe(ids.indexOf("pledge-pair") + 1);
    expect(slides.find((s) => s.id === "boost")).toMatchObject({ kind: "backer", backer: "boost" });
  });

  it("sits behind the lead card and the voter card, ahead of the other tones", () => {
    const ids = shareCardSlides(PLEDGED, true, 7).map((s) => s.id);
    expect(ids).toEqual([
      "tone-default",
      "voter",
      "pledge-cause",
      "pledge-figure",
      "pledge-pair",
      "tone-casual",
      "tone-hype",
      "tone-thoughtful",
      "tone-rally",
    ]);
  });
});

/**
 * THE INCLUDE-AMOUNT CONTROL. The cause card names the backer and the cause and
 * simply omits the figure; the figure card IS the figure and the pair card is
 * the invitation card without it, so neither is offered rather than drawn hollow.
 */
describe("the amount toggle", () => {
  it("with the amount, all three templates carry it", () => {
    const slides = pledgeCardSlides(true);
    expect(slides.map((s) => s.template)).toEqual(["cause", "figure", "pair"]);
    expect(slides.every((s) => s.withAmount)).toBe(true);
  });

  it("without the amount, only the cause card remains, and it says so", () => {
    const slides = pledgeCardSlides(false);
    expect(slides).toEqual([{ id: "pledge-cause", label: "Pledged, your cause", kind: "pledge", template: "cause", withAmount: false }]);
    expect(pledgeSlides(PLEDGED, false).map((s) => s.id)).toEqual(["pledge-cause"]);
  });

  it("cannot conjure a slide for a fan with no pledge", () => {
    expect(pledgeSlides(NO_BACKING, true)).toEqual([]);
    expect(pledgeSlides(NO_BACKING, false)).toEqual([]);
  });
});

describe("opening the deck after a pledge", () => {
  it("'pledge' opens on the lead pledge template, the cause card", () => {
    const slides = shareCardSlides(PLEDGED, true, 7);
    expect(PLEDGE_LEAD_SLIDE_ID).toBe(pledgeSlideId("cause"));
    expect(slides[initialSlideIndex(slides, "pledge")].id).toBe("pledge-cause");
  });

  it("falls back to the lead card when the deck has no pledge slide", () => {
    expect(initialSlideIndex(shareCardSlides(NO_BACKING, true), "pledge")).toBe(0);
    expect(initialSlideIndex(shareCardSlides(NO_BACKING, true), "pledge-figure")).toBe(0);
  });

  it("opens on a named template when asked for one", () => {
    const slides = shareCardSlides(PLEDGED, true);
    expect(slides[initialSlideIndex(slides, "pledge-figure")].id).toBe("pledge-figure");
  });
});

describe("the alt text names the template and whether the amount shows", () => {
  it("per template, with the amount", () => {
    const [cause, figure, pair] = pledgeCardSlides(true);
    expect(shareSlideAlt(cause)).toBe("Your pledge share card, your cause, showing the amount");
    expect(shareSlideAlt(figure)).toBe("Your pledge share card, the figure, showing the amount");
    expect(shareSlideAlt(pair)).toBe("Your pledge share card, the pair, showing the amount");
  });

  it("without the amount", () => {
    const [cause] = pledgeCardSlides(false);
    expect(shareSlideAlt(cause)).toBe("Your pledge share card, your cause, without the amount");
  });
});

describe("a pledge whose cause is not known", () => {
  it("is not offered the cause card, which would draw a blank where the cause goes", () => {
    expect(pledgeSlides(PLEDGED_NO_CAUSE, true).map((s) => s.id)).toEqual(["pledge-figure", "pledge-pair"]);
  });

  it("without the amount there is nothing left to draw, so no pledge card at all", () => {
    expect(pledgeSlides(PLEDGED_NO_CAUSE, false)).toEqual([]);
  });

  it("'pledge' opens on the first pledge template the deck does have", () => {
    const slides = shareCardSlides(PLEDGED_NO_CAUSE, true);
    expect(slides[initialSlideIndex(slides, "pledge")].id).toBe("pledge-figure");
  });
});
