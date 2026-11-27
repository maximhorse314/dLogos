// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState, useCallback, useRef, useEffect } from "react";
import * as UpChunk from "@mux/upchunk";
import useSWR from "swr";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type NominationUploadStatus =
  | "idle"
  | "getting_url"
  | "uploading"
  | "processing"
  | "ready"
  | "error";

interface UseNominationVideoUploadOptions {
  podcastId: string;
  xHandle: string;
  signatureId?: string;
  mediaType?: "video" | "audio";
  onUploadComplete?: (videoId: string, playbackId: string) => void;
  onError?: (error: Error) => void;
}

interface UseNominationVideoUploadReturn {
  status: NominationUploadStatus;
  progress: number;
  videoId: string | null;
  playbackId: string | null;
  error: Error | null;
  upload: (file: File | Blob) => Promise<void>;
  reset: () => void;
}

const MAX_POLL_ATTEMPTS = 120;
const POLL_INTERVAL = 2000;

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useNominationVideoUpload(
  options: UseNominationVideoUploadOptions
): UseNominationVideoUploadReturn {
  const { podcastId, xHandle, signatureId, mediaType = "video", onUploadComplete, onError } = options;

  const [status, setStatus] = useState<NominationUploadStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [muxUploadId, setMuxUploadId] = useState<string | null>(null);
  const [playbackId, setPlaybackId] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const pollCountRef = useRef(0);
  const uploadRef = useRef<UpChunk.UpChunk | null>(null);

  const normalizedHandle = xHandle.replace(/^@/, "").toLowerCase();

  const shouldPoll = status === "processing" && videoId && muxUploadId;

  useSWR(
    shouldPoll
      ? `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/videos/${videoId}/status`
      : null,
    async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to check video status");
      return res.json();
    },
    {
      refreshInterval: shouldPoll ? POLL_INTERVAL : 0,
      revalidateOnFocus: false,
      onSuccess: (data) => {
        if (data?.data?.status === "ready") {
          setPlaybackId(data.data.playback_id);
          setStatus("ready");
          onUploadComplete?.(videoId!, data.data.playback_id);
        } else if (data?.data?.status === "error") {
          const err = new Error("Video processing failed");
          setError(err);
          setStatus("error");
          onError?.(err);
        } else {
          pollCountRef.current += 1;
          if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
            const err = new Error("Video processing timed out");
            setError(err);
            setStatus("error");
            onError?.(err);
          }
        }
      },
      onError: (err) => {
        setError(err);
        setStatus("error");
        onError?.(err);
      },
    }
  );

  useEffect(() => {
    return () => {
      if (uploadRef.current) {
        uploadRef.current.abort();
      }
    };
  }, []);

  const getUploadUrl = async (): Promise<{
    video_id: string;
    mux_upload_id: string;
    mux_upload_url: string;
  }> => {
    const response = await fetch(
      `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/videos/upload`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signature_id: signatureId,
          media_type: mediaType,
        }),
      }
    );

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.message || data.error || "Failed to get upload URL");
    }

    const data = await response.json();
    if (!data.success) {
      throw new Error(data.message || data.error || "Failed to get upload URL");
    }

    return data.data;
  };

  const upload = useCallback(
    async (file: File | Blob) => {
      setError(null);
      setProgress(0);
      setStatus("getting_url");
      pollCountRef.current = 0;

      try {
        const { video_id, mux_upload_id, mux_upload_url } = await getUploadUrl();

        setVideoId(video_id);
        setMuxUploadId(mux_upload_id);
        setStatus("uploading");

        const ext = mediaType === "audio" ? "webm" : "webm";
        const mimeType = file.type || (mediaType === "audio" ? "audio/webm" : "video/webm");
        const fileToUpload =
          file instanceof File
            ? file
            : new File([file], `recording.${ext}`, { type: mimeType });

        const upchunk = UpChunk.createUpload({
          endpoint: mux_upload_url,
          file: fileToUpload,
          chunkSize: 30720,
        });

        uploadRef.current = upchunk;

        upchunk.on("error", (err: { detail: { message: string } }) => {
          const error = new Error(err.detail?.message || "Upload failed");
          setError(error);
          setStatus("error");
          onError?.(error);
        });

        upchunk.on("progress", (progressEvent: { detail: number }) => {
          setProgress(Math.floor(progressEvent.detail));
        });

        upchunk.on("success", () => {
          setProgress(100);
          setStatus("processing");
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error("Upload failed");
        setError(error);
        setStatus("error");
        onError?.(error);
      }
    },
    [podcastId, normalizedHandle, signatureId, mediaType, onError]
  );

  const reset = useCallback(() => {
    if (uploadRef.current) {
      uploadRef.current.abort();
      uploadRef.current = null;
    }
    setStatus("idle");
    setProgress(0);
    setVideoId(null);
    setMuxUploadId(null);
    setPlaybackId(null);
    setError(null);
    pollCountRef.current = 0;
  }, []);

  return {
    status,
    progress,
    videoId,
    playbackId,
    error,
    upload,
    reset,
  };
}
