import {
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_RECEIPT_COPY,
} from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeEmailTemplate,
  PledgePreChargeNoticeEmailContext,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE PRE-CHARGE NOTICE (§8.2). The condition the pledge named has been met.
 *
 * TWO THINGS IT DELIBERATELY DOES NOT DO, both of which would be easy to add and wrong.
 *
 *  1. IT NAMES NO DATE FOR THE CHARGE and does not say "shortly". Charging is off
 *     platform-wide (R7) and the claim refuses at its kill-switch, so a scheduled-sounding
 *     promise would be false for as long as that stays true, and nothing a fan can see would
 *     explain the silence. What it promises instead is a DOCUMENT: a receipt when the charge is
 *     made. That holds whenever charging is enabled and needs no revision when it is.
 *  2. IT DOES NOT RESTATE THE REVOCATION RIGHT. D6 gives a backer revocation until the episode
 *     is confirmed, and confirmation is the event this email announces, so the right has just
 *     closed. `cancelLaterChargeForUser` already refuses at this point, so offering it here
 *     would send a fan to a control that correctly says no.
 *
 * It carries the breakdown, so F5 applies: a document naming a dollar figure and a charity in
 * one sentence is the document a fan would otherwise read a deduction into.
 */
export const PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_KEY = "pledge-pre-charge-notice";

/** Bump when the SENTENCES change, never for markup. */
export const PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgePreChargeNoticeEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.preChargeNotice;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.podcastName, ctx.nomineeName) },
      { text: copy.authorizes(ctx.totalLabel) },
      { text: copy.breakdown(ctx.earmarkLabel, ctx.feeLabel, ctx.beneficiaryName) },
      { text: copy.receiptToCome() },
    ],
    action: { label: "Review this pledge", url: ctx.managePledgeUrl },
    footerBlocks: [
      { text: PLEDGE_AGENCY_SENTENCE },
      { text: PLEDGE_NOT_DEDUCTIBLE_SENTENCE },
      { text: PLEDGE_RECEIPT_COPY.contact() },
    ],
  };

  const facts: EmailFactRow[] = [
    { label: "Pledged", value: ctx.totalLabel },
    { label: `Earmarked for ${ctx.beneficiaryName}`, value: ctx.earmarkLabel },
    { label: "dLogos platform fee", value: ctx.feeLabel },
  ];

  return { layout, facts };
}

export function renderPledgePreChargeNotice(
  ctx: PledgePreChargeNoticeEmailContext
): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.preChargeNotice.subject(ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgePreChargeNoticeTemplate: PledgeEmailTemplate<PledgePreChargeNoticeEmailContext> =
  {
    templateKey: PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_KEY,
    version: PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_VERSION,
    render: renderPledgePreChargeNotice,
  };
