import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import Image from "next/image";
import Confetti from "react-confetti";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import {
  Search,
  Loader2,
  X,
  Shuffle,
  ArrowUp,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  Plus,
  Check,
  Copy,
  Share2,
  Pencil,
  CheckCircle,
  HelpCircle,
  Heart,
  RotateCcw,
} from "lucide-react";
import {
  cn,
  getAvatarImageUrl,
  getHighResTwitterAvatar,
  generateDisplayName,
  generatePodGuestUrl,
} from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";
import { useAuthState } from "@/hooks/useAuthState";
import { usePodcastNominationVotes } from "@/hooks/usePodcastNominationVotes";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { useImageColors } from "@/hooks/useImageColors";
import { useTopics, useTopicComments, TopicSortOption } from "@/hooks/useTopics";
import { toast } from "@/components/ui/use-toast";
import { Podcast, PodcastNominationVote, Topic, TopicComment } from "@/interfaces/podcast";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { AUTH_DIALOG_CONTENT_FOR_PODCAST } from "@/constants";
import { SWR_KEYS } from "@/utils/swrKeys";
import { motion, AnimatePresence } from "framer-motion";
import { SupportersAvatarStack } from "@/components/ui/molecules/supporters-avatar-stack";
import { useSidebar } from "@/contexts/SidebarContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { NominationThankYouOverlay } from "@/components/podcast/NominationThankYouOverlay";
import { ContributionSummaryCard } from "@/components/podcast/ContributionSummaryCard";

// ============================================
// TYPES
// ============================================
type FlowStep = "vote" | "ask" | "rally" | "done";
type ToneType = "casual" | "hype" | "thoughtful" | "data-driven";

// ============================================
// CONSTANTS
// ============================================
const TONES: { id: ToneType; label: string; emoji: string }[] = [
  { id: "casual", label: "Casual", emoji: "💬" },
  { id: "hype", label: "Hype", emoji: "🔥" },
  { id: "thoughtful", label: "Thoughtful", emoji: "🤔" },
  { id: "data-driven", label: "Data", emoji: "📊" },
];

const LOCALSTORAGE_KEY = "ds-simple-progress";

// Simple fetcher for API calls
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Failed to fetch");
  return response.json();
};

// Mock data fallbacks
const MOCK_SPEAKERS = [
  { id: "1", first_name: "Elon", last_name: "Musk", x_handle: "@elonmusk", image_url: "https://pbs.twimg.com/profile_images/1845482317557014529/DGgHkJfA_400x400.jpg", votes_count: 1250 },
  { id: "2", first_name: "Joe", last_name: "Rogan", x_handle: "@joerogan", image_url: "https://pbs.twimg.com/profile_images/552307347851210752/vrXDcTFC_400x400.jpeg", votes_count: 980 },
  { id: "3", first_name: "Lex", last_name: "Fridman", x_handle: "@lexfridman", image_url: "https://pbs.twimg.com/profile_images/1693351273289752576/DYPBjJRb_400x400.jpg", votes_count: 875 },
  { id: "4", first_name: "Naval", last_name: "Ravikant", x_handle: "@naval", image_url: "https://pbs.twimg.com/profile_images/1256841238298292232/ycqwaMI2_400x400.jpg", votes_count: 720 },
  { id: "5", first_name: "Sam", last_name: "Altman", x_handle: "@sama", image_url: "https://pbs.twimg.com/profile_images/804990434455887872/BG0Xh7Oa_400x400.jpg", votes_count: 650 },
];

