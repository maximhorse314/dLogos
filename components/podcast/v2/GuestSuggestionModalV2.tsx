import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { X, Search, Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/atoms/button/Button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { toast } from "@/components/ui/use-toast";
import { getHighResTwitterAvatar } from "@/utils/utils";
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";
import { getUserInfo } from "@/utils/userStorage";
import type { Podcast, PodcastNomination } from "@/interfaces/podcast";
import { RecordingControls } from "./RecordingControls";

interface ProfileSearchResult {
  id: string;
  first_name?: string;
  last_name?: string;
  x_handle: string;
  bio?: string;
  image_url?: string;
  fields?: string[];
}

interface GuestSuggestionModalV2Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (nomination: PodcastNomination) => void;
  podcast: Podcast;
  onNeedAuth?: (submitFn: () => Promise<void>) => void;
}

export function GuestSuggestionModalV2({
  isOpen,
  onClose,
  onSuccess,
  podcast,
  onNeedAuth,
}: GuestSuggestionModalV2Props) {
  const { userInfo, userSignedIn } = useAuthState();
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(
    null,
  );

  // Form state
  const [selectedProfile, setSelectedProfile] =
    useState<ProfileSearchResult | null>(null);
  const [whyGreat, setWhyGreat] = useState("");
  const [email, setEmail] = useState("");
  const [hasWarmConnection, setHasWarmConnection] = useState(false);
  const [warmConnectionDetails, setWarmConnectionDetails] = useState("");
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMediaType, setRecordedMediaType] = useState<"video" | "audio" | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ProfileSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchContainerMobileRef = useRef<HTMLDivElement>(null);

  // Submit state
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Prevents the reset effect from clearing form state when closing for auth
  const closingForAuthRef = useRef(false);

  // Set up portal container
  useEffect(() => {
    if (typeof window !== "undefined") {
      setPortalContainer(document.body);
    }
  }, []);

  // Pre-fill email from user info
  useEffect(() => {
    if (userInfo?.email && !email) {
      setEmail(userInfo.email);
    }
  }, [userInfo?.email, email]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener("keydown", handleEscKey);
    }

    return () => {
      document.removeEventListener("keydown", handleEscKey);
    };
  }, [isOpen, onClose]);

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const isInsideDesktopSearch = searchContainerRef.current?.contains(
        event.target as Node,
      );
      const isInsideMobileSearch = searchContainerMobileRef.current?.contains(
        event.target as Node,
      );
      if (!isInsideDesktopSearch && !isInsideMobileSearch) {
        setShowResults(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Search profiles
  const searchProfiles = useCallback(async (query: string) => {
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const params = new URLSearchParams();
      if (query.startsWith("@")) {
        params.append("x_handle", query);
      } else {
        params.append("name", query);
      }
      params.append("limit", "8");

      const response = await fetch(
        `/api/v2/profiles/search?${params.toString()}`,
      );
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setSearchResults(data.data || []);
        }
      }
    } catch (error) {
      console.error("Failed to search profiles:", error);
    } finally {
      setIsSearching(false);
    }
  }, []);

  // Debounced search
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    searchTimeoutRef.current = setTimeout(() => {
      searchProfiles(searchQuery);
    }, 300);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchQuery, searchProfiles]);

  // Handle profile selection
  const handleSelectProfile = useCallback((profile: ProfileSearchResult) => {
    setSelectedProfile(profile);
    setSearchQuery("");
    setShowResults(false);
  }, []);

  // Core submission logic — accepts explicit form data so it works both inline
  const submitNomination = async () => {
    if (!selectedProfile) return;
    setIsSubmitting(true);
    try {
      const accessToken = await getFEAccessToken();
      if (!accessToken) {
        throw new Error("Not authenticated. Please sign in again.");
      }

      // Read fresh from localStorage so post-auth user info is always current
      const freshUserInfo = getUserInfo();

      const normalizedHandle = selectedProfile.x_handle.replace(/^@/, "").toLowerCase();

      const response = await fetch(
        `/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandle}/signatures`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            email: freshUserInfo?.email || email,
            first_name: freshUserInfo?.first_name || freshUserInfo?.email?.split("@")[0] || "Anonymous",
            last_name: freshUserInfo?.last_name || "",
            comment: whyGreat.trim(),
            has_warm_connection: hasWarmConnection,
            warm_connection_details: hasWarmConnection ? warmConnectionDetails.trim() : undefined,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 409) {
          toast({
            title: "Already suggested",
            description: `You've already suggested ${selectedProfile.first_name || selectedProfile.x_handle}. Share to help them rise!`,
          });
          const mockNomination: PodcastNomination = {
            x_handle: selectedProfile.x_handle,
            votes_count: 1,
            podcast_id: podcast.id,
            podcast: podcast,
            status: "accepted",
            nominee: {
              id: selectedProfile.id,
              first_name: selectedProfile.first_name,
              last_name: selectedProfile.last_name,
              x_handle: selectedProfile.x_handle,
              image_url: selectedProfile.image_url,
              fields: selectedProfile.fields || [],
            },
          };
          onSuccess(mockNomination);
          return;
        }
        throw new Error(data.message || data.error || "Failed to submit suggestion");
      }

      toast({
        title: "Guest suggested!",
        description: `Your suggestion for ${selectedProfile.first_name || selectedProfile.x_handle} has been recorded.`,
      });

      // Fire-and-forget MUX upload for recorded media
      const signature = data.data?.signature;
      if (recordedBlob && selectedProfile && signature?.id) {
        const normalizedHandle = selectedProfile.x_handle.replace(/^@/, "").toLowerCase();
        (async () => {
          try {
            // Get upload URL
            const uploadRes = await fetch(
              `/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandle}/videos/upload`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  signature_id: signature.id,
                  media_type: recordedMediaType || "video",
                }),
              }
            );
            const uploadData = await uploadRes.json();
            if (uploadData.success && uploadData.data?.mux_upload_url) {
              // Use dynamic import to avoid loading UpChunk in the main bundle
              const { createUpload } = await import("@mux/upchunk");
              const mimeType = recordedBlob.type || "video/webm";
              const ext = mimeType.includes("audio") ? "webm" : "webm";
              const file = new File([recordedBlob], `recording.${ext}`, { type: mimeType });
              createUpload({
                endpoint: uploadData.data.mux_upload_url,
                file,
                chunkSize: 30720,
              });
              toast({
                title: "Recording uploading",
                description: "Your recording is being uploaded in the background.",
              });
            }
          } catch (err) {
            console.error("Failed to upload recording:", err);
          }
        })();
      }

      setSelectedProfile(null);
      setWhyGreat("");
      setSearchQuery("");
      setHasWarmConnection(false);
      setWarmConnectionDetails("");
      setRecordedBlob(null);
      setRecordedMediaType(null);

      const nomination: PodcastNomination = {
        x_handle: selectedProfile.x_handle,
        votes_count: 1,
        podcast_id: podcast.id,
        podcast: podcast,
        status: "accepted",
        nominee: {
          id: selectedProfile.id,
          first_name: selectedProfile.first_name,
          last_name: selectedProfile.last_name,
          x_handle: selectedProfile.x_handle,
          image_url: selectedProfile.image_url,
          fields: selectedProfile.fields || [],
        },
        votes: signature
          ? [{
              id: signature.id,
              podcast_id: podcast.id,
              x_handle: selectedProfile.x_handle,
              voter_id: signature.signer_id,
              comment: signature.comment,
              created_at: signature.created_at,
              updated_at: signature.created_at,
              source: "app" as const,
            }]
          : undefined,
      };

      onSuccess(nomination);
    } catch (error) {
      console.error("Failed to submit suggestion:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to submit suggestion. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Validate and gate on auth before submitting
  const handleSubmit = async () => {
    if (!selectedProfile || !whyGreat.trim()) {
      toast({
        title: "Missing information",
        description: "Please fill in all required fields.",
        variant: "destructive",
      });
      return;
    }

    if (!userSignedIn) {
      // Close the modal (state is preserved — reset effect is skipped via ref)
      // then let V3PodcastPage handle auth and call back to submit.
      closingForAuthRef.current = true;
      onNeedAuth?.(submitNomination);
      onClose();
      return;
    }

    await submitNomination();
  };

  // Reset form when modal closes, unless we closed it to trigger auth
  useEffect(() => {
    if (!isOpen) {
      if (closingForAuthRef.current) return;
      setSelectedProfile(null);
      setWhyGreat("");
      setSearchQuery("");
      setShowResults(false);
      setHasWarmConnection(false);
      setWarmConnectionDetails("");
    } else {
      closingForAuthRef.current = false;
    }
  }, [isOpen]);

  if (!isOpen || !portalContainer) return null;

  const displayName = selectedProfile
    ? selectedProfile.first_name && selectedProfile.last_name
      ? `${selectedProfile.first_name} ${selectedProfile.last_name}`
      : selectedProfile.first_name || selectedProfile.x_handle
    : null;

  const modalContent = (
    <div className="fixed inset-0 z-[100] flex flex-col">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-white dark:bg-gray-900 rounded-2xl overflow-hidden shadow-2xl max-w-lg w-full max-h-[90vh] pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800">
            <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">
              Suggest a Guest
            </h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Visual: Speaker → Podcast */}
          <div className="flex items-center justify-center gap-4 py-6 px-6 bg-gray-50 dark:bg-gray-800/50">
            {/* Speaker (gold ring or placeholder) */}
            {selectedProfile ? (
              <div className="relative">
                {/* Gold glow */}
                <div className="absolute -inset-1.5 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
                {/* Gold ring */}
                <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                  <div className="rounded-full bg-white dark:bg-gray-900 p-[2px]">
                    <Avatar className="w-16 h-16">
                      <AvatarImage
                        src={getHighResTwitterAvatar(
                          selectedProfile.image_url || "",
                        )}
                        alt={displayName || ""}
                      />
                      <AvatarFallback className="text-lg font-bold bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-900/50 dark:to-amber-800/50 text-amber-700 dark:text-amber-300">
                        {displayName?.slice(0, 2).toUpperCase() || "?"}
                      </AvatarFallback>
                    </Avatar>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
                <span className="text-2xl font-bold text-gray-400 dark:text-gray-500">
                  ?
                </span>
              </div>
            )}

            {/* BlinkerArrow */}
            <BlinkerArrow size="lg" direction="right" duration={4000} />

            {/* Podcast (purple ring) */}
            <div className="relative">
              {/* Purple glow */}
              <div className="absolute -inset-1.5 rounded-xl opacity-50 blur-md animate-pulse bg-purple-500" />
              {/* Purple ring */}
              <div className="relative rounded-xl bg-purple-500 p-[2px]">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-[2px]">
                  <div className="w-16 h-16 rounded-lg overflow-hidden">
                    {podcast.image_url ? (
                      <Image
                        src={podcast.image_url}
                        alt={podcast.name}
                        width={64}
                        height={64}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-purple-500 text-2xl bg-purple-50 dark:bg-purple-900/30">
                        🎙
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Form */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Profile Search */}
            <div ref={searchContainerRef} className="relative">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Name of guest <span className="text-red-500">*</span>
              </label>
              {selectedProfile ? (
                <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl">
                  <Avatar className="w-10 h-10">
                    <AvatarImage
                      src={getHighResTwitterAvatar(
                        selectedProfile.image_url || "",
                      )}
                    />
                    <AvatarFallback className="bg-gradient-to-br from-amber-100 to-amber-200 text-amber-700 font-semibold">
                      {displayName?.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 dark:text-white truncate">
                      {displayName}
                    </p>
                    <p className="text-sm text-gray-500 truncate">
                      @{selectedProfile.x_handle.replace("@", "")}
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedProfile(null)}
                    className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      type="text"
                      placeholder='Search by name or X handle (e.g., "@naval")...'
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowResults(true);
                      }}
                      onFocus={() => setShowResults(true)}
                      className="pl-10"
                    />
                    {isSearching && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                    )}
                  </div>

                  {/* Search Results Dropdown */}
                  {showResults && searchResults.length > 0 && (
                    <div className="absolute z-20 mt-2 w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 shadow-lg max-h-64 overflow-y-auto">
                      {searchResults.map((profile) => (
                        <button
                          key={profile.id}
                          onClick={() => handleSelectProfile(profile)}
                          className="w-full flex items-center gap-3 p-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors border-b last:border-b-0 border-gray-100 dark:border-gray-800"
                        >
                          <Avatar className="w-10 h-10">
                            <AvatarImage
                              src={getHighResTwitterAvatar(
                                profile.image_url || "",
                              )}
                            />
                            <AvatarFallback className="bg-gradient-to-br from-amber-100 to-amber-200 text-amber-700 font-semibold text-sm">
                              {(profile.first_name ||
                                profile.x_handle)?.[0]?.toUpperCase() || "?"}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 text-left min-w-0">
                            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                              {profile.first_name} {profile.last_name}
                            </p>
                            <p className="text-xs text-gray-500 truncate">
                              @{profile.x_handle.replace("@", "")}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Recording controls */}
            <RecordingControls
              disabled={isSubmitting}
              onTranscriptReady={(transcript) => setWhyGreat(transcript)}
              onRecordingReady={(blob, mediaType) => {
                setRecordedBlob(blob);
                setRecordedMediaType(mediaType);
              }}
              onRecordingRemoved={() => {
                setRecordedBlob(null);
                setRecordedMediaType(null);
              }}
            />

            {/* Why they&apos;d be great */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Why they&apos;d be great <span className="text-red-500">*</span>
              </label>
              <Textarea
                placeholder={`What makes this person a compelling guest for ${podcast.name}? What unique perspective or expertise could they share?`}
                value={whyGreat}
                onChange={(e) => setWhyGreat(e.target.value)}
                rows={4}
                className="resize-none"
              />
              <p className="mt-1 text-xs text-gray-500">
                This will be shown as the reasoning on the leaderboard.
              </p>
            </div>

            {/* Warm connection checkbox */}
            <div className="space-y-3">
              <div className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
                <Checkbox
                  id="warm-connection"
                  checked={hasWarmConnection}
                  onCheckedChange={(checked) =>
                    setHasWarmConnection(checked === true)
                  }
                  className="mt-0.5"
                />
                <label
                  htmlFor="warm-connection"
                  className="text-sm cursor-pointer"
                >
                  <span className="font-medium text-gray-900 dark:text-white">
                    I have a personal connection
                  </span>
                  <p className="text-gray-600 dark:text-gray-400 mt-0.5">
                    I know this person and would be willing to help make an
                    introduction
                  </p>
                </label>
              </div>

              {/* Conditional details textarea */}
              {hasWarmConnection && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    How do you know them?
                  </label>
                  <Textarea
                    placeholder="E.g., 'We worked together at X' or 'Met at Y conference, we keep in touch'"
                    value={warmConnectionDetails}
                    onChange={(e) => setWarmConnectionDetails(e.target.value)}
                    rows={2}
                    className="resize-none"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    This helps the host understand how you can facilitate an
                    intro.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
            <Button
              onClick={handleSubmit}
              disabled={!selectedProfile || !whyGreat.trim() || isSubmitting}
              variant="primary"
              size="lg"
              className="w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  Submitting...
                </>
              ) : (
                "Submit Suggestion"
              )}
            </Button>
          </div>
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl pointer-events-auto max-h-[95vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-author text-lg font-bold text-gray-900 dark:text-white">
            Suggest a Guest
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual: Speaker → Podcast */}
        <div className="flex items-center justify-center gap-3 py-4 px-4 bg-gray-50 dark:bg-gray-800/50">
          {selectedProfile ? (
            <div className="relative">
              <div className="absolute -inset-1 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                <div className="rounded-full bg-white dark:bg-gray-900 p-[2px]">
                  <Avatar className="w-12 h-12">
                    <AvatarImage
                      src={getHighResTwitterAvatar(
                        selectedProfile.image_url || "",
                      )}
                    />
                    <AvatarFallback className="font-bold bg-gradient-to-br from-amber-100 to-amber-200 text-amber-700">
                      {displayName?.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-12 h-12 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
              <span className="text-xl font-bold text-gray-400">?</span>
            </div>
          )}

          <BlinkerArrow size="md" direction="right" duration={4000} />

          <div className="relative">
            <div className="absolute -inset-1 rounded-xl opacity-50 blur-md animate-pulse bg-purple-500" />
            <div className="relative rounded-xl bg-purple-500 p-[2px]">
              <div className="rounded-lg bg-white dark:bg-gray-900 p-[2px]">
                <div className="w-12 h-12 rounded-lg overflow-hidden">
                  {podcast.image_url ? (
                    <Image
                      src={podcast.image_url}
                      alt={podcast.name}
                      width={48}
                      height={48}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-purple-500 text-xl bg-purple-50">
                      🎙
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Form (same as desktop but with smaller spacing) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Profile Search */}
          <div ref={searchContainerMobileRef} className="relative">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Name of guest <span className="text-red-500">*</span>
            </label>
            {selectedProfile ? (
              <div className="flex items-center gap-3 p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl">
                <Avatar className="w-9 h-9">
                  <AvatarImage
                    src={getHighResTwitterAvatar(
                      selectedProfile.image_url || "",
                    )}
                  />
                  <AvatarFallback className="bg-gradient-to-br from-amber-100 to-amber-200 text-amber-700 font-semibold text-sm">
                    {displayName?.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {displayName}
                  </p>
                  <p className="text-xs text-gray-500 truncate">
                    @{selectedProfile.x_handle.replace("@", "")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProfile(null)}
                  className="p-1 text-gray-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  type="text"
                  placeholder="Search by name or @handle..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowResults(true);
                  }}
                  onFocus={() => setShowResults(true)}
                  className="pl-10 h-10"
                />
                {isSearching && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                )}
              </div>
            )}
          </div>

          {/* Recording controls (mobile) */}
          <RecordingControls
            disabled={isSubmitting}
            onTranscriptReady={(transcript) => setWhyGreat(transcript)}
            onRecordingReady={(blob, mediaType) => {
              setRecordedBlob(blob);
              setRecordedMediaType(mediaType);
            }}
            onRecordingRemoved={() => {
              setRecordedBlob(null);
              setRecordedMediaType(null);
            }}
          />

          {/* Why they&apos;d be great */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Why they&apos;d be great <span className="text-red-500">*</span>
            </label>
            <Textarea
              placeholder="What makes this person compelling?"
              value={whyGreat}
              onChange={(e) => setWhyGreat(e.target.value)}
              rows={3}
              className="resize-none text-sm"
            />
          </div>

          {/* Warm connection checkbox - Mobile */}
          <div className="space-y-2">
            <div className="flex items-start gap-2.5 p-2.5 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
              <Checkbox
                id="warm-connection-mobile"
                checked={hasWarmConnection}
                onCheckedChange={(checked) =>
                  setHasWarmConnection(checked === true)
                }
                className="mt-0.5"
              />
              <label
                htmlFor="warm-connection-mobile"
                className="text-sm cursor-pointer"
              >
                <span className="font-medium text-gray-900 dark:text-white">
                  I have a personal connection
                </span>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                  Willing to help make an introduction
                </p>
              </label>
            </div>

            {/* Conditional details textarea - Mobile */}
            {hasWarmConnection && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  How do you know them?
                </label>
                <Textarea
                  placeholder="E.g., 'Worked together at X'"
                  value={warmConnectionDetails}
                  onChange={(e) => setWarmConnectionDetails(e.target.value)}
                  rows={2}
                  className="resize-none text-sm"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 pb-safe">
          <Button
            onClick={handleSubmit}
            disabled={!selectedProfile || !whyGreat.trim() || isSubmitting}
            variant="primary"
            size="lg"
            className="w-full"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Submitting...
              </>
            ) : (
              "Submit Suggestion"
            )}
          </Button>
        </div>
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">{isOpen && modalContent}</AnimatePresence>,
    portalContainer,
  );
}

export default GuestSuggestionModalV2;
