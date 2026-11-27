"use client";

import React, { useState } from "react";
import { useBlogTags } from "@/hooks/useBlogTags";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Tag, X } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { getFEAccessToken } from "@/utils/auth";

export function BlogTagManager() {
  const { tags, isLoading, mutate } = useBlogTags();
  const [newName, setNewName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;

    setIsCreating(true);
    try {
      const token = await getFEAccessToken();
      const res = await fetch("/api/v2/blog/tags", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to create tag");
      }

      setNewName("");
      mutate();
      toast({ title: "Tag created", description: `"${name}" has been added.` });
    } catch (error: any) {
      console.error("Error creating tag:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to create tag",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete tag "${name}"?`)) return;

    setDeletingId(id);
    try {
      const token = await getFEAccessToken();
      const res = await fetch(`/api/v2/blog/tags?id=${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to delete tag");
      }

      mutate();
      toast({ title: "Tag deleted", description: `"${name}" has been removed.` });
    } catch (error: any) {
      console.error("Error deleting tag:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to delete tag",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Tag className="w-4 h-4 text-muted-foreground" />
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
          Tags
        </h4>
      </div>

      {/* Add form */}
      <div className="flex items-center gap-2">
        <Input
          placeholder="New tag name..."
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleCreate();
          }}
          className="h-8 text-sm"
        />
        <Button
          size="sm"
          onClick={handleCreate}
          disabled={!newName.trim() || isCreating}
          className="h-8 gap-1"
        >
          {isCreating ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Plus className="w-3 h-3" />
          )}
          Add
        </Button>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-3 h-3 animate-spin" />
          Loading...
        </div>
      ) : tags.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tags yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Badge key={tag.id} variant="outline" className="text-xs flex items-center gap-1 pr-1">
              {tag.name}
              <button
                onClick={() => handleDelete(tag.id, tag.name)}
                disabled={deletingId === tag.id}
                className="ml-0.5 rounded-full p-0.5 hover:bg-destructive/20 hover:text-destructive transition-colors disabled:opacity-50"
              >
                {deletingId === tag.id ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <X className="w-3 h-3" />
                )}
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
