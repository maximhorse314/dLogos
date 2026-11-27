import { extractTweetId, extractTweetUsername } from "@/utils/utils";
import { getDeepAuthUserProfileId } from "@/utils/authServer";

// interfaces
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";

// utils
import { CreatePetitionSchema, PetitionsQuerySchema } from "@/schemas/petition";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";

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
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 10, windowMs: 60000 }, // Stricter for write operations
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }

  const supabase = createBackendSupabaseClient(req);
  
  if (method === "GET") {
    try {
      // Validate and parse query parameters
      const validationResult = PetitionsQuerySchema.safeParse(req.query);

      if (!validationResult.success) {
        return res.status(400).json(
          errorResponse(`Invalid query parameters: ${validationResult.error.message}`)
        );
      }

      const { topics, page, limit, is_featured } = validationResult.data;

      const { data: petitions, error } = await supabase
        .rpc("get_petitions", {
          topic_names: topics,
          items_per_page: limit,
          current_page: page,
          is_featured,
        });

      if (error) {
        console.error("Supabase RPC error:", error);
        return res.status(500).json(
          errorResponse("fetch_petitions_failed", "Failed to fetch petitions. Please try again.")
        );
      }

      return res.status(200).json(
        successResponse(petitions || [])
      );
    } catch (error) {
      console.error("Error in petitions API:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "POST") {
    try {
      // Validate the request body
      const validationResult = CreatePetitionSchema.safeParse(req.body);

      if (!validationResult.success) {
        return res.status(400).json(
          errorResponse(`Invalid petition data: ${validationResult.error.message}`)
        );
      }

      const petitionData = validationResult.data;
      const { speakers, beneficiaries, tweets, ...mainPetitionData } = petitionData;

      // Get authenticated user's profile ID
      const creatorId = await getDeepAuthUserProfileId(req, supabase);

      const petitionWithCreator = {
        ...mainPetitionData,
        creator_id: creatorId
      };

      // Insert the main petition first (required)
      const { data: petition, error: petitionError } = await supabase
        .from("petitions")
        .insert([petitionWithCreator])
        .select()
        .single();

      if (petitionError) {
        console.error("Error creating petition:", petitionError);
        return res.status(500).json({
          success: false,
          error: "create_petition_failed",
          message: "Failed to create petition. Please try again.",
        });
      }

      const petitionId = petition.id;

      // Prepare related data arrays
      const relatedDataPromises = [];

      // Only add promises if we have data to insert
      if (speakers && speakers.length > 0) {
        const speakersWithPetitionId = speakers.map(speaker => ({
          ...speaker,
          petition_id: petitionId
        }));

        relatedDataPromises.push(supabase
          .from("petition_speakers")
          .insert(speakersWithPetitionId)
          .select());
      }

      if (beneficiaries && beneficiaries.length > 0) {
        const beneficiariesWithPetitionId = beneficiaries.map(beneficiary => ({
          ...beneficiary,
          petition_id: petitionId
        }));

        relatedDataPromises.push(supabase
          .from("petition_beneficiaries")
          .insert(beneficiariesWithPetitionId)
          .select());
      }

      // Process tweets separately because we need to fetch details from Twitter API
      if (tweets && tweets.length > 0) {
        for (const tweet of tweets) {
          try {
            const tweetId = extractTweetId(tweet.tweet_url);
            const username = extractTweetUsername(tweet.tweet_url);

            if (!tweetId || !username) {
              console.error("Invalid tweet URL:", tweet.tweet_url);
              continue;
            }

            // Insert tweet into database
            const { error: tweetError } = await supabase
              .from("tweets")
              .insert({
                petition_id: petitionId,
                tweet_id: tweetId,
                username: username,
                content: `Tweet from ${username}`,
                created_at: new Date().toISOString(),
              });

            if (tweetError) {
              console.error("Error inserting tweet:", tweetError);
              // Continue with petition creation even if tweet insertion fails
            }
          } catch (error) {
            console.error("Error processing tweet:", error);
            // Continue with other tweets
          }
        }
      }

      // Resolve all promises
      const results = await Promise.all(relatedDataPromises);

      // Now construct response with properly typed results
      const transformedPetition = {
        ...petition,
        speakers: speakers && speakers.length > 0 ? results[0].data || [] : [],
        beneficiaries: beneficiaries && beneficiaries.length > 0 ?
          (speakers && speakers.length > 0 ? results[1].data || [] : results[0].data || []) : []
      };

      // // Revalidate the petitions list page
      // try {
      //   await res.revalidate('/');

      //   return res.status(201).json({
      //     success: true,
      //     data: transformedPetition,
      //   });
      // } catch (err) {
      //   console.error('Failed to revalidate:', err);

      return res.status(201).json({
        success: true,
        data: transformedPetition,
      });
      // }
    } catch (error) {
      console.error("Error in create petition API:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json({
          success: false,
          error: "unauthorized",
          message: "You need to sign in to do that.",
        });
      }

      return res.status(500).json({
        success: false,
        error: "internal_error",
        message: "Something went wrong. Please try again.",
      });
    }
  } else {
    return res.status(405).json({
      success: false,
      error: `Method ${method} Not Allowed`,
    });
  }
}
