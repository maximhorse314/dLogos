import React, { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import { X, Search, Loader2, ChevronsUpDown } from "lucide-react";
import { imageUrlOr } from "@/lib/images/renderable";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";
import { usePodcastSearch } from "@/hooks/usePodcastSearch";
import type { PodcastPageConfig } from "@/interfaces/podcast";
import type { SimilarPod } from "@/interfaces/podcast";

interface EditSimilarPodsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  currentPageConfig: PodcastPageConfig | null;
  currentSimilarPods: SimilarPod[];
  onSuccess: (pods: SimilarPod[]) => void;
}

export function EditSimilarPodsModal({
  open,
  onOpenChange,
  podcastId,
  currentPageConfig,
  currentSimilarPods,
  onSuccess,
}: EditSimilarPodsModalProps) {
  const { accessToken } = useAccessToken();
  const [pods, setPods] = useState<SimilarPod[]>(currentSimilarPods);
  const [comboOpen, setComboOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const { podcasts: searchResults, loading: searching, searchPodcasts, clearResults } = usePodcastSearch();

  // Reset the list each time the modal opens; the search hook's results (and its in-flight request)
  // are cleared after the render.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setPods(currentSimilarPods);
      setQuery("");
      setComboOpen(false);
    }
  }
  useEffect(() => {
    if (open) clearResults();
  }, [open, clearResults]);

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    searchPodcasts(val);
  };

  const addPod = useCallback((p: { slug: string; name: string; description?: string | null; image_url?: string | null; host?: string | null }) => {
    const pod: SimilarPod = {
      slug: p.slug,
      name: p.name,
      description: "",
      image_url: p.image_url ?? "",
      host: p.host ?? "",
    };
    setPods((prev) => {
      if (prev.some((x) => x.slug === pod.slug)) return prev;
      return [...prev, pod];
    });
  }, []);

  const removePod = useCallback((slug: string) => {
    setPods((prev) => prev.filter((p) => p.slug !== slug));
  }, []);

  const updatePodDescription = useCallback((slug: string, value: string) => {
    setPods((prev) => prev.map((p) => p.slug === slug ? { ...p, description: value } : p));
  }, []);

  const handleSave = useCallback(async () => {
    if (!accessToken) return;
    setSaving(true);
    try {
      const defaultHero = { show_stats: true, show_top_nominees: false, show_activity_feed: true };
      const defaultSections: PodcastPageConfig["sections"] = [];
      const newPageConfig: PodcastPageConfig = {
        hero: defaultHero,
        sections: defaultSections,
        ...currentPageConfig,
        similar_pods: pods,
      };
      const res = await fetch(`/api/v2/admin/podcasts?id=${podcastId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ page_config: newPageConfig }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update");
      }
      toast({ title: "Similar pods updated" });
      onSuccess(pods);
      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Failed to save",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setSaving(false);
    }
  }, [accessToken, podcastId, pods, currentPageConfig, onSuccess, onOpenChange]);

  const currentSlugs = new Set(pods.map((p) => p.slug));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-lg max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-gray-100 dark:border-gray-800">
          <DialogTitle>Edit Similar Pods</DialogTitle>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <div className="flex flex-col gap-4 p-6">
          {/* Search combobox */}
          <div>
            <p className="text-xs font-medium text-gray-500 mb-2">Search & Add</p>
            <Popover
              open={comboOpen}
              onOpenChange={(v) => {
                setComboOpen(v);
                if (!v) { setQuery(""); clearResults(); }
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={comboOpen}
                  className="w-full justify-between font-normal"
                >
                  <span className="text-muted-foreground">Search podcasts...</span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent portal={false} className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                <div className="flex items-center border-b px-3 py-2">
                  <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                  <input
                    value={query}
                    onChange={handleQueryChange}
                    placeholder="Type to search podcasts..."
                    className="flex h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    autoFocus
                  />
                  {searching && <Loader2 className="ml-2 h-4 w-4 shrink-0 animate-spin opacity-50" />}
                </div>
                <div className="max-h-[280px] overflow-y-auto">
                  {query.trim().length < 2 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Type at least 2 characters to search</p>
                  ) : !searching && searchResults.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">No podcasts found.</p>
                  ) : (
                    <div className="p-1">
                      {searchResults.map((p) => {
                        const already = currentSlugs.has(p.slug);
                        return (
                          <button
                            key={p.id}
                            onClick={() => {
                              if (!already) {
                                addPod(p);
                                setComboOpen(false);
                                setQuery("");
                                clearResults();
                              }
                            }}
                            disabled={already}
                            className={`flex w-full min-w-0 items-center gap-3 rounded-sm px-2 py-2 text-sm text-left transition-colors overflow-hidden ${
                              already ? "opacity-40 cursor-default" : "hover:bg-accent hover:text-accent-foreground"
                            }`}
                          >
                            {p.image_url ? (
                              <div className="relative w-8 h-8 rounded-md overflow-hidden shrink-0">
                                <Image
                                  src={imageUrlOr(p.image_url, "/images/podcast-placeholder.png")}
                                  alt={p.name}
                                  fill
                                  className="object-cover"
                                  unoptimized
                                />
                              </div>
                            ) : (
                              <div className="w-8 h-8 rounded-md bg-muted shrink-0" />
                            )}
                            <div className="flex-1 min-w-0 overflow-hidden">
                              <p className="font-medium truncate">{p.name}</p>
                              {(p as any).host && <p className="text-xs text-muted-foreground truncate">{(p as any).host}</p>}
                            </div>
                            {already && <span className="text-xs text-muted-foreground shrink-0">Added</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* Current list */}
          <div>
            <p className="text-xs font-medium text-gray-500 mb-2">
              Current ({pods.length})
            </p>
            <div className="flex flex-col gap-3">
                {pods.map((pod) => {
                  return (
                    <div
                      key={pod.slug}
                      className="flex flex-col gap-2 p-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900"
                    >
                      <div className="flex items-center gap-3">
                        {pod.image_url && (
                          <div className="relative w-9 h-9 rounded-md overflow-hidden flex-shrink-0">
                            <Image
                              src={imageUrlOr(pod.image_url, "/images/podcast-placeholder.png")}
                              alt={pod.name}
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{pod.name}</p>
                          {pod.host && (
                            <p className="text-xs text-gray-500 truncate">{pod.host}</p>
                          )}
                        </div>
                        <button
                          onClick={() => removePod(pod.slug)}
                          className="text-gray-400 hover:text-red-500 p-1 flex-shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <textarea
                        value={pod.description}
                        onChange={(e) => updatePodDescription(pod.slug, e.target.value)}
                        placeholder="Why would fans enjoy this? (optional)"
                        rows={2}
                        className="w-full text-xs rounded-md border border-gray-200 dark:border-gray-600 px-2 py-1.5 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-400 resize-none focus:outline-none focus:ring-1 focus:ring-dld-violet/50 transition-colors"
                      />
                    </div>
                  );
                })}
                {pods.length === 0 && (
                  <p className="text-xs text-gray-400 italic">No similar pods set</p>
                )}
              </div>
          </div>

          </div>
        </div>

        {/* Save — pinned outside scroll area */}
        <div className="flex justify-end px-6 py-4 border-t border-gray-100 dark:border-gray-800">
          <Button onClick={handleSave} disabled={saving} className="px-8">
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Saving...
              </>
            ) : (
              "Save"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
