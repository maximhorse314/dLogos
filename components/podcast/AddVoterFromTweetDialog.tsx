import React, { useState, useMemo, useEffect } from "react";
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
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Loader2, Plus, X, Search } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { Profile } from "@/interfaces/petition";
import { useAccessToken } from "@/hooks/useAccessToken";
import { VoterAddResultsModal, VoterAddResult } from "./VoterAddResultsModal";
import { AddVoterSchema } from "@/schemas/podcast";
import { extractTweetUsername, formatTwitterHandle } from "@/utils/utils";
import useSWR from "swr";
import { SWR_KEYS } from "@/utils/swrKeys";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { ScrollArea } from "@/components/ui/scroll-area";

// API Request Helpers

interface TweetBatchResult {
  success: boolean;
  data?: {
    success?: boolean;
    data?: {
      results?: Array<{ nomineeHandle: string; success: boolean; error?: string }>;
      nominationUrls?: string[];
    };
    error?: string;
  };
  error?: string;
  batch: VoteData[];
}

interface TweetVoteSummary {
  allResults: Array<{ nominee: string; success: boolean; error?: string }>;
  allNominationUrls: Set<string>;
  successCount: number;
  errors: Array<{ nominee: string; error?: string }>;
}

/**
 * Sends a single batch of votes to the API
 */
const sendTweetVoteBatch = async (
  batch: VoteData[],
  podcastId: string,
  accessToken: string | null
): Promise<TweetBatchResult> => {
  if (!accessToken) {
    return {
      success: false,
      error: "Authentication token not available",
      batch,
    };
  }

  try {
    const response = await fetch("/api/v2/add-voters", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        podcastId,
        votes: batch,
      }),
    });

    const data = await response.json();
    return { success: true, data, batch };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Network error",
      batch,
    };
  }
};

/**
 * Processes all votes in parallel batches
 */
const processTweetVotesInBatches = async (
  allVotes: VoteData[],
  podcastId: string,
  accessToken: string | null,
  batchSize: number
): Promise<PromiseSettledResult<TweetBatchResult>[]> => {
  const batches: VoteData[][] = [];
  
  // Split votes into batches
  for (let i = 0; i < allVotes.length; i += batchSize) {
    batches.push(allVotes.slice(i, i + batchSize));
  }
  
  // Process all batches in parallel
  const batchPromises = batches.map(batch => 
    sendTweetVoteBatch(batch, podcastId, accessToken)
  );

  return Promise.allSettled(batchPromises);
};

/**
 * Aggregates results from all batch API calls
 */
const aggregateTweetVoteResults = (
  batchResults: PromiseSettledResult<TweetBatchResult>[]
): TweetVoteSummary => {
  const allResults: Array<{ nominee: string; success: boolean; error?: string }> = [];
  const allNominationUrls = new Set<string>();

  for (const result of batchResults) {
    // Handle rejected promises (shouldn't happen but handle gracefully)
    if (result.status === 'rejected') {
      console.error("Unexpected batch rejection:", result.reason);
      continue;
    }

    const batchResult = result.value;

    // Handle network/request errors
    if (!batchResult.success || batchResult.error) {
      batchResult.batch.forEach((vote) => {
        allResults.push({
          nominee: vote.nominee,
          success: false,
          error: batchResult.error,
        });
      });
      continue;
    }

    const { data, batch } = batchResult;

    // Handle API error responses
    if (!data?.success || !data?.data) {
      batch.forEach((vote) => {
        allResults.push({
          nominee: vote.nominee,
          success: false,
          error: data?.error || "Unknown error",
        });
      });
      continue;
    }

    // Process successful results
    if (data.data.results) {
      data.data.results.forEach((r) => {
        allResults.push({
          nominee: r.nomineeHandle,
          success: r.success,
          error: r.error,
        });
      });
    }
    
    // Collect nomination URLs
    if (data.data.nominationUrls) {
      data.data.nominationUrls.forEach((url) => allNominationUrls.add(url));
    }
  }

  const errors = allResults.filter(r => !r.success);
  const successCount = allResults.filter(r => r.success).length;

  return { allResults, allNominationUrls, successCount, errors };
};

/**
 * Formats aggregated results into VoterAddResult format
 */
const formatTweetVoteResult = (
  podcastSlug: string,
  tweetUrl: string,
  nominees: string[],
  summary: TweetVoteSummary
): VoterAddResult => {
  const { errors, allNominationUrls } = summary;
  const allSuccess = errors.length === 0;

  return {
    podcastSlug,
    tweetUrl,
    nominees,
    success: allSuccess,
    error: errors.length > 0 
      ? errors.map(e => `${e.nominee}: ${e.error}`).join("; ") 
      : undefined,
    nominationUrls: Array.from(allNominationUrls),
  };
};

