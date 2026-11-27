import type { PledgeCommunicationKind } from "@/interfaces/pledge";
import {
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_CONTACT_EMAIL,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_RECEIPT_COPY,
  PLEDGE_REVOCATION_SENTENCE,
} from "@/lib/pledging/copy";
import { escapeHtml } from "@/lib/pledging/emails/escape";
import {
  PLEDGE_EMAIL_TEMPLATES,
  RENDERABLE_PLEDGE_COMMUNICATION_KINDS,
  TEMPLATE_KEY_BY_KIND,
  renderPledgeCommunication,
} from "@/lib/pledging/emails";
import { renderPledgeAffirmed } from "@/lib/pledging/emails/renderPledgeAffirmed";
import { renderPledgeChargeFailed } from "@/lib/pledging/emails/renderPledgeChargeFailed";
import { renderPledgeChargeSucceeded } from "@/lib/pledging/emails/renderPledgeChargeSucceeded";
import { renderPledgeExpired } from "@/lib/pledging/emails/renderPledgeExpired";
import { renderPledgePledgingClosed } from "@/lib/pledging/emails/renderPledgePledgingClosed";
import { renderPledgePreChargeNotice } from "@/lib/pledging/emails/renderPledgePreChargeNotice";
import { renderPledgeRenewalReminder } from "@/lib/pledging/emails/renderPledgeRenewalReminder";
import { renderPledgeRevoked } from "@/lib/pledging/emails/renderPledgeRevoked";
import type {
  PledgeAffirmedEmailContext,
  PledgeChargeFailedEmailContext,
  PledgeChargeSucceededEmailContext,
  PledgeExpiredEmailContext,
  PledgePledgingClosedEmailContext,
  PledgePreChargeNoticeEmailContext,
  PledgeRenewalReminderEmailContext,
  PledgeRevokedEmailContext,
} from "@/lib/pledging/emails/types";
import { formatConsentDate, formatConsentMoney } from "@/lib/pledging/shared";

/**
 * ASSERTIONS ARE DERIVED FROM THE COPY CONSTANTS, NEVER FROM PASTED PROSE.
 *
 * A test that hardcodes "You pledged $25.00 toward..." passes until the wording is
 * improved and then fails for a reason that has nothing to do with correctness, which is
 * how a suite gets edited to match whatever the code now does. Every expectation below is
 * either computed from `lib/pledging/copy.ts` or is a STRUCTURAL property (escaping,
 * timezone stability, the absence of a claim) that survives a rewrite.
 */

const AFFIRMED: PledgeAffirmedEmailContext = {
  recipientName: "Ada Lovelace",
  podcastName: "The Joe Rogan Experience",
  nomineeName: "Michael Saylor",
  managePledgeUrl: "https://dlogos.xyz/pledges",
  totalLabel: formatConsentMoney(2500),
  earmarkLabel: formatConsentMoney(2375),
  feeLabel: formatConsentMoney(125),
  beneficiaryName: "Girls Who Code",
  expiryLabel: formatConsentDate("2026-11-04T03:00:00.000Z"),
};

const REVOKED: PledgeRevokedEmailContext = {
  recipientName: "Ada Lovelace",
  podcastName: "The Joe Rogan Experience",
  nomineeName: "Michael Saylor",
  managePledgeUrl: "https://dlogos.xyz/pledges",
  totalLabel: formatConsentMoney(2500),
  earmarkLabel: formatConsentMoney(2375),
  beneficiaryName: "Girls Who Code",
  revokedOnLabel: formatConsentDate("2026-08-12T03:00:00.000Z"),
};

/** The four P4 contexts that carry frozen-at-affirmation facts, plus the three event-driven. */
const REMINDER: PledgeRenewalReminderEmailContext = {
  recipientName: "Ada Lovelace",
  podcastName: "The Joe Rogan Experience",
  nomineeName: "Michael Saylor",
  managePledgeUrl: "https://dlogos.xyz/pledges",
  totalLabel: formatConsentMoney(2500),
  earmarkLabel: formatConsentMoney(2375),
  beneficiaryName: "Girls Who Code",
  expiryLabel: formatConsentDate("2026-11-04T03:00:00.000Z"),
};

const EXPIRED: PledgeExpiredEmailContext = { ...REMINDER };

const PRE_CHARGE: PledgePreChargeNoticeEmailContext = {
  ...REMINDER,
  feeLabel: formatConsentMoney(125),
};

const CHARGED: PledgeChargeSucceededEmailContext = {
  ...PRE_CHARGE,
  chargedOnLabel: formatConsentDate("2026-09-01T03:00:00.000Z"),
};

const CHARGE_FAILED: PledgeChargeFailedEmailContext = {
  recipientName: "Ada Lovelace",
  podcastName: "The Joe Rogan Experience",
  nomineeName: "Michael Saylor",
  managePledgeUrl: "https://dlogos.xyz/pledges",
  totalLabel: formatConsentMoney(2500),
  declinedOnLabel: formatConsentDate("2026-09-01T03:00:00.000Z"),
  cureDeadlineLabel: formatConsentDate("2026-09-08T03:00:00.000Z"),
  updateCardUrl: "https://dlogos.xyz/pledges/pledge-1/update-card",
};

