import { formatCents } from "@/lib/pledging/shared";

/**
 * The DISPLAY money formatter. Ankit hit "$9.5" live on the pledge dashboard: a
 * fraction floor of 0 with a cap of 2 lets Intl render ONE decimal, which reads
 * as a typo. The rule is binary — round dollars carry no decimals, fractional
 * amounts carry both — and each case below dies if either side of the branch
 * regresses. (The CONSENT formatter, formatConsentMoney, is always-2-decimals
 * and hashed; it is deliberately not this function. See shared.ts.)
 */
describe("formatCents (display)", () => {
  it("renders whole dollars with no decimals", () => {
    expect(formatCents(1000)).toBe("$10");
    expect(formatCents(110000)).toBe("$1,100");
  });

  it("renders fractional amounts with exactly two decimals, never one", () => {
    expect(formatCents(950)).toBe("$9.50");
    expect(formatCents(50)).toBe("$0.50");
    expect(formatCents(125)).toBe("$1.25");
  });

  it("renders zero as a round figure", () => {
    expect(formatCents(0)).toBe("$0");
  });
});
