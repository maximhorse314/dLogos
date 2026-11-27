"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "@/components/ui/use-toast";
import { Loader2, Users, Podcast, Search } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAccessToken } from "@/hooks/useAccessToken";
import type { Profile } from "@/interfaces/petition";
import type { PodcastBase } from "@/interfaces/podcast";
import { formatTwitterHandle } from "@/utils/utils";


interface BatchApiResult {
  success: boolean;
  data?: {
    results?: Array<{ success: boolean; voterHandle?: string; error?: string }>;
    nominationUrls?: string[];
  };
  error?: string;
}

interface BatchRequestResult {
  status: 'fulfilled' | 'rejected';
  value?: { status: 'fulfilled'; value: BatchApiResult; batch: any[] };
  reason?: { reason: string; batch: any[] };
}

interface VoteSummary {
  totalSuccessCount: number;
  totalFailCount: number;
  allErrors: string[];
  allNominationUrls: Set<string>;
}

/**
 * Sends a single batch of votes to the API
 */
const sendVoteBatch = async (
  batch: any[],
  podcastId: string,
  accessToken: string | null
): Promise<{ status: 'fulfilled' | 'rejected'; value?: BatchApiResult; batch: any[]; reason?: string }> => {
  if (!accessToken) {
    return {
      status: 'rejected',
      reason: "Authentication token not available",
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

    const result = await response.json();
    return { status: 'fulfilled', value: result, batch };
  } catch (error) {
    return {
      status: 'rejected',
      reason: error instanceof Error ? error.message : "Network error",
      batch,
    };
  }
};

/**
 * Processes all votes in parallel batches
 */
const processVotesInBatches = async (
  allVotes: any[],
  podcastId: string,
  accessToken: string | null,
  batchSize: number
): Promise<PromiseSettledResult<any>[]> => {
  const totalBatches = Math.ceil(allVotes.length / batchSize);
  
  const batchPromises = Array.from({ length: totalBatches }, (_, batchIndex) => {
    const startIndex = batchIndex * batchSize;
    const endIndex = Math.min(startIndex + batchSize, allVotes.length);
    const batch = allVotes.slice(startIndex, endIndex);
    
    return sendVoteBatch(batch, podcastId, accessToken);
  });

  return Promise.allSettled(batchPromises);
};

/**
 * Aggregates results from all batch API calls
 */
const aggregateVoteResults = (batchResults: PromiseSettledResult<any>[]): VoteSummary => {
  let totalSuccessCount = 0;
  let totalFailCount = 0;
  const allErrors: string[] = [];
  const allNominationUrls = new Set<string>();

  for (const result of batchResults) {
    if (result.status === 'fulfilled') {
      const batchResult = result.value;
      
      if (batchResult.status === 'fulfilled') {
        const { value: apiResult, batch } = batchResult;
        
        if (apiResult.success && apiResult.data) {
          // Process individual vote results
          if (apiResult.data.results) {
            apiResult.data.results.forEach((voteResult: any) => {
              if (voteResult.success) {
                totalSuccessCount++;
              } else {
                totalFailCount++;
                allErrors.push(`${voteResult.voterHandle}: ${voteResult.error || "Unknown error"}`);
              }
            });
          }
          
          // Collect nomination URLs
          if (apiResult.data.nominationUrls) {
            apiResult.data.nominationUrls.forEach((url: string) => allNominationUrls.add(url));
          }
        } else {
          // API returned error response
          totalFailCount += batch.length;
          allErrors.push(apiResult.message || apiResult.error || "Unknown error");
        }
      } else {
        // Network/request error
        const { reason, batch } = batchResult;
        totalFailCount += batch.length;
        allErrors.push(`Batch failed: ${reason}`);
      }
    }
  }

  return { totalSuccessCount, totalFailCount, allErrors, allNominationUrls };
};

interface AddVotesForNominationProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcast: Pick<PodcastBase, "id" | "name" | "slug" | "image_url">;
  speaker: Pick<Profile, "first_name" | "last_name" | "image_url"> & { x_handle: string };
  onSuccess?: () => void;
}

/**
 * Handles UI updates and notifications after vote submission
 */
