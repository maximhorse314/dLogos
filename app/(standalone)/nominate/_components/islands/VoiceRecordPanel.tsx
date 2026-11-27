"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Pause, Play, RotateCcw, Video } from "lucide-react";
import { useMediaRecorder } from "@/hooks/useMediaRecorder";
import { transcribeRecording, useAudioTake } from "@/app/_shared/media/transcribe";
import type { VoiceRecording } from "@/lib/nominate/voiceUpload";
import s from "../nominate.module.css";
import { VideoGuide } from "./VideoGuide";

/**
 * The video recorder for every comment step: a fresh vote, an existing vote,
 * and the steps after a pledge or a boost.
 *
 * ONE BOX. Before a take it says why a video is worth recording and offers
 * one control; the camera, a three-second count-in, the recording and the
 * kept take all play inside the same box, so the step never grows a second
 * row of buttons. Video only: there is no audio-only option.
 *
 * Driven straight off `useMediaRecorder`. The copied production recorder this
 * replaced expected its host to hold Start/Stop through a ref, and no host
 * did, so the camera opened with nothing to start it.
 *
 * Stopping keeps the take: it is handed up at once (the step's "Add your
 * voice" uploads it through lib/nominate/voiceUpload.ts, and "Skip for now"
 * never does), and what was said is transcribed into the written box when
 * that box is empty, best effort.
 *
 * Beside the box (under it on a phone) sits a short guide of what to say. It
 * is text, never a control, and it stays up while recording as a cue card.
 *
 * While "Add your voice" sends the take (`busy`), the box itself says so: a
 * dark layer over the clip with a spinner and the phase, Retake locked. The
 * button's own label was the only signal before and fans missed it.
 */

const MAX_SECONDS = 300;
const COUNT_FROM = 3;

