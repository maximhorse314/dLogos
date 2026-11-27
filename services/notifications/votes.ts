import { and, eq, isNotNull, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { nominationSignatures as ns, notifications, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { readConfig } from "@/services/appConfig";
import type { VoteNotice } from "@/services/votes";
import { NotificationType } from "@/interfaces/notification";

/**
 * A NEW VOTE'S IN-APP NOTIFICATIONS (the `vote.recorded` side effect; before 2026-10-30 the
 * `nomination_signatures` trigger wrote the first and pg_net called the `nomination-milestone-inapp-fanout`
 * edge function for the second):
 * - NOMINATION_SIGNED: the signer's own "you voted" row, when their profile has a Supabase user;
 * - NOMINATION_MILESTONE: when a signature's place on the pair (`VoteNotice.rank`) is one of the
 *   `app_configs.nomination_milestone_thresholds`, every signer of the pair with a Supabase user gets
 *   one row per threshold. A batch crosses each threshold its ranks reach, once. Re-running is safe:
 *   a recipient who already has the pair's threshold is skipped (by nominee profile id, so X-less
 *   nominees dedupe too; the old `notifications_milestone_unique` index still backs the X ones).
 * The nominee is the profile id; `x_handle` (bare, lower case) stays in the metadata for old readers.
 */

export const MILESTONE_THRESHOLDS_KEY = "nomination_milestone_thresholds";
export const DEFAULT_MILESTONE_THRESHOLDS = [5, 10, 15, 20, 30, 40, 50, 75, 100, 1000];
const Thresholds = z.array(z.coerce.number().int().positive());

const bareHandle = (handle: string | null) => (handle ? handle.trim().replace(/^@+/, "").toLowerCase() || null : null);
const guestName = (n: VoteNotice["nominee"]) => [n.firstName ?? "", n.lastName ?? ""].join(" ").trim() || null;

export interface VoteNotifications {
  signed: number;
  milestones: Array<{ podcastId: string; nomineeProfileId: string; threshold: number; notified: number }>;
}

export async function notifyNewVotes(db: Db, { notices }: { notices: readonly VoteNotice[] }): Promise<VoteNotifications> {
  const signedRows = notices
    .filter((n) => n.signer.authUserId)
    .map((n) => ({
      type: NotificationType.NOMINATION_SIGNED,
      severity: "LOW",
      message: null,
      from: null,
      to: n.signer.authUserId,
      metadata: {
        podcast_id: n.podcastId,
        podcast_slug: n.podcast.slug,
        podcast_name: n.podcast.name,
        x_handle: bareHandle(n.nominee.xHandle),
        guest_name: guestName(n.nominee),
        nominee_profile_id: n.nomineeProfileId,
      },
    }));
  if (signedRows.length) await db.insert(notifications).values(signedRows);

  const thresholds = new Set(await readConfig(db, MILESTONE_THRESHOLDS_KEY, Thresholds, DEFAULT_MILESTONE_THRESHOLDS));
  const crossed = notices.filter((n) => thresholds.has(n.rank));
  const milestones: VoteNotifications["milestones"] = [];
  for (const n of crossed) milestones.push({ podcastId: n.podcastId, nomineeProfileId: n.nomineeProfileId, threshold: n.rank, notified: await fanOutMilestone(db, n) });
  return { signed: signedRows.length, milestones };
}

/** One threshold's rows: every signer of the pair with a Supabase user who has none for it yet. */
async function fanOutMilestone(db: Db, n: VoteNotice): Promise<number> {
  const metadata = {
    podcast_id: n.podcastId,
    podcast_slug: n.podcast.slug,
    podcast_name: n.podcast.name,
    x_handle: bareHandle(n.nominee.xHandle),
    guest_name: guestName(n.nominee),
    threshold: n.rank,
    signature_count: n.rank,
    nominee_profile_id: n.nomineeProfileId,
  };
  const recipient = profiles.supabaseUserId;
  const already = db
    .select({ one: sql`1` })
    .from(notifications)
    .where(
      and(
        eq(notifications.to, recipient),
        eq(notifications.type, NotificationType.NOMINATION_MILESTONE),
        sql`${notifications.metadata} ->> 'podcast_id' = ${n.podcastId}`,
        sql`${notifications.metadata} ->> 'nominee_profile_id' = ${n.nomineeProfileId}`,
        sql`${notifications.metadata} ->> 'threshold' = ${String(n.rank)}`,
      ),
    );
  const recipients = db
    .selectDistinct({ to: sql<string>`${recipient}`.as("to") })
    .from(ns)
    .innerJoin(profiles, eq(profiles.id, ns.signerId))
    .where(and(eq(ns.podcastId, n.podcastId), eq(ns.nomineeProfileId, n.nomineeProfileId), isNotNull(recipient), notExists(already)));
  // Drizzle's insert-select wants every column; the recipients are a Drizzle subquery all the same.
  const result = await db.execute(sql`
    insert into ${notifications} (type, severity, message, metadata, "from", "to")
    select ${NotificationType.NOMINATION_MILESTONE}, 'LOW', null, ${JSON.stringify(metadata)}::jsonb, null, r.to from (${recipients}) r
    on conflict do nothing
    returning id`);
  return (result as unknown as { rows: { id: number }[] }).rows.length;
}
