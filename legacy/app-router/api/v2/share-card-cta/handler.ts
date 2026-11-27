import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDb } from "@/db/client";
import { getShareCardCta } from "@/services/appConfig";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/share-card-cta
 *
 * The site-wide share-card CTA config (global defaults + per-template), read by
 * every card render in the browser (`fetchShareCardCta`), anonymous visitors'
 * included, so it is public. It holds nothing private: button words, styles and
 * the URL printed on a public image.
 *
 * A short shared cache, unlike `/api/v2/share-overrides`: this is one row read by
 * every visitor, and the admin editor previews its own draft rather than this
 * read, so a 30s lag after a save only delays cards drawn elsewhere.
 * A DB failure answers 500 so the client draws family defaults and does not cache.
 */
const CACHE_CONTROL = "public, s-maxage=30, stale-while-revalidate=60";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 240, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  try {
    const config = await getShareCardCta(await getDb());
    res.setHeader("Cache-Control", CACHE_CONTROL);
    return res.status(200).json(successResponse(config));
  } catch (error) {
    console.error("[share-card-cta GET] read failed:", error instanceof Error ? error.message : error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json(errorResponse("read_failed", "Couldn't load share card settings."));
  }
}
