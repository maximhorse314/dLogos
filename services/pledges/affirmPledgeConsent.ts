import { eq } from "drizzle-orm";
import { z } from "zod";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { NotificationType } from "@/interfaces/notification";
import { buildAffirmedReceiptContext, type PledgeCommunicationOutcome, type PledgeCommunicationRecipient, type PledgeReceiptRow } from "@/lib/pledging/communications";
import { submitSupporterEvent } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
import { getBaseUrl } from "@/utils/url-helpers";
import { AttributionSchema, type Attribution } from "@/schemas/attribution";
import { recordPledgeCommunicationSafely, resolvePledgeRecipient, schedulePledgeWindowCommunications } from "./communications";
import { buildConsentMaterialFromPledgeRow, recordPledgeConsent, type ConsentSourceRow } from "./consent";
import type { PledgeRowData } from "./contract";
import { notifyPledgeBacker } from "./notifications";
import { pledgeRefusal } from "./refusal";
import { ownPledgeForWrite } from "./writeContext";

/**
 * The wire body. The server owns the consent text (v2): it is re-derived from the pledge row and
 * the client's echo is verified against it, never believed. `attribution` is checked on its own,
 * so a malformed record is dropped, never a refused consent.
 */
const ConsentSchema = z.object({
  consentText: z.string().min(1).optional(),
  attribution: z.unknown().optional(),
});

export interface AffirmPledgeConsentInput {
  pledgeId: string;
  /** The verified backer, asked once the body is readable; null when the token proves nobody. */
  backer: () => Promise<string | null>;
  body: unknown;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AffirmedConsent {
  recorded: true;
  receipt: { status: PledgeCommunicationOutcome };
}

/** What the marketing-tier sync of an affirmed pledge needs (`sendPledgedSupporterEvent`). */
export interface PledgedSupporterEvent {
  pledge: PledgeRowData;
  recipient: PledgeCommunicationRecipient;
  occurredAt: string;
}

/**
 * The marketing-tier sync for an affirmed pledge (`CAMPAIGN_PLEDGED`), never a receipt: the caller's
 * effect, run after the response with what `affirmPledgeConsent` answered.
 */
export async function sendPledgedSupporterEvent(db: Db, { pledge, recipient, occurredAt }: PledgedSupporterEvent): Promise<void> {
  if (!recipient.email) return;
  const nomineeProfileId = pledge.nominee_profile_id as string | null | undefined;
  const guestName = (pledge.guest_name_snapshot as string | null) ?? null;
  let guest: { slug: string; name: string } | undefined;
  if (nomineeProfileId) {
    const [row] = await db.select({ slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName, xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, nomineeProfileId)).limit(1);
    if (row?.slug) guest = { slug: row.slug, name: guestName || [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || row.xHandle || row.slug };
  }
  const podcastSlug = pledge.podcast_slug_snapshot as string | null;
  const podcastName = pledge.podcast_name_snapshot as string | null;
  await submitSupporterEvent({
    eventKey: RESEND_EVENTS.CAMPAIGN_PLEDGED,
    sourceId: `pledge:${pledge.id}`,
    payload: {
      email: recipient.email.toLowerCase(),
      userId: (pledge.backer_id as string | null) ?? null,
      occurredAt,
      ...(recipient.name ? { displayName: recipient.name } : {}),
      ...(guest ? { guest } : {}),
      ...(podcastSlug && podcastName ? { podcast: { slug: podcastSlug, name: podcastName } } : {}),
    },
  });
}

/**
 * AFFIRM A DRAFT PLEDGE'S TERMS: the engine's consent step. Only a pending draft may be affirmed
 * (I2); the text comes from the row and the client's copy must match it byte for byte. Once the
 * affirmation is on file nothing may fail the request: the receipt (the durable outbox row, D10),
 * the window's dormant emails (P4) and the in-app row each fail alone. The marketing sync is the
 * caller's effect: `pledgedEvent` is what it sends (`sendPledgedSupporterEvent`).
 */
export async function affirmPledgeConsent(db: Db, input: AffirmPledgeConsentInput): Promise<AffirmedConsent & { pledgedEvent: PledgedSupporterEvent }> {
  const { pledgeId } = input;
  const validation = ConsentSchema.safeParse(input.body);
  if (!validation.success) throw pledgeRefusal("invalid_input");

  const profileId = await input.backer();
  if (!profileId) throw pledgeRefusal("sign_in");
  // Recording an affirmation is part of saving a pledge, so it stops when saving does.
  const pledge = await ownPledgeForWrite(db, pledgeId, profileId);
  if (pledge.status !== "pending") throw pledgeRefusal(pledge.status === "confirmed" ? "consent_already_confirmed" : "consent_not_open");

  let material: ReturnType<typeof buildConsentMaterialFromPledgeRow>;
  try {
    material = buildConsentMaterialFromPledgeRow(pledge as ConsentSourceRow);
  } catch (buildError) {
    // The row predates the beneficiary assignment, or misses its recipient snapshot or expiry.
    console.warn("Cannot build consent text for pledge:", { pledgeId, buildError });
    throw pledgeRefusal("consent_terms_unavailable");
  }
  if (validation.data.consentText && validation.data.consentText !== material.consentText) throw pledgeRefusal("consent_payload_mismatch");

  let attribution: Attribution | undefined;
  if (validation.data.attribution !== undefined) {
    const parsed = AttributionSchema.safeParse(validation.data.attribution);
    if (parsed.success) attribution = parsed.data;
    else console.warn("Pledge consent attribution dropped:", { pledgeId, issues: parsed.error.issues });
  }

  const { consentId, confirmedAt } = await recordPledgeConsent(db, pledgeId, {
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
    consentText: material.consentText,
    renderSnapshot: material.renderSnapshot,
    ...(attribution ? { attribution } : {}),
  });

  // ══ THE AFFIRMATION IS ON FILE FROM HERE. NOTHING BELOW MAY FAIL THIS REQUEST. ══
  const recipient = await resolvePledgeRecipient(db, pledge.backer_id as string | null, pledge.customer_email as string | null);
  const managePledgeUrl = `${getBaseUrl()}/pledges`;

  // 1. The receipt; its absence is reported in the answer, never as a failure.
  let receiptStatus: PledgeCommunicationOutcome = "failed";
  try {
    receiptStatus = await recordPledgeCommunicationSafely(db, {
      pledgeId,
      consentId,
      recipient,
      render: { kind: "pledge_affirmed", ctx: buildAffirmedReceiptContext(pledge as PledgeReceiptRow, { recipientName: recipient.name, managePledgeUrl }) },
    });
  } catch (receiptError) {
    console.error("Pledge consent affirmed but its receipt was not recorded:", { pledgeId, consentId, receiptError });
  }

  // 1b. The window's dormant reminders and lapse notice, dated from the affirmation instant.
  try {
    await schedulePledgeWindowCommunications(db, { pledgeId, consentId, recipient, row: pledge as PledgeReceiptRow, managePledgeUrl, affirmedAt: confirmedAt });
  } catch (scheduleError) {
    console.error("Pledge consent affirmed but its window emails were not scheduled:", { pledgeId, consentId, scheduleError });
  }

  // 2. The in-app row, independent of the email. 3. The marketing tier: the caller's effect.
  await notifyPledgeBacker(db, NotificationType.PLEDGE_AFFIRMED, pledge);

  return { recorded: true, receipt: { status: receiptStatus }, pledgedEvent: { pledge, recipient, occurredAt: confirmedAt } };
}