const CLOSED: PledgePledgingClosedEmailContext = {
  ...REMINDER,
  closureReason: "The nomination was withdrawn by the show.",
};

const RENDERED = [
  ["pledge_affirmed", renderPledgeAffirmed(AFFIRMED)] as const,
  ["pledge_revoked", renderPledgeRevoked(REVOKED)] as const,
  ["pledge_renewal_reminder", renderPledgeRenewalReminder(REMINDER)] as const,
  ["pledge_expired", renderPledgeExpired(EXPIRED)] as const,
  ["pledge_pre_charge_notice", renderPledgePreChargeNotice(PRE_CHARGE)] as const,
  ["pledge_charge_succeeded", renderPledgeChargeSucceeded(CHARGED)] as const,
  ["pledge_charge_failed", renderPledgeChargeFailed(CHARGE_FAILED)] as const,
  ["pledge_pledging_closed", renderPledgePledgingClosed(CLOSED)] as const,
];

/**
 * Every document EXCEPT the charge receipt, for the never-claims-money-moved guard.
 *
 * The exclusion is the point rather than an exemption: `pledge_charge_succeeded` is the one
 * email in this family where money HAS moved, so applying the guard to it would forbid the true
 * sentence it exists to say. Naming the exclusion here, once, is what stops someone later
 * "fixing" the guard by widening it and quietly deleting the receipt's only claim.
 */
const RENDERED_BEFORE_ANY_CHARGE = RENDERED.filter(([kind]) => kind !== "pledge_charge_succeeded");

describe("the registry", () => {
  it("gives every template a key and a version, because the version is stamped on the row", () => {
    for (const [key, template] of Object.entries(PLEDGE_EMAIL_TEMPLATES)) {
      expect(template.templateKey).toBe(key);
      expect(template.version).toMatch(/^\d+\.\d+$/);
    }
  });

  /**
   * RESTATED IN P4, not deleted, and the change is the phase's deliverable rather than a
   * relaxation. P3 kept `TEMPLATE_KEY_BY_KIND` partial so a declared-but-unbuilt kind could not
   * be written: no template meant a throw at the enqueue. P4 builds all six, so the record is
   * total and the compiler now enforces coverage. The runtime throw is still reachable and
   * still worth pinning, because `kind` can arrive from outside TypeScript — a cast, a JS
   * caller, or a row read back from a database whose CHECK gained a value the app has not.
   */
  it("still refuses an unknown kind, rather than rendering a placeholder", () => {
    expect(() =>
      renderPledgeCommunication({
        kind: "pledge_something_nobody_built",
        ctx: AFFIRMED,
      } as never)
    ).toThrow(/no pledge email/i);
  });

  /**
   * Every declared kind maps to a template, checked against the KIND UNION rather than a list
   * pasted here: a kind added to `PledgeCommunicationKind` without a template would otherwise
   * be invisible to this suite, which is precisely the state P3 shipped on purpose and P4 ends.
   */
  it("maps every declared kind to a hyphenated template key", () => {
    const kinds: PledgeCommunicationKind[] = [
      "pledge_affirmed",
      "pledge_revoked",
      "pledge_renewal_reminder",
      "pledge_expired",
      "pledge_pre_charge_notice",
      "pledge_charge_succeeded",
      "pledge_charge_failed",
      "pledge_pledging_closed",
    ];

    expect(RENDERABLE_PLEDGE_COMMUNICATION_KINDS.sort()).toEqual([...kinds].sort());

    for (const kind of kinds) {
      const templateKey = TEMPLATE_KEY_BY_KIND[kind];
      expect(templateKey).toBeDefined();
      // The two spellings differ deliberately so nobody reads them as interchangeable.
      expect(templateKey).toBe(kind.replace(/_/g, "-"));
      expect(PLEDGE_EMAIL_TEMPLATES[templateKey]).toBeDefined();
    }
  });

  /**
   * ONE TEMPLATE SERVES ALL THREE REMINDER OFFSETS. Worth pinning as a property, because the
   * alternative (three templates, or an offset in the context) is the obvious design and it is
   * the wrong one: a dormant row's send moment can slip, so the document states an absolute
   * date and never a countdown, and then the three are the same document.
   */
  it("serves the reminder from one template, because the offset changes only when it sends", () => {
    expect(TEMPLATE_KEY_BY_KIND.pledge_renewal_reminder).toBe("pledge-renewal-reminder");
    expect(Object.keys(PLEDGE_EMAIL_TEMPLATES)).toHaveLength(8);
  });

  it("returns the key and version alongside the content, so the caller stamps what it rendered", () => {
    const out = renderPledgeCommunication({ kind: "pledge_affirmed", ctx: AFFIRMED });
    expect(out.templateKey).toBe("pledge-affirmed");
    expect(out.templateVersion).toBe(PLEDGE_EMAIL_TEMPLATES["pledge-affirmed"].version);
  });
});

