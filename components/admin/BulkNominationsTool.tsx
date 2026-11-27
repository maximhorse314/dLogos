"use client";

import { useState, useRef, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/use-toast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Search,
  X,
  Users,
  Podcast,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  ExternalLink,
  Copy,
  ArrowRight,
} from "lucide-react";
import { Profile } from "@/interfaces/petition";
import { Podcast as PodcastType } from "@/interfaces/podcast";
import { useAccessToken } from "@/hooks/useAccessToken";
import { useAuthState } from "@/hooks/useAuthState";
import { generatePodGuestUrl } from "@/utils/utils";
import { castVoteAction } from "@/app/_shared/votes/actions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type SelectedSpeaker = Pick<Profile, "id" | "first_name" | "last_name" | "image_url"> & {
  x_handle: string; // Required for nominations
};

type SelectedPodcast = Pick<PodcastType, "id" | "name" | "slug" | "image_url">;

type NominationMode = "speaker-to-podcasts" | "podcast-to-speakers";

interface BulkNominationsToolProps {
  preselectedPodcast?: SelectedPodcast;
  preselectedSpeaker?: SelectedSpeaker;
}

export function BulkNominationsTool({
  preselectedPodcast,
  preselectedSpeaker
}: BulkNominationsToolProps = {}) {
  // Auth state
  const { accessToken, isLoading: isTokenLoading } = useAccessToken();
  const { userInfo } = useAuthState();
  
  // Determine initial mode based on preselected data
  const getInitialMode = (): NominationMode => {
    if (preselectedPodcast) return "podcast-to-speakers";
    if (preselectedSpeaker) return "speaker-to-podcasts";
    return "speaker-to-podcasts";
  };
  
  // Mode selection
  const [mode, setMode] = useState<NominationMode>(getInitialMode());
  
  // Speaker search states (used in both modes)
  const [speakerSearchQuery, setSpeakerSearchQuery] = useState("");
  const [speakerSuggestions, setSpeakerSuggestions] = useState<Profile[]>([]);
  const [loadingSpeakers, setLoadingSpeakers] = useState(false);
  const [speakerDropdownOpen, setSpeakerDropdownOpen] = useState(false);
  
  // Mode 1: Speaker → Podcasts
  const [selectedSpeaker, setSelectedSpeaker] = useState<SelectedSpeaker | null>(
    preselectedSpeaker || null
  );
  const [selectedPodcasts, setSelectedPodcasts] = useState<SelectedPodcast[]>([]);

  // Mode 2: Podcast → Speakers
  const [selectedPodcast, setSelectedPodcast] = useState<SelectedPodcast | null>(
    preselectedPodcast || null
  );
  const [selectedSpeakers, setSelectedSpeakers] = useState<SelectedSpeaker[]>([]);

  // Podcast search states (used in both modes)
  const [podcastSearchQuery, setPodcastSearchQuery] = useState("");
  const [podcastSuggestions, setPodcastSuggestions] = useState<PodcastType[]>([]);
  const [loadingPodcasts, setLoadingPodcasts] = useState(false);
  const [podcastDropdownOpen, setPodcastDropdownOpen] = useState(false);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdNominations, setCreatedNominations] = useState<Array<{
    podcast: SelectedPodcast;
    speaker: SelectedSpeaker;
    url: string;
    fullUrl: string;
    success: boolean;
    error?: string;
  }>>([]);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  
  // Vote as dLogos toggle (on by default)
  const [voteAsDLogos, setVoteAsDLogos] = useState(true);

  // Refs for click-outside detection
  const speakerDropdownRef = useRef<HTMLDivElement>(null);
  const podcastDropdownRef = useRef<HTMLDivElement>(null);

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
          setSpeakerSuggestions(result.data);
        }
      } catch (error) {
        console.error("Error fetching speaker suggestions:", error);
      } finally {
        setLoadingSpeakers(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [speakerSearchQuery]);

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
          setPodcastSuggestions(result.data.podcasts);
        }
      } catch (error) {
        console.error("Error fetching podcast suggestions:", error);
      } finally {
        setLoadingPodcasts(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [podcastSearchQuery]);

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (speakerDropdownRef.current && !speakerDropdownRef.current.contains(event.target as Node)) {
        setSpeakerDropdownOpen(false);
      }
      if (podcastDropdownRef.current && !podcastDropdownRef.current.contains(event.target as Node)) {
        setPodcastDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSpeakerSelect = (speaker: Profile) => {
    if (!speaker.x_handle) {
      toast({
        title: "Invalid Speaker",
        description: "Selected speaker must have an X handle",
        variant: "destructive",
      });
      return;
    }

    if (mode === "speaker-to-podcasts") {
      setSelectedSpeaker(speaker as SelectedSpeaker);
    } else {
      // Mode 2: Check if speaker is already selected
      if (selectedSpeakers.some(s => s.id === speaker.id)) {
        toast({
          title: "Already Selected",
          description: "This speaker is already in your selection",
          variant: "destructive",
        });
        return;
      }
      setSelectedSpeakers([...selectedSpeakers, speaker as SelectedSpeaker]);
    }
    
    setSpeakerDropdownOpen(false);
    setSpeakerSearchQuery("");
  };

  const handlePodcastSelect = (podcast: PodcastType) => {
    const podcastData = {
      id: podcast.id,
      name: podcast.name,
      slug: podcast.slug,
      image_url: podcast.image_url,
    };

    if (mode === "speaker-to-podcasts") {
      // Check if podcast is already selected
      if (selectedPodcasts.some(p => p.id === podcast.id)) {
        toast({
          title: "Already Selected",
          description: "This podcast is already in your selection",
          variant: "destructive",
        });
        return;
      }
      setSelectedPodcasts([...selectedPodcasts, podcastData]);
    } else {
      // Mode 2: Set single podcast
      setSelectedPodcast(podcastData);
    }
    
    setPodcastDropdownOpen(false);
    setPodcastSearchQuery("");
  };

  const handleRemovePodcast = (podcastId: string) => {
    setSelectedPodcasts(selectedPodcasts.filter(p => p.id !== podcastId));
  };

  const handleRemoveSpeaker = (speakerId: string) => {
    setSelectedSpeakers(selectedSpeakers.filter(s => s.id !== speakerId));
  };

  const handleClearSpeaker = () => {
    setSelectedSpeaker(null);
    setSpeakerSearchQuery("");
  };

  const handleClearPodcast = () => {
    setSelectedPodcast(null);
    setPodcastSearchQuery("");
  };

  const handleClearAll = () => {
    setSelectedSpeaker(null);
    setSelectedPodcasts([]);
    setSelectedPodcast(null);
    setSelectedSpeakers([]);
    setSpeakerSearchQuery("");
    setPodcastSearchQuery("");
    // Don't clear createdNominations - keep them visible
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      toast({
        title: "URL Copied",
        description: "Nomination URL copied to clipboard",
      });
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch (error) {
      console.error("Failed to copy URL:", error);
      toast({
        title: "Copy Failed",
        description: "Failed to copy URL to clipboard",
        variant: "destructive",
      });
    }
  };

  const handleOpenUrl = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Validation helpers
  const validateSpeakerToPodcastsMode = (): boolean => {
    if (!selectedSpeaker) {
      toast({
        title: "No Speaker Selected",
        description: "Please select a speaker first",
        variant: "destructive",
      });
      return false;
    }

    if (selectedPodcasts.length === 0) {
      toast({
        title: "No Podcasts Selected",
        description: "Please select at least one podcast",
        variant: "destructive",
      });
      return false;
    }

    return true;
  };

  const validatePodcastToSpeakersMode = (): boolean => {
    if (!selectedPodcast) {
      toast({
        title: "No Podcast Selected",
        description: "Please select a podcast first",
        variant: "destructive",
      });
      return false;
    }

    if (selectedSpeakers.length === 0) {
      toast({
        title: "No Speakers Selected",
        description: "Please select at least one speaker",
        variant: "destructive",
      });
      return false;
    }

    return true;
  };

  const validateAuthentication = (): boolean => {
    if (isTokenLoading) {
      toast({
        title: "Authenticating",
        description: "Please wait while we authenticate...",
      });
      return false;
    }

    if (!accessToken) {
      toast({
        title: "Authentication Required",
        description: "You need to be logged in to create nominations",
        variant: "destructive",
      });
      return false;
    }

    return true;
  };

  // API call helpers
  const getErrorMessage = (status: number, defaultMessage: string, result: any): string => {
    if (status === 409) return "Nomination already exists";
    if (status === 401) return "Authentication failed. Please log in again.";
    if (status === 404) return "Podcast not found";
    if (status === 400) return result.message || result.error || "Invalid request. Please check your input.";
    return result.message || result.error || defaultMessage;
  };

  const createNominationViaDLogos = async (
    podcastSlug: string,
    nomineeHandle: string,
    podcast: SelectedPodcast,
    speaker: SelectedSpeaker
  ) => {
    const response = await fetch("/api/v2/add-voters", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        podcastId: podcast.id,
        nominee: nomineeHandle,
        voter: "@dlogosxyz",
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      const errorMessage = getErrorMessage(response.status, `Failed to create nomination for ${podcast.name}`, result);
      const error = new Error(errorMessage) as Error & { podcast: SelectedPodcast; speaker: SelectedSpeaker };
      error.podcast = podcast;
      error.speaker = speaker;
      throw error;
    }

    return { podcast, speaker, success: true };
  };

  const createNominationAsCurrentUser = async (
    podcast: SelectedPodcast,
    speaker: SelectedSpeaker
  ) => {
    // The signed-in admin votes as themselves through the site's own vote action (the retired
    // signatures route's replacement). The nominee is named by profile id, which the pair
    // resolver accepts alongside slugs and handles.
    const result = await castVoteAction({
      podcast: podcast.slug,
      guest: speaker.id,
      web: null,
      comment: "",
      firstName: userInfo?.first_name || userInfo?.email?.split("@")[0] || "Admin",
      lastName: userInfo?.last_name || "",
      username: null,
      referrerCode: null,
      isPublic: true,
      surface: "admin_bulk_nominations",
    });

    if (!result.success) {
      const errorMessage = result.message || `Failed to create nomination for ${podcast.name}`;
      const error = new Error(errorMessage) as Error & { podcast: SelectedPodcast; speaker: SelectedSpeaker };
      error.podcast = podcast;
      error.speaker = speaker;
      throw error;
    }

    return { podcast, speaker, success: true };
  };

  const createNominationForPodcast = async (podcast: SelectedPodcast) => {
    if (!selectedSpeaker?.x_handle) {
      throw new Error("Speaker must have an X handle");
    }
    if (voteAsDLogos) {
      return createNominationViaDLogos(podcast.slug, selectedSpeaker.x_handle, podcast, selectedSpeaker);
    }
    return createNominationAsCurrentUser(podcast, selectedSpeaker);
  };

  const createNominationForSpeaker = async (speaker: SelectedSpeaker) => {
    if (!speaker.x_handle) {
      throw new Error("Speaker must have an X handle");
    }
    if (voteAsDLogos) {
      return createNominationViaDLogos(selectedPodcast!.slug, speaker.x_handle, selectedPodcast!, speaker);
    }
    return createNominationAsCurrentUser(selectedPodcast!, speaker);
  };

  // Result processing helpers
  const createNominationResult = (podcast: SelectedPodcast, speaker: SelectedSpeaker, success: boolean, error?: string) => {
    const url = generatePodGuestUrl(podcast.slug, speaker.x_handle) || "";
    const fullUrl = typeof window !== "undefined" ? `${window.location.origin}${url}` : url;
    
    return {
      podcast,
      speaker,
      url,
      fullUrl,
      success,
      ...(error && { error }),
    };
  };

  const processResults = (results: PromiseSettledResult<any>[], index: number): ReturnType<typeof createNominationResult> => {
    const result = results[index];

    if (result.status === "fulfilled") {
      const { podcast, speaker } = result.value;
      return createNominationResult(podcast, speaker, true);
    }

    const error = result.reason as Error & { podcast?: SelectedPodcast; speaker?: SelectedSpeaker };
    const podcast = mode === "speaker-to-podcasts" 
      ? error.podcast || selectedPodcasts[index]
      : selectedPodcast!;
    const speaker = mode === "speaker-to-podcasts"
      ? selectedSpeaker!
      : error.speaker || selectedSpeakers[index];
    const errorMessage = error?.message || "Unknown error occurred";

    return createNominationResult(podcast, speaker, false, errorMessage);
  };

  const showResultToast = (successes: number, failures: number) => {
    if (successes > 0) {
      toast({
        title: "Nominations Processed",
        description: `Successfully created ${successes} nomination${successes > 1 ? "s" : ""}${failures > 0 ? `. ${failures} failed.` : ""}`,
      });
      handleClearAll();
    } else {
      toast({
        title: "All Nominations Failed",
        description: `Failed to create ${failures} nomination${failures > 1 ? "s" : ""}. Check the results below for details.`,
        variant: "destructive",
      });
    }
  };

  // Main submission handler
  const handleSubmit = async () => {
    const isValid = mode === "speaker-to-podcasts" 
      ? validateSpeakerToPodcastsMode()
      : validatePodcastToSpeakersMode();

    if (!isValid || !validateAuthentication()) {
      return;
    }

    setIsSubmitting(true);

    try {
      const results = mode === "speaker-to-podcasts"
        ? await Promise.allSettled(selectedPodcasts.map(createNominationForPodcast))
        : await Promise.allSettled(selectedSpeakers.map(createNominationForSpeaker));

      const allNominations = results.map((_, index) => processResults(results, index));
      const successes = allNominations.filter(n => n.success).length;
      const failures = allNominations.filter(n => !n.success).length;

      setCreatedNominations(allNominations);
      showResultToast(successes, failures);
    } catch (error) {
      console.error("Error creating nominations:", error);
      toast({
        title: "Error",
        description: "An unexpected error occurred. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const canSubmit = mode === "speaker-to-podcasts"
    ? selectedSpeaker && selectedPodcasts.length > 0 && !isSubmitting
    : selectedPodcast && selectedSpeakers.length > 0 && !isSubmitting;

  // Render functions for each mode
  const renderSpeakerToPodcastsFlow = () => (
    <>
      {/* Speaker Selection */}
      <div className="space-y-2 relative" ref={speakerDropdownRef}>
        <label className="text-sm font-medium flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          Select Speaker <span className="text-destructive">*</span>
        </label>
        {selectedSpeaker ? (
          <div className="flex items-center gap-3 p-3 border rounded-md bg-muted/50">
            <Avatar className="h-10 w-10">
              <AvatarImage src={selectedSpeaker.image_url || undefined} alt={selectedSpeaker.x_handle} />
              <AvatarFallback>
                <Users className="h-5 w-5" />
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <div className="font-medium text-sm">
                {selectedSpeaker.first_name && selectedSpeaker.last_name
                  ? `${selectedSpeaker.first_name} ${selectedSpeaker.last_name}`
                  : selectedSpeaker.x_handle}
              </div>
              <div className="text-xs text-muted-foreground">{selectedSpeaker.x_handle}</div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearSpeaker}
              className="h-8 w-8 p-0"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or @handle..."
                value={speakerSearchQuery}
                onChange={(e) => {
                  setSpeakerSearchQuery(e.target.value);
                  setSpeakerDropdownOpen(true);
                }}
                onFocus={() => setSpeakerDropdownOpen(true)}
                className="pl-9"
              />
              {loadingSpeakers && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                </div>
              )}
            </div>
            {speakerDropdownOpen && speakerSearchQuery && (
              <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
                {loadingSpeakers ? (
                  <div className="p-4 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  </div>
                ) : speakerSuggestions.length === 0 ? (
                  <div className="p-4 text-sm text-muted-foreground text-center">
                    No speakers found
                  </div>
                ) : null}
                {!loadingSpeakers && speakerSuggestions.map((speaker) => (
                  <button
                    key={speaker.id}
                    onClick={() => handleSpeakerSelect(speaker)}
                    className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                  >
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={speaker.image_url || undefined} alt={speaker.x_handle || "Speaker"} />
                      <AvatarFallback>
                        <Users className="h-4 w-4" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">
                        {speaker.first_name && speaker.last_name
                          ? `${speaker.first_name} ${speaker.last_name}`
                          : speaker.x_handle || "Unknown"}
                      </div>
                      {speaker.x_handle && (
                        <div className="text-xs text-muted-foreground truncate">
                          {speaker.x_handle}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Podcast Selection */}
      <div className="space-y-2">
        <label className="text-sm font-medium flex items-center gap-2">
          <Podcast className="h-4 w-4 text-muted-foreground" />
          Select Podcasts <span className="text-destructive">*</span>
          {selectedPodcasts.length > 0 && (
            <Badge variant="secondary" className="ml-auto">
              {selectedPodcasts.length} selected
            </Badge>
          )}
        </label>
        
        {/* Selected Podcasts */}
        {selectedPodcasts.length > 0 && (
          <div className="space-y-2 mb-3">
            {selectedPodcasts.map((podcast) => (
              <div
                key={podcast.id}
                className="flex items-center gap-3 p-2 border rounded-md bg-muted/30"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={podcast.image_url} alt={podcast.name} />
                  <AvatarFallback>
                    <Podcast className="h-4 w-4" />
                  </AvatarFallback>
                </Avatar>
                <span className="text-sm flex-1 truncate">{podcast.name}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemovePodcast(podcast.id)}
                  className="h-6 w-6 p-0"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Podcast Search */}
        <div className="space-y-2 relative" ref={podcastDropdownRef}>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search podcasts to add..."
              value={podcastSearchQuery}
              onChange={(e) => {
                setPodcastSearchQuery(e.target.value);
                setPodcastDropdownOpen(true);
              }}
              onFocus={() => setPodcastDropdownOpen(true)}
              className="pl-9"
            />
            {loadingPodcasts && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
            )}
          </div>
          {podcastDropdownOpen && podcastSearchQuery && (
            <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
              {loadingPodcasts ? (
                <div className="p-4 flex items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              ) : podcastSuggestions.length === 0 ? (
                <div className="p-4 text-sm text-muted-foreground text-center">
                  No podcasts found
                </div>
              ) : null}
              {!loadingPodcasts && podcastSuggestions.map((podcast) => (
                <button
                  key={podcast.id}
                  onClick={() => handlePodcastSelect(podcast)}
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
        </div>
      </div>

      {/* Vote as dLogos Toggle */}
      <div className="p-4 border rounded-md bg-muted/20">
        <div className="flex items-center justify-between">
          <Label htmlFor="vote-as-dlogos-mode1" className="text-sm font-medium cursor-pointer">
            Vote as dLogos
          </Label>
          <Switch
            id="vote-as-dlogos-mode1"
            checked={voteAsDLogos}
            onCheckedChange={setVoteAsDLogos}
            disabled={isSubmitting}
          />
        </div>
      </div>

      {/* Summary */}
      {(selectedSpeaker || selectedPodcasts.length > 0) && (
        <div className="p-4 bg-muted/50 rounded-md space-y-2">
          <div className="text-sm font-medium">Summary</div>
          <div className="text-sm text-muted-foreground">
            {selectedSpeaker ? (
              <>
                Will create <Badge variant="secondary" className="mx-1">{selectedPodcasts.length}</Badge> 
                nomination{selectedPodcasts.length !== 1 ? "s" : ""} for{" "}
                <span className="font-medium">{selectedSpeaker.x_handle}</span>
                {voteAsDLogos && (
                  <span className="block mt-1 text-xs">
                    ✓ @dlogosxyz will vote on each nomination
                  </span>
                )}
              </>
            ) : (
              "Select a speaker to continue"
            )}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex gap-3">
        <Button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="flex-1"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Creating Nominations...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {selectedPodcasts.length > 0 
                ? `Create ${selectedPodcasts.length} Nomination${selectedPodcasts.length !== 1 ? "s" : ""}`
                : "Create Nominations"
              }
            </>
          )}
        </Button>
        <Button
          variant="outline"
          onClick={handleClearAll}
          disabled={isSubmitting || (!selectedSpeaker && selectedPodcasts.length === 0)}
        >
          Clear All
        </Button>
      </div>
    </>
  );

  const renderPodcastToSpeakersFlow = () => (
    <>
      {/* Podcast Selection */}
      <div className="space-y-2 relative" ref={podcastDropdownRef}>
        <label className="text-sm font-medium flex items-center gap-2">
          <Podcast className="h-4 w-4 text-muted-foreground" />
          Select Podcast <span className="text-destructive">*</span>
        </label>
        {selectedPodcast ? (
          <div className="flex items-center gap-3 p-3 border rounded-md bg-muted/50">
            <Avatar className="h-10 w-10">
              <AvatarImage src={selectedPodcast.image_url} alt={selectedPodcast.name} />
              <AvatarFallback>
                <Podcast className="h-5 w-5" />
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <div className="font-medium text-sm">{selectedPodcast.name}</div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearPodcast}
              className="h-8 w-8 p-0"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search podcasts..."
                value={podcastSearchQuery}
                onChange={(e) => {
                  setPodcastSearchQuery(e.target.value);
                  setPodcastDropdownOpen(true);
                }}
                onFocus={() => setPodcastDropdownOpen(true)}
                className="pl-9"
              />
              {loadingPodcasts && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                </div>
              )}
            </div>
            {podcastDropdownOpen && podcastSearchQuery && (
              <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
                {loadingPodcasts ? (
                  <div className="p-4 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  </div>
                ) : podcastSuggestions.length === 0 ? (
                  <div className="p-4 text-sm text-muted-foreground text-center">
                    No podcasts found
                  </div>
                ) : null}
                {!loadingPodcasts && podcastSuggestions.map((podcast) => (
                  <button
                    key={podcast.id}
                    onClick={() => handlePodcastSelect(podcast)}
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

      {/* Speakers Selection */}
      <div className="space-y-2">
        <label className="text-sm font-medium flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          Select Speakers <span className="text-destructive">*</span>
          {selectedSpeakers.length > 0 && (
            <Badge variant="secondary" className="ml-auto">
              {selectedSpeakers.length} selected
            </Badge>
          )}
        </label>
        
        {/* Selected Speakers */}
        {selectedSpeakers.length > 0 && (
          <div className="space-y-2 mb-3">
            {selectedSpeakers.map((speaker) => (
              <div
                key={speaker.id}
                className="flex items-center gap-3 p-2 border rounded-md bg-muted/30"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={speaker.image_url || undefined} alt={speaker.x_handle} />
                  <AvatarFallback>
                    <Users className="h-4 w-4" />
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {speaker.first_name && speaker.last_name
                      ? `${speaker.first_name} ${speaker.last_name}`
                      : speaker.x_handle}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">{speaker.x_handle}</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveSpeaker(speaker.id)}
                  className="h-6 w-6 p-0"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Speaker Search */}
        <div className="space-y-2 relative" ref={speakerDropdownRef}>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search speakers to add..."
              value={speakerSearchQuery}
              onChange={(e) => {
                setSpeakerSearchQuery(e.target.value);
                setSpeakerDropdownOpen(true);
              }}
              onFocus={() => setSpeakerDropdownOpen(true)}
              className="pl-9"
            />
            {loadingSpeakers && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
            )}
          </div>
          {speakerDropdownOpen && speakerSearchQuery && (
            <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
              {loadingSpeakers ? (
                <div className="p-4 flex items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              ) : speakerSuggestions.length === 0 ? (
                <div className="p-4 text-sm text-muted-foreground text-center">
                  No speakers found
                </div>
              ) : null}
              {!loadingSpeakers && speakerSuggestions.map((speaker) => (
                <button
                  key={speaker.id}
                  onClick={() => handleSpeakerSelect(speaker)}
                  className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                >
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={speaker.image_url || undefined} alt={speaker.x_handle || "Speaker"} />
                    <AvatarFallback>
                      <Users className="h-4 w-4" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">
                      {speaker.first_name && speaker.last_name
                        ? `${speaker.first_name} ${speaker.last_name}`
                        : speaker.x_handle || "Unknown"}
                    </div>
                    {speaker.x_handle && (
                      <div className="text-xs text-muted-foreground truncate">
                        {speaker.x_handle}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Vote as dLogos Toggle */}
      <div className="p-4 border rounded-md bg-muted/20">
        <div className="flex items-center justify-between">
          <Label htmlFor="vote-as-dlogos-mode2" className="text-sm font-medium cursor-pointer">
            Vote as dLogos
          </Label>
          <Switch
            id="vote-as-dlogos-mode2"
            checked={voteAsDLogos}
            onCheckedChange={setVoteAsDLogos}
            disabled={isSubmitting}
          />
        </div>
      </div>

      {/* Summary */}
      {(selectedPodcast || selectedSpeakers.length > 0) && (
        <div className="p-4 bg-muted/50 rounded-md space-y-2">
          <div className="text-sm font-medium">Summary</div>
          <div className="text-sm text-muted-foreground">
            {selectedPodcast ? (
              <>
                Will create <Badge variant="secondary" className="mx-1">{selectedSpeakers.length}</Badge> 
                nomination{selectedSpeakers.length !== 1 ? "s" : ""} for{" "}
                <span className="font-medium">{selectedPodcast.name}</span>
                {voteAsDLogos && (
                  <span className="block mt-1 text-xs">
                    ✓ @dlogosxyz will vote on each nomination
                  </span>
                )}
              </>
            ) : (
              "Select a podcast to continue"
            )}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex gap-3">
        <Button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="flex-1"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Creating Nominations...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {selectedSpeakers.length > 0 
                ? `Create ${selectedSpeakers.length} Nomination${selectedSpeakers.length !== 1 ? "s" : ""}`
                : "Create Nominations"
              }
            </>
          )}
        </Button>
        <Button
          variant="outline"
          onClick={handleClearAll}
          disabled={isSubmitting || (!selectedPodcast && selectedSpeakers.length === 0)}
        >
          Clear All
        </Button>
      </div>
    </>
  );

  return (
    <Card className="border-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <Plus className="h-6 w-6 text-primary" />
          Bulk Create Nominations
        </CardTitle>
        <CardDescription>
          Create multiple nominations at once using two different flows
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Mode Selection Tabs */}
        <Tabs value={mode} onValueChange={(value) => setMode(value as NominationMode)} className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-muted p-1 h-auto">
            <TabsTrigger 
              value="speaker-to-podcasts" 
              className="flex items-center justify-center gap-2 py-2.5 px-4 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <Users className="h-4 w-4" />
              <span>Speaker</span>
              <ArrowRight className="h-3 w-3 mx-1" />
              <Podcast className="h-4 w-4" />
              <span>Podcasts</span>
            </TabsTrigger>
            <TabsTrigger 
              value="podcast-to-speakers" 
              className="flex items-center justify-center gap-2 py-2.5 px-4 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <Podcast className="h-4 w-4" />
              <span>Podcast</span>
              <ArrowRight className="h-3 w-3 mx-1" />
              <Users className="h-4 w-4" />
              <span>Speakers</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="speaker-to-podcasts" className="space-y-6 mt-6">
            {renderSpeakerToPodcastsFlow()}
          </TabsContent>

          <TabsContent value="podcast-to-speakers" className="space-y-6 mt-6">
            {renderPodcastToSpeakersFlow()}
          </TabsContent>
        </Tabs>

        {/* Results Section */}
        {createdNominations.length > 0 && (
          <div className="mt-6 pt-6 border-t space-y-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className={`h-5 w-5 ${createdNominations.every(n => n.success) ? "text-green-600" : "text-yellow-600"}`} />
              <h3 className="text-lg font-semibold">
                Results: {createdNominations.filter(n => n.success).length} Created, {createdNominations.filter(n => !n.success).length} Failed
              </h3>
            </div>
            
            <div className="space-y-3">
              {createdNominations.map((nomination, index) => (
                <div
                  key={`${nomination.podcast.id}-${index}`}
                  className={`p-4 border rounded-lg transition-colors ${
                    nomination.success 
                      ? "bg-muted/30 hover:bg-muted/50 border-green-200 dark:border-green-800" 
                      : "bg-destructive/10 hover:bg-destructive/20 border-destructive/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={nomination.podcast.image_url} alt={nomination.podcast.name} />
                          <AvatarFallback>
                            <Podcast className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-sm truncate">{nomination.podcast.name}</p>
                            {nomination.success ? (
                              <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0" />
                            ) : (
                              <X className="h-4 w-4 text-destructive flex-shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {nomination.speaker.x_handle}
                          </p>
                        </div>
                      </div>
                      
                      {!nomination.success ? (
                        <div className="mt-2">
                          <p className="text-xs text-destructive">{nomination.error}</p>
                        </div>
                      ) : (
                        <div className="mt-2">
                          <p className="text-xs text-muted-foreground mb-1">Nomination URL:</p>
                          <div className="flex items-center gap-2 p-2 bg-background rounded border">
                            <code className="text-xs flex-1 truncate font-mono">
                              {nomination.fullUrl}
                            </code>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0"
                                onClick={() => handleCopyUrl(nomination.fullUrl)}
                                title="Copy URL"
                              >
                                {copiedUrl === nomination.fullUrl ? (
                                  <CheckCircle2 className="h-3 w-3 text-green-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0"
                                onClick={() => handleOpenUrl(nomination.fullUrl)}
                                title="Open in new window"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <Button
              variant="outline"
              onClick={() => setCreatedNominations([])}
              className="w-full"
            >
              Clear Results
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

