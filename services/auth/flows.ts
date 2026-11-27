import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { xIdentityOf } from "@/lib/catalysts/xIdentity";
import { verifySupabaseAccessToken } from "@/services/backendAuthService";
import { bareHandle, toHandle } from "@/services/profiles/identity";
import { mergeReservedProfile, reparentPerson } from "@/services/profiles/merge";
import { sendEmailSignInCode } from "./emailCode";
import type { AuthUser } from "./types";
import {
  changedFields,
  insertProfile,
  profileByEmail,
  profileByEmailAnyCase,
  profileByHandle,
  profileById,
  profileBySupabaseUser,
  setProfile,
  type SignedInProfile,
} from "./profiles";

/**
 * THE SIGN-IN FLOWS, one function each (the `signIn` action switch is gone). Supabase Auth itself is
 * unchanged: the browser runs the email code, X and Google with Supabase; these functions take the
 * Supabase access token it ends with, verify it with Supabase (`auth.getUser`), and find, make or
 * merge the dLogos profile on Drizzle. Each answers the signed-in profile; the caller sets the
 * identity cookie. Side effects (the unconfirmed-votes capture, the welcome email) are returned as data.
 */

export type SignInOutcome = {
  profile: SignedInProfile;
  unconfirmedHandle?: string;
  /** X flows: the account already had an X handle before this sign-in (no X onboarding then). */
  hadXHandle?: boolean;
  /** This sign-in made the account: a new profile, or a reserved one adopted as a user (a sign-up). */
  newAccount: boolean;
  /** The Supabase user this sign-in verified (the identity cookie's `sb` claim, when it is the profile's linked user). */
  verifiedUserId: string;
  /**
   * This sign-in first linked the profile to a Supabase user (`supabase_user_id` was null, or the
   * profile is new): the welcome email, once per account (it replaced the `profiles_deep_login_*`
   * triggers, 2026-10-30).
   */
  firstLink: boolean;
};

/** The Supabase user an access token belongs to, verified by Supabase; `sign_in` without one. */
export async function verifiedUser(accessToken: string | null | undefined): Promise<AuthUser> {
  if (!accessToken) throw new AppError("sign_in", { details: { reason: "no_token" } });
  const user = await verifySupabaseAccessToken(accessToken);
  if (!user) throw new AppError("sign_in", { details: { reason: "token_rejected" } });
  return user;
}

/**
 * The X handle Supabase verified for this user (`@lowercase`), or null: from the user's X identity
 * (`identity_data`, written by GoTrue from X's answer), never `user_metadata`, which any user can
 * rewrite with `auth.updateUser`.
 */
const verifiedHandle = (user: AuthUser): string | null => xIdentityOf(user)?.handle ?? null;

/** A handle-holder that never signed in had votes recorded before they joined: worth one analytics event. */
const unconfirmedOf = (holder: SignedInProfile | null, handle: string) =>
  holder && !holder.supabase_user_id && !holder.dynamic_user_id ? { unconfirmedHandle: handle } : {};

type Names = { firstName?: string | null; lastName?: string | null; imageUrl?: string | null };

/**
 * The email-only (shallow) sign-in. A new address gets a low-trust profile (and, from the caller,
 * its identity cookie). An address that already has a profile gets no identity: the email code is
 * sent to it instead, so only the inbox's owner can become that profile.
 */
export async function signInEmailOnly(
  db: Db,
  input: { email: string; origin: string } & Names,
): Promise<{ profile: SignedInProfile } | { codeSentTo: string }> {
  const email = input.email.trim().toLowerCase();
  if (await profileByEmailAnyCase(db, email)) {
    // Names typed here are not the owner's: nothing typed is stored on their account.
    await sendEmailSignInCode(db, {
      email,
      redirectTo: `${input.origin}/auth/callback`,
      metadata: { brand_origin: new URL(input.origin).hostname },
    });
    return { codeSentTo: email };
  }
  const profile = await insertProfile(db, { email, firstName: input.firstName || null, lastName: input.lastName || null, imageUrl: input.imageUrl || null });
  return { profile };
}

/**
 * The email code and Google: a verified Supabase email user. Finds the user's own profile, else the
 * profile with that address (an address changed in Auth must never make a second profile), or makes it.
 */
export async function signInEmailCode(db: Db, input: { accessToken: string } & Names): Promise<SignInOutcome> {
  const user = await verifiedUser(input.accessToken);
  if (!user.email) throw new AppError("sign_in", { details: { reason: "no_email" } });
  const existing = (await profileBySupabaseUser(db, user.id)) ?? (await profileByEmail(db, user.email));
  if (existing) {
    const profile = await setProfile(db, existing.id, changedFields(existing, { supabaseUserId: user.id, firstName: input.firstName, lastName: input.lastName, imageUrl: input.imageUrl }));
    return { profile, newAccount: false, verifiedUserId: user.id, firstLink: !existing.supabase_user_id };
  }
  const profile = await insertProfile(db, { email: user.email, supabaseUserId: user.id, firstName: input.firstName || null, lastName: input.lastName || null, imageUrl: input.imageUrl || null });
  return { profile, newAccount: true, verifiedUserId: user.id, firstLink: true };
}

