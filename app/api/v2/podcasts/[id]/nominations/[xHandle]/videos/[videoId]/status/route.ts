import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getMediaStatus } from "@/services/media";

/**
 * GET /api/v2/podcasts/[id]/nominations/[xHandle]/videos/[videoId]/status: the uploader's poll while
 * Mux processes their take (`lib/nominate/voiceUpload.ts`, every 3 s for about a minute). Kept as a
 * GET route: a Server Action is POST and serial, wrong for a poll. `[xHandle]` names the nominee by
 * profile slug (an id or a legacy handle still resolves). Reading Mux writes the playback id and
 * `ready` back to the row (`services/media` `getMediaStatus`).
 */

type Ctx = { params: Promise<{ id: string; xHandle: string; videoId: string }> };
const Params = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle").max(200),
  videoId: z.string().uuid("Invalid video ID"),
});
const CONFIG = { schema: Params, methods: ["GET"], limit: { key: "/api/v2/podcasts/[id]/nominations/[xHandle]/videos/[videoId]/status", max: 60 } };

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request, { params }: Ctx) {
  const raw = await params;
  try {
    const { input, headers } = await guardRequest(request, { ...CONFIG, raw });
    const reply = await callService(getMediaStatus, { pair: { podcastId: input.id, nominee: input.xHandle }, videoId: input.videoId }, (r) =>
      r.ok
        ? { data: { status: r.data.status, playback_id: r.data.playbackId, moderation_status: r.data.moderationStatus } }
        : { message: r.error.code === "not_found" ? "Video not found" : undefined },
    );
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
