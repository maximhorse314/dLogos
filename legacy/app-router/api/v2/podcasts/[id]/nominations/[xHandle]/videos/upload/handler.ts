import Mux from "@mux/mux-node";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";

// ============================================================================
// Nomination Video Upload API
// POST: Get a Mux upload URL for user testimonial video
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

const CreateUploadSchema = z.object({
  signature_id: z.string().uuid().optional(),
  media_type: z.enum(["video", "audio"]).default("video"),
});

interface CreateVideoUploadResponse {
  video_id: string;
  mux_upload_id: string;
  mux_upload_url: string;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for POST
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Limit video uploads
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle } = queryResult.data;

  // Resolve the [xHandle] route segment slug-or-handle to a nominee profile so
  // downstream queries can scope by nominee_profile_id (the canonical FK). The
  // segment is often a profile slug now — passing it to formatTwitterHandle
  // would produce a bogus "@slug" that never matches. Pass the RAW segment.
  const nomineeProfile = await resolveNomineeIdentifier(xHandle);
  if (!nomineeProfile) {
    return res.status(404).json(errorResponse("Nominee not found"));
  }

  // Verify podcast exists
  const { data: podcast, error: podcastError } = await supabase
    .from("podcasts")
    .select("id")
    .eq("id", podcastId)
    .single();

  if (podcastError || !podcast) {
    return res.status(404).json(errorResponse("Podcast not found"));
  }

  if (method === "POST") {
    try {
      const bodyResult = CreateUploadSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { signature_id, media_type } = bodyResult.data;

      // Validate signature belongs to this nomination if provided. Scope by
      // nominee_profile_id (the canonical FK) so slug-based segments and X-less
      // nominees resolve correctly.
      if (signature_id) {
        const { data: signature, error: sigError } = await supabase
          .from("nomination_signatures")
          .select("id")
          .eq("id", signature_id)
          .eq("podcast_id", podcastId)
          .eq("nominee_profile_id", nomineeProfile.id)
          .single();

        if (sigError || !signature) {
          return res
            .status(400)
            .json(errorResponse("Invalid signature ID for this nomination"));
        }
      }

      // Check MUX credentials
      if (!process.env.MUX_TOKEN_ID || !process.env.MUX_TOKEN_SECRET) {
        console.error("MUX credentials not configured");
        return res
          .status(503)
          .json(
            errorResponse("Video upload service not configured. Please contact support.")
          );
      }

      // Create MUX upload
      const mux = new Mux({
        tokenId: process.env.MUX_TOKEN_ID,
        tokenSecret: process.env.MUX_TOKEN_SECRET,
      });
      const upload = await mux.video.uploads.create({
        new_asset_settings: {
          playback_policy: ["public"],
          mp4_support: "standard",
          normalize_audio: true,
        },
        cors_origin: "*",
      });

      // Create video record in database (pending moderation). Use the
      // service-role client to bypass the `TO authenticated` INSERT policy on
      // nomination_videos — validation (podcast exists + signature belongs to
      // this nomination) has already run above, so the API route itself is
      // the gate here, not RLS. Mirrors how the signatures POST handles its
      // metadata writes.
      const serviceClient = createBackendServiceRoleClient();
      const { data: video, error: videoError } = await serviceClient
        .from("nomination_videos")
        .insert({
          podcast_id: podcastId,
          // Set the canonical FK; the sync trigger derives x_handle (NULL for
          // X-less nominees, the profile's handle otherwise).
          nominee_profile_id: nomineeProfile.id,
          signature_id: signature_id || null,
          mux_upload_id: upload.id,
          media_type: media_type,
          status: "pending",
          // Auto-approve for now — videos appear as soon as Mux marks the
          // asset ready. Flip back to "pending" when the moderation queue is
          // ready to be re-introduced.
          moderation_status: "approved",
        })
        .select("id")
        .single();

      if (videoError) {
        console.error("Error creating video record:", videoError);
        return res
          .status(500)
          .json(errorResponse("create_video_record_failed", "Couldn't create video record. Please try again."));
      }

      return res.status(201).json(
        successResponse({
          video_id: video.id,
          mux_upload_id: upload.id,
          mux_upload_url: upload.url,
        } as CreateVideoUploadResponse)
      );
    } catch (error) {
      console.error("Video upload error:", error);
      return res.status(500).json(errorResponse("Error creating video upload"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
