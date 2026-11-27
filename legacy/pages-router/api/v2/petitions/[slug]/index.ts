import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import { getDeepAuthUserProfileId } from "@/utils/authServer";

// interfaces
import type { NextApiRequest, NextApiResponse } from "next";
import type {
  Profile,
  Petition,
  PetitionSignature,
  PetitionBacker,
} from "@/interfaces/petition";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { UpdatePetitionSchema } from "@/schemas/petition";
import { extractTweetId, extractTweetUsername } from "@/utils/utils";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid petition slug")
});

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
      allowedMethods: ["PUT", "DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 }, // Reasonable for petition updates
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }

  // Validate query params
  const queryResult = QuerySchema.safeParse(req.query);

  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse("Invalid petition slug")
    );
  }

  const { slug } = queryResult.data;
  const supabase = createBackendSupabaseClient(req);

  // First, convert slug to ID
  const { data: petitionRef, error: slugError } = await supabase
    .from("petitions")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (slugError) {
    console.error("Error fetching petition by slug:", slugError);
    return res.status(slugError.code === "PGRST116" ? 404 : 500)
      .json(
        errorResponse(slugError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition")
      );
  }

  const id = petitionRef.id;

  if (method === "GET") {
    try {
      let featuredSignatures: any[] = [];
      let totalSignaturesCount: number = 0;

      // Get featured signatures
      const { data: _featuredSignatures, error: signaturesError } = await supabase
        .from("petition_signatures")
        .select(`
          id,
          amount,
          comment,
          created_at,
          updated_at,
          is_public,
          display_name,
          is_featured,
          petition_id,
          signer_id,
          profiles:signer_id(
            id,
            supabase_user_id,
            first_name,
            last_name,
            image_url,
            x_handle
          )
        `)
        .eq("petition_id", id)
        .eq("is_featured", true)
        .order("created_at", { ascending: false });

      if (signaturesError) {
        console.error("Error fetching featured signatures:", signaturesError);
      } else {
        featuredSignatures = _featuredSignatures || [];
      }

      // Get total signature count
      const { count, error: countError } = await supabase
        .from("petition_signatures")
        .select("id", { count: "exact", head: true })
        .eq("petition_id", id);

      if (countError) {
        console.error("Error fetching signature count:", countError);
      } else {
        totalSignaturesCount = count || 0;
      }

      // S-TODO-1: Check if the rpc function makes more sense
      // Single query to fetch petition and all related data
      const { data: petition, error: petitionError } = await supabase
        .from("petitions")
        .select(`
          id,
          title,
          hook,
          description,
          image_url,
          current_amount,
          goal_amount,
          created_at,
          updated_at,
          scheduled_at,
          location,
          creator_id,
          status,
          topics,
          media,
          speakers:petition_speakers(
            id,
            name,
            bio,
            image_url,
            relevance,
            x_handle,
            has_responded
          ),
          beneficiaries:petition_beneficiaries(
            id,
            name,
            description,
            image_url,
            x_handle
          ),
          backers:petition_backers(
            id,
            petition_id,
            amount,
            created_at,
            backer_id,
            session_id,
            status,
            is_public,
            profiles:backer_id(
              id,
              first_name,
              last_name,
              image_url,
              x_handle
            )
          ),
          profiles:creator_id(
            first_name,
            last_name,
            image_url,
            x_handle,
            supabase_user_id
          )
        `)
        .eq("id", id)
        .is("deleted_at", null)
        .single();

      if (petitionError) {
        console.error("Error fetching petition:", petitionError);

        return res.status(petitionError.code === "PGRST116" ? 404 : 500)
          .json(
            errorResponse(petitionError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition")
          );
      }

      const creator = petition.profiles as unknown as Profile;

      const signatures: PetitionSignature[] = featuredSignatures
        .map(signature => {
          const signer = signature.profiles as unknown as Profile;

          return {
            id: signature.id,
            amount: signature.amount,
            comment: signature.comment,
            created_at: signature.created_at,
            updated_at: signature.updated_at,
            signer_id: signer.id,
            display_name: signature.display_name,
            signer: {
              first_name: signer.first_name,
              last_name: signer.last_name,
              image_url: signer.image_url,
              x_handle: signer.x_handle,
            },
            is_public: signature.is_public,
            petition_id: signature.petition_id,
            is_featured: signature.is_featured,
          };
        });

      // Transform backers to include profile information
      const transformedBackers: PetitionBacker[] = (petition.backers ?? []).map(backer => {
        const backerProfile = backer.profiles as unknown as Profile;
        return {
          id: backer.id,
          petition_id: backer.petition_id,
          amount: backer.amount,
          created_at: backer.created_at,
          backer_id: backer.backer_id,
          session_id: backer.session_id,
          status: backer.status,
          is_public: backer.is_public,
          backer: backerProfile,
        };
      });

      const { profiles, ...petitionWithoutProfiles } = petition;
      const transformedPetition: Petition = {
        ...petitionWithoutProfiles,
        slug,
        creator,
        creator_name: creator ?
          `${creator.first_name || ""} ${creator.last_name || ""}`.trim() :
          "Anonymous",
        creator_image: creator?.image_url,
        creator_handle: creator?.x_handle,
        speakers: petition.speakers || [],
        beneficiaries: petition.beneficiaries || [],
        backers: transformedBackers,
        media: petition.media || [],
        featured_signatures: signatures || [],
        total_signatures_count: totalSignaturesCount
      };

      return res.status(200).json(
        successResponse(transformedPetition)
      );
    } catch (error) {
      console.error("[petitions/[slug]/index] unhandled error", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "PUT") {
    try {
      // Get authenticated user's profile ID
      const userProfileId = await getDeepAuthUserProfileId(req, supabase);

      // Validate that the user is the petition creator
      const { data: petition, error: petitionError } = await supabase
        .from("petitions")
        .select("creator_id")
        .eq("id", id)
        .is("deleted_at", null)
        .single();

      if (petitionError) {
        return res.status(petitionError.code === "PGRST116" ? 404 : 500).json(
          errorResponse(petitionError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition")
        );
      }

      // Check if the current user is the creator
      if (petition.creator_id !== userProfileId) {
        return res.status(403).json(
          errorResponse("Forbidden - Only the creator can update this petition")
        );
      }

      // Validate the update data
      const validationResult = UpdatePetitionSchema.safeParse(req.body);

      if (!validationResult.success) {
        return res.status(400).json(
          errorResponse(`Invalid update data: ${validationResult.error.message}`)
        );
      }

      const { speakers, beneficiaries, tweets, media, ...mainPetitionData } = validationResult.data;

      // Start a transaction to update all related entities
      // First update the main petition table
      const petitionUpdateData = {
        ...(mainPetitionData.title && { title: mainPetitionData.title }),
        ...(mainPetitionData.hook !== undefined && { hook: mainPetitionData.hook }),
        ...(mainPetitionData.description && { description: mainPetitionData.description }),
        ...(mainPetitionData.image_url && { image_url: mainPetitionData.image_url }),
        ...(mainPetitionData.goal_amount && { goal_amount: mainPetitionData.goal_amount }),
        ...(Array.isArray(mainPetitionData.topics) && { topics: mainPetitionData.topics }),
        ...(mainPetitionData.status && { status: mainPetitionData.status }),
        ...(mainPetitionData.scheduled_at !== undefined && { scheduled_at: mainPetitionData.scheduled_at }),
        ...(mainPetitionData.location !== undefined && { location: mainPetitionData.location }),
        ...(Array.isArray(media) && {
          media: media.filter(m => !m._delete).map(m => {
            const { _delete, id, ...mediaData } = m;
            return mediaData;
          })
        }),
      };

      // Only perform the update if there's data to update
      if (Object.keys(petitionUpdateData).length > 0) {
        const { data: updatedPetition, error: updateError } = await supabase
          .from("petitions")
          .update(petitionUpdateData)
          .eq("id", id)
          .select();

        if (updateError) {
          console.error("[petitions/[slug]/index] Failed to update petition", updateError);
          return res.status(500).json(
            errorResponse("update_petition_failed", "Failed to update petition. Please try again.")
          );
        }
      }

      // Handle speakers updates
      if (speakers) {
        // Process speakers - update, insert, or delete
        for (const speaker of speakers) {
          // If _delete flag is set, delete the speaker
          if (speaker._delete && speaker.id) {
            const { error: deleteError } = await supabase
              .from("petition_speakers")
              .delete()
              .eq("id", speaker.id)
              .eq("petition_id", id);

            if (deleteError) {
              console.error("Error deleting speaker:", deleteError);
              // Continue with other operations even if one fails
            }
          }
          // If speaker has ID, update it
          else if (speaker.id) {
            // Remove non-updatable fields
            const { _delete, id: speakerId, ...speakerUpdateData } = speaker;

            const { error: updateError } = await supabase
              .from("petition_speakers")
              .update(speakerUpdateData)
              .eq("id", speakerId)
              .eq("petition_id", id);

            if (updateError) {
              console.error("Error updating speaker:", updateError);
              // Continue with other operations even if one fails
            }
          }
          // Otherwise insert new speaker
          else {
            // Remove non-insertable fields
            const { _delete, id: _, ...speakerInsertData } = speaker;

            const { error: insertError } = await supabase
              .from("petition_speakers")
              .insert({
                ...speakerInsertData,
                petition_id: id
              });

            if (insertError) {
              console.error("Error inserting speaker:", insertError);
              // Continue with other operations even if one fails
            }
          }
        }
      }

      // Handle beneficiaries updates
      if (beneficiaries) {
        // Process beneficiaries - update, insert, or delete
        for (const beneficiary of beneficiaries) {
          // If _delete flag is set, delete the beneficiary
          if (beneficiary._delete && beneficiary.id) {
            const { error: deleteError } = await supabase
              .from("petition_beneficiaries")
              .delete()
              .eq("id", beneficiary.id)
              .eq("petition_id", id);

            if (deleteError) {
              console.error("Error deleting beneficiary:", deleteError);
              // Continue with other operations even if one fails
            }
          }
          // If beneficiary has ID, update it
          else if (beneficiary.id) {
            // Remove non-updatable fields
            const { _delete, id: beneficiaryId, ...beneficiaryUpdateData } = beneficiary;

            const { error: updateError } = await supabase
              .from("petition_beneficiaries")
              .update(beneficiaryUpdateData)
              .eq("id", beneficiaryId)
              .eq("petition_id", id);

            if (updateError) {
              console.error("Error updating beneficiary:", updateError);
              // Continue with other operations even if one fails
            }
          }
          // Otherwise insert new beneficiary
          else {
            // Remove non-insertable fields
            const { _delete, id: _, ...beneficiaryInsertData } = beneficiary;

            const { error: insertError } = await supabase
              .from("petition_beneficiaries")
              .insert({
                ...beneficiaryInsertData,
                petition_id: id
              });

            if (insertError) {
              console.error("Error inserting beneficiary:", insertError);
              // Continue with other operations even if one fails
            }
          }
        }
      }

      // Handle tweets updates
      if (tweets) {
        // Process tweets - update, insert, or delete
        for (const tweet of tweets) {
          // If _delete flag is set, delete the tweet
          if (tweet._delete && tweet.id) {
            const { error: deleteError } = await supabase
              .from("tweets")
              .delete()
              .eq("id", tweet.id)
              .eq("petition_id", id);

            if (deleteError) {
              console.error("Error deleting tweet:", deleteError);
              // Continue with other operations even if one fails
            }
          }
          // If tweet has ID, it's an existing tweet (no updates needed as we don't update tweets)
          else if (tweet.id) {
            // We don't update existing tweets since tweet content doesn't change
            continue;
          }
          // Otherwise insert new tweet
          else if (tweet.tweet_url) {
            const tweetId = extractTweetId(tweet.tweet_url);
            const username = extractTweetUsername(tweet.tweet_url);

            if (!tweetId || !username) {
              console.error("Invalid tweet URL:", tweet.tweet_url);
              continue;
            }

            try {
              // Insert tweet into database
              const { error: insertError } = await supabase
                .from("tweets")
                .insert({
                  petition_id: id,
                  tweet_id: tweetId,
                  username: username,
                  content: `Tweet from ${username}`,
                  created_at: new Date().toISOString(),
                });

              if (insertError) {
                console.error("Error inserting tweet:", insertError);
                // Continue with other operations even if one fails
              }
            } catch (error) {
              console.error("Error processing tweet:", error);
              // Continue with other operations
            }
          }
        }
      }

      // Fetch the updated slug from the petitions table (slug might have changed during update)
      const { data: updatedPetition, error: fetchError } = await supabase
        .from("petitions")
        .select("slug")
        .eq("id", id)
        .is("deleted_at", null)
        .single();

      if (fetchError) {
        console.error("Error fetching updated petition slug:", fetchError);
        return res.status(500).json(
          errorResponse("Failed to fetch updated petition slug")
        );
      }

      return res.status(200).json(
        successResponse({ slug: updatedPetition.slug })
      );
    } catch (error) {
      console.error("[petitions/[slug]/index] PUT failed", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json({
          success: false,
          error: "unauthorized",
          message: "You need to sign in to do that.",
        });
      }

      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "DELETE") {
    try {
      // Get authenticated user's profile ID
      const userProfileId = await getDeepAuthUserProfileId(req, supabase);

      // Validate that the user is the petition creator
      const { data: petition, error: petitionError } = await supabase
        .from("petitions")
        .select("creator_id")
        .eq("id", id)
        .is("deleted_at", null)
        .single();

      if (petitionError) {
        return res.status(petitionError.code === "PGRST116" ? 404 : 500).json(
          errorResponse(petitionError.code === "PGRST116" ? "Petition not found" : "Failed to fetch petition")
        );
      }

      // Check if the current user is the creator
      if (petition.creator_id !== userProfileId) {
        return res.status(403).json(
          errorResponse("Forbidden - Only the creator can delete this petition")
        );
      }

      // Soft delete the petition
      const { error: updateError } = await supabase
        .from("petitions")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id);

      if (updateError) {
        console.error("[petitions/[slug]/index] Failed to delete petition", updateError);
        return res.status(500).json(
          errorResponse("delete_petition_failed", "Failed to delete petition. Please try again.")
        );
      }

      // Success response
      return res.status(200).json(
        successResponse({ slug, deleted: true })
      );
    } catch (error) {
      console.error("Error deleting petition:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json({
          success: false,
          error: "unauthorized",
          message: "You need to sign in to do that.",
        });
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
