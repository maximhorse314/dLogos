"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Search,
  Loader2,
  ChevronDown,
  Check,
} from "lucide-react";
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
import type { Podcast, PodcastNomination } from "@/interfaces/podcast";
import type { DwarkeshField } from "./DwarkeshPodcastPage";

const FIELDS: DwarkeshField[] = ["Bio", "History", "Econ", "Math", "Physics", "AI", "Other"];

interface ProfileSearchResult {
  id: string;
  first_name?: string;
  last_name?: string;
  x_handle: string;
  bio?: string;
  image_url?: string;
  fields?: string[];
}

interface DwarkeshGuestSuggestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (nomination: PodcastNomination) => void;
  podcast: Podcast;
}

export function DwarkeshGuestSuggestionModal({
  isOpen,
  onClose,
  onSuccess,
  podcast,
}: DwarkeshGuestSuggestionModalProps) {
  const { userInfo, userSignedIn } = useAuthState();
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  // Form state
  const [selectedProfile, setSelectedProfile] = useState<ProfileSearchResult | null>(null);
  const [selectedField, setSelectedField] = useState<DwarkeshField | null>(null);
  const [whyGreat, setWhyGreat] = useState("");
  const [email, setEmail] = useState("");
  const [hasWarmConnection, setHasWarmConnection] = useState(false);
  const [warmConnectionDetails, setWarmConnectionDetails] = useState("");

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ProfileSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchContainerMobileRef = useRef<HTMLDivElement>(null);

  // Field dropdown state
  const [showFieldDropdown, setShowFieldDropdown] = useState(false);
  const fieldDropdownRef = useRef<HTMLDivElement>(null);
  const fieldDropdownMobileRef = useRef<HTMLDivElement>(null);

  // Submit state
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      // Check both desktop and mobile search container refs
      const isInsideDesktopSearch = searchContainerRef.current?.contains(event.target as Node);
      const isInsideMobileSearch = searchContainerMobileRef.current?.contains(event.target as Node);
      if (!isInsideDesktopSearch && !isInsideMobileSearch) {
        setShowResults(false);
      }
      // Check both desktop and mobile field dropdown refs
      const isInsideDesktopDropdown = fieldDropdownRef.current?.contains(event.target as Node);
      const isInsideMobileDropdown = fieldDropdownMobileRef.current?.contains(event.target as Node);
      if (!isInsideDesktopDropdown && !isInsideMobileDropdown) {
        setShowFieldDropdown(false);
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

      const response = await fetch(`/api/v2/profiles/search?${params.toString()}`);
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
  const handleSelectProfile = (profile: ProfileSearchResult) => {
    setSelectedProfile(profile);
    setSearchQuery("");
    setShowResults(false);
    // Auto-select field if profile has one
    if (profile.fields && profile.fields.length > 0) {
      const matchingField = FIELDS.find((f) => profile.fields?.includes(f));
      if (matchingField) {
        setSelectedField(matchingField);
      }
    }
  };

  // Handle submit - uses nomination signatures API
  const handleSubmit = async () => {
    if (!selectedProfile || !selectedField || !whyGreat.trim()) {
      toast({
        title: "Missing information",
        description: "Please fill in all required fields.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // Get access token for authenticated request
      const accessToken = await getFEAccessToken();
      if (!accessToken) {
        throw new Error("Not authenticated. Please sign in again.");
      }

      // Normalize the x_handle (remove @ prefix for URL)
      const normalizedHandle = selectedProfile.x_handle.replace(/^@/, "").toLowerCase();

      // Use the signatures API instead of nomination-votes
      // POST /api/v2/podcasts/{id}/nominations/{xHandle}/signatures
      const response = await fetch(
        `/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandle}/signatures`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            // Signature fields
            email: userInfo?.email || email,
            first_name: userInfo?.first_name || userInfo?.email?.split("@")[0] || "Anonymous",
            last_name: userInfo?.last_name || "",
            // The "why they'd be great" becomes the comment field
            comment: whyGreat.trim(),
            // Metadata fields
            field: selectedField,
            has_warm_connection: hasWarmConnection,
            warm_connection_details: hasWarmConnection ? warmConnectionDetails.trim() : undefined,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        // Handle "already signed" as a soft error - user can still share
        if (response.status === 409) {
          toast({
            title: "Already suggested",
            description: `You've already suggested ${selectedProfile.first_name || selectedProfile.x_handle}. Share to help them rise!`,
          });
          // Create a mock nomination for the share modal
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
              fields: selectedProfile.fields || (selectedField ? [selectedField] : []),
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

      // Reset form
      setSelectedProfile(null);
      setSelectedField(null);
      setWhyGreat("");
      setSearchQuery("");
      setHasWarmConnection(false);
      setWarmConnectionDetails("");

      // Build nomination data from the signature response for the share modal
      const signature = data.data?.signature;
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
          fields: selectedProfile.fields || (selectedField ? [selectedField] : []),
        },
        // Map signature to vote format for backwards compatibility
        votes: signature ? [{
          id: signature.id,
          podcast_id: podcast.id,
          x_handle: selectedProfile.x_handle,
          voter_id: signature.signer_id,
          comment: signature.comment,
          created_at: signature.created_at,
          updated_at: signature.created_at,
          source: "app" as const,
        }] : undefined,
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

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedProfile(null);
      setSelectedField(null);
      setWhyGreat("");
      setSearchQuery("");
      setShowResults(false);
      setShowFieldDropdown(false);
      setHasWarmConnection(false);
      setWarmConnectionDetails("");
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
        className="fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-white dark:bg-[#111] rounded-2xl overflow-hidden shadow-2xl border border-gray-200 dark:border-dld-white/10 max-w-lg w-full max-h-[90vh] pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-dld-white/10">
            <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">
              Suggest a Guest
            </h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors p-1"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Visual: Speaker → Podcast */}
          <div className="flex items-center justify-center gap-4 py-6 px-6 bg-gray-50 dark:bg-dld-white/[0.03]">
            {/* Speaker (gold ring or placeholder) */}
            {selectedProfile ? (
              <div className="relative">
                {/* Gold glow */}
                <div className="absolute -inset-1.5 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
                {/* Gold ring */}
                <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                  <div className="rounded-full bg-white dark:bg-[#111] p-[2px]">
                    <Avatar className="w-16 h-16">
                      <AvatarImage
                        src={getHighResTwitterAvatar(selectedProfile.image_url || "")}
                        alt={displayName || ""}
                      />
                      <AvatarFallback className="text-lg font-bold bg-gradient-to-br from-amber-900/50 to-amber-800/50 text-amber-300">
                        {displayName?.slice(0, 2).toUpperCase() || "?"}
                      </AvatarFallback>
                    </Avatar>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
                <span className="text-2xl font-bold text-gray-500">?</span>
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
                <div className="rounded-lg bg-white dark:bg-[#111] p-[2px]">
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
                      <div className="w-full h-full flex items-center justify-center text-purple-500 text-2xl bg-purple-900/30">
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
              <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                Name of guest <span className="text-red-500">*</span>
              </label>
              {selectedProfile ? (
                <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-dld-white/[0.04] rounded-xl border border-gray-200 dark:border-dld-white/10">
                  <Avatar className="w-10 h-10">
                    <AvatarImage src={getHighResTwitterAvatar(selectedProfile.image_url || "")} />
                    <AvatarFallback className="bg-gradient-to-br from-amber-900/50 to-amber-800/50 text-amber-300 font-semibold">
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
                    className="p-1.5 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                    <Input
                      type="text"
                      placeholder='Search by name or X handle (e.g., "@naval")...'
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowResults(true);
                      }}
                      onFocus={() => setShowResults(true)}
                      className="pl-10 bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                    />
                    {isSearching && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                    )}
                  </div>

                  {/* Search Results Dropdown */}
                  {showResults && searchResults.length > 0 && (
                    <div className="absolute z-20 mt-2 w-full bg-white dark:bg-[#111] rounded-xl border border-gray-200 dark:border-dld-white/10 shadow-lg max-h-64 overflow-y-auto">
                      {searchResults.map((profile) => (
                        <button
                          key={profile.id}
                          onClick={() => handleSelectProfile(profile)}
                          className="w-full flex items-center gap-3 p-3 hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] transition-colors border-b last:border-b-0 border-gray-100 dark:border-dld-white/5"
                        >
                          <Avatar className="w-10 h-10">
                            <AvatarImage src={getHighResTwitterAvatar(profile.image_url || "")} />
                            <AvatarFallback className="bg-gradient-to-br from-amber-900/50 to-amber-800/50 text-amber-300 font-semibold text-sm">
                              {(profile.first_name || profile.x_handle)?.[0]?.toUpperCase() || "?"}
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

            {/* Field Dropdown */}
            <div ref={fieldDropdownRef} className="relative">
              <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                Field <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setShowFieldDropdown(!showFieldDropdown)}
                className="w-full flex items-center justify-between px-4 py-2.5 bg-gray-50 dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 rounded-xl text-left hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors"
              >
                <span className={selectedField ? "text-gray-900 dark:text-white" : "text-gray-500"}>
                  {selectedField || "Select a field..."}
                </span>
                <ChevronDown className="w-4 h-4 text-gray-400" />
              </button>

              {showFieldDropdown && (
                <div className="absolute z-50 mt-2 w-full bg-white dark:bg-[#111] rounded-xl border border-gray-200 dark:border-dld-white/10 shadow-lg overflow-hidden">
                  {FIELDS.map((field) => (
                    <button
                      type="button"
                      key={field}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedField(field);
                        setShowFieldDropdown(false);
                      }}
                      className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] transition-colors text-left"
                    >
                      <span className="text-gray-900 dark:text-white">{field}</span>
                      {selectedField === field && (
                        <Check className="w-4 h-4 text-dld-violet" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Why they&apos;d be great */}
            <div>
              <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                Why they&apos;d be great <span className="text-red-500">*</span>
              </label>
              <Textarea
                placeholder="What makes this person a compelling guest for Dwarkesh? What unique perspective or expertise could they share?"
                value={whyGreat}
                onChange={(e) => setWhyGreat(e.target.value)}
                rows={4}
                className="resize-none bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
              />
              <p className="mt-1 text-xs text-gray-400 dark:text-gray-600">
                This will be shown as the reasoning on the leaderboard.
              </p>
            </div>

            {/* Warm connection checkbox */}
            <div className="space-y-3">
              <div className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800/50">
                <Checkbox
                  id="warm-connection"
                  checked={hasWarmConnection}
                  onCheckedChange={(checked) => setHasWarmConnection(checked === true)}
                  className="mt-0.5 border-amber-700 data-[state=checked]:bg-amber-600 data-[state=checked]:border-amber-600"
                />
                <label htmlFor="warm-connection" className="text-sm cursor-pointer">
                  <span className="font-medium text-gray-900 dark:text-white">
                    I have a personal connection
                  </span>
                  <p className="text-gray-500 dark:text-gray-400 mt-0.5">
                    I know this person and would be willing to help make an introduction
                  </p>
                </label>
              </div>

              {/* Conditional details textarea */}
              {hasWarmConnection && (
                <div>
                  <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                    How do you know them?
                  </label>
                  <Textarea
                    placeholder="E.g., 'We worked together at X' or 'Met at Y conference, we keep in touch'"
                    value={warmConnectionDetails}
                    onChange={(e) => setWarmConnectionDetails(e.target.value)}
                    rows={2}
                    className="resize-none bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                  />
                  <p className="mt-1 text-xs text-gray-400 dark:text-gray-600">
                    This helps the host understand how you can facilitate an intro.
                  </p>
                </div>
              )}
            </div>

            {/* Email - auto-filled and read-only if logged in */}
            {userSignedIn && userInfo?.email ? (
              <div>
                <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                  Your email
                </label>
                <Input
                  type="email"
                  value={userInfo.email}
                  disabled
                  className="bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-400 cursor-not-allowed"
                />
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-600">
                  We&apos;ll notify you when this guest appears on the podcast.
                </p>
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                  Your email <span className="text-gray-400 dark:text-gray-600">(for updates)</span>
                </label>
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                />
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-600">
                  We&apos;ll notify you when this guest appears on the podcast.
                </p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-gray-200 dark:border-dld-white/10 bg-gray-50 dark:bg-dld-white/[0.03]">
            <Button
              onClick={handleSubmit}
              disabled={!selectedProfile || !selectedField || !whyGreat.trim() || isSubmitting}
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
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-[#111] rounded-t-2xl shadow-2xl border-t border-gray-200 dark:border-dld-white/10 pointer-events-auto max-h-[95vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-dld-white/10">
          <h2 className="font-author text-lg font-bold text-gray-900 dark:text-white">
            Suggest a Guest
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual: Speaker → Podcast */}
        <div className="flex items-center justify-center gap-3 py-4 px-4 bg-gray-50 dark:bg-dld-white/[0.03]">
          {selectedProfile ? (
            <div className="relative">
              <div className="absolute -inset-1 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                <div className="rounded-full bg-white dark:bg-[#111] p-[2px]">
                  <Avatar className="w-12 h-12">
                    <AvatarImage src={getHighResTwitterAvatar(selectedProfile.image_url || "")} />
                    <AvatarFallback className="font-bold bg-gradient-to-br from-amber-900/50 to-amber-800/50 text-amber-300">
                      {displayName?.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-12 h-12 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
              <span className="text-xl font-bold text-gray-500">?</span>
            </div>
          )}

          <BlinkerArrow size="md" direction="right" duration={4000} />

          <div className="relative">
            <div className="absolute -inset-1 rounded-xl opacity-50 blur-md animate-pulse bg-purple-500" />
            <div className="relative rounded-xl bg-purple-500 p-[2px]">
              <div className="rounded-lg bg-white dark:bg-[#111] p-[2px]">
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
                    <div className="w-full h-full flex items-center justify-center text-purple-500 text-xl bg-purple-900/30">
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
            <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
              Name of guest <span className="text-red-500">*</span>
            </label>
            {selectedProfile ? (
              <div className="flex items-center gap-3 p-2.5 bg-gray-50 dark:bg-dld-white/[0.04] rounded-xl border border-gray-200 dark:border-dld-white/10">
                <Avatar className="w-9 h-9">
                  <AvatarImage src={getHighResTwitterAvatar(selectedProfile.image_url || "")} />
                  <AvatarFallback className="bg-gradient-to-br from-amber-900/50 to-amber-800/50 text-amber-300 font-semibold text-sm">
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
                  className="p-1 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <Input
                  type="text"
                  placeholder='Search by name or @handle...'
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowResults(true);
                  }}
                  onFocus={() => setShowResults(true)}
                  className="pl-10 h-10 bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                />
                {isSearching && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                )}
              </div>
            )}
          </div>

          {/* Field Dropdown */}
          <div ref={fieldDropdownMobileRef} className="relative">
            <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
              Field <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => setShowFieldDropdown(!showFieldDropdown)}
              className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 rounded-xl text-left text-sm hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors"
            >
              <span className={selectedField ? "text-gray-900 dark:text-white" : "text-gray-500"}>
                {selectedField || "Select a field..."}
              </span>
              <ChevronDown className="w-4 h-4 text-gray-400" />
            </button>

            {showFieldDropdown && (
              <div className="absolute z-50 mt-1 w-full bg-white dark:bg-[#111] rounded-xl border border-gray-200 dark:border-dld-white/10 shadow-lg overflow-hidden">
                {FIELDS.map((field) => (
                  <button
                    type="button"
                    key={field}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedField(field);
                      setShowFieldDropdown(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] text-sm text-left"
                  >
                    <span className="text-gray-900 dark:text-white">{field}</span>
                    {selectedField === field && <Check className="w-4 h-4 text-dld-violet" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Why they&apos;d be great */}
          <div>
            <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
              Why they&apos;d be great <span className="text-red-500">*</span>
            </label>
            <Textarea
              placeholder="What makes this person compelling?"
              value={whyGreat}
              onChange={(e) => setWhyGreat(e.target.value)}
              rows={3}
              className="resize-none text-sm bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
            />
          </div>

          {/* Warm connection checkbox - Mobile */}
          <div className="space-y-2">
            <div className="flex items-start gap-2.5 p-2.5 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800/50">
              <Checkbox
                id="warm-connection-mobile"
                checked={hasWarmConnection}
                onCheckedChange={(checked) => setHasWarmConnection(checked === true)}
                className="mt-0.5 border-amber-700 data-[state=checked]:bg-amber-600 data-[state=checked]:border-amber-600"
              />
              <label htmlFor="warm-connection-mobile" className="text-sm cursor-pointer">
                <span className="font-medium text-gray-900 dark:text-white">
                  I have a personal connection
                </span>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Willing to help make an introduction
                </p>
              </label>
            </div>

            {/* Conditional details textarea - Mobile */}
            {hasWarmConnection && (
              <div>
                <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                  How do you know them?
                </label>
                <Textarea
                  placeholder="E.g., 'Worked together at X'"
                  value={warmConnectionDetails}
                  onChange={(e) => setWarmConnectionDetails(e.target.value)}
                  rows={2}
                  className="resize-none text-sm bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                />
              </div>
            )}
          </div>

          {/* Email - auto-filled and read-only if logged in */}
          {userSignedIn && userInfo?.email ? (
            <div>
              <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                Your email
              </label>
              <Input
                type="email"
                value={userInfo.email}
                disabled
                className="h-10 bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-400 cursor-not-allowed"
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                Your email <span className="text-gray-400 dark:text-gray-600">(optional)</span>
              </label>
              <Input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 bg-gray-50 dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-4 border-t border-gray-200 dark:border-dld-white/10 bg-gray-50 dark:bg-dld-white/[0.03] pb-safe">
          <Button
            onClick={handleSubmit}
            disabled={!selectedProfile || !selectedField || !whyGreat.trim() || isSubmitting}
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
    portalContainer
  );
}

export default DwarkeshGuestSuggestionModal;