const MOCK_PODCASTS = [
  { id: "p1", name: "The Joe Rogan Experience", slug: "joe-rogan-experience", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/ee/63/67/ee636740-0b37-8d50-7db6-3d20c667c88c/mza_8388745511071636895.jpg/626x626bb.jpg", votes_count: 2100 },
  { id: "p2", name: "Lex Fridman Podcast", slug: "lex-fridman-podcast", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/59/8a/42/598a4297-48e7-1bb8-a0e8-64febed7614f/mza_17622075793961083196.jpg/626x626bb.jpg", votes_count: 1850 },
  { id: "p3", name: "The Tim Ferriss Show", slug: "tim-ferriss-show", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/87/a4/b0/87a4b0e7-f5e2-bb56-6909-aba0cfe316f5/mza_8956188520374630043.jpg/626x626bb.jpg", votes_count: 1420 },
  { id: "p4", name: "Huberman Lab", slug: "huberman-lab", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/c9/c5/7d/c9c57dd2-ad65-7a46-7c62-2a3e0d6241e9/mza_18289350037771982498.jpg/626x626bb.jpg", votes_count: 1280 },
  { id: "p5", name: "All-In Podcast", slug: "all-in-podcast", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/26/6b/44/266b4431-0f4a-5213-2efe-0fcee52eaa7c/mza_10018073564770135498.jpg/626x626bb.jpg", votes_count: 1150 },
];

// Share section headlines - randomly selected
const SHARE_HEADLINES = [
  {
    header: "Important conversations don't happen by accident",
    subheader: "Share this with your network and help create a dialogue the culture needs.",
  },
  {
    header: "Don't let your friends miss this",
    subheader: "This would be an incredible conversation and everyone should know about it.",
  },
  {
    header: "Champion dialogue that matters",
    subheader: "The conversations we amplify shape the culture we create.",
  },
  {
    header: "Turn your vote into real impact",
    subheader: "Sharing creates visibility. Visibility creates pressure. Let's make this happen.",
  },
  {
    header: "One share reaches ~200 people on average",
    subheader: "Your vote alone = 1 voice. Your vote + 1 share = 200+ potential voices.",
  },
];

// Mock data for live activity feed
const MOCK_LIVE_ACTIVITY = [
  { id: "1", userName: "Sarah Chen", userAvatar: "/faces/fans_1.png", speakerName: "Vitalik", speakerImage: "/faces/vitalik.jpg", podcastName: "Joe Rogan", podcastImage: "/podcasts/the_joe_rogan_experience.webp", timeAgo: "2m ago" },
  { id: "2", userName: "Alex Rivera", userAvatar: "/faces/fans_2.png", speakerName: "Sam Altman", speakerImage: "/faces/sam_altman.jpg", podcastName: "Lex Fridman", podcastImage: "/podcasts/lex_fridman_podcast.webp", timeAgo: "5m ago" },
  { id: "3", userName: "Maria Santos", userAvatar: "/faces/fans_3.png", speakerName: "Mark Cuban", speakerImage: "/faces/mark_cuban.jpg", podcastName: "All-In", podcastImage: "/podcasts/all_in.jpg", timeAgo: "8m ago" },
  { id: "4", userName: "James Wilson", userAvatar: "/faces/fans_4.png", speakerName: "Bill Gates", speakerImage: "/faces/gates.jpg", podcastName: "Huberman", podcastImage: "/podcasts/huberman_lab.jpg", timeAgo: "12m ago" },
  { id: "5", userName: "Emily Zhang", userAvatar: "/faces/fans_5.png", speakerName: "Naval", speakerImage: "/faces/naval.jpg", podcastName: "Tim Ferriss", podcastImage: "/podcasts/tim_ferriss_show.webp", timeAgo: "15m ago" },
];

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

// Helper to get voter display info from Topic voters
function getVoterDisplayInfo(voters?: Array<UserIdentity & { id?: string }>): Array<{ id: string; name: string; image_url: string }> {
  if (!voters) return [];
  return voters.map((v, idx) => ({
    id: (v as any).id || `voter-${idx}`,
    name: getCreatorDisplayName(v),
    image_url: v.image_url || "",
  }));
}

// Helper function to format relative time
function formatTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffWeeks = Math.floor(diffDays / 7);

  if (diffDays === 0) return "today";
  if (diffDays === 1) return "1 day ago";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffWeeks === 1) return "1 week ago";
  return `${diffWeeks} weeks ago`;
}

// ============================================
// MAIN COMPONENT
// ============================================
export default function DSSimplePage() {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const { isCollapsed } = useSidebar();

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
const [speakerSearch, setSpeakerSearch] = useState("");
const [podcastSearch, setPodcastSearch] = useState("");
const [debouncedSpeakerSearch, setDebouncedSpeakerSearch] = useState("");
const [debouncedPodcastSearch, setDebouncedPodcastSearch] = useState("");
const [speakerSortBy, setSpeakerSortBy] = useState<"votes_count_period" | "votes_count" | "popularity">("votes_count_period");
const [podcastSortBy, setPodcastSortBy] = useState<"votes_count_period" | "votes_count" | "popularity">("votes_count_period");
const [shuffledSpeakers, setShuffledSpeakers] = useState<any[] | null>(null);
const [isShufflingSpeakers, setIsShufflingSpeakers] = useState(false);
const [shuffledPodcasts, setShuffledPodcasts] = useState<Podcast[] | null>(null);
const [isShufflingPodcasts, setIsShufflingPodcasts] = useState(false);

  // ============================================
  // COMPLETION TRACKING
  // ============================================
  const [voteCompleted, setVoteCompleted] = useState(false);
  const [askCompleted, setAskCompleted] = useState(false);
  const [rallyCompleted, setRallyCompleted] = useState(false);

  // ============================================
  // UI STATE
  // ============================================
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"vote" | "upvote" | null>(null);
  const [pendingUpvoteId, setPendingUpvoteId] = useState<{ type: "topic" | "question"; id: string } | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [showThankYou, setShowThankYou] = useState(false);
  const [windowDimensions, setWindowDimensions] = useState({ width: 0, height: 0 });
  const [isSticky, setIsSticky] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [isAppShellEnabled, setIsAppShellEnabled] = useState(false);
  const [scrollEl, setScrollEl] = useState<HTMLElement | Window | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedTone, setSelectedTone] = useState<ToneType>("hype");
  
  // Rally step state
  const [rallySelectedTopicIds, setRallySelectedTopicIds] = useState<Set<string>>(new Set());
  const [rallySelectedQuestionIds, setRallySelectedQuestionIds] = useState<Set<string>>(new Set());
  const [customShareMessage, setCustomShareMessage] = useState<string | null>(null);
  const [showWhyItMatters, setShowWhyItMatters] = useState(true);
  const [whyItMattersText, setWhyItMattersText] = useState("");
  const [isEditingWhy, setIsEditingWhy] = useState(false);
  const [hasInitializedRally, setHasInitializedRally] = useState(false);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [shareHeadlineIndex] = useState(() => Math.floor(Math.random() * SHARE_HEADLINES.length));
  const [showNewTopicDialog, setShowNewTopicDialog] = useState(false);
  const [showNewQuestionDialog, setShowNewQuestionDialog] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [newTopicDescription, setNewTopicDescription] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [showQuestionMarkHint, setShowQuestionMarkHint] = useState(false);
  const [isSubmittingTopic, setIsSubmittingTopic] = useState(false);
  const [isSubmittingQuestion, setIsSubmittingQuestion] = useState(false);
  
  // Expanded card state
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  
  // Sorting state
  const [topicSortBy, setTopicSortBy] = useState<TopicSortOption>("most_upvoted");
  const [questionSortBy, setQuestionSortBy] = useState<TopicSortOption>("most_upvoted");
  
  // ============================================
  // SAVE STATUS STATE
  // ============================================
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [hasHydrated, setHasHydrated] = useState(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Comment/Reply state
  const [activeCommentInput, setActiveCommentInput] = useState<{ type: "topic" | "question"; id: string } | null>(null);
  const [activeReplyInput, setActiveReplyInput] = useState<{ type: "topic" | "question"; parentId: string; commentId: string } | null>(null);
  const [commentText, setCommentText] = useState("");
  const [replyText, setReplyText] = useState("");
  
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
  const askRef = useRef<HTMLDivElement>(null);
  const rallyRef = useRef<HTMLDivElement>(null);
  const podcastSectionRef = useRef<HTMLDivElement>(null);
  const voteConfirmationRef = useRef<HTMLDivElement>(null);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const replyInputRef = useRef<HTMLTextAreaElement>(null);

  // ============================================
  // IMAGE COLORS
  // ============================================
  const speakerColors = useImageColors(selectedSpeaker?.image_url);
  const podcastColors = useImageColors(selectedPodcast?.image_url);

  // ============================================
  // LOCALSTORAGE PERSISTENCE - LOAD ON MOUNT
  // ============================================
  useEffect(() => {
    if (typeof window === "undefined") return;
    
    try {
      const saved = localStorage.getItem(LOCALSTORAGE_KEY);
      if (saved) {
        const data = JSON.parse(saved);
        
        // Restore state
        if (data.selectedSpeaker) setSelectedSpeaker(data.selectedSpeaker);
        if (data.selectedPodcast) setSelectedPodcast(data.selectedPodcast);
        if (data.reason) setReason(data.reason);
        if (data.currentStep) setCurrentStep(data.currentStep);
        if (data.stepHistory) setStepHistory(data.stepHistory);
        if (data.voteCompleted !== undefined) setVoteCompleted(data.voteCompleted);
        if (data.askCompleted !== undefined) setAskCompleted(data.askCompleted);
        if (data.rallyCompleted !== undefined) setRallyCompleted(data.rallyCompleted);
        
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
  }, []);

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
          askCompleted,
          rallyCompleted,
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
    askCompleted,
    rallyCompleted,
    mySubmittedTopicIds,
    mySubmittedQuestionIds,
    myUpvotedTopicIds,
    myUpvotedQuestionIds,
  ]);

  // ============================================
  // DEBOUNCE SEARCHES
  // ============================================
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = speakerSearch.trim();
      setDebouncedSpeakerSearch(trimmed.length >= 2 ? trimmed : "");
    }, 300);
    return () => clearTimeout(timer);
  }, [speakerSearch]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = podcastSearch.trim();
      setDebouncedPodcastSearch(trimmed.length >= 2 ? trimmed : "");
    }, 300);
    return () => clearTimeout(timer);
  }, [podcastSearch]);

  // ============================================
  // WINDOW DIMENSIONS FOR CONFETTI
  // ============================================
  useEffect(() => {
    const updateDimensions = () => {
      setWindowDimensions({ width: window.innerWidth, height: window.innerHeight });
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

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
      // Trigger sticky header after scrolling 150px
      const scrollThreshold = 150;
      const offset =
        target instanceof Window
          ? target.scrollY
          : target.scrollTop;
      setIsSticky(offset > scrollThreshold);
    },
    []
  );

  useEffect(() => {
    if (!scrollEl) return;

    const onScroll = () => handleScroll(scrollEl);
    onScroll(); // initialize state

    if (scrollEl instanceof Window) {
      scrollEl.addEventListener("scroll", onScroll, { passive: true });
      return () => scrollEl.removeEventListener("scroll", onScroll);
    } else {
      scrollEl.addEventListener("scroll", onScroll, { passive: true });
      return () => scrollEl.removeEventListener("scroll", onScroll);
    }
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
    
    // Special case: After submitting vote, instantly scroll to top
    if (previousStepRef.current === "vote" && currentStep === "ask") {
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
      ask: askRef,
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
  // AUTO-SCROLL TO PODCAST SECTION WHEN SPEAKER SELECTED
  // ============================================
  useEffect(() => {
    if (!selectedSpeaker || !podcastSectionRef.current || selectedPodcast) return; // Don't scroll if podcast already selected

    setTimeout(() => {
      if (podcastSectionRef.current) {
        // Calculate offset for topnav and sticky header
        const topNavHeight = isAppShellEnabled ? 56 : 0; // TopNavbar height on desktop
        const stickyHeaderHeight = 60; // Approximate sticky header height
        const offset = topNavHeight + stickyHeaderHeight + 40; // Add 40px breathing room
        
        const elementPosition = podcastSectionRef.current.getBoundingClientRect().top;
        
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

  // ============================================
  // SPEAKERS API
  // ============================================
  const speakerSearchUrl = debouncedSpeakerSearch
    ? `/api/v2/profiles/search?${debouncedSpeakerSearch.startsWith("@") ? `x_handle=${debouncedSpeakerSearch}` : `name=${debouncedSpeakerSearch}`}&limit=12`
    : null;

  const { data: speakerSearchData, isLoading: isSpeakerSearchLoading } = useSWR(
    speakerSearchUrl,
    fetcher,
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  const SPEAKERS_PER_PAGE = 10;
  const getKolsKey = useCallback((pageIndex: number, previousPageData: any) => {
    if (previousPageData && previousPageData.data?.kols?.length === 0) return null;
    return `/api/v2/kols?limit=${SPEAKERS_PER_PAGE}&page=${pageIndex + 1}&sort_by=${speakerSortBy}`;
  }, [speakerSortBy]);

  const {
    data: featuredSpeakersPages,
    isLoading: isFeaturedSpeakersLoading,
    error: featuredSpeakersError,
    size: speakersPageSize,
    setSize: setSpeakersPageSize,
    isValidating: isSpeakersValidating,
  } = useSWRInfinite(getKolsKey, fetcher, { revalidateOnFocus: false, revalidateFirstPage: false });

  const featuredSpeakersData = useMemo(() => {
    if (!featuredSpeakersPages) return null;
    const allKols = featuredSpeakersPages.flatMap(page => page.data?.kols || []);
    return { success: true, data: { kols: allKols } };
  }, [featuredSpeakersPages]);

  // Check if there are more speakers to load
  const hasMoreSpeakers = useMemo(() => {
    if (!featuredSpeakersPages || featuredSpeakersPages.length === 0) return true;
    const lastPage = featuredSpeakersPages[featuredSpeakersPages.length - 1];
    return lastPage?.data?.kols?.length === SPEAKERS_PER_PAGE;
  }, [featuredSpeakersPages]);

  const isLoadingMoreSpeakers = isSpeakersValidating && speakersPageSize > 1;

  const loadMoreSpeakers = useCallback(() => {
    if (!isLoadingMoreSpeakers && hasMoreSpeakers) {
      setSpeakersPageSize(speakersPageSize + 1);
    }
  }, [isLoadingMoreSpeakers, hasMoreSpeakers, setSpeakersPageSize, speakersPageSize]);

  // Handle speaker sort change - reset pagination
  const handleSpeakerSortChange = useCallback((newSort: "votes_count_period" | "votes_count" | "popularity") => {
    if (newSort !== speakerSortBy) {
      setSpeakerSortBy(newSort);
      setSpeakersPageSize(1);
      setShuffledSpeakers(null);
    }
  }, [speakerSortBy, setSpeakersPageSize]);

  // Shuffle speakers
  const handleShuffleSpeakers = useCallback(() => {
    const speakerSource = featuredSpeakersData?.data?.kols?.length 
      ? featuredSpeakersData.data.kols 
      : MOCK_SPEAKERS;
    
    if (!speakerSource.length) return;
    
    setIsShufflingSpeakers(true);
    
    const allSpeakers = [...speakerSource];
    for (let i = allSpeakers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allSpeakers[i], allSpeakers[j]] = [allSpeakers[j], allSpeakers[i]];
    }
    
    const shuffled = allSpeakers.slice(0, 10);
    
    setTimeout(() => {
      setShuffledSpeakers(shuffled);
      setIsShufflingSpeakers(false);
    }, 300);
  }, [featuredSpeakersData?.data?.kols]);

  const loadMoreSpeakersAndClearShuffle = useCallback(() => {
    setShuffledSpeakers(null);
    loadMoreSpeakers();
  }, [loadMoreSpeakers]);

  const displayedSpeakers = useMemo(() => {
    const isSearchActive = speakerSearch.trim().length >= 2;
    if (isSearchActive && speakerSearchData?.success) {
      return speakerSearchData.data || [];
    }
    if (isSearchActive) return [];
    if (shuffledSpeakers) return shuffledSpeakers;
    if (featuredSpeakersData?.success && featuredSpeakersData?.data?.kols) {
      return featuredSpeakersData.data.kols;
    }
    if (featuredSpeakersError) return MOCK_SPEAKERS;
    return [];
  }, [speakerSearch, speakerSearchData, featuredSpeakersData, shuffledSpeakers, featuredSpeakersError]);

  const isSpeakersLoading = (() => {
    const isSearchActive = speakerSearch.trim().length >= 2;
    if (!isSearchActive && featuredSpeakersError) return false;
    return isSearchActive ? isSpeakerSearchLoading : isFeaturedSpeakersLoading;
  })();

  // ============================================
  // PODCASTS API
  // ============================================
  const podcastSearchUrl = debouncedPodcastSearch
    ? SWR_KEYS.podcasts({ search: debouncedPodcastSearch, limit: 12 })
    : null;

  const { data: podcastSearchData, isLoading: isPodcastSearchLoading } = useSWR(
    podcastSearchUrl,
    fetcher,
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  const PODCASTS_PER_PAGE = 10;
  const getPodcastsKey = useCallback((pageIndex: number, previousPageData: any) => {
    if (pageIndex === 0) {
      return SWR_KEYS.podcasts({ limit: PODCASTS_PER_PAGE, page: 1, sortBy: podcastSortBy });
    }
    if (previousPageData && (!previousPageData.data?.podcasts || previousPageData.data.podcasts.length === 0)) return null;
    return SWR_KEYS.podcasts({ limit: PODCASTS_PER_PAGE, page: pageIndex + 1, sortBy: podcastSortBy });
  }, [podcastSortBy]);

  const {
    data: podcastPages,
    isLoading: isPodcastsLoading,
    error: podcastsError,
    size: podcastsPageSize,
    setSize: setPodcastsPageSize,
    isValidating: isPodcastsValidating,
  } = useSWRInfinite(getPodcastsKey, fetcher, { revalidateOnFocus: false, revalidateFirstPage: false });

  const defaultPodcastsData = useMemo(() => {
    if (!podcastPages) return null;
    const allPodcasts = podcastPages.flatMap(page => page.data?.podcasts || []);
    return { success: true, data: { podcasts: allPodcasts } };
  }, [podcastPages]);

  // Check if there are more podcasts to load
  const hasMorePodcasts = useMemo(() => {
    if (!podcastPages || podcastPages.length === 0) return true;
    const firstPage = podcastPages[0];
    const pagination = firstPage?.data?.pagination;
    const total = pagination?.total;
    const loadedCount = podcastPages.reduce((acc, page) => acc + (page.data?.podcasts?.length || 0), 0);
    if (total && total > 0) return loadedCount < total;
    const lastPage = podcastPages[podcastPages.length - 1];
    const lastPageCount = lastPage?.data?.podcasts?.length || 0;
    return lastPageCount >= PODCASTS_PER_PAGE;
  }, [podcastPages]);

  const isLoadingMorePodcasts = isPodcastsValidating && podcastsPageSize > 1;

  const loadMorePodcasts = useCallback(() => {
    if (!isLoadingMorePodcasts && hasMorePodcasts) {
      setPodcastsPageSize(podcastsPageSize + 1);
    }
  }, [isLoadingMorePodcasts, hasMorePodcasts, setPodcastsPageSize, podcastsPageSize]);

  // Handle podcast sort change - reset pagination
  const handlePodcastSortChange = useCallback((newSort: "votes_count_period" | "votes_count" | "popularity") => {
    if (newSort !== podcastSortBy) {
      setPodcastSortBy(newSort);
      setPodcastsPageSize(1);
      setShuffledPodcasts(null);
    }
  }, [podcastSortBy, setPodcastsPageSize]);

  // Shuffle podcasts
  const handleShufflePodcasts = useCallback(() => {
    const podcastSource = defaultPodcastsData?.data?.podcasts?.length 
      ? defaultPodcastsData.data.podcasts 
      : MOCK_PODCASTS;
    
    if (!podcastSource.length) return;
    
    setIsShufflingPodcasts(true);
    
    const allPodcasts = [...podcastSource];
    for (let i = allPodcasts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allPodcasts[i], allPodcasts[j]] = [allPodcasts[j], allPodcasts[i]];
    }
    
    const shuffled = allPodcasts.slice(0, 10);
    
    setTimeout(() => {
      setShuffledPodcasts(shuffled);
      setIsShufflingPodcasts(false);
    }, 300);
  }, [defaultPodcastsData?.data?.podcasts]);

  const loadMorePodcastsAndClearShuffle = useCallback(() => {
    setShuffledPodcasts(null);
    loadMorePodcasts();
  }, [loadMorePodcasts]);

  const displayedPodcasts = useMemo(() => {
    const isSearchActive = podcastSearch.trim().length >= 2;
    if (isSearchActive && podcastSearchData?.success) {
      return podcastSearchData.data?.podcasts || [];
    }
    if (isSearchActive) return [];
    if (shuffledPodcasts) return shuffledPodcasts;
    if (defaultPodcastsData?.success) return defaultPodcastsData.data?.podcasts || [];
    if (podcastsError) return MOCK_PODCASTS;
    return [];
  }, [podcastSearch, podcastSearchData, defaultPodcastsData, shuffledPodcasts, podcastsError]);

  const isPodcastsLoadingFinal = (() => {
    const isSearchActive = podcastSearch.trim().length >= 2;
    if (!isSearchActive && podcastsError) return false;
    return isSearchActive ? isPodcastSearchLoading : isPodcastsLoading;
  })();

  // ============================================
  // NOMINATION VOTES HOOKS
  // ============================================
  const handleNominationSuccess = useCallback(() => {
    setVoteCompleted(true);
    setShowThankYou(true);
  }, []);

  const handleThankYouComplete = useCallback(() => {
    setShowThankYou(false);
    setCurrentStep("ask");
    setStepHistory(prev => [...prev, "ask"]);
  }, []);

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
    isCreating: isCreatingTopic,
    upvoteTopic,
    removeVote,
    isVoting,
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
    mutate: mutateQuestions,
  } = useTopics({
    podcastId: selectedPodcast?.id,
    speakerXHandle: selectedSpeaker?.x_handle,
    type: "question",
    sort: questionSortBy,
    enabled: !!selectedPodcast?.id && !!selectedSpeaker?.x_handle,
  });

  // Fetch comments for expanded topic
  const {
    comments: expandedTopicComments,
    createComment: createTopicComment,
    isCreating: isCreatingTopicComment,
    mutate: mutateTopicComments,
  } = useTopicComments({
    topicId: expandedTopicId || "",
    enabled: !!expandedTopicId,
  });

  // Fetch comments for expanded question
  const {
    comments: expandedQuestionComments,
    createComment: createQuestionComment,
    isCreating: isCreatingQuestionComment,
    mutate: mutateQuestionComments,
  } = useTopicComments({
    topicId: expandedQuestionId || "",
    enabled: !!expandedQuestionId,
  });

  const upvotedTopicsCount = statementsData.filter(t => t.has_voted).length;
  const upvotedQuestionsCount = questionsData.filter(q => q.has_voted).length;
  
  // Derived contribution data for ContributionSummaryCard
  const submittedTopics = useMemo(() => 
    statementsData.filter(t => mySubmittedTopicIds.has(t.id)),
    [statementsData, mySubmittedTopicIds]
  );
  const submittedQuestions = useMemo(() => 
    questionsData.filter(q => mySubmittedQuestionIds.has(q.id)),
    [questionsData, mySubmittedQuestionIds]
  );
  const upvotedTopics = useMemo(() => 
    statementsData.filter(t => t.has_voted && !mySubmittedTopicIds.has(t.id)).map(t => ({ id: t.id, title: t.title, description: t.description })),
    [statementsData, mySubmittedTopicIds]
  );
  const upvotedQuestions = useMemo(() => 
    questionsData.filter(q => q.has_voted && !mySubmittedQuestionIds.has(q.id)).map(q => ({ id: q.id, question: q.title })),
    [questionsData, mySubmittedQuestionIds]
  );

  // ============================================
  // HANDLERS
  // ============================================
  const handleSpeakerSelect = (speaker: any) => {
    const speakerName = speaker.first_name && speaker.last_name
      ? `${speaker.first_name} ${speaker.last_name}`
      : speaker.first_name || speaker.x_handle || "";
    setSelectedSpeaker({
      first_name: speakerName,
      bio: speaker.bio || "",
      image_url: speaker.image_url || "",
      x_handle: speaker.x_handle || "",
    });
    setSpeakerSearch("");
    setVoteCompleted(false);
  };

  const handlePodcastSelect = (podcast: Podcast) => {
    setSelectedPodcast(podcast);
    setPodcastSearch("");
    setVoteCompleted(false);
  };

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
      const comment = reason.trim() || "...";
      await createVote(comment);
    } catch (error) {
      console.error("Error submitting nomination:", error);
    } finally {
      setIsSubmitting(false);
    }
  }, [createVote, reason, selectedPodcast, selectedSpeaker, userInfo?.id, userSignedIn]);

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

  const handleSubmitNewTopic = useCallback(async () => {
    if (!newTopicTitle.trim()) return;

    if (!userSignedIn || !userInfo?.id) {
      setShowAuthDialog(true);
      return;
    }

    setIsSubmittingTopic(true);

    const newTopic = await createTopic({
      type: "statement",
      title: newTopicTitle.trim(),
      description: newTopicDescription.trim() || undefined,
      podcastId: selectedPodcast?.id,
      speakerXHandle: selectedSpeaker?.x_handle,
    });

    if (newTopic) {
      setNewTopicTitle("");
      setNewTopicDescription("");
      setShowNewTopicDialog(false);
      
      // Track the submitted topic
      setMySubmittedTopicIds(prev => new Set(prev).add(newTopic.id));

      toast({
        title: "Topic suggested!",
        description: "Your topic has been added to the list.",
      });
    }

    setIsSubmittingTopic(false);
  }, [newTopicTitle, newTopicDescription, userSignedIn, userInfo, createTopic, selectedPodcast?.id, selectedSpeaker?.x_handle]);

  const handleSubmitNewQuestion = useCallback(async () => {
    if (!newQuestionText.trim()) return;

    // Check for question mark
    if (!newQuestionText.trim().endsWith("?")) {
      setShowQuestionMarkHint(true);
      return;
    }

    if (!userSignedIn || !userInfo?.id) {
      setShowAuthDialog(true);
      return;
    }

    setIsSubmittingQuestion(true);

    const newQuestion = await createQuestion({
      type: "question",
      title: newQuestionText.trim(),
      podcastId: selectedPodcast?.id,
      speakerXHandle: selectedSpeaker?.x_handle,
    });

    if (newQuestion) {
      setNewQuestionText("");
      setShowNewQuestionDialog(false);
      setShowQuestionMarkHint(false);
      
      // Track the submitted question
      setMySubmittedQuestionIds(prev => new Set(prev).add(newQuestion.id));

      toast({
        title: "Question asked!",
        description: "Your question has been added to the list.",
      });
    }

    setIsSubmittingQuestion(false);
  }, [newQuestionText, userSignedIn, userInfo, createQuestion, selectedPodcast?.id, selectedSpeaker?.x_handle]);

  const handleContinueToRally = () => {
    setAskCompleted(true);
    setCurrentStep("rally");
    setStepHistory(prev => [...prev, "rally"]);
  };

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

  // Comment handlers
  const handleOpenCommentInput = useCallback((type: "topic" | "question", id: string) => {
    setActiveCommentInput({ type, id });
    setActiveReplyInput(null);
    setCommentText("");
  }, []);

  const handleOpenReplyInput = useCallback((type: "topic" | "question", parentId: string, commentId: string) => {
    setActiveReplyInput({ type, parentId, commentId });
    setActiveCommentInput(null);
    setReplyText("");
  }, []);

  const handleSubmitComment = useCallback(async () => {
    if (!commentText.trim() || !activeCommentInput) return;

    const createCommentFn = activeCommentInput.type === "topic" ? createTopicComment : createQuestionComment;
    const newComment = await createCommentFn(commentText.trim());

    if (newComment) {
      setCommentText("");
      setActiveCommentInput(null);

      toast({
        title: "Comment added!",
        description: "Your comment has been posted.",
      });
    }
  }, [commentText, activeCommentInput, createTopicComment, createQuestionComment]);

  const handleSubmitReply = useCallback(async () => {
    if (!replyText.trim() || !activeReplyInput) return;

    const createCommentFn = activeReplyInput.type === "topic" ? createTopicComment : createQuestionComment;
    const newReply = await createCommentFn(replyText.trim(), activeReplyInput.commentId);

    if (newReply) {
      setReplyText("");
      setActiveReplyInput(null);

      toast({
        title: "Reply added!",
        description: "Your reply has been posted.",
      });
    }
  }, [replyText, activeReplyInput, createTopicComment, createQuestionComment]);

  const handleCancelComment = useCallback(() => {
    setActiveCommentInput(null);
    setCommentText("");
  }, []);

  const handleCancelReply = useCallback(() => {
    setActiveReplyInput(null);
    setReplyText("");
  }, []);

  // Auto-focus comment input when opened
  useEffect(() => {
    if (activeCommentInput) {
      const timer = setTimeout(() => {
        commentInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [activeCommentInput]);

  // Auto-focus reply input when opened
  useEffect(() => {
    if (activeReplyInput) {
      const timer = setTimeout(() => {
        replyInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [activeReplyInput]);

  // ============================================
  // SHARE MESSAGE GENERATION (RALLY STEP)
  // ============================================
  const getShareUrl = useCallback(() => {
    if (!selectedPodcast || !selectedSpeaker) return "";
    const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
    const guestUrl = generatePodGuestUrl(selectedPodcast.slug, selectedSpeaker.x_handle || "");
    return `${baseUrl}${guestUrl || ""}`;
  }, [selectedPodcast, selectedSpeaker]);

  // Initialize rally selections when entering rally step
  useEffect(() => {
    if (currentStep === "rally" && askCompleted && !hasInitializedRally) {
      // Pre-select all topics and questions user voted on
      const votedTopicIds = new Set(statementsData.filter(t => t.has_voted).map(t => t.id));
      const votedQuestionIds = new Set(questionsData.filter(q => q.has_voted).map(q => q.id));
      setRallySelectedTopicIds(votedTopicIds);
      setRallySelectedQuestionIds(votedQuestionIds);
      setHasInitializedRally(true);
    }
  }, [currentStep, askCompleted, hasInitializedRally, statementsData, questionsData]);

  // All topics/questions available for selection (both upvoted and submitted)
  const rallyAllTopics = useMemo(() => {
    const upvotedTopics = statementsData.filter(t => t.has_voted).map(t => ({ id: t.id, title: t.title }));
    const submittedTopics = statementsData.filter(t => mySubmittedTopicIds.has(t.id)).map(t => ({ id: t.id, title: t.title }));
    // Combine and deduplicate by id
    const allTopicsMap = new Map<string, { id: string; title: string }>();
    [...upvotedTopics, ...submittedTopics].forEach(topic => {
      allTopicsMap.set(topic.id, topic);
    });
    return Array.from(allTopicsMap.values());
  }, [statementsData, mySubmittedTopicIds]);
  
  const rallyAllQuestions = useMemo(() => {
    const upvotedQuestions = questionsData.filter(q => q.has_voted).map(q => ({ id: q.id, question: q.title }));
    const submittedQuestions = questionsData.filter(q => mySubmittedQuestionIds.has(q.id)).map(q => ({ id: q.id, question: q.title }));
    // Combine and deduplicate by id
    const allQuestionsMap = new Map<string, { id: string; question: string }>();
    [...upvotedQuestions, ...submittedQuestions].forEach(question => {
      allQuestionsMap.set(question.id, question);
    });
    return Array.from(allQuestionsMap.values());
  }, [questionsData, mySubmittedQuestionIds]);

  // Default why text
  const defaultWhyText = "This conversation could change how we think about the future.";

  // Generated share message (computed from schema)
  const generatedShareMessage = useMemo(() => {
    const speakerHandle = selectedSpeaker?.x_handle
      ? `@${selectedSpeaker.x_handle.replace("@", "")}`
      : generateDisplayName(selectedSpeaker ?? undefined);
    const podcastName = selectedPodcast?.name || "";
    const shareUrl = getShareUrl();

    // Build topics snippet from selected IDs
    const selectedTopicsList = statementsData.filter(t => rallySelectedTopicIds.has(t.id));
    let topicSnippet = "";
    if (selectedTopicsList.length > 0) {
      topicSnippet = `\n\nTopics I want discussed:\n${selectedTopicsList.map(t => `📌 ${t.title}`).join("\n")}`;
    }

    // Build questions snippet from selected IDs
    const selectedQuestionsList = questionsData.filter(q => rallySelectedQuestionIds.has(q.id));
    let questionSnippet = "";
    if (selectedQuestionsList.length > 0) {
      questionSnippet = `\n\nQuestions I want answered:\n${selectedQuestionsList.map(q => `❓ ${q.title}`).join("\n")}`;
    }

    // Build comment snippet
    let whySnippet = "";
    const commentText = whyItMattersText || defaultWhyText;
    if (showWhyItMatters && commentText) {
      whySnippet = `\n\n💡 ${commentText}`;
    }

    const contentSnippet = topicSnippet + questionSnippet + whySnippet;

    switch (selectedTone) {
      case "casual":
        return `Just voted for ${speakerHandle} to appear on ${podcastName}! 🗳️${contentSnippet}\n\nJoin me in making this happen: ${shareUrl}\n\nTag @dlogosxyz + their X handle 👇`;
      case "hype":
        return `🔥 THIS NEEDS TO HAPPEN 🔥\n\n${speakerHandle} on ${podcastName} would be LEGENDARY!${contentSnippet}\n\nWho's with me? Vote NOW: ${shareUrl}\n\nTag @dlogosxyz + your picks 🚀`;
      case "thoughtful":
        return `Imagine the conversation between ${speakerHandle} and ${podcastName}. The insights would be incredible.${contentSnippet}\n\nI voted to make it happen. Will you join me?\n\n${shareUrl}`;
      case "data-driven":
        return `Analysis: ${speakerHandle} + ${podcastName} = high-impact potential 📊${contentSnippet}\n\nCast your vote and shape the dialogue: ${shareUrl}\n\nEvery vote counts. Tag @dlogosxyz 📈`;
      default:
        return `🔥 THIS NEEDS TO HAPPEN 🔥\n\n${speakerHandle} on ${podcastName} would be LEGENDARY!${contentSnippet}\n\nWho's with me? Vote NOW: ${shareUrl}`;
    }
  }, [selectedSpeaker, selectedPodcast, selectedTone, statementsData, questionsData, rallySelectedTopicIds, rallySelectedQuestionIds, showWhyItMatters, whyItMattersText, getShareUrl]);

  // The final share message: use custom if set, otherwise generated
  const shareMessage = customShareMessage ?? generatedShareMessage;
  const hasCustomEdits = customShareMessage !== null;

  // Toggle topic selection for rally
  const toggleRallyTopic = useCallback((topicId: string) => {
    setRallySelectedTopicIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(topicId)) {
        newSet.delete(topicId);
      } else {
        newSet.add(topicId);
      }
      return newSet;
    });
    setCustomShareMessage(null);
  }, []);

  // Toggle question selection for rally
  const toggleRallyQuestion = useCallback((questionId: string) => {
    setRallySelectedQuestionIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(questionId)) {
        newSet.delete(questionId);
      } else {
        newSet.add(questionId);
      }
      return newSet;
    });
    setCustomShareMessage(null);
  }, []);

  // Update tone - clears custom message
  const handleSetTone = useCallback((tone: ToneType) => {
    setSelectedTone(tone);
    setCustomShareMessage(null);
  }, []);

  // Handle message edit
  const handleMessageEdit = useCallback((text: string) => {
    setCustomShareMessage(text);
  }, []);

  // Reset to generated message
  const resetToGenerated = useCallback(() => {
    setCustomShareMessage(null);
  }, []);

  const handleShareToX = useCallback(() => {
    const text = encodeURIComponent(shareMessage);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, "_blank", "width=550,height=420");
    setRallyCompleted(true);
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 4000);
    toast({ title: "Opening X...", description: "Share your rally message with your network!" });
  }, [shareMessage]);

  const handleShareToReddit = useCallback(() => {
    const url = getShareUrl();
    const title = encodeURIComponent(`${generateDisplayName(selectedSpeaker ?? undefined)} on ${selectedPodcast?.name} - Vote to make it happen!`);
    const encodedUrl = encodeURIComponent(url);
    window.open(`https://www.reddit.com/submit?url=${encodedUrl}&title=${title}`, "_blank", "width=550,height=420");
    setRallyCompleted(true);
  }, [getShareUrl, selectedSpeaker, selectedPodcast]);

  const handleShareToFacebook = useCallback(() => {
    const url = getShareUrl();
    const encodedUrl = encodeURIComponent(url);
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`, "_blank", "width=550,height=420");
    setRallyCompleted(true);
  }, [getShareUrl]);

  const handleShareToWhatsApp = useCallback(() => {
    const text = encodeURIComponent(shareMessage);
    window.open(`https://wa.me/?text=${text}`, "_blank");
    setRallyCompleted(true);
  }, [shareMessage]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopiedLink(true);
      setRallyCompleted(true);
      setTimeout(() => setCopiedLink(false), 2000);
      toast({ title: "Copied to clipboard!", description: "Share it anywhere you want" });
    } catch {
      toast({ title: "Failed to copy", variant: "destructive" });
    }
  }, [shareMessage]);

  const handleNativeShare = useCallback(async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${generateDisplayName(selectedSpeaker ?? undefined)} on ${selectedPodcast?.name}`,
          text: shareMessage,
          url: getShareUrl(),
        });
        setRallyCompleted(true);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          console.error("Share failed:", error);
        }
      }
    }
  }, [selectedSpeaker, selectedPodcast, shareMessage, getShareUrl]);

  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;
  const currentHeadline = SHARE_HEADLINES[shareHeadlineIndex];

  // ============================================
  // STEP NAVIGATION
  // ============================================
  const goToStep = (step: FlowStep) => {
    if (step === currentStep) return;
    
    // If going back to vote step, allow re-editing by resetting completion
    if (step === "vote" && voteCompleted) {
      setVoteCompleted(false);
    }
    
    // If going back to ask step, allow re-editing by resetting completion
    if (step === "ask" && askCompleted) {
      setAskCompleted(false);
    }
    
    setCurrentStep(step);
    if (!stepHistory.includes(step)) {
      setStepHistory(prev => [...prev, step]);
    }
  };

  // ============================================
  // RENDER HELPERS
  // ============================================
  const steps = [
    { id: "vote" as FlowStep, label: "Vote", completed: voteCompleted, active: currentStep === "vote" },
    { id: "ask" as FlowStep, label: "Ask", completed: askCompleted, active: currentStep === "ask" },
    { id: "rally" as FlowStep, label: "Rally", completed: rallyCompleted, active: currentStep === "rally" },
  ];

  const canNavigateToStep = (step: FlowStep) => {
    if (step === "vote") return true;
    if (step === "ask") return voteCompleted || stepHistory.includes("ask");
    if (step === "rally") return askCompleted || stepHistory.includes("rally");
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
    setSpeakerSearch("");
    setPodcastSearch("");
    setDebouncedSpeakerSearch("");
    setDebouncedPodcastSearch("");
    setVoteCompleted(false);
    setAskCompleted(false);
    setRallyCompleted(false);
    setMySubmittedTopicIds(new Set());
    setMySubmittedQuestionIds(new Set());
    setMyUpvotedTopicIds(new Set());
    setMyUpvotedQuestionIds(new Set());
    setRallySelectedTopicIds(new Set());
    setRallySelectedQuestionIds(new Set());
    setCustomShareMessage(null);
    setShowWhyItMatters(true);
    setWhyItMattersText("");
    setIsEditingWhy(false);
    setHasInitializedRally(false);
    setActiveCommentInput(null);
    setActiveReplyInput(null);
    setCommentText("");
    setReplyText("");
    setExpandedTopicId(null);
    setExpandedQuestionId(null);
    setSaveStatus("idle");
  };

  // ============================================
  // RENDER
  // ============================================
  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Confetti */}
      {showConfetti && (
        <Confetti
          width={windowDimensions.width}
          height={windowDimensions.height}
          recycle={false}
          numberOfPieces={300}
          gravity={0.2}
          colors={[speakerColors.primary, speakerColors.secondary, podcastColors.primary, podcastColors.secondary, "#FFD700"]}
        />
      )}

      {/* Thank You Overlay */}
      <NominationThankYouOverlay
        isOpen={showThankYou}
        onComplete={handleThankYouComplete}
        selectedSpeaker={selectedSpeaker}
        selectedPodcast={selectedPodcast}
      />

      {/* Spacer to prevent content jump when header becomes sticky */}
      <div 
        className="transition-[height] duration-300 ease-out"
        style={{ height: isSticky ? headerHeight : 0 }} 
      />

      {/* Sticky Header */}
      <div
        className={cn(
          "transition-all duration-300 ease-out z-30",
          isSticky ? [
            "fixed right-0 bg-white/95 dark:bg-gray-950/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 shadow-sm py-3",
            isAppShellEnabled ? "top-0 md:top-14" : "top-0",
            "left-0",
            isAppShellEnabled && (isCollapsed ? "md:left-16" : "md:left-64"),
            "opacity-100 translate-y-0"
          ] : "opacity-0 pointer-events-none -translate-y-2"
        )}
        ref={(el) => {
          if (el && isSticky) {
            setHeaderHeight(el.offsetHeight);
          }
        }}
      >
        <div className={cn("px-4 sm:px-6 lg:px-8", !isAppShellEnabled && "max-w-7xl mx-auto")}>
          <div className={cn(
            "flex items-center justify-between gap-4",
            isSticky && "animate-sticky-slide-in"
          )}>
            {/* Left: Speaker → Podcast */}
            <div className="flex items-center gap-2 min-w-0">
              {selectedSpeaker ? (
                <div className="flex items-center gap-2">
                  <Avatar className="w-8 h-8 ring-2 ring-dld-gold2/50">
                    <AvatarImage src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined} />
                    <AvatarFallback className="bg-gradient-to-br from-dld-gold1 to-dld-gold6 text-white text-xs font-bold">
                      {generateDisplayName(selectedSpeaker)?.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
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
                  {selectedPodcast.image_url ? (
                    <Image
                      src={selectedPodcast.image_url}
                      alt={selectedPodcast.name}
                      width={32}
                      height={32}
                      className="w-8 h-8 rounded-lg object-cover ring-2 ring-gray-200 dark:ring-gray-700"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gray-700 to-gray-800 flex items-center justify-center text-xs font-bold text-white ring-2 ring-gray-200 dark:ring-gray-700">
                      {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                    </div>
                  )}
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
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Page Header - Dynamic based on step */}
        <div className="mb-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.3 }}
            >
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-lg shrink-0">
                    {currentStep === "vote" ? "1" : currentStep === "ask" ? "2" : "3"}
                  </div>
                  <Text variant="h2" className="text-gray-900 dark:text-white">
                    {currentStep === "vote" && "Vote for a podcast guest"}
                    {currentStep === "ask" && "Shape what gets discussed"}
                    {currentStep === "rally" && "Rally others to make this undeniable"}
                  </Text>
                </div>
                
                {/* Save Status Indicator */}
                <AnimatePresence mode="wait">
                  {saveStatus !== "idle" && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center gap-1.5 shrink-0"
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
                
                {/* Reset Button */}
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors shrink-0"
                  title="Reset and start over"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              </div>
              <Text variant="bodyL" className="text-gray-600 dark:text-gray-400">
                {currentStep === "vote" && (
                  <>Champion a podcast episode you feel <i>needs</i> to happen right now</>
                )}
                {currentStep === "ask" && "Upvote topics and questions you want covered"}
                {currentStep === "rally" && "Share your nomination and gather support"}
              </Text>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ============================================
            VOTE STEP
        ============================================ */}
        {/* Vote Summary Bar (collapsed when not active and completed) - Outside motion wrapper for full opacity */}
        {voteCompleted && currentStep !== "vote" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            className="p-4 rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 mb-4"
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-center justify-between md:justify-start flex-1 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle className="w-5 h-5 text-green-500 shrink-0" />
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar className="w-8 h-8 shrink-0">
                      <AvatarImage src={getHighResTwitterAvatar(selectedSpeaker?.image_url || "")} />
                      <AvatarFallback>{generateDisplayName(selectedSpeaker ?? undefined)?.slice(0, 2)}</AvatarFallback>
                    </Avatar>
                    <Text variant="bodyM" className="font-medium text-gray-900 dark:text-white truncate">{generateDisplayName(selectedSpeaker ?? undefined)}</Text>
                    <BlinkerArrow size="sm" duration={4000} className="shrink-0" />
                    {selectedPodcast?.image_url && (
                      <Image src={selectedPodcast.image_url} alt="" width={32} height={32} className="w-8 h-8 rounded-lg shrink-0" />
                    )}
                    <Text variant="bodyM" className="font-medium text-gray-900 dark:text-white truncate">{selectedPodcast?.name}</Text>
                  </div>
                </div>
                <button
                  onClick={() => goToStep("vote")}
                  className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors md:hidden shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
              </div>
              
              {/* Supporters Stack - showing who voted for this pairing */}
              <div className="flex items-center justify-between md:justify-end gap-4">
                <SupportersAvatarStack
                  supporters={(votes || []).map((vote: PodcastNominationVote) => ({
                    name: generateDisplayName(vote.voter),
                    image: getAvatarImageUrl(vote.voter?.image_url) || "",
                  }))}
                  totalCount={nominationVotesCount || 0}
                  variant="inline"
                  description={
                    nominationVotesCount > 0 ? (
                      <>
                        <span className="font-semibold text-gray-700 dark:text-gray-200">{nominationVotesCount} {nominationVotesCount === 1 ? "person" : "people"}</span> {nominationVotesCount === 1 ? "has" : "have"} voted for this pairing
                      </>
                    ) : null
                  }
                />
                <button
                  onClick={() => goToStep("vote")}
                  className="hidden md:flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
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
                className="space-y-12"
              >
                {/* Speaker Selection */}
                <section className={cn(
                  "space-y-6",
                  selectedSpeaker && selectedPodcast && "hidden md:block"
                )}>
                  <div>
                    <div className="mb-2 mt-12">
                      <Text variant="h4" className="text-gray-900 dark:text-white">Select a Guest</Text>
                    </div>
                    <Text variant="bodyM" className="text-gray-600 dark:text-gray-400">
                      Who would you like to hear from?
                    </Text>
                  </div>

                  {/* Search Bar and Sort Filters Row - hide when speaker is selected */}
                  {!selectedSpeaker && (
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                      <div className="relative w-full sm:w-[400px]">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 dark:text-gray-400" />
                        <Input
                          placeholder="Search speakers..."
                          value={speakerSearch}
                          onChange={(e) => setSpeakerSearch(e.target.value)}
                          className="w-full h-12 pl-12 pr-4 rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-dld-gold2 focus:border-dld-gold2 hover:border-gray-400 dark:hover:border-gray-500 text-base shadow-sm transition-all font-medium"
                        />
                      </div>
                      
                      <div className="flex items-center gap-2 sm:ml-auto">
                        <button
                          onClick={() => handleSpeakerSortChange("votes_count_period")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                            speakerSortBy === "votes_count_period"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Trending
                        </button>
                        <button
                          onClick={() => handleSpeakerSortChange("votes_count")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                            speakerSortBy === "votes_count"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Most Votes
                        </button>
                        <button
                          onClick={() => handleSpeakerSortChange("popularity")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                            speakerSortBy === "popularity"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Popular
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Selected Speaker Celebration Card */}
                  <AnimatePresence mode="wait">
                    {selectedSpeaker ? (
                      <>
                        {/* Mobile Compact View - Only show when podcast NOT selected */}
                        {!selectedPodcast && (
                          <motion.div
                            key="selected-speaker-mobile"
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            transition={{ duration: 0.3 }}
                            className="md:hidden"
                          >
                            <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
                              <Avatar className="w-12 h-12 ring-2 ring-dld-gold2/50 flex-shrink-0">
                                <AvatarImage src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined} alt={generateDisplayName(selectedSpeaker)} />
                                <AvatarFallback className="bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                                  {generateDisplayName(selectedSpeaker)?.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium truncate">
                                  {generateDisplayName(selectedSpeaker)}
                                </Text>
                                {selectedSpeaker.x_handle && (
                                  <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 truncate">
                                    {selectedSpeaker.x_handle}
                                  </Text>
                                )}
                              </div>
                              <div className="flex-shrink-0 pr-1">
                                <BlinkerArrow size="sm" duration={3000} direction="right" />
                              </div>
                              <div className="w-12 h-12 rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center flex-shrink-0">
                                <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 text-xs">Pod</Text>
                              </div>
                              <button
                                onClick={() => setSelectedSpeaker(null)}
                                className="p-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors flex-shrink-0"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </motion.div>
                        )}

                        {/* Desktop Full Celebration Card */}
                        <motion.div
                          key="selected-speaker-desktop"
                          initial={{ opacity: 0, scale: 0.9, y: 20 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.9, y: -20 }}
                          transition={{ duration: 0.4, ease: "easeOut" }}
                          className="hidden md:flex flex-col items-center justify-center py-8"
                        >
                          <div className="relative group/speaker cursor-pointer">
                            <div 
                              className="absolute -inset-8 rounded-full opacity-40 blur-2xl animate-pulse"
                              style={{ background: `linear-gradient(to right, ${speakerColors.primary}, ${speakerColors.secondary}, ${speakerColors.tertiary})` }}
                            />
                            <div 
                              className="absolute -inset-6 rounded-full opacity-30 blur-xl"
                              style={{ background: `linear-gradient(to right, ${speakerColors.tertiary}, ${speakerColors.secondary}, ${speakerColors.primary})`, animationDelay: "150ms" }}
                            />
                            <motion.div 
                              initial={{ scale: 0.8 }}
                              animate={{ scale: 1 }}
                              transition={{ duration: 0.3, delay: 0.1 }}
                              className="relative"
                            >
                              <div className="absolute inset-0 z-10 rounded-full overflow-hidden pointer-events-none">
                                <div className="absolute inset-0 -translate-x-full group-hover/speaker:translate-x-full transition-transform duration-1000 ease-in-out bg-gradient-to-r from-transparent via-white/40 to-transparent" />
                              </div>
                              <Avatar 
                                className="w-32 h-32 sm:w-40 sm:h-40 ring-4 shadow-2xl"
                                style={{ 
                                  boxShadow: `0 25px 50px -12px ${speakerColors.primary}4D`,
                                  ["--tw-ring-color" as string]: speakerColors.secondary
                                }}
                              >
                                <AvatarImage src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined} alt={generateDisplayName(selectedSpeaker)} />
                                <AvatarFallback 
                                  className="text-white text-3xl font-bold"
                                  style={{ background: `linear-gradient(to bottom right, ${speakerColors.primary}, ${speakerColors.tertiary})` }}
                                >
                                  {generateDisplayName(selectedSpeaker)?.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                            </motion.div>
                          </div>
                          
                          <motion.div 
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.3, delay: 0.2 }}
                            className="text-center mt-6 space-y-1"
                          >
                            <Text variant="h3" className="text-gray-900 dark:text-white">
                              {generateDisplayName(selectedSpeaker)}
                            </Text>
                            {selectedSpeaker.x_handle && (
                              <Text variant="bodyL" className="text-gray-500 dark:text-gray-400">
                                {selectedSpeaker.x_handle}
                              </Text>
                            )}
                          </motion.div>
                          
                          <motion.button
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.3, delay: 0.4 }}
                            onClick={() => setSelectedSpeaker(null)}
                            className="mt-6 flex items-center gap-2 px-4 py-2 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                          >
                            <X className="w-4 h-4" />
                            Change selection
                          </motion.button>
                        </motion.div>
                      </>
                    ) : (
                      <motion.div
                        key="speaker-grid"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        {isSpeakersLoading && (
                          <div className="flex items-center justify-center py-16">
                            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                          </div>
                        )}

                        {!isSpeakersLoading && displayedSpeakers.length > 0 && (
                          <div className="space-y-4">
                            <div className="max-h-[480px] overflow-y-auto pr-2 custom-scrollbar">
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                {displayedSpeakers.map((profile: any) => {
                                  const speakerName = profile.first_name && profile.last_name
                                    ? `${profile.first_name} ${profile.last_name}`
                                    : profile.first_name || profile.x_handle || "";
                                  
                                  return (
                                    <button
                                      key={profile.id || profile.x_handle}
                                      onClick={() => handleSpeakerSelect(profile)}
                                      className={cn(
                                        "group relative cursor-pointer transition-colors duration-200 rounded-2xl p-4",
                                        "flex flex-col items-center justify-center min-h-[180px]",
                                        "border",
                                        "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800",
                                        "hover:border-violet-400 dark:hover:border-violet-500/60"
                                      )}
                                    >
                                      <Avatar className="w-16 h-16 shrink-0 text-lg font-semibold transition-all">
                                        <AvatarImage src={getHighResTwitterAvatar(profile.image_url || "") || undefined} alt={profile.first_name || profile.x_handle} />
                                        <AvatarFallback className="bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                                          {(profile.first_name?.[0] ?? profile.x_handle?.replace(/^@/, "")?.[0] ?? "").toUpperCase()}
                                          {(profile.last_name?.[0] ?? profile.x_handle?.replace(/^@/, "")?.[1] ?? "").toUpperCase()}
                                        </AvatarFallback>
                                      </Avatar>
                                      
                                      <Text variant="bodyM" className="font-medium text-center mt-3 line-clamp-1 transition-colors text-gray-900 dark:text-white">
                                        {speakerName || "Anonymous"}
                                      </Text>
                                      
                                      {profile.x_handle && (
                                        <Text variant="bodyS" className="text-center mt-1 truncate w-full px-1 transition-colors text-gray-500 dark:text-gray-400">
                                          {profile.x_handle}
                                        </Text>
                                      )}
                                      
                                      {profile.votes_count > 0 && (
                                        <div className="flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-dld-gold1/10 dark:bg-dld-gold2/20">
                                          <span className="text-xs font-medium text-dld-goldInk">
                                            {profile.votes_count.toLocaleString()} {profile.votes_count === 1 ? "vote" : "votes"}
                                          </span>
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            
                            {!speakerSearch.trim() && (
                              <div className="flex justify-center items-center gap-3 pt-2">
                                <button
                                  onClick={handleShuffleSpeakers}
                                  disabled={isShufflingSpeakers || (!featuredSpeakersData?.data?.kols?.length && !featuredSpeakersError)}
                                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                  title="Shuffle speakers"
                                >
                                  {isShufflingSpeakers ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Shuffle className="w-4 h-4" />
                                  )}
                                  Shuffle
                                </button>
                                
                                {hasMoreSpeakers && !shuffledSpeakers && (
                                  <button
                                    onClick={loadMoreSpeakersAndClearShuffle}
                                    disabled={isLoadingMoreSpeakers}
                                    className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                  >
                                    {isLoadingMoreSpeakers ? (
                                      <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Loading...
                                      </>
                                    ) : (
                                      "Load more speakers"
                                    )}
                                  </button>
                                )}
                                
                                {shuffledSpeakers && (
                                  <button
                                    onClick={() => setShuffledSpeakers(null)}
                                    className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                                  >
                                    Show all
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {!isSpeakersLoading && speakerSearch.trim() && displayedSpeakers.length === 0 && (
                          <div className="text-center py-12">
                            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400">
                              No speakers found. Try a different search term.
                            </Text>
                          </div>
                        )}

                        {!isSpeakersLoading && !speakerSearch.trim() && displayedSpeakers.length === 0 && (
                          <div className="text-center py-12">
                            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-2">
                              No featured speakers available
                            </Text>
                            <Text variant="bodyS" className="text-gray-400 dark:text-gray-500">
                              Try searching for a speaker by name or @handle
                            </Text>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>

                {/* Podcast Selection */}
                <section 
                  ref={podcastSectionRef}
                  className={cn(
                    "space-y-6",
                    selectedSpeaker && selectedPodcast && "hidden md:block"
                  )}
                >
                  <div>
                    <div className="mb-2">
                      <Text variant="h4" className="text-gray-900 dark:text-white">Select a Podcast</Text>
                    </div>
                    <Text variant="bodyM" className="text-gray-600 dark:text-gray-400">
                      On which show?
                    </Text>
                  </div>

                  {/* Search Bar and Sort Filters Row - hide when podcast is selected */}
                  {!selectedPodcast && (
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                      <div className="relative w-full sm:w-[400px]">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 dark:text-gray-400" />
                        <Input
                          placeholder="Search podcasts..."
                          value={podcastSearch}
                          onChange={(e) => setPodcastSearch(e.target.value)}
                          className="w-full h-12 pl-12 pr-4 rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-dld-gold2 focus:border-dld-gold2 hover:border-gray-400 dark:hover:border-gray-500 text-base shadow-sm transition-all font-medium"
                        />
                      </div>
                      
                      <div className="flex items-center gap-2 sm:ml-auto">
                        <button
                          onClick={() => handlePodcastSortChange("votes_count_period")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                            podcastSortBy === "votes_count_period"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Trending
                        </button>
                        <button
                          onClick={() => handlePodcastSortChange("votes_count")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                            podcastSortBy === "votes_count"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Most Votes
                        </button>
                        <button
                          onClick={() => handlePodcastSortChange("popularity")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                            podcastSortBy === "popularity"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Popular
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Selected Podcast Celebration Card */}
                  <AnimatePresence mode="wait">
                    {selectedPodcast ? (
                      <>
                        {/* Mobile Compact View - Only show when speaker NOT selected */}
                        {!selectedSpeaker && (
                          <motion.div
                            key="selected-podcast-mobile"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            transition={{ duration: 0.3 }}
                            className="md:hidden"
                          >
                            <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
                              <div className="w-12 h-12 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center flex-shrink-0">
                                <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 text-xs">Guest</Text>
                              </div>
                              <div className="flex-shrink-0 pl-1">
                                <BlinkerArrow size="sm" duration={3000} direction="right" />
                              </div>
                              {selectedPodcast.image_url ? (
                                <Image
                                  src={selectedPodcast.image_url}
                                  alt={selectedPodcast.name}
                                  width={48}
                                  height={48}
                                  className="w-12 h-12 rounded-lg object-cover ring-2 ring-violet-500/50 flex-shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-sm font-semibold text-gray-500 dark:text-gray-400 flex-shrink-0">
                                  {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium truncate">
                                  {selectedPodcast.name}
                                </Text>
                              </div>
                              <button
                                onClick={() => setSelectedPodcast(null)}
                                className="p-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors flex-shrink-0"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </motion.div>
                        )}

                        {/* Desktop Full Celebration Card */}
                        <motion.div
                          key="selected-podcast-desktop"
                          initial={{ opacity: 0, scale: 0.9, y: 20 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.9, y: -20 }}
                          transition={{ duration: 0.4, ease: "easeOut" }}
                          className="hidden md:flex flex-col items-center justify-center py-8"
                        >
                          <div className="relative group/podcast cursor-pointer">
                            <div 
                              className="absolute -inset-8 rounded-3xl opacity-40 blur-2xl animate-pulse"
                              style={{ background: `linear-gradient(to right, ${podcastColors.primary}, ${podcastColors.secondary}, ${podcastColors.tertiary})` }}
                            />
                            <div 
                              className="absolute -inset-6 rounded-3xl opacity-30 blur-xl"
                              style={{ background: `linear-gradient(to right, ${podcastColors.tertiary}, ${podcastColors.secondary}, ${podcastColors.primary})`, animationDelay: "150ms" }}
                            />
                            <motion.div 
                              initial={{ scale: 0.8 }}
                              animate={{ scale: 1 }}
                              transition={{ duration: 0.3, delay: 0.1 }}
                              className="relative"
                            >
                              <div className="absolute inset-0 z-10 rounded-2xl overflow-hidden pointer-events-none">
                                <div className="absolute inset-0 -translate-x-full group-hover/podcast:translate-x-full transition-transform duration-1000 ease-in-out bg-gradient-to-r from-transparent via-white/40 to-transparent" />
                              </div>
                              {selectedPodcast.image_url ? (
                                <Image
                                  src={selectedPodcast.image_url}
                                  alt={selectedPodcast.name}
                                  width={160}
                                  height={160}
                                  className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl object-cover ring-4 shadow-2xl"
                                  style={{ 
                                    boxShadow: `0 25px 50px -12px ${podcastColors.primary}4D`,
                                    ["--tw-ring-color" as string]: podcastColors.secondary
                                  }}
                                />
                              ) : (
                                <div 
                                  className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl flex items-center justify-center text-white text-3xl font-bold ring-4 shadow-2xl"
                                  style={{ 
                                    background: `linear-gradient(to bottom right, ${podcastColors.primary}, ${podcastColors.tertiary})`,
                                    boxShadow: `0 25px 50px -12px ${podcastColors.primary}4D`,
                                    ["--tw-ring-color" as string]: podcastColors.secondary
                                  }}
                                >
                                  {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                            </motion.div>
                          </div>
                          
                          <motion.div 
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.3, delay: 0.2 }}
                            className="text-center mt-6 space-y-1 max-w-md"
                          >
                            <Text variant="h3" className="text-gray-900 dark:text-white">
                              {selectedPodcast.name}
                            </Text>
                          </motion.div>
                          
                          <motion.button
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.3, delay: 0.4 }}
                            onClick={() => setSelectedPodcast(null)}
                            className="mt-6 flex items-center gap-2 px-4 py-2 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                          >
                            <X className="w-4 h-4" />
                            Change selection
                          </motion.button>
                        </motion.div>
                      </>
                    ) : (
                      <motion.div
                        key="podcast-grid"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        {isPodcastsLoadingFinal && (
                          <div className="flex items-center justify-center py-16">
                            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                          </div>
                        )}

                        {!isPodcastsLoadingFinal && displayedPodcasts.length > 0 && (
                          <div className="space-y-4">
                            <div className="max-h-[480px] overflow-y-auto pr-2 custom-scrollbar">
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                {displayedPodcasts.map((podcast: Podcast) => {
                                  return (
                                    <button
                                      key={podcast.id}
                                      onClick={() => handlePodcastSelect(podcast)}
                                      className={cn(
                                        "group relative cursor-pointer transition-colors duration-200 rounded-2xl p-4",
                                        "flex flex-col items-center justify-center min-h-[180px]",
                                        "border",
                                        "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800",
                                        "hover:border-violet-400 dark:hover:border-violet-500/60"
                                      )}
                                    >
                                      {podcast.image_url ? (
                                        <Image
                                          src={podcast.image_url}
                                          alt={podcast.name}
                                          width={64}
                                          height={64}
                                          className="w-16 h-16 shrink-0 rounded-xl object-cover transition-all"
                                        />
                                      ) : (
                                        <div className="w-16 h-16 shrink-0 rounded-xl bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-lg font-semibold transition-colors text-gray-500 dark:text-gray-400">
                                          {podcast.name?.slice(0, 2).toUpperCase()}
                                        </div>
                                      )}
                                      
                                      <Text variant="bodyM" className="font-medium text-center mt-3 line-clamp-2 leading-tight transition-colors text-gray-900 dark:text-white">
                                        {podcast.name || "Unnamed Podcast"}
                                      </Text>
                                      
                                      {(podcast as any).votes_count > 0 && (
                                        <div className="flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-dld-gold1/10 dark:bg-dld-gold2/20">
                                          <span className="text-xs font-medium text-dld-goldInk">
                                            {(podcast as any).votes_count.toLocaleString()} {(podcast as any).votes_count === 1 ? "vote" : "votes"}
                                          </span>
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            
                            {!podcastSearch.trim() && (
                              <div className="flex justify-center items-center gap-3 pt-2">
                                <button
                                  onClick={handleShufflePodcasts}
                                  disabled={isShufflingPodcasts || (!defaultPodcastsData?.data?.podcasts?.length && !podcastsError)}
                                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                  title="Shuffle podcasts"
                                >
                                  {isShufflingPodcasts ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Shuffle className="w-4 h-4" />
                                  )}
                                  Shuffle
                                </button>
                                
                                {hasMorePodcasts && !shuffledPodcasts && (
                                  <button
                                    onClick={loadMorePodcastsAndClearShuffle}
                                    disabled={isLoadingMorePodcasts}
                                    className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                  >
                                    {isLoadingMorePodcasts ? (
                                      <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Loading...
                                      </>
                                    ) : (
                                      "Load more podcasts"
                                    )}
                                  </button>
                                )}
                                
                                {shuffledPodcasts && (
                                  <button
                                    onClick={() => setShuffledPodcasts(null)}
                                    className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                                  >
                                    Show all
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {!isPodcastsLoadingFinal && podcastSearch.trim() && displayedPodcasts.length === 0 && (
                          <div className="text-center py-12">
                            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400">
                              No podcasts found. Try a different search term.
                            </Text>
                          </div>
                        )}

                        {!isPodcastsLoadingFinal && !podcastSearch.trim() && displayedPodcasts.length === 0 && (
                          <div className="text-center py-12">
                            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-2">
                              No podcasts available
                            </Text>
                            <Text variant="bodyS" className="text-gray-400 dark:text-gray-500">
                              Try searching for a podcast by name
                            </Text>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>

                {/* Vote Confirmation - Clean confirmation section */}
                {selectedSpeaker && selectedPodcast && (
                  <section ref={voteConfirmationRef} className="pt-8 border-t border-gray-200 dark:border-gray-800">
                    <div className="max-w-2xl mx-auto space-y-6">
                      {/* Header */}
                      <div className="text-center">
                        <Text variant="h4" className="text-gray-600 dark:text-gray-400">
                          You&apos;re voting for {generateDisplayName(selectedSpeaker)} on {selectedPodcast.name}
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
                            {selectedSpeaker.x_handle && (
                              <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
                                {selectedSpeaker.x_handle}
                              </Text>
                            )}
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
                            <div className="w-[100px] h-[100px] md:w-[120px] md:h-[120px] rounded-xl overflow-hidden group-hover:scale-105 transition-transform">
                              <Image
                                src={selectedPodcast.image_url || "/images/fallback.png"}
                                alt={selectedPodcast.name}
                                width={120}
                                height={120}
                                className="w-full h-full object-cover"
                              />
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
                      {nominationVotesCount > 0 && (
                        <div className="py-4">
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
                        </div>
                      )}

                      {/* Reason Input & Action Buttons */}
                      <div className="max-w-md mx-auto space-y-4">
                        <div>
                          <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium mb-2">
                            Why would this be great? <span className="text-gray-400 font-normal">(optional)</span>
                          </Text>
                          <Textarea
                            placeholder="Share why this conversation should happen..."
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="min-h-[100px] text-base border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 focus:border-gray-400 dark:focus:border-gray-600 focus:ring-0 resize-none rounded-xl"
                          />
                          <div className="flex items-center justify-between mt-2">
                            <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 italic">
                              You can always edit this later!
                            </Text>
                            {reason.length > 0 && (
                              <Text variant="bodyS" className={cn(
                                reason.length > 10 ? "text-gray-900 dark:text-white" : "text-gray-400"
                              )}>
                                {reason.length} characters
                              </Text>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 pt-2">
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
                        </div>
                      </div>
                    </div>
                  </section>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ============================================
            ASK STEP
        ============================================ */}
        <motion.div
          ref={askRef}
          initial={{ opacity: 0.3 }}
          animate={{ opacity: currentStep === "ask" || voteCompleted ? 1 : 0.3 }}
          transition={{ duration: 0.3 }}
          className={cn("mb-8", currentStep !== "ask" && "pointer-events-none")}
        >
          {/* Ask Summary Bar */}
          {askCompleted && currentStep === "rally" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              className="p-4 rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 mb-4 space-y-3 pointer-events-auto"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <CheckCircle className="w-5 h-5 text-green-500" />
                  <Text variant="bodyM" className="text-gray-900 dark:text-white">
                    {mySubmittedTopicIds.size} topic{mySubmittedTopicIds.size !== 1 ? "s" : ""} • {mySubmittedQuestionIds.size} question{mySubmittedQuestionIds.size !== 1 ? "s" : ""} • {myUpvotedTopicIds.size + myUpvotedQuestionIds.size} upvote{myUpvotedTopicIds.size + myUpvotedQuestionIds.size !== 1 ? "s" : ""}
                  </Text>
                </div>
                <button
                  onClick={() => goToStep("ask")}
                  className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
              </div>
            </motion.div>
          )}

          {/* Ask Step Content */}
          <AnimatePresence mode="wait">
            {currentStep === "ask" && voteCompleted && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.4 }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6">
                    {/* Topics Section */}
                    <section className="space-y-4 sm:space-y-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-0.5">
                        <Text variant="h4" className="text-gray-900 dark:text-white">
                          What should be discussed?
                        </Text>
                       
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="flex items-center justify-between sm:justify-center gap-1 w-full sm:w-auto px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-300 shadow-sm hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk transition-colors">
                            {topicSortBy === "most_upvoted" ? "Most Upvoted" : topicSortBy === "trending" ? "Trending" : "Most Recent"}
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-36">
                          <DropdownMenuItem onClick={() => setTopicSortBy("most_upvoted")}>
                            Most Upvoted
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setTopicSortBy("trending")}>
                            Trending
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setTopicSortBy("most_recent")}>
                            Most Recent
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    {/* Suggest Button */}
                    <ButtonAtom
                      variant="secondary"
                      onClick={() => setShowNewTopicDialog(true)}
                      className="w-full"
                    >
                      <Plus className="w-4 h-4" />
                      Suggest a New Topic
                    </ButtonAtom>

                    {/* Topics List */}
                    <div 
                      className="space-y-2 overflow-y-scroll overflow-x-hidden custom-scrollbar"
                      style={{ 
                        height: "500px",
                        scrollbarGutter: "stable",
                        paddingRight: "8px"
                      }}
                    >
                      {isLoadingStatements && statementsData.length === 0 && (
                        <div className="flex justify-center py-8">
                          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                        </div>
                      )}
                      
                      {!isLoadingStatements && statementsData.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                          <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                            <MessageCircle className="w-8 h-8 text-gray-400 dark:text-gray-600" />
                          </div>
                          <Text variant="h5" className="text-gray-900 dark:text-white mb-2">
                            No topics yet
                          </Text>
                          <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 max-w-xs">
                            Be the first to suggest a topic for this dialogue
                          </Text>
                        </div>
                      )}

                      <AnimatePresence mode="popLayout">
                        {statementsData.map((topic, index) => {
                          const isExpanded = expandedTopicId === topic.id;
                          const comments = isExpanded ? expandedTopicComments : [];
                          const creatorName = getCreatorDisplayName(topic.creator);
                          const creatorHandle = topic.creator?.x_handle || "";
                          const creatorImage = topic.creator?.image_url || "";
                          const voters = getVoterDisplayInfo(topic.voters);
                          
                          return (
                            <motion.div
                              key={topic.id}
                              layout="position"
                              initial={{ opacity: 0, y: 20 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -20 }}
                              transition={{ duration: 0.2, delay: index * 0.05, layout: { duration: 0.2, ease: "easeOut" } }}
                              className={cn(
                                "rounded-xl bg-white dark:bg-gray-900 border overflow-hidden transition-all duration-200",
                                isExpanded 
                                  ? "border-dld-gold2/50 shadow-lg shadow-dld-gold2/10" 
                                  : "border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30 hover:shadow-md cursor-pointer"
                              )}
                            >
                              {/* Collapsed View */}
                              <div 
                                className="flex gap-3 p-3"
                                onClick={() => !isExpanded && setExpandedTopicId(topic.id)}
                              >
                                {/* Upvote & Comments Buttons */}
                                <div className="flex gap-1.5 shrink-0 self-start">
                                  {/* Upvote Button */}
                                  <div className="relative group/upvote">
                                    {topic.has_voted && (
                                      <div className="absolute inset-0 bg-gradient-to-b from-dld-gold1 via-dld-gold2 to-dld-gold6 rounded-xl opacity-40 blur-sm" />
                                    )}
                                    <button
                                      onClick={(e) => { e.stopPropagation(); handleUpvote("topic", topic.id); }}
                                      disabled={isVoting}
                                      className={cn(
                                        "relative flex flex-col items-center justify-center min-w-[48px] py-2.5 px-2 rounded-xl transition-all border-2 overflow-hidden",
                                        topic.has_voted
                                          ? "border-dld-gold2 bg-white dark:bg-gray-900 text-dld-goldInk shadow-md shadow-dld-gold1/25"
                                          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
                                      )}
                                    >
                                      <span className="absolute inset-0 -translate-x-full group-hover/upvote:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-dld-gold2/20 to-transparent" />
                                      <ArrowUp className={cn("w-4 h-4 relative z-10 transition-transform group-hover/upvote:-translate-y-0.5", topic.has_voted && "fill-current")} />
                                      <span className="text-xs font-semibold mt-0.5 relative z-10">{topic.votes_count || 0}</span>
                                    </button>
                                  </div>

                                  {/* Comments Button */}
                                  <div className="relative group/comments">
                                    <button
                                      onClick={(e) => { 
                                        e.stopPropagation(); 
                                        if (isExpanded) {
                                          setExpandedTopicId(null);
                                          setActiveCommentInput(null);
                                          setActiveReplyInput(null);
                                        } else {
                                          setExpandedTopicId(topic.id);
                                          handleOpenCommentInput("topic", topic.id);
                                        }
                                      }}
                                      className={cn(
                                        "relative flex flex-col items-center justify-center min-w-[48px] py-2.5 px-2 rounded-xl transition-all border-2 overflow-hidden",
                                        isExpanded
                                          ? "border-dld-gold2 bg-white dark:bg-gray-900 text-dld-goldInk shadow-md shadow-dld-gold1/25"
                                          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
                                      )}
                                    >
                                      <span className="absolute inset-0 -translate-x-full group-hover/comments:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-dld-gold2/20 to-transparent" />
                                      <MessageCircle className="w-4 h-4 relative z-10" />
                                      <span className="text-xs font-semibold mt-0.5 relative z-10">{topic.comments_count || 0}</span>
                                    </button>
                                  </div>
                                </div>

                                {/* Title Only */}
                                <div className="flex-1 min-w-0 flex items-center">
                                  <Text variant="bodyM" className={cn(
                                    "font-semibold text-gray-900 dark:text-white leading-snug",
                                    !isExpanded && "line-clamp-2"
                                  )}>
                                    {topic.title}
                                  </Text>
                                </div>

                                {/* Expand/Collapse indicator */}
                                <div className={cn(
                                  "self-center shrink-0 text-gray-400 transition-transform duration-300",
                                  isExpanded && "rotate-180"
                                )}>
                                  <ChevronDown className="w-5 h-5" />
                                </div>
                              </div>

                              {/* Expanded Content */}
                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.3, ease: "easeInOut" }}
                                    className="overflow-hidden"
                                  >
                                    <div className="px-3 pb-4 pt-0 border-t border-gray-100 dark:border-gray-800">
                                      {/* Description */}
                                      {topic.description && (
                                        <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mt-3 leading-relaxed">
                                          {topic.description}
                                        </Text>
                                      )}

                                      {/* Submitter Info */}
                                      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
                                        <HexagonVoterAvatar
                                          src={creatorImage}
                                          alt={creatorName}
                                          initials={creatorName?.slice(0, 2).toUpperCase() || "??"}
                                          size="sm"
                                        />
                                        <div>
                                          <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white">
                                            {creatorName}
                                          </Text>
                                          <Text variant="bodyXS" className="text-gray-500">
                                            {creatorHandle && `${creatorHandle} • `}{formatTimeAgo(new Date(topic.created_at))}
                                          </Text>
                                        </div>
                                      </div>

                                      {/* Upvoters */}
                                      {voters.length > 0 && (
                                        <div className="flex items-center gap-2 mt-3">
                                          <div className="flex -space-x-2">
                                            {voters.slice(0, 5).map((voter) => (
                                              <Avatar key={voter.id} className="w-6 h-6 border-2 border-white dark:border-gray-900">
                                                <AvatarImage src={voter.image_url} alt={voter.name} />
                                                <AvatarFallback className="text-[8px] bg-gray-200 dark:bg-gray-700">
                                                  {voter.name[0]}
                                                </AvatarFallback>
                                              </Avatar>
                                            ))}
                                          </div>
                                          <Text variant="bodyXS" className="text-gray-500">
                                            {(topic.votes_count || 0) > voters.length ? `+${(topic.votes_count || 0) - voters.length} more upvoted` : "upvoted this"}
                                          </Text>
                                        </div>
                                      )}

                                      {/* Comments Section */}
                                      <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
                                        {comments.length > 0 && (
                                          <>
                                            <Text variant="bodyS" className="font-semibold text-gray-700 dark:text-gray-300">
                                              Why do you want this discussed? ({comments.length})
                                            </Text>
                                            {(() => {
                                              const comment = comments[0];
                                              const commentAuthorName = getCreatorDisplayName(comment.author);
                                              return (
                                                <div key={comment.id} className="space-y-2">
                                                  <div className="flex gap-2">
                                                    <HexagonVoterAvatar
                                                      src={comment.author?.image_url || ""}
                                                      alt={commentAuthorName}
                                                      initials={commentAuthorName?.slice(0, 2).toUpperCase()}
                                                      size="xs"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                      <div className="flex items-center gap-1.5">
                                                        <Text variant="bodyXS" className="font-semibold text-gray-900 dark:text-white">
                                                          {commentAuthorName}
                                                        </Text>
                                                        <Text variant="bodyXS" className="text-gray-400">
                                                          {formatTimeAgo(new Date(comment.created_at))}
                                                        </Text>
                                                      </div>
                                                      <Text variant="bodyS" className="text-gray-700 dark:text-gray-300 mt-0.5">
                                                        {comment.content}
                                                      </Text>
                                                    </div>
                                                  </div>
                                                </div>
                                              );
                                            })()}
                                          </>
                                        )}

                                        {/* Add Comment Input or Button */}
                                        {activeCommentInput?.type === "topic" && activeCommentInput?.id === topic.id ? (
                                          <div className="mt-4">
                                            <div className="flex gap-2">
                                              <HexagonVoterAvatar
                                                src={userInfo?.image_url || ""}
                                                alt={userInfo?.first_name || "You"}
                                                initials={(userInfo?.first_name || "Y").slice(0, 2).toUpperCase()}
                                                size="xs"
                                              />
                                              <div className="flex-1">
                                                <Textarea
                                                  ref={commentInputRef}
                                                  value={commentText}
                                                  onChange={(e) => setCommentText(e.target.value)}
                                                  placeholder="Add a comment..."
                                                  className="min-h-[80px] text-sm resize-none bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 focus:border-dld-gold2 focus:ring-dld-gold2/20"
                                                  onKeyDown={(e) => {
                                                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                                                      handleSubmitComment();
                                                    }
                                                    if (e.key === "Escape") {
                                                      handleCancelComment();
                                                    }
                                                  }}
                                                />
                                                <div className="flex justify-end gap-2 mt-2">
                                                  <button
                                                    onClick={handleCancelComment}
                                                    className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                                                  >
                                                    Cancel
                                                  </button>
                                                  <button
                                                    onClick={handleSubmitComment}
                                                    disabled={!commentText.trim()}
                                                    className="px-3 py-1.5 text-xs bg-dld-gold1 text-black rounded-md hover:bg-dld-gold2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                  >
                                                    Comment
                                                  </button>
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        ) : (
                                          <button
                                            onClick={() => handleOpenCommentInput("topic", topic.id)}
                                            className="flex items-center gap-1.5 mt-4 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors w-full justify-center"
                                          >
                                            <MessageCircle className="w-4 h-4" />
                                            <Text variant="bodyS">Add a comment</Text>
                                          </button>
                                        )}
                                      </div>

                                      {/* Collapse Button */}
                                      <button
                                        onClick={() => setExpandedTopicId(null)}
                                        className="flex items-center justify-center gap-1 mt-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors w-full py-1"
                                      >
                                        <ChevronDown className="w-4 h-4 rotate-180" />
                                        <Text variant="bodyXS">Collapse</Text>
                                      </button>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  </section>

                  {/* Questions Section */}
                  <section className="space-y-4 sm:space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-0.5">
                        <Text variant="h4" className="text-gray-900 dark:text-white">
                          What should the host ask?
                        </Text>
                        
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="flex items-center justify-between sm:justify-center gap-1 w-full sm:w-auto px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-300 shadow-sm hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk transition-colors">
                            {questionSortBy === "most_upvoted" ? "Most Upvoted" : questionSortBy === "trending" ? "Trending" : "Most Recent"}
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-36">
                          <DropdownMenuItem onClick={() => setQuestionSortBy("most_upvoted")}>
                            Most Upvoted
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setQuestionSortBy("trending")}>
                            Trending
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setQuestionSortBy("most_recent")}>
                            Most Recent
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    {/* Ask Button */}
                    <ButtonAtom
                      variant="secondary"
                      onClick={() => setShowNewQuestionDialog(true)}
                      className="w-full"
                    >
                      <Plus className="w-4 h-4" />
                      Ask a New Question
                    </ButtonAtom>

                    {/* Questions List */}
                    <div 
                      className="space-y-2 overflow-y-scroll overflow-x-hidden custom-scrollbar"
                      style={{ 
                        height: "500px",
                        scrollbarGutter: "stable",
                        paddingRight: "8px"
                      }}
                    >
                      {isLoadingQuestions && questionsData.length === 0 && (
                        <div className="flex justify-center py-8">
                          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                        </div>
                      )}
                      
                      {!isLoadingQuestions && questionsData.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                          <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                            <HelpCircle className="w-8 h-8 text-gray-400 dark:text-gray-600" />
                          </div>
                          <Text variant="h5" className="text-gray-900 dark:text-white mb-2">
                            No questions yet
                          </Text>
                          <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 max-w-xs">
                            Be the first to ask a question for this dialogue
                          </Text>
                        </div>
                      )}

                      <AnimatePresence mode="popLayout">
                        {questionsData.map((question, index) => {
                          const isExpanded = expandedQuestionId === question.id;
                          const comments = isExpanded ? expandedQuestionComments : [];
                          const creatorName = getCreatorDisplayName(question.creator);
                          const creatorHandle = question.creator?.x_handle || "";
                          const creatorImage = question.creator?.image_url || "";
                          const voters = getVoterDisplayInfo(question.voters);
                          
                          return (
                            <motion.div
                              key={question.id}
                              layout="position"
                              initial={{ opacity: 0, y: 20 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -20 }}
                              transition={{ duration: 0.2, delay: index * 0.05, layout: { duration: 0.2, ease: "easeOut" } }}
                              className={cn(
                                "rounded-xl bg-white dark:bg-gray-900 border overflow-hidden transition-all duration-200",
                                isExpanded 
                                  ? "border-dld-gold2/50 shadow-lg shadow-dld-gold2/10" 
                                  : "border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30 hover:shadow-md cursor-pointer"
                              )}
                            >
                              {/* Collapsed View */}
                              <div 
                                className="flex gap-3 p-3"
                                onClick={() => !isExpanded && setExpandedQuestionId(question.id)}
                              >
                                {/* Upvote & Comments Buttons */}
                                <div className="flex gap-1.5 shrink-0 self-start">
                                  {/* Upvote Button */}
                                  <div className="relative group/upvote">
                                    {question.has_voted && (
                                      <div className="absolute inset-0 bg-gradient-to-b from-dld-gold1 via-dld-gold2 to-dld-gold6 rounded-xl opacity-40 blur-sm" />
                                    )}
                                    <button
                                      onClick={(e) => { e.stopPropagation(); handleUpvote("question", question.id); }}
                                      disabled={isVoting}
                                      className={cn(
                                        "relative flex flex-col items-center justify-center min-w-[48px] py-2.5 px-2 rounded-xl transition-all border-2 overflow-hidden",
                                        question.has_voted
                                          ? "border-dld-gold2 bg-white dark:bg-gray-900 text-dld-goldInk shadow-md shadow-dld-gold1/25"
                                          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
                                      )}
                                    >
                                      <span className="absolute inset-0 -translate-x-full group-hover/upvote:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-dld-gold2/20 to-transparent" />
                                      <ArrowUp className={cn("w-4 h-4 relative z-10 transition-transform group-hover/upvote:-translate-y-0.5", question.has_voted && "fill-current")} />
                                      <span className="text-xs font-semibold mt-0.5 relative z-10">{question.votes_count || 0}</span>
                                    </button>
                                  </div>

                                  {/* Comments Button */}
                                  <div className="relative group/comments">
                                    <button
                                      onClick={(e) => { 
                                        e.stopPropagation(); 
                                        if (isExpanded) {
                                          setExpandedQuestionId(null);
                                          setActiveCommentInput(null);
                                          setActiveReplyInput(null);
                                        } else {
                                          setExpandedQuestionId(question.id);
                                          handleOpenCommentInput("question", question.id);
                                        }
                                      }}
                                      className={cn(
                                        "relative flex flex-col items-center justify-center min-w-[48px] py-2.5 px-2 rounded-xl transition-all border-2 overflow-hidden",
                                        isExpanded
                                          ? "border-dld-gold2 bg-white dark:bg-gray-900 text-dld-goldInk shadow-md shadow-dld-gold1/25"
                                          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
                                      )}
                                    >
                                      <span className="absolute inset-0 -translate-x-full group-hover/comments:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-dld-gold2/20 to-transparent" />
                                      <MessageCircle className="w-4 h-4 relative z-10" />
                                      <span className="text-xs font-semibold mt-0.5 relative z-10">{question.comments_count || 0}</span>
                                    </button>
                                  </div>
                                </div>

                                {/* Question Only */}
                                <div className="flex-1 min-w-0 flex items-center">
                                  <Text variant="bodyM" className={cn(
                                    "font-semibold text-gray-900 dark:text-white leading-snug",
                                    !isExpanded && "line-clamp-2"
                                  )}>
                                    {question.title}
                                  </Text>
                                </div>

                                {/* Expand/Collapse indicator */}
                                <div className={cn(
                                  "self-center shrink-0 text-gray-400 transition-transform duration-300",
                                  isExpanded && "rotate-180"
                                )}>
                                  <ChevronDown className="w-5 h-5" />
                                </div>
                              </div>

                              {/* Expanded Content */}
                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.3, ease: "easeInOut" }}
                                    className="overflow-hidden"
                                  >
                                    <div className="px-3 pb-4 pt-0 border-t border-gray-100 dark:border-gray-800">
                                      {/* Submitter Info */}
                                      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
                                        <HexagonVoterAvatar
                                          src={creatorImage}
                                          alt={creatorName}
                                          initials={creatorName?.slice(0, 2).toUpperCase() || "??"}
                                          size="sm"
                                        />
                                        <div>
                                          <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white">
                                            {creatorName}
                                          </Text>
                                          <Text variant="bodyXS" className="text-gray-500">
                                            {creatorHandle && `${creatorHandle} • `}{formatTimeAgo(new Date(question.created_at))}
                                          </Text>
                                        </div>
                                      </div>

                                      {/* Upvoters */}
                                      {voters.length > 0 && (
                                        <div className="flex items-center gap-2 mt-3">
                                          <div className="flex -space-x-2">
                                            {voters.slice(0, 5).map((voter) => (
                                              <Avatar key={voter.id} className="w-6 h-6 border-2 border-white dark:border-gray-900">
                                                <AvatarImage src={voter.image_url} alt={voter.name} />
                                                <AvatarFallback className="text-[8px] bg-gray-200 dark:bg-gray-700">
                                                  {voter.name[0]}
                                                </AvatarFallback>
                                              </Avatar>
                                            ))}
                                          </div>
                                          <Text variant="bodyXS" className="text-gray-500">
                                            {(question.votes_count || 0) > voters.length ? `+${(question.votes_count || 0) - voters.length} more upvoted` : "upvoted this"}
                                          </Text>
                                        </div>
                                      )}

                                      {/* Comments Section */}
                                      <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
                                        {comments.length > 0 && (
                                          <>
                                            <Text variant="bodyS" className="font-semibold text-gray-700 dark:text-gray-300">
                                              Why do you want this asked? ({comments.length})
                                            </Text>
                                            {(() => {
                                              const comment = comments[0];
                                              const commentAuthorName = getCreatorDisplayName(comment.author);
                                              return (
                                                <div key={comment.id} className="space-y-2">
                                                  <div className="flex gap-2">
                                                    <HexagonVoterAvatar
                                                      src={comment.author?.image_url || ""}
                                                      alt={commentAuthorName}
                                                      initials={commentAuthorName?.slice(0, 2).toUpperCase()}
                                                      size="xs"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                      <div className="flex items-center gap-1.5">
                                                        <Text variant="bodyXS" className="font-semibold text-gray-900 dark:text-white">
                                                          {commentAuthorName}
                                                        </Text>
                                                        <Text variant="bodyXS" className="text-gray-400">
                                                          {formatTimeAgo(new Date(comment.created_at))}
                                                        </Text>
                                                      </div>
                                                      <Text variant="bodyS" className="text-gray-700 dark:text-gray-300 mt-0.5">
                                                        {comment.content}
                                                      </Text>
                                                    </div>
                                                  </div>
                                                </div>
                                              );
                                            })()}
                                          </>
                                        )}

                                        {/* Add Comment Input or Button */}
                                        {activeCommentInput?.type === "question" && activeCommentInput?.id === question.id ? (
                                          <div className="mt-4">
                                            <div className="flex gap-2">
                                              <HexagonVoterAvatar
                                                src={userInfo?.image_url || ""}
                                                alt={userInfo?.first_name || "You"}
                                                initials={(userInfo?.first_name || "Y").slice(0, 2).toUpperCase()}
                                                size="xs"
                                              />
                                              <div className="flex-1">
                                                <Textarea
                                                  ref={commentInputRef}
                                                  value={commentText}
                                                  onChange={(e) => setCommentText(e.target.value)}
                                                  placeholder="Add a comment..."
                                                  className="min-h-[80px] text-sm resize-none bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 focus:border-dld-gold2 focus:ring-dld-gold2/20"
                                                  onKeyDown={(e) => {
                                                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                                                      handleSubmitComment();
                                                    }
                                                    if (e.key === "Escape") {
                                                      handleCancelComment();
                                                    }
                                                  }}
                                                />
                                                <div className="flex justify-end gap-2 mt-2">
                                                  <button
                                                    onClick={handleCancelComment}
                                                    className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                                                  >
                                                    Cancel
                                                  </button>
                                                  <button
                                                    onClick={handleSubmitComment}
                                                    disabled={!commentText.trim()}
                                                    className="px-3 py-1.5 text-xs bg-dld-gold1 text-black rounded-md hover:bg-dld-gold2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                  >
                                                    Comment
                                                  </button>
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        ) : (
                                          <button
                                            onClick={() => handleOpenCommentInput("question", question.id)}
                                            className="flex items-center gap-1.5 mt-4 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors w-full justify-center"
                                          >
                                            <MessageCircle className="w-4 h-4" />
                                            <Text variant="bodyS">Add a comment</Text>
                                          </button>
                                        )}
                                      </div>

                                      {/* Collapse Button */}
                                      <button
                                        onClick={() => setExpandedQuestionId(null)}
                                        className="flex items-center justify-center gap-1 mt-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors w-full py-1"
                                      >
                                        <ChevronDown className="w-4 h-4 rotate-180" />
                                        <Text variant="bodyXS">Collapse</Text>
                                      </button>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  </section>
                </div>

                {/* Contribution Summary Card */}
                <ContributionSummaryCard
                  topicsWithVotes={upvotedTopicsCount}
                  questionsWithVotes={upvotedQuestionsCount}
                  submittedTopics={submittedTopics}
                  submittedQuestions={submittedQuestions}
                  upvotedTopics={upvotedTopics}
                  upvotedQuestions={upvotedQuestions}
                  submittedTopicIds={mySubmittedTopicIds}
                  submittedQuestionIds={mySubmittedQuestionIds}
                />

                {/* Continue Button */}
                <div className="mt-6 flex justify-center">
                  <ButtonAtom
                    variant="primary"
                    size="lg"
                    onClick={handleContinueToRally}
                    className="min-w-[200px]"
                  >
                    Continue to Rally
                  </ButtonAtom>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ============================================
            RALLY STEP
        ============================================ */}
        <motion.div
          ref={rallyRef}
          initial={{ opacity: 0.3 }}
          animate={{ opacity: currentStep === "rally" || askCompleted ? 1 : 0.3 }}
          transition={{ duration: 0.3 }}
          className={cn("mb-8", currentStep !== "rally" && "pointer-events-none")}
        >
          <AnimatePresence mode="wait">
            {currentStep === "rally" && askCompleted && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.4 }}
                className="space-y-6"
              >
                {/* Interactive Message Preview with Tone Selector */}
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-5 h-5 text-dld-goldInk" />
                    <Text variant="h5" className="font-bold text-gray-900 dark:text-white">
                      Your share message
                    </Text>
                    <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 hidden sm:inline">
                      (click items to customize)
                    </Text>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Copy Link - Leftmost */}
                    <button
                      onClick={handleCopyLink}
                      className={cn(
                        "flex items-center justify-center w-9 h-9 rounded-lg transition-colors",
                        copiedLink
                          ? "bg-green-500 text-white"
                          : "bg-gray-900 dark:bg-gray-800 text-white hover:bg-gray-800 dark:hover:bg-gray-700"
                      )}
                      title={copiedLink ? "Copied!" : "Copy link"}
                    >
                      {copiedLink ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    
                    {/* Native Share */}
                    {canNativeShare && (
                      <button
                        onClick={handleNativeShare}
                        className="flex items-center justify-center w-9 h-9 rounded-lg bg-gray-900 dark:bg-gray-800 text-white hover:bg-gray-800 dark:hover:bg-gray-700 transition-colors"
                        title="Share"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    )}
                    
                    {/* Instagram Share */}
                    <button
                      onClick={() => {
                        // Instagram doesn't have a direct share URL, so we copy the link
                        navigator.clipboard.writeText(`${shareMessage} ${getShareUrl()}`).then(() => {
                          toast({
                            title: "Link copied!",
                            description: "Paste it in your Instagram story or post",
                          });
                        });
                      }}
                      className="flex items-center justify-center w-9 h-9 rounded-lg bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white hover:opacity-90 transition-opacity"
                      title="Copy link for Instagram"
                    >
                      <Icon variant="instagram" className="w-4 h-4 text-white" />
                    </button>
                    
                    {/* WhatsApp Share */}
                    <button
                      onClick={() => {
                        const text = encodeURIComponent(`${shareMessage} ${getShareUrl()}`);
                        window.open(`https://wa.me/?text=${text}`, "_blank", "width=550,height=420");
                      }}
                      className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#25D366] text-white hover:bg-[#128C7E] transition-colors"
                      title="Share to WhatsApp"
                    >
                      <Icon variant="whatsapp" className="w-4 h-4 text-white" />
                    </button>
                    
                    {/* Facebook Share */}
                    <button
                      onClick={() => {
                        const encodedUrl = encodeURIComponent(getShareUrl());
                        window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`, "_blank", "width=550,height=420");
                      }}
                      className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#1877F2] text-white hover:bg-[#0D65D9] transition-colors"
                      title="Share to Facebook"
                    >
                      <Icon variant="facebook" className="w-4 h-4 text-white" />
                    </button>
                    
                    {/* X/Twitter Share */}
                    <ButtonAtom
                      variant="primary"
                      size="sm"
                      onClick={handleShareToX}
                      className="flex items-center gap-2"
                    >
                      <Icon variant="x" className="w-4 h-4 text-white" />
                      <span className="hidden sm:inline">Share to X</span>
                      <span className="sm:hidden">Share</span>
                    </ButtonAtom>
                  </div>
                </div>

                {/* Message Preview Card with Customize Dropdown */}
                <div className="relative flex flex-col lg:flex-row gap-6">
                  {/* Left Side - Customize Dropdown */}
                  <div className="w-full lg:w-64 lg:flex-shrink-0">
                    {/* Customize Dropdown Toggle */}
                    <div className="relative">
                    <button
                      onClick={() => setIsCustomizeOpen(!isCustomizeOpen)}
                      className={cn(
                        "w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 transition-all relative overflow-hidden",
                        "bg-white dark:bg-gray-900",
                        isCustomizeOpen
                          ? "border-dld-gold2 shadow-lg shadow-dld-gold2/20"
                          : "border-gray-200 dark:border-gray-700 hover:border-dld-gold2/50"
                      )}
                    >
                      {/* Gradient glow effect */}
                      {isCustomizeOpen && (
                        <div className="absolute inset-0 bg-gradient-to-r from-dld-gold1/10 via-dld-gold2/20 to-dld-gold3/10 dark:from-dld-gold1/5 dark:via-dld-gold2/10 dark:to-dld-gold3/5 animate-pulse" />
                      )}
                      
                      <div className="flex items-center gap-2 relative z-10">
                        <Pencil className="w-4 h-4 text-dld-goldInk" />
                        <Text variant="bodyM" className="font-semibold text-gray-900 dark:text-white">
                          Customize
                        </Text>
                      </div>
                      
                      <div className="relative z-10">
                        {isCustomizeOpen ? (
                          <ChevronUp className="w-5 h-5 text-dld-goldInk" />
                        ) : (
                          <ChevronDown className="w-5 h-5 text-gray-400 dark:text-gray-500" />
                        )}
                      </div>
                    </button>
                  </div>

                  {/* Collapsible Customize Content */}
                  <AnimatePresence>
                    {isCustomizeOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3, ease: "easeInOut" }}
                        className="overflow-hidden"
                      >
                        <div className="p-5 rounded-xl bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 space-y-5 relative">
                          {/* Subtle gradient glow background */}
                          <div className="absolute inset-0 bg-gradient-to-br from-dld-gold1/5 via-dld-gold2/10 to-dld-gold3/5 dark:from-dld-gold1/3 dark:via-dld-gold2/5 dark:to-dld-gold3/3 rounded-xl pointer-events-none" />
                          
                          <div className="relative z-10 space-y-5">
                            {/* Tone Selector */}
                            <div>
                              <div className="mb-3">
                                <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium">
                                  Choose tone:
                                </Text>
                              </div>
                              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
                                {TONES.map((tone) => (
                                  <button
                                    key={tone.id}
                                    onClick={() => handleSetTone(tone.id)}
                                    className={cn(
                                      "w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border-2 transition-all",
                                      selectedTone === tone.id
                                        ? "border-dld-gold2 bg-gradient-to-br from-dld-gold1/15 to-dld-gold6/15 dark:from-dld-gold1/25 dark:to-dld-gold6/25 shadow-sm"
                                        : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-600"
                                    )}
                                  >
                                    <span className="text-lg">{tone.emoji}</span>
                                    <div className="text-left flex-1 min-w-0">
                                      <Text variant="bodyS" className={cn(
                                        "font-medium block truncate",
                                        selectedTone === tone.id ? "text-gray-900 dark:text-white" : "text-gray-600 dark:text-gray-400"
                                      )}>
                                        {tone.label}
                                      </Text>
                                    </div>
                                    {selectedTone === tone.id && (
                                      <Check className="w-4 h-4 text-dld-goldInk flex-shrink-0" />
                                    )}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Topics Selection */}
                            {rallyAllTopics.length > 0 && (
                              <div>
                                <div className="flex items-center gap-2 mb-2">
                                  <MessageCircle className="w-3.5 h-3.5 text-amber-500" />
                                  <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium">
                                    Include topics:
                                  </Text>
                                </div>
                                <div className="flex flex-wrap gap-2 lg:flex-col lg:space-y-0">
                                  {rallyAllTopics.map((topic) => {
                                    const isSelected = rallySelectedTopicIds.has(topic.id);
                                    return (
                                      <button
                                        key={topic.id}
                                        onClick={() => toggleRallyTopic(topic.id)}
                                        className={cn(
                                          "flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all text-left",
                                          "lg:w-full",
                                          isSelected
                                            ? "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                                            : "bg-gray-50 dark:bg-gray-800/50 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                                        )}
                                      >
                                        <span className={cn(
                                          "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors",
                                          isSelected 
                                            ? "border-amber-500 bg-amber-500" 
                                            : "border-gray-300 dark:border-gray-600"
                                        )}>
                                          {isSelected && <Check className="w-3 h-3 text-white" />}
                                        </span>
                                        <span className={cn("break-words", !isSelected && "line-through opacity-60")}>
                                          {topic.title}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Questions Selection */}
                            {rallyAllQuestions.length > 0 && (
                              <div>
                                <div className="flex items-center gap-2 mb-2">
                                  <HelpCircle className="w-3.5 h-3.5 text-blue-500" />
                                  <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium">
                                    Include questions:
                                  </Text>
                                </div>
                                <div className="flex flex-wrap gap-2 lg:flex-col lg:space-y-0">
                                  {rallyAllQuestions.map((question) => {
                                    const isSelected = rallySelectedQuestionIds.has(question.id);
                                    return (
                                      <button
                                        key={question.id}
                                        onClick={() => toggleRallyQuestion(question.id)}
                                        className={cn(
                                          "flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all text-left",
                                          "lg:w-full",
                                          isSelected
                                            ? "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                                            : "bg-gray-50 dark:bg-gray-800/50 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                                        )}
                                      >
                                        <span className={cn(
                                          "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors",
                                          isSelected 
                                            ? "border-blue-500 bg-blue-500" 
                                            : "border-gray-300 dark:border-gray-600"
                                        )}>
                                          {isSelected && <Check className="w-3 h-3 text-white" />}
                                        </span>
                                        <span className={cn("break-words", !isSelected && "line-through opacity-60")}>
                                          {question.question}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Why It Matters Toggle */}
                            <div>
                              <div className="flex items-center gap-2 mb-2">
                                <Heart className="w-3.5 h-3.5 text-rose-500" />
                                <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium">
                                  Your comment:
                                </Text>
                              </div>
                              
                              {isEditingWhy ? (
                                <div className="space-y-2">
                                  <Textarea
                                    value={whyItMattersText}
                                    onChange={(e) => {
                                      setWhyItMattersText(e.target.value);
                                      setCustomShareMessage(null);
                                    }}
                                    placeholder={defaultWhyText}
                                    className="w-full p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-dld-gold2/50 focus:border-dld-gold2"
                                    rows={3}
                                    autoFocus
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      onClick={() => {
                                        setIsEditingWhy(false);
                                        setWhyItMattersText("");
                                      }}
                                      className="px-2.5 py-1 rounded-md text-xs text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      onClick={() => {
                                        setIsEditingWhy(false);
                                        setShowWhyItMatters(true);
                                      }}
                                      className="px-2.5 py-1 rounded-md text-xs bg-dld-gold2 text-gray-900 font-medium hover:bg-dld-gold1 transition-colors"
                                    >
                                      Save
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  onClick={() => {
                                    if (showWhyItMatters) {
                                      setShowWhyItMatters(false);
                                      setCustomShareMessage(null);
                                    } else {
                                      setIsEditingWhy(true);
                                    }
                                  }}
                                  className={cn(
                                    "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all text-left",
                                    showWhyItMatters
                                      ? "bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                                      : "bg-gray-50 dark:bg-gray-800/50 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                                  )}
                                >
                                  <span className={cn(
                                    "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors",
                                    showWhyItMatters 
                                      ? "border-rose-500 bg-rose-500" 
                                      : "border-gray-300 dark:border-gray-600"
                                  )}>
                                    {showWhyItMatters && <Check className="w-3 h-3 text-white" />}
                                  </span>
                                  <span className={cn("text-left break-words", !showWhyItMatters && "opacity-60")}>
                                    {whyItMattersText || defaultWhyText}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  </div>

                  {/* Message Preview Card - WYSIWYG Editable */}
                  <div className="flex-1">
                    <div className="p-6 rounded-2xl bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 shadow-lg">
                      {/* Custom edits indicator & reset button */}
                      {hasCustomEdits && (
                        <div className="flex items-center justify-between mb-3 pb-3 border-b border-gray-200 dark:border-gray-700">
                          <Text variant="bodyXS" className="text-amber-600 dark:text-amber-400">
                            ✏️ You&apos;ve customized your message
                          </Text>
                          <button
                            onClick={resetToGenerated}
                            className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 underline"
                          >
                            Undo
                          </button>
                        </div>
                      )}
                      
                      {/* Editable share message text */}
                      <Textarea
                        value={shareMessage}
                        onChange={(e) => {
                          handleMessageEdit(e.target.value);
                        }}
                        className="w-full bg-transparent text-gray-900 dark:text-white text-[15px] leading-relaxed resize-none border-none outline-none focus:ring-0 p-0 min-h-[350px]"
                        placeholder="Edit your share message..."
                      />
                      
                      {/* Podcast image preview at the end */}
                      {selectedPodcast?.image_url && (
                        <div className="">
                          <div className="flex items-center justify-center agap-3">
                            <Image
                              src={selectedPodcast.image_url}
                              alt={selectedPodcast.name}
                              width={64}
                              height={64}
                              className="w-40 h-40 rounded-lg object-cover ring-2 ring-gray-200 dark:ring-gray-700"
                            />
                            
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Share Section Heading */}
                <div className="mt-6">
                  <Text variant="h5" className="font-bold text-gray-900 dark:text-white mb-1">
                    {currentHeadline.header}
                  </Text>
                  <Text variant="bodyM" className="text-gray-600 dark:text-gray-400">
                    {currentHeadline.subheader}
                  </Text>
                </div>


                {/* Live Activity Feed */}
                <div className="relative p-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 overflow-hidden">
                  <div className="absolute top-0 right-0 w-48 h-48 bg-dld-gold2/10 dark:bg-dld-gold2/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
                  
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 font-medium">
                      Recent shares
                    </Text>
                  </div>

                  <div className="relative h-[220px] overflow-hidden">
                    <motion.div
                      className="space-y-2.5"
                      animate={{
                        y: [0, -((MOCK_LIVE_ACTIVITY.length * 56))],
                      }}
                      transition={{
                        y: {
                          duration: 12,
                          repeat: Infinity,
                          ease: "linear",
                        },
                      }}
                    >
                      {[...MOCK_LIVE_ACTIVITY, ...MOCK_LIVE_ACTIVITY].map((item, index) => (
                        <div
                          key={`${item.id}-${index}`}
                          className="p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-700/50"
                        >
                          <div className="flex items-center gap-2.5">
                            <HexagonVoterAvatar
                              src={item.userAvatar}
                              alt={item.userName}
                              initials={item.userName.slice(0, 2).toUpperCase()}
                              size="xs"
                            />
                            
                            <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                              <Text variant="bodyS" className="text-gray-900 dark:text-white font-medium">
                                {item.userName}
                              </Text>
                              <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400 shrink-0">
                                shared
                              </Text>
                              <div className="flex items-center gap-1 shrink-0">
                                <Avatar className="w-4 h-4 ring-1 ring-gray-200 dark:ring-gray-700">
                                  <AvatarImage src={item.speakerImage} alt={item.speakerName} />
                                  <AvatarFallback className="text-[8px] bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400">
                                    {item.speakerName.slice(0, 1)}
                                  </AvatarFallback>
                                </Avatar>
                                <Text variant="bodyXS" className="text-dld-goldInk font-medium">
                                  {item.speakerName}
                                </Text>
                              </div>
                              <BlinkerArrow size="sm" duration={4000} className="shrink-0 scale-75" />
                              <div className="flex items-center gap-1 shrink-0">
                                {item.podcastImage ? (
                                  <Image
                                    src={item.podcastImage}
                                    alt={item.podcastName}
                                    width={16}
                                    height={16}
                                    className="w-4 h-4 rounded object-cover ring-1 ring-gray-200 dark:ring-gray-700"
                                  />
                                ) : (
                                  <div className="w-4 h-4 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-[8px] text-gray-600 dark:text-gray-400">
                                    {item.podcastName.slice(0, 1)}
                                  </div>
                                )}
                                <Text variant="bodyXS" className="text-gray-600 dark:text-gray-300">
                                  {item.podcastName}
                                </Text>
                              </div>
                            </div>

                            <Text variant="bodyXS" className="text-gray-400 dark:text-gray-500 shrink-0">
                              {item.timeAgo}
                            </Text>
                          </div>
                        </div>
                      ))}
                    </motion.div>
                    
                    <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-white dark:from-gray-900 to-transparent z-10 pointer-events-none" />
                  </div>
                </div>

                {/* Success State */}
                <AnimatePresence>
                  {rallyCompleted && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="p-5 rounded-2xl bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 border border-green-200 dark:border-green-700/50"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-full bg-green-500 flex items-center justify-center shrink-0">
                          <Check className="w-6 h-6 text-white" />
                        </div>
                        <div>
                          <Text variant="h5" className="text-green-800 dark:text-green-300">
                            You&apos;re rallying supporters! 🎉
                          </Text>
                          <Text variant="bodyS" className="text-green-700 dark:text-green-400 mt-1">
                            Keep sharing to increase the chances of this dialogue happening
                          </Text>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Done Button */}
                <div className="flex justify-center pt-4">
                  <ButtonAtom
                    variant="primary"
                    size="lg"
                    onClick={() => router.push("/podcasts")}
                    className="min-w-[200px]"
                  >
                    Done
                  </ButtonAtom>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* ============================================
          DIALOGS
      ============================================ */}

      {/* New Topic Dialog */}
      <Dialog open={showNewTopicDialog} onOpenChange={setShowNewTopicDialog}>
        <DialogContent className="sm:max-w-[480px] bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800">
          <DialogHeader>
            <DialogTitle className="text-gray-900 dark:text-white">
              Suggest a Topic
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Topic Title *
              </Text>
              <Input
                placeholder="e.g., AI Safety & Alignment Challenges"
                value={newTopicTitle}
                onChange={(e) => setNewTopicTitle(e.target.value)}
                className="bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700"
              />
            </div>
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Description (optional)
              </Text>
              <Textarea
                placeholder="What makes this topic worth discussing?"
                value={newTopicDescription}
                onChange={(e) => setNewTopicDescription(e.target.value)}
                className="min-h-[80px] bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <ButtonAtom
                variant="secondary"
                onClick={() => setShowNewTopicDialog(false)}
                className="flex-1"
              >
                Cancel
              </ButtonAtom>
              <ButtonAtom
                variant="primary"
                onClick={handleSubmitNewTopic}
                disabled={!newTopicTitle.trim() || isSubmittingTopic}
                className="flex-1"
              >
                {isSubmittingTopic ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit Topic"
                )}
              </ButtonAtom>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* New Question Dialog */}
      <Dialog open={showNewQuestionDialog} onOpenChange={(open) => {
        setShowNewQuestionDialog(open);
        if (!open) setShowQuestionMarkHint(false);
      }}>
        <DialogContent className="sm:max-w-[480px] bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800">
          <DialogHeader>
            <DialogTitle className="text-gray-900 dark:text-white">
              Ask a Question
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Your Question *
              </Text>
              <Textarea
                placeholder="What question would you like answered?"
                value={newQuestionText}
                onChange={(e) => {
                  setNewQuestionText(e.target.value);
                  // Clear the hint if they add a question mark
                  if (e.target.value.trim().endsWith("?")) {
                    setShowQuestionMarkHint(false);
                  }
                }}
                className="min-h-[100px] bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700"
              />
              <AnimatePresence>
                {showQuestionMarkHint && !newQuestionText.trim().endsWith("?") && (
                  <motion.div
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    transition={{ duration: 0.2 }}
                  >
                    <Text variant="bodyXS" className="text-amber-600 dark:text-amber-400 mt-1.5 flex items-center gap-1">
                      💡 Questions should end with a question mark (?)
                    </Text>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="flex gap-3 pt-2">
              <ButtonAtom
                variant="secondary"
                onClick={() => setShowNewQuestionDialog(false)}
                className="flex-1"
              >
                Cancel
              </ButtonAtom>
              <ButtonAtom
                variant="primary"
                onClick={handleSubmitNewQuestion}
                disabled={!newQuestionText.trim() || isSubmittingQuestion}
                className="flex-1"
              >
                {isSubmittingQuestion ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit Question"
                )}
              </ButtonAtom>
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
      />
    </div>
  );
}
