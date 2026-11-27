import type { PledgeCommunicationKind } from "@/interfaces/pledge";
import {
  PLEDGE_AFFIRMED_TEMPLATE_KEY,
  pledgeAffirmedTemplate,
} from "@/lib/pledging/emails/renderPledgeAffirmed";
import {
  PLEDGE_CHARGE_FAILED_TEMPLATE_KEY,
  pledgeChargeFailedTemplate,
} from "@/lib/pledging/emails/renderPledgeChargeFailed";
import {
  PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_KEY,
  pledgeChargeSucceededTemplate,
} from "@/lib/pledging/emails/renderPledgeChargeSucceeded";
import {
  PLEDGE_EXPIRED_TEMPLATE_KEY,
  pledgeExpiredTemplate,
} from "@/lib/pledging/emails/renderPledgeExpired";
import {
  PLEDGE_PLEDGING_CLOSED_TEMPLATE_KEY,
  pledgePledgingClosedTemplate,
} from "@/lib/pledging/emails/renderPledgePledgingClosed";
import {
  PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_KEY,
  pledgePreChargeNoticeTemplate,
} from "@/lib/pledging/emails/renderPledgePreChargeNotice";
import {
  PLEDGE_RENEWAL_REMINDER_TEMPLATE_KEY,
  pledgeRenewalReminderTemplate,
} from "@/lib/pledging/emails/renderPledgeRenewalReminder";
import {
  PLEDGE_REVOKED_TEMPLATE_KEY,
  pledgeRevokedTemplate,
} from "@/lib/pledging/emails/renderPledgeRevoked";
import type {
  PledgeAffirmedEmailContext,
  PledgeChargeFailedEmailContext,
  PledgeChargeSucceededEmailContext,
  PledgeEmailTemplate,
  PledgeExpiredEmailContext,
  PledgePledgingClosedEmailContext,
  PledgePreChargeNoticeEmailContext,
  PledgeRenewalReminderEmailContext,
  PledgeRevokedEmailContext,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";

export { escapeHtml } from "@/lib/pledging/emails/escape";
export type {
  PledgeAffirmedEmailContext,
  PledgeChargeFailedEmailContext,
  PledgeChargeSucceededEmailContext,
  PledgeEmailTemplate,
  PledgeExpiredEmailContext,
  PledgePledgingClosedEmailContext,
  PledgePreChargeNoticeEmailContext,
  PledgeRenewalReminderEmailContext,
  PledgeRevokedEmailContext,
  RenderedPledgeEmail,
} from "@/lib/pledging/emails/types";
export { renderPledgeAffirmed } from "@/lib/pledging/emails/renderPledgeAffirmed";
export { renderPledgeChargeFailed } from "@/lib/pledging/emails/renderPledgeChargeFailed";
export { renderPledgeChargeSucceeded } from "@/lib/pledging/emails/renderPledgeChargeSucceeded";
export { renderPledgeExpired } from "@/lib/pledging/emails/renderPledgeExpired";
export { renderPledgePledgingClosed } from "@/lib/pledging/emails/renderPledgePledgingClosed";
export { renderPledgePreChargeNotice } from "@/lib/pledging/emails/renderPledgePreChargeNotice";
export { renderPledgeRenewalReminder } from "@/lib/pledging/emails/renderPledgeRenewalReminder";
export { renderPledgeRevoked } from "@/lib/pledging/emails/renderPledgeRevoked";

/**
 * The template registry, keyed by `template_key`.
 *
 * `kind` and `template_key` are SEPARATE columns and this file is where the distinction
 * earns its keep. `kind` is what happened to the pledge; `template_key` is which document
 * was produced about it. They map one-to-one today, and the two spellings differ
 * deliberately (`pledge_affirmed` vs `pledge-affirmed`) so nobody reads them as
 * interchangeable and inlines one where the other belongs.
 *
 * P4 fills in the six kinds P3 declared. The mapping absorbed the growth without changing
 * shape, which is what it was for: note that ONE template serves all three renewal reminders,
 * because the offset decides when a row sends and not what it says.
 */
export const PLEDGE_EMAIL_TEMPLATES = {
  [PLEDGE_AFFIRMED_TEMPLATE_KEY]: pledgeAffirmedTemplate,
  [PLEDGE_REVOKED_TEMPLATE_KEY]: pledgeRevokedTemplate,
  [PLEDGE_RENEWAL_REMINDER_TEMPLATE_KEY]: pledgeRenewalReminderTemplate,
  [PLEDGE_EXPIRED_TEMPLATE_KEY]: pledgeExpiredTemplate,
  [PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_KEY]: pledgePreChargeNoticeTemplate,
  [PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_KEY]: pledgeChargeSucceededTemplate,
  [PLEDGE_CHARGE_FAILED_TEMPLATE_KEY]: pledgeChargeFailedTemplate,
  [PLEDGE_PLEDGING_CLOSED_TEMPLATE_KEY]: pledgePledgingClosedTemplate,
} as const satisfies Record<string, PledgeEmailTemplate<never>>;

export type PledgeEmailTemplateKey = keyof typeof PLEDGE_EMAIL_TEMPLATES;

/**
 * Which document each kind produces.
 *
 * NO LONGER PARTIAL. P3 kept it partial on purpose: a kind with no entry cannot be rendered,
 * so `renderPledgeCommunication` refused it and no row of a declared-but-unbuilt kind could
 * exist. That was the mechanism that made declaring six kinds in the database CHECK inert, and
 * P4 is the phase that lights them up, so the record is now total over
 * `PledgeCommunicationKind` and the compiler enforces that: a kind added to the union without
 * a template is a type error here rather than a runtime throw at the enqueue.
 */
export const TEMPLATE_KEY_BY_KIND: Record<PledgeCommunicationKind, PledgeEmailTemplateKey> = {
  pledge_affirmed: PLEDGE_AFFIRMED_TEMPLATE_KEY,
  pledge_revoked: PLEDGE_REVOKED_TEMPLATE_KEY,
  pledge_renewal_reminder: PLEDGE_RENEWAL_REMINDER_TEMPLATE_KEY,
  pledge_expired: PLEDGE_EXPIRED_TEMPLATE_KEY,
  pledge_pre_charge_notice: PLEDGE_PRE_CHARGE_NOTICE_TEMPLATE_KEY,
  pledge_charge_succeeded: PLEDGE_CHARGE_SUCCEEDED_TEMPLATE_KEY,
  pledge_charge_failed: PLEDGE_CHARGE_FAILED_TEMPLATE_KEY,
  pledge_pledging_closed: PLEDGE_PLEDGING_CLOSED_TEMPLATE_KEY,
};

/** Every kind that can be produced. Now the whole declared set. */
export const RENDERABLE_PLEDGE_COMMUNICATION_KINDS = Object.keys(
  TEMPLATE_KEY_BY_KIND
) as PledgeCommunicationKind[];

/**
 * Discriminated by kind, so a caller cannot hand affirmation facts to the revocation template
 * or a charge receipt's `chargedOnLabel` to a lapse notice.
 *
 * The discrimination is load-bearing rather than tidy: every context in this union is a bag of
 * pre-formatted strings, so without the tag a `PledgeExpiredEmailContext` would be structurally
 * assignable wherever a reminder is expected and the two documents state different facts about
 * the same date.
 */
export type PledgeCommunicationRenderInput =
  | { kind: "pledge_affirmed"; ctx: PledgeAffirmedEmailContext }
  | { kind: "pledge_revoked"; ctx: PledgeRevokedEmailContext }
  | { kind: "pledge_renewal_reminder"; ctx: PledgeRenewalReminderEmailContext }
  | { kind: "pledge_expired"; ctx: PledgeExpiredEmailContext }
  | { kind: "pledge_pre_charge_notice"; ctx: PledgePreChargeNoticeEmailContext }
  | { kind: "pledge_charge_succeeded"; ctx: PledgeChargeSucceededEmailContext }
  | { kind: "pledge_charge_failed"; ctx: PledgeChargeFailedEmailContext }
  | { kind: "pledge_pledging_closed"; ctx: PledgePledgingClosedEmailContext };

export interface RenderedPledgeCommunication extends RenderedPledgeEmail {
  templateKey: string;
  templateVersion: string;
}

/**
 * Render one communication.
 *
 * The dispatch is a `switch` with a `never` default rather than a lookup through
 * `PLEDGE_EMAIL_TEMPLATES`, and the reason is type safety rather than style: the registry's
 * value type is `PledgeEmailTemplate<never>`, so calling `template.render(ctx)` off it would
 * accept any context for any kind and the discriminated union above would buy nothing. Each
 * branch below narrows the context to the template that takes it.
 *
 * Throws rather than returning a placeholder for an unknown kind. A money email that silently
 * degraded to a generic body would produce a stored, immutable, hashed artifact saying
 * something nobody wrote, which is worse in every direction than a failed enqueue the caller
 * surfaces.
 */
export function renderPledgeCommunication(
  input: PledgeCommunicationRenderInput
): RenderedPledgeCommunication {
  const templateKey = TEMPLATE_KEY_BY_KIND[input.kind];
  if (!templateKey) {
    throw new Error(`No pledge email template is registered for kind "${input.kind}"`);
  }

  const template = PLEDGE_EMAIL_TEMPLATES[templateKey];

  const rendered = ((): RenderedPledgeEmail => {
    switch (input.kind) {
      case "pledge_affirmed":
        return pledgeAffirmedTemplate.render(input.ctx);
      case "pledge_revoked":
        return pledgeRevokedTemplate.render(input.ctx);
      case "pledge_renewal_reminder":
        return pledgeRenewalReminderTemplate.render(input.ctx);
      case "pledge_expired":
        return pledgeExpiredTemplate.render(input.ctx);
      case "pledge_pre_charge_notice":
        return pledgePreChargeNoticeTemplate.render(input.ctx);
      case "pledge_charge_succeeded":
        return pledgeChargeSucceededTemplate.render(input.ctx);
      case "pledge_charge_failed":
        return pledgeChargeFailedTemplate.render(input.ctx);
      case "pledge_pledging_closed":
        return pledgePledgingClosedTemplate.render(input.ctx);
      default: {
        const exhaustive: never = input;
        throw new Error(
          `No pledge email renderer for kind "${String((exhaustive as { kind?: string }).kind)}"`
        );
      }
    }
  })();

  return {
    ...rendered,
    templateKey: template.templateKey,
    templateVersion: template.version,
  };
}
