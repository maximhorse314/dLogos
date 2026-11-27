import type { GetServerSideProps } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { destinationFor, passthroughQuery, type AliasRow } from "@/lib/urlAliases/destination";

/**
 * GET /d/<alias> → 307 to the page's canonical URL.
 *
 * NO PAGE BODY SHIPS. Every path out of `getServerSideProps` is a redirect or a
 * 404, so the component below is never rendered; it exists because Next requires
 * a default export. The derivation helpers live in `lib/urlAliases/destination`
 * for the same reason — a page's other exports DO reach the client bundle.
 *
 * THE DESTINATION IS DERIVED, NEVER STORED. `url_aliases` holds a ROW reference,
 * and the slugs are read on every request. A stored path would rot the moment a
 * podcast or profile is renamed — and an alias that survives a rename is the
 * whole reason to have one.
 *
 * 307, NOT 308. These links are re-pointable: an admin disables one and creates
 * another, and a browser that cached a permanent redirect would keep sending
 * people to the old page with nothing we could do about it.
 *
 * MEASURED ON VERCEL: the 404's header is honoured; the REDIRECT's is not. A GSSP
 * redirect is served by the platform, which replaces Cache-Control with a bare
 * `public`, so HIT_CACHE below applies in dev and to a self-hosted build but not in
 * production. That errs safe — no s-maxage means the CDN does not cache the hop, so
 * a re-pointed alias takes effect at once, at the cost of a function call per visit.
 * The header is still set because it is correct wherever it IS honoured.
 *
 * BOTH ANSWERS SET Cache-Control EXPLICITLY, and the 404 is the one that matters:
 * `next.config.js`'s page catch-all stamps `public, max-age=3600` on this route,
 * and Next only supplies its own default when the header is ABSENT. Inheriting it
 * would cache a miss for an hour, so an alias probed before it is created (a
 * pre-announced link, a link printed ahead of setup) would keep 404ing long after
 * it went live. `no-store` on every miss; a short revalidated cache on the hit.
 *
 * The INCOMING QUERY STRING rides along, so `?ref=` attribution and campaign tags
 * survive the hop.
 */

const MISS_CACHE = "private, no-store, must-revalidate";
const HIT_CACHE = "public, s-maxage=60, stale-while-revalidate=300";

export const getServerSideProps: GetServerSideProps = async ({ params, query, res }) => {
  /** A miss must never inherit the catch-all's hour-long public cache. */
  const miss = () => {
    res.setHeader("Cache-Control", MISS_CACHE);
    return { notFound: true as const };
  };

  const raw = Array.isArray(params?.alias) ? params?.alias[0] : params?.alias;
  const alias = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!alias) return miss();

  let row: AliasRow | null = null;
  try {
    const client = createBackendServiceRoleClient();
    const { data, error } = await client
      .from("url_aliases")
      .select("entity_type, disabled, podcast:podcasts(slug), profile:profiles(slug, x_handle)")
      .eq("alias", alias)
      .maybeSingle();
    if (error) {
      console.error("[/d/alias] lookup failed:", error);
      return miss();
    }
    row = (data as unknown as AliasRow | null) ?? null;
  } catch (error) {
    console.error("[/d/alias] lookup threw:", error);
    return miss();
  }

  if (!row || row.disabled) return miss();
  const destination = destinationFor(row);
  if (!destination) return miss();

  const search = passthroughQuery(query);
  // Short, and revalidated: an alias is re-pointable, so a long cache would
  // outlive the admin's decision to move it.
  res.setHeader("Cache-Control", HIT_CACHE);
  return { redirect: { destination: search ? `${destination}?${search}` : destination, permanent: false } };
};

export default function AliasRedirect() {
  return null;
}
