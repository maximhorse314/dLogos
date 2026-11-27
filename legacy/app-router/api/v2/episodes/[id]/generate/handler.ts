import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import {
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";
import { EpisodeIdQuerySchema } from "@/schemas/episode";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  if (req.method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 60, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
    return handleGet(req, res, episodeId);
  }

  if (req.method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 5, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    // Admin-only: generation queues paid transcript + LLM work in the worker.
    const supabaseUser = await getBackendSupabaseUser(req);
    if (!supabaseUser?.email || !isDLogosEmail(supabaseUser.email)) {
      return res.status(403).json(
        errorResponse(
          "admin_required",
          "Only dLogos admins can generate episode breakdowns."
        )
      );
    }

    return handlePost(req, res, episodeId);
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}

async function handleGet(
  _req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  try {
    const supabase = createBackendServiceRoleClient();

    const { data: episode } = await supabase
      .from("episodes")
      .select("transcript_status")
      .eq("id", episodeId)
      .single();
    if (!episode) {
      return res.status(404).json(errorResponse("Episode not found"));
    }

    // Check whether a breakdown exists: any takeaway OR chapter row for this episode.
    const { data: takeawayRow } = await supabase
      .from("episode_takeaways")
      .select("id")
      .eq("episode_id", episodeId)
      .limit(1)
      .maybeSingle();
    const takeawayExists = !!takeawayRow;

    const { data: chapterRow } = await supabase
      .from("episode_chapters")
      .select("id")
      .eq("episode_id", episodeId)
      .limit(1)
      .maybeSingle();
    const chapterExists = !!chapterRow;

    const has_breakdown = takeawayExists || chapterExists;

    // Latest 10 jobs ordered by created_at desc, then reduce to first-per-type.
    const { data: jobRows } = await supabase
      .from("episode_jobs")
      .select("job_type, status, error")
      .eq("episode_id", episodeId)
      .order("created_at", { ascending: false })
      .limit(10);

    const seenTypes = new Set<string>();
    const jobs = (jobRows ?? []).filter((j) => {
      if (seenTypes.has(j.job_type)) return false;
      seenTypes.add(j.job_type);
      return true;
    });

    return res.status(200).json(
      successResponse({ transcript_status: episode.transcript_status, has_breakdown, jobs })
    );
  } catch (error) {
    console.error("[episode generate] GET error for episode", episodeId, error);
    return res.status(500).json(errorResponse("Internal Server Error"));
  }
}

async function handlePost(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  try {
    const supabase = createBackendServiceRoleClient();

    // Auth — shallow login is sufficient (mirrors rating.ts guard pattern).
    const profileId = await getAllAuthUserProfileId(req, supabase);
    void profileId; // validated; we don't store who triggered the job

    // Verify the episode exists.
    const { data: episode } = await supabase
      .from("episodes")
      .select("id, transcript_status")
      .eq("id", episodeId)
      .single();
    if (!episode) {
      return res.status(404).json(errorResponse("Episode not found"));
    }

    // Enqueue a transcript job. The partial unique index on (episode_id, job_type)
    // WHERE status IN ('queued','running') means this is a no-op when a live job
    // already exists — unique violation code starts with "23".
    const { error: jobError } = await supabase
      .from("episode_jobs")
      .insert({ episode_id: episodeId, job_type: "transcript" });

    if (jobError) {
      if (String(jobError.code).startsWith("23")) {
        // Already queued or running — idempotent success.
        return res.status(200).json(successResponse({ queued: true, already: true }));
      }
      console.error("[episode generate] job insert failed for episode", episodeId, jobError);
      return res.status(500).json(errorResponse("Failed to enqueue job"));
    }

    return res.status(200).json(successResponse({ queued: true, already: false }));
  } catch (error) {
    console.error("[episode generate] POST error for episode", episodeId, error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("Unauthorized"));
    }

    return res.status(500).json(errorResponse("Internal Server Error"));
  }
}
