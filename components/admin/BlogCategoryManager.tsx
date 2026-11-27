"use client";

import React, { useState } from "react";
import { useBlogCategories } from "@/hooks/useBlogCategories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Folder, X } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { getFEAccessToken } from "@/utils/auth";

export function BlogCategoryManager() {
  const { categories, isLoading, mutate } = useBlogCategories();
  const [newName, setNewName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;

    setIsCreating(true);
    try {
      const token = await getFEAccessToken();
      const res = await fetch("/api/v2/blog/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to create category");
      }

      setNewName("");
      mutate();
      toast({ title: "Category created", description: `"${name}" has been added.` });
    } catch (error: any) {
      console.error("Error creating category:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to create category",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete category "${name}"?`)) return;

    setDeletingId(id);
    try {
      const token = await getFEAccessToken();
      const res = await fetch(`/api/v2/blog/categories?id=${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to delete category");
      }

      mutate();
      toast({ title: "Category deleted", description: `"${name}" has been removed.` });
    } catch (error: any) {
      console.error("Error deleting category:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to delete category",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Folder className="w-4 h-4 text-muted-foreground" />
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
          Categories
        </h4>
      </div>

      {/* Add form */}
      <div className="flex items-center gap-2">
        <Input
          placeholder="New category name..."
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
      ) : categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">No categories yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <Badge key={cat.id} variant="secondary" className="text-xs flex items-center gap-1 pr-1">
              {cat.name}
              <button
                onClick={() => handleDelete(cat.id, cat.name)}
                disabled={deletingId === cat.id}
                className="ml-0.5 rounded-full p-0.5 hover:bg-destructive/20 hover:text-destructive transition-colors disabled:opacity-50"
              >
                {deletingId === cat.id ? (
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
