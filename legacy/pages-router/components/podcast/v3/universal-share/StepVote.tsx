"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import useSWR from "swr";
import { Search, Wand2, Pencil } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3/V3Primitives";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { WhyItMattersInput } from "@/components/podcast/WhyItMattersInput";
import { getHighResTwitterAvatar, getAvatarImageUrl } from "@/utils/utils";
import { getFEAccessToken } from "@/utils/auth";
import { useAuthState } from "@/hooks/useAuthState";
import { toast } from "@/components/ui/use-toast";
import SpeakerCarousel from "./SpeakerCarousel";
import type { Podcast } from "@/interfaces/podcast";
import type { V3Nominee } from "../types";
import type { ProfileSearchResult, VoteResult } from "./types";

import Image from "next/image";
const HANDLE_SEARCH_PHRASES = [
  "Sliding into their DMs... just kidding, checking the database",
  "Summoning from the depths of the internet",
  "Asking around... someone's gotta know this person",
  "Running background checks (the legal kind)",
  "Consulting the oracle of social media",
  "Pinging the mothership for intel",
  "Dusting off the Rolodex... do people still say that?",
  "Hacking the mainframe... not really, just searching",
  "Deploying carrier pigeons to locate them",
  "Checking if they're famous enough for our database",
];

interface StepVoteProps {
  podcast?: Podcast;
  nominees?: V3Nominee[];
  onVote: (result: VoteResult, podcast?: Podcast) => void;
  /** Pre-select a nominee (speaker) in the vote step. */
  initialNominee?: ProfileSearchResult;
  /** Called when the user selects a podcast in the vote step (when no podcast is pre-provided). */
  onPodcastSelected?: (podcast: Podcast) => void;
  /**
   * Comment mode reuses this screen to let an existing signer attach a
   * comment / audio / video to their nomination signature. When on, the CTA
   * label switches to Submit/Update, the input pre-fills from initialComment,
   * and submission hits the signature's comment/video endpoints instead of
   * recording a new vote. `podcast` + `initialNominee` + `signatureId` must
   * be provided in this mode.
   */
  commentMode?: boolean;
  initialComment?: string | null;
  signatureId?: string;
  onCommentComplete?: (submittedComment?: string) => void;
}

