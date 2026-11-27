"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, limit, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { SITE_URL } from "@/lib/seo";
import { confirmMediaUpload, createMediaUpload, prepareTranscription, transcribeVoice, type MediaUpload, type Transcript } from "@/services/media";
import type { UploadSlot } from "@/services/uploads";

/**
 * A FAN'S RECORDING (docs/features/media): the take's Mux upload on their own vote, and the words of
 * a recording for the comment box. Shared by the nominate flow and Spin.
 *
 * Recording needs no sign-in; adding it to a vote does: the Mux upload is minted only for the
 * signed-in viewer (the identity cookie), on a signature that is theirs. The bytes go straight to
 * Mux (UpChunk); `confirmMediaUploadAction` is the one place the upload is captured. Transcription is an
 * audio-only take uploaded straight to Storage, read once and deleted; anyone may ask.
 */

const UPLOAD_ROUTE = "/api/v2/podcasts/[id]/nominations/[xHandle]/videos/upload";
const TRANSCRIBE_ROUTE = "/api/v2/transcribe";

const TakeInput = z.object({
  podcastId: z.string().uuid(),
  /** The nominee's profile slug (or id). */
  nominee: z.string().trim().min(1).max(200),
  signatureId: z.string().uuid(),
  mediaType: z.enum(["video", "audio"]),
});

/** A Mux direct-upload URL for the viewer's take on their own vote. */
export async function createMediaUploadAction(raw: unknown): Promise<Envelope<MediaUpload>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: TakeInput,
      auth: "viewer",
      limit: { key: UPLOAD_ROUTE, max: 10 },
      messages: { sign_in: "Sign in to add your voice.", invalid_input: "We couldn't find your vote to attach it to." },
    });
    const actor = { profileId: viewer!.profile_id, email: viewer!.email };
    const reply = await callService(
      createMediaUpload,
      { pair: { podcastId: input.podcastId, nominee: input.nominee }, signatureId: input.signatureId, kind: input.mediaType, actor, origin: SITE_URL },
      (r) => {
        if (r.ok) return {};
        if (r.error.code === "not_found") return { message: "We couldn't find your vote to attach it to." };
        if (r.error.code === "vote_not_yours") return { message: "That vote belongs to another account. Sign in as the voter to add a recording." };
        return {};
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const UploadedInput = z.object({ videoId: z.string().uuid(), surface: z.string().trim().min(1).max(40) });

/** The take's bytes are on Mux: the fan's action is done, whatever processing does next. Captured here. */
export async function confirmMediaUploadAction(raw: unknown): Promise<Envelope<{ videoId: string }>> {
  try {
    const { input, viewer } = await guard(raw, { schema: UploadedInput, auth: "viewer", limit: { key: UPLOAD_ROUTE, max: 10 } });
    const reply = await callService(confirmMediaUpload, { videoId: input.videoId, actor: { profileId: viewer!.profile_id, email: viewer!.email } }, (r) => {
      if (!r.ok) return {};
      after(() => captureServerEvent(ANALYTICS_EVENTS.nominationVideo.uploaded, { surface: input.surface, media_type: r.data.mediaType, podcast_id: r.data.podcastId }));
      return { data: { videoId: r.data.videoId }, message: r.data.mediaType === "audio" ? "Audio uploaded." : "Video uploaded." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const NOT_TRANSCRIBED = "We couldn't turn your recording into words. You can still type them.";
const TranscribeFile = z.object({ size: z.number().int().positive(), type: z.string().trim().min(1).max(100) });

/** A signed upload for a recording's audio-only take (5 a minute, 30 a day per address). */
export async function prepareTranscriptionAction(raw: unknown): Promise<Envelope<UploadSlot>> {
  try {
    const { input, viewer, ip } = await guard(raw, { schema: TranscribeFile, limit: { key: TRANSCRIBE_ROUTE, max: 5 }, messages: { invalid_input: NOT_TRANSCRIBED } });
    await limit(ip, { key: `${TRANSCRIBE_ROUTE}:day`, max: 30, windowMs: 86_400_000 });
    const reply = await callService(prepareTranscription, { owner: viewer?.profile_id ?? "anon", file: input }, (r) =>
      r.ok || r.error.code === "uploads_unavailable" || r.error.code === "media_unavailable" ? {} : { message: NOT_TRANSCRIBED },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The words of the uploaded take; the take is deleted either way. */
export async function transcribeVoiceAction(raw: unknown): Promise<Envelope<Transcript>> {
  try {
    const { input, viewer } = await guard(raw, { schema: z.object({ path: z.string().trim().min(1).max(300) }), limit: { key: `${TRANSCRIBE_ROUTE}:take`, max: 5 }, messages: { invalid_input: NOT_TRANSCRIBED } });
    const reply = await callService(transcribeVoice, { owner: viewer?.profile_id ?? "anon", path: input.path }, (r) =>
      r.ok || r.error.code === "uploads_unavailable" || r.error.code === "media_unavailable" ? {} : { message: NOT_TRANSCRIBED },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
