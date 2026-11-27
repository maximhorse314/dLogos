import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { toHandle } from "./identity";
import type { PersonRow } from "./types";

/** The columns a `PersonRow` is read from. */
export const personColumns = {
  id: profiles.id,
  slug: profiles.slug,
  first_name: profiles.firstName,
  last_name: profiles.lastName,
  x_handle: profiles.xHandle,
  bio: profiles.bio,
  image_url: profiles.imageUrl,
  profile_type: profiles.profileType,
  node_type: profiles.nodeType,
  x_follower_count: profiles.xFollowerCount,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function personWhere(db: Db, where: ReturnType<typeof eq>): Promise<PersonRow | null> {
  const [row] = await db.select(personColumns).from(profiles).where(where).limit(1);
  return (row as PersonRow | undefined) ?? null;
}

/**
 * The person a URL segment or a request names (service map X9): a profile slug (canonical, always
 * holds a `-`), else an X handle (bare or `@`), else a profile id. A lookup chain, not a guess, so
 * the caller never classifies the identifier. Null when nothing matches.
 */
export async function resolvePerson(db: Db, identifier: string | null | undefined): Promise<PersonRow | null> {
  const raw = (identifier ?? "").trim();
  if (!raw) return null;
  const bySlug = await personWhere(db, eq(profiles.slug, raw.toLowerCase()));
  if (bySlug) return bySlug;
  const handle = toHandle(raw);
  const byHandle = handle ? await personWhere(db, eq(profiles.xHandle, handle)) : null;
  if (byHandle) return byHandle;
  return UUID.test(raw) ? personWhere(db, eq(profiles.id, raw)) : null;
}
