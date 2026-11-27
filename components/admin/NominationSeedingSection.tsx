// components/admin/NominationSeedingSection.tsx
//
// Admin dashboard tool: pick a podcast + nomination, then launch
// SeedNominationModal. Uses the same debounced-search Popover combobox pattern
// as WhyThisMattersGeneratorSection — server search for podcasts (capped at
// limit=10), client-side filter for nominations under the chosen podcast.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Check, ChevronsUpDown, Loader2, Mic, Search, Sparkles, User } from "lucide-react";
import { cn } from "@/utils/utils";
import { useAccessToken } from "@/hooks/useAccessToken";
import { SeedNominationModal } from "@/components/admin/SeedNominationModal/SeedNominationModal";
import { formatTwitterHandle } from "@/utils/utils";

interface Podcast {
  id: string;
  name: string;
  slug: string;
  image_url?: string;
}

interface Nomination {
  podcast_id: string;
  x_handle: string;
  podcast_name: string;
  podcast_slug: string;
  nominee_name: string;
  votes_count: number;
  has_why_this_matters: boolean;
  has_hook: boolean;
}

export function NominationSeedingSection() {
  const { accessToken } = useAccessToken();

  const [selectedPodcast, setSelectedPodcast] = useState<Podcast | null>(null);
  const [selectedNomination, setSelectedNomination] = useState<Nomination | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // ----- Podcast search combobox state -----
  const [podcastSearchOpen, setPodcastSearchOpen] = useState(false);
  const [podcastSearchQuery, setPodcastSearchQuery] = useState("");
  const [podcastSearchResults, setPodcastSearchResults] = useState<Podcast[]>([]);
  const [podcastSearchLoading, setPodcastSearchLoading] = useState(false);
  const podcastSearchInputRef = useRef<HTMLInputElement>(null);
  const podcastAbortRef = useRef<AbortController | null>(null);

  // Debounced podcast search — identical to WhyThisMattersGeneratorSection.
  useEffect(() => {
    const trimmed = podcastSearchQuery.trim();
    if (trimmed.length < 2) {
      setPodcastSearchResults([]);
      setPodcastSearchLoading(false);
      return;
    }
    const timeoutId = setTimeout(async () => {
      if (podcastAbortRef.current) podcastAbortRef.current.abort();
      const controller = new AbortController();
      podcastAbortRef.current = controller;
      setPodcastSearchLoading(true);
      try {
        const res = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(trimmed)}&limit=10`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Failed to search podcasts");
        const data = await res.json();
        if (data.success && data.data?.podcasts) {
          setPodcastSearchResults(data.data.podcasts);
        }
      } catch (error) {
        if (error instanceof Error && error.name !== "AbortError") {
          console.error("Podcast search error:", error);
        }
      } finally {
        setPodcastSearchLoading(false);
      }
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [podcastSearchQuery]);

  // Focus the search input when the podcast popover opens.
  useEffect(() => {
    if (podcastSearchOpen) {
      setTimeout(() => podcastSearchInputRef.current?.focus(), 0);
    }
  }, [podcastSearchOpen]);

  // ----- Nomination combobox state -----
  // We fetch the full nomination list for the chosen podcast up front
  // (typically tens, not thousands), then filter client-side.
  const [nominationsList, setNominationsList] = useState<Nomination[]>([]);
  const [nominationsLoading, setNominationsLoading] = useState(false);
  const [nominationsError, setNominationsError] = useState<string | null>(null);
  const [nominationSearchOpen, setNominationSearchOpen] = useState(false);
  const [nominationSearchQuery, setNominationSearchQuery] = useState("");
  const nominationSearchInputRef = useRef<HTMLInputElement>(null);

  const fetchNominations = useCallback(async (podcastId: string) => {
    if (!accessToken) return;
    setNominationsLoading(true);
    setNominationsError(null);
    setNominationsList([]);
    try {
      const res = await fetch(
        `/api/v2/admin/nominations/by-votes?min_votes=0&podcast_id=${podcastId}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Fetch failed (${res.status})`);
      }
      setNominationsList(data.data?.nominations ?? []);
    } catch (err) {
      setNominationsError(err instanceof Error ? err.message : "Failed to load nominations");
    } finally {
      setNominationsLoading(false);
    }
  }, [accessToken]);

  // When the selected podcast changes, reset any nomination selection and
  // re-fetch the nomination list for the new podcast.
  useEffect(() => {
    setSelectedNomination(null);
    setNominationSearchQuery("");
    setNominationsList([]);
    setNominationsError(null);
    if (selectedPodcast) {
      fetchNominations(selectedPodcast.id);
    }
  }, [selectedPodcast, fetchNominations]);

  // Focus nomination search on open.
  useEffect(() => {
    if (nominationSearchOpen) {
      setTimeout(() => nominationSearchInputRef.current?.focus(), 0);
    }
  }, [nominationSearchOpen]);

  const filteredNominations = (() => {
    const q = nominationSearchQuery.trim().toLowerCase();
    if (!q) return nominationsList;
    return nominationsList.filter(n => {
      const handle = n.x_handle.toLowerCase();
      const name = (n.nominee_name ?? "").toLowerCase();
      return handle.includes(q) || name.includes(q);
    });
  })();

  // SeedNominationModal contract: xHandle must be @-prefixed. The by-votes
  // endpoint returns whatever is stored (unprefixed) — normalize here.
  const normalizedHandle = selectedNomination
    ? formatTwitterHandle(selectedNomination.x_handle)
    : null;

  const canSeed = Boolean(selectedPodcast && normalizedHandle);

  return (
    <section className="rounded-lg border p-4 space-y-4">
      <header className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-primary" />
        <h2 className="text-base font-semibold">Seed a Nomination Page</h2>
      </header>
      <p className="text-sm text-muted-foreground">
        Runs the full 5-section AI seed on a single nomination. Search for a podcast, pick a nomination, then launch the seed modal.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Podcast combobox */}
        <div>
          <Label className="mb-2 block">Podcast</Label>
          <Popover open={podcastSearchOpen} onOpenChange={setPodcastSearchOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={podcastSearchOpen}
                className="w-full justify-between font-normal"
              >
                {selectedPodcast ? (
                  <span className="flex items-center gap-2 truncate">
                    {selectedPodcast.image_url && (
                      <img
                        src={selectedPodcast.image_url}
                        alt=""
                        className="w-5 h-5 rounded object-cover"
                      />
                    )}
                    <span className="truncate">{selectedPodcast.name}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Search podcasts…</span>
                )}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[320px] p-0" align="start">
              <div className="flex items-center border-b px-3">
                <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                <input
                  ref={podcastSearchInputRef}
                  placeholder="Search podcasts..."
                  value={podcastSearchQuery}
                  onChange={e => setPodcastSearchQuery(e.target.value)}
                  className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground"
                />
                {podcastSearchLoading && (
                  <Loader2 className="h-4 w-4 animate-spin opacity-50" />
                )}
              </div>
              <div className="max-h-[300px] overflow-y-auto">
                {podcastSearchQuery.trim().length >= 2 ? (
                  podcastSearchResults.length > 0 ? (
                    podcastSearchResults.map(p => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setSelectedPodcast(p);
                          setPodcastSearchOpen(false);
                          setPodcastSearchQuery("");
                        }}
                        className={cn(
                          "relative flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-sm outline-none hover:bg-accent",
                          selectedPodcast?.id === p.id && "bg-accent"
                        )}
                      >
                        {p.image_url ? (
                          <img src={p.image_url} alt="" className="w-6 h-6 rounded object-cover" />
                        ) : (
                          <Mic className="h-4 w-4 opacity-50" />
                        )}
                        <span className="truncate">{p.name}</span>
                        {selectedPodcast?.id === p.id && <Check className="ml-auto h-4 w-4" />}
                      </button>
                    ))
                  ) : !podcastSearchLoading ? (
                    <div className="py-6 text-center text-sm text-muted-foreground">
                      No podcasts found
                    </div>
                  ) : null
                ) : (
                  <div className="py-6 text-center text-sm text-muted-foreground">
                    Type to search podcasts…
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Nomination combobox */}
        <div>
          <Label className="mb-2 block">Nomination</Label>
          <Popover open={nominationSearchOpen} onOpenChange={setNominationSearchOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={nominationSearchOpen}
                className="w-full justify-between font-normal"
                disabled={!selectedPodcast || nominationsLoading}
              >
                {selectedNomination ? (
                  <span className="flex items-center gap-2 truncate">
                    <User className="h-4 w-4 opacity-60" />
                    <span className="truncate">
                      {selectedNomination.nominee_name && selectedNomination.nominee_name !== selectedNomination.x_handle
                        ? `${selectedNomination.nominee_name} (@${selectedNomination.x_handle.replace(/^@/, "")})`
                        : `@${selectedNomination.x_handle.replace(/^@/, "")}`}
                    </span>
                  </span>
                ) : !selectedPodcast ? (
                  <span className="text-muted-foreground">Pick a podcast first</span>
                ) : nominationsLoading ? (
                  <span className="text-muted-foreground inline-flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading nominations…
                  </span>
                ) : (
                  <span className="text-muted-foreground">Select nomination…</span>
                )}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[340px] p-0" align="start">
              <div className="flex items-center border-b px-3">
                <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                <input
                  ref={nominationSearchInputRef}
                  placeholder="Search by name or handle..."
                  value={nominationSearchQuery}
                  onChange={e => setNominationSearchQuery(e.target.value)}
                  className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground"
                />
              </div>
              <div className="max-h-[320px] overflow-y-auto">
                {nominationsError ? (
                  <div className="py-6 px-3 text-center text-sm text-destructive">
                    {nominationsError}
                  </div>
                ) : filteredNominations.length === 0 ? (
                  <div className="py-6 text-center text-sm text-muted-foreground">
                    {nominationsList.length === 0
                      ? "No nominations for this podcast"
                      : "No matches"}
                  </div>
                ) : (
                  filteredNominations.map(n => (
                    <button
                      key={n.x_handle}
                      onClick={() => {
                        setSelectedNomination(n);
                        setNominationSearchOpen(false);
                        setNominationSearchQuery("");
                      }}
                      className={cn(
                        "relative flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-sm outline-none hover:bg-accent",
                        selectedNomination?.x_handle === n.x_handle && "bg-accent"
                      )}
                    >
                      <User className="h-4 w-4 opacity-50 shrink-0" />
                      <div className="flex flex-col items-start min-w-0 flex-1">
                        <span className="font-medium truncate w-full">
                          {n.nominee_name || `@${n.x_handle.replace(/^@/, "")}`}
                        </span>
                        <span className="text-xs text-muted-foreground truncate w-full">
                          @{n.x_handle.replace(/^@/, "")} · {n.votes_count} votes
                        </span>
                      </div>
                      {selectedNomination?.x_handle === n.x_handle && (
                        <Check className="ml-auto h-4 w-4" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="flex items-center justify-end">
        <Button disabled={!canSeed} onClick={() => setModalOpen(true)} className="gap-1.5">
          <Sparkles className="h-4 w-4" />
          Seed page with AI
        </Button>
      </div>

      {selectedPodcast && normalizedHandle && (
        <SeedNominationModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          podcastId={selectedPodcast.id}
          podcastName={selectedPodcast.name}
          xHandle={normalizedHandle}
          nomineeName={selectedNomination?.nominee_name ?? undefined}
        />
      )}
    </section>
  );
}
