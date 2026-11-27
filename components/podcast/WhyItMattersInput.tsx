import { useCallback } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/atoms/typography/Text";
import { RecordingControls, type RecordingPhase } from "@/components/podcast/v2/RecordingControls";

interface WhyItMattersInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  title?: string;
  onRecordingReady?: (blob: Blob, mediaType: "video" | "audio") => void;
  onRecordingRemoved?: () => void;
  /** Called when recording phase changes — parent can hide/show buttons */
  onRecordingPhaseChange?: (phase: RecordingPhase) => void;
  initialMediaType?: "video" | "audio" | null;
  /** Compact mode for modals — less padding, smaller text */
  compact?: boolean;
}

export function WhyItMattersInput({
  value,
  onChange,
  placeholder = "This would be incredible because...",
  title = "Why does this conversation matter?",
  onRecordingReady,
  onRecordingRemoved,
  onRecordingPhaseChange,
  initialMediaType = null,
  compact = false,
}: WhyItMattersInputProps) {
  return (
    <div className={compact ? "space-y-3" : "rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/50 p-5 space-y-4"}>
      <Text variant={compact ? "bodyS" : "bodyM"} className="text-gray-900 dark:text-white font-medium">
        {title} <span className="text-gray-400 font-normal">(optional)</span>
      </Text>

      <Textarea
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${compact ? "min-h-[60px] text-sm" : "min-h-[80px] text-base"} border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 focus:border-gray-400 dark:focus:border-gray-600 focus:ring-0 resize-none rounded-xl`}
      />

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-gray-200 dark:bg-gray-800" />
        <Text variant="bodyXS" className="text-gray-400 dark:text-gray-500 shrink-0">or share your voice</Text>
        <div className="flex-1 h-px bg-gray-200 dark:bg-gray-800" />
      </div>

      <RecordingControls
        onTranscriptReady={(transcript) => onChange(transcript)}
        onRecordingReady={onRecordingReady || (() => {})}
        onRecordingRemoved={onRecordingRemoved || (() => {})}
        onPhaseChange={onRecordingPhaseChange}
        initialMediaType={initialMediaType}
      />
    </div>
  );
}
