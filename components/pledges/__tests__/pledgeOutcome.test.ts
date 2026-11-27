import {
  PLEDGE_OUTCOME_COPY,
  resolvePledgeOutcome,
  type PledgeOutcomeKind,
} from "@/components/pledges/pledgeOutcome";
import {
  ADMITTED_PLEDGE_STATE_PAIRS,
  type ConditionalPledgeStatus,
  type PledgeStatus,
} from "@/interfaces/pledge";

/**
 * The load-bearing test here is the LAST one: every state pair the database admits resolves to an
 * outcome, and only three of them are allowed to read as green. That is the assertion the emerald
 * panel would have failed — it rendered "Pledge confirmed" for all sixteen.
 */

const resolve = (
  status: PledgeStatus,
  conditionalStatus: ConditionalPledgeStatus,
  reaffirmationRequiredAt: string | null = null
) => resolvePledgeOutcome({ status, conditionalStatus, reaffirmationRequiredAt });

describe("resolvePledgeOutcome", () => {
  it("reads a live conditional pledge as confirmed, and nothing else as confirmed", () => {
    expect(resolve("confirmed", "active").kind).toBe("active");
    expect(resolve("confirmed", "active").tone).toBe("positive");
  });

  it("distinguishes a card saved from a pledge that failed", () => {
    // The timeout defect in miniature: this pair was rendered as a failure offering the same submit
    // button, after Stripe had already accepted the card.
    expect(resolve("pending", "none").kind).toBe("awaiting_confirmation");
    expect(resolve("failed", "none").kind).toBe("draft");
  });

  it("reports the episode being confirmed rather than describing the pledge as waiting", () => {
    expect(resolve("confirmed", "scheduled_for_charge").kind).toBe("episode_confirmed");
    expect(resolve("confirmed", "charging").kind).toBe("episode_confirmed");
  });

  /**
   * F10: the money position is asserted on the SENTENCE, not on a boolean. A `moneyMoved` flag used to
   * carry it and nothing read it, so it could drift from the copy without failing anything.
   */
  it("names a charge that moved money, and one that did not", () => {
    expect(resolve("confirmed", "charged").kind).toBe("charged");
    expect(PLEDGE_OUTCOME_COPY.charged.detail).toMatch(/was charged/i);

    expect(resolve("confirmed", "failed").kind).toBe("charge_failed");
    expect(PLEDGE_OUTCOME_COPY.charge_failed.detail).toMatch(/nothing was charged/i);
  });

  it("reports a refund as a refund, not as the charge that preceded it", () => {
    expect(resolve("refunded", "refunded").kind).toBe("refunded");
    expect(resolve("confirmed", "refunded").kind).toBe("refunded");
  });

  it("reports a revocation on either axis", () => {
    expect(resolve("canceled", "canceled").kind).toBe("revoked");
    // The endpoint rewrites `status` only while the row is pending, so a revoked CONFIRMED pledge
    // stays (confirmed, canceled) — the shape that used to fall through to the raw enum.
    expect(resolve("confirmed", "canceled").kind).toBe("revoked");
  });

  it("reports a lapse on either axis", () => {
    expect(resolve("expired", "expired").kind).toBe("expired");
    expect(resolve("confirmed", "expired").kind).toBe("expired");
  });

  /**
   * R3 OUTRANKS "ACTIVE". A pledge whose terms need affirming again cannot be charged, so describing it
   * as saved and waiting would put the emerald-panel mistake in a new place.
   */
  it("puts a needed re-affirmation ahead of the live state", () => {
    expect(resolve("confirmed", "active", "2026-09-01T00:00:00.000Z").kind).toBe(
      "needs_reaffirmation"
    );
  });

  /** But a terminal fact still wins: there is nothing to affirm on a revoked pledge. */
  it("keeps terminal facts ahead of the re-affirmation", () => {
    expect(resolve("confirmed", "canceled", "2026-09-01T00:00:00.000Z").kind).toBe("revoked");
    expect(resolve("confirmed", "charged", "2026-09-01T00:00:00.000Z").kind).toBe("charged");
  });

  /**
   * THE ASSERTION THE OLD PANEL WOULD HAVE FAILED. Sixteen pairs are admitted by the database CHECK,
   * and one emerald "Pledge confirmed" panel described all of them. Every pair must resolve, and the
   * positive tone is reserved for the three states where green is honest.
   */
  it("resolves every admitted state pair, and reserves the positive tone", () => {
    const positive = new Set<PledgeOutcomeKind>();

    for (const [status, conditionalStatus] of ADMITTED_PLEDGE_STATE_PAIRS) {
      const outcome = resolve(status, conditionalStatus);
      expect(PLEDGE_OUTCOME_COPY[outcome.kind]).toBeDefined();
      if (outcome.tone === "positive") positive.add(outcome.kind);
    }

    expect(Array.from(positive).sort()).toEqual(["active", "charged", "episode_confirmed"]);
  });

  it("covers every kind the copy declares", () => {
    const reachable = new Set<PledgeOutcomeKind>([
      resolve("confirmed", "active").kind,
      resolve("pending", "none").kind,
      resolve("failed", "none").kind,
      resolve("confirmed", "scheduled_for_charge").kind,
      resolve("confirmed", "charged").kind,
      resolve("confirmed", "failed").kind,
      resolve("confirmed", "active", "2026-09-01T00:00:00.000Z").kind,
      resolve("canceled", "canceled").kind,
      resolve("expired", "expired").kind,
      resolve("refunded", "refunded").kind,
    ]);

    expect(Array.from(reachable).sort()).toEqual(Object.keys(PLEDGE_OUTCOME_COPY).sort());
  });
});

