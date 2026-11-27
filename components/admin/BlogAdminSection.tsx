"use client";

import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChevronDown, ChevronUp, Settings } from "lucide-react";
import { BlogPostList } from "./BlogPostList";
import { BlogPostEditor } from "./BlogPostEditor";
import { BlogCategoryManager } from "./BlogCategoryManager";
import { BlogTagManager } from "./BlogTagManager";

type View = "list" | "editor";

export function BlogAdminSection() {
  const [view, setView] = useState<View>("list");
  const [editingPostId, setEditingPostId] = useState<string | undefined>(undefined);
  const [showTaxonomy, setShowTaxonomy] = useState(false);

  const handleNewPost = () => {
    setEditingPostId(undefined);
    setView("editor");
  };

  const handleEditPost = (id: string) => {
    setEditingPostId(id);
    setView("editor");
  };

  const handleBack = () => {
    setEditingPostId(undefined);
    setView("list");
  };

  return (
    <div className="space-y-6">
      {view === "list" ? (
        <>
          <BlogPostList onNewPost={handleNewPost} onEditPost={handleEditPost} />

          {/* Category/Tag Management */}
          <Card>
            <CardHeader className="pb-3">
              <button
                type="button"
                onClick={() => setShowTaxonomy(!showTaxonomy)}
                className="flex items-center justify-between w-full"
              >
                <CardTitle className="text-base flex items-center gap-2">
                  <Settings className="w-4 h-4" />
                  Categories & Tags
                </CardTitle>
                {showTaxonomy ? (
                  <ChevronUp className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                )}
              </button>
            </CardHeader>
            {showTaxonomy && (
              <CardContent className="space-y-6">
                <BlogCategoryManager />
                <div className="border-t" />
                <BlogTagManager />
              </CardContent>
            )}
          </Card>
        </>
      ) : (
        <BlogPostEditor
          postId={editingPostId}
          onSave={handleBack}
          onCancel={handleBack}
        />
      )}
    </div>
  );
}
