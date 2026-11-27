import Mux from "@mux/mux-node";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";

// Self-heal pending nomination_videos rows for this nomination by querying
// Mux directly and writing back the asset/playback ids. The asset.ready
// webhook is the primary path; this fallback covers environments the
// webhook can't reach (e.g. local dev without a tunnel) and any past
// uploads that landed during a webhook outage. Limited to recent rows so
// the cost stays bounded — a popular nomination view shouldn't fan out N
// Mux calls on every read.
async function healPendingVideos(
  podcastId: string,
  scope: { nomineeProfileId: string } | { handle: string },
): Promise<void> {
  if (!process.env.MUX_TOKEN_ID || !process.env.MUX_TOKEN_SECRET) return;

  const supabase = createBackendServiceRoleClient();
  // Only consider rows from the last 24h. Older pending rows are abandoned
  // (Mux drops uploads that never started, or assets the user gave up on).
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let pendingQuery = supabase
    .from("nomination_videos")
    .select("id, mux_upload_id, mux_asset_id, status")
    .eq("podcast_id", podcastId);
  pendingQuery =
    "nomineeProfileId" in scope
      ? pendingQuery.eq("nominee_profile_id", scope.nomineeProfileId)
      : pendingQuery.ilike("x_handle", scope.handle);
  const { data: pendingRows } = await pendingQuery
    .eq("moderation_status", "approved")
    .in("status", ["pending", "processing"])
    .gte("created_at", cutoff)
    .limit(10);

  if (!pendingRows || pendingRows.length === 0) return;

  const mux = new Mux({
    tokenId: process.env.MUX_TOKEN_ID,
    tokenSecret: process.env.MUX_TOKEN_SECRET,
  });

  await Promise.allSettled(
    pendingRows.map(async (row) => {
      try {
        let assetId = row.mux_asset_id as string | null;
        if (!assetId && row.mux_upload_id) {
          const upload = await mux.video.uploads.retrieve(row.mux_upload_id);
          assetId = upload.asset_id ?? null;
          if (assetId) {
            await supabase
              .from("nomination_videos")
              .update({
                mux_asset_id: assetId,
                status: "processing",
                updated_at: new Date().toISOString(),
              })
              .eq("id", row.id);
          }
        }
        if (!assetId) return;

        const asset = await mux.video.assets.retrieve(assetId);
        if (asset.status === "ready") {
          const playbackId = asset.playback_ids?.find(
            (p) => p.policy === "public",
          )?.id;
          const duration = asset.duration ? Math.round(asset.duration) : null;
          await supabase
            .from("nomination_videos")
            .update({
              mux_playback_id: playbackId,
              status: "ready",
              duration_seconds: duration,
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
        } else if (asset.status === "errored") {
          await supabase
            .from("nomination_videos")
            .update({
              status: "error",
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
        }
      } catch (err) {
        console.warn("[videos GET] heal failed for row", row.id, err);
      }
    }),
  );
}

// ============================================================================
// Nomination Videos API
// GET: List videos for a nomination (approved for public, all for admin)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

const PaginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(50).default(12),
  featured_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
});

interface NominationVideo {
  id: string;
  podcast_id: string;
  x_handle: string;
  media_type: "video" | "audio";
  mux_playback_id: string | null;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  is_featured: boolean;
  created_at: string;
  signature?: {
    display_name: string;
    is_public: boolean;
    signer?: {
      id: string;
      avatar_url: string | null;
    } | null;
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Only allow GET for public video list
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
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

  // Resolve the [xHandle] segment slug-or-handle to a nominee profile so reads
  // scope by nominee_profile_id (the canonical FK). Keep a handle-shaped
  // fallback ONLY when the resolver misses, mirroring the comment.ts template.
  const nomineeProfile = await resolveNomineeIdentifier(xHandle);
  const normalizedHandle = formatTwitterHandle(xHandle);
  const scope: { nomineeProfileId: string } | { handle: string } | null =
    nomineeProfile
      ? { nomineeProfileId: nomineeProfile.id }
      : normalizedHandle
        ? { handle: normalizedHandle }
        : null;

  if (method === "GET") {
    try {
      const paginationResult = PaginationSchema.safeParse(req.query);
      if (!paginationResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(
              `Invalid pagination parameters: ${paginationResult.error.message}`
            )
          );
      }

      const { page, limit, featured_only } = paginationResult.data;
      const offset = (page - 1) * limit;

      // Unresolvable segment (resolver miss + not handle-shaped) => no such
      // nomination; return an empty page rather than a bogus filter.
      if (!scope) {
        return res.status(200).json(
          successResponse({
            videos: [],
            pagination: {
              page,
              limit,
              total: 0,
              totalPages: 0,
              hasMore: false,
            },
          })
        );
      }

      // Self-heal any pending rows for this nomination by reconciling them
      // against Mux's API before we read. Bounded to recent rows so this
      // doesn't balloon Mux API usage on popular pages — the heal exits
      // immediately when there are no candidates.
      await healPendingVideos(podcastId, scope);

      // Build query - only return approved videos
      let query = supabase
        .from("nomination_videos")
        .select(
          `
          id,
          podcast_id,
          x_handle,
          signature_id,
          media_type,
          mux_playback_id,
          status,
          duration_seconds,
          thumbnail_url,
          is_featured,
          created_at,
          nomination_signatures!signature_id (
            display_name,
            is_public,
            first_name,
            last_name,
            signer:profiles!signer_id (
              id,
              image_url
            )
          )
        `,
          { count: "exact" }
        )
        .eq("podcast_id", podcastId);

      // Scope by the canonical FK when the nominee resolved; fall back to the
      // handle only when the resolver missed (mirrors comment.ts).
      query =
        "nomineeProfileId" in scope
          ? query.eq("nominee_profile_id", scope.nomineeProfileId)
          : query.ilike("x_handle", scope.handle);

      query = query
        .eq("moderation_status", "approved")
        .eq("status", "ready")
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });

      if (featured_only) {
        query = query.eq("is_featured", true);
      }

      const { data: videos, error: videosError, count } = await query.range(
        offset,
        offset + limit - 1
      );

      if (videosError) {
        console.error("Error fetching videos:", videosError);
        return res
          .status(500)
          .json(errorResponse("fetch_videos_failed", "Couldn't fetch videos. Please try again."));
      }

      // Transform videos for public API response
      const transformedVideos: NominationVideo[] = (videos || []).map((video) => {
        // Type assertion for the joined signature data. Supabase returns the
        // nested `signer` profile either as an object (single FK match) or
        // as a 1-element array depending on the relationship inference, so
        // we normalize both shapes to a single optional object.
        type RawSigner = { id: string; image_url: string | null } | null;
        const signature = video.nomination_signatures as unknown as {
          display_name: string;
          is_public: boolean;
          first_name: string;
          last_name: string;
          signer?: RawSigner | RawSigner[];
        } | null;

        const rawSigner = signature?.signer;
        const signerObj: RawSigner =
          Array.isArray(rawSigner) ? rawSigner[0] ?? null : rawSigner ?? null;

        return {
          id: video.id,
          podcast_id: video.podcast_id,
          x_handle: video.x_handle,
          media_type: (video as any).media_type || "video",
          mux_playback_id: video.mux_playback_id,
          duration_seconds: video.duration_seconds,
          thumbnail_url: video.thumbnail_url,
          is_featured: video.is_featured || false,
          created_at: video.created_at,
          signature: signature
            ? {
                display_name: signature.is_public
                  ? signature.display_name
                  : "Anonymous",
                is_public: signature.is_public,
                // Only expose the avatar when the signer marked themselves
                // public — otherwise the hexagon falls back to initials.
                signer:
                  signature.is_public && signerObj
                    ? {
                        id: signerObj.id,
                        avatar_url: signerObj.image_url,
                      }
                    : null,
              }
            : undefined,
        };
      });

      const totalPages = Math.ceil((count || 0) / limit);

      return res.status(200).json(
        successResponse({
          videos: transformedVideos,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages,
            hasMore: page < totalPages,
          },
        })
      );
    } catch (error) {
      console.error("Videos GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
