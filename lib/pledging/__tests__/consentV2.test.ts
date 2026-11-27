import * as fs from "fs";
import * as path from "path";
import {
  PLEDGE_MAX_AMOUNT_CENTS,
  PLEDGE_MIN_AMOUNT_CENTS,
  buildConsentRenderSnapshot,
  buildPledgeConsentText,
  computePledgeEarmarkCents,
  estimatePledgeFeeCents,
  formatConsentDate,
  formatConsentMoney,
} from "@/lib/pledging/shared";
import {
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_CONSENT_SECTION_HEADERS,
  PLEDGE_MAX_TOTAL_WINDOW_DAYS,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
} from "@/lib/pledging/copy";
import { PLEDGE_CONSENT_VERSION } from "@/lib/pledging/server";

const EXPIRY = "2026-11-04T00:00:00.000Z";

function consentInput(overrides: Record<string, unknown> = {}) {
  return {
    totalAmountCents: 2500,
    earmarkCents: 2375,
    feeCents: 125,
    beneficiaryName: "Girls Who Code",
    beneficiaryEin: "12-3456789",
    beneficiaryAssignmentId: "00000000-0000-4000-8000-0000000000a1",
    expiresAt: EXPIRY,
    isPublic: true,
    ...overrides,
  } as Parameters<typeof buildPledgeConsentText>[0];
}

describe("computePledgeEarmarkCents (D3)", () => {
  it("is total minus fee, so the two always sum back to the total", () => {
    expect(computePledgeEarmarkCents(2500, 125)).toBe(2375);
    expect(computePledgeEarmarkCents(2500, 125) + 125).toBe(2500);
  });

  /**
   * The DB carries `CHECK (earmark_cents + fee_cents = total_amount_cents)`, so the
   * arithmetic here and the constraint there must agree for every amount the schema
   * admits. A disagreement surfaces as an opaque 23514 on a fan's pledge, not as a
   * failing test, which is why this walks the real fee function across the real bounds.
   */
  it("satisfies the DB invariant across the whole permitted amount range", () => {
    const amounts = [
      PLEDGE_MIN_AMOUNT_CENTS,
      101,
      199,
      999,
      1000,
      1001,
      2500,
      99_99,
      1_000_00,
      12_345_67,
      PLEDGE_MAX_AMOUNT_CENTS,
    ];

    for (const total of amounts) {
      const fee = estimatePledgeFeeCents(total);
      const earmark = computePledgeEarmarkCents(total, fee);
      expect(earmark + fee).toBe(total);
      expect(earmark).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(earmark)).toBe(true);
    }
  });

  /**
   * At the floor the 50c minimum fee is half the pledge. That is the exact reason the
   * copy source may never state a flat rate (O1), and it must not be "fixed" by
   * letting the earmark go negative or by silently clamping the fee.
   */
  it("still balances at the floor, where the fee is half the pledge", () => {
    const total = PLEDGE_MIN_AMOUNT_CENTS;
    const fee = estimatePledgeFeeCents(total);
    expect(fee).toBe(50);
    expect(computePledgeEarmarkCents(total, fee)).toBe(50);
  });

  // A negative earmark would be rejected by the CHECK with a message no fan or
  // operator can read. Refusing here names the actual problem.
  it("refuses to compute a negative earmark rather than letting the DB reject it", () => {
    expect(() => computePledgeEarmarkCents(100, 150)).toThrow(/fee/i);
  });
});

