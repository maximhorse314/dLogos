import { FIELD_NODE_KEYS } from "../../../links/_components/field/nodeColors";
import { formatClock } from "../clock";
import { MARKET } from "../content";
import { clusterPlace, clusterReach, nodeIndex, roleForNode } from "../marketField";

describe("the market's orb cluster", () => {
  const sizes: [number, number][] = [
    [683, 683],
    [470, 470],
    [580, 420],
  ];

  it("keeps every orb within its reach of the centre, whenever you look", () => {
    for (const [W, H] of sizes) {
      const limit = clusterReach() * Math.min(W, H) + 0.5;
      for (let t = 0; t < 400; t += 1.7) {
        for (let i = 0; i < FIELD_NODE_KEYS.length; i++) {
          const { x, y } = clusterPlace(i, t, W, H);
          expect(Math.hypot(x - W / 2, y - H / 2)).toBeLessThanOrEqual(limit);
        }
      }
    }
  });

  it("keeps that reach inside the canvas's unfaded middle (the mask is solid to half its radius)", () => {
    // Orb centres within 0.5 of the half-side: a reach under a quarter of the side.
    expect(clusterReach()).toBeLessThan(0.25);
  });

  it("never stacks two orbs on one spot", () => {
    for (let t = 0; t < 200; t += 3.1) {
      const points = FIELD_NODE_KEYS.map((_, i) => clusterPlace(i, t, 600, 600));
      for (let a = 0; a < points.length; a++) {
        for (let b = a + 1; b < points.length; b++) {
          expect(Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y)).toBeGreaterThan(20);
        }
      }
    }
  });
});

describe("roles and orbs", () => {
  it("finds the role each orb stands for", () => {
    for (let i = 0; i < FIELD_NODE_KEYS.length; i++) {
      const role = MARKET.roles[roleForNode(MARKET.roles, i)];
      expect(nodeIndex(role.node)).toBe(i);
    }
    expect(roleForNode(MARKET.roles, 99)).toBe(-1);
  });
});

describe("the recording clock", () => {
  it("reads h:mm:ss", () => {
    expect(formatClock(3 * 3600 + 4 * 60 + 17)).toBe("3:04:17");
    expect(formatClock(59)).toBe("0:00:59");
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(-5)).toBe("0:00:00");
  });
});
