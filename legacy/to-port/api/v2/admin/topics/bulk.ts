import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId, getDeepAuthUserIds } from "@/utils/authServer";
import { BulkCreateTopicSchema } from "@/schemas/topic";
import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";
import { classifyTopicType } from "@/utils/topicClassifier";
import { getOrCreateProfile } from "@/admin-legacy/utils/profileResolver";
import { ApifyService } from "@/services/apify";
import { Topic } from "@/interfaces/podcast";

interface TopicResult {
  index: number;
  success: boolean;
  topic?: Topic;
  error?: string;
  message?: string;
}

/**
 * POST /api/v2/admin/topics/bulk - Bulk create topics (admin only)
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return res.status(401).json(errorResponse("Authentication failed"));
  }

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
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
      console.error("[admin/topics/bulk] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required. Only @dlogos.xyz accounts can create topics in bulk."));
    }

    const { supabaseUserId } = await getDeepAuthUserIds(req);
    if (!supabaseUserId) {
      return res.status(401).json(errorResponse("Authentication required"));
    }

    // Validate request body
    const validation = BulkCreateTopicSchema.safeParse(req.body);
    if (!validation.success) {
      const errorMessage = validation.error.issues
        .map((err) => `${err.path.join(".")}: ${err.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const { topics, post_as_dlogos } = validation.data;
    const serviceClient = createBackendServiceRoleClient();
    const fallbackAuthorId = await resolveAuthorId(supabase, post_as_dlogos, supabaseUserId);
    const results: TopicResult[] = [];

    // Initialize ApifyService once for all topics that need profile resolution
    const hasAskedBy = topics.some((t) => t.asked_by);
    const apifyService = hasAskedBy ? new ApifyService() : null;

    // Cache resolved profiles to avoid duplicate lookups within the same batch
    const profileCache = new Map<string, { handle: string; id: string }>();

    // Process each topic
    for (let i = 0; i < topics.length; i++) {
      const topicData = topics[i];

      try {
        // Classify type if not provided
        const type = topicData.type ?? (await classifyTopicType(topicData.title));

        // Look up nomination_id from podcast_nomination_votes
        let nominationId: string | null = null;
        const { data: nomination } = await serviceClient
          .from("podcast_nomination_votes")
          .select("id")
          .eq("podcast_id", topicData.podcast_id)
          .ilike("x_handle", topicData.speaker_x_handle as string)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (nomination) {
          nominationId = nomination.id;
        }

        // Resolve creator_id: use asked_by profile if provided, else fallback author
        let creatorId = fallbackAuthorId;
        if (topicData.asked_by && apifyService) {
          try {
            const normalizedHandle = topicData.asked_by.toLowerCase();

            // Check cache first
            if (profileCache.has(normalizedHandle)) {
              creatorId = profileCache.get(normalizedHandle)!.id;
            } else {
              const profileData = await getOrCreateProfile(
                topicData.asked_by,
                serviceClient,
                apifyService
              );
              profileCache.set(normalizedHandle, profileData);
              creatorId = profileData.id;
            }
          } catch (profileError) {
            // Graceful fallback: if profile resolution fails, use admin as creator
            console.warn(
              `Failed to resolve asked_by "${topicData.asked_by}" for topic "${topicData.title}", falling back to admin:`,
              (profileError as Error).message
            );
          }
        }

        // Insert the topic
        const { data: newTopic, error: createError } = await serviceClient
          .from("topics")
          .insert({
            type,
            title: topicData.title,
            description: topicData.description || null,
            nomination_id: nominationId,
            podcast_id: topicData.podcast_id,
            speaker_x_handle: topicData.speaker_x_handle,
            source_url: topicData.source_url || null,
            creator_id: creatorId,
          })
          .select(`
            id,
            type,
            title,
            description,
            nomination_id,
            podcast_id,
            speaker_x_handle,
            source_url,
            creator_id,
            created_at,
            updated_at
          `)
          .single();

        if (createError) {
          console.error("[admin/topics/bulk] topic create failed", createError);
          results.push({
            index: i,
            success: false,
            error: "topic_create_failed",
            message: "Couldn't create this topic.",
          });
          continue;
        }

        // Auto-upvote for the creator (asked_by user or admin)
        await serviceClient
          .from("topic_votes")
          .insert({
            topic_id: newTopic.id,
            voter_id: creatorId,
          });

        results.push({
          index: i,
          success: true,
          topic: {
            ...newTopic,
            votes_count: 1,
            comments_count: 0,
            has_voted: true,
          },
        });
      } catch (error) {
        console.error("[admin/topics/bulk] topic processing failed", error);
        results.push({
          index: i,
          success: false,
          error: "topic_processing_failed",
          message: "Couldn't process this topic.",
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return res.status(200).json(
      successResponse({
        results,
        summary: {
          total: topics.length,
          succeeded,
          failed,
        },
      })
    );
  } catch (error) {
    console.error("Error in bulk topics creation:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in again and retry."));
    }

    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
