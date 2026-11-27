// components/admin/AdminSectionControls.tsx
//
// Thin wrapper around Popover + Pencil + a menu of admin actions
// (Edit Heading / Reset Heading / Edit Manually / Seed with AI / Paste from Claude).
// Mirrors the pattern used inline in V3PodcastPage for clip, deep-dive, and
// similar-pods sections — factored here so the nomination page (and eventually
// V3PodcastPage as a later refactor) share the code.

"use client";

import {
  Pencil,
  Sparkles,
  Pencil as EditIcon,
  Clipboard,
  Type,
  RotateCcw,
  Loader2,
} from "lucide-react";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";

export interface AdminSectionControlsProps {
  isAdmin: boolean;
  onEditHeading?: () => void;
  onResetHeading?: () => void;
  onEditSubheading?: () => void;
  onResetSubheading?: () => void;
  onSeedWithAI?: () => void;
  /** When true, the Seed with AI item shows a spinner + disabled state. */
  isSeedingWithAI?: boolean;
  onEditManually?: () => void;
  onPasteFromClaude?: () => void;
  editLabel?: string;
  className?: string;
}

export function AdminSectionControls({
  isAdmin,
  onEditHeading,
  onResetHeading,
  onEditSubheading,
  onResetSubheading,
  onSeedWithAI,
  isSeedingWithAI = false,
  onEditManually,
  onPasteFromClaude,
  editLabel = "Edit Manually",
  className = "",
}: AdminSectionControlsProps) {
  if (!isAdmin) return null;
  if (
    !onEditHeading &&
    !onResetHeading &&
    !onEditSubheading &&
    !onResetSubheading &&
    !onSeedWithAI &&
    !onEditManually &&
    !onPasteFromClaude
  ) {
    return null;
  }

  return (
    <div className={className}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 hover:bg-accent/40 transition-colors"
            aria-label="Admin controls"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto min-w-[11rem] p-1" align="end">
          {onEditHeading && (
            <button
              type="button"
              onClick={onEditHeading}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <Type className="w-3.5 h-3.5 text-muted-foreground" />
              Edit Heading
            </button>
          )}
          {onResetHeading && (
            <button
              type="button"
              onClick={onResetHeading}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
              Reset Heading
            </button>
          )}
          {onEditSubheading && (
            <button
              type="button"
              onClick={onEditSubheading}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <Type className="w-3.5 h-3.5 text-muted-foreground" />
              Edit Subheading
            </button>
          )}
          {onResetSubheading && (
            <button
              type="button"
              onClick={onResetSubheading}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
              Reset Subheading
            </button>
          )}
          {onEditManually && (
            <button
              type="button"
              onClick={onEditManually}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <EditIcon className="w-3.5 h-3.5 text-muted-foreground" />
              {editLabel}
            </button>
          )}
          {onSeedWithAI && (
            <button
              type="button"
              onClick={onSeedWithAI}
              disabled={isSeedingWithAI}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSeedingWithAI ? (
                <Loader2 className="w-3.5 h-3.5 text-muted-foreground animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
              )}
              {isSeedingWithAI ? "Seeding…" : "Seed with AI"}
            </button>
          )}
          {onPasteFromClaude && (
            <button
              type="button"
              onClick={onPasteFromClaude}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <Clipboard className="w-3.5 h-3.5 text-muted-foreground" />
              Paste from Claude
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
