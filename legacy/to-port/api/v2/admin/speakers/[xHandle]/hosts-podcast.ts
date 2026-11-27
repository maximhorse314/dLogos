// pages/api/v2/admin/speakers/[xHandle]/hosts-podcast.ts
//
// PATCH { podcast_ids: string[] }
// Sets the shows this speaker hosts — podcast_hosts rows for the profile matching
// the handle (services/podcastHosts.setHostedPodcasts). [] clears them. Creates a
// reserved profile if none exists. Requires admin (dlogos.xyz email).

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import {
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";
import { sendServiceResult, serviceOk } from "@/lib/api/serviceResult";
import { setHostedPodcasts } from "@/services/podcasts/hosts";
import { getDb } from "@/db/client";
import { isAppError } from "@/lib/errors";

const BodySchema = z.object({
  podcast_ids: z.array(z.string().uuid()).max(20),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PATCH", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const user = await getBackendSupabaseUser(req);
  if (!user?.email || !isDLogosEmail(user.email)) {
    return res.status(403).json(errorResponse("admin_required", "Admin access required."));
  }

  const rawHandle = req.query.xHandle;
  const xHandleParam = Array.isArray(rawHandle) ? rawHandle[0] : rawHandle;
  const handleWithAt = formatTwitterHandle(xHandleParam ?? "");
  if (!handleWithAt) {
    return res.status(400).json(errorResponse("invalid_x_handle", "That speaker handle isn't valid."));
  }

  const bodyResult = BodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse("invalid_body", "That request wasn't valid — please try again."));
  }
  const { podcast_ids } = bodyResult.data;

  const service = createBackendServiceRoleClient();

  const { data: existing, error: lookupError } = await service
    .from("profiles")
    .select("id")
    .ilike("x_handle", handleWithAt)
    .limit(1)
    .maybeSingle();
  if (lookupError) {
    console.error("profiles lookup error:", lookupError);
    return res.status(500).json(errorResponse("profile_lookup_failed", "Couldn't save the hosted podcasts — please try again."));
  }
  let profileId = existing?.id as string | undefined;
  if (!profileId) {
    if (podcast_ids.length === 0) {
      return sendServiceResult(res, serviceOk({ hosted_podcasts: [] }, "Hosted podcasts cleared."));
    }
    const { data: created, error: insertError } = await service
      .from("profiles")
      .insert({ x_handle: handleWithAt.toLowerCase(), profile_type: "reserved", node_type: "kol" })
      .select("id")
      .single();
    if (insertError || !created) {
      console.error("profiles insert error:", insertError);
      return res.status(500).json(errorResponse("profile_create_failed", "Couldn't save the hosted podcasts — please try again."));
    }
    profileId = created.id as string;
  }

  try {
    const hosted = await setHostedPodcasts(await getDb(), { profileId, podcastIds: podcast_ids });
    return sendServiceResult(res, serviceOk({ hosted_podcasts: hosted }, "Hosted podcasts saved."));
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") {
      return res.status(404).json(errorResponse("podcast_not_found", "One of those podcasts no longer exists — search again."));
    }
    console.error("setHostedPodcasts failed:", error);
    return res.status(500).json(errorResponse("podcast_hosts_save_failed", "Couldn't save the hosted podcasts — please try again."));
  }
}
