import { SPONSOR_TIER_PROMO } from "@/lib/nomination/sponsorTiers";
import {
  BUDGET,
  CAMPAIGN_BASIS,
  HOST_READ_CPM,
  IMPRESSIONS_PER_VOTE,
  SLOTS_PER_PAGE,
  TIER_PRICES,
  bestTierFor,
  budgetHint,
  cpm,
  cpmRange,
  formatCompact,
  formatCpm,
  formatRange,
  formatUsd,
  hostReadReach,
  MIN_ESTIMATE_VOTES,
  estimatePool,
  rankByFit,
  reachFor,
} from "../estimate";

describe("the reach basis", () => {
  it("is the two campaigns' reported impressions per vote, low to high", () => {
    expect(IMPRESSIONS_PER_VOTE.low).toBeCloseTo(250_000 / 800);
    expect(IMPRESSIONS_PER_VOTE.high).toBeCloseTo(1_000_000 / 2_045);
    expect(IMPRESSIONS_PER_VOTE.low).toBeLessThan(IMPRESSIONS_PER_VOTE.high);
    expect(CAMPAIGN_BASIS.lily.votes).toBeLessThan(CAMPAIGN_BASIS.combined.votes);
  });

  it("scales a nomination's votes by both rates", () => {
    expect(reachFor(800)).toEqual({ low: 250_000, high: Math.round(800 * (1_000_000 / 2_045)) });
    expect(reachFor(0)).toEqual({ low: 0, high: 0 });
    expect(reachFor(-5)).toEqual({ low: 0, high: 0 });
  });
});

describe("CPM", () => {
  it("is the price per thousand impressions", () => {
    expect(cpm(5_000, 250_000)).toBe(20);
    expect(cpm(5_000, 0)).toBeNull();
  });

  it("over a range, the high reach gives the low CPM", () => {
    expect(cpmRange(5_000, { low: 100_000, high: 250_000 })).toEqual({ low: 20, high: 50 });
    expect(cpmRange(5_000, { low: 0, high: 0 })).toBeNull();
  });

  it("buys host-reads at the published 60-second average", () => {
    expect(hostReadReach(5_000)).toEqual({
      low: Math.round((5_000 / HOST_READ_CPM.high) * 1000),
      high: Math.round((5_000 / HOST_READ_CPM.low) * 1000),
    });
    expect(HOST_READ_CPM.source.url).toMatch(/^https:\/\//);
  });
});

describe("tiers", () => {
  it("reads prices and slots from the tier registry, presenting first", () => {
    expect(TIER_PRICES.map((t) => t.tier)).toEqual(["gold", "silver", "bronze"]);
    for (const t of TIER_PRICES) {
      expect(t.fromUsd).toBe(SPONSOR_TIER_PROMO[t.tier].fromUsd);
      expect(t.slots).toBe(SPONSOR_TIER_PROMO[t.tier].slots);
    }
    expect(SLOTS_PER_PAGE).toBe(TIER_PRICES.reduce((n, t) => n + t.slots, 0));
  });

  it("picks the best tier a budget covers", () => {
    expect(bestTierFor(20_000)).toBe("gold");
    expect(bestTierFor(5_000)).toBe("gold");
    expect(bestTierFor(4_999)).toBe("silver");
    expect(bestTierFor(1_500)).toBe("silver");
    expect(bestTierFor(500)).toBe("bronze");
    expect(bestTierFor(499)).toBeNull();
  });

  it("names what a budget covers", () => {
    expect(budgetHint(BUDGET.max)).toBe("Covers presenting on 4 nominations.");
    expect(budgetHint(5_000)).toBe("Covers a presenting slot.");
    expect(budgetHint(1_500)).toBe("Covers a silver slot.");
    expect(budgetHint(BUDGET.min)).toBe("Covers a bronze slot.");
    expect(budgetHint(100)).toBe("Below the bronze price of $500.");
  });

  it("keeps the slider's range on the tier prices", () => {
    expect(BUDGET.min).toBe(SPONSOR_TIER_PROMO.bronze.fromUsd);
    expect(BUDGET.max).toBeGreaterThan(SPONSOR_TIER_PROMO.gold.fromUsd);
    expect((BUDGET.initial - BUDGET.min) % BUDGET.step).toBe(0);
  });
});

describe("rankByFit", () => {
  const noms = [
    { id: "a", domains: ["Finance"], votes: 900 },
    { id: "b", domains: ["Health & Longevity", "Science"], votes: 300 },
    { id: "c", domains: ["Science"], votes: 500 },
    { id: "d", domains: [], votes: 1200 },
  ];

  it("ranks by votes when no topic is picked", () => {
    expect(rankByFit(noms, []).map((n) => n.id)).toEqual(["d", "a", "c", "b"]);
  });

  it("puts every match first, biggest first, then the rest by votes", () => {
    const out = rankByFit(noms, ["Science", "Health & Longevity"]);
    expect(out.map((n) => n.id)).toEqual(["c", "b", "d", "a"]);
    expect(out.map((n) => n.fit)).toEqual([1, 2, 0, 0]);
  });

  it("breaks a tie in votes by the closer fit", () => {
    const tied = [
      { id: "x", domains: ["Science"], votes: 100 },
      { id: "y", domains: ["Science", "Finance"], votes: 100 },
    ];
    expect(rankByFit(tied, ["Science", "Finance"]).map((n) => n.id)).toEqual(["y", "x"]);
  });

  it("does not reorder its input", () => {
    const copy = noms.map((n) => n.id);
    rankByFit(noms, ["Finance"]);
    expect(noms.map((n) => n.id)).toEqual(copy);
  });
});

describe("formatting", () => {
  it("formats money, CPMs and counts the way the page prints them", () => {
    expect(formatUsd(5_000)).toBe("$5,000");
    expect(formatCpm(20)).toBe("$20");
    expect(formatCpm(4.24)).toBe("$4.2");
    expect(formatCompact(850)).toBe("850");
    expect(formatCompact(1_234)).toBe("1.2K");
    expect(formatCompact(104_062)).toBe("104K");
    expect(formatCompact(1_250_000)).toBe("1.3M");
  });

  it("writes ranges with words, not dashes", () => {
    expect(formatRange({ low: 104_000, high: 163_000 })).toBe("104K to 163K");
    expect(formatRange({ low: 120_400, high: 120_499 })).toBe("120K");
    expect(formatRange({ low: 19.6, high: 31.2 }, formatCpm)).toBe("$20 to $31");
  });
});

describe("estimatePool", () => {
  const page = (votes: number) => ({ votes });

  it("keeps the pages with enough votes when there are enough of them", () => {
    const items = [1187, 892, 334, 178, 106, 97, 12, 9].map(page);
    expect(estimatePool(items).map((n) => n.votes)).toEqual([1187, 892, 334, 178, 106, 97]);
    expect(estimatePool(items).every((n) => n.votes >= MIN_ESTIMATE_VOTES)).toBe(true);
  });

  it("keeps everything when too few pages clear the floor", () => {
    const items = [1051, 12, 11, 9].map(page);
    expect(estimatePool(items)).toHaveLength(4);
  });
});
