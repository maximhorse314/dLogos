"use client";

import { useEffect, useRef, useState } from "react";
import { putSignedUpload } from "@/app/_shared/lib/putSignedUpload";
import { prepareTranscriptionAction, transcribeVoiceAction } from "./actions";

/**
 * THE WORDS OF A RECORDING, in the browser (docs/features/media): a small audio-only take recorded
 * beside the video (`useAudioTake`) goes straight to Storage on a signed URL, then the server
 * transcribes and deletes it. The video take never goes through our functions.
 */

const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];
const EXTENSIONS: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a" };

/** The words of an audio take. Throws an Error carrying the message to show. */
export async function transcribeRecording(audio: Blob): Promise<string> {
  // The stored Content-Type must equal what the bytes are, so the codecs parameter goes.
  const type = (audio.type || "audio/webm").split(";")[0].trim();
  const slot = await prepareTranscriptionAction({ size: audio.size, type });
  if (!slot.success) throw new Error(slot.message);
  await putSignedUpload(slot.data.signedUrl, new File([audio], `take.${EXTENSIONS[type] ?? "webm"}`, { type }), () => undefined);
  const words = await transcribeVoiceAction({ path: slot.data.path });
  if (!words.success) throw new Error(words.message);
  return words.data.text;
}

/**
 * An audio-only take of `stream`, recorded while `recording` is true (opus at ~48 kbps: five minutes
 * is about 2 MB). `take()` resolves with it once the recording has stopped, or null when the browser
 * cannot record audio alone.
 */
export function useAudioTake(stream: MediaStream | null, recording: boolean): () => Promise<Blob | null> {
  const pending = useRef<Promise<Blob | null>>(Promise.resolve(null));
  useEffect(() => {
    if (!recording || !stream) return;
    const tracks = stream.getAudioTracks();
    if (tracks.length === 0 || typeof MediaRecorder === "undefined") {
      pending.current = Promise.resolve(null);
      return;
    }
    const mimeType = AUDIO_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
    const recorder = new MediaRecorder(new MediaStream(tracks), mimeType ? { mimeType, audioBitsPerSecond: 48_000 } : undefined);
    const chunks: Blob[] = [];
    pending.current = new Promise((resolve) => {
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: (recorder.mimeType || mimeType || "audio/webm").split(";")[0] }) : null);
      recorder.onerror = () => resolve(null);
    });
    recorder.start(1000);
    return () => {
      if (recorder.state !== "inactive") recorder.stop();
    };
  }, [stream, recording]);
  return () => pending.current;
}

/** Transcription state for a recorder's UI: whether words are on their way, and the call. */
export function useTranscription() {
  const [isTranscribing, setTranscribing] = useState(false);
  const transcribe = async (audio: Blob): Promise<string> => {
    setTranscribing(true);
    try {
      return await transcribeRecording(audio);
    } finally {
      setTranscribing(false);
    }
  };
  return { isTranscribing, transcribe, reset: () => setTranscribing(false) };
}
