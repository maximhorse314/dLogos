import { PLEDGE_RECEIPT_COPY } from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeChargeFailedEmailContext,
  PledgeEmailTemplate,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE DECLINE NOTICE (§8.2's grace period).
 *
 * THREE RULES, and each one is a thing this document could plausibly have said and must not.
 *
 *  1. IT DOES NOT SAY WHY. The decline code belongs to an issuer, we frequently cannot
 *     interpret it, and a wrong cause sends a fan to argue with the wrong party. "The charge did
 *     not go through" is the strongest claim the data supports.
 *  2. IT DOES NOT COMPUTE ITS OWN DEADLINE. The curable window is the EARLIER of the grace end
 *     and `expires_at`, because a grace period cannot outlive the authorization it is trying to
 *     use: the consent authorizes a charge "on or before {expiry}", so seven days of grace on a
 *     pledge with two days left would promise five days nobody agreed to. The caller derives it
 *     from the ROW and hands it over pre-formatted, which is also S23 (a renewed pledge makes
 *     `PLEDGE_EXPIRY_WINDOW_DAYS` a lie, and this phase creates renewed pledges).
 *  3. IT STATES THE SAME DEADLINE TWICE, once as the offer and once as the consequence. That is
 *     not redundancy: a fan who reads only the second sentence still learns the date, and the
 *     two sentences take the same argument so they cannot disagree.
 */
export const PLEDGE_CHARGE_FAILED_TEMPLATE_KEY = "pledge-charge-failed";

/** Bump when the SENTENCES change, never for markup. */
export const PLEDGE_CHARGE_FAILED_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgeChargeFailedEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.chargeFailed;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.totalLabel, ctx.podcastName, ctx.declinedOnLabel) },
      { text: copy.nothingTaken() },
      { text: copy.cure(ctx.cureDeadlineLabel) },
      { text: copy.ifNotCured(ctx.cureDeadlineLabel) },
    ],
    /**
     * I10, REPAID (P5-R10). THE RULE IS UNCHANGED — the label matches what the destination can do —
     * and what changed is the destination. It said "Update your card" while pointing at `/pledges`,
     * which had no card control, so P4 relabelled it "View this pledge" rather than let a button
     * promise a page that did not exist. P5 ships `/pledges/[id]/update-card`: a Stripe SetupIntent
     * form that writes no new consent and charges nothing. So the label names the action again.
     *
     * The url still comes from the CALLER, so this renderer cannot invent a destination.
     */
    action: { label: "Put a new card on file", url: ctx.updateCardUrl },
    footerBlocks: [{ text: PLEDGE_RECEIPT_COPY.contact() }],
  };

  const facts: EmailFactRow[] = [
    { label: "Pledged", value: ctx.totalLabel },
    { label: "Charged", value: "Nothing" },
    // This row said "Update your card by" throughout, which was true of the prose and false of the
    // button beside it while no such page existed. All three name the same act now.
    { label: "Update your card by", value: ctx.cureDeadlineLabel },
  ];

  return { layout, facts };
}

export function renderPledgeChargeFailed(
  ctx: PledgeChargeFailedEmailContext
): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.chargeFailed.subject(ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgeChargeFailedTemplate: PledgeEmailTemplate<PledgeChargeFailedEmailContext> = {
  templateKey: PLEDGE_CHARGE_FAILED_TEMPLATE_KEY,
  version: PLEDGE_CHARGE_FAILED_TEMPLATE_VERSION,
  render: renderPledgeChargeFailed,
};
