/**
 * THE TERMS A FAN READS BEFORE THE ONE PRESS (2026-10-07, D6).
 *
 * The one-screen pledge has no intent before "Pledge $X", so the server's consent
 * sentence cannot be on screen yet. What is on screen instead is the same clause
 * strings the server hashes, composed from `PLEDGE_CONSENT_CLAUSES` with the same fee
 * math, in the same order, with ONE difference: the charge clause states the window
 * ("within 90 days of your pledge") rather than a date, because the date is the row's
 * and the client does not guess it (S23). These tests pin both halves: every other line
 * is byte-identical to the hashed preimage, and no line carries a date.
 */
import { pledgeTermsPreview } from "../pledgeLogic";
import { buildPledgeConsentText, computePledgeEarmarkCents, estimatePledgeFeeCents } from "@/lib/pledging/shared";
import { PLEDGE_CHARGE_CONDITION_SHORT } from "@/lib/pledging/copy";

const amountCents = 2_500;
const feeCents = estimatePledgeFeeCents(amountCents);
const earmarkCents = computePledgeEarmarkCents(amountCents, feeCents);

function hashed(isPublic: boolean) {
  return buildPledgeConsentText({
    totalAmountCents: amountCents,
    earmarkCents,
    feeCents,
    beneficiaryName: "Girls Who Code",
    beneficiaryEin: "45-1234567",
    beneficiaryAssignmentId: "assign-1",
    expiresAt: "2026-12-31T12:00:00.000Z",
    isPublic,
  }).split("\n");
}

function previewLines(isPublic: boolean) {
  const preview = pledgeTermsPreview({
    amountCents,
    beneficiaryName: "Girls Who Code",
    beneficiaryEin: "45-1234567",
    isPublic,
  });
  return [preview.lead, ...preview.groups.flatMap((group) => ["", group.heading, ...group.lines.map((line) => `- ${line}`)])];
}

it.each([true, false])("matches the hashed consent line for line except the charge date (public=%s)", (isPublic) => {
  const expected = hashed(isPublic);
  const actual = previewLines(isPublic);
  expect(actual).toHaveLength(expected.length);
  actual.forEach((line, index) => {
    if (expected[index].startsWith("- Your card is charged one time")) {
      expect(line).toBe(`- ${PLEDGE_CHARGE_CONDITION_SHORT}`);
    } else {
      expect(line).toBe(expected[index]);
    }
  });
});

it("states no date anywhere", () => {
  const text = previewLines(true).join("\n");
  expect(text).not.toMatch(/\b(19|20)\d{2}\b/);
  expect(text).not.toMatch(/January|February|March|April|May|June|July|August|September|October|November|December/);
});

it("omits an unknown EIN rather than printing a placeholder", () => {
  const preview = pledgeTermsPreview({ amountCents, beneficiaryName: "Girls Who Code", beneficiaryEin: null, isPublic: true });
  expect(preview.groups[0].lines.join(" ")).not.toMatch(/EIN/);
});
