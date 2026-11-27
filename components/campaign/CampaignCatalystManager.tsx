"use client";

import React, { useState, useEffect } from "react";
import { X, Plus, Trash2, ArrowUp, ArrowDown, Loader2, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import type { CampaignCatalyst } from "@/interfaces/campaign";

import Image from "next/image";
interface CampaignCatalystManagerProps {
  isOpen: boolean;
  onClose: () => void;
  campaignSlug: string;
  catalysts: CampaignCatalyst[];
  editingCatalyst: CampaignCatalyst | null;
  onCreate: (data: {
    name: string;
    image_url?: string;
    social_url?: string;
    descriptor?: string;
    display_order?: number;
  }) => Promise<CampaignCatalyst>;
  onUpdate: (data: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    descriptor?: string | null;
    display_order?: number;
  }) => Promise<CampaignCatalyst>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (catalysts: { id: string; display_order: number }[]) => Promise<void>;
}

export function CampaignCatalystManager({
  isOpen,
  onClose,
  campaignSlug,
  catalysts,
  editingCatalyst,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
}: CampaignCatalystManagerProps) {
  // Form state
  const [name, setName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [descriptor, setDescriptor] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  // Mode: "list" for viewing/managing, "form" for add/edit
  const [mode, setMode] = useState<"list" | "form">("list");

  // Populate form when editing
  useEffect(() => {
    if (editingCatalyst) {
      setName(editingCatalyst.name);
      setImageUrl(editingCatalyst.image_url || "");
      setSocialUrl(editingCatalyst.social_url || "");
      setDescriptor(editingCatalyst.descriptor || "");
      setMode("form");
    } else {
      resetForm();
      setMode("list");
    }
  }, [editingCatalyst, isOpen]);

  const resetForm = () => {
    setName("");
    setImageUrl("");
    setSocialUrl("");
    setDescriptor("");
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast({
        title: "Error",
        description: "Name is required.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingCatalyst) {
        // Update
        await onUpdate({
          id: editingCatalyst.id,
          name: name.trim(),
          image_url: imageUrl.trim() || null,
          social_url: socialUrl.trim() || null,
          descriptor: descriptor.trim() || null,
        });
        toast({
          title: "Success",
          description: "Catalyst updated successfully.",
        });
      } else {
        // Create
        const nextOrder = catalysts.length > 0
          ? Math.max(...catalysts.map((c) => c.display_order)) + 1
          : 0;

        await onCreate({
          name: name.trim(),
          image_url: imageUrl.trim() || undefined,
          social_url: socialUrl.trim() || undefined,
          descriptor: descriptor.trim() || undefined,
          display_order: nextOrder,
        });
        toast({
          title: "Success",
          description: "Catalyst added successfully.",
        });
      }

      resetForm();
      setMode("list");
    } catch (error) {
      console.error("Error saving catalyst:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save catalyst.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this catalyst?")) return;

    setDeletingId(id);
    try {
      await onDelete(id);
      toast({
        title: "Success",
        description: "Catalyst deleted.",
      });
    } catch (error) {
      console.error("Error deleting catalyst:", error);
      toast({
        title: "Error",
        description: "Failed to delete catalyst.",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index === 0 || reordering) return;

    setReordering(true);
    try {
      const newCatalysts = [...catalysts];
      const temp = newCatalysts[index];
      newCatalysts[index] = newCatalysts[index - 1];
      newCatalysts[index - 1] = temp;

      await onReorder(
        newCatalysts.map((c, i) => ({ id: c.id, display_order: i }))
      );
    } catch (error) {
      console.error("Error reordering:", error);
      toast({
        title: "Error",
        description: "Failed to reorder catalysts.",
        variant: "destructive",
      });
    } finally {
      setReordering(false);
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index === catalysts.length - 1 || reordering) return;

    setReordering(true);
    try {
      const newCatalysts = [...catalysts];
      const temp = newCatalysts[index];
      newCatalysts[index] = newCatalysts[index + 1];
      newCatalysts[index + 1] = temp;

      await onReorder(
        newCatalysts.map((c, i) => ({ id: c.id, display_order: i }))
      );
    } catch (error) {
      console.error("Error reordering:", error);
      toast({
        title: "Error",
        description: "Failed to reorder catalysts.",
        variant: "destructive",
      });
    } finally {
      setReordering(false);
    }
  };

  const handleStartEdit = (catalyst: CampaignCatalyst) => {
    setName(catalyst.name);
    setImageUrl(catalyst.image_url || "");
    setSocialUrl(catalyst.social_url || "");
    setDescriptor(catalyst.descriptor || "");
    setMode("form");
  };

  const handleClose = () => {
    if (!isSubmitting) {
      resetForm();
      setMode("list");
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-lg mx-4 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">
            {mode === "form"
              ? editingCatalyst
                ? "Edit Catalyst"
                : "Add Catalyst"
              : "Manage Key Catalysts"}
          </h2>
          <button
            onClick={handleClose}
            disabled={isSubmitting}
            className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {mode === "form" ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="catalyst-name">Name *</Label>
                <Input
                  id="catalyst-name"
                  type="text"
                  placeholder="Full name or organization"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="catalyst-descriptor">Descriptor (optional)</Label>
                <Input
                  id="catalyst-descriptor"
                  type="text"
                  placeholder="e.g., Journalist, Immigration attorney"
                  value={descriptor}
                  onChange={(e) => setDescriptor(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="catalyst-image">Image URL (optional)</Label>
                <Input
                  id="catalyst-image"
                  type="url"
                  placeholder="https://example.com/photo.jpg"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="catalyst-social">Social URL (optional)</Label>
                <Input
                  id="catalyst-social"
                  type="url"
                  placeholder="https://twitter.com/username"
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    resetForm();
                    setMode("list");
                  }}
                  disabled={isSubmitting}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || !name.trim()}
                  className="flex-1 bg-teal-600 hover:bg-teal-700 text-white"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-2" />
                      {editingCatalyst ? "Update" : "Add"}
                    </>
                  )}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Add button */}
              <Button
                onClick={() => {
                  resetForm();
                  setMode("form");
                }}
                variant="outline"
                className="w-full gap-2"
              >
                <Plus className="w-4 h-4" />
                Add New Catalyst
              </Button>

              {/* Catalysts list */}
              {catalysts.length === 0 ? (
                <p className="text-center text-gray-500 dark:text-gray-400 py-8">
                  No catalysts yet. Add your first one above.
                </p>
              ) : (
                <div className="space-y-2">
                  {catalysts.map((catalyst, index) => (
                    <div
                      key={catalyst.id}
                      className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg group"
                    >
                      {/* Avatar */}
                      <div className="w-10 h-10 rounded-full bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center overflow-hidden flex-shrink-0">
                        {catalyst.image_url ? (
                          <Image
                            src={catalyst.image_url}
                            alt={catalyst.name}
                            width={40}
                            height={40}
                            sizes="40px"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-sm font-bold text-teal-600 dark:text-teal-400">
                            {catalyst.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 dark:text-white truncate">
                          {catalyst.name}
                        </p>
                        {catalyst.descriptor && (
                          <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                            {catalyst.descriptor}
                          </p>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleMoveUp(index)}
                          disabled={index === 0 || reordering}
                          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Move up"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleMoveDown(index)}
                          disabled={index === catalysts.length - 1 || reordering}
                          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Move down"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleStartEdit(catalyst)}
                          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(catalyst.id)}
                          disabled={deletingId === catalyst.id}
                          className="p-1.5 text-gray-400 hover:text-red-500 disabled:opacity-50"
                          title="Delete"
                        >
                          {deletingId === catalyst.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CampaignCatalystManager;
