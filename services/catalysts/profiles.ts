import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { profiles } from "@/db/schema";
import { AppError, logEvent } from "@/lib/errors";
import { bareHandle, personName } from "@/services/profiles/identity";
import { findOrCreatePerson, type PersonRow as ProfileRow } from "@/services/profiles";
import type { CatalystPerson } from "./types";

/**
 * THE PROFILE A CATALYST IS: the one that already holds their X handle, or a new
 * reserved profile made from X. Finding a person by handle is allowed here only because the handle
 * comes from X itself (their post, or the handle ops checked on X); everything returned names the
 * person by profile id and slug.
 *
 * A new person is `profiles.findOrCreatePerson`, with the row shape catalyst research makes
 * (`ops-runner/src/people/profileResolver.ts`): node type from the follower count, no `username`. The
 * photo is always copied into our storage (`storeXPhoto`), because X photo URLs stop working when
 * people change them.
 *
 * WHERE THE PERSON COMES FROM decides what a failed lookup means:
 * - From their post (`fromPost`): X's own post data already names them and carries their
 *   photo, so the X profile lookup only adds the bio and followers and an invite never fails on it.
 * - From a handle alone (ops typed it, or swapped it into an invite link): nothing but the
 *   lookup says the account exists. A new profile is made only when X has it, so a typo makes no
 *   profile; no such account is `x_account_not_found`, a failed lookup `x_unavailable`.
 * An existing profile with no photo gets one: from the post, else from the lookup.
 */

/** The profile columns a catalyst card and page state. */
export const PERSON_COLUMNS = {
  id: profiles.id,
  slug: profiles.slug,
  xHandle: profiles.xHandle,
  firstName: profiles.firstName,
  lastName: profiles.lastName,
  imageUrl: profiles.imageUrl,
  bio: profiles.bio,
  profileType: profiles.profileType,
};

const KOL_FOLLOWERS = 10_000;

/** A person's X profile, as `services/xProfiles` `getProfile` answers it. */
export interface XProfileLike {
  name: string | null;
  bio: string | null;
  /** Full size; store it before saving it on a row. */
  avatarUrl: string | null;
  followers: number;
}

export interface CatalystProfileDeps {
  /** The X profile lookup: null when X has no such account; throws when the lookup fails. Optional. */
  getXProfile?: (handle: string) => Promise<XProfileLike | null>;
  /** `storeXPhoto` (services/profilePhotoService). */
  storePhoto: (url: string | null) => Promise<string | null>;
}

export interface CatalystAuthor {
  /** Canonical `@lowercase`. */
  handle: string;
  name?: string | null;
  avatarUrl?: string | null;
  /** Read from their post on X: the account is real whatever the lookup says. */
  fromPost?: boolean;
}

type Lookup = { ok: true; profile: XProfileLike | null } | { ok: false };

async function lookUp(deps: CatalystProfileDeps, handle: string): Promise<Lookup> {
  if (!deps.getXProfile) return { ok: true, profile: null };
  try {
    return { ok: true, profile: await deps.getXProfile(handle) };
  } catch (error) {
    logEvent("warn", "[catalysts] X profile lookup failed", { handle, error });
    return { ok: false };
  }
}

export interface PersonRow {
  id: string;
  /** NOT NULL in Postgres (a trigger fills it); demo mode's PGlite runs no trigger. */
  slug: string | null;
  xHandle: string | null;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string | null;
  bio: string | null;
  profileType?: string | null;
}

export function personOf(row: PersonRow): CatalystPerson {
  return {
    profileId: row.id,
    name: personName(row.firstName, row.lastName) || row.xHandle || "",
    handle: row.xHandle,
    slug: row.slug,
    imageUrl: row.imageUrl || null,
    bio: row.bio || null,
    hasAccount: row.profileType === "user",
  };
}

const byHandle = async (db: Db, handle: string): Promise<PersonRow | null> =>
  (await db.select(PERSON_COLUMNS).from(profiles).where(eq(profiles.xHandle, handle)).limit(1))[0] ?? null;

/** Throws `x_account_not_found` / `x_unavailable` (details: the handle) for a handle-only person X cannot vouch for. */
export async function findOrCreateCatalystProfile(
  db: Db,
  author: CatalystAuthor,
  deps: CatalystProfileDeps,
): Promise<{ person: CatalystPerson; created: boolean; /** The new profile row, to index for search (the caller's effect). */ made?: ProfileRow }> {
  const existing = await byHandle(db, author.handle);

  if (existing) {
    const row = existing;
    if (!row.imageUrl) {
      // A card without their face is the weakest card: take the post's photo, else look one up.
      const found = author.avatarUrl ?? (await lookUp(deps, author.handle).then((r) => (r.ok ? r.profile?.avatarUrl : null)));
      const stored = found ? await deps.storePhoto(found) : null;
      if (stored) {
        await db.update(profiles).set({ imageUrl: stored }).where(eq(profiles.id, row.id));
        row.imageUrl = stored;
      }
    }
    return { person: personOf(row), created: false };
  }

  const result = await lookUp(deps, author.handle);
  if (!author.fromPost && deps.getXProfile) {
    if (!result.ok) throw new AppError("x_unavailable", { details: { handle: author.handle } });
    if (!result.profile) throw new AppError("x_account_not_found", { details: { handle: author.handle } });
  }
  const found = result.ok ? result.profile : null;
  const name = found?.name?.trim() || author.name?.trim() || bareHandle(author.handle);
  const avatar = found?.avatarUrl ?? author.avatarUrl ?? null;
  const followers = found?.followers ?? 0;

  const made = await findOrCreatePerson(db, {
    name,
    xHandle: author.handle,
    imageUrl: avatar ? await deps.storePhoto(avatar) : null,
    bio: found?.bio?.trim() || null,
    nodeType: followers >= KOL_FOLLOWERS ? "kol" : "fan",
    xFollowerCount: followers,
  });
  const p = made.person;
  return {
    person: personOf({ id: p.id, slug: p.slug, xHandle: p.x_handle, firstName: p.first_name, lastName: p.last_name, imageUrl: p.image_url, bio: p.bio }),
    created: made.created,
    ...(made.created ? { made: p } : {}),
  };
}
