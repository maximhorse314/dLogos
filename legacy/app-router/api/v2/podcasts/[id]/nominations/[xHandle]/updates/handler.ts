import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, createBackendServiceRoleClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import jwt from "jsonwebtoken";

// ============================================================================
// Nomination Updates API
// GET: List updates for a nomination (public)
// POST: Create a new update (admin only)
// PUT: Update an existing update (admin only)
// DELETE: Remove an update (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

const CreateUpdateSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(10000),
  is_pinned: z.boolean().optional().default(false),
});

const UpdateUpdateSchema = z.object({
  update_id: z.string().uuid(),
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).max(10000).optional(),
  is_pinned: z.boolean().optional(),
});

const DeleteUpdateSchema = z.object({
  update_id: z.string().uuid(),
});

interface NominationUpdate {
  id: string;
  podcast_id: string;
  x_handle: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  created_by: {
    id: string;
    display_name: string | null;
  } | null;
}

async function checkIsAdmin(req: NextApiRequest): Promise<boolean> {
  // Try standard Supabase auth first
  try {
    const supabaseUser = await getBackendSupabaseUser(req);
    if (supabaseUser?.email && isDLogosEmail(supabaseUser.email)) {
      return true;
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
        return true;
      }
    } catch {
      // Token verification failed
    }
  }

  return false;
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
      allowedMethods: ["POST", "PUT", "DELETE", "OPTIONS"],
      requireAuth: true,
      rateLimit: { maxRequests: 60, windowMs: 60000 },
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
  // The `[xHandle]` path segment is really a nominee IDENTIFIER: a profile slug
  // (canonical, and the only option for an X-less nominee) or a legacy x_handle.
  // resolveNomineeIdentifier tries slug then handle, so old handle URLs keep
  // working. Everything below matches on nominee_profile_id — matching on the
  // handle silently returned NOTHING for an X-less nominee (their x_handle is
  // NULL), which is why seeded updates never appeared on their page.
  // Wrapped: getProfileBySlug/getProfileByXHandle THROW on a Supabase error, and
  // this runs before any try/catch — an unhandled rejection would return a bare 500
  // with none of the {success, message, error} envelope.
  let nomineeProfileId: string | null = null;
  try {
    nomineeProfileId = (await resolveNomineeIdentifier(xHandle))?.id ?? null;
  } catch (err) {
    console.error("Updates nominee resolution error:", err);
    return res.status(500).json(errorResponse("Internal server error", "Couldn't load updates. Please try again."));
  }
  if (!nomineeProfileId) {
    // A GET for an unknown nominee previously returned 200 + an empty list, and the
    // guest page still supports the legacy "handle with no profiles row" nomination
    // (see its gSSP). Keep that graceful empty rather than turning a blank section
    // into a thrown SWR error. Writes still need a real target, so they 404.
    if (method === "GET") {
      return res.status(200).json(successResponse({ updates: [] }));
    }
    return res.status(404).json(errorResponse("Nominee not found"));
  }

  // GET: List updates
  if (method === "GET") {
    try {
      const { data: updates, error } = await supabase
        .from("nomination_updates")
        .select(
          `
          id,
          podcast_id,
          x_handle,
          title,
          content,
          created_at,
          updated_at
        `
        )
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching updates:", error);
        return res
          .status(500)
          .json(errorResponse("updates_load_failed", "Couldn't load updates. Please try again."));
      }

      const response: NominationUpdate[] = (updates || []).map((u) => ({
        id: u.id,
        podcast_id: u.podcast_id,
        x_handle: u.x_handle,
        title: u.title,
        content: u.content,
        is_pinned: false,
        created_at: u.created_at,
        updated_at: u.updated_at,
        created_by: null,
      }));

      return res.status(200).json(successResponse({ updates: response }));
    } catch (error) {
      console.error("Updates GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // Check admin for write operations
  const isAdmin = await checkIsAdmin(req);
  if (!isAdmin) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  // Use service role client for admin write operations to bypass RLS
  const adminSupabase = createBackendServiceRoleClient();

  // POST: Create update
  if (method === "POST") {
    try {
      const bodyResult = CreateUpdateSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { title, content, is_pinned } = bodyResult.data;

      const { data, error } = await adminSupabase
        .from("nomination_updates")
        .insert({
          podcast_id: podcastId,
          // Identity only; the sync trigger derives x_handle from the profile
          // (NULL for an X-less nominee). Writing the resolved identifier
          // here would persist a slug as a fake "@handle" for slug URLs.
          nominee_profile_id: nomineeProfileId,
          title,
          content,
        })
        .select(
          `
          id,
          podcast_id,
          x_handle,
          title,
          content,
          created_at,
          updated_at
        `
        )
        .single();

      if (error) {
        console.error("Error creating update:", error);
        return res
          .status(500)
          .json(errorResponse("updates_add_failed", "Couldn't add that update. Please try again."));
      }

      const response: NominationUpdate = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        title: data.title,
        content: data.content,
        is_pinned: false,
        created_at: data.created_at,
        updated_at: data.updated_at,
        created_by: null,
      };

      return res.status(201).json(successResponse(response));
    } catch (error) {
      console.error("Updates POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PUT: Update an update
  if (method === "PUT") {
    try {
      const bodyResult = UpdateUpdateSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { update_id, ...updateFields } = bodyResult.data;

      // Build update object with only provided fields
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updateFields.title !== undefined) updateData.title = updateFields.title;
      if (updateFields.content !== undefined) updateData.content = updateFields.content;

      const { data, error } = await adminSupabase
        .from("nomination_updates")
        .update(updateData)
        .eq("id", update_id)
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId)
        .select(
          `
          id,
          podcast_id,
          x_handle,
          title,
          content,
          created_at,
          updated_at
        `
        )
        .single();

      if (error) {
        console.error("Error updating update:", error);
        if (error.code === "PGRST116") {
          return res.status(404).json(errorResponse("Update not found"));
        }
        return res
          .status(500)
          .json(errorResponse("updates_save_failed", "Couldn't save that update. Please try again."));
      }

      const response: NominationUpdate = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        title: data.title,
        content: data.content,
        is_pinned: false,
        created_at: data.created_at,
        updated_at: data.updated_at,
        created_by: null,
      };

      return res.status(200).json(successResponse(response));
    } catch (error) {
      console.error("Updates PUT error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // DELETE: Remove update
  if (method === "DELETE") {
    try {
      const bodyResult = DeleteUpdateSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { update_id } = bodyResult.data;

      const { error } = await adminSupabase
        .from("nomination_updates")
        .delete()
        .eq("id", update_id)
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId);

      if (error) {
        console.error("Error deleting update:", error);
        return res
          .status(500)
          .json(errorResponse("updates_save_failed", "Couldn't save that update. Please try again."));
      }

      return res.status(200).json(successResponse({ deleted: update_id }));
    } catch (error) {
      console.error("Updates DELETE error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
