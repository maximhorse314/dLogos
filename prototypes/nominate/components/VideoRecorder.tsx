import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Square, TrendingUp, Video } from "lucide-react";
import { useMediaRecorder } from "@/hooks/useMediaRecorder";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";

/*
 * Its own module so a surface can load the recorder only when the fan opens
 * the Record tab (the App Router route does). Steps.tsx imports it from here.
 */

/** Count-in beats before the capture starts rolling. */
const COUNT_IN = 3;
/** Where the recording stops on its own. */
const MAX_SECONDS = 60;

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

/** A finished take: the real recorded bytes plus how long they run. */
export interface RecordedTake {
  blob: Blob;
  seconds: number;
}

/**
 * The recorder, real. It records through the same hook the production comment
 * step records with (hooks/useMediaRecorder): getUserMedia for camera + mic, a
 * live muted preview, MediaRecorder with the browser's best supported mime
 * type, and camera-track release the moment the blob exists.
 *
 * The count-in runs on an interval, never rAF: a backgrounded tab pauses rAF
 * and would strand the capture mid-count (g50). The hook's own recording
 * clock is interval-driven too.
 */
export function VideoRecorder({
  take,
  onCaptured,
  onDenied,
}: {
  /** The held take, owned by CommentStep so it survives the recorder's own
   *  remounts (switching Write <-> Record must not discard a recording). */
  take: RecordedTake | null;
  onCaptured: (take: RecordedTake | null) => void;
  /** Camera permission was declined. The step switches back to Write mode —
   *  a dead black box is not a state to leave a fan in. */
  onDenied: () => void;
}) {
  /*
   * The captured duration is measured from a start stamp, not counted off the
   * tick. Stopping between ticks otherwise reports the last whole second that
   * elapsed, so a quick take lands on "0:00 recorded", which reads as a
   * failed capture rather than a short one.
   */
  const startedAt = useRef(0);
  const recorder = useMediaRecorder({
    mode: "video",
    maxDuration: MAX_SECONDS,
    onRecordingComplete: (blob) => {
      const seconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
      onCaptured({ blob, seconds });
    },
  });

  const [count, setCount] = useState<number | null>(null);

  // The latest startRecording without listing it as a dependency: its
  // identity changes on unrelated renders, and re-running the count-in effect
  // would restart the beat mid-count.
  const startRef = useRef(recorder.startRecording);
  startRef.current = recorder.startRecording;

  // Count in whenever the camera is live but not yet rolling — first takes
  // and retakes alike arrive here through the "ready" status.
  useEffect(() => {
    if (recorder.status !== "ready") {
      setCount(null);
      return;
    }
    let left = COUNT_IN;
    setCount(left);
    const beat = window.setInterval(() => {
      left -= 1;
      if (left > 0) {
        setCount(left);
        return;
      }
      window.clearInterval(beat);
      setCount(null);
      startedAt.current = Date.now();
      startRef.current();
    }, 1000);
    return () => window.clearInterval(beat);
  }, [recorder.status]);

  /*
   * The hook releases camera tracks when a recording completes, but not when
   * the fan opens the camera and then walks away (switching to Write mode, or
   * leaving the step). Without this the recording light stays on after the
   * preview is gone.
   */
  const streamRef = useRef<MediaStream | null>(null);
  streamRef.current = recorder.stream;
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  // Playback reads from the held take, not the hook's own URL, so a take
  // restored after a remount still plays.
  const playbackUrl = useMemo(() => (take ? URL.createObjectURL(take.blob) : null), [take]);
  useEffect(
    () => () => {
      if (playbackUrl) URL.revokeObjectURL(playbackUrl);
    },
    [playbackUrl],
  );

  const start = async () => {
    const granted = await recorder.requestPermission();
    if (!granted) onDenied();
  };

  const retake = () => {
    recorder.resetRecording();
    onCaptured(null);
  };

  const live = recorder.status === "ready" || recorder.status === "recording";
  const captured = take !== null;

  return (
    <div>
      <div className={`${s.recorderStage} ${s.stepXStage}`}>
        {/* The live preview stays mounted (display-gated) so the hook can bind
            the stream the moment permission lands — the production recorder's
            own pattern (components/podcast/v2/RecordingControls.tsx). Mirrored,
            because an unmirrored selfie view reads as backwards; playback below
            is not, because the recorded file is not. */}
        {!captured ? (
          <video
            ref={recorder.previewRef}
            autoPlay
            muted
            playsInline
            className={`${s.stepXVideo} ${s.stepXMirror}`}
            style={{ display: live ? "block" : "none" }}
          />
        ) : null}

        {captured && playbackUrl ? (
          <video className={s.stepXVideo} src={playbackUrl} controls playsInline />
        ) : count !== null ? (
          <span className={`${s.recorderCount} ${s.stepXOverlay}`} aria-live="polite">
            {count}
          </span>
        ) : recorder.status === "recording" ? (
          <span className={`${s.recorderLive} ${s.stepXOverlay} ${s.stepXPill}`}>
            <span className={s.recorderDot} aria-hidden="true" />
            {clock(recorder.duration)}
          </span>
        ) : recorder.status === "requesting_permission" ? (
          <span className={s.recorderIdle}>Waiting for camera permission.</span>
        ) : recorder.status === "error" ? (
          <span className={s.recorderIdle}>Recording failed. You can try again.</span>
        ) : !live ? (
          <span className={s.recorderIdle}>
            <Video size={26} aria-hidden="true" />
            Record a short video with your vote.
          </span>
        ) : null}
      </div>

      <div className={s.recorderControls}>
        {captured && take ? (
          <>
            <button type="button" className={s.btnSecondary} onClick={retake}>
              Retake
            </button>
            <span className={s.stepXTaken}>
              <Check size={14} aria-hidden="true" />
              {clock(take.seconds)} recorded
            </span>
          </>
        ) : recorder.status === "recording" ? (
          <button type="button" className={s.btnSecondary} onClick={recorder.stopRecording}>
            <Square size={14} aria-hidden="true" />
            Stop
          </button>
        ) : recorder.status === "ready" ? (
          <button type="button" className={s.btnSecondary} onClick={recorder.resetRecording}>
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className={s.btnPrimary}
            onClick={() => void start()}
            disabled={recorder.status === "requesting_permission"}
          >
            <Video size={16} aria-hidden="true" />
            Record video message
          </button>
        )}
        <span className={s.recorderNote}>
          <TrendingUp size={14} aria-hidden="true" />
          Videos are more powerful.
        </span>
      </div>

      {/* Honest about where the bytes are: captured for real, held locally,
          not yet sent anywhere — see consumeRecordedVideo above. */}
      <p className={s.recorderHonesty}>
        Your video is recorded locally; uploading arrives with the next wiring pass.
      </p>
    </div>
  );
}

