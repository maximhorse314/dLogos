import {
  BOOST_AMOUNT_STEPS_USD,
  BOOST_DEFAULT_INDEX,
  BOOST_MAX_USD,
  BOOST_MIN_USD,
  CHIPIN_DEFAULT_INDEX,
  CHIPIN_SUGGESTED_USD,
  computeImpactGoal,
  estimateBoostReach,
  impactFillPct,
  isValidBoostAmountCents,
} from "@/lib/boost/constants";

describe("boost constants", () => {
  it("min and max bound the slider", () => {
    expect(BOOST_MIN_USD).toBe(1);
    expect(BOOST_MAX_USD).toBe(1000);
    expect(BOOST_AMOUNT_STEPS_USD[BOOST_DEFAULT_INDEX]).toBe(5);
  });

  it("steps are strictly increasing", () => {
    for (let i = 1; i < BOOST_AMOUNT_STEPS_USD.length; i++) {
      expect(BOOST_AMOUNT_STEPS_USD[i]).toBeGreaterThan(BOOST_AMOUNT_STEPS_USD[i - 1]);
    }
  });

  describe("isValidBoostAmountCents", () => {
    it("accepts cents matching whole-dollar steps", () => {
      for (const usd of BOOST_AMOUNT_STEPS_USD) {
        expect(isValidBoostAmountCents(usd * 100)).toBe(true);
      }
    });

    it("rejects non-step amounts", () => {
      expect(isValidBoostAmountCents(0)).toBe(false);
      expect(isValidBoostAmountCents(150)).toBe(false); // $1.50 — not whole dollars
      // RESTATED for t123: the takeover's custom field accepts any whole dollar
      // in [$1, $1000], so $4 is valid now — the preset-only rule was the API's,
      // and widening it cannot invalidate anything the slider produced.
      expect(isValidBoostAmountCents(400)).toBe(true); // $4 — custom amount
      expect(isValidBoostAmountCents(120000)).toBe(false); // out of range
      expect(isValidBoostAmountCents(-100)).toBe(false);
      expect(isValidBoostAmountCents(1.5)).toBe(false);
    });
  });

  describe("estimateBoostReach", () => {
    it("returns 100 for $1", () => {
      expect(estimateBoostReach(1)).toBe(100);
    });

    it("matches design mock for $5 (~741)", () => {
      expect(estimateBoostReach(5)).toBe(741);
    });

    it("grows monotonically across the slider", () => {
      let prev = 0;
      for (const usd of BOOST_AMOUNT_STEPS_USD) {
        const r = estimateBoostReach(usd);
        expect(r).toBeGreaterThan(prev);
        prev = r;
      }
    });

    it("returns 0 for non-positive inputs", () => {
      expect(estimateBoostReach(0)).toBe(0);
      expect(estimateBoostReach(-5)).toBe(0);
    });
  });
});

describe("chip-in constants", () => {
  it("makes $8 a valid boost amount", () => {
    expect((BOOST_AMOUNT_STEPS_USD as readonly number[]).includes(8)).toBe(true);
    expect(isValidBoostAmountCents(800)).toBe(true);
  });

  it("suggests $8 and points the default index at it", () => {
    expect(CHIPIN_SUGGESTED_USD).toBe(8);
    expect(BOOST_AMOUNT_STEPS_USD[CHIPIN_DEFAULT_INDEX]).toBe(8);
  });
});

describe("computeImpactGoal", () => {
  it("uses a fixed goal of 5 when there are no contributions", () => {
    expect(computeImpactGoal(0)).toBe(5);
  });
  it("keeps the goal just above the count so the bar reads near-full", () => {
    expect(computeImpactGoal(4)).toBe(5);
    expect(computeImpactGoal(55)).toBe(60);
    expect(computeImpactGoal(1)).toBe(2);
  });
});

describe("impactFillPct", () => {
  it("shows a small token fill at zero", () => {
    expect(impactFillPct(0)).toBe(6);
  });
  it("reads near-full once there are contributions", () => {
    expect(impactFillPct(4)).toBe(80);
    expect(impactFillPct(55)).toBe(92);
  });
});
