// FROZEN ORACLE (2026-10-21): the profile page's gate and hosted shows as develop read them
// (c5fd003dc: `services/profiles/gate.ts` `getProfileGate`, `services/podcasts/hosts.ts`
// `listHostedPodcasts`), kept only so the parity test proves the refactor returns the same bytes.
// Never import it from app code. See profileOracles.pglite.ts.
import { asc, eq } from "drizzle-orm";
import { podcastHosts, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { NODE_TYPE_FAN, NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "./profileShared";

export interface OracleProfileGate {
  id: string;
  username: string | null;
  slug: string | null;
  first_name: string | null;
  last_name: string | null;
  custom_title: string | null;
  x_handle: string | null;
  bio: string | null;
  image_url: string | null;
  website: string | null;
  node_type: string;
  page_config: unknown;
  social_links: unknown;
  categories: string[] | null;
  tags: string[] | null;
  isRegistered: boolean;
}

/** The profile behind a slug (`profiles.slug`, unique), in one indexed read. null is a genuine 404. */
export async function getProfileGate(db: Db, { slug }: { slug: string }): Promise<OracleProfileGate | null> {
  const row = await db.query.profiles.findFirst({
    where: eq(profiles.slug, slug),
    columns: {
      id: true,
      username: true,
      slug: true,
      firstName: true,
      lastName: true,
      customTitle: true,
      xHandle: true,
      bio: true,
      imageUrl: true,
      website: true,
      nodeType: true,
      xFollowerCount: true,
      pageConfig: true,
      socialLinks: true,
      categories: true,
      tags: true,
      supabaseUserId: true,
      dynamicUserId: true,
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    slug: row.slug,
    first_name: row.firstName,
    last_name: row.lastName,
    custom_title: row.customTitle,
    x_handle: row.xHandle,
    bio: row.bio,
    image_url: row.imageUrl,
    website: row.website,
    node_type: (row.nodeType as string | null) ?? ((row.xFollowerCount ?? 0) >= NODE_TYPE_THRESHOLD ? NODE_TYPE_KOL : NODE_TYPE_FAN),
    page_config: row.pageConfig,
    social_links: row.socialLinks,
    categories: row.categories,
    tags: row.tags,
    isRegistered: Boolean(row.supabaseUserId || row.dynamicUserId),
  };
}

/** The shows a profile hosts, oldest link first; a show without a name or slug is left out. */
export async function listHostedPodcasts(db: Db, { profileId }: { profileId: string }) {
  const rows = await db
    .select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl })
    .from(podcastHosts)
    .innerJoin(podcasts, eq(podcasts.id, podcastHosts.podcastId))
    .where(eq(podcastHosts.profileId, profileId))
    .orderBy(asc(podcastHosts.createdAt));
  return rows.filter((r) => r.name && r.slug);
}
