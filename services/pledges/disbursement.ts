import { and, asc, desc, eq, gt, inArray, isNotNull, isNull } from "drizzle-orm";
import { podcastPledges as pp, verifiedOrganizations } from "@/db/schema";
import type { Db } from "@/db/client";
import type { AdminReleaseQueueItem, DisbursementQueues, SendLaterDisbursementQueueItem, SendNowDisbursementQueueItem } from "@/interfaces/pledge";
import { buildNominationKey, groupReleaseQueue, parseNominationKey } from "@/lib/pledging/server";
import { apportionPledgeFeeCents, formatCents } from "@/lib/pledging/shared";
import { iso } from "@/services/discovery/rows";
import { pledgeContractOf } from "./contract";
import { insertPledgeEvent } from "./events";
import { nowIso, snakeRow } from "./rows";

/**
 * DISBURSEMENT TRACKING (admin): send-now is disbursable once a pledge confirms (batched per
 * organization), send-later once its conditional charge settled (per nomination and organization,
 * i.e. per episode). The money moves outside the app (an ACH); these record the reference and the
 * date so the backer's timeline can say "Sent $X to <org> on <date>". Both writers update only rows
 * still pending, so they are safe to run concurrently.
 */

/** The admin release queue: confirmed pledges with a later portion still active or staged (the staging function's own guard). */
export async function fetchReleaseQueue(db: Db): Promise<AdminReleaseQueueItem[]> {
  const rows = await db
    .select()
    .from(pp)
    .where(and(gt(pp.sendLaterAmountCents, 0), eq(pp.status, "confirmed"), inArray(pp.conditionalStatus, ["active", "scheduled_for_charge"])))
    .orderBy(desc(pp.createdAt));
  return groupReleaseQueue(rows.map((row) => pledgeContractOf(snakeRow(pp, row))));
}

const QUEUE_COLUMNS = {
  id: pp.id,
  podcastId: pp.podcastId,
  nomineeProfileId: pp.nomineeProfileId,
  xHandle: pp.xHandle,
  totalAmountCents: pp.totalAmountCents,
  sendNowAmountCents: pp.sendNowAmountCents,
  sendLaterAmountCents: pp.sendLaterAmountCents,
  recipientOrganizationId: pp.recipientOrganizationId,
  recipientOrganizationNameSnapshot: pp.recipientOrganizationNameSnapshot,
  podcastNameSnapshot: pp.podcastNameSnapshot,
  podcastSlugSnapshot: pp.podcastSlugSnapshot,
  guestNameSnapshot: pp.guestNameSnapshot,
  createdAt: pp.createdAt,
  updatedAt: pp.updatedAt,
  releaseVerifiedAt: pp.releaseVerifiedAt,
};

const netNow = (r: { totalAmountCents: number; sendNowAmountCents: number; sendLaterAmountCents: number }) =>
  Math.max(0, r.sendNowAmountCents - apportionPledgeFeeCents(r.totalAmountCents, r.sendNowAmountCents, r.sendLaterAmountCents).sendNowFeeCents);
const netLater = (r: { totalAmountCents: number; sendNowAmountCents: number; sendLaterAmountCents: number }) =>
  Math.max(0, r.sendLaterAmountCents - apportionPledgeFeeCents(r.totalAmountCents, r.sendNowAmountCents, r.sendLaterAmountCents).sendLaterFeeCents);

