import { mapPledgeRowToContract } from "@/lib/pledging/server";
import { PLEDGE_EXPIRY_WINDOW_DAYS } from "@/lib/pledging/shared";

/**
 * THE MAPPER'S S23 CONTRACT (P5-R7).
 *
 * `mapPledgeRowToContract` used to fill a missing `expires_at` with
 * `daysFromNowIso(PLEDGE_EXPIRY_WINDOW_DAYS)`. That is the leak: a null column became a live 90-day
 * guess, recomputed on every request, and nothing downstream could tell it apart from a date the fan
 * had affirmed — including `PledgeRenewalPanel`, whose whole docblock is about never deriving it.
 *
 * The first two tests are the load-bearing pair and they are mutation-tested: restoring the `??`
 * fallback fails both. The second one is the sharper of the two, because a fallback that happened to
 * be pinned to a fixed date would pass the null check while still inventing a deadline.
 */

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "44444444-4444-4444-8444-444444444444",
  podcast_id: "22222222-2222-4222-8222-222222222222",
  nominee_profile_id: "33333333-3333-4333-8333-333333333333",
  total_amount_cents: 2500,
  send_now_amount_cents: 0,
  send_later_amount_cents: 2500,
  fee_cents: 125,
  earmark_cents: 2375,
  status: "confirmed" as const,
  conditional_status: "active" as const,
  created_at: "2026-08-11T00:00:00.000Z",
  ...overrides,
});

describe("mapPledgeRowToContract — the window comes from the row", () => {
  it("reports a null column as null rather than synthesizing a deadline", () => {
    expect(mapPledgeRowToContract(row({ expires_at: null })).expires_at).toBeNull();
  });

  it("reports an absent column as null too", () => {
    expect(mapPledgeRowToContract(row()).expires_at).toBeNull();
  });

  /**
   * THE ONE THAT CATCHES A SMARTER MUTATION. Any synthesis lands within a few milliseconds of
   * `now + PLEDGE_EXPIRY_WINDOW_DAYS`, so asserting the mapper does NOT produce a date in that
   * neighbourhood kills the fallback even if someone reintroduces it with a different helper.
   */
  it("produces no date anywhere near the expiry window it used to derive", () => {
    const contract = mapPledgeRowToContract(row({ expires_at: null }));
    const synthesized = Date.now() + PLEDGE_EXPIRY_WINDOW_DAYS * 24 * 60 * 60 * 1000;

    expect(contract.expires_at).not.toEqual(expect.stringContaining("T"));
    if (contract.expires_at) {
      expect(
        Math.abs(new Date(contract.expires_at).getTime() - synthesized)
      ).toBeGreaterThan(60 * 1000);
    }
  });

  it("passes the row's own date through untouched, to the millisecond", () => {
    const odd = "2027-01-19T11:22:33.123Z";
    expect(mapPledgeRowToContract(row({ expires_at: odd })).expires_at).toBe(odd);
  });

  /**
   * TWO REQUESTS FOR THE SAME ROW MUST AGREE. The synthesis read the clock, so the same pledge
   * reported a different deadline on every load and a cached contract disagreed with a fresh one.
   */
  it("is stable across calls for the same row", () => {
    const input = row({ expires_at: null });
    expect(mapPledgeRowToContract(input).expires_at).toBe(
      mapPledgeRowToContract(input).expires_at
    );
  });

  /**
   * THE CONSENT SNAPSHOT IS A DIFFERENT ARTIFACT AND KEEPS ITS OWN RULE. It records what the fan
   * affirmed, so its `expires_at` falls back to the row and then to `created_at` rather than to
   * null: a v1 snapshot that named a deadline named one, and the snapshot is not the live window.
   */
  it("leaves the consent snapshot's own date resolution alone", () => {
    const contract = mapPledgeRowToContract(
      row({
        expires_at: null,
        consent_render_snapshot: { consent_text: "terms", recipient_organization_name: "Org" },
      })
    );

    expect(contract.expires_at).toBeNull();
    expect(contract.consent_render_snapshot?.expires_at).toBe("2026-08-11T00:00:00.000Z");
  });
});
