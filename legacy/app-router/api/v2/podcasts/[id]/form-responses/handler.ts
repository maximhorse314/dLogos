import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { readServerIdentity } from "@/utils/serverIdentity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import {
  canViewPanelResponses,
  listPanelFormResponses,
  panelResponsesCsv,
  savePanelFormResponse,
} from "@/services/podcastFormResponsesService";
import { PODCAST_EVENTS, podcastEventByFormKey } from "@/constants/podcastEvents";

/**
 * POST /api/v2/podcasts/[id]/form-responses
 *   { formKey, name, email, occupation?, involvement?, question?, questionFor?, source }
 * GET  /api/v2/podcasts/[id]/form-responses?format=csv&form=<formKey>
 *
 * A podcast event's question form (`constants/podcastEvents.ts`).
 *
 * POST needs no sign-in: people fill it in at the venue. A signed-in viewer's
 * profile id is attached from the verified identity cookie, never from the body.
 *
 * GET is the host's "Download CSV" on an event's responses page: every response
 * to that event (`form`, the first event when absent) as a file, for the same
 * viewers that page lets in (a dLogos admin or a manager of
 * this podcast), read from the same identity cookie. A plain link, so no
 * bearer token.
 *
 * The rate limit is loose on purpose: a whole venue shares one wifi IP, and the
 * limiter counts per IP (and per warm instance).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse | string>) {
  const securityCheck = await withApiSecurity(req, res as NextApiResponse<ApiResponse>, {
    allowedMethods: ["GET", "POST", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const podcastId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const identity = readServerIdentity(req);
  const client = createBackendServiceRoleClient();

  if (req.method === "POST") {
    return sendServiceResult(res, await savePanelFormResponse(client, { podcastId, body: req.body, profileId: identity?.profile_id ?? null }));
  }

  if (req.method === "GET") {
    if (req.query.format !== "csv") {
      return res.status(400).json(errorResponse("unsupported_format", "Only the CSV download is available here."));
    }
    if (!podcastId || !(await canViewPanelResponses(client, identity?.email, podcastId))) {
      return res.status(403).json(errorResponse("forbidden", "Sign in with an email that has access to this show, then try the download again."));
    }
    const event = podcastEventByFormKey(typeof req.query.form === "string" ? req.query.form : PODCAST_EVENTS[0].formKey);
    if (!event) return res.status(404).json(errorResponse("form_not_found", "That form isn't available."));
    const result = await listPanelFormResponses(client, podcastId, event.formKey);
    if (!result.body.success) return sendServiceResult(res, result);
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${event.formKey}-responses-${day}.csv"`);
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).send(panelResponsesCsv(result.body.data ?? []));
  }

  return res.status(405).json(errorResponse("method_not_allowed", "That request isn't supported."));
}
