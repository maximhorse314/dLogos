import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";

/** The profile a sign-in answers: what the browser stores and the identity cookie names. */
export interface SignedInProfile {
  id: string;
  slug: string;
  email: string | null;
  x_handle: string | null;
  supabase_user_id: string | null;
  dynamic_user_id: string | null;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  image_url: string | null;
  bio: string | null;
  x_follower_count: number | null;
  profile_type: string;
  wallet_address: string | null;
  created_at: string | null;
}

export const signedInColumns = {
  id: profiles.id,
  slug: profiles.slug,
  email: profiles.email,
  x_handle: profiles.xHandle,
  supabase_user_id: profiles.supabaseUserId,
  dynamic_user_id: profiles.dynamicUserId,
  first_name: profiles.firstName,
  last_name: profiles.lastName,
  username: profiles.username,
  image_url: profiles.imageUrl,
  bio: profiles.bio,
  x_follower_count: profiles.xFollowerCount,
  profile_type: profiles.profileType,
  wallet_address: profiles.walletAddress,
  created_at: profiles.createdAt,
};

async function one(db: Db, where: SQL | undefined): Promise<SignedInProfile | null> {
  const [row] = await db.select(signedInColumns).from(profiles).where(where).limit(1);
  return (row as SignedInProfile | undefined) ?? null;
}

/** The profile holding this address exactly (the code-verified flows). */
export const profileByEmail = (db: Db, email: string) => one(db, eq(profiles.email, email));

/** The profile holding this address in any letter case (the email-only flow). */
export const profileByEmailAnyCase = (db: Db, email: string) => one(db, sql`lower(${profiles.email}) = ${email.toLowerCase()}`);

export const profileByHandle = (db: Db, xHandle: string, exceptId?: string) =>
  one(db, exceptId ? and(eq(profiles.xHandle, xHandle), ne(profiles.id, exceptId)) : eq(profiles.xHandle, xHandle));

export const profileById = (db: Db, id: string) => one(db, eq(profiles.id, id));

export const profileBySupabaseUser = (db: Db, supabaseUserId: string) => one(db, eq(profiles.supabaseUserId, supabaseUserId));

/** The identity a request carries (`utils/authServer`): the first that is present picks the profile. */
export interface AuthIdentity {
  profileId?: string | null;
  supabaseUserId?: string | null;
  dynamicUserId?: string | null;
  email?: string | null;
}

/**
 * The profile id for a request's identity: by our own token's profile id, else the Supabase user,
 * else the Dynamic user, else the address. Null unless exactly one profile matches.
 */
export async function findAuthProfileId(db: Db, identity: AuthIdentity): Promise<string | null> {
  const where = identity.profileId
    ? eq(profiles.id, identity.profileId)
    : identity.supabaseUserId
      ? eq(profiles.supabaseUserId, identity.supabaseUserId)
      : identity.dynamicUserId
        ? eq(profiles.dynamicUserId, identity.dynamicUserId)
        : identity.email
          ? eq(profiles.email, identity.email)
          : undefined;
  if (!where) return null;
  const rows = await db.select({ id: profiles.id }).from(profiles).where(where).limit(2);
  return rows.length === 1 ? rows[0].id : null;
}

export async function insertProfile(db: Db, values: Partial<typeof profiles.$inferInsert>): Promise<SignedInProfile> {
  const [row] = await db
    .insert(profiles)
    .values({ ...values, slug: values.slug ?? sql`null` } as typeof profiles.$inferInsert)
    .returning(signedInColumns);
  return row as SignedInProfile;
}

export async function setProfile(db: Db, id: string, set: Partial<typeof profiles.$inferInsert>): Promise<SignedInProfile> {
  if (Object.keys(set).length === 0) return (await profileById(db, id))!;
  const [row] = await db.update(profiles).set(set).where(eq(profiles.id, id)).returning(signedInColumns);
  return row as SignedInProfile;
}

/** The columns a sign-in may refresh: each one given and different from the row's. */
export function changedFields(
  existing: SignedInProfile,
  given: { supabaseUserId?: string | null; xHandle?: string | null; firstName?: string | null; lastName?: string | null; imageUrl?: string | null; email?: string | null },
): Partial<typeof profiles.$inferInsert> {
  const set: Partial<typeof profiles.$inferInsert> = {};
  if (given.supabaseUserId && existing.supabase_user_id !== given.supabaseUserId) set.supabaseUserId = given.supabaseUserId;
  if (given.xHandle && existing.x_handle !== given.xHandle) set.xHandle = given.xHandle;
  if (given.firstName && existing.first_name !== given.firstName) set.firstName = given.firstName;
  if (given.lastName && existing.last_name !== given.lastName) set.lastName = given.lastName;
  if (given.imageUrl && existing.image_url !== given.imageUrl) set.imageUrl = given.imageUrl;
  if (given.email && existing.email !== given.email) set.email = given.email;
  return set;
}
