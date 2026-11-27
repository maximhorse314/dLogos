import { z } from "zod";
import { guardRequest, ok, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { FEED_URL_MAX_LENGTH } from "@/services/podcastCatalog/feedUrl";
import { queueEpisodeProcessing } from "@/services/episodes";
import { PARTNER, parsePartnerInput, partnerFailure, partnerMethodNotAllowed, partnerPreflight, requirePartner } from "../_lib/partner";

/**
 * POST /api/v2/partner/episodes/process: name a podcast (id, slug or RSS feed URL) and an episode
 * (id, guid or slug); the worker chain is queued and the answer carries a poll URL. Submit then
 * poll: the pipeline takes minutes. Fresh work is metered per token (`daily_request_cap`, rolling
 * 24 h); a processed or in-flight episode never burns the cap (`services/episodes`
 * `queueEpisodeProcessing`). 200 when already processed, 202 otherwise.
 */

const Body = z.object({
  podcast: z
    .object({ id: z.string().uuid().optional(), slug: z.string().min(1).max(200).optional(), feed_url: z.string().min(1).max(FEED_URL_MAX_LENGTH).optional() })
    .refine((p) => p.id || p.slug || p.feed_url, { message: "podcast.id, podcast.slug or podcast.feed_url required" }),
  episode: z
    .object({ id: z.string().uuid().optional(), guid: z.string().min(1).max(500).optional(), slug: z.string().min(1).max(200).optional() })
    .refine((e) => e.id || e.guid || e.slug, { message: "episode.id, episode.guid or episode.slug required" }),
});

const MESSAGES = {
  ready: "Episode is already processed. Fetch the content from the poll URL.",
  in_flight: "Episode is already being processed. Poll for results.",
  queued: "Processing queued. Poll the poll_url for the transcript and breakdown.",
} as const;

export const OPTIONS = partnerPreflight;
export const GET = partnerMethodNotAllowed;
export const HEAD = partnerMethodNotAllowed;
export const PUT = partnerMethodNotAllowed;
export const PATCH = partnerMethodNotAllowed;
export const DELETE = partnerMethodNotAllowed;

export async function POST(request: Request) {
  try {
    await guardRequest(request, { ...PARTNER, methods: ["POST"] });
    const token = await requirePartner(request);
    const raw = await request.json().catch(() => null);
    const input = parsePartnerInput(Body, raw, "invalid_body", "Send { podcast: { id | slug | feed_url }, episode: { id | guid | slug } }.");
    const reply = await callService(queueEpisodeProcessing, { token, ...input }, (r) => {
      if (!r.ok) {
        if (r.error.code === "daily_cap_exceeded") return { message: `This token has used its ${token.daily_request_cap} processing requests for the last 24 hours.` };
        if (r.error.code === "podcast_not_found") return { message: "No podcast matches that id, slug or feed URL." };
        if (r.error.code === "episode_not_found") return { message: "That episode is not in the podcast's catalog or RSS feed." };
        if (r.error.code === "invalid_feed_url") return { message: "podcast.feed_url must be an http(s) URL." };
        return {};
      }
      const { outcome, ...receipt } = r.data;
      return { data: receipt, message: MESSAGES[outcome] };
    });
    return toResponse(ok(reply), { status: reply.data.status === "ready" ? 200 : 202 });
  } catch (error) {
    return partnerFailure(error);
  }
}