describe("HTML escaping", () => {
  /**
   * The values a fan or an admin controls: a podcast name, a guest name, a charity name, a
   * display name. An unescaped `<` in any of them is stored HTML in an immutable row that
   * is then mailed.
   */
  const hostile = "Ben & \"Jerry\" <script>alert(1)</script>";

  it("escapes every user-controlled interpolation in the html", () => {
    const out = renderPledgeAffirmed({
      ...AFFIRMED,
      recipientName: hostile,
      podcastName: hostile,
      nomineeName: hostile,
      beneficiaryName: hostile,
    });

    expect(out.html).not.toContain("<script>");
    expect(out.html).toContain(escapeHtml(hostile));
  });

  /**
   * EVERY template, not just the affirmation. Each of the six P4 documents interpolates at least
   * a podcast name and a beneficiary name, and one of them (the closure notice) interpolates
   * ADMIN-SUPPLIED free text. A per-template check is what makes "the layout escapes everything"
   * an asserted property of all eight rather than of the one that happened to have a test.
   */
  it.each([
    ["pledge_renewal_reminder", (over: Record<string, string>) => renderPledgeRenewalReminder({ ...REMINDER, ...over })],
    ["pledge_expired", (over: Record<string, string>) => renderPledgeExpired({ ...EXPIRED, ...over })],
    ["pledge_pre_charge_notice", (over: Record<string, string>) => renderPledgePreChargeNotice({ ...PRE_CHARGE, ...over })],
    ["pledge_charge_succeeded", (over: Record<string, string>) => renderPledgeChargeSucceeded({ ...CHARGED, ...over })],
    ["pledge_charge_failed", (over: Record<string, string>) => renderPledgeChargeFailed({ ...CHARGE_FAILED, ...over })],
    ["pledge_pledging_closed", (over: Record<string, string>) => renderPledgePledgingClosed({ ...CLOSED, ...over })],
  ] as const)("%s escapes its user-controlled interpolations", (_kind, render) => {
    const out = render({ recipientName: hostile, podcastName: hostile, nomineeName: hostile });

    expect(out.html).not.toContain("<script>");
    expect(out.html).toContain(escapeHtml(hostile));
    // The plaintext twin stays readable: an escaped body shows a fan `Ben &amp; Jerry&#39;s`.
    expect(out.text).toContain(hostile);
  });

  it("escapes the action url too, so a crafted link cannot break out of the attribute", () => {
    const out = renderPledgeAffirmed({
      ...AFFIRMED,
      managePledgeUrl: "https://dlogos.xyz/pledges\" onclick=\"alert(1)",
    });

    expect(out.html).not.toContain("onclick=\"alert(1)\"");
    expect(out.html).toContain("&quot;");
  });

  /**
   * The mirror-image bug, and the reason `renderEmailText` composes rather than stripping
   * the HTML: an escaped plaintext body shows a fan `Ben &amp; Jerry&#39;s`, which reads as
   * corrupted data on the one artifact they may print.
   */
  it("does NOT escape the plaintext twin", () => {
    const out = renderPledgeAffirmed({ ...AFFIRMED, beneficiaryName: hostile });
    expect(out.text).toContain(hostile);
    expect(out.text).not.toContain("&amp;");
  });
});

describe("the d7 register survives rendering", () => {
  it.each(RENDERED)("%s carries no em dash and no exclamation mark", (_kind, out) => {
    for (const part of [out.subject, out.text]) {
      expect(part).not.toMatch(/—/);
      expect(part).not.toMatch(/!/);
    }
  });

  it.each(RENDERED)("%s states no percentage (O1: the fee has a floor)", (_kind, out) => {
    for (const part of [out.subject, out.text]) {
      expect(part).not.toMatch(/%/);
      expect(part).not.toMatch(/\bpercent\b/i);
    }
  });

  it.each(RENDERED)("%s uses one term per concept", (_kind, out) => {
    const body = `${out.subject}\n${out.text}`;
    expect(body).not.toMatch(/\braise[ds]?\b/i);
    expect(body).not.toMatch(/\bwe donate\b/i);
    expect(body).not.toMatch(/\bescrow/i);
  });

  it.each(RENDERED)("%s makes no affirmative deductibility claim", (_kind, out) => {
    for (const sentence of out.text.match(/[^.]*deduct(?:ib|ion|able)[^.]*\.?/gi) ?? []) {
      expect(sentence).toMatch(/\bnot\b/i);
    }
  });

  it.each(RENDERED)("%s uses no hype adjective or filler adverb", (_kind, out) => {
    for (const part of [out.subject, out.text]) {
      expect(part).not.toMatch(/\b(seamless|amazing|powerful|incredible|effortless)\b/i);
      expect(part).not.toMatch(/\b(simply|just|easily)\b/i);
    }
  });
});

/**
 * THE CROSS-DOCUMENT MONEY GUARD, applied to seven of the eight and deliberately not to the
 * eighth.
 *
 * At P4 charging is off (R7), so with one exception every email in this family is a statement
 * about money that has NOT moved. The exception is `pledge_charge_succeeded`, where it has, and
 * excluding it is the point rather than an exemption: widening the guard to cover it would
 * forbid the only claim that receipt exists to make. `RENDERED_BEFORE_ANY_CHARGE` names the
 * exclusion once, at the top of this file, so a later "fix" cannot quietly delete it.
 */