/** What the box says while the take is sent. Mux gives no byte progress, so no percent. */
export function busyCopy(phase: "uploading" | "processing", kind: "video" | "audio"): string {
  return phase === "uploading" ? `Uploading your ${kind}...` : `Processing your ${kind}. This can take up to a minute.`;
}

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function VoiceRecordPanel({
  recording,
  onRecordingChange,
  onTranscript,
  guestName,
  showName,
  namesPending = false,
  busy = null,
}: {
  /** The step is sending the take: the box shows the phase and Retake waits. */
  busy?: "uploading" | "processing" | null;
  /** Named in the guide's prompts when the step has them. */
  guestName?: string;
  showName?: string;
  /** The step's pair is not known yet: the guide's prompt that names it pulses. */
  namesPending?: boolean;
  /** The take the step holds, so switching tabs and back shows it again. */
  recording: VoiceRecording | null;
  onRecordingChange: (recording: VoiceRecording | null) => void;
  onTranscript: (transcript: string) => void;
}) {
  const alive = useRef(true);
  // The audio-only take's reader, kept current by an effect below (the recorder's stream feeds it).
  const audioTake = useRef<() => Promise<Blob | null>>(() => Promise.resolve(null));

  const keep = useCallback(
    (blob: Blob) => {
      // Leaving the tab mid-take stops the camera; that partial clip is not the fan's choice.
      if (!alive.current) return;
      onRecordingChange({ blob, mediaType: "video" });
      // The words come from the small audio-only take, never the video bytes.
      audioTake.current()
        .then((audio) => (audio ? transcribeRecording(audio) : ""))
        .then(
          (text) => {
            if (alive.current && text) onTranscript(text);
          },
          (err) => console.warn("Transcription failed (the video is still attached):", err),
        );
    },
    [onRecordingChange, onTranscript],
  );

  // Destructured: the return object also carries the preview ref, and reading fields off it reads as a ref read.
  const { status, duration, stream, previewRef, requestPermission, startRecording, stopRecording } = useMediaRecorder({
    mode: "video",
    maxDuration: MAX_SECONDS,
    onRecordingComplete: keep,
  });
  const takeAudio = useAudioTake(stream, status === "recording");
  useEffect(() => {
    audioTake.current = takeAudio;
  });

  // The count-in starts the recording, so it needs the latest startRecording, not the one it closed over.
  const start = useRef(startRecording);
  useEffect(() => {
    start.current = startRecording;
  }, [startRecording]);

  const [count, setCount] = useState(COUNT_FROM);
  useEffect(() => {
    if (status !== "ready") return;
    let left = COUNT_FROM;
    let timer = 0;
    const tick = () => {
      left -= 1;
      if (left > 0) {
        setCount(left);
        timer = window.setTimeout(tick, 1000);
      } else {
        start.current();
      }
    };
    timer = window.setTimeout(tick, 1000);
    return () => {
      window.clearTimeout(timer);
      setCount(COUNT_FROM);
    };
  }, [status]);

  // The hook keeps the camera on after an unmount; switching to the Write tab turns it off.
  const liveStream = useRef<MediaStream | null>(null);
  useEffect(() => {
    liveStream.current = stream;
  }, [stream]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      liveStream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const openCamera = () => void requestPermission();
  const retake = () => {
    onRecordingChange(null);
    openCamera();
  };

  const stage =
    status === "error"
      ? "error"
      : status === "requesting_permission"
        ? "opening"
        : status === "ready"
          ? "count"
          : status === "recording"
            ? "live"
            : recording
              ? "take"
              : "idle";
  const cameraOn = stage === "opening" || stage === "count" || stage === "live";
  const busyText = busy ? busyCopy(busy, recording?.mediaType ?? "video") : "";

  return (
    <div className={s.videoLayout}>
      <div className={s.videoStage} data-video-stage={stage} data-busy={busy ?? undefined}>
        {/* Mounted for the whole camera session so the hook can attach the stream as soon as it exists. */}
        {cameraOn && (
          <video ref={previewRef} className={s.videoFeed} autoPlay muted playsInline aria-hidden="true" />
        )}

        {stage === "idle" && (
          <div className={s.videoIntro}>
            <p className={s.videoIntroTitle}>Say it on camera.</p>
            <p className={s.videoIntroBody}>
              Thirty seconds on camera says more than a paragraph. Video notes are the ones most likely to be featured
              to the host and to other fans.
            </p>
            <button type="button" className={`${s.btnPrimary} ${s.videoStart}`} onClick={openCamera}>
              <Video size={17} aria-hidden="true" />
              Start recording
            </button>
            <p className={s.videoIntroFine}>Up to 5 minutes</p>
          </div>
        )}

        {stage === "opening" && (
          <p className={s.videoStatus}>
            <Loader2 size={22} className={s.videoSpin} aria-hidden="true" />
            Opening your camera
          </p>
        )}

        {stage === "count" && (
          <>
            <span className={s.videoDim} aria-hidden="true" />
            <span key={count} className={s.videoCount} data-video-count aria-live="polite">
              {count}
            </span>
          </>
        )}

        {stage === "live" && (
          <>
            <span className={s.videoPill}>
              <span className={s.recorderDot} aria-hidden="true" />
              <span>{clock(duration)}</span>
            </span>
            <span className={`${s.videoPill} ${s.videoPillRight}`}>Up to 5:00</span>
            <button type="button" className={s.videoStop} onClick={stopRecording} aria-label="Stop recording">
              <span className={s.videoStopIcon} aria-hidden="true" />
            </button>
          </>
        )}

        {stage === "take" && recording && (
          <>
            <TakePlayback blob={recording.blob} />
            <span className={s.videoPill}>
              <Check size={14} className={s.videoReadyCheck} aria-hidden="true" />
              <span>Video ready</span>
              {duration > 0 && <span className={s.videoPillMuted}>{clock(duration)}</span>}
            </span>
            <button
              type="button"
              className={`${s.videoPill} ${s.videoPillRight} ${s.videoRetake}`}
              onClick={retake}
              disabled={busy !== null}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Retake
            </button>
          </>
        )}

        {busy && (
          <div className={s.videoBusy} data-video-busy={busy} aria-hidden="true">
            <Loader2 size={30} className={s.videoBusySpin} />
            <p className={s.videoBusyText}>{busyText}</p>
          </div>
        )}

        {stage === "error" && (
          <div className={s.videoIntro}>
            <p className={s.videoIntroBody}>
              The camera didn&apos;t open. Allow it for this site in your browser, then try again, or write a comment
              instead.
            </p>
            <button type="button" className={s.videoGhost} onClick={openCamera}>
              Try again
            </button>
          </div>
        )}
      </div>
      {/* Always mounted, so each phase is announced once when its words change. */}
      <p className="sr-only" role="status" aria-live="polite">
        {busyText}
      </p>
      <VideoGuide live={stage === "live"} seconds={duration} guestName={guestName} showName={showName} pending={namesPending} />
      <p className={`${s.textareaNote} ${s.videoNote}`}>Nothing is sent until you press Add your voice.</p>
    </div>
  );
}

/**
 * The kept take, mirrored the way the fan saw themselves while recording. The
 * blob URL lives in an effect (created and revoked together), so a remount
 * never plays a revoked URL. Native controls would mirror with the video, so
 * the play/pause is an overlay.
 */
function TakePlayback({ blob }: { blob: Blob }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (video.current) video.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };

  return (
    <button type="button" className={s.videoPlayback} onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
      <video
        ref={video}
        className={s.videoPlaybackFeed}
        playsInline
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <span className={playing ? `${s.videoPlay} ${s.videoPlayHidden}` : s.videoPlay}>
        {playing ? <Pause size={24} aria-hidden="true" /> : <Play size={24} aria-hidden="true" />}
      </span>
    </button>
  );
}