describe("buildPledgeConsentText (v2)", () => {
  it("is version 2.0", () => {
    expect(PLEDGE_CONSENT_VERSION).toBe("2.0");
  });

  /**
   * THE PREIMAGE IS THE ARTIFACT. Its content is what the hash pins and what counsel
   * relies on, so every required element is asserted individually: a clause dropped in
   * a later edit would otherwise still produce a perfectly valid-looking hash of a
   * weaker agreement.
   */
  it("states the total, the earmark, and the fee as dollar figures", () => {
    const text = buildPledgeConsentText(consentInput());

    expect(text).toContain(formatConsentMoney(2500));
    expect(text).toContain(formatConsentMoney(2375));
    expect(text).toContain(formatConsentMoney(125));
  });

  /**
   * THE RECIPIENT IS IDENTIFIED BY NAME AND EIN, and deliberately not by the assignment
   * UUID any more (founder's simplification, 2026-08-19). Asserted as a PAIR -- what is
   * in and what is out -- because "simplify it" is the kind of instruction that gets
   * re-read later as permission to drop the EIN too, and the EIN is the identifier the
   * recipient-of-record chain actually turns on.
   */
  it("names the beneficiary's legal name and EIN, and carries no assignment UUID", () => {
    const text = buildPledgeConsentText(consentInput());

    expect(text).toContain("Girls Who Code");
    expect(text).toContain("12-3456789");
    expect(text).not.toContain("00000000-0000-4000-8000-0000000000a1");
  });

  /**
   * WHERE THE ASSIGNMENT ID WENT. It is still recorded against the pledge, beside the hash,
   * so an admin repointing the beneficiary is still provable from the row -- it is simply
   * not read out to the fan in the middle of a sentence they are agreeing to.
   */
  it("still stores the assignment id on the snapshot, which is what makes a reassignment provable", () => {
    const snapshot = buildConsentRenderSnapshot({
      ...consentInput(),
      sendNowAmountCents: 0,
      sendLaterAmountCents: 2500,
      splitNowPercent: 0,
      splitLaterPercent: 100,
    } as Parameters<typeof buildConsentRenderSnapshot>[0]);

    expect(snapshot.beneficiary_assignment_id).toBe("00000000-0000-4000-8000-0000000000a1");
    expect(snapshot.consent_text).not.toContain("00000000-0000-4000-8000-0000000000a1");
  });

  it("states the expiry date, the renewal ceiling, revocation and agency", () => {
    const text = buildPledgeConsentText(consentInput());

    // Derived, not hardcoded: `formatDate` renders in the RUNNING PROCESS's timezone,
    // so a UTC midnight expiry prints as the previous day anywhere west of it. Pinning
    // "Nov 4, 2026" would make this suite pass or fail by machine location while
    // telling us nothing about whether the date reached the text.
    expect(text).toContain(formatConsentDate(EXPIRY));
    expect(text).toContain(String(PLEDGE_MAX_TOTAL_WINDOW_DAYS));
    expect(text).toMatch(/revoke this pledge in full/);
    expect(text).toMatch(/as your agent/);
  });

  it("carries the identity disclosure, and it follows the toggle", () => {
    expect(buildPledgeConsentText(consentInput({ isPublic: true }))).toMatch(/name is shown/);
    expect(buildPledgeConsentText(consentInput({ isPublic: false }))).toMatch(/name is withheld/);
    // The disclosure to the charity is in both.
    for (const isPublic of [true, false]) {
      expect(buildPledgeConsentText(consentInput({ isPublic }))).toMatch(/shared with Girls Who Code/);
    }
  });

  it("composes all ten clauses in the fixed contract order", () => {
    const text = buildPledgeConsentText(consentInput());
    const positions = [
      text.indexOf(PLEDGE_CONSENT_CLAUSES.total(formatConsentMoney(2500))),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.earmark(formatConsentMoney(2375), "Girls Who Code")),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.fee(formatConsentMoney(125))),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.beneficiary("Girls Who Code", "12-3456789")),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.charge(formatConsentDate(EXPIRY))),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.renewal()),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.revocation()),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.agency()),
      // M-3: pinned, or moving it silently changes the digest while every other assertion
      // in this file still passes.
      text.indexOf(PLEDGE_CONSENT_CLAUSES.deductibility()),
      text.indexOf(PLEDGE_CONSENT_CLAUSES.identity(true, "Girls Who Code")),
    ];

    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  /**
   * The v1 hash was NARROWER than it looked: only the send-later amount and the expiry
   * date reached the preimage, so a changed fee, recipient name or split produced an
   * identical digest. Every field below is therefore asserted to MOVE the text, which
   * is what lets the redraft comparison lean on the hash again.
   */
  it.each([
    ["the total", { totalAmountCents: 9900 }],
    ["the earmark", { earmarkCents: 2000 }],
    ["the fee", { feeCents: 900 }],
    ["the beneficiary name", { beneficiaryName: "A Different Charity" }],
    ["the beneficiary EIN", { beneficiaryEin: "99-9999999" }],
    ["the expiry", { expiresAt: "2027-01-01T00:00:00.000Z" }],
    ["the public toggle", { isPublic: false }],
  ])("changes when %s changes", (_label, drift) => {
    expect(buildPledgeConsentText(consentInput(drift))).not.toBe(
      buildPledgeConsentText(consentInput())
    );
  });

  /**
   * THE ONE FACT THE HASH STOPPED COVERING, pinned rather than left to be discovered.
   *
   * Until 2026-08-19 the preimage printed the assignment UUID, so ANY reassignment changed
   * the digest. It now prints name and EIN, so repointing a nomination at a DIFFERENT
   * assignment row naming the SAME organization and EIN produces an identical consent text.
   * That is not a redirection of anyone's money -- the recipient is a legal entity, and both
   * rows name the same one -- and a reassignment that changes the organization or its EIN
   * still moves the text, which the matrix above asserts. `beneficiary_assignment_id` on the
   * snapshot is what remains provable per pledge.
   */
  it("no longer changes when only the assignment id changes, and the snapshot is why that is safe", () => {
    const moved = consentInput({
      beneficiaryAssignmentId: "11111111-1111-4111-8111-111111111111",
    });

    expect(buildPledgeConsentText(moved)).toBe(buildPledgeConsentText(consentInput()));
    // The recipient's own identity still moves it, which is the property that matters.
    expect(buildPledgeConsentText(consentInput({ beneficiaryName: "A Different Charity" }))).not.toBe(
      buildPledgeConsentText(consentInput())
    );
  });

  it("is deterministic for identical input, so the hash is stable", () => {
    expect(buildPledgeConsentText(consentInput())).toBe(buildPledgeConsentText(consentInput()));
  });

  /**
   * The readability composition. The clause ORDER test above survives any layout, which is
   * exactly why it cannot police the layout: these pin the structure that shipped, so a
   * revert to `join(" ")` — or a header quietly dropped — fails by name instead of
   * rendering a wall of prose nobody re-reads.
   *
   * The 2026-08-19 simplification merged five groups into three by merging only ADJACENT
   * ones, so the bullet count and the clause order below are unchanged. That is the
   * property worth checking after any future regrouping: nine bullets in the fixed order
   * means no clause was lost or moved, whatever the headings did.
   */
  describe("the readability composition (P5)", () => {
    it("leads with the total clause alone on the first line", () => {
      const [firstLine] = buildPledgeConsentText(consentInput()).split("\n");
      expect(firstLine).toBe(PLEDGE_CONSENT_CLAUSES.total(formatConsentMoney(2500)));
    });

    it("carries every section header, in group order", () => {
      const text = buildPledgeConsentText(consentInput());
      const headers = Object.values(PLEDGE_CONSENT_SECTION_HEADERS);
      const positions = headers.map((h) => text.indexOf(`\n${h}\n`));
      expect(positions.every((p) => p >= 0)).toBe(true);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
      // THREE since 2026-08-19. Pinned as a number as well as an order, because the
      // simplification's whole point was that two headings named a group of one bullet,
      // and a later edit that re-splits them would pass the order check unchanged.
      expect(headers).toHaveLength(3);
    });

    it("renders every clause after the lead as a bulleted line", () => {
      const lines = buildPledgeConsentText(consentInput()).split("\n");
      const bullets = lines.filter((l) => l.startsWith("- "));
      // Lead + nine grouped clauses: everything but the total is a bullet.
      expect(bullets).toHaveLength(9);
      // No line is blank-bulleted or double-bulleted.
      expect(bullets.every((l) => l.length > 2 && !l.startsWith("- -"))).toBe(true);
    });

    it("separates groups with exactly one blank line and never starts or ends blank", () => {
      const text = buildPledgeConsentText(consentInput());
      expect(text).not.toMatch(/\n\n\n/);
      expect(text.startsWith("\n")).toBe(false);
      expect(text.endsWith("\n")).toBe(false);
    });
  });

  // Restated for F5: the rule is no AFFIRMATIVE deductibility claim, not silence on the
  // subject. The preimage now denies deductibility outright, which the F5 block asserts.
  it("makes no affirmative deductibility claim and states no percentage", () => {
    const text = buildPledgeConsentText(consentInput());
    expect(text).not.toMatch(/\bis tax-deductible\b/i);
    expect(text).not.toMatch(/%/);
    expect(text).not.toMatch(/—/);
    expect(text).not.toMatch(/!/);
  });
});

