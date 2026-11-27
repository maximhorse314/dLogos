import {
  PLEDGE_WINDOW_CLOSING_LEAD_DAYS,
  PLEDGE_WINDOW_UNASSIGNED_SENTENCE,
  explainPledgeWindowNotice,
  formatPledgeExpiry,
  resolvePledgeWindowNotice,
  type PledgeWindowNotice,
} from "@/components/pledges/pledgeWindow";
import { resolveRenewalPanelState } from "@/components/pledges/renewalPanelState";
import { PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS } from "@/lib/pledging/copy";
import { PLEDGE_REACTIVATION_WINDOW_DAYS } from "@/lib/pledging/renewal";
import { formatConsentDate } from "@/lib/pledging/shared";

/**
 * P5-R7. The load-bearing invariant is the FIRST test: a null column cannot produce a rendered
 * date. Everything else here exists so the two age banners cannot drift back onto `created_at`.
 */

const NOW = "2026-09-01T03:00:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(new Date(NOW).getTime() + days * DAY_MS).toISOString();

type Row = Parameters<typeof resolvePledgeWindowNotice>[0];

const live: Row = {
  status: "confirmed",
  conditional_status: "active",
  expires_at: at(60),
};

const resolve = (over: Partial<Row> = {}, now = NOW) =>
  resolvePledgeWindowNotice({ ...live, ...over }, now);

describe("formatPledgeExpiry — a null column cannot produce a date", () => {
  it("returns null for null, undefined and the empty string", () => {
    expect(formatPledgeExpiry(null)).toBeNull();
    expect(formatPledgeExpiry(undefined)).toBeNull();
    expect(formatPledgeExpiry("")).toBeNull();
  });

  it("returns the row's own date through the consent formatter", () => {
    const odd = "2027-01-19T11:22:33.000Z";
    expect(formatPledgeExpiry(odd)).toBe(formatConsentDate(odd));
  });

  /**
   * The consent formatter is UTC-pinned, and this surface has to agree with it byte for byte: the
   * dashboard's date and the hashed consent's date are read together by anyone in a dispute.
   */
  it("is timezone-independent", () => {
    const original = process.env.TZ;
    try {
      const answers = ["UTC", "America/Los_Angeles", "Asia/Tokyo"].map((zone) => {
        process.env.TZ = zone;
        return formatPledgeExpiry("2026-11-09T00:00:00.000Z");
      });
      expect(new Set(answers).size).toBe(1);
    } finally {
      process.env.TZ = original;
    }
  });
});

