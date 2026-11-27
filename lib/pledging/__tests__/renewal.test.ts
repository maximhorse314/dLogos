import { PLEDGE_DECLINE_GRACE_DAYS, PLEDGE_RENEWAL_LIMIT } from "@/lib/pledging/copy";
import {
  PLEDGE_REACTIVATION_WINDOW_DAYS,
  addDays,
  checkReactivatable,
  checkRenewable,
  computeCureDeadline,
  computeRenewedExpiry,
} from "@/lib/pledging/renewal";
import { PLEDGE_EXPIRY_WINDOW_DAYS, PLEDGE_MAX_TOTAL_WINDOW_DAYS } from "@/lib/pledging/shared";

/**
 * R4's arithmetic, and the honest consequence it produces.
 *
 * Every expectation is derived from the constants rather than pasted, because the numbers are
 * quoted inside a HASHED consent clause: if 180 ever changes, the clause changes with it and a
 * test asserting a literal date would fail for the wrong reason while the real defect (a receipt
 * disagreeing with the artifact it cites) went unnoticed.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

describe("computeRenewedExpiry (R4)", () => {
  const affirmed = "2026-08-12T03:00:00.000Z";

  it("grants a full window when the ceiling is not in reach", () => {
    // Renewed the day after affirming: 90 days from now is far inside 180 from affirmation.
    const now = addDays(affirmed, 1);
    const out = computeRenewedExpiry({ firstConfirmedAt: affirmed, now });

    expect(out.expiresAt).toBe(addDays(now, PLEDGE_EXPIRY_WINDOW_DAYS));
    expect(out.cappedByTotalWindow).toBe(false);
    expect(out.extendedByDays).toBe(PLEDGE_EXPIRY_WINDOW_DAYS);
  });

  /**
   * THE CEILING CASE, and it is REACTIVATION rather than renewal. See the exhaustive test below
   * for why: a renewal cannot reach the ceiling, and a reactivation almost always does, because
   * it resumes from a date already 90 days past the affirmation.
   */
  it("caps at 180 days from the FIRST affirmation when resuming after a lapse", () => {
    // Affirmed, lapsed at day 90, reactivated on day 100.
    const now = addDays(affirmed, 100);
    const out = computeRenewedExpiry({ firstConfirmedAt: affirmed, now });

    expect(out.expiresAt).toBe(addDays(affirmed, PLEDGE_MAX_TOTAL_WINDOW_DAYS));
    expect(out.cappedByTotalWindow).toBe(true);
    expect(out.extendedByDays).toBe(PLEDGE_MAX_TOTAL_WINDOW_DAYS - 100);
  });

  it("never returns a date beyond the ceiling, at any renewal instant inside the window", () => {
    const ceiling = new Date(addDays(affirmed, PLEDGE_MAX_TOTAL_WINDOW_DAYS)).getTime();

    for (let day = 0; day <= PLEDGE_EXPIRY_WINDOW_DAYS; day += 1) {
      const out = computeRenewedExpiry({ firstConfirmedAt: affirmed, now: addDays(affirmed, day) });
      expect(new Date(out.expiresAt).getTime()).toBeLessThanOrEqual(ceiling);
    }
  });

  /**
   * THE PLAN'S OPEN QUESTION 4 IS ARITHMETICALLY UNREACHABLE ON THE RENEWAL PATH, and this test
   * is the proof rather than an argument.
   *
   * R4 expected a late-affirmed pledge to get fewer than 90 additional days on renewal, because
   * `expires_at` anchors on the DRAFT and the ceiling on the AFFIRMATION. But renewal's own
   * preconditions close that gap: it requires `now < expires_at`, and `expires_at = draft + 90`
   * with `draft <= affirmed`, so `now < affirmed + 90` and therefore `now + 90 < affirmed + 180`
   * always. Every legal renewal instant is exhaustively checked here — 90 draft-to-affirmation
   * gaps by up to 90 renewal days — and the ceiling binds at none of them.
   *
   * The `LEAST` still ships and is still the promise. Its binding case is REACTIVATION, which
   * resumes from a date already past `affirmed + 90` (see the test above). So the property
   * Ankit was asked to confirm is a property of reactivation, and a renewal never shortchanges a
   * late-affirmed backer at all.
   */
  it("never reaches the ceiling from ANY legal renewal instant, exhaustively", () => {
    let capped = 0;
    let instants = 0;

    for (let draftToAffirmation = 0; draftToAffirmation <= PLEDGE_EXPIRY_WINDOW_DAYS - 1; draftToAffirmation += 1) {
      const drafted = "2026-08-12T03:00:00.000Z";
      const affirmedAt = addDays(drafted, draftToAffirmation);
      const expiresAt = addDays(drafted, PLEDGE_EXPIRY_WINDOW_DAYS);

      // A renewal is legal only after the affirmation and before the expiry.
      for (let day = draftToAffirmation; day < PLEDGE_EXPIRY_WINDOW_DAYS; day += 1) {
        const now = addDays(drafted, day);
        if (new Date(now).getTime() >= new Date(expiresAt).getTime()) continue;

        instants += 1;
        const out = computeRenewedExpiry({ firstConfirmedAt: affirmedAt, now });
        if (out.cappedByTotalWindow) capped += 1;
        // And the full window is granted every time.
        expect(out.extendedByDays).toBe(PLEDGE_EXPIRY_WINDOW_DAYS);
      }
    }

    expect(instants).toBeGreaterThan(4000);
    expect(capped).toBe(0);
  });

  /**
   * A renewal must never move a deadline BACKWARD, and the one instant where it gains NOTHING is
   * worth naming: renewing on the draft day itself lands exactly on the existing expiry, because
   * both are `draft + 90`. That is why `renewal_would_not_extend` exists as a refusal rather than
   * writing a date equal to the one already there.
   */
  it("never moves the deadline backward, and gains nothing when renewed on day zero", () => {
    const drafted = "2026-08-12T03:00:00.000Z";
    const expiresAt = addDays(drafted, PLEDGE_EXPIRY_WINDOW_DAYS);

    const sameDay = computeRenewedExpiry({ firstConfirmedAt: drafted, now: drafted });
    expect(sameDay.expiresAt).toBe(expiresAt);

    for (const day of [1, 45, 89]) {
      const out = computeRenewedExpiry({ firstConfirmedAt: drafted, now: addDays(drafted, day) });
      expect(new Date(out.expiresAt).getTime()).toBeGreaterThan(new Date(expiresAt).getTime());
    }
  });

  it("is pure: the same inputs give the same answer whatever the process timezone", () => {
    const original = process.env.TZ;
    try {
      const results = ["UTC", "America/Los_Angeles", "Asia/Tokyo"].map((zone) => {
        process.env.TZ = zone;
        return computeRenewedExpiry({ firstConfirmedAt: affirmed, now: addDays(affirmed, 30) }).expiresAt;
      });
      expect(new Set(results).size).toBe(1);
    } finally {
      process.env.TZ = original;
    }
  });
});

