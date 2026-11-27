import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { profiles } from "@/db/schema";
import type { AuthUser } from "./types";

/** A profile the identity cookie (`dlogos_user`) can name. */
export type CookieProfile = { id: string; email: string; x_handle: string | null };

/**
 * Outside sign-in, the profile to restore the identity cookie for, or null to leave the cookie as
 * it is. Only a verified Supabase user (the email code, X, Google; `supabase.auth.getUser` on the
 * server) restores it, and only when the cookie is missing or names another address. Our own API
 * tokens (`signIdentityToken`) never do: they are signed from the cookie, so restoring from them
 * would renew a cookie forever. A new email-only sign-up gets its cookie from the sign-in itself.
 */
export async function identityToRestore(
  db: Db,
  { user, cookie }: { user: Pick<AuthUser, "id" | "email"> | null | undefined; cookie: { email: string } | null },
): Promise<CookieProfile | null> {
  if (!user?.id) return null;
  const sameAddress = !user.email || cookie?.email.toLowerCase() === user.email.toLowerCase();
  if (cookie && sameAddress) return null;

  const [row] = await db
    .select({ id: profiles.id, email: profiles.email, xHandle: profiles.xHandle })
    .from(profiles)
    .where(eq(profiles.supabaseUserId, user.id))
    .limit(1);
  return row?.id && row.email ? { id: row.id, email: row.email, x_handle: row.xHandle ?? null } : null;
}
