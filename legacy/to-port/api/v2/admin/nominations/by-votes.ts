import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { isDLogosEmail } from "@/utils/utils";
import { ApiResponse } from "@/types/api";

// ============================================================================
// Admin API: Get Nominations by Signature Count
// GET: List nominations with signature count >= min_votes
// Uses nomination_signatures table
// ============================================================================

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  // Verify admin access
  let adminEmail: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);

    if (email) {
      adminEmail = email;
    } else if (supabaseUserId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("email")
        .eq("supabase_user_id", supabaseUserId)
        .single();
      adminEmail = profile?.email;
    }
  } catch (error) {
    console.error("[by-votes] Auth error:", error);
    return res.status(401).json(errorResponse("Authentication required"));
  }

  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  // Parse query parameters
  const minVotes = parseInt(req.query.min_votes as string) || 1;
  const podcastId = req.query.podcast_id as string | undefined;
  const limit = Math.min(parseInt(req.query.limit as string) || 100, 500);

  try {
    // Query nomination_signatures grouped by podcast_id + x_handle
    let query = supabase
      .from("nomination_signatures")
      .select(`
        podcast_id,
        x_handle,
        podcasts!inner(id, name, slug)
      `);

    if (podcastId) {
      query = query.eq("podcast_id", podcastId);
    }

    const { data: signaturesData, error: signaturesError } = await query;

    if (signaturesError) {
      console.error("[by-votes] Query error:", signaturesError);
      return res.status(500).json(errorResponse("Failed to fetch nominations"));
    }

    // Group by podcast_id + x_handle and count signatures
    const nominationMap = new Map<string, {
      podcast_id: string;
      x_handle: string;
      podcast_name: string;
      podcast_slug: string;
      votes_count: number;
    }>();

    for (const sig of signaturesData || []) {
      const key = `${sig.podcast_id}:${sig.x_handle}`;
      const existing = nominationMap.get(key);

      if (existing) {
        existing.votes_count++;
      } else {
        nominationMap.set(key, {
          podcast_id: sig.podcast_id,
          x_handle: sig.x_handle,
          podcast_name: (sig.podcasts as any)?.name || "Unknown",
          podcast_slug: (sig.podcasts as any)?.slug || "",
          votes_count: 1,
        });
      }
    }

    // Filter by min votes and convert to array
    const nominations = Array.from(nominationMap.values())
      .filter(n => n.votes_count >= minVotes)
      .sort((a, b) => b.votes_count - a.votes_count)
      .slice(0, limit);

    // All nomination tables now store @-prefixed lowercase handles.
    // profiles.x_handle is also @-prefixed, so direct matching works.
    const uniqueHandles = Array.from(new Set(nominations.map(n => n.x_handle)));
    const { data: profiles } = await supabase
      .from("profiles")
      .select("x_handle, first_name, last_name, username")
      .in("x_handle", uniqueHandles);

    const profileMap = new Map(
      (profiles || []).map(p => [p.x_handle, p])
    );

    const { data: metadataList } = await supabase
      .from("podcast_nomination_metadata")
      .select("podcast_id, x_handle, why_this_matters, hook")
      .in("podcast_id", nominations.map(n => n.podcast_id))
      .in("x_handle", uniqueHandles);

    const metadataMap = new Map(
      (metadataList || []).map(m => [`${m.podcast_id}:${m.x_handle}`, m])
    );

    // Combine data
    const result = nominations.map(n => {
      const profile = profileMap.get(n.x_handle);
      const metadata = metadataMap.get(`${n.podcast_id}:${n.x_handle}`);

      return {
        podcast_id: n.podcast_id,
        x_handle: n.x_handle,
        podcast_name: n.podcast_name,
        podcast_slug: n.podcast_slug,
        nominee_name: profile
          ? `${profile.first_name || ""} ${profile.last_name || ""}`.trim() || profile.username || n.x_handle
          : n.x_handle,
        votes_count: n.votes_count,
        has_why_this_matters: !!(metadata?.why_this_matters),
        has_hook: !!(metadata?.hook),
      };
    });

    return res.status(200).json(successResponse({
      nominations: result,
      total: result.length,
      min_votes: minVotes,
    }));
  } catch (error) {
    console.error("[by-votes] Error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
