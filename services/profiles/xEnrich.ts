import { eq, sql } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { NODE_TYPE_FAN, NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import { splitName, type XProfile } from "@/services/xProfiles";

/**
 * A PROFILE THAT TOOK AN X HANDLE, FILLED FROM X (the `profile.xHandleSet` side effect, run by
 * ops-runner; the port of the `x-profile-fetcher` edge function the `handle_x_profile_lookup`
 * trigger reached through pg_net until 2026-10-30). By profile id:
 * - no handle (cleared since): nothing;
 * - a follower count already on the row (a scrape or a sign-in filled it): only the node type
 *   from it, the old `update_profile_from_x_data`, and no X call;
 * - else X is asked (`lookUp`; null when the caller may not call X, e.g. external sends off, which
 *   answers `skipped`): no such account answers `not_found`; an account sets the follower count and
 *   the node type, and fills the name (only when both parts are empty), the bio and the photo
 *   (stored first, `storePhoto`) where the row has none. Never overwrites what someone typed.
 */
export type XEnrichOutcome =
  | { status: "no_profile" | "no_handle" | "skipped" | "not_found" }
  | { status: "known" | "updated"; followers: number; nodeType: string };

export interface XEnrichDeps {
  lookUp: ((handle: string) => Promise<XProfile | null>) | null;
  storePhoto: (url: string) => Promise<string | null>;
}

const nodeTypeOf = (followers: number) => (followers >= NODE_TYPE_THRESHOLD ? NODE_TYPE_KOL : NODE_TYPE_FAN);

export async function enrichProfileFromX(db: Db, input: { profileId: string; deps: XEnrichDeps }): Promise<XEnrichOutcome> {
  const [row] = await db
    .select({ xHandle: profiles.xHandle, followers: profiles.xFollowerCount, firstName: profiles.firstName, lastName: profiles.lastName, bio: profiles.bio, imageUrl: profiles.imageUrl })
    .from(profiles)
    .where(eq(profiles.id, input.profileId))
    .limit(1);
  if (!row) return { status: "no_profile" };
  if (!row.xHandle) return { status: "no_handle" };

  if ((row.followers ?? 0) > 0) {
    const nodeType = nodeTypeOf(row.followers!);
    await db.update(profiles).set({ nodeType, updatedAt: sql`now()` }).where(eq(profiles.id, input.profileId));
    return { status: "known", followers: row.followers!, nodeType };
  }
  if (!input.deps.lookUp) return { status: "skipped" };

  const x = await input.deps.lookUp(row.xHandle);
  if (!x) return { status: "not_found" };
  const followers = x.followers || 0;
  const nodeType = nodeTypeOf(followers);
  const names = !row.firstName && !row.lastName ? splitName(x.name) : null;
  const photo = !row.imageUrl && x.avatarUrl ? await input.deps.storePhoto(x.avatarUrl) : null;
  await db
    .update(profiles)
    .set({
      xFollowerCount: followers,
      nodeType,
      ...(names ? { firstName: names.firstName, lastName: names.lastName } : {}),
      ...(!row.bio && x.bio ? { bio: x.bio } : {}),
      ...(photo ? { imageUrl: photo } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(profiles.id, input.profileId));
  return { status: "updated", followers, nodeType };
}
