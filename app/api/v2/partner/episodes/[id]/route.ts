import { z } from "zod";
import { guardRequest, ok, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getPartnerEpisode } from "@/services/episodes";
import { PARTNER, parsePartnerInput, partnerFailure, partnerMethodNotAllowed, partnerPreflight, requirePartner } from "../_lib/partner";

/**
 * GET /api/v2/partner/episodes/[id]?transcript_page=N: the poll half of the partner episode API,
 * the pipeline status plus whatever content has landed (`services/episodes` `getPartnerEpisode`).
 */

const Query = z.object({ id: z.string().uuid(), transcript_page: z.coerce.number().int().min(0).max(200).default(0) });

const MESSAGES = {
  ready: "Episode processed.",
  failed: "Processing failed for this episode. Submit it again to retry, or contact dLogos.",
  not_started: "This episode has not been submitted for processing.",
  queued: "Still processing. Poll again shortly.",
  processing: "Still processing. Poll again shortly.",
} as const;

export const OPTIONS = partnerPreflight;
export const HEAD = partnerMethodNotAllowed;
export const POST = partnerMethodNotAllowed;
export const PUT = partnerMethodNotAllowed;
export const PATCH = partnerMethodNotAllowed;
export const DELETE = partnerMethodNotAllowed;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await guardRequest(request, { ...PARTNER, methods: ["GET"] });
    await requirePartner(request);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const input = parsePartnerInput(Query, { ...query, id: (await params).id }, "invalid_query", "Invalid episode id or transcript_page.");
    const reply = await callService(getPartnerEpisode, { episodeId: input.id, transcriptPage: input.transcript_page }, (r) =>
      r.ok ? { message: MESSAGES[r.data.status] } : { message: r.error.code === "episode_not_found" ? "Unknown episode id." : undefined },
    );
    return toResponse(ok(reply));
  } catch (error) {
    return partnerFailure(error);
  }
}
