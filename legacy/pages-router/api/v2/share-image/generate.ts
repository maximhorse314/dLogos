/**
 * POST /api/v2/share-image/generate
 *
 * Orchestrates share image generation:
 * 1. Check Supabase Storage cache (HEAD) — return immediately if exists.
 * 2. If not cached, POST to Go service /generate/{type} — returns a requestId.
 * 3. Return { imageUrl (expected), cached, requestId } to the client.
 *
 * The client polls /api/v2/share-image/status?requestId=xxx until the Go
 * job completes and the image is in Supabase.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import {
  getGuestShareImageUrl,
  getPodcastShareImageUrl,
  getSpeakerShareImageUrl,
  isValidShareParam,
} from "@/lib/share-templates";
import { toShareParamCode } from "@/lib/share-templates/config";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

// ─── Input Schema ────────────────────────────────────────────────────────────
// Lean body — only identifiers and tone. The Go service (via /og SSR page)
// fetches the actual data (names, images, vote count) from Supabase.

const BodySchema = z.object({
  templateId: z.enum([
    "guest_share",
    "speaker_share",
    "topic_share",
    "podcast_share",
  ]),
  toneId: z.enum(["casual", "thoughtful", "rally", "hype", "default"]).optional(),
  hash: z
    .string()
    .regex(/^[0-9a-f]{8}$/i, "hash must be 8 hex chars")
    .optional(),
  // Identifiers — Go passes these as query params to /og (html renderer)
  // or used directly for overlay renderer (default tone)
  podcastSlug: z.string().min(1).optional(),
  xHandle: z.string().min(1).optional(),
  customText: z.string().max(200).optional(),
});

// ─── Image Existence Check ───────────────────────────────────────────────────

async function imageExistsInStorage(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

// ─── Go Service Call ─────────────────────────────────────────────────────────

async function requestImageGeneration(
  templateType: string,
  props: Record<string, unknown>,
): Promise<{ requestId: string | null; duplicate: boolean }> {
  const baseUrl = process.env.IMAGE_GENERATOR_BASE_URL;
  const apiKey = process.env.IMAGE_GENERATOR_API_KEY;

  if (!baseUrl || !apiKey) {
    console.error("[share-image/generate] IMAGE_GENERATOR env vars not set");
    return { requestId: null, duplicate: false };
  }

  try {
    const res = await fetch(`${baseUrl}/generate/${templateType}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(props),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error(
        `[share-image/generate] Service error ${res.status}:`,
        text,
      );
      return { requestId: null, duplicate: false };
    }

    const json = await res.json();
    return {
      requestId: json.requestId ?? null,
      duplicate: json.duplicate ?? false,
    };
  } catch (err) {
    console.error("[share-image/generate] Request failed:", err);
    return { requestId: null, duplicate: false };
  }
}

// ─── Handler ─────────────────────────────────────────────────────────────────

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
) {
  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    return res.status(400).json(errorResponse(`Invalid request: ${msg}`));
  }

  const body = parsed.data;
  const toneId = body.toneId ?? "default";

  // ── Default tone → overlay renderer ──────────────────────────────────────
  if (toneId === "default") {
    return handleDefaultTone(req, res, body);
  }

  // ── Other tones → html/navigation renderer ────────────────────────────────

  // Determine the filename / templateParam
  const templateParam = body.hash
    ? body.hash
    : toShareParamCode(body.templateId, toneId);

  if (!isValidShareParam(templateParam)) {
    return res.status(400).json(errorResponse("Invalid templateParam"));
  }

  // Build the expected storage URL
  let imageUrl: string | null = null;
  if (
    body.templateId === "guest_share" &&
    body.podcastSlug &&
    body.xHandle
  ) {
    imageUrl = getGuestShareImageUrl(
      body.podcastSlug,
      body.xHandle,
      templateParam,
    );
  }

  if (!imageUrl) {
    return res
      .status(400)
      .json(
        errorResponse(
          "Missing required identifiers (podcastSlug, xHandle) for guest_share",
        ),
      );
  }

  // Check Supabase Storage cache
  const cached = await imageExistsInStorage(imageUrl);
  if (cached) {
    return res
      .status(200)
      .json(successResponse({ imageUrl, cached: true, templateParam }));
  }

  // Submit to Go service — lean props (identifiers + tone only)
  const { requestId, duplicate } = await requestImageGeneration(
    body.templateId,
    {
      podcastSlug: body.podcastSlug,
      xHandle: body.xHandle,
      toneId,
      templateParam,
      customText: body.customText,
    },
  );

  return res.status(202).json(
    successResponse({
      imageUrl,
      cached: false,
      templateParam,
      requestId,
      duplicate,
    }),
  );
}

// ─── Default Tone Handler (overlay renderer) ──────────────────────────────────

type ParsedBody = {
  templateId: "guest_share" | "speaker_share" | "topic_share" | "podcast_share";
  podcastSlug?: string;
  xHandle?: string;
};

async function handleDefaultTone(
  _req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  body: ParsedBody,
) {
  const templateParam = toShareParamCode(body.templateId, "default");

  // Build expected storage URL
  let imageUrl: string | null = null;
  if (body.templateId === "guest_share" && body.podcastSlug && body.xHandle) {
    imageUrl = getGuestShareImageUrl(body.podcastSlug, body.xHandle, templateParam);
  } else if (body.templateId === "podcast_share" && body.podcastSlug) {
    imageUrl = getPodcastShareImageUrl(body.podcastSlug, templateParam);
  } else if (body.templateId === "speaker_share" && body.xHandle) {
    imageUrl = getSpeakerShareImageUrl(body.xHandle, templateParam);
  }

  if (!imageUrl) {
    return res.status(400).json(errorResponse("Missing required identifiers for default tone"));
  }

  // HEAD-check Supabase Storage
  const cached = await imageExistsInStorage(imageUrl);
  if (cached) {
    return res.status(200).json(successResponse({ imageUrl, cached: true, templateParam }));
  }

  // Fetch data from Supabase and call overlay renderer
  const supabase = createBackendSupabaseClient();
  const goRendererType = body.templateId === "guest_share"
    ? "guest-share"
    : body.templateId === "podcast_share"
    ? "podcast-share"
    : "speaker-share";

  let props: Record<string, string | undefined> = {};

  if (body.templateId === "podcast_share" && body.podcastSlug) {
    const { data: podcast } = await supabase
      .from("podcasts")
      .select("slug, name, image_url")
      .eq("slug", body.podcastSlug)
      .single();
    if (!podcast) return res.status(404).json(errorResponse("Podcast not found"));
    props = { podcastSlug: podcast.slug, podcastName: podcast.name, podcastImage: podcast.image_url ?? undefined };

  } else if (body.templateId === "guest_share" && body.podcastSlug && body.xHandle) {
    const handle = body.xHandle.replace(/^@/, "").toLowerCase();
    const [{ data: podcast }, { data: profile }] = await Promise.all([
      supabase.from("podcasts").select("slug, name, image_url").eq("slug", body.podcastSlug).single(),
      supabase.from("profiles").select("first_name, last_name, image_url").eq("x_handle", `@${handle}`).maybeSingle(),
    ]);
    if (!podcast) return res.status(404).json(errorResponse("Podcast not found"));
    const nominee = profile;
    const guestName = [nominee?.first_name, nominee?.last_name].filter(Boolean).join(" ") || handle;
    props = {
      podcastSlug: podcast.slug, xHandle: handle, guestName,
      guestImage: nominee?.image_url ?? undefined,
      podcastName: podcast.name, podcastImage: podcast.image_url ?? undefined,
    };

  } else if (body.templateId === "speaker_share" && body.xHandle) {
    const handle = body.xHandle.replace(/^@/, "").toLowerCase();
    const { data: profile } = await supabase.from("profiles").select("first_name, last_name, image_url").eq("x_handle", `@${handle}`).maybeSingle();
    const nominee = profile;
    const speakerName = [nominee?.first_name, nominee?.last_name].filter(Boolean).join(" ") || handle;
    props = { xHandle: handle, speakerName, speakerImage: nominee?.image_url ?? undefined };
  }

  const { requestId } = await requestImageGeneration(goRendererType, props);

  return res.status(202).json(successResponse({ imageUrl, cached: false, templateParam, requestId }));
}
