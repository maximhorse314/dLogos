"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles, Trash2, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { getFEAccessToken } from "@/utils/auth";
import { MarkdownEditor } from "./MarkdownEditor";

// ============================================================================
// NominationContextEditModal
// Admin-facing modal for editing the hook, "why this matters" copy, and
// source citations shown in the nomination context section.
// ============================================================================

export interface NominationContextSource {
  title: string;
  url: string;
  source?: string;
}

interface NominationContextEditModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  xHandle: string;
  initialHook?: string | null;
  initialWhyThisMatters?: string | null;
  initialSources?: NominationContextSource[];
  onSaved?: (payload: {
    hook: string | null;
    why_this_matters: string | null;
    sources: NominationContextSource[];
  }) => void;
  onRegenerate?: () => Promise<{
    hook?: string | null;
    why_this_matters?: string | null;
    sources?: NominationContextSource[];
  } | null>;
  isRegenerating?: boolean;
}

function isValidUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function splitTextAndSources(text: string): {
  body: string;
  embedded: NominationContextSource[];
} {
  if (!text) return { body: "", embedded: [] };

  const sourcesMatch = text.match(/\n*Sources:\s*\n/i);
  if (!sourcesMatch) return { body: text, embedded: [] };

  const sourcesIndex = sourcesMatch.index!;
  const body = text.slice(0, sourcesIndex).trim();
  const sourcesSection = text.slice(sourcesIndex + sourcesMatch[0].length);

  const embedded: NominationContextSource[] = [];
  const sourceLineRegex = /^[-\u2013\u2022]\s*(.+?)\s*\(?(https?:\/\/[^\s)]+)\)?$/gm;
  let match;
  while ((match = sourceLineRegex.exec(sourcesSection)) !== null) {
    const titlePart = match[1].trim();
    const url = match[2];
    const sourceNameMatch = titlePart.match(/^([^:]+):\s*(.+)$/);
    if (sourceNameMatch) {
      embedded.push({
        source: sourceNameMatch[1].trim(),
        title: sourceNameMatch[2].trim(),
        url,
      });
    } else {
      try {
        const hostname = new URL(url).hostname.replace("www.", "");
        embedded.push({ source: hostname, title: titlePart, url });
      } catch {
        embedded.push({ title: titlePart, url });
      }
    }
  }

  return { body, embedded };
}

function mergeSources(
  base: NominationContextSource[],
  extra: NominationContextSource[]
): NominationContextSource[] {
  const seen = new Set(base.map((s) => s.url));
  const merged = [...base];
  for (const s of extra) {
    if (!seen.has(s.url)) {
      merged.push(s);
      seen.add(s.url);
    }
  }
  return merged;
}

