import { and, eq, exists, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields } from "@/db/bundle";
import { AppError } from "@/lib/errors";

/**
 * A person's own profile: what the settings form, the onboarding and the vote form read and write.
 * The owner is the caller's verified identity (`actor`); an admin may edit any profile.
 */

/** The fields of one's own profile the forms show. */
export interface OwnProfile {
  id: string;
  slug: string;
  username: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  bio: string | null;
  x_handle: string | null;
  image_url: string | null;
  is_public: boolean;
  supabase_user_id: string | null;
  /** A reserved (scraped) profile already holds this profile's X handle: it cannot go public. */
  reservedHandleTaken: boolean;
}

/** What an owner may change. */
export interface ProfilePatch {
  first_name?: string;
  last_name?: string;
  bio?: string;
  is_public?: boolean;
  /** A file name in the avatars bucket, or a full URL. */
  image_url?: string;
  interests?: string[];
  /** Unlink X: the only change to the handle a form may make (linking runs through the X sign-in). */
  x_handle?: null;
}

const ownColumns = {
  id: profiles.id,
  slug: profiles.slug,
  username: profiles.username,
  email: profiles.email,
  first_name: profiles.firstName,
  last_name: profiles.lastName,
  bio: profiles.bio,
  x_handle: profiles.xHandle,
  image_url: profiles.imageUrl,
  is_public: profiles.isPublic,
  supabase_user_id: profiles.supabaseUserId,
};

const reservedProfile = alias(profiles, "reserved_holder");

/**
 * One's own profile; `not_found` when the identity's profile is gone. One statement: whether a reserved
 * profile holds the handle is a correlated `exists` beside the row (services.md §4: never a read keyed by
 * another read's answer).
 */
export async function getOwnProfile(db: Db, { profileId }: { profileId: string }): Promise<OwnProfile> {
  const held = exists(
    db
      .select({ one: sql`1` })
      .from(reservedProfile)
      .where(and(eq(reservedProfile.xHandle, profiles.xHandle), eq(reservedProfile.profileType, "reserved"), ne(reservedProfile.id, profiles.id))),
  );
  const [row] = await db
    .select({ ...ownColumns, reservedHandleTaken: sql<boolean>`${held}` })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  if (!row) throw new AppError("not_found", { details: { profileId } });
  return { ...row, is_public: Boolean(row.is_public), reservedHandleTaken: Boolean(row.reservedHandleTaken) };
}

/** The signed-in viewer's own account as the site's chrome draws it (name, avatar, wallet, the notifications' user). */
export interface ViewerAccount {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  username: string | null;
  slug: string | null;
  supabase_user_id: string | null;
  wallet_address: string | null;
}

/**
 * The viewer's own account (builder, `db/bundle.ts`): one row by profile id, every column aliased by its
 * `ViewerAccount` key, so the runner and a bundle (`jsonOne`) read the same row.
 */
export function viewerAccountQuery(db: Db, { profileId }: { profileId: string }) {
  return db
    .select(
      jsonFields({
        id: profiles.id,
        email: profiles.email,
        first_name: profiles.firstName,
        last_name: profiles.lastName,
        image_url: profiles.imageUrl,
        username: profiles.username,
        slug: profiles.slug,
        supabase_user_id: profiles.supabaseUserId,
        wallet_address: profiles.walletAddress,
      }),
    )
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
}

/** The viewer's own account (the identity cookie's profile id); null when that profile is gone. */
export async function getViewerAccount(db: Db, { profileId }: { profileId: string }): Promise<ViewerAccount | null> {
  const [row] = await viewerAccountQuery(db, { profileId });
  return (row as ViewerAccount | undefined) ?? null;
}

/**
 * Change a profile. Only its owner or an admin (`forbidden` otherwise). Going public needs a linked
 * X handle that no reserved profile holds (`invalid_input`, details.reason `x_handle_required` or
 * `reserved_handle`). Returns the profile as saved (its slug and username may change with the name).
 */
export async function updateProfile(
  db: Db,
  { profileId, patch, actor }: { profileId: string; patch: ProfilePatch; actor: { profileId: string | null; isAdmin?: boolean } },
): Promise<OwnProfile> {
  if (actor.profileId !== profileId && !actor.isAdmin) throw new AppError("forbidden", { details: { profileId } });
  const current = await getOwnProfile(db, { profileId });
  if (patch.is_public && !current.is_public) {
    if (!current.x_handle) throw new AppError("invalid_input", { details: { reason: "x_handle_required" } });
    if (current.reservedHandleTaken) throw new AppError("invalid_input", { details: { reason: "reserved_handle" } });
  }
  const set = {
    ...(patch.first_name !== undefined ? { firstName: patch.first_name } : {}),
    ...(patch.last_name !== undefined ? { lastName: patch.last_name } : {}),
    ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
    ...(patch.is_public !== undefined ? { isPublic: patch.is_public } : {}),
    ...(patch.image_url !== undefined ? { imageUrl: patch.image_url } : {}),
    ...(patch.interests !== undefined ? { interests: patch.interests } : {}),
    ...(patch.x_handle === null ? { xHandle: null } : {}),
  };
  if (Object.keys(set).length === 0) return current;
  const [row] = await db.update(profiles).set(set).where(eq(profiles.id, profileId)).returning(ownColumns);
  return { ...row, is_public: Boolean(row.is_public), reservedHandleTaken: current.reservedHandleTaken };
}
