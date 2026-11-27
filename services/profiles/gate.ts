import { eq, sql } from "drizzle-orm";
import { profiles } from "@/db/schema";
import { resolveNodeType } from "@/lib/profile/viewOverride";
import type { Db } from "@/db/client";
import { jsonFields } from "@/db/bundle";
import { hasPublicAppearance } from "@/services/podcastIndex/appearances";
import type { ProfileGate, ProfileSlugQuery } from "./types";

/**
 * The profile behind a slug (`profiles.slug`, unique), in one indexed read. null is a
 * genuine 404. Only rendered columns are selected; the role bypasses RLS (profiles are public
 * to anon too), so the projection is the guard.
 */
export async function getProfileGate(db: Db, query: ProfileSlugQuery): Promise<ProfileGate | null> {
  const [row] = await profileGateQuery(db, query);
  return row ? toProfileGate(row) : null;
}

/** `getProfileGate`'s builder (unawaited, `db/bundle.ts`): the profile row by slug, at most one. Map with `toProfileGate`. */
export function profileGateQuery(db: Db, { slug }: ProfileSlugQuery) {
  return db
    .select(
      jsonFields({
        id: profiles.id,
        username: profiles.username,
        slug: profiles.slug,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        customTitle: profiles.customTitle,
        xHandle: profiles.xHandle,
        bio: profiles.bio,
        imageUrl: profiles.imageUrl,
        website: profiles.website,
        nodeType: profiles.nodeType,
        xFollowerCount: profiles.xFollowerCount,
        pageConfig: profiles.pageConfig,
        socialLinks: profiles.socialLinks,
        categories: profiles.categories,
        tags: profiles.tags,
        supabaseUserId: profiles.supabaseUserId,
        dynamicUserId: profiles.dynamicUserId,
        // Keyed by the slug in its own subquery: this select names one table, so Drizzle writes its columns bare.
        appeared: hasPublicAppearance(sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, slug)})`),
      }),
    )
    .from(profiles)
    .where(eq(profiles.slug, slug))
    .limit(1);
}

type GateRaw = {
  id: string;
  username: string | null;
  slug: string | null;
  firstName: string | null;
  lastName: string | null;
  customTitle: string | null;
  xHandle: string | null;
  bio: string | null;
  imageUrl: string | null;
  website: string | null;
  nodeType: string | null;
  xFollowerCount: number | null;
  pageConfig: unknown;
  socialLinks: unknown;
  categories: string[] | null;
  tags: string[] | null;
  supabaseUserId: string | null;
  dynamicUserId: string | null;
  appeared: boolean | null;
};

/** One `profileGateQuery` row (awaited or from a bundle's JSON) as the gate. */
export function toProfileGate(raw: unknown): ProfileGate {
  const row = raw as GateRaw;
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
    node_type: resolveNodeType({ nodeType: row.nodeType, followers: row.xFollowerCount, appeared: row.appeared }),
    page_config: row.pageConfig as ProfileGate["page_config"],
    social_links: row.socialLinks as ProfileGate["social_links"],
    categories: row.categories,
    tags: row.tags,
    isRegistered: Boolean(row.supabaseUserId || row.dynamicUserId),
  };
}
