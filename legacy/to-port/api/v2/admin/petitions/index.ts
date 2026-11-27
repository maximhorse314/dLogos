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

// Default share message templates using {{title}} and {{url}} placeholders
const DEFAULT_SHARE_TEMPLATES = {
  x: "I signed \"{{title}}\" - Join me in demanding this conversation: {{url}}",
  whatsapp: "I just joined others demanding coverage of {{title}}. When enough of us speak up, it becomes unavoidable: {{url}}",
  threads: "{{title}} deserves more attention.\n\nI'm calling on podcasts and voices to address this. Silence is a choice.\n\nWho are you calling out? {{url}}",
  sms: "I signed \"{{title}}\" - Join me: {{url}}",
};

// Generate default share messages for a new petition
function generateDefaultShareMessages(title: string): Array<{ platform: string; message: string }> {
  return Object.entries(DEFAULT_SHARE_TEMPLATES).map(([platform, template]) => ({
    platform,
    message: template.replace(/\{\{title\}\}/g, title),
  }));
}

// Schema for creating a new petition (campaign)
const createPetitionSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().min(1, "Slug is required").regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens"),
  hook: z.string().optional(),
  description: z.string().optional(),
  hero_image_url: z.string().url().optional().nullable(),
  hero_video_url: z.string().url().optional().nullable(),
  gofundme_url: z.string().url().optional().nullable(),
  signature_goal: z.number().int().positive().optional().nullable(),
  video_goal: z.number().int().positive().optional().nullable(),
  status: z.enum(["active", "paused", "completed", "archived"]).default("active"),
  topics: z.array(z.string()).optional(),
  media: z.any().optional(), // JSONB - will validate structure if needed
  sources: z.any().optional(), // JSONB - will validate structure if needed
  // Sharing & SEO fields
  seo_image_url: z.string().url().optional().nullable(),
  spread_headline: z.string().optional().nullable(),
  spread_context: z.string().optional().nullable(),
  spread_cta: z.string().optional().nullable(),
  share_messages: z.array(shareMessageSchema).optional().nullable(),
});

