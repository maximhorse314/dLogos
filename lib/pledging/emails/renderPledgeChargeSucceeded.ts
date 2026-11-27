import {
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_RECEIPT_COPY,
} from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeChargeSucceededEmailContext,
  PledgeEmailTemplate,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE CHARGE RECEIPT. The one document in this family where money has moved, which is exactly
 * why the line it must not cross is a different one from the other five.
 *
 * The others are guarded against claiming a charge happened. This one asserts that, truthfully.
 * What it must NOT assert is that the earmarked portion has REACHED the charity: custody and
 * remittance are P7, so at the moment this sends the money is in dLogos's Stripe balance and
 * nowhere else. So the release sentence is PRESENT-SIMPLE and describes the mechanism
 * ("dLogos releases the earmarked portion to X and acts as your agent"), which is the same
 * wording `HOW_PLEDGING_WORKS` used when the fan first read it. Past-perfect would be the
 * #1682 failure ("just went to {org} on your behalf", in a template that fired before any
 * transfer existed) with the tenses corrected and the fact still wrong.
 *
 * It carries the breakdown and names a charity, so F5's denial is required (D7 + F5).
 */
export const PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_KEY = "pledge-charge-succeeded";

/** Bump when the SENTENCES change, never for markup. */
export const PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgeChargeSucceededEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.chargeSucceeded;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.totalLabel, ctx.podcastName, ctx.chargedOnLabel) },
      { text: copy.breakdown(ctx.earmarkLabel, ctx.feeLabel, ctx.beneficiaryName) },
      { text: copy.release(ctx.earmarkLabel, ctx.beneficiaryName) },
      { text: copy.keepThis() },
    ],
    action: { label: "See this pledge", url: ctx.managePledgeUrl },
    footerBlocks: [
      { text: PLEDGE_AGENCY_SENTENCE },
      { text: PLEDGE_NOT_DEDUCTIBLE_SENTENCE },
      { text: PLEDGE_RECEIPT_COPY.contact() },
    ],
  };

  // The part a fan checks against a card statement, which is the whole reason these rows are
  // separate from the paragraphs.
  const facts: EmailFactRow[] = [
    { label: "Charged", value: ctx.totalLabel },
    { label: "Charged on", value: ctx.chargedOnLabel },
    { label: `Earmarked for ${ctx.beneficiaryName}`, value: ctx.earmarkLabel },
    { label: "dLogos platform fee", value: ctx.feeLabel },
  ];

  return { layout, facts };
}

export function renderPledgeChargeSucceeded(
  ctx: PledgeChargeSucceededEmailContext
): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.chargeSucceeded.subject(ctx.totalLabel, ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgeChargeSucceededTemplate: PledgeEmailTemplate<PledgeChargeSucceededEmailContext> =
  {
    templateKey: PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_KEY,
    version: PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_VERSION,
    render: renderPledgeChargeSucceeded,
  };
