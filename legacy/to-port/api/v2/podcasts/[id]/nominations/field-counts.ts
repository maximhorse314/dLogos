import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { z } from "zod";

interface FieldCount {
  field: string | null;
  nomination_count: number;
}

interface FieldCountsResponse {
  counts: Record<string, number>;
  total: number;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<FieldCountsResponse>>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  // Use service role client to bypass RLS - this is a public read API
  const supabase = createBackendServiceRoleClient();

  // Validate podcast ID
  const podcastIdSchema = z.object({
    id: z.string().uuid("Invalid podcast ID format"),
  });
  const idValidation = podcastIdSchema.safeParse(req.query);

  if (!idValidation.success) {
    return res.status(400).json(
      errorResponse(
        `Invalid podcast ID: ${idValidation.error.issues
          .map((issue) => issue.message)
          .join(", ")}`
      )
    );
  }

  const { id: podcastId } = idValidation.data;

  try {
    // Call the RPC function to get field counts
    const { data, error } = await supabase.rpc("get_nomination_field_counts", {
      p_podcast_id: podcastId,
    });

    if (error) {
      console.error("Error fetching field counts:", error);
      return res.status(500).json(
        errorResponse("fetch_field_counts_failed", "Couldn't fetch field counts. Please try again.")
      );
    }

    // Transform the data into a counts object
    const fieldCounts = (data as FieldCount[]) || [];
    const counts: Record<string, number> = {};
    let total = 0;

    for (const row of fieldCounts) {
      if (row.field === null) {
        total = row.nomination_count;
      } else {
        counts[row.field] = row.nomination_count;
      }
    }

    return res.status(200).json(
      successResponse({
        counts,
        total,
      })
    );
  } catch (error) {
    console.error("Unexpected error fetching field counts:", error);
    return res.status(500).json(
      errorResponse("An unexpected error occurred")
    );
  }
}
