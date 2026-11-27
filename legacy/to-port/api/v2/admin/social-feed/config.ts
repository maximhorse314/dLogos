import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";

const BodySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  milestoneStart: z.number().int().min(1),
  milestoneInterval: z.number().int().min(1),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["PUT"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const { podcastSlug, milestoneStart, milestoneInterval } = parsed.data;
  const xHandle = normalizeXHandle(parsed.data.xHandle);

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));

  const { data, error } = await serviceClient
    .from("campaign_social_feed_config")
    .upsert(
      { podcast_id: podcast.id, x_handle: xHandle, milestone_start: milestoneStart, milestone_interval: milestoneInterval, updated_at: new Date().toISOString() },
      { onConflict: "podcast_id,x_handle" }
    )
    .select("milestone_start, milestone_interval")
    .single();
  if (error) {
    console.error("[admin/social-feed/config] social feed config save failed", error);
    return res.status(500).json(errorResponse("social_feed_config_save_failed", "Couldn't save the config. Please try again."));
  }

  return res.status(200).json(successResponse({ milestoneStart: data.milestone_start, milestoneInterval: data.milestone_interval }));
}
