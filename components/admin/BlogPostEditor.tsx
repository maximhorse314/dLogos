"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { BlogPost, BlogCategory, BlogTag } from "@/interfaces/blog";
import { useBlogCategories } from "@/hooks/useBlogCategories";
import { useBlogTags } from "@/hooks/useBlogTags";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  ArrowLeft,
  Save,
  Send,
  Archive,
  Trash2,
  ChevronDown,
  ChevronUp,
  Upload,
  ExternalLink,
  Copy,
  Eye,
  Code,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
} from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { getFEAccessToken } from "@/utils/auth";
import {
  validateBlogHtml,
  type ValidationIssue,
  BLOG_AUTHORING_PROMPT,
  ALLOWED_CLASSES,
} from "@/lib/blog/htmlAllowlist";
import BlogPostContent from "@/components/blog/BlogPostContent";
import { SLUG_REGEX } from "@/schemas/blog";

interface BlogPostEditorProps {
  postId?: string;
  onSave: () => void;
  onCancel: () => void;
}

export function BlogPostEditor({ postId, onSave, onCancel }: BlogPostEditorProps) {
  const { categories } = useBlogCategories();
  const { tags: allTags } = useBlogTags();

  // Form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string>("none");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [authorName, setAuthorName] = useState("dLogos Team");
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [showSeo, setShowSeo] = useState(false);

  // State
  const [existingPost, setExistingPost] = useState<BlogPost | null>(null);
  const [isLoadingPost, setIsLoadingPost] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Editor has two modes: edit raw HTML, or live preview against blog-prose.
  // Editorial posts always live as raw HTML validated against the strict
  // allowlist (lib/blog/htmlAllowlist). No rich-text path.
  const [viewMode, setViewMode] = useState<"html" | "preview">("html");
  const [htmlSource, setHtmlSource] = useState("");
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [showAuthoringPrompt, setShowAuthoringPrompt] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);

  // Live-validate the HTML source as the admin types
  useEffect(() => {
    if (!htmlSource.trim()) {
      setValidationIssues([]);
      return;
    }
    const result = validateBlogHtml(htmlSource);
    setValidationIssues(result.issues);
  }, [htmlSource]);

  // Fetch existing post if editing. Editorial posts are stored as raw
  // content_html; legacy markdown posts surface their rendered HTML in the
  // same source pane (admin can hand-edit the HTML directly).
  useEffect(() => {
    if (!postId) return;

    const fetchPost = async () => {
      setIsLoadingPost(true);
      try {
        const res = await fetch(`/api/v2/blog/posts/${postId}`);
        if (!res.ok) throw new Error("Failed to fetch post");
        const json = await res.json();
        const post: BlogPost = json.data?.post;
        if (!post) throw new Error("Post not found");

        setExistingPost(post);
        setTitle(post.title || "");
        setDescription(post.description || "");
        setCategoryId(post.category_id || "none");
        setSelectedTagIds(post.tags?.map((t) => t.id) || []);
        setCoverImageUrl(post.cover_image_url || "");
        setAuthorName(post.author_name || "dLogos Team");
        setMetaTitle(post.meta_title || "");
        setMetaDescription(post.meta_description || "");
        setSlug(post.slug || "");
        setHtmlSource(post.content_html || post.content_md || "");
      } catch (error: any) {
        console.error("Error fetching post:", error);
        toast({
          title: "Error",
          description: error.message || "Failed to load post",
          variant: "destructive",
        });
      } finally {
        setIsLoadingPost(false);
      }
    };

    fetchPost();
  }, [postId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = useCallback(
    async (status: "draft" | "published" | "archived") => {
      if (!title.trim()) {
        toast({
          title: "Title required",
          description: "Please enter a title for the post.",
          variant: "destructive",
        });
        return;
      }

      // Slug rename (existing posts only). Block on empty/malformed format
      // up front; uniqueness is enforced server-side (409 surfaced below).
      const trimmedSlug = slug.trim();
      const slugChanged = !!existingPost && trimmedSlug !== existingPost.slug;
      if (slugChanged && (!trimmedSlug || !SLUG_REGEX.test(trimmedSlug))) {
        toast({
          title: "Invalid URL slug",
          description:
            "Slug must be lowercase kebab-case — letters, numbers, and single hyphens between segments (e.g. my-post-title).",
          variant: "destructive",
        });
        return;
      }

      // Pre-flight validation. Server validates too — this just gives a
      // faster, in-place error before the network round-trip.
      const result = validateBlogHtml(htmlSource);
      if (!result.ok) {
        setValidationIssues(result.issues);
        toast({
          title: "HTML not allowed",
          description: `Fix ${result.issues.length} issue${
            result.issues.length === 1 ? "" : "s"
          } before saving — see the validation panel below the editor.`,
          variant: "destructive",
        });
        return;
      }

      setIsSaving(true);
      try {
        const token = await getFEAccessToken();
        const body: Record<string, any> = {
          title: title.trim(),
          description: description.trim() || null,
          cover_image_url: coverImageUrl.trim() || null,
          category_id: categoryId === "none" ? null : categoryId,
          tag_ids: selectedTagIds,
          status,
          author_name: authorName.trim() || "dLogos Team",
          meta_title: metaTitle.trim() || null,
          meta_description: metaDescription.trim() || null,
          created_by: "admin" as const,
          content_html: htmlSource,
          content_md: null,
        };

        // Only send slug on a real rename of an existing post; the create
        // path auto-generates the slug from the title.
        if (slugChanged) {
          body.slug = trimmedSlug;
        }

        const url = existingPost
          ? `/api/v2/blog/posts/${existingPost.id}`
          : "/api/v2/blog/posts";
        const method = existingPost ? "PUT" : "POST";

        const res = await fetch(url, {
          method,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.message || err.error || "Failed to save post");
        }

        const actionLabel =
          status === "published"
            ? "published"
            : status === "archived"
            ? "archived"
            : "saved as draft";
        toast({
          title: "Post " + actionLabel,
          description: `"${title}" has been ${actionLabel}.`,
        });
        onSave();
      } catch (error: any) {
        console.error("Error saving post:", error);
        toast({
          title: "Error",
          description: error.message || "Failed to save post",
          variant: "destructive",
        });
      } finally {
        setIsSaving(false);
      }
    },
    [
      title,
      description,
      categoryId,
      selectedTagIds,
      coverImageUrl,
      authorName,
      metaTitle,
      metaDescription,
      slug,
      existingPost,
      htmlSource,
      onSave,
    ]
  );

  const handleDelete = useCallback(async () => {
    if (!existingPost) return;
    if (!window.confirm(`Are you sure you want to delete "${existingPost.title}"?`)) {
      return;
    }

    setIsDeleting(true);
    try {
      const token = await getFEAccessToken();
      const res = await fetch(`/api/v2/blog/posts/${existingPost.id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to delete post");
      }

      toast({ title: "Post deleted", description: `"${existingPost.title}" has been deleted.` });
      onSave();
    } catch (error: any) {
      console.error("Error deleting post:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to delete post",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  }, [existingPost, onSave]);

  const handleImageUpload = useCallback(async (file: File) => {
    setIsUploading(true);
    try {
      const token = await getFEAccessToken();
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = reader.result as string;
          // Strip the data:...;base64, prefix
          const base64 = result.split(",")[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const base64 = await base64Promise;
      const res = await fetch("/api/v2/blog/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: file.name,
          data: base64,
          content_type: file.type,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to upload image");
      }

      const json = await res.json();
      return json.data?.url as string;
    } catch (error: any) {
      console.error("Error uploading image:", error);
      toast({
        title: "Upload failed",
        description: error.message || "Failed to upload image",
        variant: "destructive",
      });
      return null;
    } finally {
      setIsUploading(false);
    }
  }, []);

  const handleCoverImageUpload = useCallback(async () => {
    const file = fileInputRef.current?.files?.[0];
    if (!file) return;
    const url = await handleImageUpload(file);
    if (url) {
      setCoverImageUrl(url);
    }
    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [handleImageUpload]);

  // Insert a markup snippet into the HTML source at the caret, replacing
  // any selection, then restore focus + caret position after it.
  const insertAtCursor = useCallback((snippet: string) => {
    const el = htmlTextareaRef.current;
    if (!el) {
      setHtmlSource((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    setHtmlSource((prev) => prev.slice(0, start) + snippet + prev.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  }, []);

  const handleInsertImage = useCallback(async () => {
    const file = inlineImageInputRef.current?.files?.[0];
    if (!file) return;
    const url = await handleImageUpload(file);
    if (url) {
      insertAtCursor(`<img src="${url}" alt="">`);
    }
    if (inlineImageInputRef.current) {
      inlineImageInputRef.current.value = "";
    }
  }, [handleImageUpload, insertAtCursor]);

  const toggleTag = useCallback((tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  }, []);

  if (isLoadingPost) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={onCancel} className="gap-2">
          <ArrowLeft className="w-4 h-4" />
          Back to posts
        </Button>
        <div className="flex items-center gap-2">
          {existingPost?.slug && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 text-muted-foreground"
              onClick={() => window.open(`/blog/${existingPost.slug}`, "_blank")}
            >
              <ExternalLink className="w-4 h-4" />
              View {existingPost.status === "published" ? "Post" : "Draft"}
            </Button>
          )}
          {existingPost?.status === "published" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSave("draft")}
              disabled={isSaving}
              className="gap-1"
            >
              Unpublish
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleSave("draft")}
            disabled={isSaving}
            className="gap-1"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Draft
          </Button>
          <Button
            size="sm"
            onClick={() => handleSave("published")}
            disabled={isSaving}
            className="gap-1"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            Publish
          </Button>
        </div>
      </div>

      {/* Title */}
      <div>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Post title..."
          className="text-2xl font-bold border-0 border-b rounded-none px-0 h-auto py-2 focus-visible:ring-0 focus-visible:border-gray-400 dark:focus-visible:border-gray-500"
        />
      </div>

      {/* Authoring prompt — collapsible panel that gives admins a
          copy-pasteable LLM prompt to generate Blog-1-style HTML. */}
      <div className="rounded-lg border bg-gray-50 dark:bg-gray-900/40">
        <button
          type="button"
          onClick={() => setShowAuthoringPrompt(!showAuthoringPrompt)}
          className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium"
        >
          <span className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-dld-violet" />
            AI authoring prompt
            <span className="text-xs font-normal text-gray-500">
              — copy into Claude or ChatGPT to generate a new post in this format
            </span>
          </span>
          {showAuthoringPrompt ? (
            <ChevronUp className="w-4 h-4 text-gray-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gray-500" />
          )}
        </button>
        {showAuthoringPrompt && (
          <div className="border-t px-4 py-3 space-y-3">
            <p className="text-xs text-gray-600 dark:text-gray-400">
              The prompt below tells an LLM exactly which tags + classes are allowed
              and the structure to follow. Paste it, then ask for your topic. Anything
              the LLM returns that strays from the allowlist will be rejected on save —
              you&apos;ll see clear errors below the editor.
            </p>
            <Textarea
              readOnly
              value={BLOG_AUTHORING_PROMPT}
              className="text-xs font-mono h-48 bg-white dark:bg-gray-900"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(BLOG_AUTHORING_PROMPT);
                  setPromptCopied(true);
                  setTimeout(() => setPromptCopied(false), 2000);
                } catch {
                  toast({
                    title: "Copy failed",
                    description: "Select the text and copy manually.",
                    variant: "destructive",
                  });
                }
              }}
            >
              {promptCopied ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy prompt
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* View-mode switcher: HTML Source · Preview.
          Editorial posts are authored as raw HTML against the dLogos
          allowlist (lib/blog/htmlAllowlist). The Preview pane renders the
          same HTML through BlogPostContent inside `.blog-prose` so it
          looks identical to /blog/[slug]. */}
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-lg border bg-gray-50 dark:bg-gray-900/40 p-0.5">
          <ModeButton
            active={viewMode === "html"}
            onClick={() => setViewMode("html")}
            icon={<Code className="w-3.5 h-3.5" />}
          >
            HTML Source
          </ModeButton>
          <ModeButton
            active={viewMode === "preview"}
            onClick={() => setViewMode("preview")}
            icon={<Eye className="w-3.5 h-3.5" />}
          >
            Preview
          </ModeButton>
        </div>
        {viewMode === "html" && (
          <>
            <input
              ref={inlineImageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleInsertImage}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inlineImageInputRef.current?.click()}
              disabled={isUploading}
              className="gap-1.5"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              Insert Image
            </Button>
          </>
        )}
        <span className="text-xs text-gray-500">
          Validated against the dLogos editorial allowlist on save.
        </span>
      </div>

      {/* Validation panel — shows live as the admin types in HTML mode
          and persists after a failed save attempt. */}
      {validationIssues.length > 0 && (
        <div className="rounded-lg border border-red-500/50 bg-red-500/10 px-4 py-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
            <AlertTriangle className="w-4 h-4" />
            {validationIssues.length} issue
            {validationIssues.length === 1 ? "" : "s"} in your HTML
          </div>
          <ul className="text-xs text-red-700 dark:text-red-300 space-y-1 list-disc list-inside">
            {validationIssues.slice(0, 10).map((issue, i) => (
              <li key={i}>{issue.message}</li>
            ))}
            {validationIssues.length > 10 && (
              <li className="opacity-70">
                …and {validationIssues.length - 10} more
              </li>
            )}
          </ul>
          <div className="text-[11px] text-red-700/80 dark:text-red-300/80">
            Allowed classes: {Array.from(ALLOWED_CLASSES).sort().join(", ")}.
          </div>
        </div>
      )}

      {validationIssues.length === 0 && htmlSource.trim() && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          HTML conforms to the editorial allowlist.
        </div>
      )}

      {/* HTML Source editor */}
      {viewMode === "html" && (
        <Textarea
          ref={htmlTextareaRef}
          value={htmlSource}
          onChange={(e) => setHtmlSource(e.target.value)}
          placeholder='<div class="bluf"><span class="bluf-label">In one paragraph</span>...</div>'
          className="font-mono text-sm min-h-[500px] leading-relaxed"
        />
      )}

      {/* WYSIWYG preview — same .blog-prose styles as /blog/[slug] */}
      {viewMode === "preview" && (
        <div className="rounded-lg border bg-dld-surface text-dld-text">
          <div className="px-6 py-8 max-w-[680px] mx-auto">
            <BlogPostContent html={htmlSource.trim() || "<p>Nothing to preview yet.</p>"} />
          </div>
        </div>
      )}

      {/* Metadata Section */}
      <div className="space-y-4 border rounded-lg p-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
          Post Settings
        </h3>

        {/* Description */}
        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief description of the post..."
            rows={3}
          />
        </div>

        {/* Category */}
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger>
              <SelectValue placeholder="Select a category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Tags */}
        <div className="space-y-1.5">
          <Label>Tags</Label>
          {allTags.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No tags available. Create some in the category/tag manager.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {allTags.map((tag) => {
                const isSelected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-transparent text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cover Image */}
        <div className="space-y-1.5">
          <Label htmlFor="coverImage">Cover Image</Label>
          <div className="flex items-center gap-2">
            <Input
              id="coverImage"
              value={coverImageUrl}
              onChange={(e) => setCoverImageUrl(e.target.value)}
              placeholder="https://example.com/image.jpg"
              className="flex-1"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleCoverImageUpload}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="gap-1 shrink-0"
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              Upload
            </Button>
          </div>
          {coverImageUrl && (
            <div className="mt-2 relative w-full max-w-xs">
              <img
                src={coverImageUrl}
                alt="Cover preview"
                className="rounded-md border max-h-40 object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          )}
        </div>

        {/* Author */}
        <div className="space-y-1.5">
          <Label htmlFor="author">Author Name</Label>
          <Input
            id="author"
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value)}
            placeholder="Author name"
          />
        </div>

        {/* SEO Section (Collapsible) */}
        <div className="border-t pt-4">
          <button
            type="button"
            onClick={() => setShowSeo(!showSeo)}
            className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors"
          >
            {showSeo ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            SEO Settings
          </button>
          {showSeo && (
            <div className="mt-3 space-y-3">
              {/* URL Slug — editable only for existing posts. New posts get
                  an auto-generated slug from the title on first save. */}
              {existingPost && (
                <div className="space-y-1.5">
                  <Label htmlFor="slug">URL Slug</Label>
                  <Input
                    id="slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="my-post-title"
                    className="font-mono text-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    Post URL: <span className="font-mono">/blog/{slug.trim() || existingPost.slug}</span>
                  </p>
                  {slug.trim().length > 0 && !SLUG_REGEX.test(slug.trim()) && (
                    <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Must be lowercase kebab-case — letters, numbers, and single
                      hyphens between segments.
                    </p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Changing the slug changes the post&apos;s URL and breaks existing
                    links to it. Must be unique across all posts.
                  </p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="metaTitle">Meta Title</Label>
                <Input
                  id="metaTitle"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  placeholder="Custom title for search engines..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="metaDescription">Meta Description</Label>
                <Textarea
                  id="metaDescription"
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  placeholder="Custom description for search engines..."
                  rows={2}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom actions */}
      <div className="flex items-center justify-between border-t pt-4">
        <div>
          {existingPost && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDelete}
              disabled={isDeleting}
              className="gap-1 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
            >
              {isDeleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              Delete Post
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {existingPost?.status === "published" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSave("archived")}
              disabled={isSaving}
              className="gap-1"
            >
              <Archive className="w-4 h-4" />
              Archive
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleSave("draft")}
            disabled={isSaving}
            className="gap-1"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save Draft
          </Button>
          <Button
            size="sm"
            onClick={() => handleSave("published")}
            disabled={isSaving}
            className="gap-1"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            Publish
          </Button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Sub-components
// ============================================================================

function ModeButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
        active
          ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm"
          : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}