describe("computeCureDeadline (§8.2)", () => {
  it("gives the full grace period when the window outlasts it", () => {
    const declinedAt = "2026-09-01T03:00:00.000Z";
    const out = computeCureDeadline({ declinedAt, expiresAt: addDays(declinedAt, 60) });

    expect(out.deadline).toBe(addDays(declinedAt, PLEDGE_DECLINE_GRACE_DAYS));
    expect(out.boundedByExpiry).toBe(false);
  });

  /**
   * THE BOUND THAT MATTERS. The consent authorizes a charge "on or before {expiry}", so a grace
   * period reaching past it would promise days nobody agreed to, and the retry would refuse at
   * the claim's window guard after the email had already named the date.
   */
  it("is bounded by the expiry, never promising days the consent does not authorize", () => {
    const declinedAt = "2026-09-01T03:00:00.000Z";
    const expiresAt = addDays(declinedAt, 2);
    const out = computeCureDeadline({ declinedAt, expiresAt });

    expect(out.deadline).toBe(expiresAt);
    expect(out.boundedByExpiry).toBe(true);
    expect(new Date(out.deadline).getTime()).toBeLessThan(
      new Date(addDays(declinedAt, PLEDGE_DECLINE_GRACE_DAYS)).getTime()
    );
  });

  it("returns the earlier date at every offset, so the rule holds rather than the example", () => {
    const declinedAt = "2026-09-01T03:00:00.000Z";

    for (let daysLeft = 0; daysLeft <= 14; daysLeft += 1) {
      const expiresAt = addDays(declinedAt, daysLeft);
      const out = computeCureDeadline({ declinedAt, expiresAt });
      const graceEnd = addDays(declinedAt, PLEDGE_DECLINE_GRACE_DAYS);

      expect(new Date(out.deadline).getTime()).toBe(
        Math.min(new Date(expiresAt).getTime(), new Date(graceEnd).getTime())
      );
    }
  });
});

