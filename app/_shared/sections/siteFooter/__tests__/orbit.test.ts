import {
  DEPTH_SCALE,
  ORBITS,
  RIDERS,
  SKY,
  depthAt,
  opacityAt,
  phaseRadians,
  riderPoint,
  scaleAt,
} from "../orbit";

const FULL_TURN = Array.from({ length: 360 }, (_, deg) => (deg * Math.PI) / 180);

describe("orbit geometry", () => {
  it("puts the front of an orbit below the core, nearest and brightest", () => {
    const front = riderPoint(ORBITS[2], Math.PI / 2);
    const back = riderPoint(ORBITS[2], -Math.PI / 2);
    expect(front.y).toBeGreaterThan(SKY.cy);
    expect(back.y).toBeLessThan(SKY.cy);
    expect(front.depth).toBeCloseTo(1);
    expect(back.depth).toBeCloseTo(0);
    expect(scaleAt(front.depth)).toBeGreaterThan(scaleAt(back.depth));
    expect(opacityAt(front.depth)).toBeGreaterThan(opacityAt(back.depth));
  });

  it("keeps every rider inside the frame at every point of its orbit", () => {
    for (const rider of RIDERS) {
      for (const angle of FULL_TURN) {
        const p = riderPoint(ORBITS[rider.orbit], angle);
        const r = (rider.d * scaleAt(depthAt(angle))) / 2;
        expect(p.x - r).toBeGreaterThanOrEqual(0);
        expect(p.x + r).toBeLessThanOrEqual(SKY.w);
        expect(p.y - r).toBeGreaterThanOrEqual(0);
        expect(p.y + r).toBeLessThanOrEqual(SKY.h);
      }
    }
  });

  it("never lets two riders on one orbit touch, however far it has turned", () => {
    // Riders on an orbit turn together, so their spacing only changes with
    // where on the ellipse they are. Check a whole turn.
    for (let o = 0; o < ORBITS.length; o++) {
      const on = RIDERS.filter((r) => r.orbit === o);
      for (const turn of FULL_TURN) {
        for (let a = 0; a < on.length; a++) {
          for (let b = a + 1; b < on.length; b++) {
            const ta = phaseRadians(on[a]) + turn;
            const tb = phaseRadians(on[b]) + turn;
            const pa = riderPoint(ORBITS[o], ta);
            const pb = riderPoint(ORBITS[o], tb);
            const gap = Math.hypot(pa.x - pb.x, pa.y - pb.y);
            const reach = (on[a].d * scaleAt(pa.depth) + on[b].d * scaleAt(pb.depth)) / 2;
            expect(gap).toBeGreaterThan(reach);
          }
        }
      }
    }
  });

  it("keeps the inner orbit clear of the wordmark at the center", () => {
    // The word's box in design units, at its largest relative size: 22px
    // (the clamp's floor) on a 342px phone sky, where riders are also drawn
    // 1.15x larger. "dLogos" in Author measures 2.66em wide in the browser;
    // its ink runs about 0.9em tall.
    const font = 22 / (342 / SKY.w);
    const halfW = (2.66 * font) / 2;
    const halfH = (0.9 * font) / 2;
    const boost = 1.15;
    for (const rider of RIDERS.filter((r) => r.orbit === 0)) {
      for (const turn of FULL_TURN) {
        const p = riderPoint(ORBITS[0], phaseRadians(rider) + turn);
        const r = (rider.d * scaleAt(p.depth) * boost) / 2;
        const dx = Math.max(0, Math.abs(p.x - SKY.cx) - halfW);
        const dy = Math.max(0, Math.abs(p.y - SKY.cy) - halfH);
        expect(Math.hypot(dx, dy)).toBeGreaterThan(r);
      }
    }
  });

  it("carries as many shows as people", () => {
    const faces = RIDERS.filter((r) => r.kind === "face").length;
    expect(faces).toBe(RIDERS.length - faces);
  });

  it("scales between the back and the front", () => {
    expect(scaleAt(0)).toBe(DEPTH_SCALE.back);
    expect(scaleAt(1)).toBeCloseTo(DEPTH_SCALE.front);
  });
});
