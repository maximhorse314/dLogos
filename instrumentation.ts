/**
 * Runs once per server instance, as its first request is prepared (Next 16 `register`; never during
 * `next build`). The database pool starts connecting in the background so the first request's reads
 * do not pay the connection setup (`db/pool.ts` `warmOnBoot`). Not awaited: the request never waits
 * on it or fails on it. It imports the pool alone, never `db/client`: this hook is its own module
 * graph, and Drizzle with the schema and relations evaluated here would be evaluated twice per cold
 * instance, ahead of the first request's render.
 */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  void import("@/db/pool").then(({ warmOnBoot }) => warmOnBoot(), () => undefined);
}
