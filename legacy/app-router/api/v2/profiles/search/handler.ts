import type { NextApiRequest, NextApiResponse } from "next";
import { ApifyService } from "@/services/apify";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getHighResTwitterAvatar, determineNodeType, isValidTwitterHandle, formatTwitterHandle } from "@/utils/utils";
import { SearchProfilesSchema } from "@/schemas/profile";
import { Profile } from "@/interfaces/petition";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createServerTiming } from "@/utils/serverTiming";
import { NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import { getElasticsearchClient } from "@/services/elasticsearchClient";
import { indexSpeaker, isElasticsearchAvailable } from "@/services/elasticsearchService";
import { searchSpeakers } from "@/services/search";
import { callService } from "@/lib/services/callService";
import { storeXPhoto } from "@/services/profilePhotoService";

// Track Apify call rate limiting
const apifyCallTracker = new Map<string, { count: number; resetTime: number }>();
const APIFY_MAX_CALLS = 5; // Max 5 Apify calls per window
const APIFY_WINDOW_MS = 60000; // 1 minute window

function canMakeApifyCall(): boolean {
  const now = Date.now();
  const key = "global";
  const tracker = apifyCallTracker.get(key);
  
  if (!tracker || now > tracker.resetTime) {
    apifyCallTracker.set(key, { count: 1, resetTime: now + APIFY_WINDOW_MS });
    return true;
  }
  
  if (tracker.count >= APIFY_MAX_CALLS) {
    console.warn(`⚠️ Apify rate limit reached: ${tracker.count}/${APIFY_MAX_CALLS} calls in window`);
    return false;
  }
  
  tracker.count++;
  return true;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<Profile[]>>
) {
  const timing = createServerTiming();
  // Apply security for public profile search
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method, query } = req;
  const apifyService = new ApifyService();

  try {
    if (method === "GET") {
      const validationResult = SearchProfilesSchema.safeParse(query);
      
      if (!validationResult.success) {
        const errorMessage = validationResult.error.errors
          .map(err => err.message)
          .join(", ");
        return res.status(400).json(errorResponse(errorMessage));
      }

      const { name, x_handle, is_kol, skipAutoCreate, page, limit } = validationResult.data;

      const es = getElasticsearchClient();

      // The read (Elasticsearch, then the database). Anything it found is the answer;
      // only an empty result goes on to the Apify auto-create below.
      const { data: found } = await callService(searchSpeakers, { name, xHandle: x_handle, isKol: is_kol, limit, page });
      timing.mark("search");
      if (found.source !== null) {
        if (found.source === "elasticsearch") {
          res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=30");
          res.setHeader("Server-Timing", timing.header());
        }
        return res.status(200).json(successResponse(found.profiles));
      }

      const results: Profile[] = [];

      // If database didn't return results, try Apify fallback.
      // Fire when we have an explicit x_handle, or a name query that looks
      // like a handle (e.g. "aoc" with no @ prefix) so we can still surface
      // or auto-create profiles for uncached Twitter handles.
      const trimmedName = name?.trim() ?? "";
      const nameAsHandle = trimmedName && isValidTwitterHandle(`@${trimmedName.replace(/^@/, "")}`)
        ? `@${trimmedName.replace(/^@/, "").toLowerCase()}`
        : "";
      const apifyHandle = x_handle?.trim() || nameAsHandle;

      if (results.length === 0 && apifyHandle && !skipAutoCreate) {
        const cleanXHandle = apifyHandle;
        
        // Check if we can make an Apify call (rate limit check)
        if (!canMakeApifyCall()) {
          console.warn(`⚠️ Apify rate limit exceeded, skipping lookup for ${cleanXHandle}`);
          return res.status(200).json(successResponse(results));
        }
        
        // Fetch from Apify and create reserved profile
        try {
          const username = cleanXHandle.replace(/^@/, "");
          console.log(`🔍 Fetching profile from Apify for ${cleanXHandle}`);
          const apifyData = await apifyService.getUserProfile(username);

          if (apifyData) {
            apifyData.avatar = getHighResTwitterAvatar(apifyData.avatar || "");
            
            const followerCount = apifyData.sub_count || 0;              

            // Create new profile (reserved). This is a backend scraper write to
            // the profiles table, whose RLS only lets a user create their OWN row.
            // The public search request is unauthenticated (anon key), so use the
            // service-role client to bypass RLS for this trusted server-side insert.
            const canonicalHandle = formatTwitterHandle(cleanXHandle) || cleanXHandle;
            const serviceClient = createBackendServiceRoleClient();
            const { data: newReservedProfile, error: insertError } = await serviceClient
              .from("profiles")
              .insert({
                first_name: apifyData.name?.split(" ")[0] || "",
                last_name: apifyData.name?.split(" ").slice(1).join(" ") || "",
                x_handle: canonicalHandle,
                bio: apifyData.desc || "",
                image_url: (await storeXPhoto(apifyData.avatar, serviceClient)) || "",
                x_follower_count: followerCount,
                profile_type: "reserved",
                node_type: "kol",
              })
              .select("*")
              .single();

            if (insertError) {
              console.error("Error creating profile:", insertError);
            } else if (newReservedProfile) {
              console.log(`✅ Created profile for ${cleanXHandle}`);
              
              // Index the new profile so it's searchable right away. Awaited on
              // purpose: fire-and-forget can get frozen with the lambda once the
              // response is sent and the doc never lands. indexSpeaker never
              // throws, it returns {success:false} (e.g. a 403 from a read-only key).
              if (isElasticsearchAvailable(es)) {
                const esResult = await indexSpeaker(es, {
                  id: newReservedProfile.id,
                  slug: newReservedProfile.slug,
                  first_name: newReservedProfile.first_name,
                  last_name: newReservedProfile.last_name,
                  x_handle: newReservedProfile.x_handle,
                  bio: newReservedProfile.bio,
                  image_url: newReservedProfile.image_url,
                  x_follower_count: newReservedProfile.x_follower_count,
                });
                if (!esResult.success) {
                  // Log but don't fail the request if indexing fails
                  console.error("Failed to index speaker to Elasticsearch:", esResult.error);
                }
              }
              
              // Verify node type after insertion
              const nodeType = determineNodeType(newReservedProfile.x_follower_count);
              
              // If is_kol filter is applied, double-check the created profile meets KOL criteria
              if (is_kol && nodeType !== NODE_TYPE_KOL) {
                console.warn(`Created profile ${cleanXHandle} does not meet KOL criteria after insertion`);
                // Skip adding it to results, but it's already indexed for future searches
              } else {
                results.push(newReservedProfile);
              }
            }
          } else {
            console.log(`⚠️ No data returned from Apify for ${cleanXHandle}`);
          }
        } catch (apifyError) {
          console.error("Error fetching from Apify:", apifyError);
          // Continue and return empty results rather than failing the request
        }
      } else if (skipAutoCreate && results.length === 0) {
        console.log(`ℹ️ Auto-creation disabled, returning empty results for ${apifyHandle || x_handle || name}`);
      }

      return res.status(200).json(successResponse(results));
    }

    return res.status(405).json(errorResponse(`Method ${method} not allowed`));
  } catch (error) {
    console.error("Error searching profiles:", error);
    return res.status(500).json(errorResponse("profile_search_failed"));
  }
} 
