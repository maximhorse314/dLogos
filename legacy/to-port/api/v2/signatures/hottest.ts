import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { z } from "zod";

// ============================================================================
// Hottest Signers API
// GET: Returns top signers (fans/Dialogue Stewards) across ALL podcasts
// Aggregates from nomination_signatures table, grouped by signer_id
// ============================================================================

const booleanQueryParam = (defaultValue: boolean = true) =>
  z.preprocess(
    (val) => val === "false" ? false : val === "true" ? true : defaultValue,
    z.boolean().default(defaultValue)
  );

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  days: z.coerce.number().int().min(1).max(365).default(7),
  include_signer: booleanQueryParam(true),
  sort_by: z.enum(["trending", "top", "new"]).default("trending"),
});

interface SignerProfile {
  id: string;
  x_handle: string | null;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
}

interface HottestSignerResponse {
  signer_id: string | null;
  email: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  is_public: boolean;
  signatures_count: number;
  signatures_count_period: number;
  first_signed_at: string;
  latest_signed_at: string;
  signer?: SignerProfile;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    const queryResult = QuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid parameters: ${queryResult.error.issues.map(issue => issue.message).join(", ")}`)
      );
    }

    const { limit, days, include_signer, sort_by } = queryResult.data;

    // Calculate date filter (used for trending mode)
    const dateFilter = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    // Fetch all signatures to aggregate by signer
    const { data: allSignatures, error: sigError } = await supabase
      .from("nomination_signatures")
      .select("signer_id, email, display_name, first_name, last_name, is_public, created_at");

    if (sigError) {
      console.error("[signatures/hottest] Query error:", sigError);
      return res.status(500).json(errorResponse("Failed to fetch signatures"));
    }

    // Aggregate in memory by signer_id (or email for anonymous)
    const signerMap = new Map<string, {
      signer_id: string | null;
      email: string;
      display_name: string;
      first_name: string | null;
      last_name: string | null;
      is_public: boolean;
      signatures_count: number;
      signatures_count_period: number;
      first_signed_at: string;
      latest_signed_at: string;
    }>();

    for (const sig of allSignatures || []) {
      // Use signer_id if available, otherwise use email as identifier
      const signerKey = sig.signer_id || sig.email;
      if (!signerKey) continue;

      const sigDate = new Date(sig.created_at);
      const isInPeriod = sigDate >= new Date(dateFilter);

      const existing = signerMap.get(signerKey);
      if (existing) {
        existing.signatures_count++;
        if (isInPeriod) existing.signatures_count_period++;

        // Update to public version if available (prefer public data)
        if (sig.is_public && !existing.is_public) {
          existing.is_public = true;
          existing.display_name = sig.display_name;
          existing.first_name = sig.first_name;
          existing.last_name = sig.last_name;
        }

        if (sig.created_at < existing.first_signed_at) {
          existing.first_signed_at = sig.created_at;
        }
        if (sig.created_at > existing.latest_signed_at) {
          existing.latest_signed_at = sig.created_at;
        }
      } else {
        signerMap.set(signerKey, {
          signer_id: sig.signer_id,
          email: sig.email,
          display_name: sig.is_public ? sig.display_name : "Anonymous",
          first_name: sig.is_public ? sig.first_name : null,
          last_name: sig.is_public ? sig.last_name : null,
          is_public: sig.is_public,
          signatures_count: 1,
          signatures_count_period: isInPeriod ? 1 : 0,
          first_signed_at: sig.created_at,
          latest_signed_at: sig.created_at,
        });
      }
    }

    // Convert to array and sort based on sort_by parameter
    let signersArray = Array.from(signerMap.values());

    // Apply filtering and sorting based on sort_by mode
    if (sort_by === "trending") {
      // Trending: Sort by period count then total (items with 0 period activity sort to bottom)
      signersArray = signersArray
        .sort((a, b) => {
          const periodDiff = b.signatures_count_period - a.signatures_count_period;
          if (periodDiff !== 0) return periodDiff;
          return b.signatures_count - a.signatures_count;
        });
    } else if (sort_by === "top") {
      // Top: No period filter, sort by total signatures_count
      signersArray = signersArray.sort((a, b) =>
        b.signatures_count - a.signatures_count
      );
    } else if (sort_by === "new") {
      // New: No period filter, sort by latest_signed_at (newest first)
      signersArray = signersArray.sort((a, b) =>
        new Date(b.latest_signed_at).getTime() - new Date(a.latest_signed_at).getTime()
      );
    }

    // Apply limit
    signersArray = signersArray.slice(0, limit);

    // Fetch signer profiles if requested
    let signerProfiles = new Map<string, SignerProfile>();
    if (include_signer && signersArray.length > 0) {
      const signerIds = signersArray
        .filter(s => s.signer_id && s.is_public)
        .map(s => s.signer_id as string);

      if (signerIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, x_handle, first_name, last_name, image_url")
          .in("id", signerIds);

        for (const profile of profiles || []) {
          signerProfiles.set(profile.id, profile);
        }
      }
    }

    // Build response
    const signers: HottestSignerResponse[] = signersArray.map(s => {
      const response: HottestSignerResponse = {
        signer_id: s.is_public ? s.signer_id : null,
        email: s.is_public ? s.email : "",
        display_name: s.display_name,
        first_name: s.first_name,
        last_name: s.last_name,
        is_public: s.is_public,
        signatures_count: s.signatures_count,
        signatures_count_period: s.signatures_count_period,
        first_signed_at: s.first_signed_at,
        latest_signed_at: s.latest_signed_at,
      };

      if (include_signer && s.signer_id && s.is_public) {
        response.signer = signerProfiles.get(s.signer_id);
      }

      return response;
    });

    return res.status(200).json(
      successResponse({
        signers,
        meta: {
          limit,
          days,
          sort_by,
          total: signers.length,
        },
      })
    );
  } catch (error) {
    console.error("[signatures/hottest] Error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
