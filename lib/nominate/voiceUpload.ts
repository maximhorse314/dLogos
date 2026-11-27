import { confirmMediaUploadAction, createMediaUploadAction } from "@/app/_shared/media/actions";

/**
 * Uploading a recorded voice clip against the fan's own signature (docs/features/media): a Server
 * Action mints the Mux direct-upload URL (signed-in viewer, their own vote), UpChunk sends the bytes
 * straight to Mux, a second action records that the upload finished (and captures it), and the kept
 * status GET is polled while Mux processes.
 *
 * The poll matters beyond UX: the status endpoint reads Mux and writes the playback id and
 * `ready` back to the row, so a take lands where the asset.ready webhook can't reach (local dev).
 */

/** A captured clip, before upload: what the recorder hands the commit. */
export interface VoiceRecording {
  blob: Blob;
  mediaType: "video" | "audio";
}

export type VoiceUploadOutcome =
  | { ok: true; playbackId: string }
  | { ok: false; reason: string; stillProcessing?: boolean };

async function pollVideoUntilReady(
  podcastId: string,
  nominee: string,
  videoId: string
): Promise<{ status: "ready"; playbackId: string } | { status: "errored" | "timeout" }> {
  const MAX_ATTEMPTS = 20; // ~60s at 3s cadence — covers most short clips.
  const INTERVAL_MS = 3000;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nominee)}/videos/${videoId}/status`
      );
      const json = await res.json().catch(() => null);
      const status = json?.data?.status as string | undefined;
      const playbackId = json?.data?.playback_id as string | null | undefined;
      if (status === "ready" && playbackId) return { status: "ready", playbackId };
      if (status === "error") return { status: "errored" };
    } catch {
      // Transient poll errors are retried by the next attempt.
    }
    await new Promise((r) => setTimeout(r, INTERVAL_MS));
  }
  return { status: "timeout" };
}

export interface VoiceUploadInput {
  podcastId: string;
  /** The nominee's profile slug. */
  nominee: string;
  signatureId: string;
  blob: Blob;
  mediaType: "video" | "audio";
  /** Narrates uploading → processing for the step's CTA. */
  onPhase?: (phase: "uploading" | "processing") => void;
  /** Where the clip was recorded, on the upload event. Defaults to the nominate flow. */
  surface?: string;
}

export async function uploadVoiceRecording({
  podcastId,
  nominee,
  signatureId,
  blob,
  mediaType,
  onPhase,
  surface = "nominate",
}: VoiceUploadInput): Promise<VoiceUploadOutcome> {
  onPhase?.("uploading");
  try {
    const init = await createMediaUploadAction({ podcastId, nominee, signatureId, mediaType });
    if (!init.success) return { ok: false, reason: init.message };
    const { videoId, uploadUrl } = init.data;
    const { createUpload } = await import("@mux/upchunk");
    const mimeType = blob.type || (mediaType === "audio" ? "audio/webm" : "video/webm");
    const file = new File([blob], "recording.webm", { type: mimeType });
    const upload = createUpload({
      endpoint: uploadUrl,
      file,
      chunkSize: 30720,
    });

    const upchunkResult = await new Promise<{ ok: true } | { ok: false; reason: string }>(
      (resolve) => {
        upload.on("error", (err: unknown) => {
          const detail =
            err && typeof err === "object" && "detail" in err
              ? String((err as { detail: unknown }).detail)
              : "The upload didn't finish — please try again.";
          resolve({ ok: false, reason: detail });
        });
        upload.on("success", () => resolve({ ok: true }));
      }
    );
    if (!upchunkResult.ok) return { ok: false, reason: upchunkResult.reason };
    // The bytes are on Mux: that is the fan's action done (captured on the server), whatever processing does next.
    await confirmMediaUploadAction({ videoId, surface }).catch(() => null);

    onPhase?.("processing");
    const poll = await pollVideoUntilReady(podcastId, nominee, videoId);
    if (poll.status === "ready") return { ok: true, playbackId: poll.playbackId };
    if (poll.status === "errored") {
      return { ok: false, reason: "We couldn't process the recording." };
    }
    // Timed out: the file IS on Mux and will finish on its own; the caller
    // should say so rather than claim failure.
    return {
      ok: false,
      stillProcessing: true,
      reason: "Still processing — your recording will appear once it's ready.",
    };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Unexpected error.",
    };
  }
}
