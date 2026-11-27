import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { z } from "zod";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { listSpeakerNominations } from "@/services/speakerNominations";
import { loadHiddenNominationsOf } from "@/app/_shared/lib/hiddenNominations";

// ============================================================================
// Speaker Nominations API
// GET: Returns nominations where this speaker is nominated across ALL podcasts
// Uses nomination_signatures table — the aggregation is services/speakerNominations
// ============================================================================

const booleanQueryParam = (defaultValue: boolean = true) =>
  z.preprocess(
    (val) => val === "false" ? false : val === "true" ? true : defaultValue,
    z.boolean().default(defaultValue)
  );

const QuerySchema = z.object({
  // Slug-or-handle identifier, resolved via resolveNomineeIdentifier —
  // X-less speakers have no handle, only a slug.
  xHandle: z.string().trim().min(1, "Speaker identifier is required").max(100),
  // Pagination
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  // Signatures pagination
  limit_signatures: z.coerce.number().int().min(0).max(20).default(5),
  // Include flags
  include_signatures: booleanQueryParam(true),
  include_podcast: booleanQueryParam(true),
  // Sorting
  sort_by: z.enum(["votes", "created_at"]).default("votes"),
  sort_desc: booleanQueryParam(true),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();

  try {
    const queryResult = QuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid parameters: ${queryResult.error.issues.map(issue => issue.message).join(", ")}`)
      );
    }

    const {
      xHandle,
      page,
      limit,
      limit_signatures,
      include_signatures,
      include_podcast,
      sort_by,
      sort_desc,
    } = queryResult.data;

    // Resolve slug-or-handle to the profile; signatures are keyed by the
    // nominee_profile_id FK, which covers X-less nominees (x_handle NULL).
    const nominee = await resolveNomineeIdentifier(xHandle);
    if (!nominee) {
      return res.status(200).json(
        successResponse({
          nominations: [],
          pagination: { page, limit, total: 0, totalPages: 0, hasMore: false },
        })
      );
    }

    // A show where this nomination is hidden (`page_config.hidden`) is on no public board.
    const hidden = await loadHiddenNominationsOf("nominee", nominee.id);
    const result = await listSpeakerNominations(supabase, { ...nominee, hiddenPodcastIds: hidden.map((h) => h.podcastId) }, {
      page,
      limit,
      limitSignatures: limit_signatures,
      includeSignatures: include_signatures,
      includePodcast: include_podcast,
      sortBy: sort_by,
      sortDesc: sort_desc,
    });
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("[speaker-nominations] Error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
