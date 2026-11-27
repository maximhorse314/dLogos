import type { PledgeContract } from "@/interfaces/pledge";
import { formatDate } from "@/lib/pledging/shared";
import { pledgeActions } from "@/lib/pledges/pledgeActions";
import { PLEDGE_ACTION_LABELS, PLEDGE_DASHBOARD_COPY } from "@/lib/pledges/pledgeSurfaceCopy";
import { resolvePledgeTagKey } from "@/lib/pledges/pledgeStatusTag";

/** D4: the pledge's OWN beneficiary snapshot, never the nomination's current assignment. */
export function beneficiaryLabel(pledge: { recipient_organization_name?: string | null }): string {
  return pledge.recipient_organization_name ?? "No beneficiary was set for this nomination";
}

/** Under conditional-only (D1) a "Send now" line is structurally $0; only legacy rows carry one. */
export function hasSendNowPortion(pledge: { send_now_amount_cents: number }): boolean {
  return pledge.send_now_amount_cents > 0;
}

/** Money moved → a receipt; otherwise a confirmation of what was authorized. */
export function isChargedPledge(pledge: { status: string; conditional_status: string; send_now_amount_cents: number }): boolean {
  const key = resolvePledgeTagKey(pledge);
  return key === "charged" || key === "refunded";
}

/** One-line disbursement summary for the pledge card. */
export function getDisbursementSummary(pledge: {
  recipient_organization_name?: string | null;
  send_now_disbursed_at?: string | null;
  send_later_disbursed_at?: string | null;
}): string | null {
  const org = pledge.recipient_organization_name ?? "the beneficiary";
  const parts: string[] = [];
  if (pledge.send_now_disbursed_at) parts.push(`Send-now directed to ${org} on ${formatDate(pledge.send_now_disbursed_at)}`);
  if (pledge.send_later_disbursed_at) parts.push(`Send-later directed to ${org} on ${formatDate(pledge.send_later_disbursed_at)}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export type PledgeMoreOffer =
  | { control: "redraft" | "new"; label: string; explanation: string }
  | { control: "none"; explanation: string | null };

/** What the control offers, from `can_pledge_more`'s three cases (P5-R3, P5-R8). */
export function pledgeMoreOffer(pledge: PledgeContract): PledgeMoreOffer {
  const actions = pledgeActions(pledge);
  if (!actions.can_pledge_more) {
    return { control: "none", explanation: actions.can_cancel_later ? PLEDGE_DASHBOARD_COPY.revokeThenNew() : null };
  }
  if (pledge.status === "pending") {
    return { control: "redraft", label: PLEDGE_ACTION_LABELS.changePledge, explanation: PLEDGE_DASHBOARD_COPY.redraftOffer() };
  }
  return { control: "new", label: PLEDGE_ACTION_LABELS.startNewPledge, explanation: PLEDGE_DASHBOARD_COPY.newPledgeOffer() };
}
