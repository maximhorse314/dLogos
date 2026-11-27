import { CATEGORIES } from "@/constants/categories";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import { RAILS_FIT_ID, RAILS_FIT_ROOT, railsFitVars } from "../railsFit";
import { SHELF_CARD, railCardHeight } from "../Shelf";

const { speaker, speakerShort, speakerOneLine, nomination } = SHELF_CARD;
/** A reference: /speakers on staging (2026-10-15), trending, where they're wanted, nine category shelves. */
const SPEAKERS = [speaker, nomination, speakerShort, speaker, speakerShort, speakerShort, speaker, speakerOneLine, speakerOneLine, speakerOneLine, speaker];
/** The most shelves a browse page can render: /speakers, one per category domain plus two. */
const MOST_SLOTS = 2 + new Set(CATEGORIES.map((c) => c.domain)).size;

describe("railCardHeight (cards measured on staging, 2026-10-15)", () => {
  it("sizes a person's card by name lines and fact lines", () => {
    expect(railCardHeight("speaker", "Elon Musk", 1)).toBe(speakerOneLine.height);
    expect(railCardHeight("speaker", "Elon Musk", 2)).toBe(speakerShort.height);
    expect(railCardHeight("speaker", "Alexandria Ocasio-Cortez", 2)).toBe(speaker.height);
    expect(railCardHeight("speaker", "Zohran Kwame Mamdani", 1)).toBe(194.75);
    expect(railCardHeight("speaker", "Anthony Pompliano", 1)).toBe(speakerOneLine.height);
  });

  it("sizes a show's card the same way, in its wider box", () => {
    expect(railCardHeight("podcast", "The Game with Alex Hormozi", 2)).toBe(SHELF_CARD.podcastShort.height);
    expect(railCardHeight("podcast", "Conan O’Brien Needs A Friend", 2)).toBe(SHELF_CARD.podcast.height);
  });

  it("clamps a name at two lines", () => {
    expect(railCardHeight("speaker", "A very long name that would take four lines here", 2)).toBe(speaker.height);
  });
});

describe("railsFitVars", () => {
  it("writes nothing when the build has the reference shelves", () => {
    expect(railsFitVars(SPEAKERS, MOST_SLOTS, SPEAKERS.map((c) => c.height))).toEqual({});
  });

  it("shows the slots past the reference and sizes them", () => {
    const heights = [...SPEAKERS.map((c) => c.height), speakerOneLine.height, speaker.height];
    expect(railsFitVars(SPEAKERS, MOST_SLOTS, heights)).toEqual({ "--sk-d-r11": "block", "--sk-d-r12": "block", "--sk-h-r11": speakerOneLine.height });
  });

  it("hides the slots the build has no shelf for and resizes the ones that changed", () => {
    expect(railsFitVars(SPEAKERS, MOST_SLOTS, [speaker.height, 194.75])).toEqual({
      "--sk-h-r1": 194.75,
      ...Object.fromEntries(Array.from({ length: SPEAKERS.length - 2 }, (_, i) => [`--sk-d-r${i + 2}`, "none"])),
    });
  });

  it("refuses more shelves than the skeleton has slots", () => {
    expect(() => railsFitVars(SPEAKERS, 2, [1, 2, 3])).toThrow("3 shelves for 2 skeleton slots");
  });

  it("stays under React's 500 B outlining threshold for the busiest build", () => {
    const heights = Array.from({ length: MOST_SLOTS }, (_, i) => 175.25 + i * 19.75);
    expect(fitStyleBytes(RAILS_FIT_ROOT, RAILS_FIT_ID, railsFitVars([nomination], MOST_SLOTS, heights))).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
  });
});

describe("RAILS_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it("never while its <style> waits in React's hidden block, and once revealed", () => {
    expect(fitMatches(RAILS_FIT_ROOT, RAILS_FIT_ID, "before")).toEqual({ waiting: false, inPlace: true });
  });
});
