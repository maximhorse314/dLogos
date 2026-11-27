import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";

interface Sharer {
  sharer_id: string | null;
  sharer_email: string | null;
  anon_id: string | null;
  display_name: string | null;
  platforms: string[];
  share_count: number;
  first_shared_at: string;
}

/**
 * Lists the distinct people who shared a given nomination campaign.
 *
 * ADMIN-ONLY: the response includes sharer emails and anonymous ids (PII), so
 * this is gated behind requireAdmin rather than withPublicReadApi. It powers the
 * "who shared" drill-down in the admin Metrics → Nominations panel.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ sharers: Sharer[] }>>
) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!gate) return;
  const { serviceClient } = gate;

  const podcastId = String(req.query.podcast_id ?? "");
  const xHandle = String(req.query.x_handle ?? "");

  if (!podcastId || !xHandle) {
    return res.status(400).json(errorResponse("podcast_id and x_handle are required"));
  }

  try {
    const { data, error } = await serviceClient.rpc("get_campaign_sharers", {
      p_podcast_id: podcastId,
      p_x_handle: xHandle,
    });

    if (error) {
      console.error("Error fetching campaign sharers:", error);
      return res.status(500).json(errorResponse("load_sharers_failed", "Couldn't load sharers. Please try again."));
    }

    return res.status(200).json(successResponse({ sharers: data ?? [] }));
  } catch (error) {
    console.error("Error fetching campaign sharers:", error);
    return res.status(500).json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
