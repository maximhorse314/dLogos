"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { useSWRConfig } from "swr";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Podcast, Search, X } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";
import type { Podcast as PodcastType } from "@/interfaces/podcast";
import { imageUrlOr } from "@/lib/images/renderable";

type HostPodcast = {
  id: string;
  name: string;
  slug: string;
  image_url?: string | null;
};

interface SetHostsPodcastModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  xHandle: string;
  /** The shows this speaker hosts now (podcast_hosts). */
  currentHostedPodcasts?: HostPodcast[];
  onSaved?: (hostedPodcasts: HostPodcast[]) => void;
}

export function SetHostsPodcastModal({
  open,
  onOpenChange,
  xHandle,
  currentHostedPodcasts,
  onSaved,
}: SetHostsPodcastModalProps) {
  const { accessToken } = useAccessToken();
  const { mutate } = useSWRConfig();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PodcastType[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [selected, setSelected] = useState<HostPodcast[]>(
    currentHostedPodcasts ?? [],
  );
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Each opening (or a new list while open) starts from the current hosts with an empty search.
  const [syncedFor, setSyncedFor] = useState({ open, currentHostedPodcasts });
  if (syncedFor.open !== open || syncedFor.currentHostedPodcasts !== currentHostedPodcasts) {
    setSyncedFor({ open, currentHostedPodcasts });
    if (open) {
      setSelected(currentHostedPodcasts ?? []);
      setQuery("");
      setSuggestions([]);
    }
  }

  const changeQuery = (next: string) => {
    setQuery(next);
    if (next.length < 2) setSuggestions([]);
  };

  useEffect(() => {
    if (!query || query.length < 2) return;
    const timer = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const res = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(query)}&limit=10`,
        );
        const result = await res.json();
        if (result.success && result.data?.podcasts) {
          setSuggestions(result.data.podcasts);
        } else {
          setSuggestions([]);
        }
      } catch (err) {
        console.error("Podcast search failed:", err);
        setSuggestions([]);
      } finally {
        setLoadingSuggestions(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (podcast: PodcastType) => {
    setSelected((cur) =>
      cur.some((p) => p.id === podcast.id)
        ? cur
        : [
            ...cur,
            {
              id: podcast.id,
              name: podcast.name,
              slug: podcast.slug,
              image_url: podcast.image_url ?? null,
            },
          ],
    );
    setQuery("");
    setSuggestions([]);
  };

  const handleSave = async () => {
    if (!accessToken) {
      toast({ title: "Not signed in", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(
        `/api/v2/admin/speakers/${encodeURIComponent(xHandle.replace(/^@/, ""))}/hosts-podcast`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ podcast_ids: selected.map((p) => p.id) }),
        },
      );
      const result = await res.json();
      if (!res.ok || !result.success) {
        toast({
          title: "Failed to save",
          description: result.message || "Please try again.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: result.message || "Hosted podcasts saved" });
      // Invalidate any cached profile SWR data so the hero re-renders with the
      // new hosted_podcasts. The KOLProfileView's SWR key is
      // `/api/v2/profiles/${username}`; mutate by filter to cover any prefix.
      await mutate(
        (key) => typeof key === "string" && key.startsWith("/api/v2/profiles/"),
        undefined,
        { revalidate: true },
      );
      onSaved?.(result.data?.hosted_podcasts ?? []);
      onOpenChange(false);
    } catch (err) {
      console.error("Save failed:", err);
      toast({ title: "Failed to save", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Hosted Podcasts</DialogTitle>
          <DialogDescription>
            The shows this speaker hosts. Shown on their profile as &ldquo;Hosts
            &lt;Podcast&gt;&rdquo;, and on each show&rsquo;s page as one of its
            hosts (added after any existing hosts).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {selected.length > 0 && (
            <div className="space-y-2">
              {selected.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-md border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800"
                >
                  {p.image_url ? (
                    <Image
                      src={imageUrlOr(p.image_url)}
                      alt={p.name}
                      width={40}
                      height={40}
                      className="rounded-md object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-gray-200 dark:bg-gray-700">
                      <Podcast className="h-5 w-5 text-gray-500" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{p.name}</div>
                    <div className="truncate text-xs text-gray-500">
                      /{p.slug}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSelected((cur) => cur.filter((x) => x.id !== p.id))
                    }
                    aria-label={`Remove ${p.name}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              placeholder="Search podcasts by name…"
              className="pl-8"
              autoFocus
            />
            {(loadingSuggestions || suggestions.length > 0) && (
              <div className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
                {loadingSuggestions && (
                  <div className="flex items-center justify-center py-3 text-sm text-gray-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Searching…
                  </div>
                )}
                {!loadingSuggestions &&
                  suggestions.length === 0 &&
                  query.length >= 2 && (
                    <div className="py-3 text-center text-sm text-gray-500">
                      No podcasts found
                    </div>
                  )}
                {!loadingSuggestions &&
                  suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelect(p)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      {p.image_url ? (
                        <Image
                          src={imageUrlOr(p.image_url)}
                          alt={p.name}
                          width={32}
                          height={32}
                          className="rounded object-cover"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded bg-gray-200 dark:bg-gray-700">
                          <Podcast className="h-4 w-4 text-gray-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">{p.name}</div>
                        <div className="truncate text-xs text-gray-500">
                          /{p.slug}
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {selected.length > 0 ? "Save" : "Clear hosted podcasts"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
