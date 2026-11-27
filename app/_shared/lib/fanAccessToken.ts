/**
 * The fan's Supabase access token for a money action, read fresh per call: money ownership is
 * Supabase-user keyed, so a pledge action verifies this token rather than the identity cookie,
 * and a step can sit open long enough for a token taken at mount to expire. `@/utils/auth` is
 * imported on demand: it builds a Supabase client on import. Null when there is no session (the
 * action then answers `authentication_required`).
 */
export async function fanAccessToken(): Promise<string | null> {
  try {
    const { getFEAccessToken } = await import("@/utils/auth");
    return (await getFEAccessToken()) || null;
  } catch {
    return null;
  }
}
