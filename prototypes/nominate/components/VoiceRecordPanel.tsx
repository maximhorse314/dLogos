import { Mic, TrendingUp, Video } from "lucide-react";
import {
  RecordingControls,
} from "@/components/podcast/v2/RecordingControls";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import type { VoiceRecording } from "./useVoiceCommit";

/**
 * The REAL recorder, for the voice entry.
 *
 * The full nominate journey still simulates its recorder (Steps.tsx's
 * VideoRecorder) because that stage can be played with signed out and writes
 * nothing. The voice entry is different: it opens over an existing vote and
 * its whole promise — the Featured Videos section's "your clip gets featured
 * right here" — is a real upload. So this panel drives the production camera
 * component (components/podcast/v2/RecordingControls: capture, playback,
 * transcription), and the captured clip is uploaded at commit by
 * useVoiceCommit through the same Mux endpoints the engage modal uses.
 *
 * The transcript RecordingControls produces is handed up so the written box
 * carries what was said — same behaviour as the engage comment step.
 */
export function VoiceRecordPanel({
  onRecordingChange,
  onTranscript,
}: {
  onRecordingChange: (recording: VoiceRecording | null) => void;
  onTranscript: (transcript: string) => void;
}) {
  return (
    <div>
      <RecordingControls
        fullWidthPreview
        onRecordingReady={(blob, mediaType) => onRecordingChange({ blob, mediaType })}
        onRecordingRemoved={() => onRecordingChange(null)}
        onTranscriptReady={onTranscript}
        renderIdle={({ onStart, disabled }) => (
          <div className={s.recorderControls}>
            <button
              type="button"
              className={s.btnPrimary}
              onClick={() => onStart("video")}
              disabled={disabled}
            >
              <Video size={16} aria-hidden="true" />
              Record video message
            </button>
            <button
              type="button"
              className={s.btnSecondary}
              onClick={() => onStart("audio")}
              disabled={disabled}
            >
              <Mic size={15} aria-hidden="true" />
              Audio only
            </button>
            <span className={s.recorderNote}>
              <TrendingUp size={14} aria-hidden="true" />
              Videos are more powerful.
            </span>
          </div>
        )}
      />
    </div>
  );
}
