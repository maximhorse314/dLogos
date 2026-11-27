import { callService } from "@/lib/services/callService";
import { findAlias } from "@/services/shareLinks";
import { destinationFor, passthroughQuery, type AliasRow } from "@/lib/urlAliases/destination";

/**
 * `/d/<alias>`'s lookup, split into the pure decision (`aliasDestination`, `resolveAlias`) and the
 * one read (`lookupAlias`, `services/shareLinks` on Drizzle) so the decision is testable without a
 * database. Shared by `proxy.ts`, which answers a hit with the 307 and a miss with a real 404, and
 * the page (`app/(standalone)/d/[alias]/page.tsx`), the fallback when the proxy's read fails.
 */

/** The row for a (lowercased) alias; `null` for none. Throws when the read fails. */
export type AliasLookup = (alias: string) => Promise<AliasRow | null>;

export const lookupAlias: AliasLookup = async (alias) => (await callService(findAlias, alias)).data;

/** App Router hands a dynamic segment over still percent-encoded; Pages decoded it. */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * The destination path for `/d/<rawAlias>`, or `null` for a miss. Throws when the read fails, so
 * the proxy can tell a miss (404) from a failed read (left to the page).
 *
 * Same rules as the Pages route: the alias is trimmed and lowercased (the table only holds
 * lowercase), a blank one never touches the database, a disabled or dangling row is a miss.
 */
export async function aliasDestination(
  rawAlias: string | undefined,
  lookup: AliasLookup = lookupAlias,
): Promise<string | null> {
  const alias = typeof rawAlias === "string" ? decodeSegment(rawAlias).trim().toLowerCase() : "";
  if (!alias) return null;
  const row = await lookup(alias);
  if (!row || row.disabled) return null;
  return destinationFor(row);
}

/** The redirect target for a destination: the visitor's query rides along minus `alias`. */
export function aliasTarget(destination: string, query: Record<string, string | string[] | undefined>): string {
  const search = passthroughQuery(query);
  return search ? `${destination}?${search}` : destination;
}

/**
 * The redirect target for `/d/<rawAlias>?<query>`, or `null` for a 404: `aliasDestination` with a
 * failed read as a miss (logged), then `aliasTarget`.
 */
export async function resolveAlias(
  rawAlias: string | undefined,
  query: Record<string, string | string[] | undefined>,
  lookup: AliasLookup = lookupAlias,
): Promise<string | null> {
  let destination: string | null;
  try {
    destination = await aliasDestination(rawAlias, lookup);
  } catch (error) {
    console.error("[/d/alias] lookup failed:", error);
    return null;
  }
  return destination ? aliasTarget(destination, query) : null;
}