/**
 * C1. THE PREIMAGE IS BYTE-COMPARED, so anything in it that depends on the machine
 * rendering it is a defect, not a formatting nit.
 *
 * `formatDate` resolves in the RUNNING PROCESS's timezone. `expires_at` inherits the
 * draft's UTC time-of-day, so any pledge drafted between 00:00 and 08:00 UTC renders as
 * the previous day anywhere west of UTC. Server and client would then compose different
 * sentences from identical facts and every confirm would fail `consent_payload_mismatch`
 * forever, for that pledge, with nothing on either side looking wrong.
 *
 * WHY THIS BLOCK IS SHAPED THE WAY IT IS, because two obvious guards do not work and both
 * were measured rather than assumed:
 *
 *  1. Writing `process.env.TZ` inside a test does NOTHING under this suite's jsdom
 *     environment. Only the TZ present at PROCESS START is honoured, so a test that flips
 *     TZ and compares two renders is theatre: both sides render in the ambient zone and
 *     agree whatever the implementation does.
 *  2. No purely behavioural assertion can catch this in CI, which runs `TZ=UTC`. Under an
 *     ambient UTC a UTC-pinned formatter and an ambient formatter ARE THE SAME FUNCTION,
 *     so nothing observable distinguishes them. Verified against the mutant: with the pin
 *     removed, both "equals an explicit UTC render" and "differs from an explicit LA
 *     render" still pass under TZ=UTC.
 *
 * So the behavioural pair below catches the regression on any developer machine that is
 * not on UTC (which is most of them), and the STRUCTURAL assertion is the one that fails
 * in CI. Source assertion is the established shape for a property that is not observable
 * from behaviour in-process; `ungated-paths.test.ts` in this same directory does it for the
 * same reason.
 */
