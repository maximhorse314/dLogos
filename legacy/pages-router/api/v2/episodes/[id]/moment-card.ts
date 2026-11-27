/**
 * RETIRED (share-image rebuild, 2026-10-14): `/api/v2/episodes/[id]/moment-card`, both halves. The
 * browser upload (POST) is gone: the moment card is drawn on the server (registry `episode.moment`,
 * `shareImageAction`). The og:image resolver (GET) is replaced by the episode page's own og:image
 * chain (`resolveOgImage`), so nothing calls it. Kept unbuilt.
 */
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { parseTimeParam } from "@/lib/episodes/time";
import {
  getMomentShareImagePath,
  getMomentShareImageUrl,
} from "@/lib/share-templates/storage";
import { SITE_URL } from "@/lib/seo";

const QuerySchema = z.object({ id: z.string().uuid("Invalid episode ID") });

// Card uploads are ~100-300KB jpegs; base64 inflates ~1.4x.
export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

/** Authed POST: store the client-rendered card at the deterministic path. */
async function handleUpload(
  req: NextApiRequest,
  res: NextApiResponse,
  episodeId: string,
  seconds: number
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  try {
    await getAllAuthUserProfileId(req, supabase);
  } catch (error) {
    return res.status(401).json(errorResponse("Unauthorized"));
  }

  const dataUrl: unknown = req.body?.dataUrl;
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/jpeg;base64,")) {
    return res.status(400).json(errorResponse("dataUrl must be a base64 jpeg data URL"));
  }
  const buffer = Buffer.from(dataUrl.slice("data:image/jpeg;base64,".length), "base64");
  if (buffer.length === 0 || buffer.length > 2_000_000) {
    return res.status(400).json(errorResponse("card image out of size bounds"));
  }

  const path = getMomentShareImagePath(episodeId, seconds);
  const { error } = await supabase.storage
    .from("seo-images")
    .upload(path, buffer, { contentType: "image/jpeg", upsert: true });
  if (error) {
    console.error("[moment-card] upload failed", path, error);
    return res.status(500).json(errorResponse("Failed to store card"));
  }
  return res.status(200).json(successResponse({ stored: true, path }));
}

/**
 * OG-image resolver for episode moments. 302s to the rendered quote card when
 * one exists in storage, else to the episode/podcast artwork. Deterministic
 * addressing (episodeId + whole seconds) means no lookup table: the share
 * popover uploads to the same path this route probes. Scrapers that arrive
 * before the upload get artwork; re-scrapes get the card.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const idResult = QuerySchema.safeParse({ id: req.query.id });
  if (!idResult.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idResult.data.id;
  const t = parseTimeParam(Array.isArray(req.query.t) ? req.query.t[0] : req.query.t) ?? 0;

  if (req.method === "POST") {
    return handleUpload(req, res, episodeId, t);
  }
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 120, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=60");

  // Card-if-exists: HEAD the deterministic public-storage path.
  const cardUrl = getMomentShareImageUrl(episodeId, t);
  if (cardUrl) {
    try {
      const head = await fetch(cardUrl, { method: "HEAD" });
      if (head.ok) return res.redirect(302, cardUrl);
    } catch {
      // storage unreachable — fall through to artwork
    }
  }

  // Fallback: episode artwork → podcast artwork → site logo.
  try {
    const supabase = createBackendServiceRoleClient();
    const { data } = await supabase
      .from("episodes")
      .select("image_url, podcast:podcasts(image_url)")
      .eq("id", episodeId)
      .single();
    const podcast = Array.isArray(data?.podcast) ? data?.podcast[0] : data?.podcast;
    const artwork = data?.image_url ?? podcast?.image_url;
    if (artwork) return res.redirect(302, artwork);
  } catch {
    // DB unavailable — final fallback below
  }
  return res.redirect(302, `${SITE_URL}/logo_meta.jpg`);
}
