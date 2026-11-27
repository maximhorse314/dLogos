import {
  buildNominationKey,
  getAllowedActions,
  groupReleaseQueue,
  mapPledgeRowToContract,
  parseNominationKey,
} from "@/lib/pledging/server";
import type { PledgeContract } from "@/interfaces/pledge";

describe("buildNominationKey", () => {
  it("keys on the nominee profile id", () => {
    expect(buildNominationKey({ podcast_id: "pod-1", nominee_profile_id: "prof-1" })).toBe("pod-1::prof-1");
  });

  it("uses `general` for a podcast-level pledge", () => {
    expect(buildNominationKey({ podcast_id: "pod-1", nominee_profile_id: null })).toBe("pod-1::general");
    expect(buildNominationKey({ podcast_id: "pod-1" })).toBe("pod-1::general");
  });

  // The bug this rekey fixes: two different X-less nominees on one show both had a
  // null x_handle, so both collapsed into `pod-1::general` and an admin acting on
  // one would have acted on the other's pledges too.
  it("separates two X-less nominees on the same show", () => {
    const a = buildNominationKey({ podcast_id: "pod-1", nominee_profile_id: "prof-a" });
    const b = buildNominationKey({ podcast_id: "pod-1", nominee_profile_id: "prof-b" });
    expect(a).not.toBe(b);
  });
});

describe("parseNominationKey", () => {
  it("round-trips a nominee key", () => {
    expect(parseNominationKey("pod-1::prof-1")).toEqual({ podcastId: "pod-1", nomineeProfileId: "prof-1" });
  });

  it("maps `general` back to null so callers use .is(null)", () => {
    expect(parseNominationKey("pod-1::general")).toEqual({ podcastId: "pod-1", nomineeProfileId: null });
  });

  it("treats a malformed key as podcast-level rather than inventing a nominee id", () => {
    expect(parseNominationKey("pod-1")).toEqual({ podcastId: "pod-1", nomineeProfileId: null });
    expect(parseNominationKey("pod-1::")).toEqual({ podcastId: "pod-1", nomineeProfileId: null });
  });

  it("is the exact inverse of buildNominationKey", () => {
    for (const nominee of ["prof-1", null]) {
      const key = buildNominationKey({ podcast_id: "pod-1", nominee_profile_id: nominee });
      expect(parseNominationKey(key)).toEqual({ podcastId: "pod-1", nomineeProfileId: nominee });
    }
  });
});

describe("mapPledgeRowToContract", () => {
  it("exposes nominee_profile_id", () => {
    const contract = mapPledgeRowToContract({
      id: "pledge-1",
      podcast_id: "pod-1",
      nominee_profile_id: "prof-1",
      status: "confirmed",
      created_at: "2026-08-01T00:00:00.000Z",
    });
    expect(contract.nominee_profile_id).toBe("prof-1");
  });

  it("reports null for a row with no nominee, rather than undefined", () => {
    const contract = mapPledgeRowToContract({
      id: "pledge-1",
      podcast_id: "pod-1",
      status: "confirmed",
      created_at: "2026-08-01T00:00:00.000Z",
    });
    expect(contract.nominee_profile_id).toBeNull();
  });

  // The legacy `amount_cents` fallback is gone with the column: the sibling migration
  // DROPs it, so a row can never carry it and reading it implied a shape that no
  // longer exists.
  it("reports zero rather than guessing when total_amount_cents is absent", () => {
    const contract = mapPledgeRowToContract({
      id: "pledge-1",
      podcast_id: "pod-1",
      status: "confirmed",
      created_at: "2026-08-01T00:00:00.000Z",
    });
    expect(contract.total_amount_cents).toBe(0);
  });
});

