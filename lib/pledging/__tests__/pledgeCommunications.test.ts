// The outbox's PURE half: idempotency keys, the content hash, the receipt contexts and the
// pledge-intrinsic guard. The writes (enqueue, schedule, cancel, restore, recipient) are
// services/pledges/communications.ts, tested on real rows in
// services/__tests__/pglite/pledgeCommunications.pglite.ts.
import { createHash } from "crypto";
import type { PledgeCommunicationKind } from "@/interfaces/pledge";
import {
  assertReminderContextIsPledgeIntrinsic,
  buildAffirmedReceiptContext,
  buildIdempotencyKey,
  buildRevokedReceiptContext,
  buildWindowReceiptContext,
  canonicalJson,
  computeCommunicationContentHash,
} from "@/lib/pledging/communications";
import { PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS } from "@/lib/pledging/copy";
import { formatConsentDate, formatConsentMoney } from "@/lib/pledging/shared";

const AFFIRMED_ROW = {
  total_amount_cents: 2500,
  earmark_cents: 2375,
  fee_cents: 125,
  recipient_organization_name_snapshot: "Girls Who Code",
  podcast_name_snapshot: "The Joe Rogan Experience",
  guest_name_snapshot: "Michael Saylor",
  expires_at: "2026-11-04T03:00:00.000Z",
};

describe("the pledge-intrinsic guard", () => {
  /**
   * THE PLEDGE-INTRINSIC CONSTRAINT, and the reason it is a runtime guard: the contexts in this
   * family are bags of pre-formatted strings, so an aggregate field is structurally assignable
   * and the compiler cannot object. A pot total frozen 90 days early is wrong by an unbounded
   * amount, and a wrong number in a money email is a false statement.
   */
  it("refuses a context carrying an aggregate", () => {
    expect(() =>
      assertReminderContextIsPledgeIntrinsic({
        podcastName: "The Daily",
        totalLabel: "$25.00",
        potTotalLabel: "$12,400.00",
      })
    ).toThrow(/pledge-intrinsic/i);

    expect(() =>
      assertReminderContextIsPledgeIntrinsic({ podcastName: "The Daily", backerCount: 412 })
    ).toThrow(/backerCount/);
  });

  it("accepts exactly the frozen facts, so the guard is not merely strict", () => {
    const ctx = buildWindowReceiptContext(AFFIRMED_ROW, {
      recipientName: "Ada",
      managePledgeUrl: "https://dlogos.xyz/pledges",
    });

    expect(() =>
      assertReminderContextIsPledgeIntrinsic(ctx as unknown as Record<string, unknown>)
    ).not.toThrow();
  });
});