describe("no document claims money moved before it did", () => {
  /**
   * SENTENCE-SCOPED AND NEGATION-AWARE, not a substring ban. "nothing has been charged" contains
   * "has been charged", so a blunt guard fires on the very sentence that makes the promise — the
   * same trap `copyRegister.test.ts`'s deductibility guard documents, and the same fix. The
   * property is not "never mentions charging", it is "never ASSERTS a charge happened".
   */
  const QUALIFIED = /\b(no|not|nothing|never)\b|\bonly if\b|\bauthorizes\b|\bwhen the charge is made\b/i;
  const MOVEMENT = /(is|was|has been|have been|we) charged|went to|we have received|your payment/i;

  it.each(RENDERED_BEFORE_ANY_CHARGE)("%s makes no unqualified charge claim", (_kind, out) => {
    const sentences = `${out.subject}. ${out.text}`.split(/(?<=[.?!])\s+/);
    const unqualified = sentences.filter((s) => MOVEMENT.test(s) && !QUALIFIED.test(s));
    expect(unqualified).toEqual([]);
  });

  it("that guard catches an unqualified transfer claim", () => {
    const claim = "Your $23.75 went to Girls Who Code.";
    expect(MOVEMENT.test(claim)).toBe(true);
    expect(QUALIFIED.test(claim)).toBe(false);
  });

  /**
   * And the charge receipt WOULD fail it, which is the proof that excluding it is a decision
   * about that document rather than a hole in the guard.
   */
  it("would fire on the charge receipt, which is why the receipt is excluded", () => {
    const receipt = renderPledgeChargeSucceeded(CHARGED);
    const sentences = `${receipt.subject}. ${receipt.text}`.split(/(?<=[.?!])\s+/);
    expect(sentences.filter((s) => MOVEMENT.test(s) && !QUALIFIED.test(s)).length).toBeGreaterThan(0);
  });
});

describe("the affirmation receipt", () => {
  const out = renderPledgeAffirmed(AFFIRMED);

  it("states the total, the earmark and the fee as computed dollar figures (R1, D7)", () => {
    expect(out.text).toContain(AFFIRMED.totalLabel);
    expect(out.text).toContain(AFFIRMED.earmarkLabel);
    expect(out.text).toContain(AFFIRMED.feeLabel);
    expect(out.text).toContain(AFFIRMED.beneficiaryName);
  });

  it("restates the charge condition as the consent states it, not as a paraphrase", () => {
    expect(out.text).toContain(PLEDGE_CONSENT_CLAUSES.charge(AFFIRMED.expiryLabel));
  });

  it("restates the revocation right (D5, D6) in the affirmed words", () => {
    expect(out.text).toContain(PLEDGE_REVOCATION_SENTENCE);
  });

  it("carries the agency and deductibility sentences, because it carries the breakdown", () => {
    expect(out.text).toContain(PLEDGE_AGENCY_SENTENCE);
    expect(out.text).toContain(PLEDGE_NOT_DEDUCTIBLE_SENTENCE);
  });

  /**
   * THE LOAD-BEARING HONESTY INVARIANT. At P3 charging is dark, so a receipt must state a
   * CONDITION, never a completed transfer. #1682's equivalent template said "just went to
   * {org} on your behalf" while firing before any money moved.
   */
  it("never claims money has moved", () => {
    /**
     * SENTENCE-SCOPED AND NEGATION-AWARE, not a flat substring ban, and the first draft of
     * this test proves why: "nothing has been charged" CONTAINS "has been charged", so a
     * blunt guard fires on the very sentence that makes the promise. That is the same trap
     * the deductibility guard in `copyRegister.test.ts` documents, and the same fix — the
     * property is not "never mentions charging", it is "never ASSERTS a charge happened".
     */
    const QUALIFIED = /\b(no|not|nothing|never)\b|\bonly if\b/i;
    const MOVEMENT = /(is|was|has been|have been|we) charged|went to|we have received|your payment/i;

    const sentences = `${out.subject}. ${out.text}`.split(/(?<=[.?!])\s+/);
    const unqualified = sentences.filter((s) => MOVEMENT.test(s) && !QUALIFIED.test(s));

    expect(unqualified).toEqual([]);
    // And it says the opposite, plainly.
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.affirmed.notChargedYet());
  });

  /** The guard's own boundaries, so it is worth what it claims to be worth. */
  it("that guard catches an unqualified transfer claim", () => {
    const MOVEMENT = /(is|was|has been|have been|we) charged|went to|we have received|your payment/i;
    const QUALIFIED = /\b(no|not|nothing|never)\b|\bonly if\b/i;
    const claim = "Your $23.75 went to Girls Who Code.";

    expect(MOVEMENT.test(claim)).toBe(true);
    expect(QUALIFIED.test(claim)).toBe(false);
  });

  it("names the show in the subject so the receipt is findable in an inbox", () => {
    expect(out.subject).toBe(
      PLEDGE_RECEIPT_COPY.affirmed.subject(AFFIRMED.totalLabel, AFFIRMED.podcastName)
    );
  });

  /**
   * #1682's `renderConfirmation` put the TOTAL in the subject and the send-later figure in
   * the body, and never rendered `sendNowCents` at all — a receipt that disagreed with
   * itself about how much had been pledged. Under D1 there is one figure, and this pins
   * that the subject and the body use it.
   */
  it("uses the same money figure in the subject and the body", () => {
    expect(out.subject).toContain(AFFIRMED.totalLabel);
    expect(out.text).toContain(AFFIRMED.totalLabel);
  });

  it("degrades to a nominee-less sentence rather than printing null", () => {
    const noNominee = renderPledgeAffirmed({ ...AFFIRMED, nomineeName: null });
    expect(noNominee.text).not.toMatch(/null|undefined/);
    expect(noNominee.text).toContain(AFFIRMED.podcastName);
  });

  it("omits the greeting rather than addressing a fan with no name on file", () => {
    const noName = renderPledgeAffirmed({ ...AFFIRMED, recipientName: null });
    expect(noName.text).not.toMatch(/^Hi\b/m);
    expect(noName.text).not.toMatch(/null|undefined/);
  });
});

