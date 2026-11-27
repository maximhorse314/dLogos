// DEPRECATED (architecture v2, 2026-10-12): media is /api/v2/embedded-media; no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";

// ============================================================================
// Nomination Media API
// GET: List media for a nomination (approved for public, all for admin)
// POST: Submit a new media link (user submission)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

const PaginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(50).default(20),
  platform: z.string().optional(),
  include_pending: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  featured_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
});

const SubmitMediaSchema = z.object({
  url: z.string().url("Invalid URL"),
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(2000).optional(),
  media_type: z
    .enum(["link", "tweet", "youtube", "tiktok", "instagram", "reddit", "discord", "article"])
    .optional(),
  platform: z
    .enum(["twitter", "youtube", "tiktok", "instagram", "reddit", "discord", "news", "other"])
    .optional(),
});

interface NominationMedia {
  id: string;
  podcast_id: string;
  x_handle: string;
  url: string;
  title: string | null;
  description: string | null;
  media_type: string;
  platform: string | null;
  moderation_status: string;
  rejection_reason: string | null;
  is_featured: boolean;
  submitted_by: string | null;
  created_at: string;
}

async function checkIsAdmin(req: NextApiRequest): Promise<{
  isAdmin: boolean;
  userId: string | null;
  userEmail: string | null;
}> {
  const supabaseUser = await getBackendSupabaseUser(req);
  if (supabaseUser?.email) {
    return {
      isAdmin: isDLogosEmail(supabaseUser.email),
      userId: supabaseUser.id,
      userEmail: supabaseUser.email,
    };
  }

  return { isAdmin: false, userId: null, userEmail: null };
}

// Detect media type and platform from URL
function detectMediaInfo(url: string): { media_type: string; platform: string | null } {
  const urlLower = url.toLowerCase();

  if (urlLower.includes("twitter.com") || urlLower.includes("x.com")) {
    return { media_type: "tweet", platform: "twitter" };
  }
  if (urlLower.includes("youtube.com") || urlLower.includes("youtu.be")) {
    return { media_type: "youtube", platform: "youtube" };
  }
  if (urlLower.includes("tiktok.com")) {
    return { media_type: "tiktok", platform: "tiktok" };
  }
  if (urlLower.includes("instagram.com")) {
    return { media_type: "instagram", platform: "instagram" };
  }
  if (urlLower.includes("reddit.com")) {
    return { media_type: "reddit", platform: "reddit" };
  }
  if (urlLower.includes("discord.com") || urlLower.includes("discord.gg")) {
    return { media_type: "discord", platform: "discord" };
  }

  // Check for common news domains
  const newsDomains = [
    "nytimes.com",
    "washingtonpost.com",
    "bbc.com",
    "cnn.com",
    "nbcnews.com",
    "theguardian.com",
    "reuters.com",
    "apnews.com",
    "forbes.com",
    "bloomberg.com",
  ];
  if (newsDomains.some((domain) => urlLower.includes(domain))) {
    return { media_type: "article", platform: "news" };
  }

  return { media_type: "link", platform: "other" };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  }

  const supabase = createBackendSupabaseClient(req);

  // Validate query parameters
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle } = queryResult.data;
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  // GET: List media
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

      const { page, limit, platform, include_pending, featured_only } =
        paginationResult.data;
      const offset = (page - 1) * limit;

      // Check if requester is admin
      const { isAdmin, userId } = await checkIsAdmin(req);

      // Build query
      let query = supabase
        .from("podcast_nomination_media")
        .select("*", { count: "exact" })
        .eq("podcast_id", podcastId)
        .ilike("x_handle", normalizedHandle)
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });

      // Non-admins only see approved media (or their own pending submissions)
      if (!isAdmin) {
        if (userId) {
          // Logged in user: see approved + their own pending
          query = query.or(`moderation_status.eq.approved,submitted_by.eq.${userId}`);
        } else {
          // Not logged in: only approved
          query = query.eq("moderation_status", "approved");
        }
      } else if (!include_pending) {
        // Admin without include_pending flag
        query = query.eq("moderation_status", "approved");
      }

      if (platform) {
        query = query.eq("platform", platform);
      }

      if (featured_only) {
        query = query.eq("is_featured", true);
      }

      const { data: media, error, count } = await query.range(offset, offset + limit - 1);

      if (error) {
        console.error("Error fetching media:", error);
        return res
          .status(500)
          .json(errorResponse("fetch_media_failed", "Couldn't fetch media. Please try again."));
      }

      const response: NominationMedia[] = (media || []).map((m) => ({
        id: m.id,
        podcast_id: m.podcast_id,
        x_handle: m.x_handle,
        url: m.url,
        title: m.title,
        description: m.description,
        media_type: m.media_type || "link",
        platform: m.platform,
        moderation_status: m.moderation_status || "approved",
        rejection_reason: m.rejection_reason,
        is_featured: m.is_featured || false,
        submitted_by: m.submitted_by,
        created_at: m.created_at,
      }));

      const totalPages = Math.ceil((count || 0) / limit);

      return res.status(200).json(
        successResponse({
          media: response,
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
      console.error("Media GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // POST: Submit media link
  if (method === "POST") {
    try {
      const bodyResult = SubmitMediaSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { url, title, description, media_type, platform } = bodyResult.data;

      // Get current user
      const { userId, isAdmin } = await checkIsAdmin(req);

      // Detect media type and platform if not provided
      const detected = detectMediaInfo(url);
      const finalMediaType = media_type || detected.media_type;
      const finalPlatform = platform || detected.platform;

      // Check for duplicate URL
      const { data: existing } = await supabase
        .from("podcast_nomination_media")
        .select("id")
        .eq("podcast_id", podcastId)
        .ilike("x_handle", normalizedHandle)
        .eq("url", url)
        .single();

      if (existing) {
        return res.status(409).json(errorResponse("This link has already been submitted"));
      }

      // Admin submissions are auto-approved
      const moderationStatus = isAdmin ? "approved" : "pending";

      const { data, error } = await supabase
        .from("podcast_nomination_media")
        .insert({
          podcast_id: podcastId,
          x_handle: normalizedHandle,
          url,
          title: title || null,
          description: description || null,
          media_type: finalMediaType,
          platform: finalPlatform,
          moderation_status: moderationStatus,
          submitted_by: userId,
        })
        .select()
        .single();

      if (error) {
        console.error("Error submitting media:", error);
        return res
          .status(500)
          .json(errorResponse("submit_media_failed", "Couldn't submit media. Please try again."));
      }

      // TODO: Send Slack notification for pending submissions
      // This will be implemented in a Supabase edge function

      const response: NominationMedia = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        url: data.url,
        title: data.title,
        description: data.description,
        media_type: data.media_type,
        platform: data.platform,
        moderation_status: data.moderation_status,
        rejection_reason: data.rejection_reason,
        is_featured: data.is_featured || false,
        submitted_by: data.submitted_by,
        created_at: data.created_at,
      };

      return res.status(201).json(
        successResponse({
          ...response,
          message:
            moderationStatus === "pending"
              ? "Your submission is pending review"
              : "Media added successfully",
        })
      );
    } catch (error) {
      console.error("Media POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
