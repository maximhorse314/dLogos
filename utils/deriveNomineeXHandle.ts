import { formatTwitterHandle } from "@/utils/utils";

/**
 * Canonical nominee X handle for handle-keyed fetches and writes.
 *
 * Guest URLs are slug-canonical — the [xHandle] route segment is a profile
 * slug, not a handle — so once a nominee is resolved the segment must be
 * ignored: an X-less nominee yields null. Fabricating "@<slug>" would match
 * no handle-keyed rows and, on writes (boost, topics), either fail the
 * canonical x_handle CHECK or auto-create a bogus reserved profile via the
 * handle-sync triggers. The route segment is only a fallback while no
 * resolved nominee is available (legacy handle URLs / pre-hydration).
 */
export function deriveNomineeXHandle(
  nominee: { x_handle?: string | null } | null | undefined,
  routeSegment: string | string[] | undefined
): string | null {
  if (nominee) return formatTwitterHandle(nominee.x_handle);
  return typeof routeSegment === "string" ? formatTwitterHandle(routeSegment) : null;
}
