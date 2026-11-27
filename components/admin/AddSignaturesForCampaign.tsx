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
import { Loader2, Users, Search, Radio, CheckCircle, XCircle, AlertCircle } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAccessToken } from "@/hooks/useAccessToken";
import type { Profile } from "@/interfaces/petition";
import { formatTwitterHandle } from "@/utils/utils";

interface AddSignaturesForCampaignProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignSlug: string;
  campaignTitle: string;
  onSuccess?: () => void;
}

interface SubmitResult {
  handle: string;
  success: boolean;
  alreadyExists?: boolean;
  error?: string;
  message?: string;
}

export function AddSignaturesForCampaign({
  open,
  onOpenChange,
  campaignSlug,
  campaignTitle,
  onSuccess,
}: AddSignaturesForCampaignProps) {
  const { accessToken, isLoading: isTokenLoading } = useAccessToken();
  const [handleInput, setHandleInput] = useState("");
  const [voterSuggestions, setVoterSuggestions] = useState<Profile[]>([]);
  const [loadingVoters, setLoadingVoters] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<SubmitResult[] | null>(null);

  // Map: handle -> tweetUrl (for handles that came from tweet URLs)
  const [tweetUrls, setTweetUrls] = useState<Record<string, string>>({});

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
    const tweetUrlRegex = /(?:https?:\/\/)?(?:www\.)?x\.com\/([a-zA-Z0-9_]+)\/status\/(\d+)/gi;

    let match;
    while ((match = tweetUrlRegex.exec(text)) !== null) {
      const username = match[1];
      const statusId = match[2];
      const tweetUrl = `https://x.com/${username}/status/${statusId}`;
      const handle = formatTwitterHandle(username);
      if (handle) {
        urls[handle] = tweetUrl;
      }
    }

    return urls;
  };

  // Handle paste: extract handles and tweet URLs
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault();

    const pastedText = e.clipboardData.getData("text/plain");
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentValue = handleInput;

    const extractedHandles = extractHandles(pastedText);
    const extractedTweetUrls = extractTweetUrls(pastedText);

    if (extractedHandles.length > 0) {
      setTweetUrls((prev) => ({ ...prev, ...extractedTweetUrls }));

      const newValue =
        currentValue.substring(0, start) +
        extractedHandles.join(", ") +
        currentValue.substring(end);

      setHandleInput(newValue);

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
    const currentHandle = getCurrentHandle(handleInput);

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

        if (currentHandle.startsWith("@")) {
          queryParams.append("x_handle", currentHandle);
        } else {
          queryParams.append("name", currentHandle);
        }

        queryParams.append("skipAutoCreate", "true");

        const response = await fetch(`/api/v2/profiles/search?${queryParams.toString()}`, {
          signal: abortController.signal,
        });

        const result = await response.json();

        if (result.success && result.data) {
          const profiles = result.data
            .filter((profile: any) => profile.x_handle)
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
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        console.error("Error fetching suggestions:", error);
      } finally {
        setLoadingVoters(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      abortController.abort();
    };
  }, [handleInput]);

  const handleInputChange = (value: string) => {
    setHandleInput(value);
    setResults(null); // Clear previous results when input changes
  };

  const handleSelectVoter = (voter: Profile) => {
    if (!voter.x_handle) {
      toast({
        title: "Invalid Selection",
        description: "Selected profile does not have an X handle.",
        variant: "destructive",
      });
      return;
    }

    const handles = handleInput.split(",");
    handles[handles.length - 1] = voter.x_handle;

    setHandleInput(handles.join(", ") + ", ");
    setSuggestionsOpen(false);
  };

  const handleSubmit = async () => {
    const trimmedInput = handleInput.trim();

    if (!trimmedInput) {
      toast({
        title: "No Handles Entered",
        description: "Please enter at least one X handle.",
        variant: "destructive",
      });
      return;
    }

    if (!accessToken) {
      toast({
        title: "Authentication Required",
        description: "Please log in to add signatures.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    setResults(null);

    try {
      // Parse handles from input (comma-separated)
      const handles = trimmedInput
        .split(",")
        .map((h) => formatTwitterHandle(h.trim()))
        .filter((h): h is string => !!h);

      if (handles.length === 0) {
        toast({
          title: "No Valid Handles",
          description: "Please enter at least one valid X handle.",
          variant: "destructive",
        });
        setSubmitting(false);
        return;
      }

      const response = await fetch(`/api/v2/campaigns/${campaignSlug}/add-signatures`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          handles,
          tweetUrls,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        toast({
          title: "Error Adding Signatures",
          description: result.message || result.error || "Failed to add signatures. Please try again.",
          variant: "destructive",
        });
        return;
      }

      const { successCount, alreadyExistsCount, failCount, results: submitResults } = result.data;

      // Show results
      setResults(submitResults);

      if (successCount > 0) {
        let description = `Successfully added ${successCount} signature(s)`;
        if (alreadyExistsCount > 0) {
          description += `. ${alreadyExistsCount} already existed.`;
        }
        if (failCount > 0) {
          description += ` ${failCount} failed.`;
        }

        toast({
          title: failCount === 0 ? "Signatures Added" : "Partially Successful",
          description,
        });

        if (onSuccess) {
          onSuccess();
        }
      } else if (alreadyExistsCount > 0) {
        toast({
          title: "Already Signed",
          description: `All ${alreadyExistsCount} handle(s) have already signed.`,
        });
      } else {
        toast({
          title: "All Failed",
          description: "Failed to add any signatures. Please try again.",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Error adding signatures:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to add signatures.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setHandleInput("");
    setTweetUrls({});
    setResults(null);
    onOpenChange(false);
  };

  const handleReset = () => {
    setHandleInput("");
    setTweetUrls({});
    setResults(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Add Signatures</DialogTitle>
          <DialogDescription>
            Add campaign signatures from X handles. Enter handles separated by commas or paste X URLs.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4 overflow-y-auto flex-1">
          {/* Campaign Info */}
          <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
            <div className="w-10 h-10 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
              <Radio className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-muted-foreground">Campaign</div>
              <div className="font-semibold truncate">{campaignTitle}</div>
            </div>
          </div>

          {/* Handle Input */}
          <div className="space-y-2">
            <label className="text-sm font-medium">X Handles</label>
            <Popover open={suggestionsOpen} onOpenChange={setSuggestionsOpen}>
              <PopoverTrigger asChild>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground z-10" />
                  <textarea
                    placeholder="Paste X URLs or type handles like: @user1, @user2, @user3..."
                    value={handleInput}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onPaste={handlePaste}
                    onFocus={() => {
                      const currentHandle = getCurrentHandle(handleInput);
                      if (currentHandle.length >= 2 && voterSuggestions.length > 0) {
                        setSuggestionsOpen(true);
                      }
                    }}
                    disabled={submitting}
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
                  style={{ maxHeight: "250px", display: "flex", flexDirection: "column" }}
                >
                  <div className="p-2 text-xs text-muted-foreground border-b bg-muted/50 flex-shrink-0">
                    Suggestions for:{" "}
                    <span className="font-mono font-medium">{getCurrentHandle(handleInput)}</span>
                  </div>
                  <div className="overflow-y-auto" style={{ maxHeight: "200px" }}>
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

          {/* Results */}
          {results && results.length > 0 && (
            <div className="space-y-2">
              <label className="text-sm font-medium">Results</label>
              <div className="max-h-[150px] overflow-y-auto border rounded-md divide-y">
                {results.map((result, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2 text-sm"
                  >
                    {result.success ? (
                      result.alreadyExists ? (
                        <AlertCircle className="h-4 w-4 text-yellow-500 flex-shrink-0" />
                      ) : (
                        <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" />
                      )
                    ) : (
                      <XCircle className="h-4 w-4 text-red-500 flex-shrink-0" />
                    )}
                    <span className="font-mono truncate">{result.handle}</span>
                    {result.alreadyExists && (
                      <span className="text-xs text-muted-foreground">(already signed)</span>
                    )}
                    {result.error && (
                      <span className="text-xs text-red-500 truncate">{result.message ?? result.error}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          {results ? (
            <>
              <Button variant="outline" onClick={handleReset}>
                Add More
              </Button>
              <Button onClick={handleClose}>Done</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={handleClose} disabled={submitting}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={submitting || !handleInput.trim() || isTokenLoading || !accessToken}
              >
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adding...
                  </>
                ) : isTokenLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Loading...
                  </>
                ) : (
                  "Add Signatures"
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
