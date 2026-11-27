import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, createBackendServiceRoleClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { getProfile } from "@/services/xProfiles";
import { getDb } from "@/db/client";
import { listNominationCatalysts, type NominationCatalystWithProfile } from "@/services/nominationCatalysts";
import jwt from "jsonwebtoken";
import { storeXPhoto } from "@/services/profilePhotoService";
import { runInBackground } from "@/services/opsRunner/runInBackground";

// Pull a bare handle out of an X / Twitter URL ("https://x.com/foo/" → "foo").
function extractXHandleFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (!host.includes("twitter.com") && !host.includes("x.com")) return null;
    const seg = u.pathname.replace(/\/+$/, "").split("/").filter(Boolean);
    const handle = seg[0];
    if (!handle || handle.startsWith("i") || handle === "intent") return null;
    return handle.replace(/^@/, "");
  } catch {
    return null;
  }
}

// Try to fetch the X profile (`services/xProfiles`, the one door to it). Returns nulls (never
// throws) so admin save never fails because of a flaky lookup.
async function tryFetchXProfile(handle: string): Promise<{ name: string | null; bio: string | null; avatar: string | null } | null> {
  try {
    const data = await getProfile(handle);
    if (!data) return null;
    return {
      name: data.name,
      bio: data.bio ? data.bio.slice(0, 500) : null,
      avatar: data.avatarUrl ? await storeXPhoto(data.avatarUrl) : null,
    };
  } catch (err) {
    console.error(`[catalysts] X profile lookup failed for @${handle}:`, err);
    return null;
  }
}

// ============================================================================
// Nomination Catalysts API
// GET: List catalysts for a nomination (public)
// POST: Add a new catalyst (admin only)
// PUT: Update a catalyst (admin only)
// DELETE: Remove a catalyst (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  catalystId: z.string().uuid("Invalid catalyst ID").optional(),
});

const SOCIAL_PLATFORMS = [
  "x",
  "linkedin",
  "instagram",
  "youtube",
  "threads",
  "facebook",
  "tiktok",
  "github",
  "discord",
  "website",
  "other",
] as const;

const SocialLinkSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  url: z.string().url(),
});

const CreateCatalystSchema = z.object({
  name: z.string().min(1).max(200),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  social_links: z.array(SocialLinkSchema).max(6).optional(),
  descriptor: z.string().max(500).optional().nullable(),
  comment: z.string().max(2000).optional().nullable(),
  supported: z.boolean().optional(),
  support_proof_url: z.string().url().optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});

const UpdateCatalystSchema = z.object({
  catalyst_id: z.string().uuid(),
  name: z.string().min(1).max(200).optional(),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(),
  social_links: z.array(SocialLinkSchema).max(6).optional(),
  descriptor: z.string().max(500).optional().nullable(),
  comment: z.string().max(2000).optional().nullable(),
  supported: z.boolean().optional(),
  support_proof_url: z.string().url().optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});

const DeleteCatalystSchema = z.object({
  catalyst_id: z.string().uuid(),
});

const ReorderSchema = z.object({
  catalysts: z.array(z.object({
    id: z.string().uuid(),
    display_order: z.number().int().min(0),
  })),
});

interface SocialLink {
  platform: typeof SOCIAL_PLATFORMS[number];
  url: string;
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
      allowedMethods: ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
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
  // NULL), which is why seeded catalysts never appeared on their page.
  // Wrapped: getProfileBySlug/getProfileByXHandle THROW on a Supabase error, and
  // this runs before any try/catch — an unhandled rejection would return a bare 500
  // with none of the {success, message, error} envelope.
  let nomineeProfileId: string | null = null;
  try {
    nomineeProfileId = (await resolveNomineeIdentifier(xHandle))?.id ?? null;
  } catch (err) {
    console.error("Catalysts nominee resolution error:", err);
    return res.status(500).json(errorResponse("Internal server error", "Couldn't load catalysts. Please try again."));
  }
  if (!nomineeProfileId) {
    // A GET for an unknown nominee previously returned 200 + an empty list, and the
    // guest page still supports the legacy "handle with no profiles row" nomination
    // (see its gSSP). Keep that graceful empty rather than turning a blank section
    // into a thrown SWR error. Writes still need a real target, so they 404.
    if (method === "GET") {
      return res.status(200).json(successResponse({ catalysts: [] }));
    }
    return res.status(404).json(errorResponse("Nominee not found"));
  }

