"use client";

import React, { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCampaignUpdates } from "@/hooks/useCampaignUpdates";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { CampaignUpdatesModal } from "./CampaignUpdatesModal";
import { CampaignUpdateEditModal } from "./CampaignUpdateEditModal";
import type { CampaignUpdate } from "@/interfaces/campaign";

interface CampaignUpdatesSectionProps {
  campaignSlug: string;
  className?: string;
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

// Update card component
interface UpdateCardProps {
  update: CampaignUpdate;
  isExpanded?: boolean;
  onToggle?: () => void;
  isAdmin?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  showFullContent?: boolean;
}

function UpdateCard({
  update,
  isExpanded = false,
  onToggle,
  isAdmin,
  onEdit,
  onDelete,
  showFullContent = false,
}: UpdateCardProps) {
  const initial = update.display_name.charAt(0).toUpperCase();
  const contentLines = update.content.split("\n");
  const shouldTruncate = !showFullContent && !isExpanded && update.content.length > 300;
  const displayContent = shouldTruncate
    ? update.content.slice(0, 300) + "..."
    : update.content;

  return (
    <div className="py-4">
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
      {shouldTruncate && onToggle && (
        <button
          onClick={onToggle}
          className="mt-2 font-dm-sans text-sm font-medium text-gray-900 dark:text-white underline hover:no-underline"
        >
          Read more
        </button>
      )}
      {isExpanded && !showFullContent && onToggle && (
        <button
          onClick={onToggle}
          className="mt-2 font-dm-sans text-sm font-medium text-gray-900 dark:text-white underline hover:no-underline"
        >
          Show less
        </button>
      )}
    </div>
  );
}

export function CampaignUpdatesSection({
  campaignSlug,
  className = "",
}: CampaignUpdatesSectionProps) {
  const { isAdmin, isLoaded: isAuthLoaded } = useIsAdmin();
  const { updates, isLoading, createUpdate, updateUpdate, deleteUpdate } =
    useCampaignUpdates(campaignSlug);

  const [isExpanded, setIsExpanded] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUpdate, setEditingUpdate] = useState<CampaignUpdate | null>(null);

  // Handlers
  const handleAddUpdate = () => {
    setEditingUpdate(null);
    setIsEditModalOpen(true);
  };

  const handleEditUpdate = (update: CampaignUpdate) => {
    setEditingUpdate(update);
    setIsEditModalOpen(true);
  };

  const handleDeleteUpdate = async (update: CampaignUpdate) => {
    if (!confirm("Are you sure you want to delete this update?")) return;
    try {
      await deleteUpdate(update.id);
    } catch (error) {
      console.error("Failed to delete update:", error);
    }
  };

  const handleSaveUpdate = async (data: { display_name: string; content: string }) => {
    try {
      if (editingUpdate) {
        await updateUpdate({ id: editingUpdate.id, ...data });
      } else {
        await createUpdate(data);
      }
      setIsEditModalOpen(false);
      setEditingUpdate(null);
    } catch (error) {
      console.error("Failed to save update:", error);
      throw error;
    }
  };

  // Don't render if no updates and not admin (wait for auth to load first)
  if (!isLoading && isAuthLoaded && updates.length === 0 && !isAdmin) {
    return null;
  }

  const latestUpdate = updates[0];
  const otherUpdatesCount = Math.max(0, updates.length - 1);

  return (
    <section className={`space-y-4 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="font-author text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">
            Updates
          </h2>
          {updates.length > 0 && (
            <span className="px-2.5 py-0.5 text-sm font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 rounded-md">
              {updates.length}
            </span>
          )}
        </div>
        {isAdmin && (
          <Button
            onClick={handleAddUpdate}
            variant="outline"
            size="sm"
            className="gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Update
          </Button>
        )}
      </div>

      {/* Loading state */}
      {(isLoading || !isAuthLoaded) && (
        <div className="py-8 flex items-center justify-center">
          <div className="flex items-center space-x-2">
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-150" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-300" />
          </div>
        </div>
      )}

      {/* Empty state for admin */}
      {!isLoading && isAuthLoaded && updates.length === 0 && isAdmin && (
        <div className="py-8 text-center border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
          <p className="text-gray-500 dark:text-gray-400 mb-3">
            No updates yet. Add your first update to keep supporters informed.
          </p>
          <Button onClick={handleAddUpdate} variant="outline" size="sm">
            <Plus className="w-4 h-4 mr-2" />
            Add First Update
          </Button>
        </div>
      )}

      {/* Latest update */}
      {latestUpdate && (
        <div className="border-t border-gray-100 dark:border-gray-800">
          <UpdateCard
            update={latestUpdate}
            isExpanded={isExpanded}
            onToggle={() => setIsExpanded(!isExpanded)}
            isAdmin={isAdmin}
            onEdit={() => handleEditUpdate(latestUpdate)}
            onDelete={() => handleDeleteUpdate(latestUpdate)}
          />
        </div>
      )}

      {/* See more button */}
      {otherUpdatesCount > 0 && (
        <Button
          onClick={() => setIsModalOpen(true)}
          variant="outline"
          className="rounded-full"
        >
          See {otherUpdatesCount} more
        </Button>
      )}

      {/* Updates modal */}
      <CampaignUpdatesModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        updates={updates}
        isAdmin={isAdmin}
        onEdit={handleEditUpdate}
        onDelete={handleDeleteUpdate}
      />

      {/* Edit modal */}
      <CampaignUpdateEditModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingUpdate(null);
        }}
        onSave={handleSaveUpdate}
        update={editingUpdate}
      />
    </section>
  );
}

export default CampaignUpdatesSection;
