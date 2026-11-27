import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { EpisodeIdQuerySchema } from "@/schemas/episode";
import { selectContext, extractCitations, type AskSegment } from "@/lib/episodes/askRetrieval";
import { deepseekChat } from "@/lib/llm/deepseek";

const BodySchema = z.object({ question: z.string().trim().min(3).max(300) });
const PAGE = 1000;

async function loadAllSegments(
  supabase: ReturnType<typeof createBackendServiceRoleClient>,
  episodeId: string
): Promise<AskSegment[]> {
  const all: AskSegment[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase
      .from("episode_transcript_segments")
      .select("idx, start_ms, end_ms, speaker, text")
      .eq("episode_id", episodeId)
      .order("idx", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    all.push(...(data as AskSegment[]));
    if (data.length < PAGE) break;
  }
  return all;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res
      .status(400)
      .json(errorResponse("invalid_episode_id", "We couldn't find that episode."));
  }
  const bodyResult = BodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(
        errorResponse("invalid_question", "Ask a question between 3 and 300 characters.")
      );
  }

  const supabase = createBackendServiceRoleClient();

  // Second belt: resolve the caller before any LLM cost is incurred. Auth
  // failure here must return 401 and never reach the DeepSeek call below.
  try {
    await getAllAuthUserProfileId(req, supabase);
  } catch {
    return res
      .status(401)
      .json(errorResponse("unauthorized", "Sign in to ask about this episode."));
  }

  try {
    const segments = await loadAllSegments(supabase, idValidation.data.id);
    if (segments.length === 0) {
      return res
        .status(400)
        .json(errorResponse("no_transcript", "This episode doesn't have a transcript yet."));
    }
    const { context } = selectContext(segments, bodyResult.data.question);
    const answer = await deepseekChat({
      system:
        "You answer questions about a podcast episode using ONLY the transcript excerpts provided. " +
        "Cite timestamps inline in square brackets exactly as they appear, e.g. [1:02:03]. " +
        "If the excerpts don't cover the question, say so plainly. 2-5 sentences, no markdown.",
      user: `TRANSCRIPT EXCERPTS:\n${context}\n\nQUESTION: ${bodyResult.data.question}`,
    });
    return res.status(200).json(
      successResponse(
        { answer, citations: extractCitations(answer), model: "deepseek-chat" },
        "Answer ready."
      )
    );
  } catch (error) {
    console.error("[episode ask] failed", idValidation.data.id, error);
    return res
      .status(502)
      .json(errorResponse("ask_failed", "Couldn't get an answer right now — please try again."));
  }
}
