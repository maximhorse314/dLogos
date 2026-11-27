import { eq, or } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ProfileAddress } from "./types";

/** Slugs, usernames and X handles are ASCII words; anything else is never looked up. */
const ADDRESS = /^@?[a-z0-9_-]+$/;

/**
 * Every column a profile URL segment can name, as the profile page resolves it: the slug (decoded,
 * trimmed, lowercase), then the username and X handle a legacy address 308s from. Null when the
 * segment cannot be an address (a dot, so never a `public/` file; any other character), so the
 * caller leaves the request to the page.
 */
export function profileAddressOf(rawSegment: string): ProfileAddress | null {
  let value = rawSegment;
  try {
    value = decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
  const slug = value.trim().toLowerCase();
  if (!ADDRESS.test(slug)) return null;
  const username = slug.replace(/^@/, "");
  return { slug, username, xHandle: `@${username}` };
}

/** Whether any profile answers the address: one indexed read over three unique columns. */
export async function hasProfileAt(db: Db, address: ProfileAddress): Promise<boolean> {
  const row = await db.query.profiles.findFirst({
    where: or(eq(profiles.slug, address.slug), eq(profiles.username, address.username), eq(profiles.xHandle, address.xHandle)),
    columns: { id: true },
  });
  return Boolean(row);
}

/**
 * The canonical slug of a profile addressed the legacy way: by username, then by X handle (a
 * username wins over another profile's handle). Null when neither names a profile. The page 308s
 * to the slug, so shared `/<username>` links and old handle links keep working.
 */
export async function findLegacyProfileSlug(db: Db, { segment }: { segment: string }): Promise<string | null> {
  const username = segment.trim().toLowerCase().replace(/^@/, "");
  if (!username) return null;
  const [byUsername] = await db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.username, username)).limit(1);
  if (byUsername) return byUsername.slug;
  const [byHandle] = await db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.xHandle, `@${username}`)).limit(1);
  return byHandle?.slug ?? null;
}
