import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";

/**
 * GET /api/v2/podcasts/[id]/pledge-activity — publishable pledge rows for ONE
 * nomination (P6a U5).
 *
 * ## Why this route exists at all
 *
 * The guest page's `getServerSideProps` builds its client with
 * `createBackendSupabaseClient()` — the ANON client — and `podcast_pledges` plus
 * every pledge RPC is REVOKEd from anon. So the page's SSR activity assembly
 * CANNOT carry a pledge source, and the alternatives were: mint a service-role
 * client inside a public page's `getServerSideProps` (a privilege escalation for
 * one decorative row), grant a pledge RPC to anon (breaking the P0 convention),
 * or follow the repo's own precedent and inject client-side. The boost rows on
 * that page already do exactly the third — `{ type: "pledge", boosted: true }`
 * prepended by a `useMemo` — so pledges use the same shape and this route is the
 * source.
 *
 * CONSEQUENCE, STATED SO IT IS NOT READ AS AN OVERSIGHT: a pledge row is not in
 * the guest page's server-rendered HTML, exactly as a boost row is not today.
 *
 * ## The nominee is REQUIRED
 *
 * `get_public_pledge_activity` answers show-wide when given no nominee, and a
 * show-wide answer presented as one guest's is the defect S9 fixed on
 * `pledge-stats.ts`. Refused with a stable code rather than defaulted: a wrong
 * aggregate looks like a real number and credits one guest with the whole show.
 *
 * ## What the response says
 *
 * Rows come from `pledge_on_leaderboard`, so a backer who chose privacy is
 * ABSENT (not anonymised — an anonymous row still discloses that a pledge
 * happened at that moment on that nomination) and a declined charge is absent
 * too. The TOTAL only (D7); the RPC returns no earmark, fee or beneficiary
 * column at all.
 */

interface PledgeActivityRow {
  pledge_id: string;
  display_name: string | null;
  avatar_url: string | null;
  total_amount_cents: number | string | null;
  created_at: string;
  podcast_name: string | null;
  podcast_slug: string | null;
  nominee_name: string | null;
  nominee_slug: string | null;
  nominee_x_handle: string | null;
}

const MAX_LIMIT = 20;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ activity: PledgeActivityRow[] } | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const podcastId = req.query.id as string;
  const requestedProfileId = (req.query.nominee_profile_id as string | undefined)?.trim() || null;
  const rawHandle = (req.query.x_handle as string | undefined)?.trim() || null;
  const xHandle = formatTwitterHandle(rawHandle);
  const limit = Math.min(
    Math.max(parseInt((req.query.limit as string) ?? "", 10) || 10, 1),
    MAX_LIMIT
  );

  if (!podcastId) {
    return res
      .status(400)
      .json(errorResponse("podcast_id_required", "We could not tell which show this is for."));
  }

  // S9's guard, copied from pledge-stats.ts for the reason in the docblock.
  if (!requestedProfileId && !rawHandle) {
    return res
      .status(400)
      .json(
        errorResponse(
          "nominee_required",
          "We could not tell which nomination this activity is for."
        )
      );
  }

  try {
    const supabase = createBackendServiceRoleClient();
    const { data, error } = await supabase.rpc("get_public_pledge_activity", {
      p_limit: limit,
      p_podcast_id: podcastId,
      p_nominee_profile_id: requestedProfileId,
      // Only when we have no profile id: the RPC prefers identity and the handle
      // arm is the legacy compat path.
      p_x_handle: requestedProfileId ? null : xHandle || null,
    });

    if (error) {
      // Sanitised: the envelope's `error` crosses the network, so the driver
      // message stays in the server log.
      console.error("[pledge-activity] rpc failed:", error.message);
      return res
        .status(500)
        .json(
          errorResponse("pledge_activity_read_failed", "We could not load pledge activity right now.")
        );
    }

    // Short shared cache, matching the global feed's shape. It means a REVOKED
    // pledge can stay visible for a few seconds; that is a bounded window on a
    // decorative feed rather than anything touching the money.
    res.setHeader("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30");
    return res
      .status(200)
      .json(successResponse({ activity: (data as PledgeActivityRow[] | null) ?? [] }));
  } catch (err) {
    console.error("[pledge-activity] unexpected error:", err);
    return res
      .status(500)
      .json(errorResponse("pledge_activity_read_failed", "We could not load pledge activity right now."));
  }
}