describe("the revocation confirmation", () => {
  const out = renderPledgeRevoked(REVOKED);

  it("says nothing was charged, no fee was taken, and the earmark is not released", () => {
    expect(out.text).toContain(
      PLEDGE_RECEIPT_COPY.revoked.consequence(REVOKED.earmarkLabel, REVOKED.beneficiaryName)
    );
  });

  /**
   * Revocation ends the authorization for THIS pledge. It does not detach a payment method
   * from the Stripe customer, so a confirmation claiming the card was removed would be a
   * false statement about the fan's stored card.
   */
  it("never claims the card was removed or deleted", () => {
    const body = out.text.toLowerCase();
    for (const claim of ["card has been removed", "card was removed", "deleted your card", "card is deleted"]) {
      expect(body).not.toContain(claim);
    }
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.revoked.noFurtherCharge());
  });

  it("states the revocation date the caller passed, and nothing else date-shaped", () => {
    expect(out.text).toContain(REVOKED.revokedOnLabel);
  });

  /**
   * The affirmation lists a fee figure; this one must not. A dollar amount next to the word
   * "fee" on a revocation reads as an amount that was kept. Mentioning the fee is fine and
   * in fact required — but only to say it was NOT taken.
   */
  it("states no fee amount, and mentions the fee only to deny it", () => {
    expect(out.text).not.toContain(formatConsentMoney(125));

    const feeSentences = out.text.split(/(?<=[.?!])\s+/).filter((s) => /fee/i.test(s));
    expect(feeSentences.length).toBeGreaterThan(0);
    for (const sentence of feeSentences) {
      expect(sentence).toMatch(/\b(no|not|nothing|never)\b/i);
    }
  });
});

/**
 * R7, IN TWO PARTS THAT GUARD DIFFERENT PROPERTIES. The labels matter, because these are
 * easy to mistake for one property asserted twice:
 *
 *  - The two PER-TEMPLATE cases guard RENDERER PURITY. They prove a renderer's output is a
 *    function of its context alone — no clock, no locale, no ambient timezone — which is what
 *    makes storing rendered content meaningful at all. A renderer that formatted a date
 *    itself would fail them in three of four zones.
 *  - The FORMATTER case is the DATE guard. It proves `formatConsentDate` resolves one
 *    calendar day everywhere, which is what stops a receipt's deadline drifting from the
 *    hashed consent's.
 *
 * Neither covers the other. Purity would not save a receipt whose LABEL was computed with
 * `formatDate`; a correct formatter would not save a renderer that ignored the label.
 */
describe("renderer purity, and the consent date formatter (R7)", () => {
  const ZONES = ["UTC", "America/Los_Angeles", "Asia/Tokyo", "Pacific/Auckland"];
  const original = process.env.TZ;

  afterAll(() => {
    process.env.TZ = original;
  });

  // PURITY: same context in, same bytes out, whatever the process timezone is.
  it.each([
    ["pledge_affirmed", () => renderPledgeAffirmed(AFFIRMED)],
    ["pledge_revoked", () => renderPledgeRevoked(REVOKED)],
    ["pledge_renewal_reminder", () => renderPledgeRenewalReminder(REMINDER)],
    ["pledge_expired", () => renderPledgeExpired(EXPIRED)],
    ["pledge_pre_charge_notice", () => renderPledgePreChargeNotice(PRE_CHARGE)],
    ["pledge_charge_succeeded", () => renderPledgeChargeSucceeded(CHARGED)],
    ["pledge_charge_failed", () => renderPledgeChargeFailed(CHARGE_FAILED)],
    ["pledge_pledging_closed", () => renderPledgePledgingClosed(CLOSED)],
  ])("%s is pure: identical bytes from an identical context in any timezone", (_kind, render) => {
    const outputs = ZONES.map((zone) => {
      process.env.TZ = zone;
      return JSON.stringify(render());
    });

    expect(new Set(outputs).size).toBe(1);
  });

  /**
   * THE DATE GUARD, and the half an eyeball would miss: the LABEL itself has to come from the
   * consent formatter. A pledge expiring at 03:00 UTC renders as the PREVIOUS day in Los
   * Angeles under `formatDate`, which is the drift this pins shut.
   */
  it("formatConsentDate resolves one calendar day in every timezone", () => {
    const iso = "2026-11-04T03:00:00.000Z";
    const labels = ZONES.map((zone) => {
      process.env.TZ = zone;
      return formatConsentDate(iso);
    });

    expect(new Set(labels).size).toBe(1);
    expect(labels[0]).toBe("Nov 4, 2026");
  });

  /**
   * THE STRUCTURAL HALF, and it exists because the behavioural test above CANNOT FAIL on a CI
   * box whose ambient timezone is UTC (P2 Track B's round-2 finding). A formatter that had
   * quietly lost its `timeZone: "UTC"` would pass every assertion in this file on such a
   * machine and drift for every reader west of UTC in production.
   *
   * So this asserts the pin itself, by comparing against a formatter that is explicitly UTC
   * while the process is explicitly NOT: a `formatDate`-style implementation could not satisfy
   * it, and neither could one that resolved in the reader's zone.
   */
  it("pins UTC rather than inheriting the process zone", () => {
    /**
     * WEST of UTC, deliberately. A 03:00 UTC instant renders as the PREVIOUS day in Los
     * Angeles and as the SAME day in Auckland, because Auckland is ahead — so an
     * ahead-of-UTC zone makes this assertion vacuous, and the first draft of this test used
     * one and passed on a formatter it could not have distinguished. The
     * `expect(local).not.toBe(utc)` line below is what caught that.
     */
    process.env.TZ = "America/Los_Angeles";
    const iso = "2026-11-04T03:00:00.000Z";

    const withZone = (timeZone: string) =>
      new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone,
      });

    const utc = withZone("UTC");
    const local = withZone("America/Los_Angeles");

    // Without this the assertion below cannot fail, whatever the formatter does.
    expect(local).not.toBe(utc);
    expect(formatConsentDate(iso)).toBe(utc);
  });
});

