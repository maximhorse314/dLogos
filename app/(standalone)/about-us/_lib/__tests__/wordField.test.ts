import { fitFontSize, holdFor, inkedPoints, isGreek, orderedAssignment, spreadPick } from "../wordField";

/** A width×height RGBA buffer with the given cells inked. */
function buffer(width: number, height: number, inked: Array<[number, number]>) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, y] of inked) data[(y * width + x) * 4 + 3] = 255;
  return data;
}

describe("isGreek", () => {
  it("tells the Greek word from the brand name", () => {
    expect(isGreek("διάλογος")).toBe(true);
    expect(isGreek("dLogos")).toBe(false);
  });
});

describe("inkedPoints", () => {
  it("samples cell centres on the grid and keeps only inked ones", () => {
    const data = buffer(8, 8, [
      [1, 1],
      [5, 1],
      [5, 5],
      [2, 2],
    ]);
    // step 4: cell centres at x,y ∈ {2, 6}… with half = 2 → 2 and 6; only (2,2) is inked among them.
    expect(inkedPoints(data, 8, 8, 4)).toEqual([{ x: 2, y: 2 }]);
    // step 2: centres at 1, 3, 5, 7 → (1,1), (5,1), (5,5).
    expect(inkedPoints(data, 8, 8, 2)).toEqual([
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 5, y: 5 },
    ]);
  });

  it("returns nothing for an empty canvas", () => {
    expect(inkedPoints(new Uint8ClampedArray(16 * 16 * 4), 16, 16, 3)).toEqual([]);
  });
});

describe("spreadPick", () => {
  const points = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 0 }));

  it("covers the whole word when there are more points than particles", () => {
    const picked = spreadPick(points, 5);
    expect(picked.map((p) => p.x)).toEqual([0, 2, 4, 6, 8]);
  });

  it("repeats points when there are more particles than points", () => {
    expect(spreadPick(points.slice(0, 2), 4).map((p) => p.x)).toEqual([0, 0, 1, 1]);
  });

  it("is empty for an empty word or no particles", () => {
    expect(spreadPick([], 5)).toEqual([]);
    expect(spreadPick(points, 0)).toEqual([]);
  });
});

describe("orderedAssignment", () => {
  it("sends the leftmost particles to the leftmost strokes, so nothing crosses the word", () => {
    const particles = [{ x: 90, y: 0 }, { x: 10, y: 0 }, { x: 50, y: 0 }, { x: 30, y: 0 }];
    const targets = [{ x: 400, y: 5 }, { x: 100, y: 5 }, { x: 300, y: 5 }, { x: 200, y: 5 }];
    const order = orderedAssignment(particles, targets);
    const targetXFor = (i: number) => targets[order[i]].x;
    // Particle x order: 10 (1), 30 (3), 50 (2), 90 (0) → target x 100, 200, 300, 400.
    expect([targetXFor(1), targetXFor(3), targetXFor(2), targetXFor(0)]).toEqual([100, 200, 300, 400]);
  });

  it("gives every particle a target even when the counts differ", () => {
    const particles = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0 }));
    const targets = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const order = orderedAssignment(particles, targets);
    expect(order).toHaveLength(6);
    expect(order.every((t) => t === 0 || t === 1)).toBe(true);
    // Monotone: once a particle is sent right, no particle to its right goes left.
    expect(order).toEqual([0, 0, 0, 1, 1, 1]);
  });
});

describe("fitFontSize", () => {
  it("fills the width when the height allows it", () => {
    // 400px wide at 100px; the box is 1000×400 → 0.88 × 1000 / 400 × 100 = 220.
    expect(fitFontSize(400, 1000, 400)).toBe(220);
  });

  it("caps by height on a short, wide box", () => {
    expect(fitFontSize(400, 1000, 200)).toBe(148);
  });

  it("falls back to the height when nothing was measured", () => {
    expect(fitFontSize(0, 1000, 200)).toBe(148);
  });
});

describe("holdFor", () => {
  it("holds the brand name longest", () => {
    expect(holdFor(1)).toBeGreaterThan(holdFor(0));
  });
});
