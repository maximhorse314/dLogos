/**
 * The Voter #N card (item 29), at the level that decides whether it exists.
 *
 * The DRAWING is a canvas composition and belongs to the browser pass; what is pinned
 * here is the rule that mints the slide, because that rule is the honesty one: a card
 * saying "Voter #0" — or "#-3", or "#4.5" from a read that went wrong — is a false claim
 * about where somebody stands on a public board, which is exactly the rule the voted
 * card's own line already follows.
 */
import {
  initialSlideIndex,
  shareCardSlides,
  shareSlideAlt,
  voterCardLabel,
  voterCardNumber,
  type BackingFacts,
} from "../shareCard";

const NO_BACKING: BackingFacts = {
  pledgeAmountCents: null,
  boostAmountCents: null,
  backerName: null,
};

describe("voterCardNumber", () => {
  it("accepts a real position", () => {
    expect(voterCardNumber(1)).toBe(1);
    expect(voterCardNumber(12_345)).toBe(12_345);
  });

  it.each([[0], [-3], [4.5], [Number.NaN], [null], [undefined]])(
    "refuses %p, which is not a position anyone holds",
    (value) => {
      expect(voterCardNumber(value as number | null | undefined)).toBeNull();
    }
  );
});

describe("voterCardLabel", () => {
  it("separates thousands, so a large board reads as a number rather than a code", () => {
    expect(voterCardLabel(13)).toBe("Voter #13");
    expect(voterCardLabel(12_345)).toBe("Voter #12,345");
  });
});

describe("shareCardSlides with a voter number", () => {
  /*
   * IT SITS SECOND, BEHIND THE DEFAULT CARD — and this is a deliberate reversal.
   *
   * The card used to lead the deck, because the deck always opened on slide 0 and
   * leading was the only way to put the fan on the card their click had promised.
   * That tied the RUNNING ORDER to the ENTRY, so the same fan saw a different deck
   * depending on which door they came through. `initialSlideIndex` now carries
   * that job, which frees the order to be one order for everybody: the canonical
   * nomination card first, then the cards that are about this fan.
   */
  it("puts the voter card second, behind the canonical nomination card", () => {
    const slides = shareCardSlides(NO_BACKING, false, 13);
    expect(slides[0]).toMatchObject({ id: "tone-default", kind: "tone" });
    expect(slides[1]).toEqual({
      id: "voter",
      label: "Voter #13",
      kind: "voter",
      voterNumber: 13,
    });
    // The five tone cards are all still there, with the voter card among them.
    expect(slides).toHaveLength(6);
    expect(slides.filter((s) => s.kind === "tone")).toHaveLength(5);
  });

  it("mints nothing from an unusable ordinal", () => {
    for (const value of [null, 0, -1]) {
      const slides = shareCardSlides(NO_BACKING, false, value);
      expect(slides.some((slide) => slide.kind === "voter")).toBe(false);
    }
  });

  it("defaults to no voter card at all, so every other caller is unchanged", () => {
    expect(shareCardSlides(NO_BACKING, false).some((s) => s.kind === "voter")).toBe(false);
  });

  /*
   * ONE ORDER, WHATEVER THE ENTRY. The property the reversal above buys: the deck
   * a fan pages through is the same sequence whether or not they arrived by
   * clicking their ordinal, so only the starting card differs.
   */
  it("keeps the same relative order with and without the voter card", () => {
    const without = shareCardSlides(NO_BACKING, false).map((s) => s.id);
    const with_ = shareCardSlides(NO_BACKING, false, 13).map((s) => s.id);
    expect(with_.filter((id) => id !== "voter")).toEqual(without);
  });

  /*
   * A pledge card and a voter card can both exist for one fan. The fan's own cards
   * group together behind the lead card, position first and money after it.
   */
  it("keeps the pledge cards when both apply", () => {
    const slides = shareCardSlides(
      { ...NO_BACKING, pledgeAmountCents: 2_500 },
      true,
      7
    );
    expect(slides.map((s) => s.kind).slice(0, 3)).toEqual(["tone", "voter", "pledge"]);
  });

  it("names the card it is in its alt text", () => {
    const voter = shareCardSlides(NO_BACKING, false, 13).find((s) => s.kind === "voter");
    expect(voter).toBeDefined();
    expect(shareSlideAlt(voter!)).toMatch(/voter number 13/i);
  });
});

describe("initialSlideIndex", () => {
  const withVoter = shareCardSlides(NO_BACKING, false, 13);

  it("opens on the voter card for the fan who clicked their ordinal", () => {
    expect(initialSlideIndex(withVoter, "voter")).toBe(1);
    expect(withVoter[initialSlideIndex(withVoter, "voter")].kind).toBe("voter");
  });

  it("opens on the lead card when nothing was asked for", () => {
    expect(initialSlideIndex(withVoter, null)).toBe(0);
    expect(initialSlideIndex(withVoter, undefined)).toBe(0);
  });

  /*
   * THE GUARD THAT MAKES THE POINTER SAFE. A caller can ask for a card this render
   * has no slide for — a voter card for a fan whose ordinal never resolved, a
   * pledge card on a plain rally — and the deck must open on something real rather
   * than on a blank index.
   */
  it("falls back to the lead card when the requested card does not exist", () => {
    const noVoter = shareCardSlides(NO_BACKING, false);
    expect(initialSlideIndex(noVoter, "voter")).toBe(0);
    expect(initialSlideIndex(noVoter, "pledge")).toBe(0);
    expect(initialSlideIndex(noVoter, "nonsense")).toBe(0);
  });

  it("never returns an index outside the deck", () => {
    for (const id of ["voter", "pledge", "boost", "tone-rally", "", "??"]) {
      const i = initialSlideIndex(withVoter, id);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(withVoter.length);
    }
  });
});
