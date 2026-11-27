import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { PageConfigSchema, type NominationPageConfig } from "@/schemas/admin-ops";

// ============================================================================
// Nomination Metadata API
// GET: Retrieve metadata for a nomination (public)
// PUT: Update/create metadata for a nomination (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

const SourceSchema = z.object({
  title: z.string().min(1).max(200),
  url: z.string().url(),
  source: z.string().max(100).optional(), // e.g., "NBC News"
});

const UpdateMetadataSchema = z.object({
  why_this_matters: z.string().max(5000).nullable().optional(),
  hook: z.string().max(2000).nullable().optional(),
  custom_title: z.string().max(200).nullable().optional(),
  sources: z.array(SourceSchema).max(10).optional(),
  nomination_status: z.enum(["accepted", "contacted", "scheduled", "appeared"]).optional(),
  status_url: z.string().url().max(2000).optional().nullable(),
  status_note: z.string().max(1000).optional().nullable(),
  page_config: PageConfigSchema.optional(),
  user_email: z.string().email().optional(), // Legacy field for backwards compatibility
});

interface NominationMetadata {
  id: string;
  podcast_id: string;
  x_handle: string;
  why_this_matters: string | null;
  hook: string | null;
  custom_title: string | null;
  sources: Array<{ title: string; url: string; source?: string }>;
  /** Freeform taxonomy tags. MUST stay in this whitelist: the response is assembled
   *  field-by-field, so a column missing here is silently dropped even though the
   *  query selects *. The admin Tags section reads tags through this route. */
  tags: string[];
  nomination_status: string;
  status_url: string | null;
  status_note: string | null;
  page_config: NominationPageConfig | null;
  created_at: string;
  updated_at: string;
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
  } else if (method === "PUT") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["PUT", "OPTIONS"],
      requireAuth: true,
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else {
    return res.status(405).json(errorResponse("Method not allowed"));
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
  // No handle normalization here: `xHandle` is a nominee IDENTIFIER (profile slug or
  // legacy handle) and each branch below resolves it via resolveNomineeIdentifier.
  // The old `formatTwitterHandle` guard was dead anyway — it blindly prefixes '@',
  // so a slug is always truthy and never rejected. QuerySchema already enforces
  // min(1).

  // GET: Retrieve metadata
  if (method === "GET") {
    try {
      // Resolve the `[xHandle]` segment as an IDENTIFIER (profile slug or legacy
      // handle) and read by nominee_profile_id. Reading by handle returned nothing
      // for an X-less nominee — and because the guest page refetches this after
      // SSR, that blanked the why_this_matters SSR had already rendered.
      // (The PUT path below still explicitly 400s for X-less; see its message.)
      const nominee = await resolveNomineeIdentifier(xHandle);
      if (!nominee) {
        // 200 + the default empty payload, matching the sibling catalysts/updates
        // GETs and this route's own pre-existing PGRST116 (no-row) behaviour. The
        // guest page still supports the legacy "handle with no profiles row"
        // nomination, and `whyThisMatters`'s loadRows uses adminFetch, which THROWS
        // on a 404 — a 404 here would break Manage for that cohort.
        return res.status(200).json(
          successResponse({
            id: "",
            podcast_id: podcastId,
            x_handle: "",
            why_this_matters: null,
            hook: null,
            custom_title: null,
            sources: [],
            tags: [],
            nomination_status: "accepted",
            status_url: null,
            status_note: null,
            page_config: null,
            created_at: null,
            updated_at: null,
          }),
        );
      }
      const { data: metadata, error: metadataError } = await supabase
        .from("podcast_nomination_metadata")
        .select("*")
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nominee.id)
        .single();

      if (metadataError && metadataError.code !== "PGRST116") {
        // PGRST116 = not found, which is OK
        console.error("Error fetching metadata:", metadataError);
        return res
          .status(500)
          .json(errorResponse("metadata_load_failed", "Couldn't load the page details. Please try again."));
      }

      // Return default values if no metadata exists
      const response: NominationMetadata = metadata
        ? {
            id: metadata.id,
            podcast_id: metadata.podcast_id,
            x_handle: metadata.x_handle,
            why_this_matters: metadata.why_this_matters,
            hook: metadata.hook,
            custom_title: metadata.custom_title || null,
            sources: metadata.sources || [],
            tags: metadata.tags || [],
            nomination_status: metadata.nomination_status || "accepted",
            status_url: metadata.status_url || null,
            status_note: metadata.status_note || null,
            page_config: metadata.page_config || null,
            created_at: metadata.created_at,
            updated_at: metadata.updated_at,
          }
        : {
            id: "",
            podcast_id: podcastId,
            // The nominee's REAL handle ("" when they have none). Previously this
            // echoed the URL segment, so an X-less nominee got "@<profile-slug>"
            // returned in a field typed as an x_handle.
            x_handle: nominee.x_handle ?? "",
            why_this_matters: null,
            hook: null,
            custom_title: null,
            sources: [],
            tags: [],
            nomination_status: "accepted",
            status_url: null,
            status_note: null,
            page_config: null,
            created_at: "",
            updated_at: "",
          };

      return res.status(200).json(successResponse(response));
    } catch (error) {
      console.error("Metadata GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PUT: Update/create metadata (admin only)
  if (method === "PUT") {
    try {
      // Validate request body
      const bodyResult = UpdateMetadataSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { why_this_matters, hook, custom_title, sources, nomination_status, status_url, status_note, page_config, user_email } = bodyResult.data;

      // Check admin access
      let isAdmin = false;
      try {
        const requesterProfileId = await getAllAuthUserProfileId(req, supabase);
        const { data: requesterProfile, error: requesterProfileError } = await supabase
          .from("profiles")
          .select("email")
          .eq("id", requesterProfileId)
          .single();

        if (requesterProfileError) {
          console.error("Failed to fetch requester profile:", requesterProfileError);
        } else if (requesterProfile?.email && isDLogosEmail(requesterProfile.email)) {
          isAdmin = true;
        }
      } catch (authError) {
        console.warn("Admin profile lookup failed:", authError);
      }

      if (!isAdmin && user_email && isDLogosEmail(user_email)) {
        isAdmin = true;
      }

      if (!isAdmin) {
        return res.status(403).json(errorResponse("Admin access required"));
      }

      // Resolve the URL identifier (profile slug or x_handle) to an EXISTING
      // profile and write its canonical handle. Never write the raw segment —
      // unknown handles auto-create bogus reserved profiles via the sync triggers.
      const nomineeProfile = await resolveNomineeIdentifier(xHandle);
      if (!nomineeProfile) {
        return res.status(404).json(errorResponse(`No speaker profile found for "${xHandle}"`));
      }
      // Key the row on the profile id, not the handle. This used to 400 for an
      // X-less nominee because the row was handle-keyed and their x_handle is
      // NULL; nomination_content is profile-keyed now (migration 20260727120000
      // made x_handle nullable, and 20260724010000 added the
      // (podcast_id, nominee_profile_id) UNIQUE this upsert targets), so an admin
      // can edit why_this_matters / custom_title / page_config for them too.
      const nomineeProfileId = nomineeProfile.id;

      // Build update object with only provided fields
      const updateData: Record<string, unknown> = {
        podcast_id: podcastId,
        // Identity only — the sync trigger derives x_handle from the profile
        // (NULL for an X-less nominee).
        nominee_profile_id: nomineeProfileId,
        updated_at: new Date().toISOString(),
      };

      if (why_this_matters !== undefined) {
        updateData.why_this_matters = why_this_matters?.trim() || null;
      }

      if (hook !== undefined) {
        updateData.hook = hook?.trim() || null;
      }

      if (custom_title !== undefined) {
        updateData.custom_title = custom_title?.trim() || null;
      }

      if (sources !== undefined) {
        updateData.sources = sources;
      }

      if (nomination_status !== undefined) {
        updateData.nomination_status = nomination_status;
      }

      if (status_url !== undefined) {
        updateData.status_url = status_url?.trim() || null;
      }

      if (status_note !== undefined) {
        updateData.status_note = status_note?.trim() || null;
      }

      if (page_config !== undefined) {
        updateData.page_config = page_config;
      }

      // Upsert the metadata
      const { data, error } = await supabase
        .from("podcast_nomination_metadata")
        .upsert(updateData, {
          // Profile-keyed target (20260724010000). The handle-keyed one can never
          // match an X-less nominee's row — Postgres treats NULLs as distinct, so
          // this would insert a duplicate instead of updating.
          onConflict: "podcast_id,nominee_profile_id",
        })
        .select()
        .single();

      if (error) {
        console.error("Error upserting nomination metadata:", error);
        return res
          .status(500)
          .json(errorResponse("metadata_save_failed", "Couldn't save the page details. Please try again."));
      }

      // No share-image sweep: the nomination cards' storage keys carry a revision of the heading
      // they state, so a new custom_title is a new key the next request draws (services/shareCards).

      const response: NominationMetadata = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        why_this_matters: data.why_this_matters,
        hook: data.hook,
        custom_title: data.custom_title || null,
        sources: data.sources || [],
        // Echoed, not written by this route: tags are persisted through the ops-runner
        // admin-write path, so PUT never sets them but must not report them as absent.
        tags: data.tags || [],
        nomination_status: data.nomination_status || "accepted",
        status_url: data.status_url || null,
        status_note: data.status_note || null,
        page_config: data.page_config || null,
        created_at: data.created_at,
        updated_at: data.updated_at,
      };

      return res.status(200).json(successResponse(response));
    } catch (error) {
      console.error("Metadata PUT error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
