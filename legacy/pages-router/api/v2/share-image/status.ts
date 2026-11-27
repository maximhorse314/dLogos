/**
 * GET /api/v2/share-image/status
 *
 * Polls the Go image generator service for job status.
 *
 * Query params:
 *   requestId — Go job ID (primary path)
 *   url       — Supabase storage URL (legacy fallback — HEAD check)
 *
 * Returns:
 *   { status: "pending"|"processing"|"done"|"failed", publicUrl?: string }
 *   or { exists: boolean } for legacy url-based polling
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const { requestId, url } = req.query;

  // ── Primary path: poll Go job by requestId ──
  if (requestId && typeof requestId === "string") {
    return pollGoJob(requestId, res);
  }

  // ── Legacy fallback: HEAD check on Supabase storage URL ──
  if (url && typeof url === "string") {
    return legacyHeadCheck(url, res);
  }

  return res
    .status(400)
    .json(errorResponse("requestId or url query param is required"));
}

async function pollGoJob(
  requestId: string,
  res: NextApiResponse<ApiResponse>,
) {
  const baseUrl = process.env.IMAGE_GENERATOR_BASE_URL;
  if (!baseUrl) {
    return res
      .status(500)
      .json(errorResponse("IMAGE_GENERATOR_BASE_URL not configured"));
  }

  try {
    const response = await fetch(`${baseUrl}/jobs/${requestId}`);

    if (response.status === 404) {
      return res
        .status(404)
        .json(errorResponse("Job not found or expired"));
    }

    if (!response.ok) {
      return res
        .status(502)
        .json(errorResponse("Image generator service error"));
    }

    const json = await response.json();
    return res.status(200).json(
      successResponse({
        status: json.status,
        ...(json.publicUrl && { publicUrl: json.publicUrl }),
        ...(json.error && { error: json.error }),
      }),
    );
  } catch {
    return res
      .status(502)
      .json(errorResponse("Failed to reach image generator service"));
  }
}

async function legacyHeadCheck(
  url: string,
  res: NextApiResponse<ApiResponse>,
) {
  if (SUPABASE_URL && !url.startsWith(SUPABASE_URL)) {
    return res.status(400).json(errorResponse("Invalid storage URL"));
  }

  try {
    const response = await fetch(url, { method: "HEAD" });
    return res.status(200).json(successResponse({ exists: response.ok }));
  } catch {
    return res.status(200).json(successResponse({ exists: false }));
  }
}
