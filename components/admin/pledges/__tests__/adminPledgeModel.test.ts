import type { PledgeContract } from "@/interfaces/pledge";
import {
  beneficiaryAssignmentKey,
  filterPledgeLedger,
} from "@/components/admin/pledges/adminPledgeModel";

const pledge = (overrides: Partial<PledgeContract>): PledgeContract =>
  ({
    id: "pledge-1",
    podcast_id: "podcast-1",
    podcast_name: "The Long Interview",
    podcast_slug: "the-long-interview",
    guest_name: "Mina Patel",
    nominee_profile_id: "nominee-1",
    total_amount_cents: 2500,
    send_now_amount_cents: 0,
    send_later_amount_cents: 2500,
    split_now_percent: 0,
    split_later_percent: 100,
    fee_cents: 100,
    earmark_cents: 2400,
    currency: "usd",
    status: "confirmed",
    conditional_status: "active",
    expires_at: "2026-11-01T00:00:00.000Z",
    created_at: "2026-08-13T00:00:00.000Z",
    is_public: true,
    allowed_actions: {
      can_cancel_later: true,
      can_retry: false,
      can_refund: false,
      can_pledge_more: false,
      can_renew: false,
      can_reactivate: false,
      can_reaffirm: false,
      can_update_card: false,
    },
    ...overrides,
  }) as PledgeContract;

describe("admin pledge model", () => {
  it("keys a nomination the way the freeze trigger does, general included", () => {
    expect(beneficiaryAssignmentKey("podcast-1", "nominee-1")).toBe("podcast-1:nominee-1");
    expect(beneficiaryAssignmentKey("podcast-1", null)).toBe("podcast-1:general");
  });

  it("filters the complete ledger by state and by operator-visible identifiers", () => {
    const rows = [
      pledge({ id: "pledge-a", recipient_organization_name: "Books for All" }),
      pledge({
        id: "pledge-b",
        guest_name: "Omar Reyes",
        status: "failed",
        conditional_status: "failed",
      }),
    ];

    expect(filterPledgeLedger(rows, { query: "books", status: "all" })).toEqual([rows[0]]);
    expect(filterPledgeLedger(rows, { query: "omAR", status: "failed" })).toEqual([rows[1]]);
    expect(filterPledgeLedger(rows, { query: "omar", status: "confirmed" })).toEqual([]);
  });
});