describe("checkRenewable", () => {
  const now = "2026-09-01T03:00:00.000Z";
  const live = {
    status: "confirmed",
    conditional_status: "active",
    renewal_count: 0,
    expires_at: addDays(now, 10),
    reaffirmation_required_at: null,
  };

  it("admits a live, once-only, un-renewed pledge", () => {
    expect(checkRenewable(live, now)).toEqual({ renewable: true });
  });

  it("refuses a pledge that is not a live conditional", () => {
    for (const over of [
      { status: "pending" },
      { status: "canceled" },
      { conditional_status: "charged" },
      { conditional_status: "scheduled_for_charge" },
      { conditional_status: "charging" },
    ]) {
      expect(checkRenewable({ ...live, ...over }, now)).toEqual({
        renewable: false,
        refusal: "pledge_not_renewable",
      });
    }
  });

  it("enforces the one-renewal cap the database also holds", () => {
    expect(checkRenewable({ ...live, renewal_count: PLEDGE_RENEWAL_LIMIT }, now)).toEqual({
      renewable: false,
      refusal: "renewal_limit_reached",
    });
  });

  /**
   * ORDER IS THE CONTRACT. A pledge that is both lapsed AND already renewed reports the CLOSED
   * WINDOW, because that is the fact determining what the fan can do next: start a new pledge.
   * "Already renewed" would send them hunting for a button that would not have helped.
   */
  it("reports the closed window ahead of the renewal cap when both apply", () => {
    expect(
      checkRenewable(
        { ...live, expires_at: addDays(now, -1), renewal_count: PLEDGE_RENEWAL_LIMIT },
        now
      )
    ).toEqual({ renewable: false, refusal: "pledge_window_closed" });
  });

  /**
   * R3. A card-brand change voids the cardholder agreement for merchant-initiated charges, so
   * extending the window on that authorization would extend something that no longer covers the
   * charge. The fan is sent to re-affirm instead.
   */
  it("refuses while a re-affirmation is outstanding", () => {
    expect(checkRenewable({ ...live, reaffirmation_required_at: now }, now)).toEqual({
      renewable: false,
      refusal: "reaffirmation_required",
    });
  });

  it("treats the expiry instant itself as closed, not as the last renewable moment", () => {
    expect(checkRenewable({ ...live, expires_at: now }, now)).toEqual({
      renewable: false,
      refusal: "pledge_window_closed",
    });
  });
});

describe("checkReactivatable", () => {
  const lapsedAt = "2026-09-01T03:00:00.000Z";
  const affirmed = addDays(lapsedAt, -90);
  const lapsed = {
    status: "expired",
    conditional_status: "expired",
    renewal_count: 0,
    expires_at: lapsedAt,
    reaffirmation_required_at: null,
  };

  it("admits a pledge inside the reactivation window", () => {
    expect(checkReactivatable(lapsed, addDays(lapsedAt, 5), affirmed)).toEqual({
      reactivatable: true,
    });
  });

  it("refuses one that never lapsed", () => {
    expect(
      checkReactivatable({ ...lapsed, status: "confirmed", conditional_status: "active" }, lapsedAt, affirmed)
    ).toEqual({ reactivatable: false, refusal: "pledge_not_reactivatable" });
  });

  it("refuses past the reactivation window", () => {
    expect(
      checkReactivatable(lapsed, addDays(lapsedAt, PLEDGE_REACTIVATION_WINDOW_DAYS + 1), affirmed)
    ).toEqual({ reactivatable: false, refusal: "reactivation_window_closed" });
  });

  /**
   * The one place the ceiling REFUSES rather than caps: a pledge affirmed 175 days ago has five
   * days of authorized life left, and resurrecting it for five days serves nobody. A new pledge
   * with a new affirmation is the honest path.
   */
  it("refuses when the 180-day total window is already spent", () => {
    const longAgo = addDays(lapsedAt, -(PLEDGE_MAX_TOTAL_WINDOW_DAYS + 1));
    expect(checkReactivatable(lapsed, addDays(lapsedAt, 1), longAgo)).toEqual({
      reactivatable: false,
      refusal: "total_window_exhausted",
    });
  });

  it("does not refuse on the ceiling when no affirmation anchor is known", () => {
    expect(checkReactivatable(lapsed, addDays(lapsedAt, 1), null)).toEqual({ reactivatable: true });
  });
});

describe("addDays", () => {
  it("adds whole days in UTC, so a DST boundary cannot shift a deadline", () => {
    // 2026-11-01 is a US DST transition. A local-time implementation would drift an hour and
    // could land a deadline on the previous calendar day for a reader west of UTC.
    const before = "2026-10-31T12:00:00.000Z";
    expect(addDays(before, 2)).toBe("2026-11-02T12:00:00.000Z");
    expect(new Date(addDays(before, 1)).getTime() - new Date(before).getTime()).toBe(DAY_MS);
  });
});
