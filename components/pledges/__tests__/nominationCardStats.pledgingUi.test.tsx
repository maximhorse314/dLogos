import { render } from "@testing-library/react";
import { NominationCardStats } from "@/components/pledges/NominationCardStats";
import { nominationCardStats, withoutPledgeStats } from "@/lib/pledging/cardPrimaryStat";

/**
 * Every nomination card in the product renders through this component, so this is where
 * "no pledged figure on production" is decided for all six surfaces at once.
 */
jest.mock("@/lib/pledging/pledgingUi", () => ({
  usePledgingUiEnabled: () => mockPledgingUi,
}));
let mockPledgingUi = true;

const CLASSES = { row: "row", numeral: "numeral", label: "label", meta: "meta" };

function renderCard(args: Parameters<typeof nominationCardStats>[0]) {
  return render(
    <NominationCardStats stats={nominationCardStats(args)} podcastId="pod-1" classes={CLASSES} />
  );
}

describe("withoutPledgeStats", () => {
  it("puts a money-led card back on its vote lead and states the count once", () => {
    const stats = nominationCardStats({ votes: 24, pledgeTotalCents: 44500, boostTotalCents: 900 });
    expect(stats.moneyLeads).toBe(true);

    const off = withoutPledgeStats(stats);
    expect(off.moneyLeads).toBe(false);
    expect(off.lead).toEqual({ kind: "votes", value: "24", label: "Votes", count: 24 });
    // The votes were demoted to the meta line when money led; promoting them back to
    // the lead has to remove them from it, or the same number is stated twice.
    expect(off.meta.map((part) => part.kind)).toEqual(["boosted"]);
  });

  it("drops a demoted pledged figure and keeps the boosted one", () => {
    const stats = nominationCardStats({ votes: 40, pledgeTotalCents: 5000, boostTotalCents: 900 });
    expect(stats.moneyLeads).toBe(false);
    const off = withoutPledgeStats(stats);
    expect(off.meta.map((part) => part.kind)).toEqual(["boosted"]);
  });

  it("leaves a card with no pledged money exactly as it was", () => {
    const stats = nominationCardStats({ votes: 12, boostTotalCents: 900 });
    expect(withoutPledgeStats(stats)).toBe(stats);
  });
});

describe("NominationCardStats with pledging off", () => {
  beforeEach(() => {
    mockPledgingUi = false;
  });

  it("leads with votes rather than the pledged total", () => {
    const { container } = renderCard({ votes: 24, pledgeTotalCents: 44500 });
    expect(container.querySelector("[data-stat-lead=\"votes\"]")).not.toBeNull();
    expect(container.querySelector("[data-stat-lead=\"pledged\"]")).toBeNull();
    expect(container.textContent).not.toContain("$445");
    expect(container.textContent).toContain("24");
  });

  it("keeps the boosted figure, which is not flagged", () => {
    const { container } = renderCard({ votes: 40, pledgeTotalCents: 5000, boostTotalCents: 900 });
    expect(container.querySelector("[data-stat=\"boosted\"]")).not.toBeNull();
    expect(container.querySelector("[data-stat=\"pledged\"]")).toBeNull();
    expect(container.textContent).toContain("$9");
  });

  it("states the pledged total again once pledging is on", () => {
    mockPledgingUi = true;
    const { container } = renderCard({ votes: 24, pledgeTotalCents: 44500 });
    expect(container.querySelector("[data-stat-lead=\"pledged\"]")).not.toBeNull();
    expect(container.textContent).toContain("$445");
  });
});