/**
 * Shows appropriate toast notification based on results
 */
const showTweetVoteResultToast = (successCount: number, totalCount: number) => {
  if (successCount === totalCount) {
    toast({
      title: "Success!",
      description: `Successfully added ${totalCount} vote(s)`,
    });
  } else if (successCount > 0) {
    toast({
      title: "Partial Success",
      description: `${successCount} of ${totalCount} votes added successfully. Click 'View Results' for details.`,
      variant: "destructive",
    });
  } else {
    toast({
      title: "Failed",
      description: "All votes failed to be added. Click 'View Results' for details.",
      variant: "destructive",
    });
  }
};

/**
 * Formats Zod validation errors into user-friendly messages
 */
const formatValidationErrors = (issues: any[]): string[] => {
  return issues.map(issue => {
    const path = issue.path.join(".");
    const message = issue.message;
    
    // Extract nominee index from path (e.g., "votes.0.nominee" -> "Nominee 1")
    const nomineeMatch = path.match(/votes\.(\d+)\.(\w+)/);
    if (nomineeMatch) {
      const index = parseInt(nomineeMatch[1]) + 1;
      const field = nomineeMatch[2];
      
      if (field === "nominee") {
        return `Nominee ${index}: ${message}`;
      } else if (field === "voter") {
        return `Voter (from tweet): ${message}`;
      } else if (field === "tweetUrl") {
        return `Tweet URL: ${message}`;
      } else {
        // Unknown field in votes array
        return `Nominee ${index} (${field}): ${message}`;
      }
    }
    
    // Check for top-level fields
    if (path === "podcastId") {
      return `Podcast: ${message}`;
    }
    
    // For any other path, just return the message without the path
    return message;
  });
};

interface AddVoterFromTweetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcast?: Podcast;
}

interface NomineeData {
  id: string;
  xHandle: string;
}

interface VoteData {
  nominee: string;
  voter: string;
  tweetUrl?: string;
}

