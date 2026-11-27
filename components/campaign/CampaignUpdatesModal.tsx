"use client";

import React, { useState } from "react";
import { X, Pencil, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CampaignUpdate } from "@/interfaces/campaign";

interface CampaignUpdatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  updates: CampaignUpdate[];
  isAdmin?: boolean;
  onEdit?: (update: CampaignUpdate) => void;
  onDelete?: (update: CampaignUpdate) => void;
}

// Format date helper
function formatUpdateDate(timestamp: string): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

  if (diffInDays === 0) return "Today";
  if (diffInDays === 1) return "Yesterday";
  if (diffInDays < 7) return `${diffInDays} days ago`;

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

// Update card for modal
function ModalUpdateCard({
  update,
  isAdmin,
  onEdit,
  onDelete,
}: {
  update: CampaignUpdate;
  isAdmin?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const initial = update.display_name.charAt(0).toUpperCase();
  const shouldTruncate = !isExpanded && update.content.length > 200;
  const displayContent = shouldTruncate
    ? update.content.slice(0, 200) + "..."
    : update.content;

  return (
    <div className="py-4 border-b border-gray-100 dark:border-gray-800 last:border-0">
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        {/* Avatar */}
        <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center flex-shrink-0">
          <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">
            {initial}
          </span>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="font-author font-semibold text-gray-900 dark:text-white">
            {formatUpdateDate(update.created_at)}
          </p>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400">
            {update.display_name} · Organizer
          </p>
        </div>

        {/* Admin actions */}
        {isAdmin && (
          <div className="flex gap-1">
            <button
              onClick={onEdit}
              className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
              title="Edit update"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              onClick={onDelete}
              className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
              title="Delete update"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="font-dm-sans text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
        {displayContent}
      </div>

      {/* Read more toggle */}
      {shouldTruncate && (
        <button
          onClick={() => setIsExpanded(true)}
          className="mt-2 font-dm-sans text-sm font-medium text-gray-900 dark:text-white underline hover:no-underline"
        >
          Read more
        </button>
      )}
      {isExpanded && update.content.length > 200 && (
        <button
          onClick={() => setIsExpanded(false)}
          className="mt-2 font-dm-sans text-sm font-medium text-gray-900 dark:text-white underline hover:no-underline"
        >
          Show less
        </button>
      )}
    </div>
  );
}

export function CampaignUpdatesModal({
  isOpen,
  onClose,
  updates,
  isAdmin = false,
  onEdit,
  onDelete,
}: CampaignUpdatesModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl max-h-[80vh] overflow-hidden flex flex-col p-0">
        <DialogHeader className="px-6 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <DialogTitle className="font-author text-xl font-bold text-gray-900 dark:text-white">
              Updates
            </DialogTitle>
            <span className="px-2.5 py-0.5 text-sm font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 rounded-md">
              {updates.length}
            </span>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6">
          {updates.map((update) => (
            <ModalUpdateCard
              key={update.id}
              update={update}
              isAdmin={isAdmin}
              onEdit={() => {
                onEdit?.(update);
                onClose();
              }}
              onDelete={() => {
                onDelete?.(update);
              }}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default CampaignUpdatesModal;
