import {
  MONEY_LEADS_ABOVE_CENTS,
  moneyLeadsCard,
  nominationCardStats,
} from "@/lib/pledging/cardPrimaryStat";

/**
 * The two-row model six card components render. It is unit-tested here rather
 * than six times over in six render suites, which is the whole point of the
 * helper: a threshold, a wording or a plural that lives in one place cannot
 * drift between /explore, the landing grid, the browse rails and the fan
 * dashboard. The cards lay this out and compose nothing.
 */
describe("nominationCardStats", () => {
  describe("row 1 — which figure leads", () => {
    it("leads with the vote count below the threshold", () => {
      const stats = nominationCardStats({ votes: 42, pledgeTotalCents: 5000 });
      expect(stats.moneyLeads).toBe(false);
      expect(stats.lead).toEqual({ kind: "votes", value: "42", label: "Votes", count: 42 });
    });

    it("leads with the pledged total past $100", () => {
      const stats = nominationCardStats({ votes: 42, pledgeTotalCents: 350000 });
      expect(stats.moneyLeads).toBe(true);
      expect(stats.lead).toEqual({
        kind: "pledged",
        value: "$3,500",
        label: "Pledged",
        cents: 350000,
      });
    });

    // STRICTLY above, so "more than $100" means what it says.
    it("leaves votes leading at exactly the threshold", () => {
      expect(moneyLeadsCard(MONEY_LEADS_ABOVE_CENTS)).toBe(false);
      expect(moneyLeadsCard(MONEY_LEADS_ABOVE_CENTS + 1)).toBe(true);
    });

    it("treats absent, null and unusable amounts as no money at all", () => {
      expect(moneyLeadsCard(undefined)).toBe(false);
      expect(moneyLeadsCard(null)).toBe(false);
      expect(moneyLeadsCard(Number.NaN)).toBe(false);
      expect(moneyLeadsCard(Number.POSITIVE_INFINITY)).toBe(false);
    });

    it("pluralises the caller's own vote word rather than each card spelling it", () => {
      expect(nominationCardStats({ votes: 1 }).lead.label).toBe("Vote");
      expect(nominationCardStats({ votes: 2, voteWord: "vote" }).lead.label).toBe("votes");
      expect(nominationCardStats({ votes: 1, voteWord: "vote" }).lead.label).toBe("vote");
    });

    it("takes a surface's own wording for the vote lead, and ignores it when money leads", () => {
      expect(
        nominationCardStats({ votes: 12, voteLeadLabel: "votes so far" }).lead.label
      ).toBe("votes so far");
      // "Pledged" everywhere: the figure means the same thing on every surface.
      expect(
        nominationCardStats({
          votes: 12,
          pledgeTotalCents: 44500,
          voteLeadLabel: "votes so far",
        }).lead.label
      ).toBe("Pledged");
    });

    it("groups vote counts the way every card already did", () => {
      expect(nominationCardStats({ votes: 12345 }).lead.value).toBe("12,345");
    });
  });

  describe("row 2 — the meta line", () => {
    it("demotes votes and boosts, in that order, when money leads", () => {
      const stats = nominationCardStats({
        votes: 24,
        pledgeTotalCents: 44500,
        boostTotalCents: 18900,
      });
      expect(stats.lead.value).toBe("$445");
      expect(stats.meta).toEqual([
        { kind: "votes", value: "24", word: "votes", count: 24 },
        { kind: "boosted", value: "$189", word: "boosted", cents: 18900 },
      ]);
    });

    it("carries pledged then boosted when votes lead and money is present", () => {
      const stats = nominationCardStats({
        votes: 24,
        pledgeTotalCents: 4000,
        boostTotalCents: 18900,
      });
      expect(stats.moneyLeads).toBe(false);
      expect(stats.meta).toEqual([
        { kind: "pledged", value: "$40", word: "pledged", cents: 4000 },
        { kind: "boosted", value: "$189", word: "boosted", cents: 18900 },
      ]);
    });

    /*
     * EMPTY IS THE COMMON CASE AND A REAL ANSWER. A vote-only nomination has
     * nothing to demote; the card still reserves the line's height (see
     * app/_shared/sections/nominationCard/nominationCardStats.module.css) so the row of cards
     * ends flat. That is the whole reason the model returns an ARRAY rather
     * than a nullable line.
     */
    it("is empty for a vote-only nomination", () => {
      expect(nominationCardStats({ votes: 42 }).meta).toEqual([]);
      expect(nominationCardStats({ votes: 42, pledgeTotalCents: 0 }).meta).toEqual([]);
    });

    it("omits a part with no money rather than printing a zero", () => {
      const votesLead = nominationCardStats({
        votes: 9,
        pledgeTotalCents: 4000,
        boostTotalCents: 0,
      });
      expect(votesLead.meta.map((m) => m.kind)).toEqual(["pledged"]);

      const moneyLead = nominationCardStats({ votes: 9, pledgeTotalCents: 44500 });
      expect(moneyLead.meta.map((m) => m.kind)).toEqual(["votes"]);

      const everyPart = [
        ...votesLead.meta,
        ...moneyLead.meta,
        ...nominationCardStats({ votes: 0, pledgeTotalCents: 44500 }).meta,
      ];
      expect(everyPart.some((m) => m.value === "$0")).toBe(false);
    });

    // A nomination can carry money before anyone has voted; "0 votes" beside a
    // real pledged total is a claim nobody made.
    it("omits a zero vote count from a money-led line", () => {
      expect(nominationCardStats({ votes: 0, pledgeTotalCents: 44500 }).meta).toEqual([]);
      expect(
        nominationCardStats({ votes: 0, pledgeTotalCents: 44500, boostTotalCents: 18900 }).meta
      ).toEqual([{ kind: "boosted", value: "$189", word: "boosted", cents: 18900 }]);
    });

    it("lowercases the vote word on the meta line, whatever the card's casing", () => {
      const stats = nominationCardStats({
        votes: 24,
        pledgeTotalCents: 44500,
        voteWord: "Vote",
      });
      expect(stats.meta[0]).toMatchObject({ word: "votes" });
    });

    /*
     * THE WINDOW TRAVELS WITH THE COUNT. A rail's "this month" suffix has to
     * follow the figure into the meta line, or a 30-day count silently reads as
     * an all-time total once money takes the lead.
     */
    it("carries the vote suffix into both rows", () => {
      const votesLead = nominationCardStats({
        votes: 12,
        voteWord: "vote",
        voteSuffix: "this month",
      });
      expect(votesLead.lead.label).toBe("votes this month");

      const moneyLead = nominationCardStats({
        votes: 12,
        pledgeTotalCents: 44500,
        voteWord: "vote",
        voteSuffix: "this month",
      });
      expect(moneyLead.meta[0]).toMatchObject({ word: "votes this month" });
    });
  });
});
