import { describe, expect, it } from "@jest/globals";
import {
  estimateReturn,
  formatUsdFromCents,
  sideGradient,
  sideHexColor,
  splitPercent,
} from "../sideTokens";

describe("sideGradient", () => {
  it("returns red gradient for side A", () => {
    expect(sideGradient("A")).toBe("linear-gradient(135deg, #fb7185, #e11d48, #9f1239)");
  });
  it("returns blue gradient for side B", () => {
    expect(sideGradient("B")).toBe("linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)");
  });
});

describe("sideHexColor", () => {
  it("returns red mid-tone for A", () => {
    expect(sideHexColor("A")).toBe("#e11d48");
  });
  it("returns blue mid-tone for B", () => {
    expect(sideHexColor("B")).toBe("#2563eb");
  });
});

describe("splitPercent", () => {
  it("returns 50/50 when pots are equal", () => {
    expect(splitPercent(1000, 1000)).toEqual({ a: 50, b: 50 });
  });
  it("rounds to whole percentages", () => {
    expect(splitPercent(2431000, 1894000)).toEqual({ a: 56, b: 44 });
  });
  it("returns 50/50 when both pots are 0", () => {
    expect(splitPercent(0, 0)).toEqual({ a: 50, b: 50 });
  });
});

describe("formatUsdFromCents", () => {
  it("formats $24,310 with no decimals", () => {
    expect(formatUsdFromCents(2_431_000)).toBe("$24,310");
  });
  it("handles zero", () => {
    expect(formatUsdFromCents(0)).toBe("$0");
  });
});

describe("estimateReturn", () => {
  // Pot A = $24,310, Pot B = $18,940. User stakes $25 on A.
  // If A wins, the winners' share is winnersPct * potB = 0.70 * 18940 = $13,258
  // pro-rata to a $25 stake out of (24310 + 25) = $13,258 * (25 / 24335) = $13.62
  // Total return = $25 (stake back) + $13.62 = $38.62 → round to $39.
  it("returns stake + pro-rata share of losing pot for chosen side", () => {
    const result = estimateReturn({
      stakeUsd: 25,
      pickedSide: "A",
      potUsdA: 24310,
      potUsdB: 18940,
      winnersPct: 70,
    });
    expect(result).toBe(39);
  });
  it("returns the stake when there is nothing on the other side", () => {
    const result = estimateReturn({
      stakeUsd: 25,
      pickedSide: "A",
      potUsdA: 1000,
      potUsdB: 0,
      winnersPct: 70,
    });
    expect(result).toBe(25);
  });
});
