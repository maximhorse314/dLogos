import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getRecommendedNominationsForFavorites } from "@/services/nominationRecommendationService";

// Comma-separated list params, tolerant of empty/whitespace entries.
const listParam = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
  );

const QuerySchema = z.object({
  podcast_ids: listParam,
  x_handles: listParam,
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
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
    return res.status(400).json(errorResponse(message, "Couldn't load recommendations."));
  }

  const { podcast_ids: podcastIds, x_handles: xHandles, limit } = validation.data;

  try {
    const nominations = await getRecommendedNominationsForFavorites(createBackendServiceRoleClient(), {
      podcastIds,
      xHandles,
      limit,
    });

    return res.status(200).json(successResponse({ nominations }));
  } catch (error) {
    console.error("[nominations/recommended] Failed to build recommendations:", error);
    return res
      .status(500)
      .json(errorResponse("Failed to build recommendations", "Couldn't load recommendations."));
  }
}
