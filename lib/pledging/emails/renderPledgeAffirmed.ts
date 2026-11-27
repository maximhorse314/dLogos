import {
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_RECEIPT_COPY,
  PLEDGE_REVOCATION_SENTENCE,
} from "@/lib/pledging/copy";
import type {
  EmailFactRow,
  EmailLayoutInput,
} from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeAffirmedEmailContext,
  PledgeEmailTemplate,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE AFFIRMATION RECEIPT (D10's immutable record, R1's breakdown).
 *
 * What this document must not do is the thing worth guarding: at P3 charging is dark, so
 * every sentence about money is in the FUTURE CONDITIONAL. It states what is earmarked,
 * for whom, and under what condition a charge would happen. It never says money went
 * anywhere. PR #1682's equivalent said "just went to {org} on your behalf" in a template
 * that also fired before any transfer existed.
 *
 * Four sentences are taken from the consent by REFERENCE, not paraphrased:
 * `PLEDGE_CONSENT_CLAUSES.charge`, `PLEDGE_REVOCATION_SENTENCE`, `PLEDGE_AGENCY_SENTENCE`
 * and `PLEDGE_NOT_DEDUCTIBLE_SENTENCE`. The receipt is evidence of an agreement, so the
 * clauses it restates are the affirmed strings themselves. A paraphrase would put two
 * descriptions of one obligation in front of the same reader.
 *
 * The deductibility denial is here BECAUSE the breakdown is here (D7 + F5): a document
 * naming a dollar figure and a charity in one sentence is exactly the document a fan would
 * otherwise read a deduction into.
 */
export const PLEDGE_AFFIRMED_TEMPLATE_KEY = "pledge-affirmed";

/**
 * Bump when the SENTENCES change, not when the markup does. The version exists so a future
 * edit is distinguishable from what a fan actually received; tying it to CSS would make it
 * mean nothing.
 */
export const PLEDGE_AFFIRMED_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgeAffirmedEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.affirmed;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.totalLabel, ctx.podcastName, ctx.nomineeName) },
      { text: copy.breakdown(ctx.earmarkLabel, ctx.feeLabel, ctx.beneficiaryName) },
      { text: copy.notChargedYet() },
      // The operative clause, verbatim from the consent the fan just affirmed. The date is
      // already formatted by `formatConsentDate` upstream (R7), so this cannot disagree
      // with the hashed artifact.
      { text: PLEDGE_CONSENT_CLAUSES.charge(ctx.expiryLabel) },
      { text: PLEDGE_REVOCATION_SENTENCE },
    ],
    action: { label: "Review this pledge", url: ctx.managePledgeUrl },
    footerBlocks: [
      { text: PLEDGE_AGENCY_SENTENCE },
      { text: PLEDGE_NOT_DEDUCTIBLE_SENTENCE },
      { text: copy.manage() },
      { text: PLEDGE_RECEIPT_COPY.contact() },
    ],
  };

  // On their own lines because this is the part a fan checks against a statement later.
  const facts: EmailFactRow[] = [
    { label: "Pledged", value: ctx.totalLabel },
    { label: `Earmarked for ${ctx.beneficiaryName}`, value: ctx.earmarkLabel },
    { label: "dLogos platform fee", value: ctx.feeLabel },
    { label: "Charged only if published by", value: ctx.expiryLabel },
  ];

  return { layout, facts };
}

export function renderPledgeAffirmed(ctx: PledgeAffirmedEmailContext): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.affirmed.subject(ctx.totalLabel, ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgeAffirmedTemplate: PledgeEmailTemplate<PledgeAffirmedEmailContext> = {
  templateKey: PLEDGE_AFFIRMED_TEMPLATE_KEY,
  version: PLEDGE_AFFIRMED_TEMPLATE_VERSION,
  render: renderPledgeAffirmed,
};
