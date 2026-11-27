"use client";

import { useEffect, useState, useRef } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/use-toast";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Users,
  Podcast,
  X,
  Loader2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { generatePodGuestUrl } from "@/utils/utils";
import { AdminToolsMenu } from "@/components/admin/AdminToolsMenu";

type UniqueNomination = any;

interface PaginationInfo {
  total_count: number;
  total_pages: number;
  current_page: number;
  items_per_page: number;
}

interface PodcastSuggestion {
  id: string;
  name: string;
  slug: string;
  image_url?: string;
}

interface SpeakerSuggestion {
  id: string;
  first_name?: string;
  last_name?: string;
  x_handle: string;
  image_url?: string;
}

export function PodcastNominationsTool() {
  const router = useRouter();
  const [nominations, setNominations] = useState<UniqueNomination[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    total_count: 0,
    total_pages: 0,
    current_page: 1,
    items_per_page: 10,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Refs for click-outside detection
  const podcastDropdownRef = useRef<HTMLDivElement>(null);
  const speakerDropdownRef = useRef<HTMLDivElement>(null);

  // Filter states
  const [selectedPodcast, setSelectedPodcast] = useState<PodcastSuggestion | null>(null);
  const [selectedSpeaker, setSelectedSpeaker] = useState<SpeakerSuggestion | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  // Podcast autocomplete states
  const [podcastSearchQuery, setPodcastSearchQuery] = useState("");
  const [podcastSuggestions, setPodcastSuggestions] = useState<PodcastSuggestion[]>([]);
  const [loadingPodcasts, setLoadingPodcasts] = useState(false);
  const [podcastPopoverOpen, setPodcastPopoverOpen] = useState(false);

  // Speaker autocomplete states
  const [speakerSearchQuery, setSpeakerSearchQuery] = useState("");
  const [speakerSuggestions, setSpeakerSuggestions] = useState<SpeakerSuggestion[]>([]);
  const [loadingSpeakers, setLoadingSpeakers] = useState(false);
  const [speakerPopoverOpen, setSpeakerPopoverOpen] = useState(false); // bhaobashi
  
  // Force refresh trigger
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Fetch podcast suggestions
  useEffect(() => {
    if (!podcastSearchQuery || podcastSearchQuery.length < 2) {
      setPodcastSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingPodcasts(true);
      try {
        const response = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(podcastSearchQuery)}&limit=10`
        );
        const result = await response.json();
        
        if (result.success && result.data?.podcasts) {
          setPodcastSuggestions(
            result.data.podcasts.map((p: any) => ({
              id: p.id,
              name: p.name,
              slug: p.slug,
              image_url: p.image_url,
            }))
          );
        }
      } catch (error) {
        console.error("Error fetching podcast suggestions:", error);
      } finally {
        setLoadingPodcasts(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [podcastSearchQuery]);

  // Fetch speaker suggestions
  useEffect(() => {
    if (!speakerSearchQuery || speakerSearchQuery.length < 2) {
      setSpeakerSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingSpeakers(true);
      try {
        const queryParams = new URLSearchParams();
        
        // Determine if searching by X handle (starts with @) or by name
        if (speakerSearchQuery.startsWith("@")) {
          queryParams.append("x_handle", speakerSearchQuery);
        } else {
          queryParams.append("name", speakerSearchQuery);
        }

        const response = await fetch(`/api/v2/profiles/search?${queryParams.toString()}`);
        const result = await response.json();
        
        if (result.success && result.data) {
          setSpeakerSuggestions(
            result.data
              .filter((profile: any) => profile.x_handle) // Only show profiles with X handles
              .map((profile: any) => ({
                id: profile.id,
                first_name: profile.first_name,
                last_name: profile.last_name,
                x_handle: profile.x_handle,
                image_url: profile.image_url,
              }))
          );
        }
      } catch (error) {
        console.error("Error fetching speaker suggestions:", error);
      } finally {
        setLoadingSpeakers(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [speakerSearchQuery]);


  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedPodcast, selectedSpeaker]);

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (podcastDropdownRef.current && !podcastDropdownRef.current.contains(event.target as Node)) {
        setPodcastPopoverOpen(false);
      }
      if (speakerDropdownRef.current && !speakerDropdownRef.current.contains(event.target as Node)) {
        setSpeakerPopoverOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch nominations when filters or page changes (with abort controller for race condition prevention)
  useEffect(() => {
    const abortController = new AbortController();
    
    const fetchNominations = async () => {
      try {
        setLoading(true);
        setError(null);

        // Build base filter params
        const baseParams: Record<string, string> = {};
        if (selectedPodcast) {
          baseParams.podcast_id = selectedPodcast.id;
        }
        if (selectedSpeaker) {
          baseParams.x_handle = selectedSpeaker.x_handle;
        }

        // Fetch count and nominations in parallel
        const countParams = new URLSearchParams({
          ...baseParams,
          distinct_podcast: "true",
          distinct_x_handle: "true",
          distinct_voter: "false",
        });

        const nominationsParams = new URLSearchParams({
          ...baseParams,
          page_nominations: currentPage.toString(),
          limit_nominations: "10",
          group_by_podcast: "true",
          group_by_x_handle: "true",
          group_by_voter: "false",
          include_podcast: "true",
          include_nominee: "true",
          include_voter: "false",
          include_votes: "false",
        });

        const [countResponse, nominationsResponse] = await Promise.all([
          fetch(
            `/api/v2/podcast-nomination-votes/count?${countParams.toString()}`,
            { signal: abortController.signal }
          ),
          fetch(
            `/api/v2/podcast-nomination-votes/nominations?${nominationsParams.toString()}`,
            { signal: abortController.signal }
          ),
        ]);

        if (!nominationsResponse.ok) {
          throw new Error(`Failed to fetch nominations: ${nominationsResponse.statusText}`);
        }

        // Parse both responses
        const [countResult, result] = await Promise.all([
          countResponse.ok ? countResponse.json() : Promise.resolve({ success: false, data: { count: 0 } }),
          nominationsResponse.json(),
        ]);

        // Only update state if the request wasn't aborted
        if (!abortController.signal.aborted) {
          if (result.success && result.data) {
            setNominations(result.data.nominations || []);
            
            // Get total count from count response
            const totalCount = countResult?.data && countResult.data?.count 
              ? countResult.data.count
              : 0;
            
            // Set pagination from fetched count
            setPagination({
              total_count: totalCount,
              total_pages: Math.ceil(totalCount / 10),
              current_page: currentPage,
              items_per_page: 10,
            });
          } else {
            throw new Error(result.error || "Failed to fetch nominations");
          }
        }
      } catch (err) {
        // Ignore abort errors
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        
        console.error("Error fetching nominations:", err);
        setError(err instanceof Error ? err.message : "Failed to fetch nominations");
        toast({
          title: "Error",
          description: "Failed to load nominations. Please try again.",
          variant: "destructive",
        });
      } finally {
        if (!abortController.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchNominations();

    // Cleanup: abort the request if component unmounts or dependencies change
    return () => {
      abortController.abort();
    };
  }, [currentPage, selectedPodcast, selectedSpeaker, refreshTrigger]);

  // Retry function for error state
  const handleRetry = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handlePreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const handleNextPage = () => {
    if (currentPage < pagination.total_pages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const handleNominationClick = (nomination: UniqueNomination) => {
    const url = generatePodGuestUrl(
      nomination.podcast?.slug,
      nomination.x_handle
    );
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <Card className="border-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <Users className="h-6 w-6 text-primary" />
          Podcast Nominations
        </CardTitle>
        <CardDescription>
          View and manage all unique podcast nominations (podcast + speaker pairs)
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Podcast Search */}
          <div className="space-y-2 relative" ref={podcastDropdownRef}>
            <label className="text-sm font-medium text-muted-foreground">
              Search Podcast
            </label>
            {selectedPodcast ? (
              <div className="flex items-center gap-2 p-2 border rounded-md bg-muted/50">
                <Avatar className="h-6 w-6">
                  <AvatarImage src={selectedPodcast.image_url} alt={selectedPodcast.name} />
                  <AvatarFallback>
                    <Podcast className="h-3 w-3" />
                  </AvatarFallback>
                </Avatar>
                <span className="text-sm flex-1 truncate">{selectedPodcast.name}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedPodcast(null);
                    setPodcastSearchQuery("");
                  }}
                  className="h-6 w-6 p-0"
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Type to search podcasts..."
                    value={podcastSearchQuery}
                    onChange={(e) => {
                      setPodcastSearchQuery(e.target.value);
                      setPodcastPopoverOpen(true);
                    }}
                    onFocus={() => setPodcastPopoverOpen(true)}
                    className="pl-9"
                  />
                  {loadingPodcasts && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    </div>
                  )}
                </div>
                {podcastPopoverOpen && podcastSearchQuery && (
                  <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
                    {podcastSuggestions.length === 0 && !loadingPodcasts && (
                      <div className="p-4 text-sm text-muted-foreground text-center">
                        No podcasts found
                      </div>
                    )}
                    {podcastSuggestions.map((podcast) => (
                      <button
                        key={podcast.id}
                        onClick={() => {
                          setSelectedPodcast(podcast);
                          setPodcastPopoverOpen(false);
                          setPodcastSearchQuery("");
                        }}
                        className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={podcast.image_url} alt={podcast.name} />
                          <AvatarFallback>
                            <Podcast className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm truncate">{podcast.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Speaker Search */}
          <div className="space-y-2 relative" ref={speakerDropdownRef}>
            <label className="text-sm font-medium text-muted-foreground">
              Search Speaker
            </label>
            {selectedSpeaker ? (
              <div className="flex items-center gap-2 p-2 border rounded-md bg-muted/50">
                <Avatar className="h-6 w-6">
                  <AvatarImage src={selectedSpeaker.image_url} alt={selectedSpeaker.x_handle} />
                  <AvatarFallback>
                    <Users className="h-3 w-3" />
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {selectedSpeaker.first_name && selectedSpeaker.last_name
                      ? `${selectedSpeaker.first_name} ${selectedSpeaker.last_name}`
                      : selectedSpeaker.x_handle}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {selectedSpeaker.x_handle}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedSpeaker(null);
                    setSpeakerSearchQuery("");
                  }}
                  className="h-6 w-6 p-0"
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Type name or @handle..."
                    value={speakerSearchQuery}
                    onChange={(e) => {
                      setSpeakerSearchQuery(e.target.value);
                      setSpeakerPopoverOpen(true);
                    }}
                    onFocus={() => setSpeakerPopoverOpen(true)}
                    className="pl-9"
                  />
                  {loadingSpeakers && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    </div>
                  )}
                </div>
                {speakerPopoverOpen && speakerSearchQuery && (
                  <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
                    {speakerSuggestions.length === 0 && !loadingSpeakers && (
                      <div className="p-4 text-sm text-muted-foreground text-center">
                        No speakers found
                      </div>
                    )}
                    {speakerSuggestions.map((speaker) => (
                      <button
                        key={speaker.id}
                        onClick={() => {
                          setSelectedSpeaker(speaker);
                          setSpeakerPopoverOpen(false);
                          setSpeakerSearchQuery("");
                        }}
                        className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={speaker.image_url} alt={speaker.x_handle} />
                          <AvatarFallback>
                            <Users className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm truncate">
                            {speaker.first_name && speaker.last_name
                              ? `${speaker.first_name} ${speaker.last_name}`
                              : speaker.x_handle}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {speaker.x_handle}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Results Summary */}
        {!loading && (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
              Showing {nominations.length > 0 ? ((currentPage - 1) * pagination.items_per_page) + 1 : 0} to{" "}
              {Math.min(currentPage * pagination.items_per_page, pagination.total_count)} of{" "}
              {pagination.total_count} nominations
            </span>
          </div>
        )}

        {/* Table */}
        <div className="border rounded-md">
          {loading ? (
            <div className="p-8 space-y-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-12 w-12 rounded-full" />
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-[250px]" />
                    <Skeleton className="h-4 w-[200px]" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-8 text-center text-destructive">
              <p>{error}</p>
              <Button
                variant="outline"
                onClick={handleRetry}
                className="mt-4"
              >
                Retry
              </Button>
            </div>
          ) : nominations.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No nominations found</p>
              {(selectedPodcast || selectedSpeaker) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedPodcast(null);
                    setSelectedSpeaker(null);
                    setPodcastSearchQuery("");
                    setSpeakerSearchQuery("");
                  }}
                  className="mt-4"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[300px]">Podcast</TableHead>
                  <TableHead className="w-[250px]">Speaker</TableHead>
                  <TableHead className="w-[100px] text-center">Votes</TableHead>
                  <TableHead className="w-[100px] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {nominations.map((nomination) => (
                  <TableRow key={`${nomination.podcast_id}-${nomination.x_handle}`}>
                    {/* Podcast */}
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10">
                          <AvatarImage
                            src={nomination.podcast?.image_url}
                            alt={nomination.podcast?.name}
                          />
                          <AvatarFallback>
                            <Podcast className="h-5 w-5" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col">
                          <span className="font-medium text-sm">
                            {nomination.podcast?.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {nomination.podcast?.slug}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* Speaker */}
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarImage
                            src={nomination.nominee?.image_url}
                            alt={nomination.x_handle}
                          />
                          <AvatarFallback>
                            <Users className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col">
                          <span className="font-medium text-sm">
                            {nomination.nominee 
                              ? `${nomination.nominee.first_name || ""} ${nomination.nominee.last_name || ""}`.trim() || nomination.x_handle
                              : nomination.x_handle}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {nomination.x_handle}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* Votes Count */}
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="font-mono">
                        {nomination.votes_count}
                      </Badge>
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleNominationClick(nomination)}
                          className="h-8 w-8 p-0"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                        <AdminToolsMenu
                          podcast={{
                            id: nomination.podcast_id,
                            name: nomination.podcast?.name || "",
                            slug: nomination.podcast?.slug || "",
                            image_url: nomination.podcast?.image_url,
                          }}
                          speaker={{
                            x_handle: nomination.x_handle,
                            first_name: nomination.nominee?.first_name,
                            last_name: nomination.nominee?.last_name,
                            image_url: nomination.nominee?.image_url,
                          }}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Pagination */}
        {!loading && nominations.length > 0 && (
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePreviousPage}
              disabled={currentPage === 1}
            >
              <ChevronLeft className="h-4 w-4 mr-1" />
              Previous
            </Button>

            <div className="text-sm text-muted-foreground">
              Page {currentPage} of {pagination.total_pages}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleNextPage}
              disabled={currentPage === pagination.total_pages}
            >
              Next
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

