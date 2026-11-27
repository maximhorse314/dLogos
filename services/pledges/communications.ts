import { and, eq, gt, inArray } from "drizzle-orm";
import { podcastPledgeCommunications as comms, podcastPledges, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { renderPledgeCommunication } from "@/lib/pledging/emails";
import type { PledgeExpiredEmailContext } from "@/lib/pledging/emails/types";
import { PLEDGE_LAPSE_NOTICE_MARGIN_DAYS, PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS } from "@/lib/pledging/copy";
import {
  assertReminderContextIsPledgeIntrinsic,
  buildIdempotencyKey,
  buildWindowReceiptContext,
  computeCommunicationContentHash,
  SUPPRESSION_NO_EMAIL,
  type EnqueuePledgeCommunicationInput,
  type EnqueuePledgeCommunicationResult,
  type PledgeCommunicationOutcome,
  type PledgeCommunicationRecipient,
  type ScheduledCommunication,
  type SchedulePledgeWindowInput,
} from "@/lib/pledging/communications";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { cancelPendingReminderRows } from "./lifecycle";
import { nowIso, pgErrorCode, UNIQUE_VIOLATION } from "./rows";

/**
 * THE PLEDGE OUTBOX (D10): every receipt and dormant reminder is a row in
 * `podcast_pledge_communications`, rendered and frozen at write time, delivered later by the
 * drainer (an edge function over `claim_pledge_communications`). The outbox row IS the receipt, so
 * a backer can read what we said we would tell them even if email never sends. The pure half
 * (idempotency keys, content hash, receipt contexts) is `lib/pledging/communications.ts`.
 */

/**
 * Write one communication, idempotently: the key (`buildIdempotencyKey`) is UNIQUE, so a repeat
 * answers `deduped` with the row already there. With the communications switch off nothing is
 * written (`disabled`); a recipient with no address is written `suppressed`, never dropped.
 */
export async function enqueuePledgeCommunication(db: Db, input: EnqueuePledgeCommunicationInput): Promise<EnqueuePledgeCommunicationResult> {
  const { communicationsEnabled } = await getPledgeGating(db);
  if (!communicationsEnabled) return { status: "disabled", communicationId: null, deduped: false };

  const kind = input.render.kind;
  const rendered = renderPledgeCommunication(input.render);
  const idempotencyKey = buildIdempotencyKey(kind, input);
  const renderSnapshot: Record<string, unknown> = {
    kind,
    template_key: rendered.templateKey,
    template_version: rendered.templateVersion,
    context: input.render.ctx as unknown as Record<string, unknown>,
  };
  const recipientEmail = input.recipient.email?.trim() || null;
  const suppressionReason = recipientEmail ? null : SUPPRESSION_NO_EMAIL;
  const contentHash = computeCommunicationContentHash({
    kind,
    templateKey: rendered.templateKey,
    templateVersion: rendered.templateVersion,
    recipientEmail,
    subject: rendered.subject,
    bodyText: rendered.text,
    bodyHtml: rendered.html,
    renderSnapshot,
    consentId: input.consentId ?? null,
  });

  try {
    const [row] = await db
      .insert(comms)
      .values({
        pledgeId: input.pledgeId,
        kind,
        idempotencyKey,
        recipientEmail,
        recipientName: input.recipient.name,
        recipientProfileId: input.recipient.profileId,
        templateKey: rendered.templateKey,
        templateVersion: rendered.templateVersion,
        subject: rendered.subject,
        bodyHtml: rendered.html,
        bodyText: rendered.text,
        renderSnapshot,
        contentHash,
        consentId: input.consentId ?? null,
        status: suppressionReason ? "suppressed" : "pending",
        suppressionReason,
        ...(input.dueAt ? { nextAttemptAt: input.dueAt } : {}),
      })
      .returning({ id: comms.id });
    return suppressionReason
      ? { status: "suppressed", communicationId: row.id, deduped: false, suppressionReason }
      : { status: "enqueued", communicationId: row.id, deduped: false };
  } catch (error) {
    if (pgErrorCode(error) !== UNIQUE_VIOLATION) throw new Error("Could not record the pledge communication", { cause: error });
    const [existing] = await db.select({ id: comms.id }).from(comms).where(eq(comms.idempotencyKey, idempotencyKey)).limit(1);
    if (!existing) throw new Error("An existing pledge communication could not be read back", { cause: error });
    return { status: "deduped", communicationId: existing.id, deduped: true };
  }
}

/** The same write for a caller past its operative act: never throws, answers `failed` and logs instead. */
export async function recordPledgeCommunicationSafely(db: Db, input: EnqueuePledgeCommunicationInput): Promise<PledgeCommunicationOutcome> {
  try {
    return (await enqueuePledgeCommunication(db, input)).status;
  } catch (error) {
    console.error("Pledge communication was not recorded:", { pledgeId: input.pledgeId, kind: input.render.kind, consentId: input.consentId ?? null, error });
    return "failed";
  }
}

/**
 * THE WINDOW'S DORMANT EMAILS for one consent: the renewal reminders and the lapse notice, each
 * dated against the window the consent names and frozen now (their context may carry only
 * pledge-intrinsic facts, `assertReminderContextIsPledgeIntrinsic`). A moment already behind the
 * affirmation is skipped, never sent late.
 */
export async function schedulePledgeWindowCommunications(db: Db, input: SchedulePledgeWindowInput): Promise<ScheduledCommunication[]> {
  const expiresAt = input.row.expires_at;
  if (!expiresAt) throw new Error("Pledge has no expiry, so its window emails cannot be scheduled");
  const expiryMs = new Date(expiresAt).getTime();
  const affirmedMs = new Date(input.affirmedAt).getTime();
  const ctx = buildWindowReceiptContext(input.row, { recipientName: input.recipient.name, managePledgeUrl: input.managePledgeUrl });
  assertReminderContextIsPledgeIntrinsic(ctx as unknown as Record<string, unknown>);

  const plan: Array<{ kind: ScheduledCommunication["kind"]; offsetDays: number }> = [
    ...PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS.map((offsetDays) => ({ kind: "pledge_renewal_reminder" as const, offsetDays })),
    { kind: "pledge_expired" as const, offsetDays: -PLEDGE_LAPSE_NOTICE_MARGIN_DAYS },
  ];
  const scheduled: ScheduledCommunication[] = [];
  for (const { kind, offsetDays } of plan) {
    const dueMs = expiryMs - offsetDays * 24 * 60 * 60 * 1000;
    if (dueMs <= affirmedMs) {
      scheduled.push({ kind, offsetDays, dueAt: null, outcome: "skipped_past_due" });
      continue;
    }
    const dueAt = new Date(dueMs).toISOString();
    const outcome = await recordPledgeCommunicationSafely(db, {
      pledgeId: input.pledgeId,
      consentId: input.consentId,
      ...(kind === "pledge_renewal_reminder" ? { reminderOffsetDays: offsetDays } : {}),
      dueAt,
      recipient: input.recipient,
      render: kind === "pledge_renewal_reminder" ? { kind, ctx } : { kind, ctx: ctx as PledgeExpiredEmailContext },
    });
    scheduled.push({ kind, offsetDays, dueAt, outcome });
  }
  return scheduled;
}

/**
 * Retire a pledge's dormant window emails (a revocation, a renewal, an episode confirmation):
 * bookkeeping after an operative write, so it never throws. Null when it failed.
 */
export async function cancelPendingPledgeReminders(db: Db, pledgeId: string, reason: string): Promise<number | null> {
  try {
    return await cancelPendingReminderRows(db, { pledgeId, reason });
  } catch (error) {
    console.error("Cancelling dormant pledge reminders threw:", { pledgeId, reason, error });
    return null;
  }
}

/**
 * I8: PUT BACK THE DORMANT REMINDERS A CONFIRMATION RETIRED, when the confirmation is withdrawn.
 * Only the pledge's CURRENT consent's rows (a superseded set names an old deadline), only the
 * window kinds, and only rows whose moment is still ahead. Delivery columns are mutable by design.
 */
export async function restorePendingPledgeReminders(db: Db, pledgeId: string): Promise<number> {
  const [pledge] = await db.select({ currentConsentId: podcastPledges.currentConsentId }).from(podcastPledges).where(eq(podcastPledges.id, pledgeId)).limit(1);
  if (!pledge?.currentConsentId) return 0;
  const rows = await db
    .update(comms)
    .set({ status: "pending", lastError: null, updatedAt: nowIso() })
    .where(
      and(
        eq(comms.pledgeId, pledgeId),
        eq(comms.consentId, pledge.currentConsentId),
        eq(comms.status, "canceled"),
        inArray(comms.kind, ["pledge_renewal_reminder", "pledge_expired"]),
        gt(comms.nextAttemptAt, nowIso()),
      ),
    )
    .returning({ id: comms.id });
  return rows.length;
}

/**
 * Who a pledge's receipt goes to: the backer's profile address and name, else the payment email.
 * Never throws: a receipt without a recipient is written `suppressed`, not lost.
 */
export async function resolvePledgeRecipient(db: Db, backerId: string | null | undefined, fallbackEmail?: string | null): Promise<PledgeCommunicationRecipient> {
  if (!backerId) return { email: fallbackEmail ?? null, name: null, profileId: null };
  try {
    const [row] = await db.select({ id: profiles.id, email: profiles.email, firstName: profiles.firstName, lastName: profiles.lastName }).from(profiles).where(eq(profiles.id, backerId)).limit(1);
    if (!row) return { email: fallbackEmail ?? null, name: null, profileId: backerId };
    const name = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
    return { email: row.email ?? fallbackEmail ?? null, name: name.length > 0 ? name : null, profileId: row.id ?? backerId };
  } catch (error) {
    console.error("Could not resolve a pledge receipt recipient:", { backerId, error });
    return { email: fallbackEmail ?? null, name: null, profileId: backerId };
  }
}
