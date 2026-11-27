import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createServerTiming } from "@/utils/serverTiming";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getElasticsearchClient } from "@/services/elasticsearchClient";
import { searchNominations } from "@/services/nominationTextSearch";
import { isHidden, loadHiddenNominations } from "@/app/_shared/lib/hiddenNominations";

const QuerySchema = z.object({
  q: z.string().trim().min(2, "Query must be at least 2 characters"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(6),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const timing = createServerTiming();
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return;
  }

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const validation = QuerySchema.safeParse(req.query);
  if (!validation.success) {
    const message = validation.error.issues.map((issue) => issue.message).join(", ");
    return res.status(400).json(errorResponse(message));
  }

  const { q, page, limit } = validation.data;
  timing.mark("security");

  try {
    // A hidden nomination's page is a 404: it is never a result (the search cannot leave it out).
    const [{ nominations: found, total }, hidden] = await Promise.all([
      searchNominations(getElasticsearchClient(), createBackendServiceRoleClient(), q, { page, limit, timing }),
      loadHiddenNominations(),
    ]);
    const nominations = found.filter((n) => !isHidden(hidden, { id: n.podcast_id }, n.speaker_slug ?? n.x_handle));

    // This route fans out to both searchSpeakers and searchPodcasts and then
    // hits Supabase twice, so a repeat of the same query is the most expensive
    // thing we serve. 60s matches the podcast search branch and the index
    // refresh interval, so it adds no staleness we don't already have.
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=30");
    res.setHeader("Server-Timing", timing.header());
    return res.status(200).json(
      successResponse({
        nominations,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
          hasMore: (page - 1) * limit + limit < total,
        },
      })
    );
  } catch (error) {
    console.error("[search/nominations] Failed to search nominations:", error);
    return res.status(500).json(errorResponse("Failed to search nominations"));
  }
}
