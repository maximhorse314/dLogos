import { z } from "zod";
import { CreateTopicSchema, TopicsQuerySchema } from "@/schemas/topic";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { countTopicTabs, createTopic, listTopicsWithStats } from "@/services/topics";

/**
 * GET / POST /api/v2/topics: kept served only until its last two callers move to the service
 * (the Admin Hub registry, P8; `lib/share-templates/data/liveData.ts`, P7), then retired to
 * legacy/app-router. GET: a public page of topics with their counts and the total. POST: a new
 * topic by the fan whose Supabase access token is the `Authorization: Bearer` (the hooks' caller).
 */

const LIST = { schema: TopicsQuerySchema, methods: ["GET", "POST"], cors: "public" as const, limit: { key: "/api/v2/topics", max: 30 } };
/** A topic belongs to a show: `podcast_id` is required here (`nomination_id` is ignored, tech debt). */
const CreateBody = CreateTopicSchema.extend({ podcast_id: z.string().uuid("Invalid podcast ID format") });
const CREATE = { schema: CreateBody, methods: ["GET", "POST"], auth: "fanToken" as const, limit: { key: "/api/v2/topics", max: 20 } };

export const OPTIONS = (request: Request) => preflight(request, LIST);

export async function GET(request: Request) {
  try {
    const { input, viewer, headers } = await guardRequest(request, LIST);
    const { nomination_id, podcast_id, speaker_x_handle, speaker_profile_id, type, source, sort, trending_days, page, limit } = input;
    const filter = { nominationId: nomination_id, podcastId: podcast_id, speakerXHandle: speaker_x_handle, speakerProfileId: speaker_profile_id, source };
    const query = { ...filter, type, sort, trendingDays: trending_days, limit, offset: (page - 1) * limit, userId: viewer?.profile_id ?? null };
    const [rows, counts] = await Promise.all([callService(listTopicsWithStats, query), callService(countTopicTabs, filter)]);
    const total = type === "statement" ? counts.data.statements : type === "question" ? counts.data.questions : counts.data.all;
    const pagination = { page, limit, total_count: total, total_pages: Math.ceil(total / limit) };
    return toResponse(ok({ data: { topics: rows.data, pagination } }), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, LIST) });
  }
}

export async function POST(request: Request) {
  try {
    const { input, fanId, headers } = await guardRequest(request, CREATE);
    const body: z.infer<typeof CreateBody> = input;
    const reply = await callService(
      createTopic,
      {
        creatorId: fanId!,
        podcastId: body.podcast_id,
        title: body.title,
        ...(body.type ? { type: body.type } : {}),
        description: body.description ?? null,
        ...(body.speaker_profile_id ? { speakerProfileId: body.speaker_profile_id } : { speakerXHandle: body.speaker_x_handle ?? null }),
        sourceUrl: body.source_url ?? null,
      },
      (r) => (r.ok ? { data: { topic: r.data } } : { message: "Couldn't add that topic. Please try again." }),
    );
    return toResponse(ok(reply), { status: 201, headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CREATE) });
  }
}
