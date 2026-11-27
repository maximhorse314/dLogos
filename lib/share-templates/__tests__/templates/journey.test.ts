/**
 * Review round 3, J1 (the g65 class) — the journey chart never silently drops
 * a chair: past the cap the MOST RECENT chairs stay and the earliest fold
 * into a visible "+N earlier shows" note, so drawn + collapsed always equal
 * every show the sub counts.
 */

import { JOURNEY_MAX_PRIOR, journeyDrawnPriors } from "../../nomination/draw-nomination-journey";
import type { ShowMark } from "../../shared/types";

const show = (name: string): ShowMark => ({ name, imageUrl: null });
const shows = (n: number) => Array.from({ length: n }, (_, i) => show(`Show ${i + 1}`));

describe("journeyDrawnPriors", () => {
  it("passes through untouched at or under the cap", () => {
    for (const n of [0, 1, JOURNEY_MAX_PRIOR]) {
      const input = shows(n);
      const { drawn, earlierCount } = journeyDrawnPriors(input);
      expect(drawn).toEqual(input);
      expect(earlierCount).toBe(0);
    }
  });

  it("keeps the MOST RECENT chairs and folds the earliest into the note", () => {
    const input = shows(7);
    const { drawn, earlierCount } = journeyDrawnPriors(input);
    expect(drawn.map((s) => s.name)).toEqual(["Show 3", "Show 4", "Show 5", "Show 6", "Show 7"]);
    expect(earlierCount).toBe(2);
  });

  it("drawn + collapsed always account for every show the sub counts", () => {
    for (const n of [0, 3, 5, 6, 7, 12]) {
      const { drawn, earlierCount } = journeyDrawnPriors(shows(n));
      expect(drawn.length + earlierCount).toBe(n);
      expect(drawn.length).toBeLessThanOrEqual(JOURNEY_MAX_PRIOR);
    }
  });
});
