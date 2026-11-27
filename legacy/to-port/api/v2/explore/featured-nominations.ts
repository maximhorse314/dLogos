import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import {
  createBackendServiceRoleClient,
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";
import { ApiResponse } from "@/types/api";
import {
  buildFeaturedNominations,
  type FeaturedNominationRow,
} from "@/services/exploreFeaturedNominations";

const ItemSchema = z.object({
  position: z.number().int().min(1).max(16),
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1).max(64),
});

const PutBodySchema = z.object({
  items: z.array(ItemSchema).max(16).superRefine((items, ctx) => {
    const positions = new Set<number>();
    const pairs = new Set<string>();
    for (const item of items) {
      if (positions.has(item.position)) {
        ctx.addIssue({ code: "custom", message: `duplicate position ${item.position}`, path: [] });
      }
      positions.add(item.position);
      const pair = `${item.podcast_id}::${item.x_handle.toLowerCase().replace(/^@/, "")}`;
      if (pairs.has(pair)) {
        ctx.addIssue({ code: "custom", message: `duplicate nomination ${pair}`, path: [] });
      }
      pairs.add(pair);
    }
  }),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
) {
  if (req.method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    try {
      const supabase = createBackendServiceRoleClient();
      const { data, error } = await supabase
        .from("explore_featured_nominations")
        .select("position, podcast_id, x_handle, updated_at")
        .order("position", { ascending: true });

      if (error) {
        console.error("[featured-nominations GET]", error);
        return res.status(500).json(errorResponse("Failed to load featured nominations"));
      }

      const nominations = await buildFeaturedNominations(supabase, (data as FeaturedNominationRow[]) || []);
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json(successResponse({ nominations }));
    } catch (err) {
      console.error("[featured-nominations GET] unhandled", err);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (req.method === "PUT") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["PUT", "OPTIONS"],
      requireAuth: true,
      rateLimit: { maxRequests: 10, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    // getDeepAuthUserIds carries the supabase user id but not email — we look up the
    // requester's profile to get both the profile id (for updated_by) and email (for the admin check).
    let adminEmail: string | undefined;
    let requesterProfileId: string | undefined;
    try {
      const authSupabase = createBackendSupabaseClient(req);
      const { supabaseUserId } = await getDeepAuthUserIds(req);
      if (supabaseUserId) {
        const { data: profile } = await authSupabase
          .from("profiles")
          .select("id, email")
          .eq("supabase_user_id", supabaseUserId)
          .single();
        if (profile) {
          requesterProfileId = profile.id;
          adminEmail = profile.email;
        }
      }
    } catch (err) {
      return res.status(401).json(errorResponse("Authentication required"));
    }
    if (!adminEmail || !isDLogosEmail(adminEmail)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }
    if (!requesterProfileId) {
      return res.status(403).json(errorResponse("Admin profile not found"));
    }

    const parsed = PutBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json(errorResponse(`Invalid body: ${parsed.error.issues.map((i) => i.message).join(", ")}`));
    }

    try {
      const adminSupabase = createBackendServiceRoleClient();
      const { data: rpcRows, error: rpcError } = await adminSupabase.rpc(
        "replace_explore_featured_nominations",
        {
          items: parsed.data.items.map((i) => ({
            position: i.position,
            podcast_id: i.podcast_id,
            x_handle: i.x_handle.toLowerCase().replace(/^@/, ""),
          })),
          admin_id: requesterProfileId,
        },
      );

      if (rpcError) {
        console.error("[featured-nominations PUT] rpc error", rpcError);
        return res.status(500).json(errorResponse("save_failed", "Couldn't save. Please try again."));
      }

      const nominations = await buildFeaturedNominations(adminSupabase, (rpcRows as FeaturedNominationRow[]) || []);
      return res.status(200).json(successResponse({ nominations }));
    } catch (err) {
      console.error("[featured-nominations PUT] unhandled", err);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