export default function StepVote({
  podcast,
  nominees = [],
  onVote,
  initialNominee,
  onPodcastSelected,
  commentMode = false,
  initialComment,
  signatureId,
  onCommentComplete,
}: StepVoteProps) {
  const { userInfo } = useAuthState();

  // If no podcast was pre-provided, the user must select one first.
  const [localPodcast, setLocalPodcast] = useState<Podcast | null>(podcast ?? null);
  const [podcastSearchQuery, setPodcastSearchQuery] = useState("");
  const [podcastSearchResults, setPodcastSearchResults] = useState<Podcast[]>([]);
  const [isSearchingPodcast, setIsSearchingPodcast] = useState(false);
  const [showPodcastResults, setShowPodcastResults] = useState(false);
  const podcastDropdownRef = useRef<HTMLDivElement>(null);

  // Sync localPodcast when podcast prop changes (e.g. parent passes one after mount)
  useEffect(() => {
    if (podcast) setLocalPodcast(podcast);
  }, [podcast]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ProfileSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<ProfileSearchResult | null>(
    initialNominee ?? null
  );
  // Treat the legacy "..." placeholder (written by older nominate flow when the
  // user skipped the comment) as empty so the textarea doesn't pre-fill with dots.
  const normalizedInitialComment = initialComment === "..." ? "" : (initialComment || "");
  const [whyGreat, setWhyGreat] = useState(normalizedInitialComment);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recordingPhase, setRecordingPhase] = useState<string>("idle");

  // Comment-mode-only state: track the recorded blob so we can upload it to Mux
  // after the comment PUT succeeds. In vote mode we ignore the blob and only
  // use the transcript (matches pre-existing behavior).
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const [recordedMediaType, setRecordedMediaType] = useState<"video" | "audio" | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "uploading" | "processing">("idle");
  const isEditing = commentMode && !!normalizedInitialComment;

  const [handleSearchPhraseIndex, setHandleSearchPhraseIndex] = useState(0);

  // Fetch vote count for selected speaker
  const normalizedHandle = selectedProfile?.x_handle?.replace(/^@/, "").toLowerCase();
  const votesKey = selectedProfile && normalizedHandle && localPodcast
    ? `/api/v2/podcasts/${localPodcast.id}/nominations/${normalizedHandle}/signatures?limit=5`
    : null;
  const { data: votesData } = useSWR(votesKey, (url: string) => fetch(url).then(r => r.json()), {
    revalidateOnFocus: false,
    keepPreviousData: false,
  });
  const votesCount = votesData?.data?.pagination?.total || votesData?.data?.signatures?.length || 0;
  const voters = (votesData?.data?.signatures || []).slice(0, 5).map((s: any) => ({
    name: s.voter?.first_name || s.voter?.username || "Fan",
    image: getAvatarImageUrl(s.voter?.image_url) || "",
  }));

  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isSearchingByHandle = searchQuery.trim().startsWith("@") && searchQuery.trim().length >= 2;

  // Rotate phrases while searching by handle
  useEffect(() => {
    if (!isSearchingByHandle || !isSearching) {
      setHandleSearchPhraseIndex(Math.floor(Math.random() * HANDLE_SEARCH_PHRASES.length));
      return;
    }
    const interval = setInterval(() => {
      setHandleSearchPhraseIndex(prev => (prev + 1) % HANDLE_SEARCH_PHRASES.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [isSearchingByHandle, isSearching]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowResults(false);
      }
      if (podcastDropdownRef.current && !podcastDropdownRef.current.contains(e.target as Node)) {
        setShowPodcastResults(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Search podcasts
  const podcastSearchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchPodcasts = useCallback(async (query: string) => {
    if (query.length < 2) {
      setPodcastSearchResults([]);
      return;
    }
    setIsSearchingPodcast(true);
    try {
      const params = new URLSearchParams({ search: query, limit: "8" });
      const response = await fetch(`/api/v2/podcasts?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setPodcastSearchResults(data.data?.podcasts || []);
          setShowPodcastResults(true);
        }
      }
    } catch (error) {
      console.error("Failed to search podcasts:", error);
    } finally {
      setIsSearchingPodcast(false);
    }
  }, []);

  useEffect(() => {
    if (podcastSearchTimeoutRef.current) clearTimeout(podcastSearchTimeoutRef.current);
    podcastSearchTimeoutRef.current = setTimeout(() => {
      searchPodcasts(podcastSearchQuery);
    }, 300);
    return () => {
      if (podcastSearchTimeoutRef.current) clearTimeout(podcastSearchTimeoutRef.current);
    };
  }, [podcastSearchQuery, searchPodcasts]);

  const handleSelectPodcast = useCallback((p: Podcast) => {
    setLocalPodcast(p);
    onPodcastSelected?.(p);
    setPodcastSearchQuery("");
    setShowPodcastResults(false);
  }, [onPodcastSelected]);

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
          setShowResults(true);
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

  // Handle profile selection from search
  const handleSelectProfile = useCallback((profile: ProfileSearchResult) => {
    setSelectedProfile(profile);
    setSearchQuery("");
    setShowResults(false);
  }, []);

  // Handle nominee selection from carousel
  const handleCarouselSelect = useCallback((nominee: V3Nominee) => {
    setSelectedProfile({
      id: nominee.profileId || nominee.xHandle,
      x_handle: nominee.xHandle,
      slug: nominee.slug,
      first_name: nominee.name,
      image_url: nominee.image,
    });
    setShowResults(false);
  }, []);

  // Submit vote
  const handleVote = async () => {
    if (!selectedProfile || !localPodcast) return;
    setIsSubmitting(true);
    try {
      const accessToken = await getFEAccessToken();

      const normalizedHandle = selectedProfile.x_handle.replace(/^@/, "").toLowerCase();
      const response = await fetch(
        `/api/v2/podcasts/${localPodcast.id}/nominations/${normalizedHandle}/signatures`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            first_name: userInfo?.first_name || "Anonymous",
            last_name: userInfo?.last_name || "",
            email: userInfo?.email || "",
            comment: whyGreat.trim() || undefined,
          }),
        }
      );
      const data = await response.json();

      // 409 = already voted — treat as success
      if (!response.ok && response.status !== 409) {
        throw new Error(data.message || data.error || "Failed to vote");
      }

      toast({ title: `Vote recorded for ${selectedProfile.first_name || selectedProfile.x_handle}` });
      // Server returns the sequential signature_number for the new vote. Fall back
      // to the pre-vote total + 1 when the "already signed" / 409 paths don't
      // include a fresh number in the response.
      const signatureNumber =
        data.data?.signature?.signature_number ??
        data.data?.signature_number ??
        (votesCount > 0 ? votesCount : 1);
      onVote(
        { nominee: selectedProfile, votesCount: signatureNumber },
        localPodcast ?? undefined
      );
    } catch (error) {
      console.error("Vote failed:", error);
      toast({ title: "Failed to record vote", description: "Please try again.", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Comment-mode submission: updates the signature's comment and, if the user
  // recorded audio/video, uploads the blob to Mux through the nomination_videos
  // pipeline and polls for readiness.
  const handleCommentSubmit = async () => {
    if (!selectedProfile || !localPodcast || !signatureId) return;
    const trimmedComment = whyGreat.trim();
    if (!trimmedComment && !recordingBlob) return;

    setIsSubmitting(true);
    try {
      const normalizedHandle = selectedProfile.x_handle.replace(/^@/, "").toLowerCase();
      const accessToken = await getFEAccessToken();
      const authHeaders: Record<string, string> = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

      // 1) Persist the text/transcript to the signature comment.
      if (trimmedComment) {
        const res = await fetch(
          `/api/v2/podcasts/${localPodcast.id}/nominations/${normalizedHandle}/signatures/${signatureId}/comment`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json", ...authHeaders },
            body: JSON.stringify({ comment: trimmedComment }),
          }
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body?.message || body?.error || "Failed to save comment");
        }
      }

      // 2) Upload the recording (audio or video) to Mux, if attached.
      if (recordingBlob && recordedMediaType) {
        setUploadStatus("uploading");
        setUploadProgress(0);

        const uploadRes = await fetch(
          `/api/v2/podcasts/${localPodcast.id}/nominations/${normalizedHandle}/videos/upload`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
            body: JSON.stringify({
              signature_id: signatureId,
              media_type: recordedMediaType,
            }),
          }
        );
        if (!uploadRes.ok) throw new Error("Failed to get upload URL");
        const { data: uploadData } = await uploadRes.json();
        const { mux_upload_url, video_id } = uploadData;

        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.upload.addEventListener("progress", (e) => {
            if (e.lengthComputable) {
              setUploadProgress(Math.round((e.loaded / e.total) * 100));
            }
          });
          xhr.open("PUT", mux_upload_url);
          xhr.setRequestHeader("Content-Type", recordingBlob.type);
          xhr.onload = () =>
            xhr.status >= 200 && xhr.status < 300
              ? resolve()
              : reject(new Error("Upload failed"));
          xhr.onerror = () => reject(new Error("Network error during upload"));
          xhr.send(recordingBlob);
        });

        // Poll Mux for readiness (bounded — success returns as soon as Mux
        // reports ready; timeout is treated as success since the upload itself
        // succeeded).
        setUploadStatus("processing");
        let attempts = 0;
        while (attempts < 60) {
          await new Promise((r) => setTimeout(r, 2000));
          const statusRes = await fetch(
            `/api/v2/podcasts/${localPodcast.id}/nominations/${normalizedHandle}/videos/${video_id}/status`,
            { headers: authHeaders }
          );
          if (statusRes.ok) {
            const { data } = await statusRes.json();
            if (data.status === "ready") break;
            if (data.status === "error") throw new Error("Media processing failed");
          }
          attempts++;
        }
      }

      toast({ title: "Thanks for sharing your voice!" });
      onCommentComplete?.(trimmedComment || undefined);
    } catch (err) {
      console.error("Comment submit failed:", err);
      toast({
        title: "Failed to submit",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
      setIsSubmitting(false);
      setUploadStatus("idle");
    }
  };

  const displayName = selectedProfile?.first_name || selectedProfile?.x_handle || "";
  const avatarUrl = selectedProfile?.image_url
    ? getHighResTwitterAvatar(selectedProfile.image_url)
    : undefined;

  return (
    <div>
      {/* Avatar Row */}
      <div className="flex items-center justify-center gap-3 py-4 px-5 bg-gray-50 dark:bg-dld-white/[0.03]">
        {selectedProfile ? (
          initialNominee ? (
            // Pre-filled speaker: show avatar without edit (speaker is fixed)
            <GoldRingAvatar
              size="lg"
              name={displayName}
              imageUrl={avatarUrl}
            />
          ) : (
            <button
              onClick={() => setSelectedProfile(null)}
              className="relative group cursor-pointer"
            >
              <GoldRingAvatar
                size="lg"
                name={displayName}
                imageUrl={avatarUrl}
              />
              <div className="absolute inset-0 bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Pencil className="w-4 h-4 text-white" />
              </div>
            </button>
          )
        ) : (
          <div className="w-14 h-14 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center text-gray-400 text-lg font-bold">
            ?
          </div>
        )}

        <BlinkerArrow size="sm" />

        {localPodcast ? (
          <PodcastGradientBorder>
            <Image
              src={localPodcast.image_url || ""}
              alt={localPodcast.name}
              width={48}
              height={48}
              sizes="48px"
              className="w-12 h-12 rounded-lg object-cover"
            />
          </PodcastGradientBorder>
        ) : (
          <div className="w-[52px] h-[52px] rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center text-gray-400">
            <Search className="w-5 h-5" />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="px-5 py-3 flex flex-col min-h-[220px]">

        {/* Scrollable content — grows to fill space above the vote button */}
        <div className="flex-1">

        {/* Podcast selector — shown when no podcast is pre-provided */}
        {!localPodcast && (
          <div className="mb-4" ref={podcastDropdownRef}>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Which podcast should they appear on?
            </p>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <input
                className="w-full pl-10 pr-3 py-3 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-base text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
                placeholder="Search podcasts..."
                value={podcastSearchQuery}
                onChange={(e) => setPodcastSearchQuery(e.target.value)}
                onFocus={() => {
                  if (podcastSearchResults.length > 0) setShowPodcastResults(true);
                }}
              />
              {isSearchingPodcast && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <svg className="w-4 h-4 animate-spin text-dld-violet" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                </div>
              )}
              {showPodcastResults && podcastSearchResults.length > 0 && (
                <div className="absolute z-50 left-0 right-0 mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-dld-white/10 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                  {podcastSearchResults.map((p) => (
                    <button
                      key={p.id}
                      className="w-full flex items-center gap-3 px-3 py-2 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] text-left transition-colors"
                      onClick={() => handleSelectPodcast(p)}
                    >
                      {p.image_url ? (
                        <Image src={p.image_url} alt={p.name} width={32} height={32} sizes="32px" className="w-8 h-8 rounded-lg object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
                      )}
                      <p className="text-sm text-gray-900 dark:text-white truncate">{p.name}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Speaker search + Trending — shown after podcast selected, hidden once speaker chosen */}
        {localPodcast && !selectedProfile && (<>
        <div className="relative mb-3" ref={dropdownRef}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          <input
            className="w-full pl-10 pr-3 py-3 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-base text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
            placeholder='Search by name or X handle (e.g., "@naval")...'
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => {
              if (searchResults.length > 0) setShowResults(true);
            }}
          />
          {isSearching && isSearchingByHandle && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 max-w-[55%] text-right overflow-hidden">
              <span className="text-[11px] text-transparent italic truncate block bg-clip-text animate-gleam bg-[length:200%_100%] bg-[linear-gradient(90deg,#7e7287_0%,#7e7287_40%,#d1d5db_50%,#7e7287_60%,#7e7287_100%)] dark:bg-[linear-gradient(90deg,#7e7287_0%,#7e7287_40%,#e5e7eb_50%,#7e7287_60%,#7e7287_100%)]">
                {HANDLE_SEARCH_PHRASES[handleSearchPhraseIndex]}
              </span>
            </div>
          )}
          {isSearching && !isSearchingByHandle && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <svg className="w-4 h-4 animate-spin text-dld-violet" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
            </div>
          )}

          {/* Search Results Dropdown */}
          {showResults && searchResults.length > 0 && (
            <div className="absolute z-50 left-0 right-0 mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-dld-white/10 rounded-lg shadow-lg max-h-60 overflow-y-auto">
              {searchResults.map((profile) => {
                const resultAvatar = profile.image_url
                  ? getHighResTwitterAvatar(profile.image_url)
                  : null;
                const handle = profile.x_handle?.replace(/^@/, "");
                return (
                  <button
                    key={profile.id}
                    className="w-full flex items-center gap-3 px-3 py-2 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] text-left transition-colors"
                    onClick={() => handleSelectProfile(profile)}
                  >
                    {resultAvatar ? (
                      <Image
                        src={resultAvatar}
                        alt={profile.first_name || handle || ""}
                        width={32}
                        height={32}
                        sizes="32px"
                        className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center flex-shrink-0">
                        <span className="text-dld-goldInk text-xs font-bold">
                          {(profile.first_name || handle || "?").charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm text-gray-900 dark:text-white truncate">
                        {profile.first_name}
                        {profile.last_name ? ` ${profile.last_name}` : ""}
                      </p>
                      {handle && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          @{handle}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Speaker Carousel */}
        <SpeakerCarousel
          nominees={nominees}
          podcastId={localPodcast.id}
          selectedXHandle={undefined}
          onSelect={handleCarouselSelect}
        />
        </>)}

        {/* Social proof — shows after speaker selection */}
        <AnimatePresence>
          {selectedProfile && localPodcast && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="text-center py-3">
                {votesCount > 0 ? (
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex -space-x-2 justify-center">
                      {voters.slice(0, 5).map((v: { name: string; image: string }, i: number) => (
                        <HexagonVoterAvatar
                          key={i}
                          src={v.image}
                          alt={v.name}
                          initials={v.name.slice(0, 2).toUpperCase()}
                          size="xs"
                        />
                      ))}
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">{votesCount} {votesCount === 1 ? "fan" : "fans"}</span> voted for this pairing
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-bold text-gray-900 dark:text-white">You&apos;ll be voter #1!</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Be the first to champion this conversation</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Why great — slides in after speaker selection */}
        <AnimatePresence>
          {selectedProfile && localPodcast && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div className="mt-3">
                <WhyItMattersInput
                  value={whyGreat}
                  onChange={setWhyGreat}
                  title="Why would they make a great guest?"
                  placeholder={`What makes this person a compelling guest for ${localPodcast.name}?`}
                  onRecordingPhaseChange={setRecordingPhase}
                  {...(commentMode && {
                    onRecordingReady: (blob: Blob, mediaType: "video" | "audio") => {
                      setRecordingBlob(blob);
                      setRecordedMediaType(mediaType);
                    },
                    onRecordingRemoved: () => {
                      setRecordingBlob(null);
                      setRecordedMediaType(null);
                    },
                  })}
                  compact
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        </div>{/* end flex-1 content */}

        {/* CTA — hidden during recording/preview/transcribing (RecordingControls has its own buttons) */}
        {(recordingPhase === "idle" || recordingPhase === "done") && (() => {
          // Comment-mode CTA mirrors vote-mode styling but tracks upload phase
          // in the label and gates on the comment-submit requirements
          // (text comment OR recording blob).
          const commentCtaLabel = uploadStatus === "uploading"
            ? `Uploading ${uploadProgress}%…`
            : uploadStatus === "processing"
              ? "Processing…"
              : isSubmitting
                ? (isEditing ? "Updating…" : "Submitting…")
                : (isEditing ? "Update" : "Submit");
          const commentCanSubmit =
            (whyGreat.trim().length > 0 || recordingBlob !== null) && !isSubmitting;

          return (
            <button
              onClick={commentMode ? handleCommentSubmit : handleVote}
              disabled={
                commentMode
                  ? !commentCanSubmit
                  : !selectedProfile || !localPodcast || isSubmitting
              }
              className="w-full bg-dld-violet text-white font-author font-medium rounded-lg px-4 py-3 text-base active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-4"
            >
              <Wand2 className="w-4 h-4" /> {commentMode ? commentCtaLabel : "Vote"}
            </button>
          );
        })()}
      </div>
    </div>
  );
}
