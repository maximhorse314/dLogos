import { PLEDGE_RECEIPT_COPY } from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeExpiredEmailContext,
  PledgeEmailTemplate,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE LAPSE NOTICE (D6's expiry as a lapse).
 *
 * Its whole job is one fact: nothing was charged. A backer saved a card up to 90 days earlier
 * against a condition that never happened, and without this email the silence is
 * indistinguishable from a charge they have not noticed yet. PR #1682 re-typed its expiry body
 * in PL/pgSQL for this reason and then had two versions of it; here the sentences come from
 * `copy.ts` and the row stores what was sent.
 *
 * It is enqueued at affirmation as a DORMANT row dated at `expires_at`, so it obeys the same
 * pledge-intrinsic-facts constraint the reminders do, and `cancel_pending_pledge_reminders`
 * retires it if the pledge ends any other way (revoked, renewed, charged). A lapse notice
 * arriving for a pledge that was charged would be the worst failure in this family, which is
 * why the cancellation has one implementation and three callers rather than three.
 */
export const PLEDGE_EXPIRED_TEMPLATE_KEY = "pledge-expired";

/** Bump when the SENTENCES change, never for markup. */
export const PLEDGE_EXPIRED_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgeExpiredEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.expired;

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.totalLabel, ctx.podcastName, ctx.expiryLabel) },
      { text: copy.consequence(ctx.earmarkLabel, ctx.beneficiaryName) },
      { text: copy.noFurtherCharge() },
      { text: copy.startAgain() },
    ],
    action: { label: "See your pledges", url: ctx.managePledgeUrl },
    footerBlocks: [{ text: PLEDGE_RECEIPT_COPY.contact() }],
  };

  const facts: EmailFactRow[] = [
    { label: "Pledged", value: ctx.totalLabel },
    { label: "Charged", value: "Nothing" },
    { label: "Window closed", value: ctx.expiryLabel },
  ];

  return { layout, facts };
}

export function renderPledgeExpired(ctx: PledgeExpiredEmailContext): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.expired.subject(ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgeExpiredTemplate: PledgeEmailTemplate<PledgeExpiredEmailContext> = {
  templateKey: PLEDGE_EXPIRED_TEMPLATE_KEY,
  version: PLEDGE_EXPIRED_TEMPLATE_VERSION,
  render: renderPledgeExpired,
};
