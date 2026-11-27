// DEPRECATED (architecture v2, 2026-10-12): votes are nomination_signatures rows written by the signatures route; no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { CreatePodcastNomVotesSchema, DeletePodcastNomVotesSchema, UpdateVoteCommentSchema } from "@/schemas/podcast";
import { PodcastNominationVote } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { z } from "zod";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastNominationVote | any>>
) {
  const { method } = req;

  // Apply security for POST, PUT, and DELETE methods
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "PUT", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  // Common validation: podcast ID (required for all methods)
  const podcastIdSchema = z.object({
    id: z.string().uuid("Invalid podcast ID format")
  });
  const idValidation = podcastIdSchema.safeParse(req.query);
  
  if (!idValidation.success) {
    return res.status(400).json(
      errorResponse(`Invalid podcast ID: ${idValidation.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }
  
  const { id: podcastId } = idValidation.data;

  if (method === "POST") {
    try {
      const userProfileId = await getAllAuthUserProfileId(req, supabase);

      // Validate request body
      const bodyValidation = CreatePodcastNomVotesSchema.safeParse(req.body);

      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { x_handle, comment, field, has_warm_connection, warm_connection_details } = bodyValidation.data;

      if (!x_handle) {
        return res.status(400).json(errorResponse("X handle is required"));
      }

      // Normalize x_handle to @lowercase canonical form
      const normalizedXHandle = x_handle.startsWith("@")
        ? x_handle.toLowerCase()
        : `@${x_handle.toLowerCase()}`;

      // Check if podcast exists
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(
          errorResponse("Podcast not found")
        );
      }

      // Check if user has already voted for this nomination (podcast_id + x_handle)
      const { data: existingVote, error: checkVoteError } = await supabase
        .from("podcast_nomination_votes")
        .select("id")
        .eq("podcast_id", podcastId)
        .eq("x_handle", normalizedXHandle)
        .eq("voter_id", userProfileId)
        .maybeSingle();

      if (checkVoteError) {
        console.error("Error checking existing vote:", checkVoteError);
        return res.status(500).json(
          errorResponse("check_existing_vote_failed", "Couldn't check existing vote. Please try again.")
        );
      }

      if (existingVote) {
        // Vote already exists
        return res.status(409).json(
          errorResponse("You have already voted for this nomination")
        );
      }

      // Create a new vote
      const { data: newVote, error: voteError } = await supabase
        .from("podcast_nomination_votes")
        .insert({
          podcast_id: podcastId,
          x_handle: normalizedXHandle,
          voter_id: userProfileId,
          comment: comment || null,
          field: field || null,
          has_warm_connection: has_warm_connection || false,
          warm_connection_details: has_warm_connection ? (warm_connection_details || null) : null,
          source: "app"
        })
        .select(`
          id,
          podcast_id,
          x_handle,
          voter_id,
          comment,
          field,
          has_warm_connection,
          warm_connection_details,
          created_at,
          updated_at,
          source,
          content_url,
          image_url,
          podcast:podcasts(id, name, slug, image_url)
        `)
        .single();

      if (voteError) {
        console.error("Failed to create vote:", voteError);
        return res.status(500).json(
          errorResponse("create_nomination_failed", "Couldn't create nomination. Please try again.")
        );
      }

      // Supabase returns podcast as array, extract first element
      const vote: PodcastNominationVote = {
        ...newVote,
        podcast: Array.isArray(newVote.podcast) ? newVote.podcast[0] : newVote.podcast
      };

      return res.status(201).json(
        successResponse({
          vote,
        })
      );

    } catch (error) {
      console.error("Error creating nomination:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
      }

      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "PUT") {
    try {
      // Validate x_handle from query
      const queryValidation = DeletePodcastNomVotesSchema.safeParse(req.query);

      if (!queryValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid parameters: ${queryValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { x_handle } = queryValidation.data;

      if (!x_handle) {
        return res.status(400).json(errorResponse("X handle is required"));
      }

      // Normalize x_handle to @lowercase canonical form
      const normalizedXHandle = x_handle.startsWith("@")
        ? x_handle.toLowerCase()
        : `@${x_handle.toLowerCase()}`;
      const userProfileId = await getAllAuthUserProfileId(req, supabase);

      // Validate request body
      const bodyValidation = UpdateVoteCommentSchema.safeParse(req.body);

      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { comment } = bodyValidation.data;

      // Check if podcast exists
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(
          errorResponse("Podcast not found")
        );
      }

      // Check if the vote exists for this user
      const { data: existingVote, error: checkVoteError } = await supabase
        .from("podcast_nomination_votes")
        .select("id")
        .eq("podcast_id", podcastId)
        .eq("x_handle", normalizedXHandle)
        .eq("voter_id", userProfileId)
        .maybeSingle();

      if (checkVoteError) {
        console.error("Error checking existing vote:", checkVoteError);
        return res.status(500).json(
          errorResponse("check_existing_vote_update_failed", "Couldn't check existing vote. Please try again.")
        );
      }

      if (!existingVote) {
        return res.status(404).json(
          errorResponse("Vote not found")
        );
      }

      // Update the vote
      const { data: updatedVote, error: updateError } = await supabase
        .from("podcast_nomination_votes")
        .update({
          comment: comment || null
        })
        .eq("id", existingVote.id)
        .select(`
          id,
          podcast_id,
          x_handle,
          voter_id,
          comment,
          created_at,
          updated_at,
          source,
          content_url,
          image_url,
          podcast:podcasts(id, name, slug, image_url)
        `)
        .single();

      if (updateError) {
        console.error("Failed to update vote:", updateError);
        return res.status(500).json(
          errorResponse("update_vote_failed", "Couldn't update vote. Please try again.")
        );
      }

      // Supabase returns podcast as array, extract first element
      const vote: PodcastNominationVote = {
        ...updatedVote,
        podcast: Array.isArray(updatedVote.podcast) ? updatedVote.podcast[0] : updatedVote.podcast
      };

      return res.status(200).json(
        successResponse({
          vote,
        })
      );

    } catch (error) {
      console.error("Error updating vote:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
      }

      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "DELETE") {
    try {
      // Validate x_handle from query
      const queryValidation = DeletePodcastNomVotesSchema.safeParse(req.query);

      if (!queryValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid parameters: ${queryValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { x_handle } = queryValidation.data;

      if (!x_handle) {
        return res.status(400).json(errorResponse("X handle is required"));
      }

      // Normalize x_handle to @lowercase canonical form
      const normalizedXHandle = x_handle.startsWith("@")
        ? x_handle.toLowerCase()
        : `@${x_handle.toLowerCase()}`;
      const userProfileId = await getAllAuthUserProfileId(req, supabase);

      // Check if podcast exists
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(
          errorResponse("Podcast not found")
        );
      }

      // Check if the vote exists for this user
      const { data: existingVote, error: checkVoteError } = await supabase
        .from("podcast_nomination_votes")
        .select("id")
        .eq("podcast_id", podcastId)
        .eq("x_handle", normalizedXHandle)
        .eq("voter_id", userProfileId)
        .maybeSingle();

      if (checkVoteError) {
        console.error("Error checking existing vote:", checkVoteError);
        return res.status(500).json(
          errorResponse("check_existing_vote_delete_failed", "Couldn't check existing vote. Please try again.")
        );
      }

      if (!existingVote) {
        return res.status(404).json(
          errorResponse("Vote not found")
        );
      }

      // Delete the vote
      const { error: deleteError } = await supabase
        .from("podcast_nomination_votes")
        .delete()
        .eq("id", existingVote.id);

      if (deleteError) {
        console.error("Failed to delete vote:", deleteError);
        return res.status(500).json(
          errorResponse("delete_vote_failed", "Couldn't delete vote. Please try again.")
        );
      }

      return res.status(204).end();

    } catch (error) {
      console.error("Error deleting vote:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
      }

      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }
}