describe("PLEDGE_OUTCOME_COPY", () => {
  /**
   * NO STATE LEAVES THE MONEY POSITION UNSTATED. That is the first thing a fan wants to know, and the
   * thing the sentence this replaces ("This pledge no longer needs attention") left them guessing
   * about.
   *
   * There are exactly THREE honest positions and every sentence has to take one of them. The third is
   * why this is not simply "says nothing was charged": for a confirmed episode a charge is being
   * prepared, so claiming nothing was charged would be a statement about to become false. Enumerating
   * the three is what stops that being an unexplained exemption.
   */
  it("states the money position in every state, and it is one of the three honest ones", () => {
    const positions = [
      /nothing (has been|was) charged|charged only if/, // no money has moved
      /was charged|was refunded/, // money moved
      /charge is being prepared/, // a charge is imminent, so neither of the above is true
    ];

    for (const [kind, copy] of Object.entries(PLEDGE_OUTCOME_COPY)) {
      const said = `${copy.headline} ${copy.detail}`.toLowerCase();
      const taken = positions.filter((pattern) => pattern.test(said));
      expect(taken.length).toBeGreaterThanOrEqual(1);
      // The imminent-charge position is reserved for the one state it is true of.
      if (positions[2].test(said)) expect(kind).toBe("episode_confirmed");
    }
  });

  /*
   * THE REGISTER NET LIVES IN ONE PLACE (F6), and it is not here. A reduced copy of it used to sit in
   * this file with four of the six rules. `PLEDGE_OUTCOME_COPY` is spread into
   * `collectPledgeSurfaceCopy()` and policed by `lib/pledging/__tests__/copyRegister.test.ts` under the
   * same rules as the mechanism copy. What stays below is specific to THIS copy rather than to the
   * register: the money position, and the rule against naming a decline's cause.
   */

  it("never claims a cause for a declined charge", () => {
    const said = PLEDGE_OUTCOME_COPY.charge_failed.detail.toLowerCase();
    for (const cause of ["your bank", "insufficient", "expired card", "declined", "rejected"]) {
      expect(said).not.toContain(cause);
    }
  });
});
