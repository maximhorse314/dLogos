"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Sparkles, Search, Loader2, Check, X, RefreshCw, ChevronsUpDown, Mic } from "lucide-react";
import { cn } from "@/utils/utils";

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

interface GenerationResult {
  podcast_id: string;
  x_handle: string;
  success: boolean;
  message?: string;
}

export function WhyThisMattersGeneratorSection() {
  const { accessToken } = useAccessToken();
  const [minVotes, setMinVotes] = useState(10);
  const [selectedPodcast, setSelectedPodcast] = useState<Podcast | null>(null);
  const [nominations, setNominations] = useState<Nomination[]>([]);
  const [selectedNominations, setSelectedNominations] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<{
    current: number;
    total: number;
    results: GenerationResult[];
  } | null>(null);

  // Podcast search state
  const [podcastSearchOpen, setPodcastSearchOpen] = useState(false);
  const [podcastSearchQuery, setPodcastSearchQuery] = useState("");
  const [podcastSearchResults, setPodcastSearchResults] = useState<Podcast[]>([]);
  const [podcastSearchLoading, setPodcastSearchLoading] = useState(false);
  const podcastSearchInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Debounced podcast search
  useEffect(() => {
    const trimmedQuery = podcastSearchQuery.trim();

    if (trimmedQuery.length < 2) {
      setPodcastSearchResults([]);
      setPodcastSearchLoading(false);
      return;
    }

    const timeoutId = setTimeout(async () => {
      // Cancel previous request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setPodcastSearchLoading(true);

      try {
        const res = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(trimmedQuery)}&limit=10`,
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

    return () => {
      clearTimeout(timeoutId);
    };
  }, [podcastSearchQuery]);

  // Focus search input when popover opens
  useEffect(() => {
    if (podcastSearchOpen) {
      setTimeout(() => podcastSearchInputRef.current?.focus(), 0);
    }
  }, [podcastSearchOpen]);

  // Fetch nominations by votes
  const fetchNominations = async () => {
    if (!accessToken) {
      toast({ title: "Error", description: "Not authenticated", variant: "destructive" });
      return;
    }

    setLoading(true);
    setNominations([]);
    setSelectedNominations(new Set());

    try {
      let url = `/api/v2/admin/nominations/by-votes?min_votes=${minVotes}`;
      if (selectedPodcast) {
        url += `&podcast_id=${selectedPodcast.id}`;
      }

      const res = await fetch(url, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await res.json();
      if (data.success) {
        setNominations(data.data.nominations || []);
      } else {
        throw new Error(data.error || "Failed to fetch nominations");
      }
    } catch (error) {
      console.error("Error fetching nominations:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to fetch nominations",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  // Toggle selection
  const toggleSelection = (key: string) => {
    const newSelected = new Set(selectedNominations);
    if (newSelected.has(key)) {
      newSelected.delete(key);
    } else {
      newSelected.add(key);
    }
    setSelectedNominations(newSelected);
  };

  // Select all missing
  const selectAllMissing = () => {
    const missing = nominations
      .filter((n) => !n.has_why_this_matters)
      .map((n) => `${n.podcast_id}:${n.x_handle}`);
    setSelectedNominations(new Set(missing));
  };

  // Clear selection
  const clearSelection = () => {
    setSelectedNominations(new Set());
  };

  // Generate for selected
  const generateForSelected = async (forceRegenerate = false) => {
    if (!accessToken) return;

    const toGenerate = Array.from(selectedNominations).map((key) => {
      const [podcast_id, x_handle] = key.split(":");
      return { podcast_id, x_handle };
    });

    if (toGenerate.length === 0) {
      toast({ title: "No selections", description: "Please select nominations to generate", variant: "destructive" });
      return;
    }

    setGenerating(true);
    setGenerationProgress({ current: 0, total: toGenerate.length, results: [] });

    const results: GenerationResult[] = [];

    for (let i = 0; i < toGenerate.length; i++) {
      const { podcast_id, x_handle } = toGenerate[i];

      try {
        const res = await fetch("/api/v2/admin/why-this-matters/generate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            podcast_id,
            x_handle,
            force_regenerate: forceRegenerate,
          }),
        });

        const data = await res.json();

        if (data.success) {
          results.push({
            podcast_id,
            x_handle,
            success: true,
            message: data.data.generated ? "Generated" : "Already exists",
          });

          // Update local state
          setNominations((prev) =>
            prev.map((n) =>
              n.podcast_id === podcast_id && n.x_handle === x_handle
                ? { ...n, has_why_this_matters: true }
                : n
            )
          );
        } else {
          results.push({
            podcast_id,
            x_handle,
            success: false,
            message: data.message || data.error || "Failed",
          });
        }
      } catch (error) {
        results.push({
          podcast_id,
          x_handle,
          success: false,
          message: error instanceof Error ? error.message : "Network error",
        });
      }

      setGenerationProgress({
        current: i + 1,
        total: toGenerate.length,
        results: [...results],
      });
    }

    setGenerating(false);

    const successCount = results.filter((r) => r.success).length;
    toast({
      title: "Generation complete",
      description: `${successCount}/${results.length} successful`,
      variant: successCount === results.length ? "default" : "destructive",
    });
  };

  const nominationsWithoutContent = nominations.filter((n) => !n.has_why_this_matters);
  const selectedCount = selectedNominations.size;

  return (
    <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <Sparkles className="h-6 w-6 text-primary" />
          Batch Generate &quot;Why This Matters&quot;
        </CardTitle>
        <CardDescription>
          Generate AI content for nominations with high vote counts
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1">
            <Label htmlFor="minVotes" className="mb-2 block">
              Minimum Votes
            </Label>
            <Input
              id="minVotes"
              type="number"
              min={1}
              value={minVotes}
              onChange={(e) => setMinVotes(parseInt(e.target.value) || 1)}
              placeholder="10"
            />
          </div>
          <div className="flex-1">
            <Label className="mb-2 block">
              Podcast (optional)
            </Label>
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
                    <span className="text-muted-foreground">All podcasts</span>
                  )}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-0" align="start">
                <div className="flex items-center border-b px-3">
                  <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                  <input
                    ref={podcastSearchInputRef}
                    placeholder="Search podcasts..."
                    value={podcastSearchQuery}
                    onChange={(e) => setPodcastSearchQuery(e.target.value)}
                    className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  {podcastSearchLoading && (
                    <Loader2 className="h-4 w-4 animate-spin opacity-50" />
                  )}
                </div>
                <div className="max-h-[300px] overflow-y-auto">
                  {/* Clear selection option */}
                  <button
                    onClick={() => {
                      setSelectedPodcast(null);
                      setPodcastSearchOpen(false);
                      setPodcastSearchQuery("");
                    }}
                    className={cn(
                      "relative flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-sm outline-none hover:bg-accent",
                      !selectedPodcast && "bg-accent"
                    )}
                  >
                    <Mic className="h-4 w-4 opacity-50" />
                    <span>All podcasts</span>
                    {!selectedPodcast && <Check className="ml-auto h-4 w-4" />}
                  </button>

                  {/* Search results */}
                  {podcastSearchQuery.trim().length >= 2 ? (
                    podcastSearchResults.length > 0 ? (
                      podcastSearchResults.map((podcast) => (
                        <button
                          key={podcast.id}
                          onClick={() => {
                            setSelectedPodcast(podcast);
                            setPodcastSearchOpen(false);
                            setPodcastSearchQuery("");
                          }}
                          className={cn(
                            "relative flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-sm outline-none hover:bg-accent",
                            selectedPodcast?.id === podcast.id && "bg-accent"
                          )}
                        >
                          {podcast.image_url && (
                            <img
                              src={podcast.image_url}
                              alt=""
                              className="w-6 h-6 rounded object-cover"
                            />
                          )}
                          <span className="truncate">{podcast.name}</span>
                          {selectedPodcast?.id === podcast.id && (
                            <Check className="ml-auto h-4 w-4" />
                          )}
                        </button>
                      ))
                    ) : !podcastSearchLoading ? (
                      <div className="py-6 text-center text-sm text-muted-foreground">
                        No podcasts found
                      </div>
                    ) : null
                  ) : (
                    <div className="py-6 text-center text-sm text-muted-foreground">
                      Type to search podcasts...
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex items-end">
            <Button onClick={fetchNominations} disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Search className="h-4 w-4 mr-2" />
              )}
              Fetch Nominations
            </Button>
          </div>
        </div>

        {/* Results summary */}
        {nominations.length > 0 && (
          <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
            <div className="flex items-center gap-4">
              <span className="text-sm">
                Found <strong>{nominations.length}</strong> nominations
              </span>
              <Badge variant="outline" className="text-yellow-600 border-yellow-600">
                {nominationsWithoutContent.length} missing content
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={selectAllMissing}>
                Select All Missing
              </Button>
              <Button variant="ghost" size="sm" onClick={clearSelection}>
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {/* Nominations table */}
        {!loading && nominations.length > 0 && (
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <Checkbox
                      checked={selectedCount > 0 && selectedCount === nominations.length}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setSelectedNominations(
                            new Set(nominations.map((n) => `${n.podcast_id}:${n.x_handle}`))
                          );
                        } else {
                          clearSelection();
                        }
                      }}
                    />
                  </TableHead>
                  <TableHead>Podcast</TableHead>
                  <TableHead>Guest</TableHead>
                  <TableHead className="text-center">Votes</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {nominations.map((n) => {
                  const key = `${n.podcast_id}:${n.x_handle}`;
                  const isSelected = selectedNominations.has(key);
                  const result = generationProgress?.results.find(
                    (r) => r.podcast_id === n.podcast_id && r.x_handle === n.x_handle
                  );

                  return (
                    <TableRow
                      key={key}
                      className={isSelected ? "bg-primary/5" : undefined}
                    >
                      <TableCell>
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelection(key)}
                        />
                      </TableCell>
                      <TableCell className="font-medium">{n.podcast_name}</TableCell>
                      <TableCell>
                        <div>
                          <div className="font-medium">{n.nominee_name}</div>
                          <div className="text-xs text-muted-foreground">@{n.x_handle}</div>
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="secondary">{n.votes_count}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        {result ? (
                          result.success ? (
                            <Badge variant="default" className="bg-green-600">
                              <Check className="h-3 w-3 mr-1" />
                              {result.message}
                            </Badge>
                          ) : (
                            <Badge variant="destructive">
                              <X className="h-3 w-3 mr-1" />
                              {result.message}
                            </Badge>
                          )
                        ) : n.has_why_this_matters ? (
                          <Badge variant="default" className="bg-green-600">
                            <Check className="h-3 w-3 mr-1" />
                            Has content
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-yellow-600 border-yellow-600">
                            Missing
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* No results */}
        {!loading && nominations.length === 0 && (
          <div className="text-center py-8 text-muted-foreground">
            Click &quot;Fetch Nominations&quot; to load nominations with the specified vote count.
          </div>
        )}

        {/* Generation progress */}
        {generationProgress && (
          <div className="p-4 bg-muted rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">
                Generating... {generationProgress.current}/{generationProgress.total}
              </span>
              <span className="text-sm text-muted-foreground">
                {Math.round((generationProgress.current / generationProgress.total) * 100)}%
              </span>
            </div>
            <div className="w-full bg-secondary rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{
                  width: `${(generationProgress.current / generationProgress.total) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Actions */}
        {nominations.length > 0 && (
          <div className="flex items-center justify-between pt-4 border-t">
            <div className="text-sm text-muted-foreground">
              {selectedCount} nomination{selectedCount !== 1 ? "s" : ""} selected
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => generateForSelected(true)}
                disabled={generating || selectedCount === 0}
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Regenerate Selected
              </Button>
              <Button
                onClick={() => generateForSelected(false)}
                disabled={generating || selectedCount === 0}
                className="bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-2" />
                )}
                Generate for Selected
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
