import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";

const BodySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  momentKey: z.string().min(1),
  momentType: z.enum(["milestone", "comment", "video", "catalyst", "generic"]),
  status: z.enum(["new", "drafted", "shared", "dismissed"]).optional(),
  draftText: z.string().optional(),
  cardTemplateId: z.string().uuid().nullable().optional(),
  cardProps: z.record(z.unknown()).nullable().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["PATCH"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const { momentKey, momentType, status, draftText, cardTemplateId, cardProps } = parsed.data;
  const xHandle = normalizeXHandle(parsed.data.xHandle);

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", parsed.data.podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));

  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    podcast_id: podcast.id, x_handle: xHandle, moment_key: momentKey, moment_type: momentType, updated_at: now,
  };
  if (status !== undefined) {
    row.status = status;
    if (status === "shared") row.shared_at = now;
    if (status === "dismissed") row.dismissed_at = now;
  }
  if (draftText !== undefined) row.draft_text = draftText;
  if (cardTemplateId !== undefined) row.card_template_id = cardTemplateId;
  if (cardProps !== undefined) row.card_props = cardProps;
  // a draft without an explicit status counts as "drafted"
  if (status === undefined && draftText !== undefined) row.status = "drafted";

  const { data, error } = await serviceClient
    .from("campaign_social_moments")
    .upsert(row, { onConflict: "podcast_id,x_handle,moment_key" })
    .select("id, status").single();
  if (error) {
    console.error("[admin/social-feed/moments/[id]] moment update failed", error);
    return res.status(500).json(errorResponse("moment_update_failed", "Couldn't update the moment. Please try again."));
  }

  return res.status(200).json(successResponse({ id: data.id, status: data.status }));
}
