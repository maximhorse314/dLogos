import { eq } from "drizzle-orm";
import { notifications, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { NotificationType, type BoostNotificationMetadata, type PledgeNotificationMetadata } from "@/interfaces/notification";

/**
 * THE IN-APP ROWS for pledges and boosts (the bell), independent of the email receipt and cheaper:
 * neither depends on the other having worked. NEVER THROWS: each is written after an operative act
 * (an affirmation, a revocation, a charge), so a failure is logged and the act still answers.
 * `message` is null on purpose, on every writer: the sentence is rendered from `metadata`
 * (`components/notifications/notificationCopy.ts`), so a stored message would be a second copy.
 */

export interface PledgeNotificationArgs {
  pledgeId: string;
  /** The backer's Supabase user; null means there is nowhere to deliver an in-app row (not a failure). */
  recipientAuthId: string | null;
  podcastId: string;
  podcastSlug: string;
  podcastName: string;
  nomineeName: string | null;
  totalAmountCents: number;
}

type PledgeNotificationType =
  | NotificationType.PLEDGE_AFFIRMED
  | NotificationType.PLEDGE_REVOKED
  | NotificationType.PLEDGE_RENEWED
  | NotificationType.PLEDGE_CHARGED
  | NotificationType.PLEDGE_CHARGE_FAILED
  | NotificationType.PLEDGE_REAFFIRMATION_REQUIRED
  | NotificationType.PLEDGING_CLOSED;

async function insertNotification(db: Db, type: NotificationType, to: string, metadata: Record<string, unknown>, label: string): Promise<void> {
  try {
    await db.insert(notifications).values({ type, severity: "LOW", message: null, metadata, from: null, to });
  } catch (error) {
    console.error(`[${label}] ${type} insert failed`, error);
  }
}

export async function notifyPledge(db: Db, type: PledgeNotificationType, args: PledgeNotificationArgs): Promise<void> {
  if (!args.recipientAuthId) return;
  const metadata: PledgeNotificationMetadata = {
    pledge_id: args.pledgeId,
    podcast_id: args.podcastId,
    podcast_slug: args.podcastSlug,
    podcast_name: args.podcastName,
    nominee_name: args.nomineeName,
    total_amount_cents: args.totalAmountCents,
  };
  await insertNotification(db, type, args.recipientAuthId, metadata as unknown as Record<string, unknown>, `pledge notifications ${args.pledgeId}`);
}

export const notifyPledgeAffirmed = (db: Db, args: PledgeNotificationArgs) => notifyPledge(db, NotificationType.PLEDGE_AFFIRMED, args);
export const notifyPledgeRevoked = (db: Db, args: PledgeNotificationArgs) => notifyPledge(db, NotificationType.PLEDGE_REVOKED, args);
export const notifyPledgeRenewed = (db: Db, args: PledgeNotificationArgs) => notifyPledge(db, NotificationType.PLEDGE_RENEWED, args);
export const notifyReaffirmationRequired = (db: Db, args: PledgeNotificationArgs) => notifyPledge(db, NotificationType.PLEDGE_REAFFIRMATION_REQUIRED, args);
export const notifyPledgingClosed = (db: Db, args: PledgeNotificationArgs) => notifyPledge(db, NotificationType.PLEDGING_CLOSED, args);
export const notifyPledgeChargeOutcome = (db: Db, args: PledgeNotificationArgs & { outcome: "succeeded" | "failed" }) =>
  notifyPledge(db, args.outcome === "succeeded" ? NotificationType.PLEDGE_CHARGED : NotificationType.PLEDGE_CHARGE_FAILED, args);

/** A profile's Supabase user (where an in-app row is addressed), or null. Never throws. */
export async function resolveRecipientAuthId(db: Db, profileId: string): Promise<string | null> {
  try {
    const [row] = await db.select({ supabaseUserId: profiles.supabaseUserId }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
    return row?.supabaseUserId ?? null;
  } catch (error) {
    console.error(`[pledge notifications] auth id lookup failed for profile ${profileId}`, error);
    return null;
  }
}

/** The pledge row's facts every pledge notification carries, for the backer the row names. */
export async function notifyPledgeBacker(
  db: Db,
  type: PledgeNotificationType,
  pledge: { id: string; backer_id?: unknown; podcast_id: string; podcast_slug_snapshot?: unknown; podcast_name_snapshot?: unknown; guest_name_snapshot?: unknown; total_amount_cents?: unknown },
): Promise<void> {
  if (typeof pledge.backer_id !== "string") return;
  await notifyPledge(db, type, {
    pledgeId: pledge.id,
    recipientAuthId: await resolveRecipientAuthId(db, pledge.backer_id),
    podcastId: pledge.podcast_id,
    podcastSlug: (pledge.podcast_slug_snapshot as string | null) ?? "",
    podcastName: (pledge.podcast_name_snapshot as string | null) ?? "",
    nomineeName: (pledge.guest_name_snapshot as string | null) ?? null,
    totalAmountCents: (pledge.total_amount_cents as number | null) ?? 0,
  });
}

export interface PaidBoostRow {
  id: string;
  podcast_id: string | null;
  profile_id: string | null;
  nominee_profile_id: string | null;
  amount_cents: number | null;
}

/**
 * The booster's "your boost is recorded" row, once the webhook writes `paid`. Needs a profile (an
 * auth user to address) and the show (every sentence and the href are built on it); never throws.
 */
export async function notifyBoostPaid(db: Db, boost: PaidBoostRow): Promise<void> {
  try {
    if (!boost.profile_id || !boost.podcast_id || boost.amount_cents == null) return;
    const recipientAuthId = await resolveRecipientAuthId(db, boost.profile_id);
    if (!recipientAuthId) return;
    const [[podcast], [nominee]] = await Promise.all([
      db.select({ name: podcasts.name, slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, boost.podcast_id)).limit(1),
      boost.nominee_profile_id
        ? db.select({ slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName }).from(profiles).where(eq(profiles.id, boost.nominee_profile_id)).limit(1)
        : Promise.resolve([] as { slug: string | null; firstName: string | null; lastName: string | null }[]),
    ]);
    if (!podcast?.slug) return;
    const metadata: BoostNotificationMetadata = {
      boost_id: boost.id,
      podcast_id: boost.podcast_id,
      podcast_slug: podcast.slug,
      podcast_name: podcast.name ?? podcast.slug,
      nominee_name: [nominee?.firstName, nominee?.lastName].filter(Boolean).join(" ").trim() || null,
      nominee_profile_id: boost.nominee_profile_id,
      nominee_slug: nominee?.slug ?? null,
      // Snapshot, like the pledge amount: the row records what was charged.
      total_amount_cents: boost.amount_cents,
    };
    await insertNotification(db, NotificationType.BOOST_RECORDED, recipientAuthId, metadata as unknown as Record<string, unknown>, `boost notifications ${boost.id}`);
  } catch (error) {
    console.error(`[boost notifications] could not record a row for boost ${boost.id}`, error);
  }
}
