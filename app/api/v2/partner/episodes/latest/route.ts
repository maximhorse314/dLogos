import { z } from "zod";
import { guardRequest, ok, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listLatestEpisodes } from "@/services/episodes";
import { PARTNER, parsePartnerInput, partnerFailure, partnerMethodNotAllowed, partnerPreflight, requirePartner } from "../_lib/partner";

/**
 * GET /api/v2/partner/episodes/latest: the discovery half of the partner episode API, recent
 * episodes of the watched shows that have a resolved full-episode video (`?include_unresolved=1`
 * for the rest). Served from our own tables (`services/episodes` `listLatestEpisodes`).
 */

const Query = z.object({
  /** ISO instant; only episodes published at or after it. Defaults to 7 days back. */
  since: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  include_unresolved: z.coerce.number().int().min(0).max(1).optional(),
});

export const OPTIONS = partnerPreflight;
export const HEAD = partnerMethodNotAllowed;
export const POST = partnerMethodNotAllowed;
export const PUT = partnerMethodNotAllowed;
export const PATCH = partnerMethodNotAllowed;
export const DELETE = partnerMethodNotAllowed;

export async function GET(request: Request) {
  try {
    await guardRequest(request, { ...PARTNER, methods: ["GET"] });
    await requirePartner(request);
    const input = parsePartnerInput(Query, Object.fromEntries(new URL(request.url).searchParams), "invalid_query", "Those query options aren't valid.");
    const reply = await callService(listLatestEpisodes, { since: input.since, limit: input.limit, includeUnresolved: input.include_unresolved === 1 }, (r) => {
      if (!r.ok) return {};
      const n = r.data.episodes.length;
      return { data: { episodes: r.data.episodes, count: n }, message: `${n} episode${n === 1 ? "" : "s"} since ${r.data.since}.` };
    });
    return toResponse(ok(reply));
  } catch (error) {
    // A failed read answers the route's own code, as it always did.
    return partnerFailure(error, "episodes_read_failed");
  }
}
