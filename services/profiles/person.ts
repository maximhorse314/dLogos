import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { NODE_TYPE_FAN, NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import { listHostedPodcasts } from "@/services/podcasts/hosts";
import type { HostedPodcast } from "@/services/podcasts/types";
import { toHandle } from "./identity";

/** A person's public profile as JSON (the old `GET /api/v2/profiles/[username]` shape). */
export interface PublicPerson {
  id: string;
  slug: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  custom_title: string | null;
  x_handle: string | null;
  bio: string | null;
  image_url: string | null;
  x_follower_count: number | null;
  node_type: string;
  categories: string[] | null;
  tags: string[] | null;
  social_links: unknown;
  page_config: unknown;
  hosted_podcasts: HostedPodcast[];
  /** A profile found by its username is a registered account. */
  is_registered: boolean;
}

const columns = {
  id: profiles.id,
  slug: profiles.slug,
  username: profiles.username,
  first_name: profiles.firstName,
  last_name: profiles.lastName,
  custom_title: profiles.customTitle,
  x_handle: profiles.xHandle,
  bio: profiles.bio,
  image_url: profiles.imageUrl,
  x_follower_count: profiles.xFollowerCount,
  node_type: profiles.nodeType,
  categories: profiles.categories,
  tags: profiles.tags,
  social_links: profiles.socialLinks,
  page_config: profiles.pageConfig,
};

/**
 * A person by a URL segment, the way the public profile JSON resolved it: username, then X handle,
 * then slug. Null when nobody matches. `node_type` falls back to the follower threshold.
 */
export async function getPerson(db: Db, { identifier }: { identifier: string }): Promise<PublicPerson | null> {
  const value = identifier.trim();
  if (!value) return null;
  const first = async (where: ReturnType<typeof eq>) => (await db.select(columns).from(profiles).where(where).limit(1))[0];
  let row = await first(eq(profiles.username, value));
  const registered = Boolean(row);
  const handle = toHandle(value);
  if (!row && handle) row = await first(eq(profiles.xHandle, handle));
  if (!row) row = await first(eq(profiles.slug, value.replace(/^@/, "").toLowerCase()));
  if (!row) return null;
  return {
    ...row,
    node_type: row.node_type ?? ((row.x_follower_count ?? 0) >= NODE_TYPE_THRESHOLD ? NODE_TYPE_KOL : NODE_TYPE_FAN),
    hosted_podcasts: await listHostedPodcasts(db, { profileId: row.id }),
    is_registered: registered,
  };
}
