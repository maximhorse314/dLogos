import { useState, useRef, useCallback, useEffect } from "react";

export type RecorderStatus =
  | "idle"
  | "requesting_permission"
  | "ready"
  | "recording"
  | "paused"
  | "stopped"
  | "error";

interface UseVideoRecorderOptions {
  maxDuration?: number; // in seconds, default 60
  videoConstraints?: MediaTrackConstraints;
  audioConstraints?: MediaTrackConstraints;
  onRecordingComplete?: (blob: Blob) => void;
  onError?: (error: Error) => void;
}

interface UseVideoRecorderReturn {
  status: RecorderStatus;
  stream: MediaStream | null;
  recordedBlob: Blob | null;
  recordedUrl: string | null;
  duration: number;
  error: Error | null;

  // Controls
  requestPermission: () => Promise<boolean>;
  startRecording: () => void;
  stopRecording: () => void;
  pauseRecording: () => void;
  resumeRecording: () => void;
  resetRecording: () => void;
  switchCamera: () => Promise<void>;

  // Refs for video elements
  previewRef: React.RefObject<HTMLVideoElement | null>;
  playbackRef: React.RefObject<HTMLVideoElement | null>;
}

export function useVideoRecorder(
  options: UseVideoRecorderOptions = {}
): UseVideoRecorderReturn {
  const {
    maxDuration = 60,
    videoConstraints = { facingMode: "user", width: 1280, height: 720 },
    audioConstraints = true,
    onRecordingComplete,
    onError,
  } = options;

  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const playbackRef = useRef<HTMLVideoElement>(null);

  // Cleanup function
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

    chunksRef.current = [];
  }, [stream]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [cleanup, recordedUrl]);

  // Connect stream to preview video element
  useEffect(() => {
    if (previewRef.current && stream) {
      previewRef.current.srcObject = stream;
    }
  }, [stream]);

  // Request camera/microphone permission
  const requestPermission = useCallback(async (): Promise<boolean> => {
    setStatus("requesting_permission");
    setError(null);

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { ...videoConstraints, facingMode },
        audio: audioConstraints,
      });

      setStream(mediaStream);
      setStatus("ready");
      return true;
    } catch (err) {
      const error = err instanceof Error ? err : new Error("Failed to access camera");
      setError(error);
      setStatus("error");
      onError?.(error);
      return false;
    }
  }, [videoConstraints, audioConstraints, facingMode, onError]);

  // Start recording
  const startRecording = useCallback(() => {
    if (!stream || status !== "ready") return;

    chunksRef.current = [];
    setDuration(0);
    setRecordedBlob(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "video/mp4";

    const mediaRecorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2500000, // 2.5 Mbps
    });

    mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      setRecordedBlob(blob);
      const url = URL.createObjectURL(blob);
      setRecordedUrl(url);
      setStatus("stopped");
      onRecordingComplete?.(blob);
    };

    mediaRecorder.onerror = (event) => {
      const error = new Error("Recording error");
      setError(error);
      setStatus("error");
      onError?.(error);
    };

    mediaRecorderRef.current = mediaRecorder;
    mediaRecorder.start(1000); // Collect data every second
    setStatus("recording");

    // Start duration timer
    timerRef.current = setInterval(() => {
      setDuration((prev) => {
        const newDuration = prev + 1;
        if (newDuration >= maxDuration) {
          stopRecording();
        }
        return newDuration;
      });
    }, 1000);
  }, [stream, status, maxDuration, onRecordingComplete, onError, recordedUrl]);

  // Stop recording
  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  }, []);

  // Pause recording
  const pauseRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === "recording"
    ) {
      mediaRecorderRef.current.pause();
      setStatus("paused");
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, []);

  // Resume recording
  const resumeRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === "paused"
    ) {
      mediaRecorderRef.current.resume();
      setStatus("recording");
      timerRef.current = setInterval(() => {
        setDuration((prev) => {
          const newDuration = prev + 1;
          if (newDuration >= maxDuration) {
            stopRecording();
          }
          return newDuration;
        });
      }, 1000);
    }
  }, [maxDuration, stopRecording]);

  // Reset recording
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
  }, [cleanup, recordedUrl]);

  // Switch camera (front/back)
  const switchCamera = useCallback(async () => {
    const newFacingMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(newFacingMode);

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { ...videoConstraints, facingMode: newFacingMode },
        audio: audioConstraints,
      });

      setStream(mediaStream);
    } catch (err) {
      const error =
        err instanceof Error ? err : new Error("Failed to switch camera");
      setError(error);
      onError?.(error);
    }
  }, [facingMode, stream, videoConstraints, audioConstraints, onError]);

  return {
    status,
    stream,
    recordedBlob,
    recordedUrl,
    duration,
    error,
    requestPermission,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
    resetRecording,
    switchCamera,
    previewRef,
    playbackRef,
  };
}
