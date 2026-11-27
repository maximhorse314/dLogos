import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import Image from "next/image";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Avatar as SpeakerAvatar } from "@/components/ui/atoms/avatars/Avatar";
import { PodcastGradientBorder } from "@/components/v3";
import { Text } from "@/components/ui/atoms/typography/Text";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import {
  Loader2,
  ArrowLeft,
  Check,
  CheckCircle,
  HelpCircle,
} from "lucide-react";
import {
  cn,
  getAvatarImageUrl,
  getHighResTwitterAvatar,
  generateDisplayName,
} from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";
import { useAuthState } from "@/hooks/useAuthState";
import { usePodcastNominationVotes } from "@/hooks/usePodcastNominationVotes";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { useTopics, TopicSortOption } from "@/hooks/useTopics";
import { toast } from "@/components/ui/use-toast";
import { Podcast, PodcastNominationVote } from "@/interfaces/podcast";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { AUTH_DIALOG_CONTENT_FOR_PODCAST } from "@/constants";

import { motion, AnimatePresence } from "framer-motion";
import { SupportersAvatarStack } from "@/components/ui/molecules/supporters-avatar-stack";
import { useSidebar } from "@/contexts/SidebarContext";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { NominationThankYouOverlay } from "@/components/podcast/NominationThankYouOverlay";
import { WhyItMattersInput } from "@/components/podcast/WhyItMattersInput";

import LandingLayout from "@/components/ui/layouts/LandingLayout";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO } from "@/lib/seo";
import { VoteStepContent } from "@/components/podcast/nominate/VoteStepContent";
import { AskStepContent } from "@/components/podcast/nominate/AskStepContent";
import { RallyStepContent } from "@/components/podcast/nominate/RallyStepContent";
import PledgeStepContent from "@/components/podcast/nominate/PledgeStepContent";
import { toPledgeResult } from "@/components/podcast/pledging/PledgeConfirmedSummary";
import type { PledgeResult } from "@/components/podcast/v3/universal-share/types";
import type { PledgeContract } from "@/interfaces/pledge";
import { useBrand } from "@/contexts/BrandContext";
import { toast as sonnerToast } from "sonner";

// ============================================
// TYPES
// ============================================
type FlowStep = "vote" | "ask" | "pledge" | "rally" | "done";

// ============================================
// CONSTANTS
// ============================================
const LOCALSTORAGE_KEY = "dlogos-nomination-progress";

// Module-level storage for recording blob (survives re-renders and auth redirects within the same page session)
let _persistedRecordingBlob: Blob | null = null;
let _persistedRecordingMediaType: "video" | "audio" | null = null;

// Simple fetcher for API calls
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Failed to fetch");
  return response.json();
};

// ============================================
// HELPER FUNCTIONS
// ============================================
// Helper to get display name from Topic creator
function getCreatorDisplayName(creator?: UserIdentity | null): string {
  if (!creator) return "Anonymous";
  if (creator.first_name || creator.last_name) {
    return [creator.first_name, creator.last_name].filter(Boolean).join(" ");
  }
  if (creator.x_handle) return creator.x_handle;
  if (creator.username) return creator.username;
  return "Anonymous";
}



