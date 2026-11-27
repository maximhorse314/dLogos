import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient, getBackendSupabaseUser, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { PodcastEmbeddedMediaQuerySchema, CreatePodcastEmbeddedMediaSchema } from "@/schemas/podcast";
import { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { isDLogosEmail } from "@/utils/utils";
import jwt from "jsonwebtoken";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";
import { getDeepAuthUserIds } from "@/utils/authServer";

/** Sibling `pagination` field on the GET response — see the deliberate
 *  envelope deviation noted at its call site. */
interface PaginationMeta {
  page: number;
  limit: number;
  total_count: number;
  total_pages: number;
}

// Compute the next order value for a new media item: simply count existing
// items in the same scope. Each show_on_* flag defines a separate list scoped
// by podcast_id / x_handle / asset_type; we take the max count across the
// lists this item will appear in. Duplicates with existing items are tolerated;
// admins can run "Fix Order" to resequence.
async function computeNextOrder(
  supabase: SupabaseClient,
  params: {
    podcast_id: string | null;
    /** Canonical nominee/speaker identity; the only key an X-less nominee has. */
    nominee_profile_id?: string | null;
    x_handle: string | null;
    asset_type: string;
    show_on_podcast: boolean;
    show_on_speaker: boolean;
    show_on_nomination: boolean;
  }
): Promise<number> {
  const fetchCount = async (
    apply: (q: any) => any
  ): Promise<number> => {
    const { count } = await apply(
      supabase
        .from("podcast_embedded_media")
        .select("*", { count: "exact", head: true })
        .eq("asset_type", params.asset_type)
    );
    return count ?? 0;
  };

  const counts: Promise<number>[] = [];
  if (params.show_on_podcast && params.podcast_id) {
    counts.push(
      fetchCount((q) => q.eq("podcast_id", params.podcast_id).eq("show_on_podcast", true))
    );
  }
  if (params.show_on_speaker && (params.nominee_profile_id || params.x_handle)) {
    counts.push(
      fetchCount((q) =>
        (params.nominee_profile_id
          ? q.eq("nominee_profile_id", params.nominee_profile_id)
          : q.eq("x_handle", params.x_handle)
        ).eq("show_on_speaker", true)
      )
    );
  }
  if (params.show_on_nomination && params.podcast_id && (params.nominee_profile_id || params.x_handle)) {
    counts.push(
      fetchCount((q) =>
        (params.nominee_profile_id
          ? q.eq("nominee_profile_id", params.nominee_profile_id)
          : q.eq("x_handle", params.x_handle)
        )
          .eq("podcast_id", params.podcast_id)
          .eq("show_on_nomination", true)
      )
    );
  }

  if (counts.length === 0) return 0;
  return Math.max(...(await Promise.all(counts)));
}

// Helper to check admin status, handling custom JWT tokens
async function checkAdminAccess(req: NextApiRequest): Promise<{ isAdmin: boolean; email: string | null }> {
  // Try standard Supabase auth first
  try {
    const supabaseUser = await getBackendSupabaseUser(req);
    if (supabaseUser?.email && isDLogosEmail(supabaseUser.email)) {
      return { isAdmin: true, email: supabaseUser.email };
    }
  } catch {
    // Continue to fallback
  }

  // Fallback: extract email from custom JWT token (email-based auth)
  const authHeader = req.headers.authorization;
  if (authHeader) {
    try {
      const token = authHeader.startsWith("Bearer ") ? authHeader.substring(7) : authHeader;
      const decoded = jwt.verify(token, process.env.SUPABASE_JWT_SECRET!) as { email?: string };
      if (decoded.email && isDLogosEmail(decoded.email)) {
        return { isAdmin: true, email: decoded.email };
      }
    } catch {
      // Token verification failed
    }
  }

  return { isAdmin: false, email: null };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastEmbeddedMedia | PodcastEmbeddedMedia[]>>
) {
  const { method } = req;
  const supabase = createBackendSupabaseClient(req);

  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else if (method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      requireAuth: true,
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  if (method === "GET") {
    try {
      // Validate query parameters
      const validationResult = PodcastEmbeddedMediaQuerySchema.safeParse(req.query);

      if (!validationResult.success) {
        return res.status(400).json(
          errorResponse(`Invalid parameters: ${validationResult.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { podcast_id, nominee_profile_id, x_handle, status, asset_type, show_on_nomination, show_on_podcast, show_on_speaker, page = 1, limit = 20 } = validationResult.data;

      // Require at least one of podcast_id or x_handle
      if (!podcast_id && !x_handle && !nominee_profile_id) {
        // nominee_profile_id counts as a scoping key: it is the only one an X-less
        // nominee has, and the preferred one for everybody else.
        return res.status(400).json(
          errorResponse("Either podcast_id, nominee_profile_id, or x_handle must be provided")
        );
      }

      // Verify podcast exists if podcast_id is provided
      if (podcast_id) {
        const { data: podcast, error: podcastError } = await supabase
          .from("podcasts")
          .select("id")
          .eq("id", podcast_id)
          .single();

        if (podcastError || !podcast) {
          return res.status(404).json(
            errorResponse("Podcast not found")
          );
        }
      }

      // Build query - handle optional fields
      // Only filter by provided parameters, don't filter by null for missing ones
      //
      // `submitter` mirrors get_podcast_page_bundle's SSR page 1: a
      // creator_id -> profiles embed, present only when it resolves (admin/
      // AI-seeded rows have none). This route serves that same section's
      // "Show more" pages 2+, so page 1 and later pages must carry the same
      // fields or the submitter/date a viewer sees on the first page would
      // disappear once they page further.
      let query = supabase
        .from("podcast_embedded_media")
        .select("*, submitter:profiles!creator_id(id, first_name, last_name, x_handle, image_url, slug)", { count: "exact" });

      if (podcast_id) {
        query = query.eq("podcast_id", podcast_id);
      }

      if (nominee_profile_id) {
        // Canonical filter. The handle stays supported for legacy callers; a caller
        // sending both gets them ANDed, which is fine because they agree.
        query = query.eq("nominee_profile_id", nominee_profile_id);
      }

      if (x_handle) {
        query = query.eq("x_handle", x_handle);
      }

      if (status && status.length > 1) {
        query = query.in("status", status);
      } else if (status && status.length === 1) {
        query = query.eq("status", status[0]);
      } else {
        // Default to approved if no status specified
        query = query.eq("status", "approved");
      }

      // Filter by asset_type — a single type uses .eq, both types uses .in so
      // 'media' and 'link' rows come back merged (each row keeps its own
      // asset_type so the client can still tab/filter). Defaults to ["media"].
      if (asset_type.length === 1) {
        query = query.eq("asset_type", asset_type[0]);
      } else {
        query = query.in("asset_type", asset_type);
      }

      // Filter by show_on_* flags if specified
      if (show_on_nomination) {
        query = query.eq("show_on_nomination", true);
      }
      if (show_on_podcast) {
        query = query.eq("show_on_podcast", true);
      }
      if (show_on_speaker) {
        query = query.eq("show_on_speaker", true);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      query = query
        .order("order", { ascending: true })
        .order("created_at", { ascending: false })
        .range(from, to);

      const { data: media, error: mediaError, count } = await query;

      if (mediaError) {
        console.error("Error fetching media:", mediaError);
        return res.status(500).json(
          errorResponse("fetch_media_failed", "Couldn't fetch media. Please try again.")
        );
      }

      const totalCount = count ?? 0;
      // DELIBERATE DEVIATION from the standard {success,data,message,error}
      // envelope: `data` stays a FLAT array (back-compat — 11 existing
      // useEmbeddedMedia callers read `data?.data` as an array) and pagination
      // is added as a SIBLING top-level field rather than nesting `data` under
      // it. Grep-marker: EMBEDDED_MEDIA_FLAT_DATA_SIBLING_PAGINATION.
      return res.status(200).json({
        ...successResponse(media || []),
        pagination: {
          page,
          limit,
          total_count: totalCount,
          total_pages: Math.max(1, Math.ceil(totalCount / limit)),
        },
      } as ApiResponse<PodcastEmbeddedMedia[]> & { pagination: PaginationMeta });
    } catch (error) {
      console.error("Error in embedded-media GET handler:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  }

  if (method === "POST") {
    try {
      const { isAdmin } = await checkAdminAccess(req);

      if (!isAdmin) {
        return res.status(403).json(
          errorResponse("Admin access required")
        );
      }

      // Use service role client for admin write operations to bypass RLS
      const adminSupabase = createBackendServiceRoleClient();

      // Validate request body
      const bodyValidation = CreatePodcastEmbeddedMediaSchema.safeParse(req.body);

      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { podcast_id, x_handle, asset_url, description, order, show_on_podcast, show_on_speaker, show_on_nomination, asset_type, post_as_dlogos } = bodyValidation.data;

      // Verify podcast exists if podcast_id is provided
      if (podcast_id) {
        const { data: podcast, error: podcastError } = await adminSupabase
          .from("podcasts")
          .select("id")
          .eq("id", podcast_id)
          .single();

        if (podcastError || !podcast) {
          return res.status(404).json(
            errorResponse("Podcast not found")
          );
        }
      }

      // Resolve order: use provided value, otherwise place at the bottom of
      // each list this item belongs to (MAX(order) + 1).
      const resolvedShowOnPodcast = show_on_podcast ?? false;
      const resolvedShowOnSpeaker = show_on_speaker ?? false;
      const resolvedShowOnNomination = show_on_nomination ?? false;
      const resolvedAssetType = asset_type || "media";
      const resolvedOrder =
        order !== undefined
          ? order
          : await computeNextOrder(adminSupabase, {
              podcast_id: podcast_id || null,
              x_handle: x_handle || null,
              asset_type: resolvedAssetType,
              show_on_podcast: resolvedShowOnPodcast,
              show_on_speaker: resolvedShowOnSpeaker,
              show_on_nomination: resolvedShowOnNomination,
            });

      // Resolve creator/approver ids based on post_as_dlogos toggle.
      // Omitted = legacy null behavior (preserves back-compat with non-seeding callers).
      // true = @dlogosxyz seeder id; false = calling admin's own profile id.
      let resolvedCreatorId: string | null = null;
      let resolvedApproverId: string | null = null;
      if (post_as_dlogos !== undefined) {
        const { supabaseUserId } = await getDeepAuthUserIds(req);
        if (!supabaseUserId) {
          return res.status(401).json(errorResponse("Authentication required"));
        }
        const authorId = await resolveAuthorId(adminSupabase, post_as_dlogos, supabaseUserId);
        resolvedCreatorId = authorId;
        resolvedApproverId = authorId;
      }

      // Create media - approved by default for admin submissions
      const now = new Date().toISOString();
      const { data: media, error: mediaError } = await adminSupabase
        .from("podcast_embedded_media")
        .insert({
          podcast_id: podcast_id || null,
          x_handle: x_handle || null,
          asset_url,
          description: description || null,
          order: resolvedOrder,
          status: "approved",
          creator_id: resolvedCreatorId,
          approver_id: resolvedApproverId,
          approved_at: now,
          show_on_podcast: resolvedShowOnPodcast,
          show_on_speaker: resolvedShowOnSpeaker,
          show_on_nomination: resolvedShowOnNomination,
          asset_type: resolvedAssetType,
        })
        .select()
        .single();

      if (mediaError) {
        console.error("Error creating media:", mediaError);
        
        // Handle duplicate media constraint violation
        if (mediaError.code === "23505") {
          return res.status(400).json(
            errorResponse("This media asset has already been added for this podcast/speaker combination")
          );
        }
        
        console.error("[embedded-media/index] create media failed", mediaError);
        return res.status(500).json(
          errorResponse("create_media_failed", "Couldn't create media. Please try again.")
        );
      }

      return res.status(201).json(successResponse(media));
    } catch (error) {
      console.error("Error in embedded-media POST handler:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}

