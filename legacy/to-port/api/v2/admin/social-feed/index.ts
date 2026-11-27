import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";
import type {
  SocialMoment, SocialFeedResponse, MomentStatus, MomentType, MomentSource,
} from "@/interfaces/campaignSocialFeed";

const QuerySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  status: z.enum(["active", "new", "drafted", "shared", "dismissed", "all"]).optional().default("all"),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid query: ${parsed.error.message}`));
  const { podcastSlug, status, limit, offset } = parsed.data;
  const xHandle = normalizeXHandle(parsed.data.xHandle); // canonical lowercase no-@

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));
  const podcastId = podcast.id as string;

  const { data: cfgRow } = await serviceClient
    .from("campaign_social_feed_config")
    .select("milestone_start, milestone_interval")
    .eq("podcast_id", podcastId).eq("x_handle", xHandle).maybeSingle();
  const milestoneStart = cfgRow?.milestone_start ?? 200;
  const milestoneInterval = cfgRow?.milestone_interval ?? 100;

  const { data: autoRows, error: rpcErr } = await serviceClient.rpc("get_campaign_social_feed", {
    p_podcast_id: podcastId, p_x_handle: xHandle,
    p_milestone_start: milestoneStart, p_milestone_interval: milestoneInterval,
    p_limit: limit, p_offset: offset,
  });
  if (rpcErr) {
    console.error("[admin/social-feed/index] social feed query failed", rpcErr);
    return res.status(500).json(errorResponse("social_feed_query_failed", "Couldn't load the feed. Please try again."));
  }

  const { data: overlayRows } = await serviceClient
    .from("campaign_social_moments").select("*")
    .eq("podcast_id", podcastId).eq("x_handle", xHandle);
  const overlay = new Map<string, any>((overlayRows ?? []).map((r: any) => [r.moment_key, r]));

  const fromAuto: SocialMoment[] = (autoRows ?? []).map((r: any) => {
    const ov = overlay.get(r.moment_key);
    return {
      momentType: r.moment_type as MomentType,
      momentKey: r.moment_key,
      source: "auto" as MomentSource,
      status: (ov?.status ?? "new") as MomentStatus,
      occurredAt: r.occurred_at,
      title: r.title,
      summary: r.summary ?? null,
      payload: r.payload ?? {},
      overlayId: ov?.id ?? null,
      draftText: ov?.draft_text ?? null,
      cardTemplateId: ov?.card_template_id ?? null,
      cardProps: ov?.card_props ?? null,
      sharedAt: ov?.shared_at ?? null,
    };
  });

  const manual: SocialMoment[] = (overlayRows ?? [])
    .filter((r: any) => r.source === "manual")
    .map((r: any) => ({
      momentType: r.moment_type as MomentType,
      momentKey: r.moment_key,
      source: "manual" as MomentSource,
      status: r.status as MomentStatus,
      occurredAt: r.occurred_at ?? r.created_at,
      title: (r.payload?.headline as string) ?? (r.payload?.name as string) ?? "Manual moment",
      summary: (r.payload?.body as string) ?? (r.payload?.descriptor as string) ?? null,
      payload: r.payload ?? {},
      overlayId: r.id,
      draftText: r.draft_text ?? null,
      cardTemplateId: r.card_template_id ?? null,
      cardProps: r.card_props ?? null,
      sharedAt: r.shared_at ?? null,
    }));

  let moments = [...fromAuto, ...manual];
  if (status === "active") {
    // worklist: only un-actioned moments (excludes shared AND dismissed)
    moments = moments.filter((m) => m.status === "new" || m.status === "drafted");
  } else if (status === "all") {
    moments = moments.filter((m) => m.status !== "dismissed"); // everything except dismissed
  } else {
    moments = moments.filter((m) => m.status === status);
  }
  moments.sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? ""));

  const body: SocialFeedResponse = { moments, config: { milestoneStart, milestoneInterval } };
  return res.status(200).json(successResponse(body));
}
