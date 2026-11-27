import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/admin-legacy/services/nomineeProfileService";
import { sortSponsorsByTier } from "@/lib/nomination/sponsorTiers";
import type { NominationSponsor } from "@/services/nominations";

const SELECT_COLS =
  "id, name, logo_url, link, accent_color, tagline, comment, metadata, sort_order";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<NominationSponsor[]>>
) {
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const podcastId = String(req.query.id ?? "");
  // The [xHandle] segment is canonical on profiles.slug and only legacy links
  // still carry a handle, so this is an identifier, not a handle.
  const identifier = String(req.query.xHandle ?? "").trim();
  if (!podcastId || !identifier) {
    return res
      .status(400)
      .json(errorResponse("missing_params", "Couldn't load sponsors for this nomination."));
  }

  // Resolve to the nominee's profile id and filter on THAT, matching
  // get_nomination_page_core and the rest of the nomination read surface. This
  // route used to filter on x_handle directly, which meant it accepted only the
  // legacy URL form and could never return a sponsor for an X-less nominee --
  // the same gap migration 20260916110000 closed on the table itself.
  //
  // Wrapped because getProfileBySlug/getProfileByXHandle THROW on a driver
  // error; unhandled, that would answer a bare 500 with none of the envelope.
  let nomineeProfileId: string | null = null;
  try {
    nomineeProfileId = (await resolveNomineeIdentifier(identifier))?.id ?? null;
  } catch (err) {
    console.error("[sponsor] nominee resolution failed:", err);
    return res
      .status(500)
      .json(errorResponse("nominee_resolution_failed", "Couldn't load sponsors. Please try again."));
  }

  // Unknown nominee answers an empty list rather than a 404: the guest page
  // still supports the legacy "handle with no profiles row" nomination, and a
  // blank strip is the correct render for it. Same choice the catalysts route
  // makes for the same reason.
  if (!nomineeProfileId) {
    return res.status(200).json(successResponse([], "No sponsors for this nomination."));
  }

  const client = createBackendSupabaseClient(req);
  const { data, error } = await client
    .from("nomination_sponsors")
    .select(SELECT_COLS)
    .eq("podcast_id", podcastId)
    .eq("nominee_profile_id", nomineeProfileId);

  if (error) {
    // The driver's message is logged, never returned: it crosses the network
    // and can carry SQL, column names and connection detail.
    console.error("[sponsor] query failed:", error);
    return res
      .status(500)
      .json(errorResponse("sponsors_load_failed", "Couldn't load sponsors. Please try again."));
  }

  // Tier ordering (gold → silver → bronze, then sort_order) lives in JS since
  // `tier` is stored inside the metadata jsonb.
  const sponsors = sortSponsorsByTier((data ?? []) as NominationSponsor[]);

  return res.status(200).json(successResponse(sponsors));
}
