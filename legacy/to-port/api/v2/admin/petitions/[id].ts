import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { z } from "zod";

// Schema for share message objects
const shareMessageSchema = z.object({
  platform: z.enum(["x", "whatsapp", "threads", "sms"]),
  message: z.string(),
});

// Schema for updating a petition
const updatePetitionSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens").optional(),
  hook: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  hero_image_url: z.string().url().optional().nullable(),
  hero_video_url: z.string().url().optional().nullable(),
  gofundme_url: z.string().url().optional().nullable(),
  gofundme_amount_raised: z.number().optional().nullable(),
  gofundme_donor_count: z.number().int().optional().nullable(),
  signature_goal: z.number().int().positive().optional().nullable(),
  video_goal: z.number().int().positive().optional().nullable(),
  status: z.enum(["active", "paused", "completed", "archived"]).optional(),
  topics: z.array(z.string()).optional(),
  media: z.any().optional(),
  sources: z.any().optional(),
  // Sharing & SEO fields
  seo_image_url: z.string().url().optional().nullable(),
  spread_headline: z.string().optional().nullable(),
  spread_context: z.string().optional().nullable(),
  spread_cta: z.string().optional().nullable(),
  share_messages: z.array(shareMessageSchema).optional().nullable(),
});

/**
 * Admin endpoint for managing a single petition
 * GET: Get petition details with all related data
 * PUT: Update petition
 * DELETE: Soft delete petition
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "PUT", "DELETE", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return res.status(401).json(errorResponse("Authentication failed"));
  }

  const { id } = req.query;

  if (!id || typeof id !== "string") {
    return res.status(400).json(errorResponse("Petition ID is required"));
  }

  try {
    const supabase = createBackendSupabaseClient(req);
    const requesterProfileId = await getAllAuthUserProfileId(req, supabase);

    // Validate admin access
    const { data: requesterProfile, error: requesterProfileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", requesterProfileId)
      .single();

    if (requesterProfileError) {
      console.error("[admin/petitions/[id]] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // GET: Fetch petition details
    if (req.method === "GET") {
      const { data: petition, error } = await supabase
        .from("campaigns")
        .select(`
          id,
          slug,
          title,
          hook,
          description,
          hero_image_url,
          hero_video_url,
          gofundme_url,
          gofundme_amount_raised,
          gofundme_donor_count,
          signature_goal,
          video_goal,
          status,
          topics,
          media,
          sources,
          metadata,
          seo_image_url,
          spread_headline,
          spread_context,
          spread_cta,
          share_messages,
          created_at,
          updated_at
        `)
        .eq("id", id)
        .is("deleted_at", null)
        .single();

      if (error) {
        if (error.code === "PGRST116") {
          return res.status(404).json(errorResponse("Petition not found"));
        }
        console.error("[admin/petitions/[id]] petition fetch failed", error);
        return res.status(500).json(errorResponse("petition_fetch_failed", "Couldn't load the petition. Please try again."));
      }

      // Fetch counts and related data
      const [signatureResult, videoResult, speakersResult, podcastsResult, catalystsResult] = await Promise.all([
        supabase
          .from("campaign_signatures")
          .select("*", { count: "exact", head: true })
          .eq("campaign_id", id),
        supabase
          .from("campaign_videos")
          .select("*", { count: "exact", head: true })
          .eq("campaign_id", id)
          .eq("status", "ready"),
        supabase
          .from("campaign_speakers")
          .select("*", { count: "exact", head: true })
          .eq("campaign_id", id),
        supabase
          .from("campaign_podcast_nominations")
          .select("*", { count: "exact", head: true })
          .eq("campaign_id", id),
        supabase
          .from("campaign_catalysts")
          .select("*", { count: "exact", head: true })
          .eq("campaign_id", id),
      ]);

      return res.status(200).json(successResponse({
        ...petition,
        signature_count: signatureResult.count || 0,
        video_count: videoResult.count || 0,
        speaker_count: speakersResult.count || 0,
        podcast_count: podcastsResult.count || 0,
        catalyst_count: catalystsResult.count || 0,
      }));
    }

    // PUT: Update petition
    if (req.method === "PUT") {
      const parseResult = updatePetitionSchema.safeParse(req.body);

      if (!parseResult.success) {
        return res.status(400).json(
          errorResponse(parseResult.error.errors.map(e => e.message).join(", "))
        );
      }

      const updateData = parseResult.data;

      // If slug is being updated, check for conflicts
      if (updateData.slug) {
        const { data: existingPetition } = await supabase
          .from("campaigns")
          .select("id")
          .eq("slug", updateData.slug)
          .neq("id", id)
          .is("deleted_at", null)
          .single();

        if (existingPetition) {
          return res.status(409).json(errorResponse("A petition with this slug already exists"));
        }
      }

      // Build update object (only include fields that are present)
      const fieldsToUpdate: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updateData.title !== undefined) fieldsToUpdate.title = updateData.title;
      if (updateData.slug !== undefined) fieldsToUpdate.slug = updateData.slug;
      if (updateData.hook !== undefined) fieldsToUpdate.hook = updateData.hook;
      if (updateData.description !== undefined) fieldsToUpdate.description = updateData.description;
      if (updateData.hero_image_url !== undefined) fieldsToUpdate.hero_image_url = updateData.hero_image_url;
      if (updateData.hero_video_url !== undefined) fieldsToUpdate.hero_video_url = updateData.hero_video_url;
      if (updateData.gofundme_url !== undefined) fieldsToUpdate.gofundme_url = updateData.gofundme_url;
      if (updateData.gofundme_amount_raised !== undefined) fieldsToUpdate.gofundme_amount_raised = updateData.gofundme_amount_raised;
      if (updateData.gofundme_donor_count !== undefined) fieldsToUpdate.gofundme_donor_count = updateData.gofundme_donor_count;
      if (updateData.signature_goal !== undefined) fieldsToUpdate.signature_goal = updateData.signature_goal;
      if (updateData.video_goal !== undefined) fieldsToUpdate.video_goal = updateData.video_goal;
      if (updateData.status !== undefined) fieldsToUpdate.status = updateData.status;
      if (updateData.topics !== undefined) fieldsToUpdate.topics = updateData.topics;
      if (updateData.media !== undefined) fieldsToUpdate.media = updateData.media;
      if (updateData.sources !== undefined) fieldsToUpdate.sources = updateData.sources;
      // Sharing & SEO fields
      if (updateData.seo_image_url !== undefined) fieldsToUpdate.seo_image_url = updateData.seo_image_url;
      if (updateData.spread_headline !== undefined) fieldsToUpdate.spread_headline = updateData.spread_headline;
      if (updateData.spread_context !== undefined) fieldsToUpdate.spread_context = updateData.spread_context;
      if (updateData.spread_cta !== undefined) fieldsToUpdate.spread_cta = updateData.spread_cta;
      if (updateData.share_messages !== undefined) fieldsToUpdate.share_messages = updateData.share_messages;

      const { data: updatedPetition, error: updateError } = await supabase
        .from("campaigns")
        .update(fieldsToUpdate)
        .eq("id", id)
        .is("deleted_at", null)
        .select()
        .single();

      if (updateError) {
        if (updateError.code === "PGRST116") {
          return res.status(404).json(errorResponse("Petition not found"));
        }
        console.error("Error updating petition:", updateError);
        return res.status(500).json(errorResponse("petition_update_failed", "Couldn't update the petition. Please try again."));
      }

      return res.status(200).json(successResponse(updatedPetition));
    }

    // DELETE: Soft delete petition
    if (req.method === "DELETE") {
      const { data: deletedPetition, error: deleteError } = await supabase
        .from("campaigns")
        .update({
          deleted_at: new Date().toISOString(),
          status: "archived",
        })
        .eq("id", id)
        .is("deleted_at", null)
        .select("id, slug, title")
        .single();

      if (deleteError) {
        if (deleteError.code === "PGRST116") {
          return res.status(404).json(errorResponse("Petition not found"));
        }
        console.error("Error deleting petition:", deleteError);
        return res.status(500).json(errorResponse("petition_delete_failed", "Couldn't delete the petition. Please try again."));
      }

      return res.status(200).json(successResponse({
        message: "Petition archived successfully",
        petition: deletedPetition,
      }));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in admin petition:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
