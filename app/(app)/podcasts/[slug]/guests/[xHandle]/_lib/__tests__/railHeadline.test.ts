import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { railHeadline } from "../railHeadline";

/**
 * Which number leads the sign card. Pledged dollars lead once pledging is live for the
 * nomination AND something has been pledged; until then (and whenever the totals are
 * unknown) votes lead as before, so the card never opens on "$0 pledged".
 */
describe("railHeadline", () => {
  it("leads with votes when pledging is not live", () => {
    expect(railHeadline({ pledgeReady: false, pledgeStats: { total_amount_cents: 142500 }, signatureCount: 1052 })).toEqual({
      kind: "votes",
      count: 1052,
      goal: getFOMOMilestone(1052),
    });
  });

  it("leads with pledged dollars when pledging is live, reading bigints that arrive as strings", () => {
    expect(
      railHeadline({
        pledgeReady: true,
        pledgeStats: { total_amount_cents: "142500", unique_backers: "7" },
        signatureCount: 1052,
      }),
    ).toEqual({ kind: "pledges", totalCents: 142500, goalCents: 150000, backers: 7, votes: 1052 });
  });

  it("falls back to votes when the totals are unknown", () => {
    expect(railHeadline({ pledgeReady: true, pledgeStats: null, signatureCount: 40 }).kind).toBe("votes");
  });

  it("keeps votes leading until the first dollar is pledged (Brian, 2026-10-08)", () => {
    expect(
      railHeadline({ pledgeReady: true, pledgeStats: { total_amount_cents: 0, unique_backers: 0 }, signatureCount: 8 }),
    ).toEqual({ kind: "votes", count: 8, goal: getFOMOMilestone(8) });
  });

  it("switches to dollars at the first cent", () => {
    expect(
      railHeadline({ pledgeReady: true, pledgeStats: { total_amount_cents: 1, unique_backers: 1 }, signatureCount: 8 }).kind,
    ).toBe("pledges");
  });

  it("never lets a malformed total become NaN, and reads it as nothing pledged", () => {
    const h = railHeadline({ pledgeReady: true, pledgeStats: { total_amount_cents: "abc" }, signatureCount: 3 });
    expect(h).toEqual({ kind: "votes", count: 3, goal: getFOMOMilestone(3) });
  });
});
