"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RecordingControls, type RecordingControlsHandle, type RecordingPhase } from "@/components/podcast/v2/RecordingControls";
import type { MediaRecorderStatus } from "@/hooks/useMediaRecorder";
import type { SpinRecording } from "./types";

interface SpinRecorderProps {
  first: string;
  /** The fan kept a take. The clip uploads once the vote lands (useSpinVoting). */
  onUse: (recording: SpinRecording) => void;
  /** What they said, as text: it becomes the written why when the field is still empty. */
  onTranscript: (transcript: string) => void;
  /** Back to writing, nothing kept. */
  onClose: () => void;
}

/**
 * The real camera on say-why: the production recorder
 * (components/podcast/v2/RecordingControls: capture, playback, transcription)
 * driven through its handle, so the controls wear Spin's own buttons. The
 * camera opens as soon as the panel does, because the fan already asked for
 * it by pressing "Record a video". Nothing uploads here; the kept take rides
 * on the vote.
 */
export function SpinRecorder({ first, onUse, onTranscript, onClose }: SpinRecorderProps) {
  const controls = useRef<RecordingControlsHandle>(null);
  const [phase, setPhase] = useState<RecordingPhase>("idle");
  const [status, setStatus] = useState<MediaRecorderStatus>("idle");
  const [attempts, setAttempts] = useState(0);
  const [keeping, setKeeping] = useState(false);

  const keep = useCallback(async () => {
    setKeeping(true);
    const take = await controls.current?.useRecording();
    setKeeping(false);
    if (take) onUse({ blob: take.blob, mediaType: take.mediaType });
  }, [onUse]);

  const close = useCallback(() => {
    controls.current?.cancel();
    onClose();
  }, [onClose]);

  // Back at idle after a start means the camera said no (the recorder resets itself on an error).
  const refused = phase === "idle" && attempts > 0;
  const waiting = phase === "recording" && (status === "idle" || status === "requesting_permission");

  return (
    <div className="mt-3 flex w-full flex-none flex-col" data-spin-recorder={refused ? "refused" : phase}>
      <div className={phase === "done" ? "hidden" : undefined}>
        <RecordingControls
          ref={controls}
          onPhaseChange={setPhase}
          onRecorderStatusChange={setStatus}
          onRecordingReady={() => undefined}
          onRecordingRemoved={() => undefined}
          onTranscriptReady={onTranscript}
          renderIdle={({ onStart }) =>
            refused ? (
              <p className="py-6 text-center text-[15px] leading-snug text-white/70">
                The camera didn&apos;t open. Allow it for this site in your browser, then try again.
              </p>
            ) : (
              <AutoStart
                onStart={() => {
                  setAttempts((n) => n + 1);
                  onStart("video");
                }}
              />
            )
          }
        />
      </div>

      <div className="mt-3 flex flex-none items-center justify-center gap-3">
        {refused && <RoundButton label="Try again" onClick={() => setAttempts(0)} tone="ghost" />}
        {waiting && <p className="text-[14px] text-white/60">Opening your camera</p>}
        {phase === "recording" && status === "ready" && (
          <button
            type="button"
            onClick={() => controls.current?.startRecording()}
            aria-label={`Start recording why ${first}`}
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/80"
            data-spin-rec-start
          >
            <span className="block h-11 w-11 rounded-full bg-rose-500" />
          </button>
        )}
        {phase === "recording" && status === "recording" && (
          <button
            type="button"
            onClick={() => controls.current?.stopRecording()}
            aria-label="Stop recording"
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/80"
            data-spin-rec-stop
          >
            <span className="block h-6 w-6 rounded-[5px] bg-rose-500" />
          </button>
        )}
        {phase === "preview" && (
          <>
            <RoundButton label="Record again" onClick={() => controls.current?.reRecord()} tone="ghost" />
            <RoundButton label={keeping ? "Keeping it" : "Use this video"} onClick={() => void keep()} tone="gold" disabled={keeping} />
          </>
        )}
      </div>

      {phase !== "transcribing" && (
        <button type="button" onClick={close} className="mt-3 self-center text-[13.5px] text-white/55 underline underline-offset-4 hover:text-white">
          Write instead
        </button>
      )}
    </div>
  );
}

/** Opens the camera the moment it mounts: the fan already asked for it. */
function AutoStart({ onStart }: { onStart: () => void }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    onStart();
  }, [onStart]);
  return null;
}

function RoundButton({ label, onClick, tone, disabled = false }: { label: string; onClick: () => void; tone: "gold" | "ghost"; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        tone === "gold"
          ? "h-12 rounded-full bg-[#ffcc5f] px-6 text-[15px] font-semibold text-[#1a1206] transition hover:bg-[#ffd97f] disabled:opacity-60"
          : "h-12 rounded-full border border-white/25 px-6 text-[15px] font-semibold text-white/85 transition hover:border-white/55 hover:text-white"
      }
    >
      {label}
    </button>
  );
}
