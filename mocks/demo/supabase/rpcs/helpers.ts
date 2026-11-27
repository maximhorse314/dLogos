// Shared bits for rpc handlers. Handlers are shape-faithful, math-approximate:
// they replicate what consumers destructure, not the SQL.
import type { Row } from "../../store";

/** Loose equality matching the builder's semantics ("5" == 5). */
export function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

/** Canonical @lowercase handle; some rpc callers pass handles without @. */
export function atLower(h: unknown): string | null {
  if (typeof h !== "string" || !h.trim()) return null;
  const raw = h.trim().toLowerCase();
  return raw.startsWith("@") ? raw : `@${raw}`;
}

/**
 * Does a nomination_signatures row match the rpc's nominee filter?
 * p_nominee_profile_id wins; p_x_handle matches case-insensitively with or
 * without the @; neither = no nominee filter.
 */
export function matchesNominee(sig: Row, args: Record<string, unknown>): boolean {
  if (args.p_nominee_profile_id) return eq(sig.nominee_profile_id, args.p_nominee_profile_id);
  const handle = atLower(args.p_x_handle);
  if (handle) return atLower(sig.x_handle) === handle;
  return true;
}

/** Rows created within the last N days of the newest row (approx of prod's period math). */
export function withinDays(rows: Row[], days: number): number {
  if (rows.length === 0) return 0;
  const newest = rows.map((r) => String(r.created_at ?? "")).sort().pop()!;
  const cutoff = new Date(new Date(newest).getTime() - days * 86400_000).toISOString();
  return rows.filter((r) => String(r.created_at ?? "") >= cutoff).length;
}

/** Profile row -> the UserIdentity subset the UI reads. */
export function toUserIdentity(p: Row): Row {
  return {
    id: p.id,
    slug: p.slug ?? null,
    x_handle: p.x_handle ?? null,
    first_name: p.first_name ?? null,
    last_name: p.last_name ?? null,
    username: p.username ?? null,
    image_url: p.image_url ?? null,
    bio: p.bio ?? null,
    x_follower_count: p.x_follower_count ?? null,
    custom_title: p.custom_title ?? null,
  };
}
