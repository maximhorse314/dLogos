import {
  ALL_ADMITTED_PAIRS,
  pledgeContractStands,
  pledgeStandsNow,
  pledgeStateLabel,
} from "../pledgeStands";

/**
 * P6-R5, over the WHOLE admitted state space (P6a U7, S6).
 *
 * Three fan surfaces read this one predicate, so a wrong answer here ticks a
 * checklist step for a pledge the fan has revoked — a false statement about them
 * on their own dashboard. The pairs come from `ADMITTED_PLEDGE_STATE_PAIRS`, which
 * is itself asserted equal to the migration's CHECK, so this exercises the real
 * sixteen rather than a hand-picked sample.
 */

const stands = (s: string, c: string) => pledgeStandsNow(s as never, c as never);

describe("pledgeStandsNow", () => {
  it("answers for every admitted pair without throwing", () => {
    for (const [status, conditional] of ALL_ADMITTED_PAIRS) {
      expect(typeof pledgeStandsNow(status, conditional)).toBe("boolean");
    }
  });

  it("stands for exactly the six pending-or-slot-occupying pairs", () => {
    const standing = ALL_ADMITTED_PAIRS.filter(([s, c]) => pledgeStandsNow(s, c)).map(
      ([s, c]) => `${s}|${c}`
    );
    expect(standing.sort()).toEqual(
      [
        "confirmed|active",
        "confirmed|charged",
        "confirmed|charging",
        "confirmed|failed",
        "confirmed|scheduled_for_charge",
        "pending|none",
      ].sort()
    );
  });

  // THE LOAD-BEARING ONE (P6-R5). A shrinking checklist is honest; a step that
  // ticks after a revocation is not.
  it("does NOT stand once the fan revokes", () => {
    expect(stands("confirmed", "canceled")).toBe(false);
    expect(stands("canceled", "canceled")).toBe(false);
  });

  it("does NOT stand once the window lapses", () => {
    expect(stands("confirmed", "expired")).toBe(false);
    expect(stands("expired", "expired")).toBe(false);
  });

  it("does NOT stand once the money goes back", () => {
    expect(stands("confirmed", "refunded")).toBe(false);
    expect(stands("refunded", "refunded")).toBe(false);
    expect(stands("refunded", "charged")).toBe(false);
  });

  // The two deliberate divergences from `pledge_counts_publicly`.
  it("stands while pending, even though the public total correctly excludes it", () => {
    expect(stands("pending", "none")).toBe(true);
  });

  it("stands under a curable declined charge (P4-R2), because nothing was withdrawn", () => {
    expect(stands("confirmed", "failed")).toBe(true);
    // But a pledge whose own status failed outright does not.
    expect(stands("failed", "failed")).toBe(false);
  });

  // The terminal set is what grows, so the standing set is enumerated and an
  // unrecognised leg must NOT be treated as standing.
  it("refuses an unrecognised conditional leg rather than assuming it stands", () => {
    expect(stands("confirmed", "some_future_leg")).toBe(false);
  });

  it("reads the same rule off a real row", () => {
    expect(pledgeContractStands({ status: "confirmed", conditional_status: "active" })).toBe(true);
    expect(pledgeContractStands({ status: "confirmed", conditional_status: "canceled" })).toBe(false);
  });
});

describe("pledgeStateLabel", () => {
  it("is null for a standing pledge, so nothing labels a live one", () => {
    for (const [status, conditional] of ALL_ADMITTED_PAIRS) {
      if (pledgeStandsNow(status, conditional)) {
        expect(pledgeStateLabel(status, conditional)).toBeNull();
      }
    }
  });

  it("labels every non-standing pair rather than letting a count shrink silently", () => {
    for (const [status, conditional] of ALL_ADMITTED_PAIRS) {
      if (!pledgeStandsNow(status, conditional)) {
        expect(pledgeStateLabel(status, conditional)).toBeTruthy();
      }
    }
  });

  it("names what actually happened", () => {
    expect(pledgeStateLabel("confirmed", "canceled")).toBe("Revoked");
    expect(pledgeStateLabel("confirmed", "expired")).toBe("Expired");
    expect(pledgeStateLabel("refunded", "refunded")).toBe("Refunded");
    expect(pledgeStateLabel("failed", "failed")).toBe("Card declined");
  });

  // Charging is off; no date exists to promise, on any surface.
  it("names no date and no schedule", () => {
    for (const [status, conditional] of ALL_ADMITTED_PAIRS) {
      const label = pledgeStateLabel(status, conditional);
      if (label) expect(label).not.toMatch(/\d|day|week|month|date/i);
    }
  });
});
