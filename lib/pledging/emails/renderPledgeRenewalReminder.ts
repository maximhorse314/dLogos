import { PLEDGE_CONSENT_CLAUSES, PLEDGE_RECEIPT_COPY } from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeEmailTemplate,
  PledgeRenewalReminderEmailContext,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE RENEWAL REMINDER (§6). One template for all three offsets, and no relative time in it.
 *
 * These rows are enqueued at affirmation with a future `next_attempt_at` and sit dormant until
 * their moment, so the content is frozen up to 90 days before a fan reads it. Two consequences
 * shape this document:
 *
 *  1. NO COUNTDOWN. The row's send moment can slip (a retry backs off, the drainer can be
 *     paused), so "closes in 2 days" can arrive late and be false in the direction that costs a
 *     backer their window. The absolute date cannot drift, so the date is all these sentences
 *     state, and the three reminders are therefore the same document sent three times.
 *  2. NO AGGREGATES. Only facts the consent froze (amount, earmark, beneficiary, deadline) are
 *     safe to state 90 days early. The pot total and the backer count are not, and the enqueue
 *     refuses a context carrying them.
 *
 * R3's rule, which is why this is the shortest of the six: it says NOTHING about the card
 * having stopped working. No pre-flight check on a saved card exists, so implying a failure
 * would be a claim nobody has checked. Renewal is offered as an ordinary action.
 *
 * The renewal clause is restated VERBATIM from the consent (`PLEDGE_CONSENT_CLAUSES.renewal`),
 * because it is what bounds the offer this email is making: one renewal, and never past 180
 * days from the first confirmation. Paraphrasing the ceiling would put two versions of a
 * commitment in front of the same reader.
 */
export const PLEDGE_RENEWAL_REMINDER_TEMPLATE_KEY = "pledge-renewal-reminder";

/** Bump when the SENTENCES change, never for markup. See `PledgeEmailTemplate.version`. */
export const PLEDGE_RENEWAL_REMINDER_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgeRenewalReminderEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.renewalReminder;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.totalLabel, ctx.podcastName, ctx.expiryLabel) },
      { text: copy.notChargedYet() },
      { text: copy.ifNotPublished(ctx.expiryLabel) },
      { text: copy.renewOffer() },
      { text: copy.revokeOffer() },
    ],
    action: { label: "Review this pledge", url: ctx.managePledgeUrl },
    footerBlocks: [
      // The ceiling on the offer above, in the affirmed words.
      { text: PLEDGE_CONSENT_CLAUSES.renewal() },
      { text: PLEDGE_RECEIPT_COPY.contact() },
    ],
  };

  const facts: EmailFactRow[] = [
    { label: "Pledged", value: ctx.totalLabel },
    { label: `Earmarked for ${ctx.beneficiaryName}`, value: ctx.earmarkLabel },
    { label: "Open until", value: ctx.expiryLabel },
  ];

  return { layout, facts };
}

export function renderPledgeRenewalReminder(
  ctx: PledgeRenewalReminderEmailContext
): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.renewalReminder.subject(ctx.podcastName, ctx.expiryLabel),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgeRenewalReminderTemplate: PledgeEmailTemplate<PledgeRenewalReminderEmailContext> =
  {
    templateKey: PLEDGE_RENEWAL_REMINDER_TEMPLATE_KEY,
    version: PLEDGE_RENEWAL_REMINDER_TEMPLATE_VERSION,
    render: renderPledgeRenewalReminder,
  };
