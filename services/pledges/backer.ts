import type { SupabaseClient } from "@supabase/supabase-js";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";
import { getDb } from "@/db/client";
import { throwOnAuthOutage } from "@/services/backendAuthService";

/**
 * The backer behind a Supabase access token: the token verified with Supabase Auth (the one
 * supabase-js call left here, Auth being Supabase's), then the profile linked to that user (Drizzle).
 * Money ownership is Supabase-user keyed, so the identity cookie (which the email-only login can
 * mint) and the email JWT bridge are never accepted here. Null when the token is missing, invalid or
 * expired, or no profile is linked; `internal` when Auth cannot answer (`throwOnAuthOutage`).
 * `guard`'s `fanToken` step (`requireFan`) is its caller.
 */
export async function resolvePledgeBacker(supabase: SupabaseClient, accessToken: string | null | undefined): Promise<string | null> {
  if (!accessToken) return null;
  const { data, error } = await supabase.auth.getUser(accessToken);
  throwOnAuthOutage(error);
  if (error || !data.user?.id) return null;
  try {
    const db = await getDb();
    const [profile] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.supabaseUserId, data.user.id)).limit(1);
    return profile?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * The backer as an id a statement resolves (`IdRef`), for a server render's read of the fan's own
 * pledges: the cookie's profile, only while it is still linked to the Supabase user a deep sign-in
 * verified when the cookie was minted (`ServerIdentity.supabase_user_id`, never the email-only login),
 * the same mapping `resolvePledgeBacker` makes from a token. Null inside the statement otherwise, so the
 * read keyed by it reads nothing.
 */
export const verifiedBackerRef = (profileId: string, supabaseUserId: string): SQL =>
  sql`(select ${profiles.id} from ${profiles} where ${and(eq(profiles.id, profileId), eq(profiles.supabaseUserId, supabaseUserId))})`;
