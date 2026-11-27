/**
 * The admin hub's card gallery used to hand every nomination an EMPTY pledge
 * position ("pledging is dark, so no pledge exists"). Since 2026-10-08 pledges
 * exist, so the gallery has to read them like the page's Pledges section does.
 */
import { pledgePartsFrom } from "@/services/admin/hub/pledgeParts";

const CAUSE = {
  organization: { id: "org-1", name: "Center for Humane Technology Inc", display_name: "Center For Humane Technology", image_url: null },
};

const board = [
  { rank: 1, backer_id: "b1", display_name: "Ankit B.", avatar_url: null, total_amount_cents: 500, first_pledged_at: "2026-10-09T01:02:00Z", named_backer_total: 2, is_founder: false },
  { rank: 2, backer_id: "b2", display_name: "Sarah K.", avatar_url: null, total_amount_cents: 300, first_pledged_at: "2026-10-10T01:02:00Z", named_backer_total: 2, is_founder: false },
];

describe("pledgePartsFrom", () => {
  it("states the real position: total with its count, named backers newest first, the private count, the cause", () => {
    const parts = pledgePartsFrom({
      stats: { total_amount_cents: "1300", unique_backers: "3", private_backer_count: "1" },
      board,
      causes: [CAUSE],
    });
    expect(parts.pledge).toEqual({
      totalAmountCents: 1300,
      backerCount: 3,
      backers: [
        { name: "Sarah K.", imageUrl: null },
        { name: "Ankit B.", imageUrl: null },
      ],
      privateBackerCount: 1,
      beneficiary: { name: "Center For Humane Technology", logoUrl: null },
    });
    // The backer card draws the board's lead backer, as listed publicly.
    expect(parts.pledgeBacker).toEqual({ amountLabel: "$5", backerName: "Ankit B." });
  });

  it("has no position at zero (no $0 card) and keeps the cause", () => {
    const parts = pledgePartsFrom({
      stats: { total_amount_cents: 0, unique_backers: 0, private_backer_count: 0 },
      board: [],
      causes: [CAUSE],
    });
    expect(parts.pledge.totalAmountCents).toBeNull();
    expect(parts.pledge.backerCount).toBeNull();
    expect(parts.pledge.privateBackerCount).toBeNull();
    expect(parts.pledgeBacker).toEqual({ amountLabel: null, backerName: null });
    expect(parts.pledge.beneficiary).toEqual({ name: "Center For Humane Technology", logoUrl: null });
  });

  it("names nobody when every backer chose privacy", () => {
    const parts = pledgePartsFrom({
      stats: { total_amount_cents: 500, unique_backers: 1, private_backer_count: 1 },
      board: [],
      causes: [],
    });
    expect(parts.pledge).toMatchObject({ totalAmountCents: 500, backerCount: 1, backers: [], beneficiary: null });
    expect(parts.pledgeBacker).toEqual({ amountLabel: null, backerName: null });
  });
});