/** Both disbursement queues, shaped for the admin Disbursements tab. */
export async function fetchDisbursementQueues(db: Db): Promise<DisbursementQueues> {
  const [sendNowRows, sendLaterRows] = await Promise.all([
    db
      .select(QUEUE_COLUMNS)
      .from(pp)
      .where(and(eq(pp.status, "confirmed"), gt(pp.sendNowAmountCents, 0), isNull(pp.sendNowDisbursedAt), isNotNull(pp.recipientOrganizationId)))
      .orderBy(asc(pp.createdAt)),
    db
      .select(QUEUE_COLUMNS)
      .from(pp)
      .where(and(eq(pp.conditionalStatus, "charged"), gt(pp.sendLaterAmountCents, 0), isNull(pp.sendLaterDisbursedAt), isNotNull(pp.recipientOrganizationId)))
      .orderBy(asc(pp.releaseVerifiedAt)),
  ]);

  const orgIds = Array.from(new Set([...sendNowRows, ...sendLaterRows].map((r) => r.recipientOrganizationId).filter((id): id is string => Boolean(id))));
  const orgs = orgIds.length ? await db.select({ id: verifiedOrganizations.id, name: verifiedOrganizations.name, imageUrl: verifiedOrganizations.imageUrl }).from(verifiedOrganizations).where(inArray(verifiedOrganizations.id, orgIds)) : [];
  const orgLookup = new Map(orgs.map((o) => [o.id, { name: o.name, image_url: o.imageUrl ?? null }]));

  const sendNow = new Map<string, SendNowDisbursementQueueItem>();
  for (const row of sendNowRows) {
    const orgId = row.recipientOrganizationId;
    if (!orgId) continue;
    const createdAt = iso(row.createdAt) ?? "";
    const existing = sendNow.get(orgId);
    if (!existing) {
      sendNow.set(orgId, {
        organization_id: orgId,
        organization_name: orgLookup.get(orgId)?.name ?? row.recipientOrganizationNameSnapshot ?? "Unknown",
        organization_image_url: orgLookup.get(orgId)?.image_url ?? null,
        pledge_count: 1,
        gross_cents: row.sendNowAmountCents,
        net_cents: netNow(row),
        oldest_pending_at: createdAt,
        pledge_ids: [row.id],
      });
      continue;
    }
    existing.pledge_count += 1;
    existing.gross_cents += row.sendNowAmountCents;
    existing.net_cents += netNow(row);
    existing.pledge_ids.push(row.id);
    if (new Date(createdAt).getTime() < new Date(existing.oldest_pending_at).getTime()) existing.oldest_pending_at = createdAt;
  }

  const sendLater = new Map<string, SendLaterDisbursementQueueItem>();
  for (const row of sendLaterRows) {
    const orgId = row.recipientOrganizationId;
    if (!orgId) continue;
    const nominationKey = buildNominationKey({ podcast_id: row.podcastId, nominee_profile_id: row.nomineeProfileId });
    const groupKey = `${nominationKey}::${orgId}`;
    const chargedAt = iso(row.updatedAt) ?? iso(row.releaseVerifiedAt) ?? iso(row.createdAt) ?? "";
    const existing = sendLater.get(groupKey);
    if (!existing) {
      sendLater.set(groupKey, {
        nomination_key: nominationKey,
        podcast_id: row.podcastId,
        podcast_name: row.podcastNameSnapshot ?? "Podcast",
        podcast_slug: row.podcastSlugSnapshot ?? "",
        guest_name: row.guestNameSnapshot ?? row.xHandle ?? "Guest",
        guest_x_handle: row.xHandle ?? null,
        organization_id: orgId,
        organization_name: orgLookup.get(orgId)?.name ?? row.recipientOrganizationNameSnapshot ?? "Unknown",
        organization_image_url: orgLookup.get(orgId)?.image_url ?? null,
        pledge_count: 1,
        gross_cents: row.sendLaterAmountCents,
        net_cents: netLater(row),
        charged_at: chargedAt,
        pledge_ids: [row.id],
      });
      continue;
    }
    existing.pledge_count += 1;
    existing.gross_cents += row.sendLaterAmountCents;
    existing.net_cents += netLater(row);
    existing.pledge_ids.push(row.id);
    if (new Date(chargedAt).getTime() < new Date(existing.charged_at).getTime()) existing.charged_at = chargedAt;
  }

  return {
    send_now: Array.from(sendNow.values()).sort((a, b) => new Date(a.oldest_pending_at).getTime() - new Date(b.oldest_pending_at).getTime()),
    send_later: Array.from(sendLater.values()).sort((a, b) => new Date(a.charged_at).getTime() - new Date(b.charged_at).getTime()),
  };
}

const MARKED = { id: pp.id, sendNowAmountCents: pp.sendNowAmountCents, sendLaterAmountCents: pp.sendLaterAmountCents, totalAmountCents: pp.totalAmountCents, recipientOrganizationNameSnapshot: pp.recipientOrganizationNameSnapshot };

/** Mark every pending send-now pledge for an organization disbursed, with a timeline event each. */
export async function markSendNowDisbursed(db: Db, input: { organizationId: string; reference: string; actorId: string | null }): Promise<{ updatedCount: number; pledgeIds: string[] }> {
  const now = nowIso();
  const rows = await db
    .update(pp)
    .set({ sendNowDisbursedAt: now, sendNowDisbursementReference: input.reference, updatedAt: now })
    .where(and(eq(pp.recipientOrganizationId, input.organizationId), eq(pp.status, "confirmed"), gt(pp.sendNowAmountCents, 0), isNull(pp.sendNowDisbursedAt)))
    .returning(MARKED);
  for (const row of rows) {
    const netCents = netNow(row);
    await insertPledgeEvent(db, {
      pledgeId: row.id,
      eventType: "send_now_disbursed",
      description: `Sent ${formatCents(netCents)} to ${row.recipientOrganizationNameSnapshot ?? "the beneficiary"}.`,
      actorType: "admin",
      actorId: input.actorId,
      payload: { reference: input.reference, net_cents: netCents, gross_cents: row.sendNowAmountCents },
    });
  }
  return { updatedCount: rows.length, pledgeIds: rows.map((r) => r.id) };
}

/** Mark every pending send-later pledge for a (nomination, organization) pair disbursed. */
export async function markSendLaterDisbursed(db: Db, input: { organizationId: string; nominationKey: string; reference: string; actorId: string | null }): Promise<{ updatedCount: number; pledgeIds: string[] }> {
  const { podcastId, nomineeProfileId } = parseNominationKey(input.nominationKey);
  const now = nowIso();
  const rows = await db
    .update(pp)
    .set({ sendLaterDisbursedAt: now, sendLaterDisbursementReference: input.reference, updatedAt: now })
    .where(
      and(
        eq(pp.recipientOrganizationId, input.organizationId),
        eq(pp.podcastId, podcastId),
        eq(pp.conditionalStatus, "charged"),
        gt(pp.sendLaterAmountCents, 0),
        isNull(pp.sendLaterDisbursedAt),
        nomineeProfileId === null ? isNull(pp.nomineeProfileId) : eq(pp.nomineeProfileId, nomineeProfileId),
      ),
    )
    .returning(MARKED);
  for (const row of rows) {
    const netCents = netLater(row);
    await insertPledgeEvent(db, {
      pledgeId: row.id,
      eventType: "send_later_disbursed",
      description: `Sent ${formatCents(netCents)} to ${row.recipientOrganizationNameSnapshot ?? "the beneficiary"} after release.`,
      actorType: "admin",
      actorId: input.actorId,
      payload: { reference: input.reference, net_cents: netCents, gross_cents: row.sendLaterAmountCents },
    });
  }
  return { updatedCount: rows.length, pledgeIds: rows.map((r) => r.id) };
}
