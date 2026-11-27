import { useState, useRef, useCallback, useEffect } from "react";

export type MediaRecorderStatus =
  | "idle"
  | "requesting_permission"
  | "ready"
  | "recording"
  | "paused"
  | "stopped"
  | "error";

interface UseMediaRecorderOptions {
  mode: "video" | "audio";
  maxDuration?: number; // seconds, default 60
  onRecordingComplete?: (blob: Blob) => void;
  onError?: (error: Error) => void;
}

interface UseMediaRecorderReturn {
  status: MediaRecorderStatus;
  stream: MediaStream | null;
  recordedBlob: Blob | null;
  recordedUrl: string | null;
  duration: number;
  error: Error | null;
  mode: "video" | "audio";
  /** Aspect ratio (width / height) of the active video track. Null when no
   *  track is active or when the source is audio-only. Lets the preview
   *  container size itself to the natural camera output instead of always
   *  cropping into a 16:9 box (which makes mobile portrait look "zoomed in"). */
  streamAspectRatio: number | null;
  requestPermission: () => Promise<boolean>;
  startRecording: () => void;
  stopRecording: () => void;
  resetRecording: () => void;
  switchCamera: () => Promise<void>;
  previewRef: React.RefObject<HTMLVideoElement | null>;
  playbackRef: React.RefObject<HTMLVideoElement | null>;
}

// Read width/height off a freshly-acquired MediaStream's video track. Settings
// aren't always populated immediately on some browsers, so callers should fall
// back to the video element's intrinsic dimensions when this returns null.
function readStreamAspectRatio(stream: MediaStream): number | null {
  const track = stream.getVideoTracks()[0];
  if (!track) return null;
  const settings = track.getSettings();
  if (settings.width && settings.height) {
    return settings.width / settings.height;
  }
  return null;
}

// Build orientation-aware video constraints. We pass `ideal` (not exact) so
// the browser is free to pick the closest supported size — important on
// phones where landscape-only constraints force a cropped/zoomed delivery.
function buildVideoConstraints(facingMode: "user" | "environment"): MediaTrackConstraints {
  const isPortrait =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(orientation: portrait)").matches;
  return isPortrait
    ? { facingMode, width: { ideal: 720 }, height: { ideal: 1280 } }
    : { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } };
}

function getSupportedMimeType(mode: "video" | "audio"): string {
  if (mode === "audio") {
    if (typeof MediaRecorder !== "undefined") {
      if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
      if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
      if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4"; // Safari
    }
    return "audio/webm";
  }
  // video
  if (typeof MediaRecorder !== "undefined") {
    if (MediaRecorder.isTypeSupported("video/webm;codecs=vp9")) return "video/webm;codecs=vp9";
    if (MediaRecorder.isTypeSupported("video/webm")) return "video/webm";
    if (MediaRecorder.isTypeSupported("video/mp4")) return "video/mp4"; // Safari
  }
  return "video/webm";
}

export function useMediaRecorder(
  options: UseMediaRecorderOptions
): UseMediaRecorderReturn {
  const {
    mode,
    maxDuration = 300,
    onRecordingComplete,
    onError,
  } = options;

  const [status, setStatus] = useState<MediaRecorderStatus>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [streamAspectRatio, setStreamAspectRatio] = useState<number | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const playbackRef = useRef<HTMLVideoElement>(null);

  const cleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current) {
      if (mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      mediaRecorderRef.current = null;
    }
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    setStreamAspectRatio(null);
    chunksRef.current = [];
  }, [stream]);

  // Cleanup only on unmount
  const recordedUrlRef = useRef<string | null>(null);
  recordedUrlRef.current = recordedUrl;

  useEffect(() => {
    return () => {
      if (recordedUrlRef.current) {
        URL.revokeObjectURL(recordedUrlRef.current);
      }
    };
  }, []);

  // Connect stream to preview video element (video mode only)
  useEffect(() => {
    if (mode === "video" && previewRef.current && stream) {
      previewRef.current.srcObject = stream;
    }
  }, [stream, mode]);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    setStatus("requesting_permission");
    setError(null);

    try {
      const constraints: MediaStreamConstraints =
        mode === "audio"
          ? { audio: true, video: false }
          : {
              audio: true,
              // Orientation-aware ideal dimensions so phones get a native
              // portrait stream instead of a cropped 1280x720 landscape one.
              video: buildVideoConstraints(facingMode),
            };

      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      setStream(mediaStream);
      setStreamAspectRatio(
        mode === "video" ? readStreamAspectRatio(mediaStream) : null,
      );
      setStatus("ready");
      return true;
    } catch (err) {
      const e = err instanceof Error ? err : new Error(`Failed to access ${mode === "audio" ? "microphone" : "camera"}`);
      setError(e);
      setStatus("error");
      onError?.(e);
      return false;
    }
  }, [mode, facingMode, onError]);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const startRecording = useCallback(() => {
    if (!stream || status !== "ready") return;

    chunksRef.current = [];
    setDuration(0);
    setRecordedBlob(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    const mimeType = getSupportedMimeType(mode);

    const recorder = new MediaRecorder(stream, {
      mimeType,
      ...(mode === "video" ? { videoBitsPerSecond: 2500000 } : {}),
    });

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      console.log("[MediaRecorder] onstop: chunks=", chunksRef.current.length, "blob size=", blob.size, "type=", mimeType);
      setRecordedBlob(blob);
      const url = URL.createObjectURL(blob);
      setRecordedUrl(url);
      setStatus("stopped");
      onRecordingComplete?.(blob);

      // Release the active camera/mic tracks now that the blob is captured.
      // Without this the browser tab keeps showing its recording indicator
      // (red dot) all the way through preview / upload / "Your voice is in".
      // Preview replay reads from `recordedUrl` (the blob URL) — not the
      // live stream — so dropping tracks here doesn't break it. Re-record
      // requests a fresh permission via the auto-request effect.
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        setStream(null);
      }
    };

    recorder.onerror = () => {
      const e = new Error("Recording error");
      setError(e);
      setStatus("error");
      onError?.(e);
    };

    mediaRecorderRef.current = recorder;
    recorder.start(1000);
    setStatus("recording");

    timerRef.current = setInterval(() => {
      setDuration((prev) => {
        const next = prev + 1;
        if (next >= maxDuration) {
          stopRecording();
        }
        return next;
      });
    }, 1000);
  }, [stream, status, maxDuration, mode, onRecordingComplete, onError, recordedUrl, stopRecording]);

  const resetRecording = useCallback(() => {
    cleanup();
    setRecordedBlob(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    setDuration(0);
    setError(null);
    setStatus("idle");
    setStreamAspectRatio(null);
  }, [cleanup, recordedUrl]);

  const switchCamera = useCallback(async () => {
    if (mode !== "video") return;
    const newFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(newFacing);

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: buildVideoConstraints(newFacing),
      });
      setStream(mediaStream);
      setStreamAspectRatio(readStreamAspectRatio(mediaStream));
    } catch (err) {
      const e = err instanceof Error ? err : new Error("Failed to switch camera");
      setError(e);
      onError?.(e);
    }
  }, [mode, facingMode, stream, onError]);

  return {
    status,
    stream,
    recordedBlob,
    recordedUrl,
    duration,
    error,
    mode,
    streamAspectRatio,
    requestPermission,
    startRecording,
    stopRecording,
    resetRecording,
    switchCamera,
    previewRef,
    playbackRef,
  };
}