export function AddVoterFromTweetDialog({
  open,
  onOpenChange,
  podcast: initialPodcast,
}: AddVoterFromTweetDialogProps) {
  const [selectedPodcast, setSelectedPodcast] = useState<Podcast | null>(initialPodcast || null);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [tweetUrl, setTweetUrl] = useState("");
  const [nominees, setNominees] = useState<NomineeData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<VoterAddResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const { accessToken, isLoading: isTokenLoading } = useAccessToken();
  const dropdownRef = React.useRef<HTMLDivElement>(null); 

  useEffect(() => {
    if (open && initialPodcast) {
      setSelectedPodcast(initialPodcast);
    }
  }, [open, initialPodcast]);

  // Debounce search term
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };

    if (isDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isDropdownOpen]);

  // SWR fetcher
  const fetcher = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Failed to fetch");
    return res.json();
  };

  // Build SWR key only when searching
  const podcastsKey = useMemo(() => {
    if (!debouncedSearch) return null as unknown as string;
    return SWR_KEYS.podcasts({ limit: 8, search: debouncedSearch });
  }, [debouncedSearch]);

  const { data: searchData, isLoading: isSearching } = useSWR(podcastsKey, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 30000,
  });

  const searchResults: Podcast[] = useMemo(() => {
    if (!searchData?.success) return [];
    if (Array.isArray(searchData?.data)) return searchData.data;
    return searchData?.data?.podcasts || [];
  }, [searchData]);

  // Fallback: when search service is unavailable, fetch popular and filter client-side
  const popularKey = useMemo(() => {
    if (!debouncedSearch) return null as unknown as string;
    const searchUnavailable = searchData && searchData.success === false;
    const noResults = searchData && searchData.success === true && searchResults.length === 0;
    return (searchUnavailable || noResults) ? SWR_KEYS.podcasts({ limit: 100, sortBy: "popularity" }) : null;
  }, [debouncedSearch, searchData, searchResults.length]);

  const { data: popularData } = useSWR(popularKey, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
    dedupingInterval: 60000,
  });

  const fallbackResults: Podcast[] = useMemo(() => {
    if (!popularData?.success) return [];
    const list = Array.isArray(popularData.data) ? popularData.data : popularData.data?.podcasts || [];
    const term = debouncedSearch.toLowerCase();
    return list.filter((p: Podcast) =>
      (p.name || "").toLowerCase().includes(term) ||
      (p.slug || "").toLowerCase().includes(term)
    ).slice(0, 8);
  }, [popularData, debouncedSearch]);

  // Helper function to validate form inputs
  const validateForm = () => {
    if (!selectedPodcast) {
      toast({
        title: "Error",
        description: "Please select a podcast first.",
        variant: "destructive",
      });
      return null;
    }
    
    if (!accessToken) {
      toast({
        title: "Error",
        description: "Authentication required. Please log in and try again.",
        variant: "destructive",
      });
      return null;
    }

    // Extract voter handle from tweet URL
    const tweetUsername = extractTweetUsername(tweetUrl.trim());
    const voterHandle = tweetUsername ? formatTwitterHandle(tweetUsername) : null;

    if (!voterHandle) {
      toast({
        title: "Validation Error",
        description: "Unable to extract voter handle from tweet URL. Please provide a valid tweet URL.",
        variant: "destructive",
      });
      return null;
    }

    // Format nominees array
    const formattedNominees = nominees
      .map(nominee => formatTwitterHandle(nominee.xHandle))
      .filter((handle): handle is string => handle !== null);

    if (formattedNominees.length === 0) {
      toast({
        title: "Validation Error",
        description: "Please provide at least one nominee.",
        variant: "destructive",
      });
      return null;
    }

    return { voterHandle, formattedNominees };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate nominees first (client-side)
    const nomineeValidation = validateNominees();
    if (!nomineeValidation.valid) {
      toast({
        title: "Invalid Nominee Handles",
        description: (
          <div className="space-y-1">
            {nomineeValidation.errors.map((error, idx) => (
              <div key={idx} className="text-sm">{error}</div>
            ))}
          </div>
        ),
        variant: "destructive",
      });
      return;
    }

    const validation = validateForm();
    if (!validation || !selectedPodcast) return;

    const { voterHandle, formattedNominees } = validation;
    const podcast = selectedPodcast; // Store reference for closure
    setIsLoading(true);

    try {
      // Prepare all votes
      const allVotes: VoteData[] = formattedNominees.map((nominee) => ({
        nominee,
        voter: voterHandle,
        ...(tweetUrl.trim() && { tweetUrl: tweetUrl.trim() }),
      }));

      // Validate using schema (check first chunk)
      const firstChunk = allVotes.slice(0, 100);
      const validationResult = AddVoterSchema.safeParse({
        podcastId: podcast.id,
        votes: firstChunk,
      });
      
      // Handle validation errors early
      if (!validationResult.success) {
        const formattedErrors = formatValidationErrors(validationResult.error.issues);
        
        toast({
          title: "Validation Error",
          description: (
            <div className="space-y-1 max-h-[200px] overflow-y-auto">
              {formattedErrors.map((error, idx) => (
                <div key={idx} className="text-sm">{error}</div>
              ))}
            </div>
          ),
          variant: "destructive",
        });
        
        const failedResults: VoterAddResult[] = [{
          podcastSlug: podcast.slug || podcast.id,
          tweetUrl: tweetUrl.trim(),
          nominees: formattedNominees,
          success: false,
          error: formattedErrors.join("; "),
          nominationUrls: [],
        }];
        
        setResults(failedResults);
        setShowResults(true);
        return;
      }

      // Process votes in batches of 100 (API limit) in parallel
      const BATCH_SIZE = 100;
      const batchResults = await processTweetVotesInBatches(allVotes, podcast.id, accessToken, BATCH_SIZE);
      const voteSummary = aggregateTweetVoteResults(batchResults);
      
      const result = formatTweetVoteResult(
        podcast.slug || podcast.id,
        tweetUrl.trim(),
        formattedNominees,
        voteSummary
      );

      setResults([result]);
      showTweetVoteResultToast(voteSummary.successCount, formattedNominees.length);
      setShowResults(true);
    } catch (error) {
      console.error("Error sending add voter from tweet request:", error);
      const errorResult: VoterAddResult = {
        podcastSlug: podcast.slug,
        tweetUrl: tweetUrl.trim(),
        nominees: formattedNominees,
        success: false,
        error: error instanceof Error ? error.message : "Network error",
      };
      setResults([errorResult]);
      
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to send request. Click 'View Results' for details.",
        variant: "destructive",
      });
      
      // Show results modal even on error
      setShowResults(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    if (!isLoading) {
      setTweetUrl("");
      setNominees([]);
      setSelectedPodcast(initialPodcast || null);
      setSearchTerm("");
      setIsDropdownOpen(false);
      onOpenChange(false);
    }
  };

  const handleResultsClose = () => {
    setShowResults(false);
    setTweetUrl("");
    setNominees([]);
    setSelectedPodcast(initialPodcast || null);
    setSearchTerm("");
    setIsDropdownOpen(false);
    onOpenChange(false);
  };

  const addNominee = () => {
    const newNominee: NomineeData = {
      id: `nominee-${Date.now()}`,
      xHandle: "",
    };
    setNominees([...nominees, newNominee]);
  };

  const removeNominee = (id: string) => {
    setNominees(nominees.filter(nominee => nominee.id !== id));
  };

  const handleNomineeChange = (id: string, value: string) => {
    setNominees(nominees.map(nominee => 
      nominee.id === id ? { ...nominee, xHandle: value } : nominee
    ));
  };

  // Validate a single nominee handle
  const isNomineeHandleValid = (handle: string): boolean => {
    const trimmed = handle.trim();
    
    if (!trimmed) return true; // Empty is valid (optional)
    if (!trimmed.startsWith('@')) return false;
    
    const handleWithoutAt = trimmed.substring(1);
    if (handleWithoutAt.length < 1 || handleWithoutAt.length > 15) return false;
    if (!/^[a-zA-Z0-9_]+$/.test(handleWithoutAt)) return false;
    
    return true;
  };

  // Validate all nominee handles
  const validateNominees = (): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];
    
    nominees.forEach((nominee, index) => {
      const handle = nominee.xHandle.trim();
      
      if (!handle) {
        return; // Skip empty handles (optional nominees)
      }

      // Check if handle starts with @
      if (!handle.startsWith('@')) {
        errors.push(`Nominee ${index + 1}: Handle must start with @`);
        return;
      }

      // Check handle length (Twitter allows max 15 characters after @)
      const handleWithoutAt = handle.substring(1);
      if (handleWithoutAt.length < 1) {
        errors.push(`Nominee ${index + 1}: Handle cannot be just @`);
      } else if (handleWithoutAt.length > 15) {
        errors.push(`Nominee ${index + 1}: Handle too long (max 15 characters after @). Current: ${handleWithoutAt.length}`);
      }

      // Check if handle contains only valid characters
      if (!/^[a-zA-Z0-9_]+$/.test(handleWithoutAt)) {
        errors.push(`Nominee ${index + 1}: Handle can only contain letters, numbers, and underscores`);
      }
    });

    return { valid: errors.length === 0, errors };
  };

  const handlePodcastSelect = (podcast: Podcast) => {
    setSelectedPodcast(podcast);
    setIsDropdownOpen(false);
    setSearchTerm("");
  };

  const handlePodcastDeselect = () => {
    setSelectedPodcast(null);
    setSearchTerm("");
    setIsDropdownOpen(false);
  };

  return (
    <>
      <VoterAddResultsModal
        open={showResults}
        onOpenChange={setShowResults}
        results={results}
        onClose={handleResultsClose}
      />
      
      <Dialog open={open && !showResults} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[700px] max-h-[85vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>Add Voters from Tweet</DialogTitle>
          <DialogDescription>
            Search for a podcast and add voters by providing a tweet URL containing nomination information.
          </DialogDescription>
        </DialogHeader>
        
        <ScrollArea className="flex-1 -mx-6 px-6">
          <form onSubmit={handleSubmit} className="flex flex-col gap-y-6 pr-4">
            {/* Podcast Selection */}
            <div className="space-y-2">
              <Label htmlFor="podcast-search">Podcast</Label>
              {selectedPodcast ? (
                <div className="flex items-center gap-3 p-3 border rounded-md bg-muted/20">
                  <div className="w-10 h-10 rounded overflow-hidden bg-muted flex-shrink-0">
                    <PodcastImage src={selectedPodcast.image_url || ""} alt={selectedPodcast.name || "Podcast"} width={40} height={40} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{selectedPodcast.name}</div>
                    {selectedPodcast.slug && (
                      <div className="text-xs text-muted-foreground truncate">{selectedPodcast.slug}</div>
                    )}
                  </div>
                  {/* Only show cancel button if podcast was not preselected */}
                  {!initialPodcast && (
                    <Button 
                      type="button" 
                      variant="ghost" 
                      size="sm" 
                      onClick={handlePodcastDeselect}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ) : (
                /* Only show search if podcast was not preselected */
                !initialPodcast && (
                  <div className="relative" ref={dropdownRef}>
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                    <Input
                      id="podcast-search"
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        if (e.target.value.trim()) {
                          setIsDropdownOpen(true);
                        } else {
                          setIsDropdownOpen(false);
                        }
                      }}
                      onFocus={() => {
                        if (searchTerm.trim()) {
                          setIsDropdownOpen(true);
                        }
                      }}
                      placeholder="Type to search podcasts"
                      className="pl-9"
                      disabled={isLoading || isTokenLoading}
                    />
                    {isDropdownOpen && searchTerm.trim() && (
                      <div className="absolute z-50 mt-2 w-full bg-popover border border-border rounded-md shadow-md max-h-80 overflow-auto">
                        {/* Show placeholder when not searching yet */}
                        {!debouncedSearch && (
                          <div className="py-6 text-center text-sm text-muted-foreground">Start typing to search</div>
                        )}

                        {/* Show loading state */}
                        {debouncedSearch && isSearching && (
                          <div className="py-6 flex items-center justify-center text-sm text-muted-foreground">
                            <Loader2 className="w-4 h-4 animate-spin mr-2" /> Searching...
                          </div>
                        )}

                        {/* Show no results message */}
                        {debouncedSearch && !isSearching && searchResults.length === 0 && fallbackResults.length === 0 && (
                          <div className="py-6 text-center text-sm text-muted-foreground">No podcasts found</div>
                        )}

                        {/* Happy path: Show results */}
                        {debouncedSearch && !isSearching && (searchResults.length > 0 || fallbackResults.length > 0) && (
                          <div className="py-1">
                            {(searchResults.length ? searchResults : fallbackResults).map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handlePodcastSelect(p)}
                                className="w-full flex items-center gap-3 px-3 py-2 hover:bg-accent text-left"
                              >
                                <div className="w-10 h-10 rounded overflow-hidden bg-muted flex-shrink-0">
                                  <PodcastImage src={p.image_url || ""} alt={p.name || "Podcast"} width={40} height={40} className="w-full h-full object-cover" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-medium truncate">{p.name}</div>
                                  {p.categories?.length ? (
                                    <div className="text-xs text-muted-foreground truncate">{p.categories.slice(0,2).join(", ")}</div>
                                  ) : null}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>

          {/* Tweet URL Input */}
          <div className="space-y-2">
            <Label htmlFor="tweet-url">Tweet URL</Label>
            <Input
              id="tweet-url"
              type="url"
              placeholder="https://x.com/username/status/1234567890"
              value={tweetUrl}
              onChange={(e) => setTweetUrl(e.target.value)}
              disabled={isLoading || isTokenLoading}
              className="w-full"
            />
          </div>

          {/* Nominees Section */}
          <div className="flex flex-col gap-y-3">
            <Label>Nominees (Optional)</Label>
            
            {nominees.length > 0 && (
              <div className="space-y-3">
                {nominees.map((nominee, index) => {
                  const isInvalid = nominee.xHandle.trim() && !isNomineeHandleValid(nominee.xHandle);
                  const handleLength = nominee.xHandle.startsWith('@') 
                    ? nominee.xHandle.substring(1).length 
                    : 0;
                  const showLengthWarning = handleLength > 15;

                  return (
                    <div key={nominee.id} className="flex items-center gap-2">
                      <div className="flex-1 space-y-1">
                        <Input
                          placeholder="@username (max 15 characters)"
                          value={nominee.xHandle}
                          onChange={(e) => handleNomineeChange(nominee.id, e.target.value)}
                          disabled={isLoading || isTokenLoading}
                          className={`w-full ${isInvalid ? 'border-destructive focus-visible:ring-destructive' : ''}`}
                        />
                        {showLengthWarning && (
                          <p className="text-xs text-destructive">
                            Too long: {handleLength}/15 characters
                          </p>
                        )}
                        {isInvalid && !showLengthWarning && (
                          <p className="text-xs text-destructive">
                            Invalid handle format (letters, numbers, underscores only)
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeNominee(nominee.id)}
                        disabled={isLoading || isTokenLoading}
                        className="h-10 w-10 p-0 flex-shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
            
            {/* Add Nominee Button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addNominee}
              disabled={isLoading || isTokenLoading}
              className="h-9 w-full"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add Nominee
            </Button>
          </div>
        </form>
        </ScrollArea>

        <DialogFooter className="flex-shrink-0 border-t pt-4">
          <div className="flex gap-2 w-full justify-between">
            <div>
              {results.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowResults(true)}
                >
                  View Results
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button 
                onClick={handleSubmit}
                disabled={isLoading || !tweetUrl.trim() || !selectedPodcast || isTokenLoading || !accessToken}
              >
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isLoading ? "Processing" : "Send Request"}
              </Button>
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
