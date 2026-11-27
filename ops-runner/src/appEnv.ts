/**
 * The app's environment names, from the droplet's. ops-runner runs the app's services in process,
 * and a few of them read the app's own variable names:
 * - `NEXT_PUBLIC_SUPABASE_URL` (Storage: the profile photos `services/profilePhotoService` stores),
 *   the same project as ops-runner's `SUPABASE_URL`;
 * - `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED` (`services/webPeopleSearch`'s switch for the app's fans):
 *   campaign activation's person search ran unconditionally before ops-runner used the app's search,
 *   so it stays on here unless the droplet sets it.
 * Only fills a name the environment left unset. Imported first by `main.ts`.
 */
export function applyAppEnv(env: Record<string, string | undefined> = process.env): void {
  if (!env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_URL) env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_URL;
  env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED ??= "true";
}

applyAppEnv();
