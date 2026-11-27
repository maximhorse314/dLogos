import { permanentRedirect } from "next/navigation";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import { loadLegacyProfileSlug } from "./loaders";

/** The route's slug segment, decoded (a malformed escape is looked up as typed). */
export function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function queryString(searchParams: SearchParams): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) q.append(key, v);
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** A username or X handle in the slug position (`/<username>` rewrites here): one permanent hop
 *  to the canonical slug URL, query kept. Returns when the segment is no legacy address. Called
 *  only after the gate missed, so the query is read on the 404 path alone. */
export async function redirectLegacySegment(slug: string, searchParams: Promise<SearchParams>): Promise<void> {
  const canonicalSlug = await loadLegacyProfileSlug(slug);
  if (canonicalSlug) permanentRedirect(`/profiles/${encodeURIComponent(canonicalSlug)}${queryString(await searchParams)}`);
}