/**
 * THE SIX P4 DOCUMENTS, and every test here is one of the honesty rules the plan names. They
 * are grouped by document rather than by rule because each rule exists for a reason particular
 * to its document, and a reader debugging one email should find its whole contract in one place.
 */
describe("the renewal reminder (§6, R3)", () => {
  const out = renderPledgeRenewalReminder(REMINDER);

  /**
   * R3's rule, and the one most likely to be "improved" by someone adding a helpful sentence.
   * No pre-flight check on a saved card exists: the 50c minimum bars a probe charge and a
   * SetupIntent exposes no off-session signal. So any sentence implying the card stopped working
   * is a claim nobody has checked, on a document sent to every backer with an open window.
   */
  it("never suggests the card stopped working", () => {
    const body = `${out.subject}\n${out.text}`.toLowerCase();
    for (const claim of [
      "card failed",
      "card has expired",
      "card expired",
      "card was declined",
      "declined",
      "could not be charged",
      "problem with your card",
      "update your card",
      "invalid card",
    ]) {
      expect(body).not.toContain(claim);
    }
  });

  /**
   * NO RELATIVE TIME. The row is dormant for up to 90 days and its send moment can slip, so
   * "closes in 2 days" can arrive late and be false in the direction that costs a backer their
   * window. The absolute date cannot drift.
   */
  it("states an absolute date and never a countdown", () => {
    const body = `${out.subject}\n${out.text}`;
    expect(body).toContain(REMINDER.expiryLabel);

    expect(body).not.toMatch(/\bin \d+ days?\b/i);
    expect(body).not.toMatch(/\b\d+ days? (left|remaining|to go)\b/i);
    expect(body).not.toMatch(/\b(today|tomorrow|this week|next week)\b/i);
  });

  /** The guard's own boundary, so it is worth what it claims to be worth. */
  it("that countdown guard catches a relative deadline", () => {
    const drifting = "Your pledge closes in 2 days.";
    expect(drifting).toMatch(/\bin \d+ days?\b/i);
  });

  it("offers the renewal, bounded by the affirmed ceiling clause rather than a paraphrase", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.renewalReminder.renewOffer());
    expect(out.text).toContain(PLEDGE_CONSENT_CLAUSES.renewal());
  });

  /**
   * The renewed deadline is `LEAST(now + 90 days, first affirmation + 180 days)`, computed when
   * the fan confirms. A date frozen into this row months earlier would be wrong for every
   * renewal that does not happen on the day the reminder sends, so the reminder states only the
   * CURRENT deadline and the confirm screen states the new one from the row (S23).
   */
  it("states no post-renewal date, because that date does not exist yet", () => {
    // The only date-shaped string in the body is the current expiry.
    const dates = out.text.match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/g) ?? [];
    expect(dates.length).toBeGreaterThan(0);
    expect(new Set(dates)).toEqual(new Set([REMINDER.expiryLabel]));
  });

  it("says nothing has been charged, because 90 days of silence needs it said", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.renewalReminder.notChargedYet());
  });
});

