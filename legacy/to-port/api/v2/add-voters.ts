import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle, extractTweetId } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { AddVoterSchema } from "@/schemas/podcast";
import { ApifyService } from "@/services/apify";
import { submitEffect } from "@/services/opsRunner";
import {
  fetchTweetDetailsBatch,
  createVotesBatch,
  prefetchProfiles,
  resolveNomineesAndVoters,
  TweetDetails,
  nominationUrlsFor,
} from "@/admin-legacy/lib/voteProcessing";

export const config = {
  maxDuration: 120, // 2 minutes - Apify profile scraping is slow for bulk uploads
};

/**
 * Adds voters to podcast guest nominations.
 * Supports both single vote and batch operations (up to 100 votes).
 *
 * Single vote mode:
 * - Provide nominee, voter, and optional tweetUrl
 *
 * Batch mode:
 * - Provide votes array with up to 100 items
 * - Batches X API calls to fetch up to 100 tweets at once
 *
 * Flow:
 * 1. Validates admin access (dLogos email required)
 * 2. Batch fetches tweet details from X API if needed
 * 3. Gets or creates nominee profiles in reserved_profiles
 * 4. Gets or creates voter profiles in profiles table
 * 5. Creates signatures in nomination_signatures table
 * 6. Returns detailed results
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Apply security
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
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

    // Validate requester has admin access
    const { data: requesterProfile, error: requesterProfileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", requesterProfileId)
      .single();

    if (requesterProfileError) {
      console.error("[add-voters] fetch requester profile failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("fetch_requester_profile_failed", "Couldn't fetch requester profile. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res
        .status(403)
        .json(errorResponse("Access denied. Only admins with dlogos email can perform this action"));
    }

    // Validate request body
    const validationResult = AddVoterSchema.safeParse(req.body);
    if (!validationResult.success) {
      const errorMessage = validationResult.error.issues
        .map((err: { path: (string | number)[]; message: string }) => `${err.path.join(".")}: ${err.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const { podcastId, podcastSlug, nominee, voter, tweetUrl, votes } = validationResult.data;

    // Determine if this is a single vote or batch operation
    const isBatchMode = !!votes && votes.length > 0;
    const votesToProcess = isBatchMode
      ? votes
      : [{ nominee: nominee!, voter: voter!, tweetUrl }];

    // Enforce 100 vote limit - max allowed by X API
    if (votesToProcess.length > 100) {
      return res.status(400).json(
        errorResponse(`Too many votes. Maximum 100 votes per request, received ${votesToProcess.length}`)
      );
    }

    // Get podcast by ID or slug
    let finalPodcastId: string;
    let podcastSlugForResponse: string;

    if (podcastId) {
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id, slug")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(errorResponse(`Podcast not found: ${podcastId}`));
      }

      finalPodcastId = podcast.id;
      podcastSlugForResponse = podcast.slug;
    } else if (podcastSlug) {
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id, slug")
        .eq("slug", podcastSlug)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(errorResponse(`Podcast not found: ${podcastSlug}`));
      }

      finalPodcastId = podcast.id;
      podcastSlugForResponse = podcast.slug;
    } else {
      return res.status(400).json(errorResponse("Either podcastId or podcastSlug must be provided"));
    }

    // Initialize Apify service for scraping user profiles
    const apifyService = new ApifyService();

    // Extract all tweet IDs for batch fetching
    const tweetIds: string[] = [];
    const voteToTweetIdMap = new Map<number, string>();

    for (let i = 0; i < votesToProcess.length; i++) {
      const vote = votesToProcess[i];
      if (vote.tweetUrl) {
        const tweetId = extractTweetId(vote.tweetUrl);
        if (tweetId) {
          tweetIds.push(tweetId);
          voteToTweetIdMap.set(i, tweetId);
        }
      }
    }

    // Always fetch tweet details when we have tweet URLs — even when the CSV
    // ships timestamps. We need the tweet text to seed the signature's
    // `comment` column so it surfaces in the supporters table. The X API call
    // is best-effort: on failure we proceed with whatever we have (timestamps
    // from the CSV, no comment).
    let tweetDetailsMap = new Map<string, TweetDetails>();

    if (tweetIds.length > 0) {
      // Validate tweet IDs don't exceed X API batch limit. The admin UI
      // (AddVotesForNomination) already batches at 100 votes per request.
      if (tweetIds.length > 100) {
        return res.status(400).json(
          errorResponse(`Too many tweet URLs. Maximum 100 tweets per request, received ${tweetIds.length}`)
        );
      }

      try {
        tweetDetailsMap = await fetchTweetDetailsBatch(tweetIds);
      } catch (error) {
        console.error("Error fetching tweet details (will proceed without text/timestamps from X):", error);
      }
    }

    // Get unique nominees and voters to minimize API calls
    const uniqueNominees = new Set<string>();
    const uniqueVoters = new Set<string>();

    for (const vote of votesToProcess) {
      const normalizedNominee = formatTwitterHandle(vote.nominee) ?? vote.nominee;
      const normalizedVoter = formatTwitterHandle(vote.voter) ?? vote.voter;
      uniqueNominees.add(normalizedNominee);
      uniqueVoters.add(normalizedVoter);
    }

    // === PRE-FLIGHT: Batch check existing profiles to minimize Apify calls ===
    const allHandles = Array.from(new Set([...Array.from(uniqueNominees), ...Array.from(uniqueVoters)]));
    const { profileCache, existingReservedHandles } = await prefetchProfiles(allHandles, supabase);

    // existingReservedHandles is now identical to profileCache keys (reserved rows live in profiles).
    const needApify = allHandles.filter(h => !profileCache.has(h)).length;
    console.log(`[add-voters] Pre-flight: ${profileCache.size} in profiles (incl. reserved), ${needApify} need Apify`);

    // === Process nominees and voters with concurrency limit ===
    const { successfulNominees, voterData } = await resolveNomineesAndVoters(
      uniqueNominees,
      uniqueVoters,
      profileCache,
      existingReservedHandles,
      supabase,
      apifyService
    );

    // Prepare votes for batch insert
    const processedVotes: Array<{
      podcastId: string;
      nomineeHandle: string;
      voterHandle: string;
      voterId: string;
      contentUrl?: string | null;
      tweetId?: string | null;
      timestamp?: string | null;
      tweetText?: string | null;
    }> = [];

    const errors: Array<{ error: string; nominee: string; voter: string }> = [];

    for (let i = 0; i < votesToProcess.length; i++) {
      const vote = votesToProcess[i];
      const normalizedNominee = formatTwitterHandle(vote.nominee) ?? vote.nominee;
      const normalizedVoter = formatTwitterHandle(vote.voter) ?? vote.voter;

      if (!successfulNominees.has(normalizedNominee)) {
        errors.push({
          error: `Failed to process nominee: ${normalizedNominee}`,
          nominee: vote.nominee,
          voter: vote.voter,
        });
        continue;
      }

      const voterInfo = voterData.get(normalizedVoter);
      if (!voterInfo) {
        errors.push({
          error: `Failed to process voter: ${normalizedVoter}`,
          nominee: vote.nominee,
          voter: vote.voter,
        });
        continue;
      }

      processedVotes.push({
        podcastId: finalPodcastId,
        nomineeHandle: normalizedNominee,
        voterHandle: voterInfo.handle,
        voterId: voterInfo.id,
        contentUrl: vote.tweetUrl || null,
        tweetId: voteToTweetIdMap.get(i) || null,
        timestamp: vote.timestamp || null,
        tweetText: vote.tweetText || null,
      });
    }

    // Batch create votes
    const voteResults = await createVotesBatch(processedVotes, supabase, tweetDetailsMap);
    // The new signatures' Slack summary and in-app notifications: ONE ops-runner side effect (no
    // database trigger sends them since 2026-10-30). Never throws; a failure is reported.
    const newSignatureIds = voteResults.flatMap((r) => (r.signatureId ? [r.signatureId] : []));
    if (newSignatureIds.length) await submitEffect("vote.recorded", { signatureIds: newSignatureIds, source: "admin" });

    // Combine results with errors
    const allResults = [...voteResults];
    for (const error of errors) {
      allResults.push({
        success: false,
        error: error.error,
        nomineeHandle: error.nominee,
        voterHandle: error.voter,
      });
    }

    const nominationUrls = await nominationUrlsFor(supabase, podcastSlugForResponse, allResults);

    const successCount = allResults.filter(r => r.success).length;
    const failureCount = allResults.filter(r => !r.success).length;

    // Check if we had tweet URLs but couldn't fetch details
    const hadTweetUrls = tweetIds.length > 0;
    const missedTweetDetails = hadTweetUrls && tweetDetailsMap.size === 0;
    const partialTweetDetails = hadTweetUrls && tweetDetailsMap.size > 0 && tweetDetailsMap.size < tweetIds.length;

    // Return appropriate response based on mode
    if (!isBatchMode) {
      // Single vote mode - return simple response for backward compatibility
      const result = allResults[0];
      if (result.success) {
        const responseData: any = {
          message: "Vote added successfully",
          nominationUrls,
        };

        // Add warning if tweet details couldn't be fetched
        if (missedTweetDetails) {
          responseData.warning = "Could not fetch tweet details (possible rate limit). Vote created with current timestamp.";
        }

        return res.status(200).json(successResponse(responseData));
      } else {
        return res.status(400).json(errorResponse(result.error || "Failed to create vote"));
      }
    } else {
      // Batch mode - return detailed results
      const responseData: any = {
        message: `Processed ${votesToProcess.length} votes: ${successCount} succeeded, ${failureCount} failed`,
        summary: {
          total: votesToProcess.length,
          succeeded: successCount,
          failed: failureCount,
        },
        results: allResults,
        nominationUrls,
      };

      // Add warnings if tweet details couldn't be fetched
      if (missedTweetDetails) {
        responseData.warning = "Could not fetch any tweet details (possible rate limit). Votes created with current timestamps.";
      } else if (partialTweetDetails) {
        responseData.warning = `Could only fetch ${tweetDetailsMap.size} of ${tweetIds.length} tweet details. Some votes created with current timestamps.`;
      }

      return res.status(200).json(successResponse(responseData));
    }
  } catch (error) {
    console.error("Error in AddVoters:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