describe("the consent preimage does not depend on the machine's timezone (C1)", () => {
  // Chosen so the two zones genuinely disagree: 2026-11-04T00:00:00Z is Nov 4 in UTC and
  // Nov 3 in Los Angeles. An instant mid-afternoon UTC would agree everywhere in the
  // Americas and prove nothing.
  const BOUNDARY = "2026-11-04T00:00:00.000Z";

  function zonedRender(timeZone: string) {
    return new Date(BOUNDARY).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone,
    });
  }

  it("renders the UTC calendar day, whatever zone the process is in", () => {
    expect(formatConsentDate(BOUNDARY)).toBe(zonedRender("UTC"));
  });

  it("does not render the day a zone behind UTC would see", () => {
    // Guard against the assertion above passing vacuously: the two zones must disagree for
    // this instant, or neither test says anything.
    expect(zonedRender("UTC")).not.toBe(zonedRender("America/Los_Angeles"));
    expect(formatConsentDate(BOUNDARY)).not.toBe(zonedRender("America/Los_Angeles"));
  });

  /**
   * THE ONE THAT FAILS IN CI. Both assertions above pass on the unfixed code when the
   * ambient zone is UTC, so without this the guard could not fail where it is run.
   */
  it("pins the timezone explicitly in the implementation", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "..", "shared.ts"),
      "utf-8"
    );
    const body = source.slice(source.indexOf("export function formatConsentDate"));
    const fnBody = body.slice(0, body.indexOf("\n}"));

    expect(fnBody).toContain("timeZone: \"UTC\"");
    // And the display formatter is deliberately NOT pinned, so this cannot be satisfied by
    // pinning everything and losing the reader's-timezone behaviour the dashboards want.
    const displayBody = source.slice(source.indexOf("export function formatDate"));
    expect(displayBody.slice(0, displayBody.indexOf("\n}"))).not.toContain("timeZone");
  });

  it("keeps the whole render snapshot's text on the same footing", () => {
    const snapshot = buildConsentRenderSnapshot({
      ...consentInput({ expiresAt: BOUNDARY }),
      sendNowAmountCents: 0,
      sendLaterAmountCents: 2500,
      splitNowPercent: 0,
      splitLaterPercent: 100,
    } as Parameters<typeof buildConsentRenderSnapshot>[0]);

    expect(snapshot.consent_text).toContain(zonedRender("UTC"));
    expect(snapshot.consent_text).not.toContain(zonedRender("America/Los_Angeles"));
  });
});

/**
 * F1. The preimage is the legally operative sentence, and it was rendering "retain $0.5"
 * and "direct $9.5" at the $10 default, because the shared display formatter carries
 * `minimumFractionDigits: 0`. Money in this sentence is always two decimals.
 */