/**
 * X for someone not signed in (a new user's deep login). The handle is the one Supabase verified;
 * the email is the one the browser holds, and must be X's own when X shares one (`forbidden`).
 * A profile already holding the handle is adopted (a reserved one becomes a user); else a profile
 * with the address takes the handle, or a new profile is made.
 */
export async function signInX(db: Db, input: { accessToken: string; email: string } & Names): Promise<SignInOutcome> {
  const user = await verifiedUser(input.accessToken);
  const xHandle = verifiedHandle(user);
  const email = input.email.trim();
  if (!xHandle || !email) throw new AppError("invalid_input", { details: { reason: "x_handle_and_email_required" } });
  if (user.email && user.email.toLowerCase() !== email.toLowerCase()) throw new AppError("forbidden", { details: { reason: "email_mismatch" } });
  const names = { firstName: input.firstName, lastName: input.lastName, imageUrl: input.imageUrl };

  const holder = await profileByHandle(db, xHandle);
  if (holder) {
    // A profile we made from X has no email; it takes the one X verified, unless another profile holds it.
    const verifiedEmail = user.email?.trim().toLowerCase();
    const adoptEmail = !holder.email && verifiedEmail && !(await profileByEmailAnyCase(db, verifiedEmail)) ? verifiedEmail : null;
    const set = { ...changedFields(holder, { supabaseUserId: user.id, ...names, email: adoptEmail }), ...(holder.profile_type === "reserved" ? { profileType: "user" } : {}) };
    // "Had X already" means this person's own account did (a scraped profile they now adopt did not).
    const wasTheirs = holder.supabase_user_id === user.id || (!!user.email && holder.email === user.email);
    return { profile: await setProfile(db, holder.id, set), ...unconfirmedOf(holder, xHandle), hadXHandle: wasTheirs, newAccount: holder.profile_type === "reserved", verifiedUserId: user.id, firstLink: !holder.supabase_user_id };
  }

  const byEmail = await profileByEmail(db, email);
  if (byEmail?.x_handle) {
    // That address already has another X: this X gets a profile of its own, with no email.
    return {
      profile: await insertProfile(db, { xHandle, supabaseUserId: user.id, firstName: names.firstName || null, lastName: names.lastName || null, imageUrl: names.imageUrl || null }),
      hadXHandle: true,
      newAccount: true,
      verifiedUserId: user.id,
      firstLink: true,
    };
  }
  if (byEmail) {
    return {
      hadXHandle: false,
      newAccount: false,
      verifiedUserId: user.id,
      firstLink: !byEmail.supabase_user_id,
      profile: await setProfile(db, byEmail.id, {
        xHandle,
        supabaseUserId: user.id || byEmail.supabase_user_id,
        firstName: names.firstName || byEmail.first_name,
        lastName: names.lastName || byEmail.last_name,
        imageUrl: names.imageUrl || byEmail.image_url,
      }),
    };
  }
  return {
    profile: await insertProfile(db, { email, xHandle, supabaseUserId: user.id, firstName: names.firstName || null, lastName: names.lastName || null, imageUrl: names.imageUrl || null }),
    hadXHandle: false,
    newAccount: true,
    verifiedUserId: user.id,
    firstLink: true,
  };
}

/**
 * X for someone already signed in by email (the claim): the profile `profileId` takes the X handle
 * Supabase verified. The caller must own the profile (its Supabase user, address or handle). A
 * reserved profile holding the handle is folded in (its votes and content move here); an account
 * holding it with another address refuses (`x_already_linked`); a profile already linked to another X
 * refuses (`other_x_linked`).
 */
