"use client";

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useEffect,
} from "react";
import { cn } from "@/utils/utils";

export interface EditableSectionHeadingHandle {
  /** Switch into edit mode and focus the input. */
  enterEdit: () => void;
}

interface EditableSectionHeadingProps {
  /** Fallback text when no custom override is set. */
  defaultTitle: string;
  /** Admin override; when set and non-empty, displays in place of defaultTitle. */
  customTitle?: string | null;
  /**
   * Commit handler. Called with the trimmed new title, or null when the input
   * is empty/whitespace (reset to default). Not called on Escape/cancel.
   */
  onSave?: (next: string | null) => void;
  /** Optional className applied to both the <h2> and the editing <input>. */
  className?: string;
}

const HEADING_CLASS =
  // The delphi register's section-title recipe (explore.module.css
  // .sectionTitle: Author at weight 550, 22-28px, -0.015em). The old bold-4xl
  // read as the pre-delphi grammar next to /explore and the new modal.
  "font-author text-[22px] sm:text-[28px] font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15]";

export const EditableSectionHeading = forwardRef<
  EditableSectionHeadingHandle,
  EditableSectionHeadingProps
>(function EditableSectionHeading(
  { defaultTitle, customTitle, onSave, className = "" },
  ref,
) {
  const display = customTitle && customTitle.trim().length > 0 ? customTitle : defaultTitle;
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<string>(display);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useImperativeHandle(ref, () => ({
    enterEdit: () => {
      setDraft(display);
      setIsEditing(true);
    },
  }));

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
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
      <input
        ref={inputRef}
        type="text"
        aria-label={`Edit section heading: ${defaultTitle}`}
        value={draft}
        maxLength={80}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        onBlur={commit}
        className={cn(HEADING_CLASS, "bg-transparent border-b-2 border-dld-violet/50 focus:border-dld-violet outline-none pb-1 w-full", className)}
      />
    );
  }

  return <h2 className={cn(HEADING_CLASS, className)}>{display}</h2>;
});
