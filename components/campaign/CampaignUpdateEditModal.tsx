"use client";

import React, { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { CampaignUpdate } from "@/interfaces/campaign";

interface CampaignUpdateEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: { display_name: string; content: string }) => Promise<void>;
  update?: CampaignUpdate | null;
}

// Preset display name options
const DISPLAY_NAME_OPTIONS = [
  "Team dLogos",
  "Campaign Organizer",
  "The Family",
];

export function CampaignUpdateEditModal({
  isOpen,
  onClose,
  onSave,
  update,
}: CampaignUpdateEditModalProps) {
  const [displayName, setDisplayName] = useState("Team dLogos");
  const [content, setContent] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = !!update;

  // Reset form when modal opens/closes or update changes
  useEffect(() => {
    if (isOpen) {
      if (update) {
        setDisplayName(update.display_name);
        setContent(update.content);
      } else {
        setDisplayName("Team dLogos");
        setContent("");
      }
      setError(null);
    }
  }, [isOpen, update]);

  const handleSave = async () => {
    if (!content.trim()) {
      setError("Content is required");
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      await onSave({
        display_name: displayName.trim() || "Team dLogos",
        content: content.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save update");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-author text-xl font-bold text-gray-900 dark:text-white">
            {isEditing ? "Edit Update" : "Add Update"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Display Name */}
          <div className="space-y-2">
            <Label htmlFor="displayName" className="text-sm font-medium">
              Display Name
            </Label>
            <div className="flex flex-wrap gap-2 mb-2">
              {DISPLAY_NAME_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDisplayName(option)}
                  className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
                    displayName === option
                      ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300"
                      : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Or enter custom name..."
              className="w-full"
            />
          </div>

          {/* Content */}
          <div className="space-y-2">
            <Label htmlFor="content" className="text-sm font-medium">
              Update Content
            </Label>
            <Textarea
              id="content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your update here..."
              className="min-h-[200px] resize-y"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {content.length} / 10,000 characters
            </p>
          </div>

          {/* Error message */}
          {error && (
            <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving || !content.trim()}
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Saving...
              </>
            ) : isEditing ? (
              "Save Changes"
            ) : (
              "Post Update"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default CampaignUpdateEditModal;
