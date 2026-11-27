import { spinShows, spinSpeakers } from "@/lib/spin/data";
import { unchartedLanding } from "@/lib/spin/spinLogic";
import { deckItems } from "../spin/useSpinShareCard";

// ViewerProvider imports the viewer's Server Action module, whose session read awaits `connection()`; jsdom cannot load `next/server`.
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/share/shareImageActions", () => ({ shareImageAction: jest.fn() }));

const landing = unchartedLanding(spinSpeakers[0], spinShows[0]);
const ids = (votes: number | null, comment?: string) => deckItems({ landing, votes, comment, commenter: "Ankit" }).map((c) => c.id);

describe("spin share deck", () => {
  it("offers no counting card, and no empty pitch, on an Uncharted pairing with no known votes", () => {
    expect(ids(null)).toEqual(["ask"]);
  });

  it("offers first movers on a real zero, and holds the cards that misread at zero", () => {
    const zero = ids(0);
    expect(zero).toContain("first-movers");
    expect(zero).not.toContain("to-the-host");
    expect(zero).not.toContain("rally-poster");
    expect(zero).not.toContain("count");
  });

  it("leads with the fan's own comment, then the ask, then the gallery", () => {
    const deck = ids(1, "They would argue for hours.");
    expect(deck[0]).toBe("yours");
    expect(deck[1]).toBe("ask");
    expect(deck[2]).toBe("count");
  });

  it("mixes in the gallery families once real votes exist, each gated by its own rule", () => {
    const early = ids(1);
    expect(early).toEqual(expect.arrayContaining(["count", "rally-poster", "to-the-host", "first-movers"]));
    // First movers is only for a small count; a big nomination gets the milestone instead.
    const big = ids(1200);
    expect(big).not.toContain("first-movers");
    expect(big).toContain("milestone");
  });
});