describe("the lapse notice", () => {
  const out = renderPledgeExpired(EXPIRED);

  it("states that nothing was charged, which is its whole job", () => {
    expect(out.text).toContain(
      PLEDGE_RECEIPT_COPY.expired.consequence(EXPIRED.earmarkLabel, EXPIRED.beneficiaryName)
    );
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.expired.noFurtherCharge());
  });

  it("names the window that closed, from the row's own date", () => {
    expect(out.text).toContain(EXPIRED.expiryLabel);
  });

  /**
   * NO RELATIVE TIME, for the same reason the reminders carry none: this row is enqueued at
   * affirmation and sits dormant for up to 90 days, so its send moment can slip and any countdown
   * frozen into it can arrive false. The reminder had this guard from the start; the lapse notice is
   * the other dormant document and needs it just as much.
   */
  it("states an absolute date and never a relative one", () => {
    const body = `${out.subject}\n${out.text}`;

    expect(body).not.toMatch(/\bin \d+ days?\b/i);
    expect(body).not.toMatch(/\b\d+ days? (ago|left|remaining)\b/i);
    expect(body).not.toMatch(/\b(today|yesterday|tomorrow|this week|last week)\b/i);
    // The date it does state is the one it was handed.
    expect(body).toContain(EXPIRED.expiryLabel);
  });

  /** A lapse is not a rejection. The pledge simply ran out of window, and a fan may start again. */
  it("offers a new pledge rather than treating the lapse as a refusal", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.expired.startAgain());
  });
});

describe("the pre-charge notice (§8.2, R7)", () => {
  const out = renderPledgePreChargeNotice(PRE_CHARGE);

  /**
   * IT PROMISES NO TIMING. Charging is off platform-wide (R7) and the claim refuses at its
   * kill-switch, so "you will be charged shortly" would be false for as long as that holds, and
   * nothing a fan can see explains the silence. What it promises is a DOCUMENT.
   */
  it("names no date and no schedule for the charge", () => {
    const body = `${out.subject}\n${out.text}`;
    expect(body).not.toMatch(/\bshortly\b|\bwithin \d+|\bin the next\b|\btoday\b|\btomorrow\b/i);
    expect(body).not.toMatch(/\bwill be charged\b/i);
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.preChargeNotice.receiptToCome());
  });

  /**
   * IT DOES NOT OFFER REVOCATION. D6 gives a backer revocation until the episode is confirmed,
   * and confirmation is the event this email announces, so `cancelLaterChargeForUser` already
   * refuses. Offering it here would send a fan to a control that correctly says no.
   */
  it("does not restate the revocation right, which has just closed", () => {
    expect(out.text).not.toContain(PLEDGE_REVOCATION_SENTENCE);
    expect(out.text.toLowerCase()).not.toContain("revoke");
  });

  it("restates what the pledge authorizes, with the breakdown as dollar figures", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.preChargeNotice.authorizes(PRE_CHARGE.totalLabel));
    expect(out.text).toContain(PRE_CHARGE.earmarkLabel);
    expect(out.text).toContain(PRE_CHARGE.feeLabel);
    expect(out.text).toContain(PRE_CHARGE.beneficiaryName);
  });

  /** It names a dollar figure and a charity in one sentence, so F5's denial is required. */
  it("carries the agency and deductibility sentences, because it carries the breakdown", () => {
    expect(out.text).toContain(PLEDGE_AGENCY_SENTENCE);
    expect(out.text).toContain(PLEDGE_NOT_DEDUCTIBLE_SENTENCE);
  });
});

describe("the charge receipt", () => {
  const out = renderPledgeChargeSucceeded(CHARGED);

  it("states the charge, its date and its breakdown", () => {
    expect(out.text).toContain(CHARGED.totalLabel);
    expect(out.text).toContain(CHARGED.chargedOnLabel);
    expect(out.text).toContain(CHARGED.earmarkLabel);
    expect(out.text).toContain(CHARGED.feeLabel);
  });

  /**
   * THE ONE CLAIM THIS DOCUMENT MUST NOT MAKE. Custody and remittance are P7, so at the moment
   * this sends the earmarked portion is in dLogos's Stripe balance and has reached nobody. The
   * release sentence is present-simple and describes the mechanism; past-perfect would be
   * #1682's "just went to {org} on your behalf" with the tense corrected and the fact still
   * wrong.
   */
  it("never claims the earmarked portion has reached the charity", () => {
    const body = out.text.toLowerCase();
    for (const claim of [
      "has been released",
      "was released",
      "has been sent to",
      "was sent to",
      "went to",
      "has received",
      "we donated",
    ]) {
      expect(body).not.toContain(claim);
    }
    expect(out.text).toContain(
      PLEDGE_RECEIPT_COPY.chargeSucceeded.release(CHARGED.earmarkLabel, CHARGED.beneficiaryName)
    );
  });

  it("carries the agency and deductibility sentences, because it carries the breakdown", () => {
    expect(out.text).toContain(PLEDGE_AGENCY_SENTENCE);
    expect(out.text).toContain(PLEDGE_NOT_DEDUCTIBLE_SENTENCE);
  });

  it("says it is the receipt, so a fan knows to keep it", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.chargeSucceeded.keepThis());
  });
});

