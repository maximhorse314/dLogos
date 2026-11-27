"use client";

import Image from "next/image";
import React, { useState, useEffect } from "react";
import { X, Plus, Trash2, ArrowUp, ArrowDown, Loader2, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import type { NominationCatalyst, SocialLink } from "@/hooks/useNominationCatalysts";

interface NominationCatalystManagerProps {
  isOpen: boolean;
  onClose: () => void;
  catalysts: NominationCatalyst[];
  editingCatalyst: NominationCatalyst | null;
  onCreate: (data: {
    name: string;
    image_url?: string;
    social_url?: string;
    social_links?: SocialLink[];
    descriptor?: string;
    comment?: string;
    supported?: boolean;
    support_proof_url?: string;
    display_order?: number;
  }) => Promise<NominationCatalyst>;
  onUpdate: (data: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    social_links?: SocialLink[];
    descriptor?: string | null;
    comment?: string | null;
    supported?: boolean;
    support_proof_url?: string | null;
    display_order?: number;
  }) => Promise<NominationCatalyst>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (catalysts: { id: string; display_order: number }[]) => Promise<void>;
}

export function NominationCatalystManager({
  isOpen,
  onClose,
  catalysts,
  editingCatalyst,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
}: NominationCatalystManagerProps) {
  const [name, setName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [descriptor, setDescriptor] = useState("");
  const [comment, setComment] = useState("");
  const [supported, setSupported] = useState(false);
  const [supportProofUrl, setSupportProofUrl] = useState("");
  const [socialLinks, setSocialLinks] = useState<{ platform: string; url: string }[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  const [mode, setMode] = useState<"list" | "form">("list");

  useEffect(() => {
    if (editingCatalyst) {
      setName(editingCatalyst.name);
      setImageUrl(editingCatalyst.image_url || "");
      setSocialUrl(editingCatalyst.social_url || "");
      setDescriptor(editingCatalyst.descriptor || "");
      setComment(editingCatalyst.comment || "");
      setSupported(!!editingCatalyst.supported);
      setSupportProofUrl(editingCatalyst.support_proof_url || "");
      setSocialLinks(
        editingCatalyst.social_links && editingCatalyst.social_links.length > 0
          ? editingCatalyst.social_links.map((l) => ({ platform: l.platform, url: l.url }))
          : []
      );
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
    setComment("");
    setSupported(false);
    setSupportProofUrl("");
    setSocialLinks([]);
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
      const cleanLinks: SocialLink[] = socialLinks
        .map((l) => ({ platform: l.platform as SocialLink["platform"], url: l.url.trim() }))
        .filter((l) => l.url.length > 0);

      if (editingCatalyst) {
        await onUpdate({
          id: editingCatalyst.id,
          name: name.trim(),
          image_url: imageUrl.trim() || null,
          social_url: socialUrl.trim() || null,
          social_links: cleanLinks,
          descriptor: descriptor.trim() || null,
          comment: comment.trim() || null,
          supported,
          support_proof_url: supported ? supportProofUrl.trim() || null : null,
        });
        toast({
          title: "Success",
          description: "Catalyst updated successfully.",
        });
      } else {
        const nextOrder = catalysts.length > 0
          ? Math.max(...catalysts.map((c) => c.display_order)) + 1
          : 0;

        await onCreate({
          name: name.trim(),
          image_url: imageUrl.trim() || undefined,
          social_url: socialUrl.trim() || undefined,
          social_links: cleanLinks,
          descriptor: descriptor.trim() || undefined,
          comment: comment.trim() || undefined,
          supported,
          support_proof_url: supported ? supportProofUrl.trim() || undefined : undefined,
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

  const handleStartEdit = (catalyst: NominationCatalyst) => {
    setName(catalyst.name);
    setImageUrl(catalyst.image_url || "");
    setSocialUrl(catalyst.social_url || "");
    setDescriptor(catalyst.descriptor || "");
    setComment(catalyst.comment || "");
    setSupported(!!catalyst.supported);
    setSupportProofUrl(catalyst.support_proof_url || "");
    setSocialLinks(
      catalyst.social_links && catalyst.social_links.length > 0
        ? catalyst.social_links.map((l) => ({ platform: l.platform, url: l.url }))
        : []
    );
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
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
      />

      <div className="relative w-full max-w-lg mx-4 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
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
                <div className="flex items-center justify-between">
                  <Label htmlFor="catalyst-descriptor">Descriptor (optional)</Label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {descriptor.length}/500
                  </span>
                </div>
                <Textarea
                  id="catalyst-descriptor"
                  placeholder="e.g., Journalist, Immigration attorney — or a longer note on why they matter"
                  value={descriptor}
                  onChange={(e) => setDescriptor(e.target.value)}
                  disabled={isSubmitting}
                  maxLength={500}
                  rows={3}
                />
              </div>

              {/* Why this catalyst (long-form admin context) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="catalyst-comment">Why this catalyst (optional)</Label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {comment.length}/2000
                  </span>
                </div>
                <Textarea
                  id="catalyst-comment"
                  placeholder={`Why ${name.trim() || "this person"} would be a great catalyst...`}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={isSubmitting}
                  maxLength={2000}
                  rows={4}
                />
              </div>

              {/* Social links (multi) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Social links (optional)</Label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {socialLinks.length}/6
                  </span>
                </div>
                <div className="space-y-2">
                  {socialLinks.map((link, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <select
                        value={link.platform}
                        onChange={(e) => {
                          const next = [...socialLinks];
                          next[idx] = { ...next[idx], platform: e.target.value };
                          setSocialLinks(next);
                        }}
                        disabled={isSubmitting}
                        className="rounded-md border border-input bg-transparent px-2 py-2 text-sm"
                      >
                        <option value="x">X (Twitter)</option>
                        <option value="linkedin">LinkedIn</option>
                        <option value="instagram">Instagram</option>
                        <option value="youtube">YouTube</option>
                        <option value="threads">Threads</option>
                        <option value="facebook">Facebook</option>
                        <option value="tiktok">TikTok</option>
                        <option value="github">GitHub</option>
                        <option value="discord">Discord</option>
                        <option value="website">Website</option>
                        <option value="other">Other</option>
                      </select>
                      <Input
                        type="url"
                        placeholder="https://..."
                        value={link.url}
                        onChange={(e) => {
                          const next = [...socialLinks];
                          next[idx] = { ...next[idx], url: e.target.value };
                          setSocialLinks(next);
                        }}
                        disabled={isSubmitting}
                        className="flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => setSocialLinks(socialLinks.filter((_, i) => i !== idx))}
                        disabled={isSubmitting}
                        className="p-2 text-gray-400 hover:text-red-500"
                        aria-label="Remove social link"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSocialLinks([...socialLinks, { platform: "x", url: "" }])}
                    disabled={isSubmitting || socialLinks.length >= 6}
                    className="gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Add another
                  </Button>
                </div>
              </div>

              {/* Supported flag + proof URL */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={supported}
                    onChange={(e) => setSupported(e.target.checked)}
                    disabled={isSubmitting}
                    className="rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span className="text-sm text-gray-900 dark:text-white">
                    This catalyst has helped support the nomination
                  </span>
                </label>
                {supported && (
                  <div className="space-y-2 pl-6">
                    <Label htmlFor="catalyst-proof-url">
                      Link to tweet, post, or article (optional)
                    </Label>
                    <Input
                      id="catalyst-proof-url"
                      type="url"
                      placeholder="https://x.com/.../status/..."
                      value={supportProofUrl}
                      onChange={(e) => setSupportProofUrl(e.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                )}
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
                      <div className="w-10 h-10 rounded-full bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center overflow-hidden flex-shrink-0">
                        {catalyst.image_url ? (
                          <Image
                            src={catalyst.image_url}
                            alt={catalyst.name}
                            width={40}
                            height={40}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-sm font-bold text-teal-600 dark:text-teal-400">
                            {catalyst.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>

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

export default NominationCatalystManager;
