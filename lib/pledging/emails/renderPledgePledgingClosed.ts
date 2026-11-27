import { PLEDGE_RECEIPT_COPY } from "@/lib/pledging/copy";
import type { EmailFactRow, EmailLayoutInput } from "@/lib/pledging/emails/layout";
import { renderEmailHtml, renderEmailText } from "@/lib/pledging/emails/layout";
import type {
  PledgeEmailTemplate,
  PledgePledgingClosedEmailContext,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

/**
 * THE CLOSURE NOTICE (D9's mandatory email, R1's revoke-all).
 *
 * D9 makes this the one email in pledging that is an OBLIGATION rather than a courtesy: an
 * admin closing pledging for a nomination must tell every backer, and must give them a human to
 * ask. `PLEDGE_CONTACT_EMAIL` is imported through `contact()`, never written here, because F5
 * established that the address is a constant and this is the document that makes it reachable
 * by obligation.
 *
 * IT SAYS BOTH THINGS IN ONE DOCUMENT. R1 revokes every open pledge on a closed nomination, so
 * a backer needs the closure and the revocation together: two emails about one event reads as a
 * mistake, and either half alone leaves the other question open ("is pledging closed, and what
 * happened to my card?"). This is why the ordinary `pledge_revoked` receipt is suppressed on
 * the closure path — a suppression that has to be enforced by the caller, and is.
 *
 * THE REASON IS ADMIN-SUPPLIED FREE TEXT that reaches a fan verbatim, escaped by the layout
 * like every other interpolation. When there is none, no sentence about a reason is rendered at
 * all: "The reason recorded for the closure is: none" is worse than silence, and a placeholder
 * in a frozen, hashed artifact reads as a fact about the closure.
 */
export const PLEDGE_PLEDGING_CLOSED_TEMPLATE_KEY = "pledge-pledging-closed";

/** Bump when the SENTENCES change, never for markup. */
export const PLEDGE_PLEDGING_CLOSED_TEMPLATE_VERSION = "1.0";

function buildLayout(ctx: PledgePledgingClosedEmailContext): {
  layout: EmailLayoutInput;
  facts: EmailFactRow[];
} {
  const copy = PLEDGE_RECEIPT_COPY.pledgingClosed;
  const reason = ctx.closureReason?.trim();

  const layout: EmailLayoutInput = {
    headline: copy.headline(),
    recipientName: ctx.recipientName,
    blocks: [
      { text: copy.opening(ctx.podcastName, ctx.nomineeName) },
      // Omitted entirely rather than rendered as a placeholder.
      ...(reason ? [{ text: copy.reason(reason) }] : []),
      { text: copy.revoked(ctx.totalLabel) },
      { text: copy.consequence(ctx.earmarkLabel, ctx.beneficiaryName) },
      { text: copy.noFurtherCharge() },
    ],
    action: { label: "See your pledges", url: ctx.managePledgeUrl },
    footerBlocks: [{ text: PLEDGE_RECEIPT_COPY.contact() }],
  };

  const facts: EmailFactRow[] = [
    { label: "Pledged", value: ctx.totalLabel },
    { label: "Charged", value: "Nothing" },
  ];

  return { layout, facts };
}

export function renderPledgePledgingClosed(
  ctx: PledgePledgingClosedEmailContext
): RenderedPledgeEmail {
  const { layout, facts } = buildLayout(ctx);

  return {
    subject: PLEDGE_RECEIPT_COPY.pledgingClosed.subject(ctx.podcastName),
    html: renderEmailHtml(layout, facts),
    text: renderEmailText(layout, facts),
  };
}

export const pledgePledgingClosedTemplate: PledgeEmailTemplate<PledgePledgingClosedEmailContext> =
  {
    templateKey: PLEDGE_PLEDGING_CLOSED_TEMPLATE_KEY,
    version: PLEDGE_PLEDGING_CLOSED_TEMPLATE_VERSION,
    render: renderPledgePledgingClosed,
  };