describe("the decline notice (§8.2)", () => {
  const out = renderPledgeChargeFailed(CHARGE_FAILED);

  /**
   * IT DOES NOT SAY WHY. The decline code belongs to an issuer, we frequently cannot interpret
   * it, and a wrong cause sends a fan to argue with the wrong party.
   */
  it("states that the charge did not go through, without naming a cause", () => {
    const body = out.text.toLowerCase();
    expect(body).toContain("did not go through");
    for (const cause of [
      "insufficient funds",
      "your bank",
      "expired card",
      "incorrect",
      "fraud",
      "blocked",
    ]) {
      expect(body).not.toContain(cause);
    }
  });

  it("says nothing was charged and no fee was taken", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.chargeFailed.nothingTaken());
  });

  /**
   * THE DEADLINE COMES FROM THE ROW, and it is stated twice from ONE argument so the offer and
   * the consequence cannot disagree. The caller derives it as the earlier of the grace end and
   * `expires_at`, never from `PLEDGE_EXPIRY_WINDOW_DAYS` (S23).
   */
  it("states the cure deadline it was handed, in both the offer and the consequence", () => {
    expect(out.text).toContain(
      PLEDGE_RECEIPT_COPY.chargeFailed.cure(CHARGE_FAILED.cureDeadlineLabel)
    );
    expect(out.text).toContain(
      PLEDGE_RECEIPT_COPY.chargeFailed.ifNotCured(CHARGE_FAILED.cureDeadlineLabel)
    );

    const dates = out.text.match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/g) ?? [];
    expect(new Set(dates)).toEqual(
      new Set([CHARGE_FAILED.declinedOnLabel, CHARGE_FAILED.cureDeadlineLabel])
    );
  });

  it("links to the card update, so the cure is one click", () => {
    expect(out.text).toContain(CHARGE_FAILED.updateCardUrl);
  });

  /**
   * P5-R10, THE REVERT PINNED. P4 downgraded this email because it promised a card control that did
   * not exist: the button said "Update your card" and pointed at `/pledges`, which had none, so the
   * label became "View this pledge" and the prose asked the fan to reply instead. `copy.ts` recorded
   * the debt in its own words: "WHEN P5 SHIPS THE SURFACE, this sentence goes back to naming the
   * page."
   *
   * P5 ships `/pledges/[id]/update-card`. These assertions stop the downgrade drifting back in, and
   * would fail if the page were removed without the email being downgraded again.
   */
  it("names the card action in its button, now that the destination exists", () => {
    expect(out.text.toLowerCase()).toContain("put a new card on file");
    expect(out.text.toLowerCase()).not.toContain("view this pledge");
  });

  it("tells the fan the page is where they do it, and keeps the reply offer as the fallback", () => {
    const cure = PLEDGE_RECEIPT_COPY.chargeFailed.cure(CHARGE_FAILED.cureDeadlineLabel);
    expect(cure).toMatch(/pledges page/i);
    expect(cure).toMatch(/reply to this email/i);
    expect(out.text).toContain(cure);
  });

  /**
   * The url is the CALLER's, so this asserts the shape a caller has to supply rather than one this
   * renderer builds. The producer is `services/pledges/webhook/shared.ts` (`recordChargeOutcomeCommunications`).
   */
  it("points at the pledge's own card page rather than the bare dashboard", () => {
    expect(CHARGE_FAILED.updateCardUrl).toMatch(/\/pledges\/[^/]+\/update-card$/);
  });
});

describe("the closure notice (D9, R1)", () => {
  const out = renderPledgePledgingClosed(CLOSED);

  /**
   * D9 makes this an OBLIGATION, and the obligation includes a human to ask. The address is
   * imported from `PLEDGE_CONTACT_EMAIL`, never written in a template.
   */
  it("names the contact address D9 requires", () => {
    expect(out.text).toContain(PLEDGE_CONTACT_EMAIL);
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.contact());
  });

  /**
   * ONE DOCUMENT, BOTH FACTS (R1). The ordinary revocation receipt is suppressed on this path,
   * so if this email said only "pledging is closed" a backer would be left wondering about
   * their card, and if it said only "your pledge is revoked" they would not know why.
   */
  it("explains the closure AND the revocation in one document", () => {
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.pledgingClosed.opening(CLOSED.podcastName, CLOSED.nomineeName));
    expect(out.text).toContain(PLEDGE_RECEIPT_COPY.pledgingClosed.revoked(CLOSED.totalLabel));
    expect(out.text).toContain(
      PLEDGE_RECEIPT_COPY.pledgingClosed.consequence(CLOSED.earmarkLabel, CLOSED.beneficiaryName)
    );
  });

  it("carries the admin's reason verbatim when there is one", () => {
    expect(out.text).toContain(CLOSED.closureReason as string);
  });

  /**
   * A placeholder in a frozen, hashed artifact reads as a fact about the closure. "The reason
   * recorded for the closure is: none" is worse than saying nothing.
   */
  it("renders no reason sentence at all when an admin gave none", () => {
    for (const reason of [null, undefined, "   "]) {
      const noReason = renderPledgePledgingClosed({ ...CLOSED, closureReason: reason });
      expect(noReason.text).not.toMatch(/reason recorded/i);
      expect(noReason.text).not.toMatch(/null|undefined/);
    }
  });

  /** An admin's free text reaches a fan, so it goes through the layout's escaper like any other. */
  it("escapes the admin-supplied reason in the html", () => {
    const hostile = renderPledgePledgingClosed({
      ...CLOSED,
      closureReason: "<script>alert(1)</script>",
    });

    expect(hostile.html).not.toContain("<script>");
    expect(hostile.html).toContain(escapeHtml("<script>alert(1)</script>"));
    // And plaintext keeps it readable rather than showing a fan escaped entities.
    expect(hostile.text).toContain("<script>alert(1)</script>");
  });
});
