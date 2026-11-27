import Image from "next/image";
import React, { useState } from "react";
import { Loader2, Podcast, Search, X } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { usePodcastSearch } from "@/hooks/usePodcastSearch";
import { PodcastBase } from "@/interfaces/podcast";
import { imageUrlOr } from "@/lib/images/renderable";

interface SelectedPodcast {
  id: string;
  name: string;
  slug: string;
  image_url?: string;
}

interface PodcastSearchComboboxProps {
  selectedPodcast: SelectedPodcast | null;
  onSelect: (podcast: SelectedPodcast) => void;
  onClear: () => void;
  disabled?: boolean;
  placeholder?: string;
}

export function PodcastSearchCombobox({
  selectedPodcast,
  onSelect,
  onClear,
  disabled = false,
  placeholder = "Search podcast...",
}: PodcastSearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { podcasts, loading, searchPodcasts, clearResults } = usePodcastSearch();

  const handleSearchChange = (value: string) => {
    setSearch(value);
    searchPodcasts(value);
  };

  const handleSelect = (podcast: PodcastBase & { image_url?: string }) => {
    onSelect({
      id: podcast.id,
      name: podcast.name,
      slug: podcast.slug,
      image_url: podcast.image_url,
    });
    setOpen(false);
    setSearch("");
    clearResults();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClear();
  };

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
        Podcast
      </label>
      {selectedPodcast ? (
        <div className="flex items-center gap-2 border rounded-md px-3 py-2 bg-muted/50">
          {selectedPodcast.image_url ? (
            <Image
              src={imageUrlOr(selectedPodcast.image_url) || selectedPodcast.image_url}
              alt=""
              width={24}
              height={24}
              className="w-6 h-6 rounded object-cover flex-shrink-0"
            />
          ) : (
            <Podcast className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          )}
          <span className="text-sm font-medium truncate flex-1">{selectedPodcast.name}</span>
          {!disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="hover:bg-destructive/20 rounded-full p-0.5 transition-colors flex-shrink-0"
              aria-label="Clear podcast"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setSearch(""); clearResults(); } }}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="w-full justify-start text-muted-foreground font-normal"
              disabled={disabled}
            >
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              {placeholder}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
            <div className="flex items-center border-b px-3 py-2">
              <Search className="mr-2 h-3.5 w-3.5 shrink-0 opacity-50" />
              <input
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Type to search podcasts..."
                className="flex h-7 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                autoFocus
              />
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 ml-2" />}
            </div>
            <ScrollArea className="max-h-64">
              {search.trim().length < 2 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  Type at least 2 characters to search
                </p>
              ) : podcasts.length === 0 && !loading ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  No podcasts found.
                </p>
              ) : (
                <div className="p-1">
                  {podcasts.map((podcast) => (
                    <button
                      key={podcast.id}
                      onClick={() => handleSelect(podcast)}
                      className="relative flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                    >
                      {podcast.image_url ? (
                        <Image
                          src={imageUrlOr(podcast.image_url) || podcast.image_url}
                          alt=""
                          width={32}
                          height={32}
                          className="w-8 h-8 rounded object-cover flex-shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-muted flex items-center justify-center flex-shrink-0">
                          <Podcast className="w-4 h-4 text-muted-foreground" />
                        </div>
                      )}
                      <span className="truncate font-medium">{podcast.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