describe("the consent preimage renders money in full (F1)", () => {
  // The $10 preset: 1000 total, 50 fee (the floor), 950 earmarked.
  const tenDollarPledge = consentInput({
    totalAmountCents: 1000,
    earmarkCents: 950,
    feeCents: 50,
  });

  it("renders the $10 preset's fee and earmark with both decimals", () => {
    const text = buildPledgeConsentText(tenDollarPledge);

    expect(text).toContain("$10.00");
    expect(text).toContain("$9.50");
    expect(text).toContain("$0.50");
    // The defect, precisely: a truncated cents figure inside the operative sentence.
    expect(text).not.toContain("$0.5 ");
    expect(text).not.toContain("$9.5 ");
  });

  it("renders whole dollars with decimals too, so the sentence reads consistently", () => {
    expect(buildPledgeConsentText(consentInput())).toContain("$25.00");
  });

  it.each([
    [100, 50, 50, ["$1.00", "$0.50"]],
    [1000, 950, 50, ["$10.00", "$9.50", "$0.50"]],
    [2599, 2469, 130, ["$25.99", "$24.69", "$1.30"]],
    [25_000_000, 23_750_000, 1_250_000, ["$250,000.00", "$237,500.00", "$12,500.00"]],
  ])("renders %i cents in full", (total, earmark, fee, expected) => {
    const text = buildPledgeConsentText(
      consentInput({ totalAmountCents: total, earmarkCents: earmark, feeCents: fee })
    );
    for (const figure of expected) {
      expect(text).toContain(figure);
    }
    // No bare-cents artifact anywhere in the sentence.
    expect(text).not.toMatch(/\$\d+(,\d{3})*\.\d(?!\d)/);
  });
});

/**
 * F5 (provisional per O4 recommendation (b), vetoable by Ankit). dLogos is the agent, not
 * the recipient of record, so the consent says plainly that a pledge is not deductible
 * rather than leaving a fan to assume a charity earmark means a deduction.
 */
describe("the consent preimage disclaims deductibility (F5)", () => {
  it("states it plainly, in the preimage", () => {
    const text = buildPledgeConsentText(consentInput());

    expect(text).toContain(PLEDGE_NOT_DEDUCTIBLE_SENTENCE);
    expect(text).toMatch(/not tax-deductible/i);
  });

  it("never makes the opposite claim", () => {
    const text = buildPledgeConsentText(consentInput());
    // Every mention of deductibility in this sentence is a denial.
    for (const match of text.match(/[^.]*deductib[^.]*\./gi) ?? []) {
      expect(match).toMatch(/\bnot\b/i);
    }
  });
});

describe("buildConsentRenderSnapshot (v2)", () => {
  const snapshotInput = {
    ...consentInput(),
    sendNowAmountCents: 0,
    sendLaterAmountCents: 2500,
    splitNowPercent: 0,
    splitLaterPercent: 100,
  } as Parameters<typeof buildConsentRenderSnapshot>[0];

  it("carries the rendered text plus the new money and beneficiary facts", () => {
    const snapshot = buildConsentRenderSnapshot(snapshotInput);

    expect(snapshot.consent_text).toBe(buildPledgeConsentText(consentInput()));
    expect(snapshot.earmark_cents).toBe(2375);
    expect(snapshot.fee_cents).toBe(125);
    expect(snapshot.total_amount_cents).toBe(2500);
    expect(snapshot.beneficiary_assignment_id).toBe("00000000-0000-4000-8000-0000000000a1");
    expect(snapshot.beneficiary_ein).toBe("12-3456789");
    expect(snapshot.is_public).toBe(true);
    expect(snapshot.consent_text_version).toBe(PLEDGE_CONSENT_VERSION);
  });

  /**
   * The v1 keys stay. `mapPledgeRowToContract` and the pledge surfaces read them, and
   * rows written before this phase carry only those, so dropping one would blank a
   * legacy pledge's confirmed-terms panel.
   */
  it("keeps every v1 key so legacy readers and legacy rows both still work", () => {
    const snapshot = buildConsentRenderSnapshot(snapshotInput);

    expect(snapshot.send_now_amount_cents).toBe(0);
    expect(snapshot.send_later_amount_cents).toBe(2500);
    expect(snapshot.recipient_organization_name).toBe("Girls Who Code");
    expect(snapshot.expires_at).toBe(EXPIRY);
    expect(snapshot.split_now_percent).toBe(0);
    expect(snapshot.split_later_percent).toBe(100);
  });
});
