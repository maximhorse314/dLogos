import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcastHosts, profiles } from "@/db/schema";
import { isStaffEmail } from "@/services/profiles/identity";
import { canManage } from "@/services/podcasts";

/**
 * WHO A CALLER IS TO A SHOW: the one authorization answer (CLAUDE.md §3 rule 19). Actions gate with
 * `guard`'s `role`; a page shows a gated control through a server gate that asks this; services
 * never check roles. Older role checks still in services move here when their file is next touched
 * (docs/playbooks/actions.md §2).
 *
 * "admin": a dLogos address · "manager": a `podcast_managers` row on the show (dLogos admins add them)
 * · "host": the caller's profile in `podcast_hosts` on the show. The first that holds wins.
 */

export const PODCAST_ROLES = ["admin", "manager", "host"] as const;
export type PodcastRole = (typeof PODCAST_ROLES)[number];

/** The caller, verified by the caller of this function: a host is found by their profile, else by their Supabase user. */
export interface RoleActor {
  email: string | null | undefined;
  profileId?: string | null;
  userId?: string | null;
}

export async function podcastRole(db: Db, { actor, podcastId }: { actor: RoleActor; podcastId: string | null | undefined }): Promise<PodcastRole | null> {
  if (isStaffEmail(actor.email)) return "admin";
  if (!podcastId) return null;
  if (await canManage(db, { actor, podcastId })) return "manager";
  const profileId =
    actor.profileId ??
    (actor.userId ? (await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.supabaseUserId, actor.userId)).limit(1))[0]?.id : null);
  if (!profileId) return null;
  const [host] = await db
    .select({ id: podcastHosts.id })
    .from(podcastHosts)
    .where(and(eq(podcastHosts.podcastId, podcastId), eq(podcastHosts.profileId, profileId)))
    .limit(1);
  return host ? "host" : null;
}
