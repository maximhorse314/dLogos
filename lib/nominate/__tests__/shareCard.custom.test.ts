/**
 * The nomination's own admin-uploaded cards, at the level that decides which
 * slides exist and where they sit.
 *
 * THE BUG: an admin can upload up to nine custom cards for a nomination
 * (`custom_share_templates`) and curate some of them into the guest page's own
 * hero carousel — a fan reaches Rally having just SEEN those exact cards on
 * the page — but the rally deck only ever offered the five generic tone
 * templates plus the fan's own voter/backer cards. The curated cards were
 * built, stored, and shown everywhere except the one place a fan is actually
 * asked to share something.
 */
import {
  initialSlideIndex,
  shareCardSlides,
  shareSlideAlt,
  type BackingFacts,
  type NominationCustomCard,
} from "../shareCard";
import { nominationCustomCards, type CustomCardRow } from "../liveData";

const NO_BACKING: BackingFacts = {
  pledgeAmountCents: null,
  boostAmountCents: null,
  backerName: null,
};

describe("nominationCustomCards", () => {
  /**
   * Carousel membership is not a permission (Ankit, 2026-09-04). Every row is an
   * image an admin uploaded FOR SHARING; `hero_order` only ever answered which
   * of them the guest page's hero rotates through. The deck offers all of them,
   * with the admin's expressed order leading.
   */
  it("offers every uploaded card, carousel-ordered first, then the rest by slot", () => {
    const rows: CustomCardRow[] = [
      { slot: 1, image_url: "https://x/c1.jpg", hero_order: 2 },
      { slot: 3, image_url: "https://x/c3.jpg", hero_order: null },
      { slot: 2, image_url: "https://x/c2.jpg", hero_order: null },
      { slot: 4, image_url: "https://x/c4.jpg", hero_order: 1 },
    ];
    expect(nominationCustomCards(rows)).toEqual([
      { slot: 4, imageUrl: "https://x/c4.jpg" },
      { slot: 1, imageUrl: "https://x/c1.jpg" },
      { slot: 2, imageUrl: "https://x/c2.jpg" },
      { slot: 3, imageUrl: "https://x/c3.jpg" },
    ]);
  });

  it("offers a card the admin never put in the carousel — the reversed rule", () => {
    const rows: CustomCardRow[] = [{ slot: 3, image_url: "https://x/c3.jpg", hero_order: null }];
    expect(nominationCustomCards(rows)).toEqual([{ slot: 3, imageUrl: "https://x/c3.jpg" }]);
  });

  it("is empty only when the nomination genuinely has no uploads", () => {
    expect(nominationCustomCards([])).toEqual([]);
  });
});

describe("shareCardSlides with the nomination's own curated cards", () => {
  const cards: NominationCustomCard[] = [
    { slot: 4, imageUrl: "https://x/c4.jpg" },
    { slot: 1, imageUrl: "https://x/c1.jpg" },
  ];

  it("puts them right behind the canonical default card, ahead of the fan's own", () => {
    const slides = shareCardSlides(NO_BACKING, false, 13, cards);
    expect(slides.map((s) => s.id)).toEqual([
      "tone-default",
      "custom-4",
      "custom-1",
      "voter",
      "tone-casual",
      "tone-hype",
      "tone-thoughtful",
      "tone-rally",
    ]);
    expect(slides[1]).toEqual({ id: "custom-4", label: "Card 4", kind: "custom", slot: 4, imageUrl: "https://x/c4.jpg" });
  });

  it("defaults to none, so every caller that never heard of them is unchanged", () => {
    const without = shareCardSlides(NO_BACKING, false).map((s) => s.id);
    expect(without).toEqual(["tone-default", "tone-casual", "tone-hype", "tone-thoughtful", "tone-rally"]);
    expect(without.some((id) => id.startsWith("custom-"))).toBe(false);
  });

  it("names the card and its slot in its alt text", () => {
    const slide = shareCardSlides(NO_BACKING, false, null, cards)[1];
    expect(shareSlideAlt(slide)).toBe("A share card for this nomination, design 4");
  });

  it("can still be opened directly by id, same as any other slide", () => {
    const slides = shareCardSlides(NO_BACKING, false, null, cards);
    expect(initialSlideIndex(slides, "custom-1")).toBe(slides.findIndex((s) => s.id === "custom-1"));
  });
});
