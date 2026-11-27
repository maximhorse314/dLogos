/**
 * Nominee identity resolved once by guest-page getServerSideProps and threaded
 * through every fetch, query key, and URL builder. Post profiles-consolidation
 * the slug is the durable identifier; x_handle is an optional display /
 * legacy-filter attribute (null for X-less nominees).
 */
export interface ResolvedNominee {
  id: string | null;
  slug: string | null;
  x_handle: string | null;
}

export function nomineeKey(n: ResolvedNominee): string {
  if (n.slug) return n.slug;
  if (n.x_handle) return n.x_handle.replace(/^@/, "").toLowerCase();
  throw new Error("ResolvedNominee has neither slug nor x_handle");
}

export function nomineeRpcFilter(
  n: ResolvedNominee,
): { p_nominee_profile_id: string } | { p_x_handle: string } {
  if (n.id) return { p_nominee_profile_id: n.id };
  if (n.x_handle) return { p_x_handle: n.x_handle };
  throw new Error("ResolvedNominee has neither profile id nor x_handle");
}