  // GET: List catalysts
  if (method === "GET") {
    try {
      // Every row, no limit: the admin callers reorder and reconcile the whole list.
      const params = { podcastId, nomineeProfileId, withProfile: true } as const;
      const page = await getDb()
        .then((db) => listNominationCatalysts(db, params))
        .catch((error: unknown) => {
          console.error("Error fetching catalysts:", error);
          return null;
        });
      if (!page) {
        return res
          .status(500)
          .json(errorResponse("catalysts_load_failed", "Couldn't load catalysts. Please try again."));
      }
      const response = page.catalysts;

      // Background: re-scrape X images for catalysts that have an X social link
      // but no image_url. These are typically AI-seeded catalysts that were written
      // directly to the DB, bypassing the POST/PUT endpoints' scrape logic.
      // Fire-and-forget after the response so the page loads immediately; the
      // scraped image appears on the next visit / SWR revalidation.
      const needScrape = response.filter((c) => {
        // A linked catalyst's photo comes from its profile.
        if (c.image_url || c.profile) return false;
        return c.social_links.some((l) => l.platform === "x");
      });
      if (needScrape.length > 0) {
        runInBackground((async () => {
          for (const c of needScrape) {
            try {
              const xLink = c.social_links.find((l) => l.platform === "x");
              if (!xLink) continue;
              const handle = extractXHandleFromUrl(xLink.url);
              if (!handle) continue;
              const profile = await tryFetchXProfile(handle);
              if (profile?.avatar) {
                await supabase
                  .from("nomination_catalysts")
                  .update({ image_url: profile.avatar })
                  .eq("id", c.id);
                console.log(
                  `[catalysts] Re-scraped image for catalyst "${c.name}" (@${handle})`
                );
              }
            } catch (err) {
              // Swallow individual failures — a single flaky scrape won't block
              // the rest, and we've already returned the response to the user.
              console.error(
                `[catalysts] Background re-scrape failed for catalyst "${c.name}":`,
                err
              );
            }
          }
        })().catch((err) =>
          console.error("[catalysts] Background re-scrape batch error:", err)
        ));
      }

      // The research status only steers the share step's polling, so a failed read
      // means "unknown" and never fails the catalysts themselves. Service-role: the
      // research table is not readable by anon.
      let researchStatus: string | null = null;
      try {
        const { data: research } = await createBackendServiceRoleClient()
          .from("nomination_catalyst_research")
          .select("status")
          .eq("podcast_id", podcastId)
          .eq("nominee_profile_id", nomineeProfileId)
          .maybeSingle();
        researchStatus = (research?.status as string | undefined) ?? null;
      } catch (err) {
        console.error("[catalysts] research status read failed:", err);
      }

      return res.status(200).json(successResponse({ catalysts: response, research_status: researchStatus }));
    } catch (error) {
      console.error("Catalysts GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // Check admin for write operations
  const isAdmin = await checkIsAdmin(req);
  if (!isAdmin) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  // Use service role client for admin write operations (bypasses RLS)
  const adminSupabase = createBackendServiceRoleClient();

  // POST: Create catalyst
  if (method === "POST") {
    try {
      const bodyResult = CreateCatalystSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const {
        name,
        image_url,
        social_url,
        social_links,
        descriptor,
        comment,
        supported,
        support_proof_url,
        display_order,
      } = bodyResult.data;

      // Get max display_order if not provided
      let finalDisplayOrder = display_order;
      if (finalDisplayOrder === undefined) {
        const { data: maxOrderResult } = await adminSupabase
          .from("nomination_catalysts")
          .select("display_order")
          .eq("podcast_id", podcastId)
          .eq("nominee_profile_id", nomineeProfileId)
          .order("display_order", { ascending: false })
          .limit(1)
          .single();

        finalDisplayOrder = (maxOrderResult?.display_order ?? -1) + 1;
      }

      // If admin attached an X social link and didn't paste an avatar/bio,
      // try to auto-fill from Apify. Failures are swallowed — save proceeds
      // either way (admin can edit later).
      let resolvedImageUrl = image_url || null;
      let resolvedDescriptor = descriptor || null;
      const xLink = (social_links ?? []).find((l) => l.platform === "x");
      const xHandleForScrape = xLink ? extractXHandleFromUrl(xLink.url) : null;
      if (xHandleForScrape && (!resolvedImageUrl || !resolvedDescriptor)) {
        const profile = await tryFetchXProfile(xHandleForScrape);
        if (profile) {
          if (!resolvedImageUrl && profile.avatar) resolvedImageUrl = profile.avatar;
          if (!resolvedDescriptor && profile.bio) resolvedDescriptor = profile.bio;
        }
      }

      const { data, error } = await adminSupabase
        .from("nomination_catalysts")
        .insert({
          podcast_id: podcastId,
          // Identity only; the sync trigger derives x_handle from the profile
          // (NULL for an X-less nominee). Writing the resolved identifier here
          // would persist a slug as a fake "@handle" when the URL used a slug.
          nominee_profile_id: nomineeProfileId,
          name,
          image_url: resolvedImageUrl,
          social_url: social_url || null,
          social_links: social_links ?? [],
          descriptor: resolvedDescriptor,
          comment: comment || null,
          supported: supported ?? false,
          support_proof_url: support_proof_url || null,
          display_order: finalDisplayOrder,
        })
        .select()
        .single();

      if (error) {
        console.error("Error creating catalyst:", error);
        const msg = (error.message || "").toLowerCase();
        const isDuplicate =
          error.code === "23505" ||
          error.code === "PGRST409" ||
          msg.includes("duplicate key") ||
          msg.includes("nomination_catalysts_podcast_handle_name_unique");
        if (isDuplicate) {
          return res.status(409).json(errorResponse(
            `A catalyst named "${name}" already exists for this nomination.`
          ));
        }
        return res
          .status(500)
          .json(errorResponse("catalysts_add_failed", "Couldn't add that catalyst. Please try again."));
      }

      const response: NominationCatalystWithProfile = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        name: data.name,
        image_url: data.image_url,
        social_url: data.social_url,
        social_links: Array.isArray(data.social_links) ? (data.social_links as SocialLink[]) : [],
        descriptor: data.descriptor,
        comment: data.comment ?? null,
        supported: !!data.supported,
        support_proof_url: data.support_proof_url ?? null,
        rally_count: 0,
        display_order: data.display_order,
        created_at: data.created_at,
        catalyst_profile_id: data.catalyst_profile_id ?? null,
        // Write responses do not embed the profile; the next GET does.
        profile: null,
      };

      return res.status(201).json(successResponse({ catalyst: response }));
    } catch (error) {
      console.error("Catalysts POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PUT: Update catalyst
  if (method === "PUT") {
    try {
      const bodyResult = UpdateCatalystSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { catalyst_id, ...updateFields } = bodyResult.data;

      // Build update object with only provided fields
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updateFields.name !== undefined) updateData.name = updateFields.name;
      if (updateFields.image_url !== undefined)
        updateData.image_url = updateFields.image_url;
      if (updateFields.social_url !== undefined)
        updateData.social_url = updateFields.social_url;
      if (updateFields.social_links !== undefined)
        updateData.social_links = updateFields.social_links;
      if (updateFields.descriptor !== undefined)
        updateData.descriptor = updateFields.descriptor;
      if (updateFields.comment !== undefined)
        updateData.comment = updateFields.comment;
      if (updateFields.supported !== undefined)
        updateData.supported = updateFields.supported;
      if (updateFields.support_proof_url !== undefined)
        updateData.support_proof_url = updateFields.support_proof_url;
      if (updateFields.display_order !== undefined)
        updateData.display_order = updateFields.display_order;

      // Auto-fill image_url / descriptor from X if admin attached an X link
      // and left those fields blank (treats null/empty-string as blank).
      const xLink = (updateFields.social_links ?? []).find((l) => l.platform === "x");
      const xHandleForScrape = xLink ? extractXHandleFromUrl(xLink.url) : null;
      const imageBlank = updateData.image_url === null || updateData.image_url === "" || updateData.image_url === undefined;
      const descriptorBlank = updateData.descriptor === null || updateData.descriptor === "" || updateData.descriptor === undefined;
      if (xHandleForScrape && (imageBlank || descriptorBlank)) {
        const profile = await tryFetchXProfile(xHandleForScrape);
        if (profile) {
          if (imageBlank && profile.avatar) updateData.image_url = profile.avatar;
          if (descriptorBlank && profile.bio) updateData.descriptor = profile.bio;
        }
      }

      const { data, error } = await adminSupabase
        .from("nomination_catalysts")
        .update(updateData)
        .eq("id", catalyst_id)
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId)
        .select()
        .single();

      if (error) {
        console.error("Error updating catalyst:", error);
        const msg = (error.message || "").toLowerCase();
        if (error.code === "PGRST116") {
          return res.status(404).json(errorResponse("Catalyst not found"));
        }
        const isDuplicate =
          error.code === "23505" ||
          error.code === "PGRST409" ||
          msg.includes("duplicate key") ||
          msg.includes("nomination_catalysts_podcast_handle_name_unique");
        if (isDuplicate) {
          return res.status(409).json(errorResponse(
            "Another catalyst with this name already exists for this nomination."
          ));
        }
        return res
          .status(500)
          .json(errorResponse("catalysts_save_failed", "Couldn't save that catalyst. Please try again."));
      }

      const response: NominationCatalystWithProfile = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        name: data.name,
        image_url: data.image_url,
        social_url: data.social_url,
        social_links: Array.isArray(data.social_links) ? (data.social_links as SocialLink[]) : [],
        descriptor: data.descriptor,
        comment: data.comment ?? null,
        supported: !!data.supported,
        support_proof_url: data.support_proof_url ?? null,
        rally_count: 0,
        display_order: data.display_order,
        created_at: data.created_at,
        catalyst_profile_id: data.catalyst_profile_id ?? null,
        // Write responses do not embed the profile; the next GET does.
        profile: null,
      };

      return res.status(200).json(successResponse({ catalyst: response }));
    } catch (error) {
      console.error("Catalysts PUT error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PATCH: Reorder catalysts
  if (method === "PATCH") {
    try {
      const bodyResult = ReorderSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { catalysts } = bodyResult.data;

      // Update each catalyst's display_order
      for (const item of catalysts) {
        const { error } = await adminSupabase
          .from("nomination_catalysts")
          .update({ display_order: item.display_order })
          .eq("id", item.id)
          .eq("podcast_id", podcastId)
          .eq("nominee_profile_id", nomineeProfileId);

        if (error) {
          console.error("Error reordering catalyst:", error);
          return res.status(500).json(errorResponse("Failed to reorder catalysts"));
        }
      }

      return res.status(200).json(successResponse({ reordered: true }));
    } catch (error) {
      console.error("Catalysts PATCH error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // DELETE: Remove catalyst
  if (method === "DELETE") {
    try {
      const bodyResult = DeleteCatalystSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { catalyst_id } = bodyResult.data;

      const { error } = await adminSupabase
        .from("nomination_catalysts")
        .delete()
        .eq("id", catalyst_id)
        .eq("podcast_id", podcastId)
        .eq("nominee_profile_id", nomineeProfileId);

      if (error) {
        console.error("Error deleting catalyst:", error);
        return res
          .status(500)
          .json(errorResponse("catalysts_remove_failed", "Couldn't remove that catalyst. Please try again."));
      }

      return res.status(200).json(successResponse({ deleted: catalyst_id }));
    } catch (error) {
      console.error("Catalysts DELETE error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