const createVoteResultHandler = (
  setVoterInput: (value: string) => void,
  setTweetUrls: (value: Record<string, string>) => void,
  onOpenChange: (open: boolean) => void,
  onSuccess?: () => void
) => {
  return (summary: VoteSummary, speakerHandle: string, podcastName: string) => {
    const { totalSuccessCount, totalFailCount, allErrors } = summary;

    if (totalSuccessCount > 0) {
      let description = `Successfully added ${totalSuccessCount} vote(s) for ${speakerHandle} on ${podcastName}`;
      
      if (totalFailCount > 0) {
        description += `\n\n${totalFailCount} handle(s) failed. Check console for details.`;
        console.error("Failed handles:", allErrors);
      }
      
      toast({
        title: totalFailCount === 0 ? "Votes Added Successfully" : "Partially Successful",
        description,
        variant: totalFailCount === 0 ? "default" : "default",
      });
      
      // Reset state
      setVoterInput("");
      setTweetUrls({});
      onOpenChange(false);
      
      // Trigger refresh in parent
      onSuccess?.();
    } else {
      toast({
        title: "All Votes Failed",
        description: `Failed to add any votes. ${allErrors[0] || "Please try again."}`,
        variant: "destructive",
      });
    }
  };
};

export function AddVotesForNomination({
  open,
  onOpenChange,
  podcast,
  speaker,
  onSuccess,
}: AddVotesForNominationProps) {
  const { accessToken, isLoading: isTokenLoading } = useAccessToken();
  const [voterInput, setVoterInput] = useState("");
  const [voterSuggestions, setVoterSuggestions] = useState<Profile[]>([]);
  const [loadingVoters, setLoadingVoters] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // map: handle -> tweetUrl (only for handles that came from tweet URLs)
  const [tweetUrls, setTweetUrls] = useState<Record<string, string>>({});

  // Create result handler with state setters
  const handleVoteSubmissionResults = createVoteResultHandler(
    setVoterInput,
    setTweetUrls,
    onOpenChange,
    onSuccess
  );

  // Get the current handle being typed (after the last comma)
  const getCurrentHandle = (input: string): string => {
    const handles = input.split(",");
    return handles[handles.length - 1].trim();
  };

  // Extract handles from text (URLs or direct @handles)
  const extractHandles = (text: string): string[] => {
    const handles = new Set<string>();
    
    // Extract from tweet URLs: x.com/username/status/123
    const tweetUrlRegex = /x\.com\/([a-zA-Z0-9_]+)\/status\/\d+/gi;
    let match;
    while ((match = tweetUrlRegex.exec(text)) !== null) {
      const handle = formatTwitterHandle(match[1]);
      if (handle) handles.add(handle);
    }
    
    // Extract from profile URLs: x.com/username
    const profileUrlRegex = /x\.com\/([a-zA-Z0-9_]+)/gi;
    profileUrlRegex.lastIndex = 0;
    while ((match = profileUrlRegex.exec(text)) !== null) {
      const handle = formatTwitterHandle(match[1]);
      if (handle) handles.add(handle);
    }
    
    // Extract direct @handles
    const handleRegex = /@([a-zA-Z0-9_]+)/g;
    while ((match = handleRegex.exec(text)) !== null) {
      const handle = formatTwitterHandle(match[0]);
      if (handle) handles.add(handle);
    }
    
    return Array.from(handles);
  };

  // Extract tweet URLs: handle -> tweetUrl
  const extractTweetUrls = (text: string): Record<string, string> => {
    const urls: Record<string, string> = {};
    // Capture groups: [0]=full match, [1]=username, [2]=statusId
    const tweetUrlRegex = /(?:https?:\/\/)?(?:www\.)?x\.com\/([a-zA-Z0-9_]+)\/status\/(\d+)/gi;
    
    let match;
    while ((match = tweetUrlRegex.exec(text)) !== null) {
      const username = match[1];
      const statusId = match[2];
      // Reconstruct full URL
      const tweetUrl = `https://x.com/${username}/status/${statusId}`;
      const handle = formatTwitterHandle(username);
      if (handle) {
        urls[handle] = tweetUrl;
      }
    }
    
    return urls;
  };

  // Handle paste: extract handles and tweet URLs, replace with handles
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    
    const pastedText = e.clipboardData.getData("text/plain");
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentValue = voterInput;
    
    const extractedHandles = extractHandles(pastedText);
    const extractedTweetUrls = extractTweetUrls(pastedText);
    
    if (extractedHandles.length > 0) {
      // Store tweet URLs
      setTweetUrls(prev => ({ ...prev, ...extractedTweetUrls }));
      
      // Replace pasted content with handles
      const newValue = 
        currentValue.substring(0, start) + 
        extractedHandles.join(", ") + 
        currentValue.substring(end);
      
      setVoterInput(newValue);
      
      // Set cursor position
      setTimeout(() => {
        const newCursorPos = start + extractedHandles.join(", ").length;
        textarea.setSelectionRange(newCursorPos, newCursorPos);
      }, 0);
    } else {
      toast({
        title: "No Valid URLs or Handles",
        description: "The pasted content doesn't contain any valid X URLs or handles.",
        variant: "destructive",
      });
    }
  };

  // Fetch voter suggestions for the current handle being typed
  useEffect(() => {
    const currentHandle = getCurrentHandle(voterInput);
    
    if (!currentHandle || currentHandle.length < 2) {
      setVoterSuggestions([]);
      setSuggestionsOpen(false);
      return;
    }

    const abortController = new AbortController();
    
    const timer = setTimeout(async () => {
      setLoadingVoters(true);
      try {
        const queryParams = new URLSearchParams();
        
        // Determine if searching by X handle (starts with @) or by name
        if (currentHandle.startsWith("@")) {
          queryParams.append("x_handle", currentHandle);
        } else {
          queryParams.append("name", currentHandle);
        }
        
        // Disable auto-creation of profiles when searching from this component
        queryParams.append("skipAutoCreate", "true");

        const response = await fetch(`/api/v2/profiles/search?${queryParams.toString()}`, {
          signal: abortController.signal,
        });

        const result = await response.json();
        
        if (result.success && result.data) {
          const profiles = result.data
            .filter((profile: any) => profile.x_handle) // Only show profiles with X handles
            .map((profile: any) => ({
              id: profile.id,
              first_name: profile.first_name,
              last_name: profile.last_name,
              x_handle: profile.x_handle,
              image_url: profile.image_url,
            }));
          
          setVoterSuggestions(profiles);
          setSuggestionsOpen(profiles.length > 0);
        }
      } catch (error) {
        // Ignore abort errors
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        console.error("Error fetching voter suggestions:", error);
      } finally {
        setLoadingVoters(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      abortController.abort();
    };
  }, [voterInput]);


  // Handle input change
  const handleInputChange = (value: string) => {
    setVoterInput(value);
  };

  const handleSelectVoter = (voter: Profile) => {
    // Check if voter has x_handle
    if (!voter.x_handle) {
      toast({
        title: "Invalid Selection",
        description: "Selected profile does not have an X handle.",
        variant: "destructive",
      });
      return;
    }

    // Replace the current handle being typed with the selected voter's handle
    const handles = voterInput.split(",");
    handles[handles.length - 1] = voter.x_handle;
    
    // Add comma and space after selection for easy continuation
    setVoterInput(handles.join(", ") + ", ");
    setSuggestionsOpen(false);
  };

  const handleSubmit = async () => {
    const trimmedInput = voterInput.trim();
    
    if (!trimmedInput) {
      toast({
        title: "No Voters Entered",
        description: "Please enter at least one voter handle.",
        variant: "destructive",
      });
      return;
    }

    if (!accessToken) {
      toast({
        title: "Authentication Required",
        description: "Please log in to add votes.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    
    try {
      // Parse handles from input (comma-separated)
      const handles = trimmedInput
        .split(",")
        .map(h => formatTwitterHandle(h.trim()))
        .filter((h): h is string => !!h);

      if (handles.length === 0) {
        toast({
          title: "No Valid Handles",
          description: "Please enter at least one valid handle.",
          variant: "destructive",
        });
        setSubmitting(false);
        return;
      }

      // Prepare all votes
      const allVotes = handles.map((voterHandle) => ({
        nominee: speaker.x_handle,
        voter: voterHandle,
        ...(tweetUrls[voterHandle] && { tweetUrl: tweetUrls[voterHandle] }),
      }));

      // Process votes in batches in parallel for better performance
      const BATCH_SIZE = 100; // API limit
      const batchResults = await processVotesInBatches(allVotes, podcast.id, accessToken, BATCH_SIZE);
      const voteSummary = aggregateVoteResults(batchResults);

      // Display results and handle UI updates
      handleVoteSubmissionResults(voteSummary, speaker.x_handle, podcast.name);
    } catch (error) {
      console.error("Error adding votes:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to add votes. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setVoterInput("");
    setTweetUrls({});
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Add Votes</DialogTitle>
          <DialogDescription>
            Add voter handles for this nomination. Enter handles separated by commas or search for profiles.
          </DialogDescription>
        </DialogHeader>

        {/* Nomination Info */}
        <div className="space-y-4 py-4 overflow-y-auto flex-1">
          {/* Podcast */}
          <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
            <Avatar className="h-12 w-12">
              <AvatarImage src={podcast.image_url} alt={podcast.name} />
              <AvatarFallback>
                <Podcast className="h-6 w-6" />
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-muted-foreground">Podcast</div>
              <div className="font-semibold truncate">{podcast.name}</div>
            </div>
          </div>

          {/* Speaker */}
          <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
            <Avatar className="h-12 w-12">
              <AvatarImage src={speaker.image_url} alt={speaker.x_handle} />
              <AvatarFallback>
                <Users className="h-6 w-6" />
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-muted-foreground">Speaker</div>
              <div className="font-semibold">
                {speaker.first_name && speaker.last_name
                  ? `${speaker.first_name} ${speaker.last_name}`
                  : speaker.x_handle}
              </div>
              <div className="text-sm text-muted-foreground">{speaker.x_handle}</div>
            </div>
          </div>

          {/* Voter Input */}
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Voter Handles
            </label>
            <Popover open={suggestionsOpen} onOpenChange={setSuggestionsOpen}>
              <PopoverTrigger asChild>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground z-10" />
                  <textarea
                    placeholder="Paste X URLs or Search/ type handles like: @user1, @user2, @user3..."
                    value={voterInput}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onPaste={handlePaste}
                    onFocus={() => {
                      const currentHandle = getCurrentHandle(voterInput);
                      if (currentHandle.length >= 2 && voterSuggestions.length > 0) {
                        setSuggestionsOpen(true);
                      }
                    }}
                    className="w-full min-h-[100px] pl-9 pr-10 py-2 text-sm bg-background border border-input rounded-md resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  {loadingVoters && (
                    <div className="absolute right-3 top-3 z-10">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    </div>
                  )}
                </div>
              </PopoverTrigger>
              {voterSuggestions.length > 0 && (
                <PopoverContent 
                  className="w-[--radix-popover-trigger-width] p-0" 
                  align="start"
                  sideOffset={4}
                  onOpenAutoFocus={(e) => e.preventDefault()}
                  style={{ maxHeight: "300px", display: "flex", flexDirection: "column" }}
                >
                  <div className="p-2 text-xs text-muted-foreground border-b bg-muted/50 flex-shrink-0">
                    Suggestions for: <span className="font-mono font-medium">{getCurrentHandle(voterInput)}</span>
                  </div>
                  <div className="overflow-y-auto" style={{ maxHeight: "250px" }}>
                    {voterSuggestions.map((voter) => (
                      <button
                        key={voter.id}
                        onClick={() => handleSelectVoter(voter)}
                        className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                      >
                        <Avatar className="h-8 w-8 flex-shrink-0">
                          <AvatarImage src={voter.image_url} alt={voter.x_handle} />
                          <AvatarFallback>
                            <Users className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm truncate">
                            {voter.first_name && voter.last_name
                              ? `${voter.first_name} ${voter.last_name}`
                              : voter.x_handle}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {voter.x_handle}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              )}
            </Popover>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || !voterInput.trim() || isTokenLoading || !accessToken}
          >
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Adding Votes...
              </>
            ) : isTokenLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading...
              </>
            ) : (
              "Add Votes"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