/**
 * Admin endpoint for managing petitions (campaigns)
 * GET: List all petitions with counts
 * POST: Create a new petition
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return res.status(401).json(errorResponse("Authentication failed"));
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
      console.error("[admin/petitions/index] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // GET: List all petitions
    if (req.method === "GET") {
      const { status, includeArchived } = req.query;

      let query = supabase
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
          seo_image_url,
          spread_headline,
          spread_context,
          spread_cta,
          share_messages,
          created_at,
          updated_at
        `)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });

      // Filter by status if provided
      if (status && typeof status === "string") {
        query = query.eq("status", status);
      }

      // Exclude archived by default unless requested
      if (includeArchived !== "true") {
        query = query.neq("status", "archived");
      }

      const { data: campaigns, error } = await query;

      if (error) {
        console.error("[admin/petitions/index] petitions fetch failed", error);
        return res.status(500).json(errorResponse("petitions_fetch_failed", "Couldn't load petitions. Please try again."));
      }

      // Get counts for each campaign
      const petitionsWithCounts = await Promise.all(
        (campaigns || []).map(async (campaign) => {
          const [signatureResult, videoResult] = await Promise.all([
            supabase
              .from("campaign_signatures")
              .select("*", { count: "exact", head: true })
              .eq("campaign_id", campaign.id),
            supabase
              .from("campaign_videos")
              .select("*", { count: "exact", head: true })
              .eq("campaign_id", campaign.id)
              .eq("status", "ready"),
          ]);

          return {
            ...campaign,
            signature_count: signatureResult.count || 0,
            video_count: videoResult.count || 0,
          };
        })
      );

      return res.status(200).json(successResponse(petitionsWithCounts));
    }

    // POST: Create a new petition
    if (req.method === "POST") {
      const parseResult = createPetitionSchema.safeParse(req.body);

      if (!parseResult.success) {
        return res.status(400).json(
          errorResponse(parseResult.error.errors.map(e => e.message).join(", "))
        );
      }

      const petitionData = parseResult.data;

      // Check if slug already exists
      const { data: existingPetition } = await supabase
        .from("campaigns")
        .select("id")
        .eq("slug", petitionData.slug)
        .is("deleted_at", null)
        .single();

      if (existingPetition) {
        return res.status(409).json(errorResponse("A petition with this slug already exists"));
      }

      // Generate default share messages if not provided
      const shareMessages = petitionData.share_messages && petitionData.share_messages.length > 0
        ? petitionData.share_messages
        : generateDefaultShareMessages(petitionData.title);

      // Create the petition
      const { data: newPetition, error: createError } = await supabase
        .from("campaigns")
        .insert({
          title: petitionData.title,
          slug: petitionData.slug,
          hook: petitionData.hook || null,
          description: petitionData.description || null,
          hero_image_url: petitionData.hero_image_url || null,
          hero_video_url: petitionData.hero_video_url || null,
          gofundme_url: petitionData.gofundme_url || null,
          signature_goal: petitionData.signature_goal || null,
          video_goal: petitionData.video_goal || null,
          status: petitionData.status,
          topics: petitionData.topics || [],
          media: petitionData.media || [],
          sources: petitionData.sources || [],
          // Sharing & SEO fields
          seo_image_url: petitionData.seo_image_url || null,
          spread_headline: petitionData.spread_headline || null,
          spread_context: petitionData.spread_context || null,
          spread_cta: petitionData.spread_cta || null,
          share_messages: shareMessages,
        })
        .select()
        .single();

      if (createError) {
        console.error("Error creating petition:", createError);
        return res.status(500).json(errorResponse("petition_create_failed", "Couldn't create the petition. Please try again."));
      }

      // Create default email template for signature confirmations
      // Variables supported: {{firstName}}, {{lastName}}, {{signatureCount}}, {{shareUrl}},
      // {{xShareUrl}}, {{voiceUrl}}, {{nominateUrl}}, {{gofundmeUrl}}, {{campaignTitle}},
      // {{inviteCode}}, {{petitionUrl}}
      const defaultEmailTemplate = {
        campaign_id: newPetition.id,
        name: "Signature Confirmation",
        subject: "You signed a petition for {{campaignTitle}} - Here's how to help",
        html_template: `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Thanks for signing</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <h1 style="color: #111; font-size: 24px; margin-bottom: 16px;">Thanks for signing, {{firstName}}!</h1>

  <p style="font-size: 16px; margin-bottom: 16px;">You're one of <strong>{{signatureCount}}</strong> people calling for more coverage of this important issue.</p>

  <h2 style="color: #111; font-size: 18px; margin-top: 24px; margin-bottom: 12px;">You can help by:</h2>
  <ol style="font-size: 16px; padding-left: 20px;">
    <li style="margin-bottom: 8px;"><a href="{{petitionUrl}}" style="color: #2563eb;">Voting on who should speak about this</a></li>
    <li style="margin-bottom: 8px;"><a href="{{shareUrl}}" style="color: #2563eb;">Sharing the petition</a> with friends and family</li>
    <li style="margin-bottom: 8px;">Tagging journalists and podcasters who should see this</li>
  </ol>

  <h2 style="color: #111; font-size: 18px; margin-top: 24px; margin-bottom: 12px;">We'll update you when:</h2>
  <ul style="font-size: 16px; padding-left: 20px; color: #555;">
    <li style="margin-bottom: 8px;">We reach milestone signatures</li>
    <li style="margin-bottom: 8px;">Media outlets start covering it</li>
    <li style="margin-bottom: 8px;">Podcasts book guests to discuss it</li>
  </ul>

  <div style="margin-top: 24px; text-align: center;">
    <a href="{{xShareUrl}}" style="display: inline-block; background: #000; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Share on X</a>
  </div>

  <p style="font-size: 14px; color: #666; margin-top: 32px; padding-top: 16px; border-top: 1px solid #eee;">
    — The dLogos Team
  </p>
</body>
</html>`,
        trigger_type: "signature",
        is_active: true,
      };

      const { error: templateError } = await supabase
        .from("campaign_email_templates")
        .insert(defaultEmailTemplate);

      if (templateError) {
        // Log but don't fail the petition creation
        console.error("Error creating default email template:", templateError);
      }

      return res.status(201).json(successResponse(newPetition));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in admin petitions:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