describe("groupReleaseQueue", () => {
  function contract(overrides: Partial<PledgeContract>): PledgeContract {
    return {
      id: "p",
      podcast_id: "pod-1",
      podcast_name: "Pod",
      podcast_slug: "pod",
      guest_name: "Guest",
      nominee_profile_id: null,
      total_amount_cents: 1000,
      send_now_amount_cents: 0,
      send_later_amount_cents: 1000,
      split_now_percent: 0,
      split_later_percent: 100,
      fee_cents: 50,
      currency: "usd",
      status: "confirmed",
      conditional_status: "scheduled_for_charge",
      expires_at: "2026-11-01T00:00:00.000Z",
      created_at: "2026-08-01T00:00:00.000Z",
      is_public: true,
      ...overrides,
    } as PledgeContract;
  }

  it("groups by nominee profile id, keeping two X-less nominees apart", () => {
    const queue = groupReleaseQueue([
      contract({ id: "p1", nominee_profile_id: "prof-a", guest_x_handle: null }),
      contract({ id: "p2", nominee_profile_id: "prof-b", guest_x_handle: null }),
      contract({ id: "p3", nominee_profile_id: "prof-a", guest_x_handle: null }),
    ]);

    expect(queue).toHaveLength(2);
    const a = queue.find((i) => i.nomination_key === "pod-1::prof-a")!;
    expect(a.pledge_count).toBe(2);
    expect(a.pledge_ids).toEqual(["p1", "p3"]);
  });

  it("emits keys the admin routes can parse back", () => {
    const queue = groupReleaseQueue([contract({ id: "p1", nominee_profile_id: "prof-a" })]);
    expect(parseNominationKey(queue[0].nomination_key)).toEqual({
      podcastId: "pod-1",
      nomineeProfileId: "prof-a",
    });
  });
});

/**
 * Revocation is defined only from (confirmed, active): the transition writes
 * (confirmed, canceled). Gating the affordance on conditional_status alone offered it on
 * rows whose whole-pledge status is not confirmed, i.e. advertised an action that could
 * not legally land.
 */
describe("getAllowedActions.can_cancel_later", () => {
  it("offers revocation from (confirmed, active)", () => {
    expect(getAllowedActions({ status: "confirmed", conditional_status: "active" }).can_cancel_later).toBe(true);
  });

  it.each([
    ["pending", "active"],
    ["failed", "active"],
    ["canceled", "active"],
    ["refunded", "active"],
    ["expired", "active"],
  ])("does NOT offer revocation from (%s, %s), however active the conditional leg looks", (status, conditional) => {
    expect(
      getAllowedActions({
        status: status as Parameters<typeof getAllowedActions>[0]["status"],
        conditional_status: conditional as Parameters<typeof getAllowedActions>[0]["conditional_status"],
      }).can_cancel_later
    ).toBe(false);
  });

  it.each([["scheduled_for_charge"], ["charging"], ["charged"], ["canceled"], ["failed"], ["none"]])(
    "does NOT offer revocation from (confirmed, %s)",
    (conditional) => {
      expect(
        getAllowedActions({
          status: "confirmed",
          conditional_status: conditional as Parameters<typeof getAllowedActions>[0]["conditional_status"],
        }).can_cancel_later
      ).toBe(false);
    }
  );
});

/**
 * can_retry has the same shape as can_cancel_later: the transition is only defined from a
 * confirmed row. Status-blind, a (failed, failed) legacy row advertised a retry that would
 * have resurrected it as (confirmed, charged).
 */
describe("getAllowedActions.can_retry", () => {
  it("offers retry from (confirmed, failed)", () => {
    expect(getAllowedActions({ status: "confirmed", conditional_status: "failed" }).can_retry).toBe(true);
  });

  it.each([["failed"], ["canceled"], ["expired"], ["refunded"], ["pending"]])(
    "does NOT offer retry from (%s, failed)",
    (status) => {
      expect(
        getAllowedActions({
          status: status as Parameters<typeof getAllowedActions>[0]["status"],
          conditional_status: "failed",
        }).can_retry
      ).toBe(false);
    }
  );

  it.each([["active"], ["scheduled_for_charge"], ["charging"], ["charged"], ["canceled"], ["none"]])(
    "does NOT offer retry from (confirmed, %s)",
    (conditional) => {
      expect(
        getAllowedActions({
          status: "confirmed",
          conditional_status: conditional as Parameters<typeof getAllowedActions>[0]["conditional_status"],
        }).can_retry
      ).toBe(false);
    }
  );
});
