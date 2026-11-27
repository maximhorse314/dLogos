import {
  tierOf,
  sortSponsorsByTier,
  groupSponsorsByTier,
  SPONSOR_TIER_ORDER,
  SPONSOR_TIER_PROMO,
  type TierSortable,
} from "../sponsorTiers";

const make = (tier: string | undefined, sort_order = 0, id = ""): TierSortable & { id: string } => ({
  id,
  metadata: tier === undefined ? {} : { tier },
  sort_order,
});

describe("sponsorTiers", () => {
  describe("tierOf", () => {
    it("reads gold/silver/bronze from metadata", () => {
      expect(tierOf(make("gold"))).toBe("gold");
      expect(tierOf(make("silver"))).toBe("silver");
      expect(tierOf(make("bronze"))).toBe("bronze");
    });

    it("is case-insensitive", () => {
      expect(tierOf(make("GOLD"))).toBe("gold");
    });

    it("maps legacy presenting/premier/supporting", () => {
      expect(tierOf(make("presenting"))).toBe("gold");
      expect(tierOf(make("premier"))).toBe("silver");
      expect(tierOf(make("supporting"))).toBe("bronze");
    });

    it("falls back to bronze for unknown/missing tier", () => {
      expect(tierOf(make(undefined))).toBe("bronze");
      expect(tierOf(make("platinum"))).toBe("bronze");
      expect(tierOf({ metadata: null })).toBe("bronze");
    });
  });

  describe("sortSponsorsByTier", () => {
    it("orders gold → silver → bronze, then by sort_order", () => {
      const input = [
        make("silver", 1, "s1"),
        make("gold", 1, "g1"),
        make("bronze", 0, "b0"),
        make("gold", 0, "g0"),
        make("silver", 0, "s0"),
      ];
      expect(sortSponsorsByTier(input).map((s) => (s as { id: string }).id)).toEqual([
        "g0",
        "g1",
        "s0",
        "s1",
        "b0",
      ]);
    });

    it("sorts unknown tiers last (as bronze)", () => {
      const input = [make("mystery", 0, "x"), make("gold", 0, "g")];
      expect(sortSponsorsByTier(input).map((s) => (s as { id: string }).id)).toEqual(["g", "x"]);
    });

    it("does not mutate the input array", () => {
      const input = [make("bronze", 0, "b"), make("gold", 0, "g")];
      const copy = [...input];
      sortSponsorsByTier(input);
      expect(input).toEqual(copy);
    });
  });

  describe("groupSponsorsByTier", () => {
    it("buckets into tiers in display order and omits empty tiers", () => {
      const input = [make("bronze", 0, "b"), make("gold", 1, "g1"), make("gold", 0, "g0")];
      const groups = groupSponsorsByTier(input);
      expect(groups.map((g) => g.tier)).toEqual(["gold", "bronze"]);
      expect(groups[0].sponsors.map((s) => (s as { id: string }).id)).toEqual(["g0", "g1"]);
    });
  });

  describe("SPONSOR_TIER_PROMO", () => {
    /** "from $5K", "from $1.5K", "from $500": the short form of a whole-dollar price. */
    const shortLabel = (usd: number) =>
      usd >= 1000 ? `from $${Number((usd / 1000).toFixed(1))}K` : `from $${usd}`;

    it.each(SPONSOR_TIER_ORDER)("prices %s the same in both fields", (tier) => {
      const promo = SPONSOR_TIER_PROMO[tier];
      expect(promo.priceLabel).toBe(shortLabel(promo.fromUsd));
    });

    it("prices the tiers in rank order, highest first", () => {
      const prices = SPONSOR_TIER_ORDER.map((tier) => SPONSOR_TIER_PROMO[tier].fromUsd);
      expect([...prices].sort((a, b) => b - a)).toEqual(prices);
    });
  });
});
