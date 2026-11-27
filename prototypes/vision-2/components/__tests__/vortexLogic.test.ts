import { GOLDEN_ANGLE, INNER, OUTER, REST, lerpToward, markFrame, spiralSlots, vortexUnit } from "../vortexLogic";

describe("spiralSlots", () => {
  it("spaces slots by the golden angle with radius growing as sqrt", () => {
    const slots = spiralSlots(12);
    expect(slots).toHaveLength(12);
    for (let i = 1; i < slots.length; i++) {
      expect(slots[i].angle - slots[i - 1].angle).toBeCloseTo(GOLDEN_ANGLE, 10);
      expect(slots[i].rho).toBeGreaterThan(slots[i - 1].rho);
    }
    expect(slots[0].rho).toBeGreaterThan(0);
    expect(slots[11].rho).toBeLessThanOrEqual(1);
  });

  it("is deterministic, so server and client agree", () => {
    expect(spiralSlots(12)).toEqual(spiralSlots(12));
  });
});

describe("markFrame", () => {
  const slots = spiralSlots(12);
  const S = 150;

  it("closed: every mark is invisible and sits at the orb, about to spiral out", () => {
    slots.forEach((slot, i) => {
      const f = markFrame(slot, i, 12, 0, 0, 0, S);
      expect(f.opacity).toBe(0);
      // Within the +/-2.5% breathing term.
      expect(Math.hypot(f.x, f.y)).toBeLessThanOrEqual(S * REST * 1.03);
    });
  });

  it("open: every mark is fully visible on the annulus outside the orb's listen ring", () => {
    slots.forEach((slot, i) => {
      const f = markFrame(slot, i, 12, 1, 0, 0, S);
      expect(f.opacity).toBe(1);
      const r = Math.hypot(f.x, f.y);
      // Within the +/-2.5% breathing term.
      expect(r).toBeGreaterThanOrEqual(S * INNER * 0.97);
      expect(r).toBeLessThanOrEqual(S * OUTER * 1.03);
    });
  });

  it("spirals OUT: the inner marks lead the outer ones", () => {
    const inner = slots[0];
    const outer = slots[11];
    const p = 0.35;
    expect(markFrame(inner, 0, 12, p, 0, 0, S).opacity).toBeGreaterThan(markFrame(outer, 11, 12, p, 0, 0, S).opacity);
  });

  it("spins faster on the inside than the outside", () => {
    const angleOf = (slot: (typeof slots)[number], i: number, spin: number) => {
      const f = markFrame(slot, i, 12, 1, spin, 0, S);
      return Math.atan2(f.y, f.x);
    };
    const wrap = (d: number) => Math.abs(((d + Math.PI) % (2 * Math.PI)) - Math.PI);
    const innerTurn = wrap(angleOf(slots[0], 0, 1) - angleOf(slots[0], 0, 0));
    const outerTurn = wrap(angleOf(slots[11], 11, 1) - angleOf(slots[11], 11, 0));
    expect(innerTurn).toBeGreaterThan(outerTurn);
  });
});

describe("vortexUnit", () => {
  it("tightens on a phone and caps on a wide screen", () => {
    expect(vortexUnit(390)).toBe(92);
    expect(vortexUnit(1440)).toBe(150);
    expect(vortexUnit(1000)).toBeCloseTo(105, 5);
  });
});

describe("lerpToward", () => {
  it("is frame-rate independent: two half steps land where one full step does", () => {
    const one = lerpToward(0, 1, 0.1, 7);
    const two = lerpToward(lerpToward(0, 1, 0.05, 7), 1, 0.05, 7);
    expect(two).toBeCloseTo(one, 10);
  });
});
