import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { randomUUID } from "crypto";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";

const CatalystSchema = z.object({
  momentType: z.literal("catalyst"),
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  name: z.string().min(1),
  catalystXHandle: z.string().optional(),
  descriptor: z.string().optional(),
  imageUrl: z.string().url().optional(),
  socialUrl: z.string().url().optional(),
  alsoAddToCatalysts: z.boolean().optional().default(false),
});
const GenericSchema = z.object({
  momentType: z.literal("generic"),
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  headline: z.string().min(1),
  body: z.string().min(1),
});
const BodySchema = z.discriminatedUnion("momentType", [CatalystSchema, GenericSchema]);

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const input = parsed.data;
  const xHandle = normalizeXHandle(input.xHandle);

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", input.podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));
  const podcastId = podcast.id as string;

  const payload =
    input.momentType === "generic"
      ? { headline: input.headline, body: input.body }
      : { name: input.name, x_handle: input.catalystXHandle ? normalizeXHandle(input.catalystXHandle) : null,
          descriptor: input.descriptor ?? null, image_url: input.imageUrl ?? null, social_url: input.socialUrl ?? null };

  const { data, error } = await serviceClient
    .from("campaign_social_moments")
    .insert({
      podcast_id: podcastId, x_handle: xHandle,
      moment_key: `manual:${randomUUID()}`,
      moment_type: input.momentType, source: "manual", status: "new", payload,
    })
    .select("id").single();
  if (error) {
    console.error("[admin/social-feed/moments/index] moment create failed", error);
    return res.status(500).json(errorResponse("moment_create_failed", "Couldn't create the moment. Please try again."));
  }

  if (input.momentType === "catalyst" && input.alsoAddToCatalysts) {
    await serviceClient.from("nomination_catalysts").upsert(
      { podcast_id: podcastId, x_handle: xHandle, name: input.name,
        descriptor: input.descriptor ?? null, image_url: input.imageUrl ?? null, social_url: input.socialUrl ?? null },
      { onConflict: "podcast_id,x_handle,name" }
    );
  }

  return res.status(200).json(successResponse({ id: data.id }));
}
