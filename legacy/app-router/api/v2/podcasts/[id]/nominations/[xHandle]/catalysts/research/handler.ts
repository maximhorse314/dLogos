import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { runInBackground, submitCatalystResearch } from "@/services/opsRunner";
import { supabaseTriggerDeps, triggerCatalystResearch } from "@/services/catalystResearch";
import { isDemoMode } from "@/mocks/demo/flags";

const QuerySchema = z.object({
  id: z.string().uuid(),
  // A nominee identifier: profile slug (canonical, the only option for an X-less
  // nominee) or legacy handle. resolveNomineeIdentifier accepts either.
  xHandle: z.string().min(1),
});

/**
 * POST — "a fan reached the share step; research catalysts if this nomination needs them."
 * Public and rate limited. The real spending bound is the database: one run per
 * nomination (claim_catalyst_research) and a daily cap. A failure here never affects the
 * fan's share: the client treats it as "no pills".
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const check = await withPublicReadApi(req, res, { allowedMethods: ["POST", "OPTIONS"] });
  if (!check || !("success" in check) || !check.success) return;

  const q = QuerySchema.safeParse(req.query);
  if (!q.success) return res.status(400).json(errorResponse("invalid_parameters", "Couldn't find that nomination."));

  // Research spends money and ops-runner is out of demo scope.
  if (isDemoMode()) return res.status(200).json(successResponse({ status: "done" }));

  try {
    const nominee = await resolveNomineeIdentifier(q.data.xHandle);
    if (!nominee) return res.status(404).json(errorResponse("nomination_not_found", "Couldn't find that nomination."));

    const podcastId = q.data.id;
    const status = await triggerCatalystResearch(
      supabaseTriggerDeps(createBackendServiceRoleClient(), podcastId, nominee.id, () =>
        runInBackground(submitCatalystResearch({ podcast_id: podcastId, nominee_profile_id: nominee.id })),
      ),
    );
    if (status === "not_found") {
      return res.status(404).json(errorResponse("nomination_not_found", "Couldn't find that nomination."));
    }
    return res.status(200).json(successResponse({ status }));
  } catch (err) {
    console.error("[catalysts/research] trigger failed:", err);
    return res.status(500).json(errorResponse("catalyst_research_failed", "Couldn't look for people to tag right now."));
  }
}
