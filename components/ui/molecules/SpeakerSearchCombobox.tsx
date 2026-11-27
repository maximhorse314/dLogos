import Image from "next/image";
import React, { useState } from "react";
import { Loader2, Search, User, X } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useProfileSearch } from "@/hooks/useProfileSearch";
import { formatTwitterHandle } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

export interface SelectedSpeaker {
  x_handle: string;
  name: string;
  image_url?: string;
}

interface SpeakerSearchComboboxProps {
  selectedSpeaker: SelectedSpeaker | null;
  onSelect: (speaker: SelectedSpeaker) => void;
  onClear: () => void;
  disabled?: boolean;
  placeholder?: string;
}

export function SpeakerSearchCombobox({
  selectedSpeaker,
  onSelect,
  onClear,
  disabled = false,
  placeholder = "Search speaker...",
}: SpeakerSearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [failedSelectedImageSrc, setFailedSelectedImageSrc] = useState<string | null>(null);
  const [brokenResultImages, setBrokenResultImages] = useState<Set<string>>(new Set());
  const { profiles, loading, searchProfiles, clearResults } = useProfileSearch();

  const handleSearchChange = (value: string) => {
    setSearch(value);
    searchProfiles(value);
  };

  const handleSelect = (profile: { first_name?: string; last_name?: string; x_handle?: string; image_url?: string }) => {
    const handle = formatTwitterHandle(profile.x_handle);
    if (!handle) return;

    const name = profile.first_name && profile.last_name
      ? `${profile.first_name} ${profile.last_name}`
      : profile.first_name || handle;

    onSelect({
      x_handle: handle,
      name,
      image_url: profile.image_url,
    });
    setOpen(false);
    setSearch("");
    clearResults();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClear();
  };

  const selectedImageBroken = !!selectedSpeaker?.image_url && failedSelectedImageSrc === selectedSpeaker?.image_url;

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
        Speaker
      </label>
      {selectedSpeaker ? (
        <div className="flex items-center gap-2 border rounded-md px-3 py-2 bg-muted/50">
          {selectedSpeaker.image_url && !selectedImageBroken ? (
            <Image
              src={imageUrlOr(selectedSpeaker.image_url) || selectedSpeaker.image_url}
              alt=""
              width={24}
              height={24}
              className="w-6 h-6 rounded-full object-cover flex-shrink-0"
              onError={() => setFailedSelectedImageSrc(selectedSpeaker?.image_url ?? null)}
            />
          ) : (
            <User className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          )}
          <span className="text-sm font-medium truncate flex-1">
            {selectedSpeaker.name}
            <span className="text-muted-foreground ml-1">@{selectedSpeaker.x_handle.replace(/^@/, "")}</span>
          </span>
          {!disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="hover:bg-destructive/20 rounded-full p-0.5 transition-colors flex-shrink-0"
              aria-label="Clear speaker"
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
                placeholder="Search by name or @handle..."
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
              ) : profiles.length === 0 && !loading ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  No speakers found.
                </p>
              ) : (
                <div className="p-1">
                  {profiles.map((profile) => {
                    const handle = formatTwitterHandle(profile.x_handle);
                    if (!handle) return null;
                    const displayName = profile.first_name && profile.last_name
                      ? `${profile.first_name} ${profile.last_name}`
                      : profile.first_name || handle;

                    return (
                      <button
                        key={profile.id || handle}
                        onClick={() => handleSelect(profile)}
                        className="relative flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                      >
                        {profile.image_url && !brokenResultImages.has(handle) ? (
                          <Image
                            src={imageUrlOr(profile.image_url) || profile.image_url}
                            alt=""
                            width={32}
                            height={32}
                            className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                            onError={() => setBrokenResultImages((prev) => new Set(prev).add(handle))}
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                            <User className="w-4 h-4 text-muted-foreground" />
                          </div>
                        )}
                        <div className="flex flex-col items-start min-w-0">
                          <span className="truncate font-medium">{displayName}</span>
                          <span className="text-xs text-muted-foreground truncate">@{handle.replace(/^@/, "")}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