// ============================================
// MAIN COMPONENT
// ============================================
export default function NominatePage() {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const { isCollapsed } = useSidebar();
  const brand = useBrand();

  // ============================================
  // STEP STATE MACHINE
  // ============================================
  const [currentStep, setCurrentStep] = useState<FlowStep>("vote");
  const [stepHistory, setStepHistory] = useState<FlowStep[]>(["vote"]);

// ============================================
// SELECTION STATE
// ============================================
const [selectedSpeaker, setSelectedSpeaker] = useState<UserIdentity | null>(null);
const [selectedPodcast, setSelectedPodcast] = useState<Podcast | null>(null);
const [reason, setReason] = useState("");
const [recordedBlob, _setRecordedBlob] = useState<Blob | null>(_persistedRecordingBlob);
const [recordedMediaType, _setRecordedMediaType] = useState<"video" | "audio" | null>(_persistedRecordingMediaType);
const setRecordedBlob = useCallback((blob: Blob | null) => {
  _persistedRecordingBlob = blob;
  _setRecordedBlob(blob);
}, []);
const setRecordedMediaType = useCallback((type: "video" | "audio" | null) => {
  _persistedRecordingMediaType = type;
  _setRecordedMediaType(type);
}, []);
// Search/sort/shuffle state moved to VoteStepContent

  // ============================================
  // COMPLETION TRACKING
  // ============================================
  const [voteCompleted, setVoteCompleted] = useState(false);
  const [pledgeCompleted, setPledgeCompleted] = useState(false);
  const [rallyCompleted, setRallyCompleted] = useState(false);
  // Confirmed pledge details — persisted so that returning to the pledge step
  // via the stepper (or after a reload) shows the summary instead of a blank
  // flow. Populated from the inline PaymentElement confirmation path.
  const [pledgeResult, setPledgeResult] = useState<PledgeResult | null>(null);
  /**
   * The state pair from the same contract `pledgeResult` is derived from.
   *
   * `toPledgeResult` keeps only amounts, ids, splits and an expiry, so the summary panel had no
   * way to know whether the pledge was live -- and rendered "Pledge confirmed" in emerald for
   * every state, including revoked and refunded. Captured beside it rather than threaded through
   * `PledgeResult`, because that type is also the share-copy input and does not want a lifecycle.
   *
   * NOT restored with the persisted draft below: a resumed session legitimately has no fresh
   * state, and the summary's documented default (assume live) is the honest answer there.
   */
  const [pledgeOutcome, setPledgeOutcome] = useState<{
    status: PledgeContract["status"];
    conditionalStatus: PledgeContract["conditional_status"];
    reaffirmationRequiredAt?: string | null;
  } | null>(null);
  // true after the user clicks "Pledge more" on the summary view; makes the
  // step render a fresh PhaseOnePledgeFlow stacked on top of the prior pledge.
  const [pledgeAddMoreMode, setPledgeAddMoreMode] = useState(false);

  // Reset key — incremented on reset to force-remount child step components
  const [resetKey, setResetKey] = useState(0);

  // ============================================
  // UI STATE
  // ============================================
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"vote" | "upvote" | null>(null);
  const [pendingUpvoteId, setPendingUpvoteId] = useState<{ type: "topic" | "question"; id: string } | null>(null);
  const [showThankYou, setShowThankYou] = useState(false);
  const [pledgeSubStep, setPledgeSubStep] = useState(0);
  const [isSticky, setIsSticky] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [isAppShellEnabled, setIsAppShellEnabled] = useState(false);
  const [scrollEl, setScrollEl] = useState<HTMLElement | Window | null>(null);

  // Sorting state (stays in parent — used by useTopics sort param)
  const [topicSortBy, setTopicSortBy] = useState<TopicSortOption>("most_upvoted");
  const [questionSortBy, setQuestionSortBy] = useState<TopicSortOption>("most_upvoted");

  // ============================================
  // SAVE STATUS STATE
  // ============================================
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [hasHydrated, setHasHydrated] = useState(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // ============================================
  // CONTRIBUTION TRACKING STATE
  // ============================================
  const [mySubmittedTopicIds, setMySubmittedTopicIds] = useState<Set<string>>(new Set());
  const [mySubmittedQuestionIds, setMySubmittedQuestionIds] = useState<Set<string>>(new Set());
  const [myUpvotedTopicIds, setMyUpvotedTopicIds] = useState<Set<string>>(new Set());
  const [myUpvotedQuestionIds, setMyUpvotedQuestionIds] = useState<Set<string>>(new Set());

  // ============================================
  // REFS FOR AUTO-SCROLL AND INPUTS
  // ============================================
  const voteRef = useRef<HTMLDivElement>(null);
  const rallyRef = useRef<HTMLDivElement>(null);
  const voteConfirmationRef = useRef<HTMLDivElement>(null);

  // ============================================
  // QUERY PARAM HANDLING - Load pre-selected speaker/podcast from URL
  // ============================================
  useEffect(() => {
    if (!router.isReady) return;

    // Handle speaker pre-selection via query params
    const speaker_name = router.query.speaker_name as string;
    const speaker_image = router.query.speaker_image as string;
    const speaker_handle = router.query.speaker_handle as string;

    if (speaker_name && speaker_handle) {
      setSelectedSpeaker({
        first_name: speaker_name,
        image_url: speaker_image || "",
        x_handle: speaker_handle,
        bio: "",
      });
    }

    // Handle podcast pre-selection via query params
    const podcast_name = router.query.podcast_name as string;
    const podcast_image = router.query.podcast_image as string;
    const podcast_slug = router.query.podcast_slug as string;
    const podcast_id = router.query.podcast_id as string;

    if (podcast_name && podcast_slug && podcast_id) {
      // Set minimal podcast from query params immediately for rendering
      setSelectedPodcast({
        id: podcast_id,
        name: podcast_name,
        image_url: podcast_image || "",
        slug: podcast_slug,
        seo_image_url: undefined,
        description: "",
        total_episodes_count: 0,
        itunes_id: undefined,
        created_at: undefined,
        updated_at: undefined,
        website_url: undefined,
        source: "external",
        top_nominees: [],
        followers_count: 0,
        nominations_count: 0,
        votes_count: 0,
      } as Podcast);

    }

    // Handle step query param for deep-linking
    const stepParam = router.query.step as string;
    const normalizeStep = (s: string): FlowStep | null => {
      if (s === "rally") return "rally";
      if (s === "pledge") return "pledge";
      if (s === "ask") return "ask";
      return null;
    };
    const resolvedStep = normalizeStep(stepParam);
    if (resolvedStep) {
      const hasPrefilledNomination = speaker_name && speaker_handle && podcast_name && podcast_slug && podcast_id;

      if (hasPrefilledNomination) {
        setVoteCompleted(true);
        setCurrentStep(resolvedStep);
        if (!stepHistory.includes(resolvedStep)) {
          setStepHistory(prev => [...prev, resolvedStep]);
        }
      } else {
        const saved = localStorage.getItem(LOCALSTORAGE_KEY);
        if (saved) {
          const data = JSON.parse(saved);
          if (data.voteCompleted) {
            setCurrentStep(resolvedStep);
            if (!stepHistory.includes(resolvedStep)) {
              setStepHistory(prev => [...prev, resolvedStep]);
            }
          }
        }
      }
    }

    // P5-R9: the THIRD copy of the `?pledge=success|cancelled` handler is deleted here too.
    //
    // It was missed in the first pass, which took P5-R9's own list of two pages literally.
    // Nothing in the repo produces those params, the SetupIntent flow does not redirect, and
    // this copy carried the same em-dash toast d7 bans -- alive in a fan-facing string on a page
    // this task owns. `setPledgeCompleted(true)` here was also the only writer that set it from
    // a redirect that cannot arrive.

    // Legacy: Handle old JSON format speaker query param
    if (router.query.speaker && !speaker_name) {
      try {
        const speakerData = JSON.parse(router.query.speaker as string) as UserIdentity;
        setSelectedSpeaker(speakerData);
      } catch (error) {
        console.error("Failed to parse speaker query parameter:", error);
      }
    }

    // Legacy: Handle old JSON format podcast query param
    if (router.query.podcast && !podcast_name) {
      try {
        const podcastData = JSON.parse(router.query.podcast as string) as Podcast;
        setSelectedPodcast(podcastData);
      } catch (error) {
        console.error("Failed to parse podcast query parameter:", error);
      }
    }
  }, [router.isReady, router.query]);

  // ============================================
  // HYDRATE selectedPodcast WITH FULL RECORD
  // When a podcast is selected but missing page_config (from query params
  // or minimal search result), fetch the full record by slug.
  // ============================================
  useEffect(() => {
    if (!selectedPodcast?.slug) return;
    if (selectedPodcast.page_config !== undefined) return; // already hydrated
    const slug = selectedPodcast.slug;
    fetch(`/api/v2/podcasts?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json())
      .then(result => {
        if (result.success && result.data?.podcast) {
          // Only update if the selected podcast hasn't changed in the meantime
          setSelectedPodcast(prev => (prev?.slug === slug ? result.data.podcast : prev));
        }
      })
      .catch(() => {});
  }, [selectedPodcast?.slug, selectedPodcast?.page_config]);

  // ============================================
  // Once page_config is available, resolve any deep-linked middle step against
  // the real product flow: Shape by default, Pledge only when enabled.
  // ============================================
  useEffect(() => {
    if (!router.isReady) return;
    const stepParam = router.query.step as string;
    if (stepParam !== "ask" && stepParam !== "pledge") return;
    if (selectedPodcast?.page_config && (currentStep === "ask" || currentStep === "pledge")) {
      setVoteCompleted(true);
      const nextStep: FlowStep = selectedPodcast.page_config.pledge_enabled ? "pledge" : "ask";
      setCurrentStep(nextStep);
      if (!stepHistory.includes(nextStep)) {
        setStepHistory(prev => [...prev, nextStep]);
      }
    }
  }, [router.isReady, router.query.step, selectedPodcast?.page_config, currentStep]);

  useEffect(() => {
    if (currentStep !== "ask" && currentStep !== "pledge") return;
    if (!selectedPodcast?.page_config) return;
    if (currentStep === "pledge" && selectedPodcast.page_config.pledge_enabled) return;
    if (currentStep === "ask" && !selectedPodcast.page_config.pledge_enabled) return;
    const nextStep: FlowStep = selectedPodcast.page_config.pledge_enabled ? "pledge" : "ask";
    setCurrentStep(nextStep);
    if (!stepHistory.includes(nextStep)) {
      setStepHistory(prev => [...prev, nextStep]);
    }
  }, [currentStep, selectedPodcast?.page_config, stepHistory]);

  // ============================================
  // HANDLE ?new QUERY PARAM - Reset everything
  // ============================================
  useEffect(() => {
    if (!router.isReady) return;
    
    // Check if ?new parameter is present
    if (router.query.new !== undefined) {
      // Clear localStorage
      if (typeof window !== "undefined") {
        localStorage.removeItem(LOCALSTORAGE_KEY);
      }
      
      // Reset all state to initial values
      setCurrentStep("vote");
      setStepHistory(["vote"]);
      setSelectedSpeaker(null);
      setSelectedPodcast(null);
      setReason("");
      setResetKey(k => k + 1); // remount child step components
      setVoteCompleted(false);
      setPledgeCompleted(false);
      setRallyCompleted(false);
      setMySubmittedTopicIds(new Set());
      setMySubmittedQuestionIds(new Set());
      setMyUpvotedTopicIds(new Set());
      setMyUpvotedQuestionIds(new Set());
      setSaveStatus("idle");

      // Remove ?new parameter from URL without reloading
      const { new: _, ...restQuery } = router.query;
      router.replace(
        {
          pathname: router.pathname,
          query: restQuery,
        },
        undefined,
        { shallow: true }
      );
    }
  }, [router.isReady, router.query.new, router]);

  // ============================================
  // LOCALSTORAGE PERSISTENCE - LOAD ON MOUNT
  // ============================================
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!router.isReady) return;

    // Don't load from localStorage if ?new was present (already reset above)
    if (router.query.new !== undefined) {
      setHasHydrated(true);
      return;
    }

    try {
      const saved = localStorage.getItem(LOCALSTORAGE_KEY);
      if (saved) {
        const data = JSON.parse(saved);

        // Restore state directly from localStorage
        if (data.selectedSpeaker && !router.query.speaker_name) setSelectedSpeaker(data.selectedSpeaker);
        if (data.selectedPodcast && !router.query.podcast_name) setSelectedPodcast(data.selectedPodcast);
        if (data.reason) setReason(data.reason);
        if (data.currentStep && !router.query.step) {
          setCurrentStep(data.currentStep);
        }
        if (data.stepHistory) setStepHistory(data.stepHistory);
        if (data.voteCompleted !== undefined) setVoteCompleted(data.voteCompleted);
        if (data.pledgeCompleted !== undefined) setPledgeCompleted(data.pledgeCompleted);
        if (data.rallyCompleted !== undefined) setRallyCompleted(data.rallyCompleted);
        if (data.pledgeResult) setPledgeResult(data.pledgeResult);
        // Restore contribution tracking
        if (data.mySubmittedTopicIds) setMySubmittedTopicIds(new Set(data.mySubmittedTopicIds));
        if (data.mySubmittedQuestionIds) setMySubmittedQuestionIds(new Set(data.mySubmittedQuestionIds));
        if (data.myUpvotedTopicIds) setMyUpvotedTopicIds(new Set(data.myUpvotedTopicIds));
        if (data.myUpvotedQuestionIds) setMyUpvotedQuestionIds(new Set(data.myUpvotedQuestionIds));
      }
    } catch (e) {
      console.error("Failed to load progress from localStorage:", e);
    }

    setHasHydrated(true);
  }, [router.isReady, router.query]);

  // ============================================
  // LOCALSTORAGE PERSISTENCE - SAVE ON CHANGE
  // ============================================
  useEffect(() => {
    // Don't save until we've loaded from localStorage
    if (!hasHydrated) return;
    if (typeof window === "undefined") return;
    
    // Show saving indicator
    setSaveStatus("saving");
    
    // Clear any existing timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    
    // Debounce the save operation
    saveTimeoutRef.current = setTimeout(() => {
      try {
        const dataToSave = {
          selectedSpeaker,
          selectedPodcast,
          reason,
          currentStep,
          stepHistory,
          voteCompleted,
          pledgeCompleted,
          rallyCompleted,
          pledgeResult,
          // Save contribution tracking as arrays (Sets can't be JSON serialized)
          mySubmittedTopicIds: Array.from(mySubmittedTopicIds),
          mySubmittedQuestionIds: Array.from(mySubmittedQuestionIds),
          myUpvotedTopicIds: Array.from(myUpvotedTopicIds),
          myUpvotedQuestionIds: Array.from(myUpvotedQuestionIds),
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify(dataToSave));
        setSaveStatus("saved");
        
        // Reset to idle after a delay
        setTimeout(() => {
          setSaveStatus("idle");
        }, 2000);
      } catch (e) {
        console.error("Failed to save progress to localStorage:", e);
        setSaveStatus("idle");
      }
    }, 500);
    
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [
    hasHydrated,
    selectedSpeaker,
    selectedPodcast,
    reason,
    currentStep,
    stepHistory,
    voteCompleted,
    pledgeCompleted,
    rallyCompleted,
    pledgeResult,
    mySubmittedTopicIds,
    mySubmittedQuestionIds,
    myUpvotedTopicIds,
    myUpvotedQuestionIds,
  ]);

  // ============================================
  // APP SHELL DETECTION
  // ============================================
  useEffect(() => {
    const checkAppShell = () => {
      if (typeof document !== "undefined") {
        setIsAppShellEnabled(document.body.hasAttribute("app-shell-enabled"));
      }
    };
    checkAppShell();
    const observer = new MutationObserver(checkAppShell);
    observer.observe(document.body, { attributes: true, attributeFilter: ["app-shell-enabled"] });
    return () => observer.disconnect();
  }, []);

  // ============================================
  // RESOLVE SCROLL CONTAINER (AppShell main or window)
  // ============================================
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isAppShellEnabled) {
      const mainEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
      setScrollEl(mainEl || window);
    } else {
      setScrollEl(window);
    }
  }, [isAppShellEnabled]);

  // ============================================
  // STICKY HEADER SCROLL DETECTION
  // ============================================
  const handleScroll = useCallback(
    (target: HTMLElement | Window) => {
      const scrollThreshold = 150;
      const offset =
        target instanceof Window
          ? target.scrollY
          : target.scrollTop;
      const shouldBeSticky = offset > scrollThreshold;
      setIsSticky(prev => prev === shouldBeSticky ? prev : shouldBeSticky);
    },
    []
  );

  const scrollRafRef = useRef(0);
  useEffect(() => {
    if (!scrollEl) return;

    handleScroll(scrollEl); // initialize state

    const onScroll = () => {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = requestAnimationFrame(() => handleScroll(scrollEl));
    };

    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(scrollRafRef.current);
    };
  }, [scrollEl, handleScroll]);

  // ============================================
  // AUTO-SCROLL WHEN STEP CHANGES (skip initial mount)
  // ============================================
  const hasInitializedRef = useRef(false);
  const previousStepRef = useRef<FlowStep>(currentStep);
  
  useEffect(() => {
    // Skip auto-scroll on initial page load
    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      previousStepRef.current = currentStep;
      return;
    }
    
    // Always scroll to top on any step change via stepper
    if (currentStep === "vote" || (previousStepRef.current === "vote" && currentStep === "pledge")) {
      if (scrollEl) {
        if (scrollEl instanceof Window) {
          scrollEl.scrollTo({
            top: 0,
            behavior: "auto", // Instant scroll
          });
        } else {
          scrollEl.scrollTo({
            top: 0,
            behavior: "auto", // Instant scroll
          });
        }
      }
      previousStepRef.current = currentStep;
      return;
    }

    // Special case: Going to rally step, instantly scroll to top
    if (currentStep === "rally") {
      if (scrollEl) {
        if (scrollEl instanceof Window) {
          scrollEl.scrollTo({
            top: 0,
            behavior: "auto", // Instant scroll
          });
        } else {
          scrollEl.scrollTo({
            top: 0,
            behavior: "auto", // Instant scroll
          });
        }
      }
      previousStepRef.current = currentStep;
      return;
    }
    
    // Normal step transitions
    const refs: Record<FlowStep, React.RefObject<HTMLDivElement | null>> = {
      vote: voteRef,
      ask: voteRef,
      pledge: voteRef,
      rally: rallyRef,
      done: rallyRef,
    };
    const ref = refs[currentStep];
    if (ref?.current) {
      setTimeout(() => {
        // Calculate offset for topnav and sticky header
        const topNavHeight = isAppShellEnabled ? 56 : 0; // TopNavbar height on desktop
        const stickyHeaderHeight = 60; // Approximate sticky header height
        const offset = topNavHeight + stickyHeaderHeight + 40; // Add 40px breathing room
        
        const elementPosition = ref.current!.getBoundingClientRect().top;
        
        if (scrollEl) {
          if (scrollEl instanceof Window) {
            const offsetPosition = elementPosition + scrollEl.scrollY - offset;
            scrollEl.scrollTo({
              top: offsetPosition,
              behavior: "smooth",
            });
          } else {
            const offsetPosition = elementPosition + scrollEl.scrollTop - offset;
            scrollEl.scrollTo({
              top: offsetPosition,
              behavior: "smooth",
            });
          }
        }
      }, 100);
    }
    
    previousStepRef.current = currentStep;
  }, [currentStep, isAppShellEnabled, scrollEl]);

  // ============================================
  // AUTO-SCROLL TO VOTE CONFIRMATION WHEN BOTH SPEAKER AND PODCAST SELECTED
  // ============================================
  useEffect(() => {
    if (!selectedSpeaker || !selectedPodcast || !voteConfirmationRef.current) return;

    setTimeout(() => {
      if (voteConfirmationRef.current) {
        // Calculate offset for topnav and sticky header
        const topNavHeight = isAppShellEnabled ? 56 : 0; // TopNavbar height on desktop
        const stickyHeaderHeight = 60; // Approximate sticky header height
        const offset = topNavHeight + stickyHeaderHeight;
        
        const elementPosition = voteConfirmationRef.current.getBoundingClientRect().top;
        
        if (scrollEl) {
          if (scrollEl instanceof Window) {
            const offsetPosition = elementPosition + scrollEl.scrollY - offset;
            scrollEl.scrollTo({
              top: offsetPosition,
              behavior: "smooth",
            });
          } else {
            const offsetPosition = elementPosition + scrollEl.scrollTop - offset;
            scrollEl.scrollTo({
              top: offsetPosition,
              behavior: "smooth",
            });
          }
        }
      }
    }, 2000); // Wait 2 seconds before scrolling
  }, [selectedSpeaker, selectedPodcast, isAppShellEnabled, scrollEl]);

  // Favorites, Speakers API, Podcasts API hooks all moved to VoteStepContent

  // ============================================
  // NOMINATION VOTES HOOKS
  // ============================================
  const handleNominationSuccess = useCallback((vote?: any) => {
    setVoteCompleted(true);
    setShowThankYou(true);

    // Fire-and-forget: upload recording blob to MUX if attached
    if (recordedBlob && selectedPodcast?.id && selectedSpeaker?.x_handle) {
      const signatureId = vote?.id;
      const xHandle = selectedSpeaker.x_handle.replace(/^@/, "").toLowerCase();
      const mediaType = recordedMediaType || "video";
      const blob = recordedBlob;

      (async () => {
        try {
          const uploadRes = await fetch(
            `/api/v2/podcasts/${selectedPodcast.id}/nominations/${xHandle}/videos/upload`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                signature_id: signatureId,
                media_type: mediaType,
              }),
            }
          );
          const uploadData = await uploadRes.json();
          if (uploadData.success && uploadData.data?.mux_upload_url) {
            const { createUpload } = await import("@mux/upchunk");
            const mimeType = blob.type || "video/webm";
            const file = new File([blob], `recording.webm`, { type: mimeType });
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

      // Clear recording state
      setRecordedBlob(null);
      setRecordedMediaType(null);
    }
  }, [recordedBlob, recordedMediaType, selectedPodcast?.id, selectedSpeaker?.x_handle, toast]);

  const pledgeEnabled = selectedPodcast?.page_config?.pledge_enabled === true;
  const showPledgeStep = pledgeEnabled;
  const showShapeStep = !pledgeEnabled;

  const handleThankYouComplete = useCallback(() => {
    setShowThankYou(false);
    const nextStep: FlowStep = showPledgeStep ? "pledge" : "ask";
    setCurrentStep(nextStep);
    setStepHistory(prev => [...prev, nextStep]);
  }, [showPledgeStep]);

  const { createVote, votes } = usePodcastNominationVotes({
    podcastId: selectedPodcast?.id || "",
    xHandle: selectedSpeaker?.x_handle || "",
    limit: 5,
    includePodcast: false,
    includeNominee: false,
    onVoteSuccess: handleNominationSuccess,
  });

  const { count: nominationVotesCount } = usePodcastNominationVotesCount({
    podcast_id: selectedPodcast?.id,
    x_handle: selectedSpeaker?.x_handle,
  });


// ============================================
  // TOPICS HOOKS (ASK STEP)
  // ============================================
  const {
    topics: statementsData,
    isLoading: isLoadingStatements,
    createTopic,
    upvoteTopic,
    removeVote,
    isVoting,
    editTopic,
    deleteTopic,
    mutate: mutateStatements,
  } = useTopics({
    podcastId: selectedPodcast?.id,
    speakerXHandle: selectedSpeaker?.x_handle,
    type: "statement",
    sort: topicSortBy,
    enabled: !!selectedPodcast?.id && !!selectedSpeaker?.x_handle,
  });

  const {
    topics: questionsData,
    isLoading: isLoadingQuestions,
    createTopic: createQuestion,
    upvoteTopic: upvoteQuestion,
    removeVote: removeQuestionVote,
    editTopic: editQuestion,
    deleteTopic: deleteQuestion,
    mutate: mutateQuestions,
  } = useTopics({
    podcastId: selectedPodcast?.id,
    speakerXHandle: selectedSpeaker?.x_handle,
    type: "question",
    sort: questionSortBy,
    enabled: !!selectedPodcast?.id && !!selectedSpeaker?.x_handle,
  });

  // Unique fans who contributed topics/questions (creators + voters)
  const topicContributors = useMemo(() => {
    const seen = new Set<string>();
    const contributors: { name: string; image: string }[] = [];
    [...statementsData, ...questionsData].forEach(item => {
      if (item.creator?.id && !seen.has(item.creator.id)) {
        seen.add(item.creator.id);
        contributors.push({
          name: getCreatorDisplayName(item.creator),
          image: getAvatarImageUrl(item.creator.image_url) || "",
        });
      }
      (item.voters || []).forEach((v: any) => {
        if (v.id && !seen.has(v.id)) {
          seen.add(v.id);
          contributors.push({
            name: v.first_name || v.username || "Fan",
            image: getAvatarImageUrl(v.image_url) || "",
          });
        }
      });
    });
    return contributors;
  }, [statementsData, questionsData]);

  // ============================================
  // HANDLERS
  // ============================================
  // Speaker/podcast select handlers that VoteStepContent calls via props
  const handleSpeakerSelect = useCallback((speaker: UserIdentity) => {
    setSelectedSpeaker(speaker);
    setVoteCompleted(false);
    setReason("");
  }, []);

  const handlePodcastSelect = useCallback((podcast: Podcast) => {
    setSelectedPodcast(podcast);
    setVoteCompleted(false);
    setReason("");
  }, []);

  const handleSubmitVote = useCallback(async () => {
    if (!selectedSpeaker || !selectedPodcast) return;

    if (!userSignedIn || !userInfo?.id) {
      setPendingAction("vote");
      setShowAuthDialog(true);
      return;
    }

    if (!selectedSpeaker.x_handle) {
      toast({
        title: "Speaker X handle required",
        description: "Please select a speaker with an X (Twitter) handle",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await createVote(reason.trim() || undefined);

    } catch (error) {
      console.error("Error submitting nomination:", error);
    } finally {
      setIsSubmitting(false);
    }
  }, [createVote, reason, selectedPodcast, selectedSpeaker, nominationVotesCount, userInfo?.id, userSignedIn]);

  const handleUpvote = useCallback(async (type: "topic" | "question", id: string) => {
    if (!userSignedIn || !userInfo?.id) {
      setPendingAction("upvote");
      setPendingUpvoteId({ type, id });
      setShowAuthDialog(true);
      return;
    }

    if (type === "topic") {
      const topic = statementsData.find(t => t.id === id);
      if (topic?.has_voted) {
        await removeVote(id);
        setMyUpvotedTopicIds(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      } else {
        await upvoteTopic(id);
        setMyUpvotedTopicIds(prev => new Set(prev).add(id));
      }
    } else {
      const question = questionsData.find(q => q.id === id);
      if (question?.has_voted) {
        await removeQuestionVote(id);
        setMyUpvotedQuestionIds(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      } else {
        await upvoteQuestion(id);
        setMyUpvotedQuestionIds(prev => new Set(prev).add(id));
      }
    }
  }, [userSignedIn, userInfo?.id, statementsData, questionsData, upvoteTopic, removeVote, upvoteQuestion, removeQuestionVote]);

  // Pledge skip handler — advances to rally without pledging
  const handlePledgeSkip = () => {
    setPledgeCompleted(true);
    setPledgeSubStep(0);
    setPledgeAddMoreMode(false);
    setCurrentStep("rally");
    setStepHistory(prev => [...prev, "rally"]);
  };

  const handlePledgeInitiated = (pledge: PledgeContract) => {
    setPledgeResult(toPledgeResult(pledge));
    setPledgeOutcome({
      status: pledge.status,
      conditionalStatus: pledge.conditional_status,
      reaffirmationRequiredAt: pledge.reaffirmation_required_at ?? null,
    });
    setPledgeCompleted(true);
    setPledgeSubStep(0);
    setPledgeAddMoreMode(false);
    setCurrentStep("rally");
    setStepHistory(prev => (prev.includes("rally") ? prev : [...prev, "rally"]));
  };

  // "Pledge more" from the confirmed-pledge summary view — drop back into the
  // full PhaseOnePledgeFlow while keeping the stored pledgeResult so the user
  // returns to the summary if they navigate away and come back.
  const handlePledgeMore = () => {
    setPledgeAddMoreMode(true);
    setPledgeSubStep(0);
  };

  const handleContinueToRally = useCallback(() => {
    setCurrentStep("rally");
    setStepHistory(prev => {
      const next = [...prev];
      if (!next.includes("ask")) next.push("ask");
      if (!next.includes("rally")) next.push("rally");
      return next;
    });
  }, []);

  const handleAuthDialogComplete = useCallback((result?: any) => {
    setShowAuthDialog(false);

    if (result) {
      toast({ title: "Welcome!", description: "You're now signed in." });
      if (pendingAction === "vote") {
        void handleSubmitVote();
      } else if (pendingAction === "upvote" && pendingUpvoteId) {
        void handleUpvote(pendingUpvoteId.type, pendingUpvoteId.id);
      }
    }
    setPendingAction(null);
    setPendingUpvoteId(null);
  }, [pendingAction, pendingUpvoteId, handleSubmitVote, handleUpvote]);


  const hasActiveNomination = !!(selectedSpeaker && selectedPodcast);

  // Show the confirmed-pledge summary whenever the user is on the pledge step
  // with a confirmed pledge in hand and hasn't explicitly clicked "Pledge more".
  const showPledgeSummary =
    currentStep === "pledge" && pledgeResult !== null && !pledgeAddMoreMode;


  // ============================================
  // STEP NAVIGATION
  // ============================================
  const goToStep = (step: FlowStep) => {
    if (step === currentStep) return;
    
    // If going back to vote step, allow re-editing by resetting completion
    if (step === "vote" && voteCompleted) {
      setVoteCompleted(false);
    }

    // Returning to the pledge step: keep `pledgeCompleted` true so the stepper
    // still reflects the confirmed state, and reset `pledgeAddMoreMode` so the
    // summary view is shown first (instead of dropping the user straight into
    // a blank flow). Clicking "Pledge more" on the summary opts back into the
    // full PhaseOnePledgeFlow.
    if (step === "pledge") {
      setPledgeAddMoreMode(false);
    }

    setCurrentStep(step);
    if (!stepHistory.includes(step)) {
      setStepHistory(prev => [...prev, step]);
    }
  };

  // ============================================
  // RENDER HELPERS
  // ============================================
  const steps = useMemo(() => {
    const base: Array<{ id: FlowStep; label: string; completed: boolean; active: boolean }> = [
      { id: "vote", label: "Vote", completed: voteCompleted, active: currentStep === "vote" },
    ];
    if (showPledgeStep) {
      base.push({
        id: "pledge", label: "Pledge", completed: pledgeCompleted, active: currentStep === "pledge",
      });
    } else if (showShapeStep) {
      base.push({
        id: "ask",
        label: "Shape",
        completed: stepHistory.includes("ask") && currentStep !== "ask",
        active: currentStep === "ask",
      });
    }
    base.push({
      id: "rally", label: "Rally", completed: rallyCompleted, active: currentStep === "rally",
    });
    return base;
  }, [voteCompleted, currentStep, showPledgeStep, showShapeStep, pledgeCompleted, rallyCompleted, stepHistory]);

  const canNavigateToStep = (step: FlowStep) => {
    if (step === "vote") return true;
    if (step === "ask") return showShapeStep && (voteCompleted || stepHistory.includes("ask"));
    if (step === "pledge") return showPledgeStep && (voteCompleted || stepHistory.includes("pledge"));
    if (step === "rally") {
      if (showPledgeStep) return pledgeCompleted || stepHistory.includes("rally");
      return stepHistory.includes("ask") || stepHistory.includes("rally");
    }
    return false;
  };

  // ============================================
  // RESET FUNCTION
  // ============================================
  const handleReset = () => {
    // Clear localStorage
    if (typeof window !== "undefined") {
      localStorage.removeItem(LOCALSTORAGE_KEY);
    }
    
    // Reset all state to initial values
    setCurrentStep("vote");
    setStepHistory(["vote"]);
    setSelectedSpeaker(null);
    setSelectedPodcast(null);
    setReason("");
    setResetKey(k => k + 1); // remount child step components
    setVoteCompleted(false);
    setPledgeCompleted(false);
    setRallyCompleted(false);
    setPledgeResult(null);
    setPledgeAddMoreMode(false);
    setMySubmittedTopicIds(new Set());
    setMySubmittedQuestionIds(new Set());
    setMyUpvotedTopicIds(new Set());
    setMyUpvotedQuestionIds(new Set());
    setSaveStatus("idle");
  };

  // ============================================
  // RENDER
  // ============================================
  const Wrapper = (userInfo && brand.id !== "podcastshaper") ? React.Fragment : LandingLayout;

  return (
    <Wrapper>
      {/* Page metadata; canonical stays on dlogos.xyz even when served as
          podcastshaper.com's root (middleware rewrite) to consolidate domains */}
      <SEOHead {...PAGE_SEO.nominate} />
      <div className="min-h-screen relative overflow-hidden">

      {/* Thank You Overlay */}
      <NominationThankYouOverlay
        isOpen={showThankYou}
        onComplete={handleThankYouComplete}
        selectedSpeaker={selectedSpeaker}
        selectedPodcast={selectedPodcast}
      />

      {/* Spacer to prevent content jump when header becomes sticky */}
      {isSticky && <div style={{ height: headerHeight }} />}

      {/* Sticky Header */}
      <div
        className={cn(
          "z-30 transition-[opacity,transform] duration-200 ease-out",
          isSticky ? [
            "fixed right-0 bg-white/95 dark:bg-gray-950/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 shadow-sm py-3",
            isAppShellEnabled ? "top-0 md:top-14" : "top-0",
            "left-0",
            isAppShellEnabled && (isCollapsed ? "md:left-16" : "md:left-64"),
            "opacity-100 translate-y-0"
          ] : "opacity-0 pointer-events-none -translate-y-2"
        )}
        ref={(el) => {
          if (el) {
            setHeaderHeight(el.offsetHeight);
          }
        }}
      >
        <div className={cn("px-4 sm:px-6 lg:px-8", !isAppShellEnabled && "max-w-7xl mx-auto")}>
          <div className="flex items-center justify-between gap-4">
            {/* Left: Back button + Speaker → Podcast */}
            <div className="flex items-center gap-2 min-w-0">
              {currentStep !== "vote" && (
                <button
                  type="button"
                  onClick={() => goToStep(currentStep === "rally" ? (showPledgeStep ? "pledge" : "vote") : "vote")}
                  className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  aria-label="Go back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              {selectedSpeaker ? (
                <div className="flex items-center gap-2">
                  <SpeakerAvatar
                    src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || ""}
                    alt={generateDisplayName(selectedSpeaker) || "Speaker"}
                    name={generateDisplayName(selectedSpeaker) || ""}
                    size="sm"
                    variant="circle"
                    isSpeaker
                  />
                  <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white hidden sm:block">
                    {generateDisplayName(selectedSpeaker)}
                  </Text>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                    <HelpCircle className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                  </div>
                  <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 hidden sm:block">
                    Guest
                  </Text>
                </div>
              )}

              <BlinkerArrow size="sm" duration={4000} className="shrink-0" />

              {selectedPodcast ? (
                <div className="flex items-center gap-2">
                  <PodcastGradientBorder>
                    {selectedPodcast.image_url ? (
                      <Image
                        src={selectedPodcast.image_url}
                        alt={selectedPodcast.name}
                        width={28}
                        height={28}
                        className="w-7 h-7 rounded-[8px] object-cover"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-[8px] bg-gradient-to-br from-gray-700 to-gray-800 flex items-center justify-center text-xs font-bold text-white">
                        {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </PodcastGradientBorder>
                  <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white hidden sm:block">
                    {selectedPodcast.name}
                  </Text>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                    <HelpCircle className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                  </div>
                  <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 hidden sm:block">
                    Podcast
                  </Text>
                </div>
              )}
            </div>

            {/* Right: Save indicator + Step indicators */}
            <div className="flex items-center gap-3 shrink-0">
              {/* Save Status Indicator */}
              <AnimatePresence mode="wait">
                {saveStatus !== "idle" && (
                  <motion.div
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2 }}
                    className="flex items-center gap-1.5"
                  >
                    {saveStatus === "saving" ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-gray-400 dark:text-gray-500" />
                        <Text variant="bodyXS" className="text-gray-400 dark:text-gray-500 font-medium">
                          Saving...
                        </Text>
                      </>
                    ) : (
                      <>
                        <Check className="w-3 h-3 text-green-500/70" />
                        <Text variant="bodyXS" className="text-gray-400 dark:text-gray-500 font-medium">
                          Saved
                        </Text>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
              
              {/* Step indicators */}
              <div className="flex items-center gap-0">
                {steps.map((step, index) => (
                  <div key={step.id} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => canNavigateToStep(step.id) && goToStep(step.id)}
                      disabled={!canNavigateToStep(step.id)}
                      className={cn(
                        "w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold transition-all",
                        step.completed
                          ? "bg-green-500 text-white"
                          : step.active
                            ? "bg-primary text-primary-foreground animate-pulse"
                            : "bg-primary/20 text-primary/50",
                        canNavigateToStep(step.id) && "cursor-pointer hover:scale-105"
                      )}
                    >
                      {step.completed ? <CheckCircle className="w-3.5 h-3.5" /> : index + 1}
                    </button>
                    <Text
                      variant="bodyXS"
                      className={cn(
                        "ml-1.5 font-medium hidden sm:inline",
                        step.active || step.completed ? "text-foreground" : "text-muted-foreground"
                      )}
                    >
                      {step.label}
                    </Text>
                    {index < steps.length - 1 && (
                      <div className={cn(
                        "w-6 sm:w-10 h-0.5 mx-1.5 sm:mx-2 rounded-full transition-colors",
                        step.completed ? "bg-green-500" : "bg-primary/20"
                      )} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-6 sm:pt-3 sm:pb-8">
        {/* Always-visible Stepper */}
        <div className="mb-3 sm:mb-4">
          <div className="flex items-center">
            {/* Back button - left aligned, hidden on mobile */}
            <div className="w-16 shrink-0 hidden sm:block">
              {currentStep !== "vote" && (
                <button
                  type="button"
                  onClick={() => goToStep(currentStep === "rally" ? (showPledgeStep ? "pledge" : "vote") : "vote")}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              )}
            </div>
            <div className="flex items-center justify-between max-w-md mx-auto flex-1">
            {steps.map((step, index) => (
              <div key={step.id} className="flex items-center flex-1 last:flex-initial">
                {/* Step circle + label */}
                <button
                  type="button"
                  onClick={() => canNavigateToStep(step.id) && goToStep(step.id)}
                  disabled={!canNavigateToStep(step.id)}
                  className={cn(
                    "flex flex-col items-center gap-1 group",
                    canNavigateToStep(step.id) && "cursor-pointer"
                  )}
                >
                  <div className={cn(
                    "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                    step.completed
                      ? "bg-green-500 text-white"
                      : step.active
                        ? "bg-primary text-primary-foreground ring-2 ring-primary/20 animate-pulse"
                        : "bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400",
                    canNavigateToStep(step.id) && !step.active && !step.completed && "group-hover:bg-gray-300 dark:group-hover:bg-gray-600"
                  )}>
                    {step.completed ? <CheckCircle className="w-3.5 h-3.5" /> : index + 1}
                  </div>
                  <Text
                    variant="bodyXS"
                    className={cn(
                      "font-semibold transition-colors",
                      step.active
                        ? "text-primary"
                        : step.completed
                          ? "text-green-600 dark:text-green-400"
                          : "text-gray-400 dark:text-gray-500"
                    )}
                  >
                    {step.label}
                  </Text>
                </button>
                {/* Connector line */}
                {index < steps.length - 1 && (
                  <div className={cn(
                    "flex-1 h-0.5 mx-3 rounded-full transition-colors self-start mt-[14px]",
                    step.completed ? "bg-green-500" : "bg-gray-200 dark:bg-gray-700"
                  )} />
                )}
              </div>
            ))}
            </div>
          </div>
        </div>

        {/* Page Header - Dynamic based on step */}
        <div className="mt-12 mb-4 sm:mb-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.3 }}
            >
              <div className="flex items-center justify-between gap-3 mb-0.5">
                <div className="flex items-center gap-3">
                  <div className="hidden sm:flex items-center justify-center w-9 h-9 rounded-full bg-primary text-primary-foreground text-base font-bold shrink-0">
                    {steps.findIndex(s => s.id === currentStep) + 1 || 1}
                  </div>
                  <Text variant="h2" className="text-gray-900 dark:text-white font-semibold text-3xl sm:text-4xl">
                    {currentStep === "vote" && "Vote for a podcast guest"}
                    {currentStep === "ask" && "Shape the conversation"}
                    {currentStep === "pledge" && showPledgeSummary && "Your pledge"}
                    {currentStep === "pledge" && !showPledgeSummary && pledgeSubStep === 1 && "Back this conversation"}
                    {currentStep === "pledge" && !showPledgeSummary && pledgeSubStep === 2 && "Review pledge"}
                    {currentStep === "pledge" && !showPledgeSummary && pledgeSubStep === 3 && "Pledge confirmed"}
                    {currentStep === "pledge" && !showPledgeSummary && ![1, 2, 3].includes(pledgeSubStep) && "Where should it go?"}
                    {currentStep === "rally" && "Rally others to make this undeniable"}
                  </Text>
                </div>
                
                {/* Save Status */}
                <div className="hidden sm:flex flex-col items-start shrink-0">
                  <div className="h-5 flex items-center">
                    <AnimatePresence mode="wait">
                      {saveStatus !== "idle" && (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="flex items-center gap-1.5"
                        >
                          {saveStatus === "saving" ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400 dark:text-gray-500" />
                              <Text variant="bodyS" className="text-gray-400 dark:text-gray-500">
                                Saving...
                              </Text>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5 text-green-500/70" />
                              <Text variant="bodyS" className="text-gray-400 dark:text-gray-500">
                                Saved
                              </Text>
                            </>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>
              <Text variant="bodyL" className="text-gray-600 dark:text-gray-400 mb-12">
                {currentStep === "vote" && null}
                {currentStep === "ask" && "Suggest the questions and angles that should make the episode count."}
                {currentStep === "pledge" && showPledgeSummary && "You're backing this conversation. Review the details below, or stack another pledge."}
                {currentStep === "pledge" && !showPledgeSummary && pledgeSubStep === 1 && "Capital pledges show the strongest support for this conversation"}
                {currentStep === "pledge" && !showPledgeSummary && pledgeSubStep === 2 && "Confirm the split, fee, and expiry before you back this conversation."}
                {currentStep === "pledge" && !showPledgeSummary && pledgeSubStep === 3 && "Your support is locked in. Now help rally others behind this conversation."}
                {currentStep === "pledge" && !showPledgeSummary && ![1, 2, 3].includes(pledgeSubStep) && "Choose where funds go from our verified list."}
                {currentStep === "rally" && "Each share drives votes and multiplies your impact"}
              </Text>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ============================================
            VOTE STEP
        ============================================ */}
        {/* Nomination pairing header (shown on Shape & Rally steps) */}
        {hasActiveNomination && (currentStep === "ask" || currentStep === "pledge") && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex justify-center mb-6"
          >
            <div className="flex flex-col items-center gap-4 py-6 px-6 sm:px-10">
              <div className="flex items-start justify-center gap-4">
                {/* Speaker with gold ring */}
                <div className="flex flex-col items-center gap-2 w-[140px]">
                  <div className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] rounded-full">
                    <div className="bg-white dark:bg-gray-950 p-[2px] rounded-full">
                      <Avatar className="w-[72px] h-[72px] sm:w-20 sm:h-20">
                        <AvatarImage src={getHighResTwitterAvatar(selectedSpeaker?.image_url || "") || undefined} />
                        <AvatarFallback className="bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk text-base font-bold">
                          {generateDisplayName(selectedSpeaker ?? undefined)?.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    </div>
                  </div>
                  <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium text-center line-clamp-3">
                    {generateDisplayName(selectedSpeaker ?? undefined)}
                  </Text>
                </div>

                <BlinkerArrow size="sm" duration={4000} className="shrink-0 mt-8" />

                {/* Podcast with purple ring */}
                <div className="flex flex-col items-center gap-2 w-[140px]">
                  <div className="rounded-xl p-[2px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                    <div className="rounded-[10px] p-[2px] bg-white dark:bg-[#0e0b16]">
                      {selectedPodcast?.image_url ? (
                        <Image src={selectedPodcast.image_url} alt={selectedPodcast?.name || ""} width={80} height={80} className="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-lg object-cover" />
                      ) : (
                        <div className="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-base font-bold text-gray-500">
                          {selectedPodcast?.name?.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>
                  <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium text-center line-clamp-3">
                    {selectedPodcast?.name}
                  </Text>
                </div>
              </div>

            </div>
          </motion.div>
        )}
        

        <motion.div
          ref={voteRef}
          initial={{ opacity: 1 }}
          animate={{ opacity: currentStep === "vote" ? 1 : 0.5 }}
          transition={{ duration: 0.3 }}
          className={cn("mb-8", currentStep !== "vote" && "pointer-events-none")}
        >
          {/* Vote Step Content */}
          <AnimatePresence mode="wait">
            {currentStep === "vote" && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.4 }}
              >
                <VoteStepContent
                  key={resetKey}
                  selectedSpeaker={selectedSpeaker}
                  selectedPodcast={selectedPodcast}
                  onSpeakerSelect={handleSpeakerSelect}
                  onSpeakerClear={() => setSelectedSpeaker(null)}
                  onPodcastSelect={handlePodcastSelect}
                  onPodcastClear={() => setSelectedPodcast(null)}
                  userInfo={userInfo}
                >
                  {/* Vote Confirmation - inline as third panel */}
                  {selectedSpeaker && selectedPodcast && (
                    <motion.div
                      key="vote-confirmation"
                      ref={voteConfirmationRef}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.25 }}
                      className="p-5 sm:p-6"
                    >
                      <div className="max-w-2xl mx-auto space-y-6">
                        {/* Header */}
                        <div className="text-center">
                          <Text variant="h4" className="text-gray-600 dark:text-gray-400">
                            You&apos;re voting for <span className="font-semibold bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">{generateDisplayName(selectedSpeaker)}</span> on <span className="font-semibold bg-gradient-to-r from-[#a78bfa] via-[#7c3aed] to-[#6d28d9] bg-clip-text text-transparent">{selectedPodcast.name}</span>
                          </Text>
                        </div>

                        {/* Selected Items - Speaker Card Standard Layout */}
                        <div className="flex flex-col md:grid md:grid-cols-[1fr_auto_1fr] items-center justify-center gap-4 md:gap-8">
                          {/* Speaker - Left side with bold gold outline - clickable to change */}
                          <button
                            onClick={() => setSelectedSpeaker(null)}
                            className="flex flex-col items-center gap-3 group cursor-pointer md:justify-self-end"
                          >
                            <div className="relative">
                              <div className="rounded-full overflow-hidden relative after:absolute after:inset-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold2 after:to-dld-gold3 after:p-[3px] after:[mask:linear-gradient(rgb(var(--dld-white))_0_0)_content-box,linear-gradient(rgb(var(--dld-white))_0_0)] after:![mask-composite:exclude] after:rounded-full p-[4px] w-[108px] h-[108px] md:w-[128px] md:h-[128px] group-hover:scale-105 transition-transform">
                                <Image
                                  src={getAvatarImageUrl(selectedSpeaker.image_url || "") || "/images/fallback.png"}
                                  alt={generateDisplayName(selectedSpeaker)}
                                  width={120}
                                  height={120}
                                  className="w-full h-full object-cover rounded-full"
                                />
                              </div>
                              <div className="absolute inset-0 bg-black/40 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Text variant="bodyS" className="text-white font-medium">Change</Text>
                              </div>
                            </div>
                            <div className="text-center">
                              <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 uppercase text-xs tracking-wide">
                                Guest
                              </Text>
                              <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium">
                                {generateDisplayName(selectedSpeaker)}
                              </Text>
                            </div>
                          </button>

                          {/* Blinker Arrow - Right on desktop, Down on mobile */}
                          <div className="flex items-center justify-center py-2 md:py-0 md:px-4">
                            <BlinkerArrow size="md" duration={4000} direction="down" className="md:hidden" />
                            <BlinkerArrow size="md" duration={4000} direction="right" className="hidden md:flex" />
                          </div>

                          {/* Podcast - Right side - clickable to change */}
                          <button
                            onClick={() => setSelectedPodcast(null)}
                            className="flex flex-col items-center gap-3 group cursor-pointer md:justify-self-start"
                          >
                            <div className="relative">
                              <div
                                className="rounded-xl p-[2px] group-hover:scale-105 transition-transform"
                                style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                              >
                                <div className="w-[100px] h-[100px] md:w-[120px] md:h-[120px] rounded-[10px] overflow-hidden bg-white dark:bg-[#0e0b16] p-[3px]">
                                  <Image
                                    src={selectedPodcast.image_url || "/images/fallback.png"}
                                    alt={selectedPodcast.name}
                                    width={120}
                                    height={120}
                                    className="w-full h-full object-cover rounded-lg"
                                  />
                                </div>
                              </div>
                              <div className="absolute inset-0 bg-black/40 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Text variant="bodyS" className="text-white font-medium">Change</Text>
                              </div>
                            </div>
                            <div className="text-center">
                              <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 uppercase text-xs tracking-wide">
                                Podcast
                              </Text>
                              <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium">
                                {selectedPodcast.name}
                              </Text>
                            </div>
                          </button>
                        </div>

                        {/* Tap to change hint - mobile only */}
                        <Text variant="bodyS" className="text-center text-gray-400 dark:text-gray-500 text-xs md:hidden">
                          Tap to change selection
                        </Text>

                        {/* Social Proof */}
                        <div className="py-4">
                          {nominationVotesCount > 0 ? (
                            <SupportersAvatarStack
                              supporters={(votes || []).map((vote: PodcastNominationVote) => ({
                                name: generateDisplayName(vote.voter),
                                image: getAvatarImageUrl(vote.voter?.image_url) || "",
                              }))}
                              totalCount={nominationVotesCount}
                              description={
                                <>
                                  <span className="font-semibold text-gray-700 dark:text-gray-200">
                                    {nominationVotesCount} {nominationVotesCount === 1 ? "person" : "people"}
                                  </span>{" "}
                                  {nominationVotesCount === 1 ? "has" : "have"} voted for this pairing
                                </>
                              }
                            />
                          ) : (
                            <div className="text-center py-2">
                              <Text variant="bodyM" className="font-bold text-gray-900 dark:text-white">
                                You&apos;ll be voter #1!
                              </Text>
                              <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 mt-0.5">
                                Be the first to champion this conversation
                              </Text>
                            </div>
                          )}
                        </div>

                        {/* Why does this matter + Record */}
                        <div className="max-w-md mx-auto">
                          <WhyItMattersInput
                            value={reason}
                            onChange={setReason}
                            onRecordingReady={(blob, mediaType) => {
                              setRecordedBlob(blob);
                              setRecordedMediaType(mediaType);
                            }}
                            onRecordingRemoved={() => {
                              setRecordedBlob(null);
                              setRecordedMediaType(null);
                            }}
                            initialMediaType={recordedMediaType}
                          />

                          <div className="flex flex-col gap-2 pt-4">
                            <ButtonAtom
                              variant="primary"
                              size="lg"
                              onClick={handleSubmitVote}
                              disabled={isSubmitting}
                              className="w-full"
                            >
                              {isSubmitting ? (
                                <>
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                  Submitting...
                                </>
                              ) : (
                                "Cast Your Vote"
                              )}
                            </ButtonAtom>
                            <button
                              type="button"
                              onClick={handleReset}
                              className="mt-3 text-sm text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                            >
                              Start a new nomination
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </VoteStepContent>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ============================================
            SHAPE STEP
        ============================================ */}
        {!showPledgeStep && (
          <motion.div
            initial={{ opacity: 0.3 }}
            animate={{ opacity: currentStep === "ask" || voteCompleted || hasActiveNomination ? 1 : 0.3 }}
            transition={{ duration: 0.3 }}
            className={cn("mb-8", currentStep !== "ask" && "pointer-events-none")}
          >
            <AnimatePresence mode="wait">
              {currentStep === "ask" && (voteCompleted || hasActiveNomination) && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.4 }}
                  className="space-y-6"
                >
                  <AskStepContent
                    statementsData={statementsData as any}
                    questionsData={questionsData as any}
                    isLoadingStatements={isLoadingStatements}
                    isLoadingQuestions={isLoadingQuestions}
                    isVoting={isVoting}
                    topicSortBy={topicSortBy}
                    questionSortBy={questionSortBy}
                    onTopicSortChange={setTopicSortBy}
                    onQuestionSortChange={setQuestionSortBy}
                    onUpvote={handleUpvote}
                    createTopic={createTopic}
                    createQuestion={createQuestion}
                    podcastId={selectedPodcast?.id}
                    podcastSlug={selectedPodcast?.slug}
                    podcastName={selectedPodcast?.name}
                    speakerXHandle={selectedSpeaker?.x_handle}
                    speakerProfileId={selectedSpeaker?.id}
                    guestName={generateDisplayName(selectedSpeaker ?? undefined)}
                    onTopicSubmitted={(id: string) => setMySubmittedTopicIds((prev) => new Set(prev).add(id))}
                    onQuestionSubmitted={(id: string) => setMySubmittedQuestionIds((prev) => new Set(prev).add(id))}
                    onTopicEngagement={() => {
                      if (!stepHistory.includes("ask")) {
                        setStepHistory((prev) => [...prev, "ask"]);
                      }
                      // AskStepContent fires this after /api/v2/autoseed
                      // reports seeded:true. Revalidate both SWR caches so the
                      // newly-inserted AI topics show up instead of the empty
                      // pre-seed state.
                      mutateStatements();
                      mutateQuestions();
                    }}
                    onContinueToRally={handleContinueToRally}
                    userInfo={userInfo}
                    userSignedIn={userSignedIn}
                    onAuthRequired={() => setShowAuthDialog(true)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ============================================
            PLEDGE STEP (replaces Ask step when enabled)
        ============================================ */}
        {showPledgeStep && (
          <motion.div
            initial={{ opacity: 0.3 }}
            animate={{ opacity: currentStep === "pledge" || voteCompleted || hasActiveNomination ? 1 : 0.3 }}
            transition={{ duration: 0.3 }}
            className={cn("mb-8", currentStep !== "pledge" && "pointer-events-none")}
          >
            <AnimatePresence mode="wait">
              {currentStep === "pledge" && (voteCompleted || hasActiveNomination) && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.4 }}
                  className="space-y-6"
                >
                  <PledgeStepContent
                    key={resetKey}
                    selectedSpeaker={selectedSpeaker}
                    selectedPodcast={selectedPodcast}
                    pledgeResult={pledgeResult}
                    showSummary={showPledgeSummary}
                    pledgeOutcome={pledgeOutcome}
                    onPledgeMore={handlePledgeMore}
                    onPledgeInitiated={handlePledgeInitiated}
                    onSkip={handlePledgeSkip}
                    onSubStepChange={setPledgeSubStep}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ============================================
            RALLY STEP
        ============================================ */}
        <motion.div
          ref={rallyRef}
          initial={{ opacity: 0.3 }}
          animate={{ opacity: currentStep === "rally" || pledgeCompleted || voteCompleted || hasActiveNomination ? 1 : 0.3 }}
          transition={{ duration: 0.3 }}
          className={cn("mb-8", currentStep !== "rally" && "pointer-events-none")}
        >
          <AnimatePresence mode="wait">
            {currentStep === "rally" && (voteCompleted || pledgeCompleted || hasActiveNomination) && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.4 }}
                className="space-y-6"
              >
                <RallyStepContent
                  key={resetKey}
                  selectedSpeaker={selectedSpeaker}
                  selectedPodcast={selectedPodcast}
                  statementsData={statementsData}
                  questionsData={questionsData}
                  mySubmittedTopicIds={mySubmittedTopicIds}
                  mySubmittedQuestionIds={mySubmittedQuestionIds}
                  onShareCompleted={() => setRallyCompleted(true)}
                  onDone={() => {}}
                  brand={brand}
                  voteComment={reason}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>


      {/* ============================================
          DIALOGS
      ============================================ */}

      {/* Auth Dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={(open) => {
          setShowAuthDialog(open);
          if (!open) {
            setPendingAction(null);
            setPendingUpvoteId(null);
          }
        }}
        onComplete={handleAuthDialogComplete}
        allowEditEmail
        title={AUTH_DIALOG_CONTENT_FOR_PODCAST.nominate.title}
        description={AUTH_DIALOG_CONTENT_FOR_PODCAST.nominate.description}
        selectedSpeaker={selectedSpeaker}
        selectedPodcast={selectedPodcast}
        supporters={(votes || []).map((vote: PodcastNominationVote) => ({
          name: generateDisplayName(vote.voter) || "Supporter",
          image: getAvatarImageUrl(vote.voter?.image_url) || "",
        }))}
        supportersCount={nominationVotesCount || 0}
      />
      </div>
    </Wrapper>
  );
}