export function NominationContextEditModal({
  open,
  onOpenChange,
  podcastId,
  xHandle,
  initialHook,
  initialWhyThisMatters,
  initialSources,
  onSaved,
  onRegenerate,
  isRegenerating = false,
}: NominationContextEditModalProps) {
  const initial = splitTextAndSources(initialWhyThisMatters ?? "");
  const [hook, setHook] = useState<string>(initialHook ?? "");
  const [whyThisMatters, setWhyThisMatters] = useState<string>(initial.body);
  const [sources, setSources] = useState<NominationContextSource[]>(
    mergeSources(initialSources ?? [], initial.embedded)
  );
  const [saving, setSaving] = useState(false);

  // Re-sync whenever the modal is opened so we always reflect the latest copy.
  // We lift AI-embedded "Sources:" citations out of the body so they edit as
  // first-class structured rows instead of raw markdown the admin can't delete
  // individually.
  useEffect(() => {
    if (open) {
      const { body, embedded } = splitTextAndSources(initialWhyThisMatters ?? "");
      setHook(initialHook ?? "");
      setWhyThisMatters(body);
      setSources(mergeSources(initialSources ?? [], embedded));
    }
  }, [open, initialHook, initialWhyThisMatters, initialSources]);

  const updateSource = (
    index: number,
    field: keyof NominationContextSource,
    value: string
  ) => {
    setSources((prev) =>
      prev.map((s, i) => (i === index ? { ...s, [field]: value } : s))
    );
  };

  const addSource = () => {
    setSources((prev) => [...prev, { title: "", url: "", source: "" }]);
  };

  const removeSource = (index: number) => {
    setSources((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRegenerate = async () => {
    if (!onRegenerate) return;
    try {
      const result = await onRegenerate();
      if (!result) return;
      if (result.hook !== undefined) setHook(result.hook ?? "");
      const { body, embedded } = splitTextAndSources(result.why_this_matters ?? "");
      if (result.why_this_matters !== undefined) setWhyThisMatters(body);
      const base = result.sources !== undefined ? result.sources ?? [] : sources;
      setSources(mergeSources(base, embedded));
    } catch (err) {
      console.error("Regenerate failed:", err);
    }
  };

  const handleSave = async () => {
    // Validate sources: every non-empty row must have a title AND a valid URL.
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      if (!source.title?.trim() || !source.url?.trim()) {
        toast.error(`Source #${i + 1} is missing title or URL`);
        return;
      }
      if (!isValidUrl(source.url.trim())) {
        toast.error(`Source #${i + 1} has an invalid URL`);
        return;
      }
    }

    setSaving(true);
    try {
      const accessToken = await getFEAccessToken();
      const normalizedHandle = xHandle.replace(/^@/, "").toLowerCase();

      const payload = {
        hook: hook.trim() || null,
        why_this_matters: whyThisMatters.trim() || null,
        sources: sources
          .filter((s) => s.title.trim() && s.url.trim())
          .map((s) => ({
            title: s.title.trim(),
            url: s.url.trim(),
            source: s.source?.trim() || undefined,
          })),
      };

      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        toast.error(data?.error || "Failed to save");
        return;
      }

      toast.success("Saved");
      onSaved?.(payload);
      onOpenChange(false);
    } catch (err) {
      console.error("Failed to save nomination context:", err);
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit context</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="space-y-2">
            <Label>Hook</Label>
            <MarkdownEditor
              value={hook}
              onChange={setHook}
              placeholder="One or two sentences that capture the pitch."
              maxLength={1000}
              minHeight="80px"
            />
          </div>

          <div className="space-y-2">
            <Label>Why it matters</Label>
            <MarkdownEditor
              value={whyThisMatters}
              onChange={setWhyThisMatters}
              placeholder="Explain the context, urgency, or the stakes of this conversation."
              maxLength={15000}
              minHeight="180px"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Sources</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addSource}
                disabled={sources.length >= 30}
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Add source
              </Button>
            </div>
            {sources.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No sources yet. Add citations to back up the claims above.
              </p>
            )}
            <div className="space-y-3">
              {sources.map((source, index) => (
                <div
                  key={index}
                  className="rounded-md border p-3 space-y-2 bg-muted/30"
                >
                  <div className="flex items-start gap-2">
                    <div className="flex-1 space-y-2">
                      <Input
                        placeholder="Title"
                        value={source.title}
                        onChange={(e) => updateSource(index, "title", e.target.value)}
                      />
                      <Input
                        placeholder="https://…"
                        value={source.url}
                        onChange={(e) => updateSource(index, "url", e.target.value)}
                      />
                      <Input
                        placeholder="Source (optional, e.g. NBC News)"
                        value={source.source ?? ""}
                        onChange={(e) => updateSource(index, "source", e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSource(index)}
                      className="p-2 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                      aria-label="Remove source"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
          {onRegenerate ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleRegenerate}
              disabled={saving || isRegenerating}
            >
              {isRegenerating ? (
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 mr-1.5" />
              )}
              {isRegenerating ? "Regenerating…" : "Regenerate with AI"}
            </Button>
          ) : (
            <span />
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Saving…
                </>
              ) : (
                "Save"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
