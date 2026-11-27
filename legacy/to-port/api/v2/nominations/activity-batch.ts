import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import {
  loadNominationActivityBatch,
  DEFAULT_PER_NOMINATION,
  type NominationActivityRequest,
} from "@/lib/nomination/nominationActivity";
import { nominationActivityKey } from "@/lib/nomination/activityTypes";

// ============================================================================
// Nomination activity, batched
// POST: the recent activity behind many nominations in one request
// ============================================================================
//
// The card ticker's client-side counterpart to lib/nomination/nominationActivity.ts.
// The SSR surfaces (/, /explore, /speakers) read that helper directly; the fan
// dashboard is client-fetched, so it needs a route — and it needs a BATCHED one
// for the same reason the loader exists: a fan backing 50 nominations would
// otherwise make 50 requests to paint one board.
//
// Public and read-only. The activity it returns is already public on each
// nomination's own page, and the anon client is what the equivalent single-
// nomination route (/api/v2/podcasts/[id]/activity) uses, so RLS stays the
// authority on what is readable rather than this route holding a service key.

const BodySchema = z.object({
  nominations: z
    .array(
      z
        .object({
          podcast_id: z.string().uuid(),
          x_handle: z.string().min(1).optional(),
          nominee_profile_id: z.string().uuid().optional(),
        })
        .refine((n) => !!n.x_handle || !!n.nominee_profile_id, {
          message: "x_handle or nominee_profile_id required",
        }),
    )
    .min(1)
    // The same cap /api/v2/batch-vote-status carries; clients chunk past it.
    .max(50),
  per_nomination: z.number().int().min(1).max(8).optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") {
    return res
      .status(405)
      .json(errorResponse("method_not_allowed", "That request could not be completed."));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json(
        errorResponse(
          `invalid_parameters: ${parsed.error.message}`,
          "That activity request could not be read.",
        ),
      );
  }

  const requests: NominationActivityRequest[] = parsed.data.nominations.map((n) => ({
    podcastId: n.podcast_id,
    nomineeProfileId: n.nominee_profile_id ?? null,
    xHandle: n.x_handle ?? null,
  }));

  try {
    const supabase = createBackendSupabaseClient(req);
    const buckets = await loadNominationActivityBatch(supabase, requests, {
      perNomination: parsed.data.per_nomination ?? DEFAULT_PER_NOMINATION,
    });

    // Every requested pairing gets a key, so the client can tell "quiet" from
    // "never answered" without re-deriving the key form.
    const activity: Record<string, unknown[]> = {};
    for (const request of requests) {
      const key = nominationActivityKey(request);
      if (!key) continue;
      activity[key] = buckets.get(key) ?? [];
    }

    return res.status(200).json(
      successResponse(
        {
          // The snapshot every age on the client is measured against. Read once
          // here rather than per card, so two cards in one board cannot disagree
          // about what "4d ago" means.
          asOf: new Date().toISOString(),
          activity,
        },
        "Activity loaded.",
      ),
    );
  } catch (error) {
    console.error("[nominations/activity-batch] failed:", error);
    return res
      .status(500)
      .json(errorResponse("activity_batch_failed", "Recent activity could not be loaded."));
  }
}
