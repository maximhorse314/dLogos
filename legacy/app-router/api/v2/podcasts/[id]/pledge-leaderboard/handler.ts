import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import type { NominationPledgeLeaderboard } from "@/interfaces/nominationPledgeLeaderboard";
import {
  toPledgeLeaderboard,
  type PledgeLeaderboardRow,
} from "@/lib/pledging/leaderboard";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/**
 * The ranked pledger board for ONE nomination (S4).
 *
 * PUBLIC on purpose, and safe to be: `get_nomination_pledge_leaderboard` filters through
 * `pledge_on_leaderboard`, so it only ever returns pledges whose backer chose to be named,
 * and it excludes anyone under a charge that did not go through. Everything here is a fact
 * that surface already publishes.
 *
 * `backer_id` IS returned, so a viewer can find themselves on the board without this route
 * needing to know who they are -- the same device `NominationBoostCard`'s rotator uses to
 * tag a row "You" (`b.profile_id === currentProfileId`). Keeping it unauthenticated is what
 * keeps it cacheable, and the ids belong to people who elected to be listed by name.
 *
 * There is deliberately no `viewer_rank`: computing it here would make the response
 * per-viewer and uncacheable to serve a number the client can read off the rows it already
 * has.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<NominationPledgeLeaderboard | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  const podcastId = req.query.id as string;
  const requestedProfileId = (req.query.nominee_profile_id as string | undefined)?.trim() || null;
  const rawIdentifier = (req.query.x_handle as string | undefined)?.trim() || null;
  const parsedLimit = parseInt(req.query.limit as string, 10);
  const limit = Math.min(Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : DEFAULT_LIMIT, MAX_LIMIT);

  if (!podcastId) {
    return res
      .status(400)
      .json(errorResponse("podcast_id_required", "We could not tell which show this is for."));
  }

  // A board is per NOMINATION. The RPC refuses a nominee-less call with 22023 rather than
  // returning a show-wide board, and this is the same refusal stated where the fan can be
  // told about it. Same reasoning as pledge-stats (S9): an empty board reads as "nobody has
  // pledged", and a show-wide one reads as this guest's backers.
  if (!requestedProfileId && !rawIdentifier) {
    return res
      .status(400)
      .json(errorResponse("nominee_required", "We could not tell which nomination this board is for."));
  }

  try {
    let nomineeProfileId: string | null = requestedProfileId;

    // Slug-first, mirroring fetchPodcastPledgeContext and pledge-stats, so one identifier
    // parameter serves a slug and a legacy handle.
    if (!nomineeProfileId && rawIdentifier) {
      const bySlug = await supabase
        .from("profiles")
        .select("id")
        .eq("slug", rawIdentifier.toLowerCase())
        .maybeSingle();
      nomineeProfileId = bySlug.data?.id ?? null;

      const xHandle = formatTwitterHandle(rawIdentifier);
      if (!nomineeProfileId && xHandle) {
        const byHandle = await supabase
          .from("profiles")
          .select("id")
          .eq("x_handle", xHandle)
          .maybeSingle();
        nomineeProfileId = byHandle.data?.id ?? null;
      }

      // An identifier we cannot resolve is an EMPTY board, not a refusal: the nomination
      // page renders this for a guest whose slug may be stale, and "no backers yet" is the
      // truthful answer for a nominee we cannot find pledges for. It is never the show-wide
      // board, which is the distinction that matters.
      if (!nomineeProfileId) {
        return res.status(200).json(successResponse({ entries: [], named_backer_count: 0 }));
      }
    }

    const { data, error } = await supabase.rpc("get_nomination_pledge_leaderboard", {
      p_podcast_id: podcastId,
      p_nominee_profile_id: nomineeProfileId,
      p_x_handle: null,
      p_limit: limit,
    });

    if (error) {
      throw error;
    }

    // Shared with the nomination page's getServerSideProps, which calls the same RPC
    // directly and has to produce the identical shape -- see `lib/pledging/leaderboard`.
    return res
      .status(200)
      .json(successResponse(toPledgeLeaderboard(data as PledgeLeaderboardRow[] | null)));
  } catch (error) {
    console.error("Error fetching nomination pledge leaderboard:", error);
    return res
      .status(500)
      .json(errorResponse("pledge_leaderboard_failed", "We could not load the backers for this nomination."));
  }
}
