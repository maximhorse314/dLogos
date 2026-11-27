"use client";

import React, { forwardRef, useState, useEffect, useCallback, useImperativeHandle, useRef } from "react";
import { Video, Mic, Loader2, X, Play, Pause } from "lucide-react";
import { useMediaRecorder } from "@/hooks/useMediaRecorder";
import { useAudioTake, useTranscription } from "@/app/_shared/media/transcribe";
import { cn } from "@/utils/utils";

export type RecordingPhase = "idle" | "recording" | "preview" | "transcribing" | "done";

interface RecordingControlsProps {
  onTranscriptReady: (transcript: string) => void;
  onRecordingReady: (blob: Blob, mediaType: "video" | "audio") => void;
  onRecordingRemoved: () => void;
  disabled?: boolean;
  /** If a recording was already attached (e.g. before auth redirect), show "done" state on mount */
  initialMediaType?: "video" | "audio" | null;
  /** Called when recording phase changes — parent can hide/show buttons accordingly */
  onPhaseChange?: (phase: RecordingPhase) => void;
  /** Called when the underlying media-recorder status changes — lets the
   *  parent drive a custom record/stop button from outside. */
  onRecorderStatusChange?: (status: import("@/hooks/useMediaRecorder").MediaRecorderStatus) => void;
  /** Called when the active recording mode changes (idle = null). */
  onActiveModeChange?: (mode: "video" | "audio" | null) => void;
  /** Render-prop override for the idle-phase buttons. Lets callers swap in
   *  their own styled "Record video" / "Record audio" buttons while still
   *  delegating start-of-recording state to this component. */
  renderIdle?: (helpers: {
    onStart: (mode: "video" | "audio") => void;
    disabled: boolean;
  }) => React.ReactNode;
  /** When true, the live preview / playback surface stretches to the full
   *  width of its parent (no `max-w` cap, no `mx-auto` centering, no rounded
   *  corners). The default centers the preview at `max-w-sm` for use inside
   *  narrow forms; engage uses the full-width variant. */
  fullWidthPreview?: boolean;
}

// Imperative handle for callers that drive Cancel / Re-record / commit from
// their own outer button row. `useRecording` returns the captured blob,
// media type, and transcript so the caller can chain straight into a submit
// without waiting for the queued state updates to flush.
//
// `startRecording` / `stopRecording` let the host drive the record/stop
// transition from its own primary CTA — used by CommentStep's audio flow,
// where the inline red button is hidden in favour of the bottom CTA.
export interface RecordingControlsHandle {
  cancel: () => void;
  reRecord: () => void;
  useRecording: () => Promise<{
    blob: Blob;
    mediaType: "video" | "audio";
    transcript: string | null;
  } | null>;
  startRecording: () => void;
  stopRecording: () => void;
}