describe("idempotency", () => {
  it("keys an affirmation by its consent, so a renewal earns a new receipt and a replay does not", () => {
    expect(buildIdempotencyKey("pledge_affirmed", { pledgeId: "p1", consentId: "c1" })).toBe(
      "pledge_affirmed:c1"
    );
    expect(buildIdempotencyKey("pledge_affirmed", { pledgeId: "p1", consentId: "c2" })).toBe(
      "pledge_affirmed:c2"
    );
  });

  it("keys a revocation by its pledge, because revocation is terminal", () => {
    expect(buildIdempotencyKey("pledge_revoked", { pledgeId: "p1" })).toBe("pledge_revoked:p1");
  });

  /**
   * A key containing a clock reading is not an idempotency key: a retried request mints a
   * new one and the fan gets a second receipt for one event. Pinned because the dossier's
   * first sketch proposed `pledge_revoked:<pledge_id>:<revoked_at_epoch>`.
   */
  it("is deterministic from the event, never from a clock", () => {
    const first = buildIdempotencyKey("pledge_revoked", { pledgeId: "p1" });
    const second = buildIdempotencyKey("pledge_revoked", { pledgeId: "p1" });
    expect(first).toBe(second);
    expect(first).not.toMatch(/\d{10,}/);
  });

  it("refuses an affirmation with no consent to speak for", () => {
    expect(() => buildIdempotencyKey("pledge_affirmed", { pledgeId: "p1" })).toThrow(
      /needs the consent/i
    );
  });

  /**
   * THE COLLISION P4 EXISTS TO FIX, pinned as a property and not as three literals.
   *
   * Before this phase every kind but `pledge_affirmed` returned `${kind}:${pledgeId}`, so one
   * pledge's three renewal reminders resolved to ONE key. The first would insert; the other
   * two would collide, be read back, and be reported as `deduped` — which the enqueue's
   * contract treats as success. A fan would get the T-14 notice and nothing else, the
   * dashboard would show one row where three were promised, and no failure would surface
   * anywhere. That is why this is the phase's first requirement.
   */
  it("gives one consent's three renewal reminders three distinct keys", () => {
    const keys = PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS.map((offsetDays) =>
      buildIdempotencyKey("pledge_renewal_reminder", {
        pledgeId: "p1",
        consentId: "c1",
        reminderOffsetDays: offsetDays,
      })
    );

    expect(new Set(keys).size).toBe(PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS.length);
    expect(keys).toEqual([
      "pledge_renewal_reminder:c1:t14",
      "pledge_renewal_reminder:c1:t7",
      "pledge_renewal_reminder:c1:t2",
    ]);
  });

  /**
   * The other half of keying on the CONSENT rather than on a renewal counter: a renewal mints
   * a new consent row, so it earns a fresh set, while a double-submitted confirm of the same
   * consent cannot. Both properties fall out of one decision.
   */
  it("earns a fresh reminder set per consent, and only one set per consent", () => {
    const reminder = (consentId: string) =>
      buildIdempotencyKey("pledge_renewal_reminder", {
        pledgeId: "p1",
        consentId,
        reminderOffsetDays: 14,
      });

    expect(reminder("c1")).toBe(reminder("c1"));
    expect(reminder("c2")).not.toBe(reminder("c1"));
  });

  it("refuses a reminder missing either discriminator, rather than minting a colliding key", () => {
    expect(() =>
      buildIdempotencyKey("pledge_renewal_reminder", { pledgeId: "p1", reminderOffsetDays: 14 })
    ).toThrow(/consent/i);

    expect(() =>
      buildIdempotencyKey("pledge_renewal_reminder", { pledgeId: "p1", consentId: "c1" })
    ).toThrow(/offset/i);
  });

  /**
   * An offset outside the schedule is refused rather than keyed. A caller passing 21 would
   * otherwise mint `…:t21`, which inserts cleanly, sends a reminder nobody scheduled, and is
   * indistinguishable from the three rows that were supposed to exist.
   */
  it("refuses an offset that is not on the schedule", () => {
    expect(() =>
      buildIdempotencyKey("pledge_renewal_reminder", {
        pledgeId: "p1",
        consentId: "c1",
        reminderOffsetDays: 21,
      })
    ).toThrow(/offset/i);
  });

  /**
   * A failed charge is keyed by ATTEMPT, because a pledge may legitimately be attempted more
   * than once (§8.2's grace period is the reason retries exist). Keying it by pledge would
   * swallow the second decline notice, which is the one telling a fan their cure did not work.
   */
  it("keys a failed charge by its attempt, so a second decline is not swallowed", () => {
    const failed = (attemptKey: string) =>
      buildIdempotencyKey("pledge_charge_failed", { pledgeId: "p1", attemptKey });

    expect(failed("attempt-a")).toBe("pledge_charge_failed:attempt-a");
    expect(failed("attempt-b")).not.toBe(failed("attempt-a"));
  });

  it("refuses a failed-charge notice with no attempt to speak for", () => {
    expect(() => buildIdempotencyKey("pledge_charge_failed", { pledgeId: "p1" })).toThrow(
      /attempt/i
    );
  });

  /** The once-per-pledge kinds keep the pledge key, which was always correct for them. */
  it.each([
    ["pledge_pre_charge_notice", "pledge_pre_charge_notice:p1"],
    ["pledge_charge_succeeded", "pledge_charge_succeeded:p1"],
    ["pledge_pledging_closed", "pledge_pledging_closed:p1"],
  ] as const)("keys %s once per pledge", (kind, expected) => {
    expect(buildIdempotencyKey(kind, { pledgeId: "p1" })).toBe(expected);
  });

  /**
   * THE LAPSE NOTICE IS PER CONSENT, NOT PER PLEDGE, and keying it by pledge was a silent failure
   * rather than a preference.
   *
   * It is enqueued as a dormant row alongside the three reminders, so a renewal cancels it and
   * schedules a replacement. Keyed by pledge, that replacement collides (23505) with the CANCELED
   * first-generation row, is read back, and is reported `deduped` -- which the scheduler and the
   * renewal route both treat as success. A renewed pledge that later lapsed would tell its backer
   * nothing, and a reactivated pledge could never get one at all, because generation one's row was
   * already sent and is terminal.
   */
  it("keys the lapse notice per consent, so a second generation earns its own row", () => {
    const gen1 = buildIdempotencyKey("pledge_expired", { pledgeId: "p1", consentId: "c1" });
    const gen2 = buildIdempotencyKey("pledge_expired", { pledgeId: "p1", consentId: "c2" });

    expect(gen1).toBe("pledge_expired:c1");
    expect(gen2).not.toBe(gen1);
    // A replay WITHIN one generation still collides, which is what the key is for.
    expect(buildIdempotencyKey("pledge_expired", { pledgeId: "p1", consentId: "c1" })).toBe(gen1);
  });

  it("refuses a lapse notice with no consent to speak for", () => {
    expect(() => buildIdempotencyKey("pledge_expired", { pledgeId: "p1" })).toThrow(/consent/i);
  });

  /**
   * EVERY declared kind has a stated rule, and the check is a COMPILE-TIME one: this Record
   * is exhaustive over `PledgeCommunicationKind`, so a kind added to the union without a rule
   * here fails tsc rather than silently inheriting the pledge-keyed default. That default is
   * exactly how the reminder collision arrived — it was right for the two kinds that existed
   * and wrong for the six declared after them.
   */
  it("has a stated rule for every declared kind", () => {
    const KEY_SOURCE_BY_KIND: Record<
      PledgeCommunicationKind,
      "consent" | "pledge" | "consent+offset" | "attempt"
    > = {
      pledge_affirmed: "consent",
      pledge_revoked: "pledge",
      pledge_renewal_reminder: "consent+offset",
      pledge_expired: "consent",
      pledge_pre_charge_notice: "pledge",
      pledge_charge_succeeded: "pledge",
      pledge_charge_failed: "attempt",
      pledge_pledging_closed: "pledge",
    };

    for (const [kind, source] of Object.entries(KEY_SOURCE_BY_KIND)) {
      const key = buildIdempotencyKey(kind as PledgeCommunicationKind, {
        pledgeId: "p1",
        consentId: "c1",
        reminderOffsetDays: 14,
        attemptKey: "attempt-a",
      });

      expect(key.startsWith(`${kind}:`)).toBe(true);

      // The suffix names the source, so a rule cannot be documented as one thing and keyed
      // off another.
      const suffix = key.slice(kind.length + 1);
      expect(suffix).toBe(
        source === "consent"
          ? "c1"
          : source === "pledge"
            ? "p1"
            : source === "attempt"
              ? "attempt-a"
              : "c1:t14"
      );
    }
  });
});