describe("resolvePledgeWindowNotice", () => {
  it("reports the window as unassigned when the row carries no date", () => {
    expect(resolve({ expires_at: null })).toEqual({ kind: "unassigned" });
  });

  it("reports it unassigned rather than rendering an unparseable date", () => {
    expect(resolve({ expires_at: "not-a-date" })).toEqual({ kind: "unassigned" });
  });

  it("waits quietly while there is time left, carrying no date at all", () => {
    expect(resolve()).toEqual({ kind: "waiting" });
  });

  /**
   * THE THRESHOLD IS THE EMAIL'S. Pinned against the schedule constant rather than against 14, so
   * moving the reminder moves the banner and the two cannot disagree about the same window.
   */
  it("switches to closing exactly at the first reminder's lead time", () => {
    expect(resolve({ expires_at: at(PLEDGE_WINDOW_CLOSING_LEAD_DAYS + 1) })).toEqual({
      kind: "waiting",
    });
    expect(resolve({ expires_at: at(PLEDGE_WINDOW_CLOSING_LEAD_DAYS) })).toEqual({
      kind: "closing",
      expiresAt: at(PLEDGE_WINDOW_CLOSING_LEAD_DAYS),
    });
  });

  it("takes its lead time from the reminder schedule, not from a literal", () => {
    expect(PLEDGE_WINDOW_CLOSING_LEAD_DAYS).toBe(PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS[0]);
  });

  /**
   * F7. THIS TEST PINNED THE WRONG BEHAVIOUR and is corrected rather than kept. It asserted `closing`
   * for a date already gone, so the banner read "this pledge closes on <a past date>" in the future
   * tense while `resolveRenewalPanelState`, on the same screen and for the same row, called it
   * `window_closed` and offered reactivation. Two panels describing one window in two tenses.
   *
   * The panel's semantics win, and its reasoning is what makes this case real rather than theoretical:
   * P4's expiry sweeper is a display reconciler on a schedule, not the authority, so a row genuinely
   * sits at `(confirmed, active)` past its own deadline until the sweep runs.
   */
  it("reports a passed date as closed, not closing", () => {
    expect(resolve({ expires_at: at(-1) })).toEqual({ kind: "closed", expiresAt: at(-1) });
  });

  it("agrees with resolveRenewalPanelState on the same row", () => {
    const expiresAt = at(-1);

    expect(resolve({ expires_at: expiresAt })).toEqual({ kind: "closed", expiresAt });
    expect(
      resolveRenewalPanelState(
        {
          status: "confirmed",
          conditional_status: "active",
          expires_at: expiresAt,
          renewal_count: 0,
          reaffirmation_required_at: null,
          allowed_actions: undefined,
        },
        NOW,
        PLEDGE_REACTIVATION_WINDOW_DAYS
      ).kind
    ).toBe("window_closed");
  });

  it("states the closed sentence in the past tense, and that nothing was charged", () => {
    const said = explainPledgeWindowNotice({ kind: "closed", expiresAt: at(-1) });
    expect(said).toMatch(/closed on/i);
    expect(said).not.toMatch(/\bcloses on\b/i);
    expect(said).toMatch(/nothing was charged/i);
  });

  /**
   * ANCHORED ON THE WINDOW, NOT ON AGE (F9 corrects the justification). The banners this replaces read
   * `daysSince(created_at)` against 60 and 170, which are 180-day landmarks on a 90-day window. The
   * wrongness runs both ways from that one wrong anchor: on a pledge that is never renewed day 170
   * cannot be reached, so the red "almost up" warning never fired for anyone — and a RENEWED pledge
   * does reach it, at `(confirmed, active)`, so the warning fired precisely when the window had just
   * been extended. This case is the second one: old row, fresh window, and it is waiting.
   */
  it("ignores how old the pledge is", () => {
    expect(resolve({ expires_at: at(80) }, NOW)).toEqual({ kind: "waiting" });
  });

  it("says nothing at all when the window is not the live question", () => {
    expect(resolve({ conditional_status: "charged" })).toBeNull();
    expect(resolve({ conditional_status: "canceled" })).toBeNull();
    expect(resolve({ conditional_status: "scheduled_for_charge" })).toBeNull();
    expect(resolve({ conditional_status: "failed" })).toBeNull();
    expect(resolve({ status: "expired", conditional_status: "expired" })).toBeNull();
    expect(resolve({ status: "pending", conditional_status: "none" })).toBeNull();
  });
});

describe("explainPledgeWindowNotice", () => {
  it("states the date on the closing notice and nowhere else", () => {
    const expiresAt = "2026-11-09T00:00:00.000Z";
    const day = formatConsentDate(expiresAt);

    expect(explainPledgeWindowNotice({ kind: "closing", expiresAt })).toContain(day);
    expect(explainPledgeWindowNotice({ kind: "waiting" })).not.toMatch(/\d{4}/);
    expect(explainPledgeWindowNotice({ kind: "unassigned" })).toBe(
      PLEDGE_WINDOW_UNASSIGNED_SENTENCE
    );
  });

  /** The unassigned sentence has to say a charge did not happen, or a gap reads as a charge. */
  it("says nothing was charged when it cannot name a deadline", () => {
    expect(PLEDGE_WINDOW_UNASSIGNED_SENTENCE).toMatch(/nothing has been charged/i);
    expect(PLEDGE_WINDOW_UNASSIGNED_SENTENCE).toContain("team@dlogos.xyz");
  });

  /*
   * THE REGISTER NET LIVES IN ONE PLACE (F6), and it is not here. A reduced copy of it used to sit in
   * this file with four of the six rules — no deductibility guard, no hype guard, no filler-adverb
   * guard — which is how three nets with three rule sets came to exist. These sentences are exported
   * through `pledgeSurfaceCopy.collectPledgeSurfaceCopy()` and policed by
   * `lib/pledging/__tests__/copyRegister.test.ts` under the same rules as the mechanism copy.
   */

  it("covers every kind in the union", () => {
    const kinds: Array<PledgeWindowNotice["kind"]> = [
      "unassigned",
      "closing",
      "closed",
      "waiting",
    ];
    const reachable = new Set<PledgeWindowNotice["kind"]>();

    reachable.add(resolve({ expires_at: null })!.kind);
    reachable.add(resolve({ expires_at: at(1) })!.kind);
    reachable.add(resolve({ expires_at: at(-1) })!.kind);
    reachable.add(resolve()!.kind);

    expect(Array.from(reachable).sort()).toEqual([...kinds].sort());
  });
});