export const RecordingControls = forwardRef<RecordingControlsHandle, RecordingControlsProps>(function RecordingControls({
  onTranscriptReady,
  onRecordingReady,
  onRecordingRemoved,
  disabled = false,
  initialMediaType = null,
  onPhaseChange,
  onRecorderStatusChange,
  onActiveModeChange,
  renderIdle,
  fullWidthPreview = false,
}: RecordingControlsProps, ref) {
  // Aspect ratio is applied inline below so it can follow the camera's
  // natural output (portrait on phones, landscape on desktop) instead of
  // always cramming the feed into a 16:9 box.
  const previewWrapperClass = fullWidthPreview
    ? "relative bg-black rounded-xl overflow-hidden w-full"
    : "relative bg-black rounded-xl overflow-hidden max-h-[250px] max-w-sm mx-auto";
  const [phase, _setPhase] = useState<RecordingPhase>(initialMediaType ? "done" : "idle");
  const setPhase = (p: RecordingPhase) => { _setPhase(p); onPhaseChange?.(p); };
  const [activeMode, setActiveMode] = useState<"video" | "audio" | null>(initialMediaType);

  // Taken apart, not held as one object: the object carries `previewRef`, and a ref may only be read outside render.
  const {
    status,
    duration,
    error,
    recordedBlob,
    recordedUrl,
    stream,
    streamAspectRatio,
    previewRef,
    requestPermission,
    startRecording,
    stopRecording,
    resetRecording,
  } = useMediaRecorder({
    mode: activeMode || "audio",
    maxDuration: 300,
    onRecordingComplete: () => {
      setPhase("preview");
    },
    onError: () => {
      setPhase("idle");
      setActiveMode(null);
    },
  });

  // Inline `aspectRatio` so the preview / playback container matches whatever
  // the camera actually produced (e.g. 9/16 on a phone, 16/9 on a webcam).
  // Falls back to 16/9 during idle / loading so the placeholder isn't a
  // zero-height sliver.
  const previewWrapperStyle: React.CSSProperties = {
    aspectRatio: streamAspectRatio ?? 16 / 9,
  };

  const { isTranscribing, transcribe, reset: resetTranscription } = useTranscription();
  // A video take's words come from a small audio-only take beside it; an audio take is its own.
  const audioTake = useAudioTake(stream, status === "recording" && activeMode === "video");

  // Auto-request permission when mode is selected
  useEffect(() => {
    if (activeMode && status === "idle" && phase === "recording") {
      requestPermission();
    }
  }, [activeMode, status, phase]);

  // Mirror status / activeMode out to the host so it can drive its
  // own primary CTA (record / stop / commit) without rendering duplicate
  // controls inline.
  useEffect(() => {
    onRecorderStatusChange?.(status);
  }, [status, onRecorderStatusChange]);
  useEffect(() => {
    onActiveModeChange?.(activeMode);
  }, [activeMode, onActiveModeChange]);

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleStartMode = useCallback((mode: "video" | "audio") => {
    setActiveMode(mode);
    setPhase("recording");
  }, []);

  const handleUseRecording = useCallback(async () => {
    if (!recordedBlob || !activeMode) return null;
    const blob = recordedBlob;
    const mediaType = activeMode;

    setPhase("transcribing");
    onRecordingReady(blob, mediaType);

    try {
      const audio = mediaType === "audio" ? blob : await audioTake();
      const text = audio ? await transcribe(audio) : "";
      onTranscriptReady(text);
      setPhase("done");
      return { blob, mediaType, transcript: text };
    } catch (err) {
      // Transcription is a best-effort auto-fill of the comment textarea.
      // Its failure must not surface as a user-facing error — the recording
      // blob is still attached and the upload proceeds regardless. The user
      // can type a comment manually if they want one.
      console.warn("Transcription failed (recording still uploaded):", err);
      setPhase("done");
      return { blob, mediaType, transcript: null };
    }
  }, [recordedBlob, activeMode, transcribe, audioTake, onTranscriptReady, onRecordingReady]);

  const handleReRecord = useCallback(() => {
    resetRecording();
    resetTranscription();
    setPhase("recording");
  }, [resetRecording, resetTranscription]);

  const handleRemove = useCallback(() => {
    resetRecording();
    resetTranscription();
    setActiveMode(null);
    setPhase("idle");
    onRecordingRemoved();
  }, [resetRecording, resetTranscription, onRecordingRemoved]);

  // Expose the action handles so the host (e.g. CommentStep) can drive
  // Cancel / Re-record / commit / start / stop from its own outer button
  // row instead of us rendering those buttons inline.
  useImperativeHandle(
    ref,
    () => ({
      cancel: handleRemove,
      reRecord: handleReRecord,
      useRecording: handleUseRecording,
      startRecording: startRecording,
      stopRecording: stopRecording,
    }),
    [handleRemove, handleReRecord, handleUseRecording, startRecording, stopRecording],
  );

  // ── Idle: show record buttons ──
  if (phase === "idle") {
    if (renderIdle) {
      return <>{renderIdle({ onStart: handleStartMode, disabled })}</>;
    }
    return (
      <div className="space-y-2">
        <div className="flex gap-2 justify-center">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleStartMode("video")}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors",
              "border border-gray-200 dark:border-gray-700",
              "bg-gray-50 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300",
              "hover:bg-gray-100 dark:hover:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600",
              "disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            <Video className="w-4 h-4" />
            Record video
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleStartMode("audio")}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors",
              "border border-gray-200 dark:border-gray-700",
              "bg-gray-50 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300",
              "hover:bg-gray-100 dark:hover:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600",
              "disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            <Mic className="w-4 h-4" />
            Record audio
          </button>
        </div>
      </div>
    );
  }

  // ── Recording phase ──
  // Treat both `idle` (the brief gap before the permission effect fires) and
  // `requesting_permission` as "permission pending" so the recording surface
  // never paints empty after the user taps Record. Without this fallback the
  // user sees the textarea disappear and a blank container until React's
  // effect runs — which reads as "first tap did nothing".
  if (phase === "recording") {
    const permissionPending =
      status === "idle" || status === "requesting_permission";
    return (
      <div className="space-y-3">
        {/* Video preview */}
        {activeMode === "video" && (
          <div className={previewWrapperClass} style={previewWrapperStyle}>
            {permissionPending && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center text-white">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-1" />
                  <p className="text-xs">Requesting camera...</p>
                </div>
              </div>
            )}

            {status === "error" && (
              <div className="absolute inset-0 flex items-center justify-center p-4">
                <div className="text-center text-white">
                  <p className="text-red-400 text-sm">
                    {error?.message || "Camera access denied"}
                  </p>
                </div>
              </div>
            )}

            <video
              ref={previewRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
              style={{
                transform: "scaleX(-1)",
                display: status === "ready" || status === "recording" ? "block" : "none",
              }}
            />

            {status === "recording" && (
              <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-red-500 text-white px-2 py-0.5 rounded-full">
                <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
                <span className="text-xs font-medium">{formatDuration(duration)}</span>
              </div>
            )}

            {(status === "ready" || status === "recording") && (
              <div className="absolute top-2 right-2 bg-black/50 text-white px-2 py-0.5 rounded-full text-xs">
                Max 5:00
              </div>
            )}
          </div>
        )}

        {/* Audio-only: pulsing mic indicator */}
        {activeMode === "audio" && (
          <div
            className={cn(
              "flex items-center justify-center py-6 bg-gray-50 dark:bg-gray-800/50 rounded-xl",
              fullWidthPreview ? "w-full" : "border border-gray-200 dark:border-gray-700",
            )}
          >
            {permissionPending && (
              <div className="text-center">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-1 text-gray-400" />
                <p className="text-xs text-gray-500">Requesting microphone...</p>
              </div>
            )}

            {status === "error" && (
              <div className="text-center">
                <p className="text-red-500 text-sm">
                  {error?.message || "Microphone access denied"}
                </p>
              </div>
            )}

            {(status === "ready" || status === "recording") && (
              <div className="flex flex-col items-center gap-2">
                <div
                  className={cn(
                    "w-14 h-14 rounded-full flex items-center justify-center transition-all",
                    status === "recording"
                      ? "bg-red-100 dark:bg-red-900/30"
                      : "bg-gray-100 dark:bg-gray-700"
                  )}
                >
                  <Mic
                    className={cn(
                      "w-6 h-6",
                      status === "recording"
                        ? "text-red-500 animate-pulse"
                        : "text-gray-500"
                    )}
                  />
                </div>
                {status === "recording" && (
                  <span className="text-sm font-medium text-red-500">
                    {formatDuration(duration)}
                  </span>
                )}
                {status === "ready" && (
                  <span className="text-xs text-gray-400">Max 5:00</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Record / stop / camera switch all live in the host's bottom CTA
            row now (see CommentStep), so the recorder body has no inline
            primary controls. */}
      </div>
    );
  }

  // ── Preview phase ──
  if (phase === "preview") {
    const audioPreviewClass = fullWidthPreview
      ? "w-full"
      : "p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-700";
    return (
      <div className="space-y-3">
        {activeMode === "video" && recordedUrl && (
          <div className={previewWrapperClass} style={previewWrapperStyle}>
            <VideoPlayback src={recordedUrl} />
          </div>
        )}

        {activeMode === "audio" && recordedUrl && (
          <div className={audioPreviewClass}>
            <audio src={recordedUrl} controls className="w-full" />
          </div>
        )}
        {/* Re-record / Add your voice live in the host's outer button row
            so we don't render duplicate primary actions. */}
      </div>
    );
  }

  // ── Transcribing phase ──
  if (phase === "transcribing") {
    return (
      <div className="flex items-center gap-3 p-4 rounded-xl border border-dld-gold2/40 bg-dld-gold2/10 dark:bg-dld-gold2/5">
        <Loader2 className="w-5 h-5 animate-spin text-dld-goldInk shrink-0" />
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-white">
            Transcribing your {activeMode === "video" ? "video" : "audio"}...
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            The transcript will appear in the text box above
          </p>
        </div>
      </div>
    );
  }

  // ── Done phase: recording attached ──
  if (phase === "done") {
    return (
      <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-200 dark:border-green-800">
        <div className="flex items-center gap-2">
          {activeMode === "video" ? (
            <Video className="w-4 h-4 text-green-600 dark:text-green-400" />
          ) : (
            <Mic className="w-4 h-4 text-green-600 dark:text-green-400" />
          )}
          <span className="text-sm font-medium text-green-900 dark:text-green-200">
            {activeMode === "video" ? "Video" : "Audio"} attached
          </span>
          <span className="text-xs text-green-600 dark:text-green-400">
            {formatDuration(duration)}
          </span>
        </div>
        <button
          type="button"
          onClick={handleRemove}
          className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-800/50 transition-colors"
        >
          <X className="w-4 h-4 text-green-600 dark:text-green-400" />
        </button>
      </div>
    );
  }

  return null;
});

// Playback for the video recording. Mirrored with `scaleX(-1)` so the user
// sees themselves the way they did during recording (selfie convention).
// We can't use native `<video controls>` here — those controls live inside
// the element's shadow DOM and would invert with the transform — so we
// render a centered play/pause overlay instead.
function VideoPlayback({ src }: { src: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const toggle = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
    } else {
      v.pause();
    }
  }, []);

  return (
    <button
      type="button"
      onClick={toggle}
      className="group absolute inset-0 w-full h-full flex items-center justify-center"
      aria-label={playing ? "Pause" : "Play"}
    >
      <video
        ref={videoRef}
        key={src}
        src={src}
        playsInline
        className="w-full h-full object-contain"
        style={{ transform: "scaleX(-1)" }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center transition-opacity",
          playing ? "opacity-0 group-hover:opacity-100" : "opacity-100",
        )}
      >
        <span className="w-14 h-14 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center">
          {playing ? (
            <Pause className="w-6 h-6 text-white" />
          ) : (
            <Play className="w-6 h-6 text-white translate-x-0.5" />
          )}
        </span>
      </span>
    </button>
  );
}