describe("canonicalJson", () => {
  /**
   * The hash is computed independently by this module and by Track A's pgTAP, so the
   * preimage has to be byte-identical from both sides. `JSON.stringify` preserves insertion
   * order, which would make two objects carrying the same facts hash differently and a
   * legitimate row look tampered with.
   */
  it("sorts object keys, recursively", () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe("{\"a\":2,\"b\":1}");
    expect(canonicalJson({ z: { y: 1, x: 2 }, a: 3 })).toBe("{\"a\":3,\"z\":{\"x\":2,\"y\":1}}");
  });

  it("hashes two differently-built but equal objects identically", () => {
    expect(canonicalJson({ a: 1, b: { c: 2, d: 3 } })).toBe(canonicalJson({ b: { d: 3, c: 2 }, a: 1 }));
  });

  /** Array order is DATA, not an artifact of construction. */
  it("preserves array order", () => {
    expect(canonicalJson([3, 1, 2])).toBe("[3,1,2]");
  });

  it("drops undefined the way JSON.stringify does, so the two stay in step", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe("{\"a\":1}");
  });

  it("handles null and primitives", () => {
    expect(canonicalJson(null)).toBe("null");
    expect(canonicalJson("x")).toBe("\"x\"");
    expect(canonicalJson(5)).toBe("5");
  });
});

