import { FIELD_STEPS } from "../copy";
import { DIM, FIELD_NODES, NODE_INDEX, cumulativeLegend, fieldBufferSize, focusAt, nodeOn, orbAlpha, particleBudget, reveal } from "../fieldLogic";

describe("node reveal", () => {
  it("starts with only the speaker and the show lit", () => {
    expect(reveal(0)).toEqual([1, 1, 0, 0, 0]);
    expect(reveal(-1)).toEqual([1, 1, 0, 0, 0]);
  });

  it("ends with all five lit", () => {
    expect(reveal(4.2)).toEqual([1, 1, 1, 1, 1]);
    expect(reveal(9)).toEqual([1, 1, 1, 1, 1]);
  });

  it("never dims a node as the reader scrolls down", () => {
    for (let i = 0; i < FIELD_NODES.length; i++) {
      let prev = -1;
      for (let p = -1; p <= 5; p += 0.05) {
        const v = nodeOn(i, p);
        expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = v;
      }
    }
  });

  it("lights fans, then the beneficiary, then the sponsor, in that order", () => {
    const first = (i: number) => {
      for (let p = 0; p <= 5; p += 0.01) if (nodeOn(i, p) > 0.5) return p;
      return Infinity;
    };
    expect(first(2)).toBeLessThan(first(3));
    expect(first(3)).toBeLessThan(first(4));
  });

  it("has each node fully lit by the time its own step's copy is on screen", () => {
    // The hero is step 0, so FIELD_STEPS[k] is scrolled step k + 1. Its card
    // sits on screen for p roughly in (k + 0.5, k + 1.5); the node it
    // introduces must be lit by p = k + 1.
    FIELD_STEPS.forEach((step, k) => {
      for (const key of step.nodes) {
        expect(nodeOn(NODE_INDEX[key], k + 1)).toBeGreaterThan(0.95);
      }
    });
  });

  it("does not light a node before its step arrives", () => {
    // At the hero (p = 0) and the pair step (p = 1) only two nodes are lit.
    expect(reveal(0).slice(2).every((v) => v === 0)).toBe(true);
    expect(reveal(1).slice(2).every((v) => v < 0.05)).toBe(true);
  });
});

describe("orb visibility", () => {
  it("shows no orbs above the fold and both by the two-nodes step", () => {
    expect(orbAlpha(0)).toBe(0);
    expect(orbAlpha(0.5)).toBe(0);
    expect(orbAlpha(1.2)).toBe(1);
    // Monotonic on the way down the page.
    let prev = -1;
    for (let p = -1; p <= 3; p += 0.05) {
      expect(orbAlpha(p)).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = orbAlpha(p);
    }
  });

  it("has the orbs in before the third node lights", () => {
    // Fans (node 2) start lighting at p = 1.45; the orbs are in by 1.15.
    expect(orbAlpha(1.15)).toBeGreaterThan(0.99);
    expect(nodeOn(2, 1.15)).toBe(0);
  });
});

describe("orb focus", () => {
  it("lights everything on the hero, the pair step and the close", () => {
    expect(focusAt(0)).toEqual([1, 1, 1, 1, 1]);
    expect(focusAt(1)).toEqual([1, 1, 1, 1, 1]);
    expect(focusAt(5)).toEqual([1, 1, 1, 1, 1]);
  });

  it("keeps the step's subject bright and dims the rest", () => {
    expect(focusAt(2)).toEqual([DIM, DIM, 1, DIM, DIM]);
    expect(focusAt(3)).toEqual([DIM, DIM, DIM, 1, DIM]);
    expect(focusAt(4)).toEqual([DIM, DIM, DIM, DIM, 1]);
  });

  it("hides the orbs above the fold and has them in by the two-nodes step", () => {
    expect(orbAlpha(0)).toBe(0);
    expect(orbAlpha(0.5)).toBe(0);
    expect(orbAlpha(1.2)).toBe(1);
  });
});

describe("node registry", () => {
  it("indexes every node key once, in reveal order", () => {
    expect(FIELD_NODES.map((n) => n.key)).toEqual(["speaker", "show", "fans", "beneficiary", "sponsor"]);
    FIELD_NODES.forEach((n, i) => expect(NODE_INDEX[n.key]).toBe(i));
  });

  it("every step's legend refers to a registered node", () => {
    for (const step of FIELD_STEPS) for (const key of step.nodes) expect(NODE_INDEX[key]).toBeDefined();
  });
});

describe("budgets", () => {
  it("scales the field buffer with the canvas and floors it", () => {
    expect(fieldBufferSize(1440, 900)).toEqual({ fw: 180, fh: 113 });
    expect(fieldBufferSize(100, 100)).toEqual({ fw: 60, fh: 40 });
  });

  it("gives a phone fewer particles than a desktop, within bounds", () => {
    expect(particleBudget(390, 844)).toBeLessThan(particleBudget(1440, 900));
    expect(particleBudget(200, 200)).toBe(70);
    expect(particleBudget(4000, 3000)).toBe(220);
  });
});

describe("cumulativeLegend", () => {
  it("keeps every earlier step's dots and labels as the page goes on", () => {
    const counts = FIELD_STEPS.map((_, i) => cumulativeLegend(FIELD_STEPS, i).nodes.length);
    expect(counts).toEqual([2, 3, 4, 5, 5]);
    const fans = cumulativeLegend(FIELD_STEPS, 1);
    expect(fans.nodes).toEqual(["speaker", "show", "fans"]);
    expect(fans.label).toBe("Speaker and show · Fans");
  });

  it("lets the closing step keep its own label", () => {
    const last = FIELD_STEPS.length - 1;
    expect(cumulativeLegend(FIELD_STEPS, last).label).toBe(FIELD_STEPS[last].legend);
  });

  it("orders the dots by the node registry, never by arrival", () => {
    const all = cumulativeLegend(FIELD_STEPS, FIELD_STEPS.length - 1).nodes;
    expect(all).toEqual(FIELD_NODES.map((n) => n.key));
  });
});
