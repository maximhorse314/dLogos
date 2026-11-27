import { CONVERGE_S, convergeFrame, scatterSlots } from "../chaosLogic";

describe("scatterSlots", () => {
  const slots = scatterSlots(30);

  it("is deterministic, so server and client agree", () => {
    expect(scatterSlots(30)).toEqual(slots);
  });

  it("keeps every ask inside the stage and off the centre", () => {
    for (const sl of slots) {
      expect(sl.x).toBeGreaterThan(0.02);
      expect(sl.x).toBeLessThan(0.98);
      expect(sl.y).toBeGreaterThan(0.02);
      expect(sl.y).toBeLessThan(0.98);
      expect(Math.hypot(sl.x - 0.5, sl.y - 0.5)).toBeGreaterThan(0.12);
    }
  });

  it("spreads the asks: no two closer than a chip width", () => {
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        expect(Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y)).toBeGreaterThan(0.06);
      }
    }
  });
});

describe("convergeFrame", () => {
  const slots = scatterSlots(12);

  it("starts where the ask was scattered, fully visible", () => {
    slots.forEach((sl, i) => {
      const f = convergeFrame(sl, i, 0);
      expect(f.x).toBeCloseTo(sl.x, 6);
      expect(f.y).toBeCloseTo(sl.y, 6);
      expect(f.opacity).toBe(1);
      expect(f.scale).toBe(1);
    });
  });

  it("ends at the centre, gone", () => {
    slots.forEach((sl, i) => {
      const f = convergeFrame(sl, i, 1);
      expect(f.x).toBeCloseTo(0.5, 6);
      expect(f.y).toBeCloseTo(0.5, 6);
      expect(f.opacity).toBe(0);
    });
  });

  it("spirals: the radius only shrinks and the angle keeps turning", () => {
    const sl = slots[3];
    let prevR = Infinity;
    let prevA = -Infinity;
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const f = convergeFrame(sl, 3, p);
      const r = Math.hypot(f.x - 0.5, f.y - 0.5);
      expect(r).toBeLessThanOrEqual(prevR + 1e-9);
      prevR = r;
      const a = Math.abs(f.rot);
      expect(a).toBeGreaterThanOrEqual(prevA - 1e-9);
      prevA = a;
    }
  });

  it("runs about a second and a third, long enough to read as a vortex", () => {
    expect(CONVERGE_S).toBeGreaterThan(1);
    expect(CONVERGE_S).toBeLessThan(2);
  });
});
