import { buildCauseRows, toCausePledgeTotals } from "../pledgeCauses";
import type { PublicBeneficiaryResponse } from "@/interfaces/pledge";

const cause = (id: string, position?: number): PublicBeneficiaryResponse => ({
  organization: { id, name: `Org ${id}`, ein: null, website_url: "https://x.test", display_description: "" },
  assignment_id: null,
  set_by_role: "admin",
  ...(position === undefined ? {} : { position }),
});

describe("toCausePledgeTotals", () => {
  it("reads bigints that arrive as strings", () => {
    expect(toCausePledgeTotals([{ organization_id: "a", total_amount_cents: "95000", unique_backers: "4" }])).toEqual({
      a: { cents: 95000, backers: 4 },
    });
  });
  it("skips rows without an organization id and survives a non-array", () => {
    expect(toCausePledgeTotals([{ total_amount_cents: 5 }, null])).toEqual({});
    expect(toCausePledgeTotals(null)).toEqual({});
  });
});

describe("buildCauseRows", () => {
  it("hides the amount when there is one cause", () => {
    expect(buildCauseRows([cause("a")], { a: { cents: 500, backers: 1 } })[0].amount).toEqual({ kind: "hidden" });
  });
  it("shows each cause's total, and Be the first only for a cause the read found nothing for", () => {
    const rows = buildCauseRows([cause("a", 1), cause("b", 2), cause("c", 3)], {
      a: { cents: 95000, backers: 4 },
      b: { cents: 0, backers: 0 },
    });
    expect(rows.map((r) => r.amount)).toEqual([
      { kind: "total", cents: 95000, backers: 4 },
      { kind: "first" },
      { kind: "first" },
    ]);
  });
  it("never says Be the first when the read failed", () => {
    expect(buildCauseRows([cause("a"), cause("b")], null).map((r) => r.amount.kind)).toEqual(["unknown", "unknown"]);
  });
  it("never says Be the first when the headline has backers and no listed cause holds their money", () => {
    // Legacy pledges name no cause, or name a cause no longer listed: the read finds nothing
    // for these causes, but the money exists, so the amounts are unknown, not "first".
    expect(buildCauseRows([cause("a"), cause("b")], {}, 3).map((r) => r.amount.kind)).toEqual(["unknown", "unknown"]);
    expect(buildCauseRows([cause("a"), cause("b")], { gone: { cents: 500, backers: 1 } }, 1).map((r) => r.amount.kind)).toEqual([
      "unknown",
      "unknown",
    ]);
  });
  it("still says Be the first for an empty cause beside a cause with money", () => {
    expect(buildCauseRows([cause("a"), cause("b")], { a: { cents: 500, backers: 1 } }, 2).map((r) => r.amount.kind)).toEqual([
      "total",
      "first",
    ]);
  });
  it("orders by position, and keeps the given order when positions are absent", () => {
    expect(buildCauseRows([cause("b", 2), cause("a", 1)], {}).map((r) => r.id)).toEqual(["a", "b"]);
    expect(buildCauseRows([cause("x"), cause("y")], {}).map((r) => r.id)).toEqual(["x", "y"]);
  });
});
