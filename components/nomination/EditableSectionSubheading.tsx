"use client";

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useEffect,
} from "react";
import { cn } from "@/utils/utils";

export interface EditableSectionSubheadingHandle {
  /** Switch into edit mode and focus the textarea. */
  enterEdit: () => void;
}

interface EditableSectionSubheadingProps {
  /** Fallback text when no custom override is set. Pass null when the section has no default subtitle. */
  defaultSubtitle: string | null;
  /** Admin override; when set and non-empty, displays in place of defaultSubtitle. */
  customSubtitle?: string | null;
  /**
   * Commit handler. Called with the trimmed new subtitle, or null when the input
   * is empty/whitespace (reset to default / remove). Not called on Escape/cancel.
   */
  onSave?: (next: string | null) => void;
  /** Optional className applied to both the read-mode wrapper and the editing textarea. */
  className?: string;
}

const SUBTITLE_CLASS =
  "font-dm-sans text-sm text-gray-500 dark:text-gray-400 leading-relaxed";

export const EditableSectionSubheading = forwardRef<
  EditableSectionSubheadingHandle,
  EditableSectionSubheadingProps
>(function EditableSectionSubheading(
  { defaultSubtitle, customSubtitle, onSave, className = "" },
  ref,
) {
  const customTrimmed = customSubtitle?.trim() ?? "";
  const display =
    customTrimmed.length > 0 ? customTrimmed : (defaultSubtitle ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<string>(display);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useImperativeHandle(ref, () => ({
    enterEdit: () => {
      setDraft(display);
      setIsEditing(true);
    },
  }));

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const commit = () => {
    const trimmed = draft.trim();
    onSave?.(trimmed.length === 0 ? null : trimmed);
    setIsEditing(false);
  };

  const cancel = () => {
    setIsEditing(false);
    setDraft(display);
  };

  if (isEditing) {
    return (
      <textarea
        ref={textareaRef}
        aria-label={`Edit section subheading${defaultSubtitle ? `: ${defaultSubtitle}` : ""}`}
        value={draft}
        maxLength={200}
        rows={2}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        onBlur={commit}
        className={cn(
          SUBTITLE_CLASS,
          "bg-transparent border-b-2 border-dld-violet/50 focus:border-dld-violet outline-none pb-1 w-full resize-none",
          className,
        )}
      />
    );
  }

  if (display.length === 0) return null;
  return <div className={cn(SUBTITLE_CLASS, className)}>{display}</div>;
});