describe("the content hash (R2)", () => {
  const INPUT = {
    kind: "pledge_affirmed",
    templateKey: "pledge-affirmed",
    templateVersion: "1.0",
    recipientEmail: "ada@example.com",
    subject: "Subject",
    bodyText: "Text",
    bodyHtml: "<p>Html</p>",
    renderSnapshot: { b: 1, a: 2 },
    consentId: "consent-1",
  };

  /**
   * THE PREIMAGE IS THE CONTRACT, derived here independently of the implementation so this
   * test would catch a reordering, an added field or a changed separator. Track A's pgTAP
   * derives the same bytes from the SQL side; if this expectation changes, that one must
   * change with it, and any row already written becomes unverifiable.
   */
  it("is sha256 over the fixed newline-joined preimage, in the contract's order", () => {
    const expected = createHash("sha256")
      .update(
        [
          "pledge_affirmed",
          "pledge-affirmed",
          "1.0",
          "ada@example.com",
          "Subject",
          "Text",
          "<p>Html</p>",
          "{\"a\":2,\"b\":1}",
          "consent-1",
        ].join("\n")
      )
      .digest("hex");

    expect(computeCommunicationContentHash(INPUT)).toBe(expected);
  });

  it("renders lowercase hex of the right length", () => {
    expect(computeCommunicationContentHash(INPUT)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("substitutes the empty string for a null email and a null consent", () => {
    const expected = createHash("sha256")
      .update(
        ["pledge_revoked", "pledge-revoked", "1.0", "", "S", "T", "H", "{}", ""].join("\n")
      )
      .digest("hex");

    expect(
      computeCommunicationContentHash({
        kind: "pledge_revoked",
        templateKey: "pledge-revoked",
        templateVersion: "1.0",
        recipientEmail: null,
        subject: "S",
        bodyText: "T",
        bodyHtml: "H",
        renderSnapshot: {},
        consentId: null,
      })
    ).toBe(expected);
  });

  it("changes when any frozen field changes", () => {
    const base = computeCommunicationContentHash(INPUT);
    expect(computeCommunicationContentHash({ ...INPUT, subject: "Other" })).not.toBe(base);
    expect(computeCommunicationContentHash({ ...INPUT, bodyText: "Other" })).not.toBe(base);
    expect(computeCommunicationContentHash({ ...INPUT, bodyHtml: "Other" })).not.toBe(base);
    expect(computeCommunicationContentHash({ ...INPUT, templateVersion: "2.0" })).not.toBe(base);
    expect(computeCommunicationContentHash({ ...INPUT, consentId: "other" })).not.toBe(base);
    expect(computeCommunicationContentHash({ ...INPUT, renderSnapshot: { a: 9 } })).not.toBe(base);
  });

  /** Field boundaries are real: moving a character across one must change the digest. */
  it("cannot be fooled by shifting content across a field boundary", () => {
    const a = computeCommunicationContentHash({ ...INPUT, subject: "ab", bodyText: "c" });
    const b = computeCommunicationContentHash({ ...INPUT, subject: "a", bodyText: "bc" });
    expect(a).not.toBe(b);
  });
});

describe("the receipt context builders (R7)", () => {
  it("formats money with the consent formatter, never the display one", () => {
    const ctx = buildAffirmedReceiptContext(AFFIRMED_ROW, {
      managePledgeUrl: "https://dlogos.xyz/pledges",
    });

    // `formatCents` renders 125 as "$1.25" but 50 as "$0.5"; the consent formatter always
    // gives two decimals, which is what the operative sentence needs.
    expect(ctx.feeLabel).toBe(formatConsentMoney(125));
    expect(ctx.totalLabel).toBe(formatConsentMoney(2500));
    expect(ctx.earmarkLabel).toBe(formatConsentMoney(2375));
  });

  it("formats the expiry with the consent formatter, so the receipt cannot contradict the hash", () => {
    const ctx = buildAffirmedReceiptContext(AFFIRMED_ROW, {
      managePledgeUrl: "https://dlogos.xyz/pledges",
    });
    expect(ctx.expiryLabel).toBe(formatConsentDate(AFFIRMED_ROW.expires_at));
  });

  it("derives the earmark for a row written before the column existed (D3)", () => {
    const ctx = buildAffirmedReceiptContext(
      { ...AFFIRMED_ROW, earmark_cents: null },
      { managePledgeUrl: "https://dlogos.xyz/pledges" }
    );
    // total - fee, the same figure the CHECK would accept.
    expect(ctx.earmarkLabel).toBe(formatConsentMoney(2375));
  });

  /**
   * A placeholder on a financial record is worse than a refused write: "earmarked for
   * undefined" is a sentence nobody can act on, and the caller surfaces the failure.
   */
  it("throws rather than naming a missing beneficiary or expiry", () => {
    expect(() =>
      buildAffirmedReceiptContext(
        { ...AFFIRMED_ROW, recipient_organization_name_snapshot: null },
        { managePledgeUrl: "u" }
      )
    ).toThrow(/recipient organization/i);

    expect(() =>
      buildAffirmedReceiptContext({ ...AFFIRMED_ROW, expires_at: null }, { managePledgeUrl: "u" })
    ).toThrow(/expiry/i);
  });

  /**
   * The revocation is deliberately MORE forgiving: a fan needs to know nothing was charged,
   * and that fact does not depend on knowing which charity it would have gone to.
   */
  it("still builds a revocation confirmation when the beneficiary snapshot is missing", () => {
    const ctx = buildRevokedReceiptContext(
      { ...AFFIRMED_ROW, recipient_organization_name_snapshot: null },
      { managePledgeUrl: "u", revokedAt: "2026-08-12T03:00:00.000Z" }
    );
    expect(ctx.beneficiaryName).not.toMatch(/null|undefined/);
    expect(ctx.revokedOnLabel).toBe(formatConsentDate("2026-08-12T03:00:00.000Z"));
  });
});

/**
 * ═══ THE 50c FEE FLOOR, BOTH HALVES OF THE ASYMMETRY (C5) ═══
 *
 * `estimatePledgeFeeCents` is `max(50c, 5%)`, so a row with a zero or absent total yields a
 * fee LARGER than the pledge, and `computePledgeEarmarkCents` throws on exactly that. A real
 * pledge cannot be below $1 (O1), but a degenerate row must not be able to swallow a
 * revocation confirmation — the cancel-later suite hit this for real, and the fix shipped
 * without a regression test until now.
 *
 * The two builders diverge DELIBERATELY, so both directions are pinned here. An affirmation
 * receipt IS the record of what a backer agreed to, so a placeholder breakdown is worse than
 * no receipt and it refuses. A revocation confirmation carries one fact that matters,
 * "nothing was charged", and that does not depend on the arithmetic being derivable.
 */
describe("the fee floor on a degenerate row (C5)", () => {
  const DEGENERATE = {
    ...AFFIRMED_ROW,
    total_amount_cents: 0,
    fee_cents: null,
    earmark_cents: null,
  };

  it("REVOKED clamps a zero total instead of throwing", () => {
    const ctx = buildRevokedReceiptContext(DEGENERATE, {
      managePledgeUrl: "u",
      revokedAt: "2026-08-12T03:00:00.000Z",
    });

    // Clamped to zero: never negative, never a thrown error, never a placeholder.
    expect(ctx.earmarkLabel).toBe(formatConsentMoney(0));
    expect(ctx.totalLabel).toBe(formatConsentMoney(0));
    expect(ctx.earmarkLabel).not.toMatch(/-/);
  });

  it("REVOKED clamps an absent total too", () => {
    expect(() =>
      buildRevokedReceiptContext(
        { podcast_name_snapshot: "The Daily" },
        { managePledgeUrl: "u", revokedAt: "2026-08-12T03:00:00.000Z" }
      )
    ).not.toThrow();
  });

  it("AFFIRMED still throws on the same row, because a wrong breakdown is worse than none", () => {
    expect(() => buildAffirmedReceiptContext(DEGENERATE, { managePledgeUrl: "u" })).toThrow(
      /earmark cannot be negative/i
    );
  });

  /** The boundary: at $1 the fee is the 50c floor and both builders agree. */
  it("both builders agree at the $1 minimum, where the floor exactly binds", () => {
    const atMinimum = { ...AFFIRMED_ROW, total_amount_cents: 100, fee_cents: null, earmark_cents: null };

    expect(buildAffirmedReceiptContext(atMinimum, { managePledgeUrl: "u" }).earmarkLabel).toBe(
      formatConsentMoney(50)
    );
    expect(
      buildRevokedReceiptContext(atMinimum, { managePledgeUrl: "u", revokedAt: "2026-08-12T03:00:00.000Z" })
        .earmarkLabel
    ).toBe(formatConsentMoney(50));
  });
});
