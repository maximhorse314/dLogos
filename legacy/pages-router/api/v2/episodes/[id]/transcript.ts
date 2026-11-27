import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { readTranscriptPage, TRANSCRIPT_MAX_PAGE } from "@/services/episodes";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { EpisodeIdQuerySchema } from "@/schemas/episode";

const PageSchema = z.coerce.number().int().min(0).max(TRANSCRIPT_MAX_PAGE).default(0);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res
      .status(400)
      .json(errorResponse("Invalid episode ID", "We couldn't load this transcript."));
  }
  const pageResult = PageSchema.safeParse(req.query.page ?? 0);
  if (!pageResult.success) {
    return res
      .status(400)
      .json(errorResponse("Invalid page", "We couldn't load this transcript."));
  }

  const result = await readTranscriptPage(createBackendServiceRoleClient(), {
    episodeId: idValidation.data.id,
    page: pageResult.data,
  });
  if (result.body.success) {
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=600, stale-while-revalidate=3600"
    );
  }
  return sendServiceResult(res, result);
}
