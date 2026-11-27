import { PLEDGE_RECEIPT_COPY } from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeEmailTemplate,
  PledgeRevokedEmailContext,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE REVOCATION CONFIRMATION (D6).
 *
 * Revocation is the one promise `/terms` §6.4, `/privacy` §5.3 and the hashed consent
 * sentence all make, so the document confirming it has to close every question a fan could
 * still have. Three, specifically, and all three are answered explicitly rather than left
 * to inference:
 *
 *  - Was anything charged? No, and no fee either. Saying only "nothing was charged" leaves
 *    a reader wondering whether the platform kept its cut anyway.
 *  - What about the charity? The earmark will not be released. Named, because the consent
 *    named it.
 *  - Is my card still on file? The copy deliberately does NOT claim the card was removed.
 *    `cancelLaterChargeForUser` ends the authorization for THIS pledge; it does not detach
 *    a payment method from the Stripe customer, and a receipt asserting otherwise would be
 *    a false statement about the fan's stored card. It states the true, narrower fact: no
 *    charge can be made for this pledge.
 *
 * No breakdown table here, unlike the affirmation: a fee that was never taken does not
 * belong in a column headed with money figures, where it would read as a deduction.
 */
export const PLEDGE_REVOKED_TEMPLATE_KEY = "pledge-revoked";

export const PLEDGE_REVOKED_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgeRevokedEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.revoked;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.totalLabel, ctx.podcastName, ctx.revokedOnLabel) },
      { text: copy.consequence(ctx.earmarkLabel, ctx.beneficiaryName) },
      { text: copy.noFurtherCharge() },
      { text: copy.startAgain() },
    ],
    action: { label: "See your pledges", url: ctx.managePledgeUrl },
    footerBlocks: [{ text: PLEDGE_RECEIPT_COPY.contact() }],
  };

  const facts: EmailFactRow[] = [
    { label: "Pledge", value: ctx.totalLabel },
    { label: "Charged", value: "Nothing" },
    { label: "Revoked on", value: ctx.revokedOnLabel },
  ];

  return { layout, facts };
}

export function renderPledgeRevoked(ctx: PledgeRevokedEmailContext): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.revoked.subject(ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgeRevokedTemplate: PledgeEmailTemplate<PledgeRevokedEmailContext> = {
  templateKey: PLEDGE_REVOKED_TEMPLATE_KEY,
  version: PLEDGE_REVOKED_TEMPLATE_VERSION,
  render: renderPledgeRevoked,
};
