import { useState, useCallback } from "react";

interface UseWhisperTranscriptionReturn {
  transcript: string | null;
  isTranscribing: boolean;
  error: Error | null;
  transcribe: (blob: Blob) => Promise<string>;
  reset: () => void;
}

export function useWhisperTranscription(): UseWhisperTranscriptionReturn {
  const [transcript, setTranscript] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const transcribe = useCallback(async (blob: Blob): Promise<string> => {
    setIsTranscribing(true);
    setError(null);
    setTranscript(null);

    try {
      const formData = new FormData();
      const ext = blob.type.includes("audio") ? "webm" : "webm";
      formData.append("audio", blob, `recording.${ext}`);

      const response = await fetch("/api/v2/transcribe", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || data.error || `Transcription failed: ${response.status}`);
      }

      const data = await response.json();
      if (!data.success) {
        throw new Error(data.message || data.error || "Transcription failed");
      }

      const text = data.data?.text || "";
      setTranscript(text);
      return text;
    } catch (err) {
      const e = err instanceof Error ? err : new Error("Transcription failed");
      setError(e);
      throw e;
    } finally {
      setIsTranscribing(false);
    }
  }, []);

  const reset = useCallback(() => {
    setTranscript(null);
    setIsTranscribing(false);
    setError(null);
  }, []);

  return {
    transcript,
    isTranscribing,
    error,
    transcribe,
    reset,
  };
}