export async function claimX(db: Db, input: { accessToken: string; profileId: string } & Names): Promise<SignInOutcome> {
  const user = await verifiedUser(input.accessToken);
  const xHandle = verifiedHandle(user);
  if (!xHandle) throw new AppError("sign_in", { details: { reason: "no_x" } });
  const mine = await profileById(db, input.profileId);
  if (!mine) throw new AppError("not_found", { details: { profileId: input.profileId } });
  const owns =
    mine.supabase_user_id === user.id || (!!user.email && mine.email === user.email) || (!!mine.x_handle && bareHandle(mine.x_handle) === bareHandle(xHandle));
  if (!owns) throw new AppError("forbidden", { details: { reason: "not_owner" } });

  if (mine.x_handle) {
    if (mine.x_handle.toLowerCase() === xHandle) return { profile: mine, hadXHandle: true, newAccount: false, verifiedUserId: user.id, firstLink: false };
    throw new AppError("other_x_linked", { details: { linked: mine.x_handle } });
  }

  const linked = {
    xHandle,
    supabaseUserId: user.id || mine.supabase_user_id,
    firstName: input.firstName || mine.first_name,
    lastName: input.lastName || mine.last_name,
    imageUrl: input.imageUrl || mine.image_url,
  };
  const firstLink = !mine.supabase_user_id;
  const holder = await profileByHandle(db, xHandle);
  if (!holder) return { profile: await setProfile(db, mine.id, linked), hadXHandle: false, newAccount: false, verifiedUserId: user.id, firstLink };
  if (holder.email && holder.email !== mine.email) throw new AppError("x_already_linked", { details: { xHandle } });

  if (holder.profile_type === "reserved") {
    await mergeReservedProfile(db, {
      fromId: holder.id,
      toId: mine.id,
      survivorSet: {
        ...linked,
        ...(!mine.bio && holder.bio ? { bio: holder.bio } : {}),
        ...(!mine.x_follower_count && holder.x_follower_count ? { xFollowerCount: holder.x_follower_count } : {}),
      },
      onlyReserved: true,
    });
  } else {
    // A user row with no other address holds the handle: it is removed and this profile takes it
    // (behaviour kept from before the consolidation; docs/features/auth/tech-debt.md).
    await db.transaction(async (tx) => {
      const t = tx as unknown as Db;
      await t.delete(profiles).where(eq(profiles.id, holder.id));
      await t.update(profiles).set(linked).where(eq(profiles.id, mine.id));
    });
  }
  return { profile: (await profileById(db, mine.id))!, ...unconfirmedOf(holder, xHandle), hadXHandle: false, newAccount: false, verifiedUserId: user.id, firstLink };
}

/**
 * THE HANDLE TAKEOVER (`linkX`): the profile `mine` takes `xHandle`. No other profile holds it:
 * `mine` takes `set`. One does: both with an
 * address refuses (`x_already_linked`); mine without an address folds into the holder (it survives,
 * keeping the handle); mine with an address takes it over (the holder folds into mine, a reserved
 * holder lending its bio and follower count). Answers the surviving profile and the holder it met.
 */
async function takeXHandle(
  db: Db,
  { mine, xHandle, set }: { mine: SignedInProfile; xHandle: string; set: Partial<typeof profiles.$inferInsert> },
): Promise<{ survivor: SignedInProfile; holder: SignedInProfile | null }> {
  const holder = await profileByHandle(db, xHandle, mine.id);
  if (!holder) return { survivor: await setProfile(db, mine.id, set), holder: null };

  if (holder.email && mine.email) throw new AppError("x_already_linked", { details: { xHandle } });
  if (!mine.email) {
    // Mine has no address: it folds into the holder, which keeps the handle.
    await db.transaction(async (tx) => {
      const t = tx as unknown as Db;
      await reparentPerson(t, { fromId: mine.id, toId: holder.id });
      await t.delete(profiles).where(eq(profiles.id, mine.id));
    });
    return { survivor: holder, holder };
  }
  // The holder has no address and mine has one: the holder folds into mine.
  await mergeReservedProfile(db, {
    fromId: holder.id,
    toId: mine.id,
    survivorSet: {
      ...set,
      ...(holder.profile_type === "reserved" && !mine.bio && holder.bio ? { bio: holder.bio } : {}),
      ...(holder.profile_type === "reserved" && !mine.x_follower_count && holder.x_follower_count ? { xFollowerCount: holder.x_follower_count } : {}),
    },
    onlyReserved: holder.profile_type === "reserved",
  });
  return { survivor: (await profileById(db, mine.id))!, holder };
}

/**
 * Linking X from the settings (a deep-signed-in account adding X): the profile `profileId`, owned by
 * the verified Supabase user, takes the handle Supabase verified (`takeXHandle`). Answers the
 * surviving profile.
 */
export async function linkX(db: Db, input: { accessToken: string; profileId: string; imageUrl?: string | null }): Promise<SignInOutcome> {
  const user = await verifiedUser(input.accessToken);
  const xHandle = verifiedHandle(user);
  if (!xHandle) throw new AppError("sign_in", { details: { reason: "no_x" } });
  const mine = await profileById(db, input.profileId);
  if (!mine) throw new AppError("not_found", { details: { profileId: input.profileId } });
  if (mine.supabase_user_id !== user.id) throw new AppError("forbidden", { details: { reason: "not_owner" } });

  const { survivor, holder } = await takeXHandle(db, { mine, xHandle, set: { xHandle, supabaseUserId: user.id, imageUrl: input.imageUrl || mine.image_url } });
  // The profile was already this user's (checked above): never a first link.
  return { profile: survivor, ...unconfirmedOf(holder, xHandle), newAccount: false, verifiedUserId: user.id, firstLink: false };
}

