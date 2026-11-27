"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import Image from "next/image";
import { ArrowUpRight, ChevronRight, Loader2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { updateUserInfo } from "@/utils/userStorage";
import { uploadAvatar as uploadAvatarFile } from "@/lib/storage/avatarUpload";
import { updateOwnProfile } from "../profile/actions";
import { useAuthState } from "@/hooks/useAuthState";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { KOL_FAVORITES_UPDATED_EVENT, PODCAST_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import { useToast } from "@/components/ui/use-toast";
import { cn, generateDisplayName } from "@/utils/utils";
import { KOL } from "@/interfaces/kol";
import { Podcast } from "@/interfaces/podcast";
import { Profile } from "@/interfaces/petition";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { OnboardingSwipe } from "./OnboardingSwipe";
import { loadOnboardingPodcasts, loadOnboardingSpeakers, loadPodcastTotals, loadSpeakersFromShows, type OnboardingPage } from "./actions";
import { bookCallHref } from "./podcaster";
import { TEAM_MEMBER } from "@/lib/podcasters/data";
import { setPodcastFavorite, setSpeakerFavorite } from "../favorites/actions";
import { ShowArtwork, SHOW_TILE_ON_DARK } from "../primitives/avatars";
import { useFavoritePodcasts, useFavoriteSpeakers } from "../favorites/hooks";
import { PodcastSearch, type PodcastSearchRef } from "../search/PodcastSearch";
import { SpeakerSearch, type SpeakerSearchRef } from "../search/SpeakerSearch";
import type { FlowPurpose, OnboardingMethod } from "./trigger";
import { fewerPicksLine, pickCountLine, picksNeeded, PODCAST_PICKS, type PickSupply } from "./picks";
import { FAVORITES_PICKER, NAME_STEP, PODCAST_STEP, PODCASTER_STEP, SPEAKER_STEP } from "./copy";
import { cleanStartName, startGreeting } from "./start";
import { useRead } from "../islands/useJson";
import { Ambient, EASE_OUT, FloatingAvatars, GlassInput, PrimaryButton, QuietButton, Reveal, StepHeading, StepProgress, WelcomeHero } from "./ui";
import { FrameHeader, StepBody, StepFooter } from "./StepFrame";
import {
  CategoryChips,
  GridEnd,
  PicksTray,
  PodcastTile,
  PodcastTileSkeleton,
  SpeakerTile,
  SpeakerTileSkeleton,
  type TrayPick,
} from "./tiles";

// ─── Types ────────────────────────────────────────────────────────────────────

interface OnboardingFlowProps {
  /** How they signed up, when a sign-up opened it (X / Google may skip the name step). */
  method: OnboardingMethod | null;
  /** Where to open: the welcome (a sign-up) or a picker (the sidebar's "Add favorites"). */
  initialStep: StepId;
  /**
   * `favorites`: just the podcast and speaker pickers, then Done (the sidebar's "+", nominate's Favorites tab,
   * the live panel's "Pick favorites"): no minimum, no step numbers, no vote deck. Default: the whole onboarding.
   */
  purpose?: FlowPurpose;
  /** Closed or finished; the launcher unmounts it. */
  onDone: () => void;
  /** Fills the first-name field (`/start?name=`); the fan still confirms it. */
  initialFirstName?: string;
  className?: string;
}

// Numbered renders are legacy positions: 2 = podcasts, 3 = speakers, 4 = name.
// Ordering is by explicit goToStep() calls, not the numeric value — the flow now
// runs welcome(0) → name(4) → podcasts(2) → speakers(3) → aha, and "aha" is the
// terminal payoff that replaced the old confetti "all set" step.
export type StepId = 0 | 1 | 2 | 3 | 4 | "aha" | "P1" | "P2";

// ─── Step motion ─────────────────────────────────────────────────────────────

// Forward slides in from the right, back from the left; the step it opens on only fades in.
const stepVariants = {
  enter: (dx: number) => ({ opacity: 0, x: dx * 24 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.28, ease: EASE_OUT } },
  exit: (dx: number) => ({ opacity: 0, x: dx * -16, transition: { duration: 0.16, ease: EASE_OUT } }),
};

const GRID_SKELETONS = 10;
/** Skeleton tiles holding the next page's place at the bottom of the grid while it loads. */
const MORE_SKELETONS = 6;

// ─── Main Component ──────────────────────────────────────────────────────────

const PAGE_SIZE = 24;
const NO_SHOW_SPEAKERS: KOL[] = [];

/** The grids' page reads: the action's envelope, null when it failed (the hook logs it). */
const podcastPages = (page: number, limit: number) => loadOnboardingPodcasts({ page, limit }).then((r) => (r.success ? r.data : null));
const speakerPages = (page: number, limit: number) => loadOnboardingSpeakers({ page, limit }).then((r) => (r.success ? r.data : null));
const podcastKey = (p: Podcast) => p.id;
const speakerKey = (k: KOL) => k.x_handle;

/**
 * One grid's rows, most votes first: page 1 on mount, then the next each time the fan scrolls near the
 * bottom (`GridEnd`). The ranking and paging happen on the server (`./actions`); rows already shown
 * are skipped if the ranking moved between pages.
 */
function useRankedPages<T>(
  load: (page: number, limit: number) => Promise<OnboardingPage<T> | null>,
  what: string,
  key: (row: T) => unknown,
) {
  const [rows, setRows] = useState<T[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const append = useCallback((next: OnboardingPage<T>, nextPage: number) => {
    setRows((prev) => {
      const seen = new Set(prev.map(key));
      return [...prev, ...next.rows.filter((row) => !seen.has(key(row)))];
    });
    setHasMore(next.hasMore);
    setPage(nextPage);
  }, [key]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const first = await load(1, PAGE_SIZE);
        if (!live) return;
        if (first) append(first, 1);
        else console.error(`Error loading ${what}`);
      } catch (error) {
        console.error(`Error loading ${what}:`, error);
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [load, what, append]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await load(page + 1, PAGE_SIZE);
      if (next) append(next, page + 1);
      else console.error(`Error loading more ${what}`);
    } catch (error) {
      console.error(`Error loading more ${what}:`, error);
    } finally {
      setLoadingMore(false);
    }
  }, [load, what, append, page, loadingMore]);

  return { rows, loading, loadingMore, hasMore, loadMore };
}

/**
 * Onboarding on the App Router: production's `components/auth/OnboardingFlow`, copied and
 * converted (app-router-migration.md §2c). Same steps, markup and captures; what
 * changed is who decides it shows. The Pages flow watches `?auth=` through
 * `next/router`; here `OnboardingLauncher` mounts it with the sign-up `method`
 * (./trigger) and it is open for as long as it is mounted. Finishing or closing
 * leaves the fan on the page it opened over. The podcast / speaker grids (speakers
 * nominated on the picked shows first) and the closing swipe deck (`./OnboardingSwipe`)
 * read through Server Actions (`./actions`), the favourites through `../favorites`, and
 * its search fields are `../search`: no SWR, no TanStack. Its words live in `./copy`,
 * shared with `/start`. Opened for `favorites` (the sidebar's "+"), it is just the two pickers
 * and Done: picking favorites, not being onboarded into nominations.
 */
export function OnboardingFlow({ method, initialStep, purpose = "onboarding", onDone: close, initialFirstName, className = "" }: OnboardingFlowProps) {
  const favoritesOnly = purpose === "favorites";
  /** The favourite writes' analytics `source`: which of the two the pick was made in. */
  const source = favoritesOnly ? "favorites_picker" : "onboarding";
  const { userInfo } = useAuthState();
  const router = useRouter();
  // The deck's votes and the steps' favourites neither refresh the page nor set a cookie, so
  // however onboarding ends it clears the router's cached pages (up to 5 min old, caching.md §11
  // "Browser caching" rule 1) and re-reads this one: the fan's own writes show everywhere.
  const onDone = () => {
    refreshPage(router);
    close();
  };
  const { toast } = useToast();

  // ── Navigation ──
  const [currentStep, setCurrentStep] = useState<StepId>(initialStep);
  // 0 until the first move, so the step it opens on fades in rather than sliding.
  const [direction, setDirection] = useState(0);

  // ── Step 1: Interests ──
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  // ── Step 2 & 3: Optimistic favorites ──
  // optimistic* hold items added this session (before the server list catches up);
  // removed* hold items unfavorited this session (before the server list drops them).
  // Both feed the favoritedPodcastIds/favoritedSpeakerHandles memos so the count and
  // the Continue button update instantly on every toggle.
  const [optimisticPodcasts, setOptimisticPodcasts] = useState<Podcast[]>([]);
  const [optimisticSpeakers, setOptimisticSpeakers] = useState<KOL[]>([]);
  const [removedPodcastIds, setRemovedPodcastIds] = useState<Set<string>>(new Set());
  const [removedSpeakerHandles, setRemovedSpeakerHandles] = useState<Set<string>>(new Set());

  // ── Step 4: Profile ──
  const [firstName, setFirstName] = useState(initialFirstName ?? "");
  const [lastName, setLastName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // ── Podcaster branch ──
  const [claimPodcast, setClaimPodcast] = useState<Podcast | null>(null);

  // ── Refs ──
  const fileInputRef = useRef<HTMLInputElement>(null);
  const kolSearchRef = useRef<SpeakerSearchRef>(null);
  const podcastSearchRef = useRef<PodcastSearchRef>(null);
  // ── Helpers ──
  const goToStep = useCallback((step: StepId, dir: number = 1) => {
    setDirection(dir);
    setCurrentStep(step);
  }, []);

  // ── Body scroll lock ──
  // Mounted means open: the launcher (./trigger) decides when it shows.
  useEffect(() => {
    const origBody = document.body.style.overflow;
    const origHtml = document.documentElement.style.overflow;
    const origPos = document.body.style.position;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.width = "100%";
    document.body.style.height = "100%";

    return () => {
      document.body.style.overflow = origBody || "";
      document.documentElement.style.overflow = origHtml || "";
      document.body.style.position = origPos || "";
      document.body.style.width = "";
      document.body.style.height = "";
    };
  }, []);

  // ── Prefill profile from auth data (an empty field takes it, during render) ──
  if (userInfo) {
    if (!firstName && userInfo.first_name) setFirstName(userInfo.first_name);
    if (!lastName && userInfo.last_name) setLastName(userInfo.last_name);
    if (!avatarUrl && userInfo.image_url) setAvatarUrl(userInfo.image_url);
  }

  // ── Should skip profile step? ──
  const shouldSkipProfile = useMemo(() => {
    if (!userInfo) return false;
    const isSocialAuth = method === "x" || method === "google";
    return isSocialAuth && !!userInfo.first_name && !!userInfo.image_url;
  }, [userInfo, method]);

  // ── Data: Podcasts (Step 2) ──
  const {
    rows: allPodcasts,
    loading: loadingPodcasts,
    loadingMore: loadingMorePodcasts,
    hasMore: hasMorePodcasts,
    loadMore: loadMorePodcasts,
  } = useRankedPages(podcastPages, "podcasts", podcastKey);

  const filteredPodcasts = useMemo(() => {
    if (!allPodcasts.length) return [];
    const filtered = allPodcasts.filter(p =>
      p.categories?.some(cat =>
        selectedInterests.some(interest =>
          cat.toLowerCase().includes(interest.toLowerCase()) ||
          interest.toLowerCase().includes(cat.toLowerCase())
        )
      )
    );
    return filtered.length >= 6 ? filtered : allPodcasts;
  }, [allPodcasts, selectedInterests]);

  const displayPodcasts = useMemo(() => {
    const podcastIds = new Set(filteredPodcasts.map(p => p.id));
    const uniqueOptimistic = optimisticPodcasts.filter(p => !podcastIds.has(p.id));
    return [...uniqueOptimistic, ...filteredPodcasts];
  }, [filteredPodcasts, optimisticPodcasts]);

  // ── Category tags (Step 2 filter pills) ──
  // Derived from the first page's `categories` so a pill never filters to an empty grid, and the row
  // stays put while later pages load in; the most common categories surface first. null = "All".
  const [podcastCategory, setPodcastCategory] = useState<string | null>(null);

  const podcastCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const podcast of allPodcasts.slice(0, PAGE_SIZE)) {
      for (const category of podcast.categories ?? []) {
        if (!category) continue;
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([category]) => category);
  }, [allPodcasts]);

  const visiblePodcasts = useMemo(() => {
    if (!podcastCategory) return displayPodcasts;
    const matched = displayPodcasts.filter((p) =>
      p.categories?.some((cat) => cat.toLowerCase() === podcastCategory.toLowerCase()),
    );
    // Fall back to the full list so a tag never filters the grid to empty.
    return matched.length ? matched : displayPodcasts;
  }, [displayPodcasts, podcastCategory]);

  // ── Data: Speakers (Step 3) ──
  const {
    rows: topSpeakers,
    loading: loadingSpeakers,
    loadingMore: loadingMoreSpeakers,
    hasMore: hasMoreSpeakers,
    loadMore: loadMoreSpeakers,
  } = useRankedPages(speakerPages, "speakers", speakerKey);

  // ── Favorites tracking ──
  const favoritedSpeakers = useFavoriteSpeakers();
  const favoritedPodcasts = useFavoritePodcasts();

  const favoritedSpeakerHandles = useMemo(() => {
    // x_handle is nullable since profile-keyed favorites (X-less speakers).
    const handles = new Set(
      favoritedSpeakers.map(fav => fav.x_handle).filter((h): h is string => !!h),
    );
    optimisticSpeakers.forEach(s => { if (s.x_handle) handles.add(s.x_handle); });
    removedSpeakerHandles.forEach(h => handles.delete(h));
    return handles;
  }, [favoritedSpeakers, optimisticSpeakers, removedSpeakerHandles]);

  const favoritedPodcastIds = useMemo(() => {
    const ids = new Set(favoritedPodcasts.map(p => p.id).filter(Boolean));
    optimisticPodcasts.forEach(p => { if (p.id) ids.add(p.id); });
    removedPodcastIds.forEach(id => ids.delete(id));
    return ids;
  }, [favoritedPodcasts, optimisticPodcasts, removedPodcastIds]);

  // ── Speakers from the picked shows (Step 3's top rows) ──
  // Read on the speaker step: the people nominated on the shows just picked, most votes on those
  // shows first. The site-wide grid follows them.
  const pickedShowsKey = useMemo(() => Array.from(favoritedPodcastIds).sort().join(","), [favoritedPodcastIds]);
  const showSpeakersRead = useRead(
    currentStep === 3 && pickedShowsKey ? `onboarding-show-speakers:${pickedShowsKey}` : null,
    () => loadSpeakersFromShows({ podcastIds: pickedShowsKey.split(",") }).then((r) => (r.success ? r.data : NO_SHOW_SPEAKERS)),
  );
  const showSpeakers = showSpeakersRead.data ?? NO_SHOW_SPEAKERS;

  const displaySpeakers = useMemo(() => {
    const listed = [...showSpeakers, ...topSpeakers];
    const listedHandles = new Set(listed.map((s) => s.x_handle));
    // Search-added picks lead; a pick made from the grid stays where it was.
    const searchAdded = optimisticSpeakers.filter((s) => !listedHandles.has(s.x_handle));
    // Follows are keyed on x_handle, so an X-less speaker (e.g. Narendra Modi, a
    // reserved profile with no handle) can't be selected — hide them from the grid
    // rather than render an unselectable card.
    const seen = new Set<string>();
    return [...searchAdded, ...listed].filter((s) => {
      if (!s.x_handle || seen.has(s.x_handle)) return false;
      seen.add(s.x_handle);
      return true;
    });
  }, [showSpeakers, topSpeakers, optimisticSpeakers]);

  // ── How many podcast picks Continue needs: 3, or all there are when fewer exist (./picks) ──
  // The speaker step has no minimum ("pick as many as you like").
  const podcastSupply: PickSupply = {
    available: new Set([...displayPodcasts.map((p) => p.id).filter(Boolean), ...Array.from(favoritedPodcastIds)]).size,
    settled: !loadingPodcasts && !hasMorePodcasts,
  };

  // ── Vote step: the swipe deck, dealt from the picks as they stood when the fan got there ──
  const [deckPicks, setDeckPicks] = useState<{ podcastIds: string[]; xHandles: string[] } | null>(null);
  /** The deck's pending-vote sender, so closing the overlay mid-deck still sends the vote. */
  const flushVotesRef = useRef<(() => Promise<void>) | null>(null);

  // ── Favorite toggle handlers (optimistic) ──
  // Each handler updates local state synchronously so the count + Continue button
  // react on the same tick as the click, then fires the API in the background and
  // rolls the optimistic state back if the request fails.

  const addPodcastFavorite = useCallback(async (podcast: Podcast) => {
    if (!podcast.id) return;
    const id = podcast.id;

    // Use already-loaded data if available; otherwise add search result now and enrich async
    const enriched = allPodcasts?.find(p => p.id === id);
    const podcastData = enriched ?? podcast;

    // Optimistic: clear any pending removal and add to the local list immediately
    setRemovedPodcastIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev); next.delete(id); return next;
    });
    setOptimisticPodcasts(prev => prev.some(p => p.id === id) ? prev : [...prev, podcastData]);

    // If not in allPodcasts, fetch full data (search results lack nominations_count)
    if (!enriched && podcast.slug) {
      loadPodcastTotals(podcast.slug)
        .then(result => {
          const full = result.success ? result.data : undefined;
          if (full) {
            setOptimisticPodcasts(prev =>
              prev.map(p => p.id === id ? { ...p, nominations_count: full.nominations_count, votes_count: full.votes_count } : p)
            );
          }
        })
        .catch(() => {}); // best-effort enrichment
    }

    try {
      // Already favorited server-side counts as done, which matches the optimistic state
      const result = await setPodcastFavorite({ podcastId: id, favorite: true, podcastName: podcastData.name, source });
      if (!result.success) throw new Error(result.error || "favorite_failed");
      window.dispatchEvent(new Event(PODCAST_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error favoriting podcast:", error);
      setOptimisticPodcasts(prev => prev.filter(p => p.id !== id)); // rollback
    }
  }, [allPodcasts, source]);

  const removePodcastFavorite = useCallback(async (podcast: Podcast) => {
    if (!podcast.id) return;
    const id = podcast.id;

    // Optimistic: drop from the session-added list and mask any server-side favorite
    setOptimisticPodcasts(prev => prev.filter(p => p.id !== id));
    setRemovedPodcastIds(prev => new Set(prev).add(id));

    try {
      const result = await setPodcastFavorite({ podcastId: id, favorite: false, podcastName: podcast.name, source });
      if (!result.success) throw new Error(result.error || "unfavorite_failed");
      window.dispatchEvent(new Event(PODCAST_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error unfavoriting podcast:", error);
      setRemovedPodcastIds(prev => { // rollback
        const next = new Set(prev); next.delete(id); return next;
      });
    }
  }, [source]);

  const togglePodcastFavorite = useCallback((podcast: Podcast) => {
    if (!podcast.id) return;
    if (favoritedPodcastIds.has(podcast.id)) removePodcastFavorite(podcast);
    else addPodcastFavorite(podcast);
  }, [favoritedPodcastIds, addPodcastFavorite, removePodcastFavorite]);

  const addSpeakerFavorite = useCallback(async (kol: KOL) => {
    const handle = kol.x_handle;
    if (!handle) return;

    // Optimistic: clear any pending removal and add to the local list immediately
    setRemovedSpeakerHandles(prev => {
      if (!prev.has(handle)) return prev;
      const next = new Set(prev); next.delete(handle); return next;
    });
    setOptimisticSpeakers(prev => prev.some(s => s.x_handle === handle) ? prev : [...prev, kol]);

    try {
      // Already favorited server-side counts as done, which matches the optimistic state
      const result = await setSpeakerFavorite({ identifier: handle, favorite: true, source });
      if (!result.success) throw new Error(result.error || "favorite_failed");
      window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error favoriting speaker:", error);
      setOptimisticSpeakers(prev => prev.filter(s => s.x_handle !== handle)); // rollback
    }
  }, [source]);

  const removeSpeakerFavorite = useCallback(async (kol: KOL) => {
    const handle = kol.x_handle;
    if (!handle) return;

    // Optimistic: drop from the session-added list and mask any server-side favorite
    setOptimisticSpeakers(prev => prev.filter(s => s.x_handle !== handle));
    setRemovedSpeakerHandles(prev => new Set(prev).add(handle));

    try {
      const result = await setSpeakerFavorite({ identifier: handle, favorite: false, source });
      if (!result.success) throw new Error(result.error || "unfavorite_failed");
      window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
    } catch (error) {
      console.error("Error unfavoriting speaker:", error);
      setRemovedSpeakerHandles(prev => { // rollback
        const next = new Set(prev); next.delete(handle); return next;
      });
    }
  }, [source]);

  const toggleSpeakerFavorite = useCallback((kol: KOL) => {
    if (!kol.x_handle) return;
    if (favoritedSpeakerHandles.has(kol.x_handle)) removeSpeakerFavorite(kol);
    else addSpeakerFavorite(kol);
  }, [favoritedSpeakerHandles, addSpeakerFavorite, removeSpeakerFavorite]);

  // ── Search-result selection (search only ever adds) ──

  const handleKOLSelect = useCallback((profile: Profile) => {
    const handle = profile.x_handle;
    if (!handle) return;
    const kolData: KOL = {
      x_handle: handle,
      first_name: profile.first_name,
      last_name: profile.last_name,
      image_url: profile.image_url,
      votes_count: 0,
    };
    addSpeakerFavorite(kolData);
    kolSearchRef.current?.clearSearch();
  }, [addSpeakerFavorite]);

  const handlePodcastSelect = useCallback((podcast: Podcast) => {
    addPodcastFavorite(podcast);
    podcastSearchRef.current?.clearSearch();
  }, [addPodcastFavorite]);

  // ── Avatar upload ──
  const previewUrl = useMemo(() => {
    if (selectedFile) return URL.createObjectURL(selectedFile);
    return null;
  }, [selectedFile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const uploadAvatar = async (file: File) => {
    if (!userInfo) return null;
    setUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const userDeepId = userInfo.supabase_user_id ?? userInfo.dynamic_user_id;
      if (!userDeepId) throw new Error("No user ID available");

      const fileName = `${userDeepId}_${Math.random().toString(36).substring(2)}.${fileExt}`;
      const { publicUrl, error } = await uploadAvatarFile(fileName, file);
      if (error || !publicUrl) throw error ?? new Error("Failed to get upload data");

      setAvatarUrl(publicUrl);
      updateUserInfo({ image_url: publicUrl });

      const saved = await updateOwnProfile({ surface: "onboarding", patch: { image_url: fileName } });
      if (!saved.success) throw new Error(saved.message);

      return publicUrl;
    } catch (error) {
      console.error("Error uploading avatar:", error);
      throw error;
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files || event.target.files.length === 0) return;
    const file = event.target.files[0];

    if (file.size > 5 * 1024 * 1024) {
      toast({ variant: "destructive", title: "File too large", description: "Please select an image smaller than 5MB." });
      event.target.value = "";
      return;
    }
    const validTypes = ["image/jpeg", "image/png", "image/jpg", "image/gif"];
    if (!validTypes.includes(file.type)) {
      toast({ variant: "destructive", title: "Unsupported file type", description: "Please select a JPG, PNG, or GIF image." });
      event.target.value = "";
      return;
    }
    setSelectedFile(file);
  };

  // ── Completion handler ──
  const handleComplete = useCallback(() => {
    captureEvent("onboarding_v2:completed", {
      user_id: userInfo?.id,
      user_email: userInfo?.email,
      total_speakers: favoritedSpeakerHandles.size,
      total_podcasts: favoritedPodcastIds.size,
      interests: selectedInterests,
    });

    // An overlay on the page the fan signed in from: finishing leaves them there,
    // on their last screen, not the home page (production, 2026-09).
    onDone();
  }, [userInfo, favoritedSpeakerHandles, favoritedPodcastIds, selectedInterests, onDone]);

  // Closing leaves the fan where they are, as finishing does (production too). On the vote step the
  // deck's pending vote is sent first.
  const handleCloseOnboarding = useCallback(async () => {
    await flushVotesRef.current?.();
    onDone();
  }, [onDone]);

  // ── Profile submit ──
  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Step 4 only collects a first name; last name stays whatever was prefilled (may be empty).
    const first = firstName.trim();
    if (!first) return;

    setIsLoading(true);
    try {
      if (selectedFile) await uploadAvatar(selectedFile);

      const saved = await updateOwnProfile({ surface: "onboarding", patch: { first_name: first, last_name: lastName, interests: selectedInterests } });
      if (!saved.success) throw new Error(saved.message);
      const updatedUser = saved.data;

      updateUserInfo({
        first_name: updatedUser.first_name ?? undefined,
        last_name: updatedUser.last_name ?? undefined,
        username: updatedUser.username ?? undefined,
      });

      captureEvent("onboarding_v2:profile_completed", {
        user_id: userInfo?.id,
        has_avatar: !!selectedFile,
      });

      // Name is now the first step — advance into the podcasts picker.
      goToStep(2);
    } catch (error) {
      console.error("Error updating profile:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // Auto-redirect removed — user must click "Explore dLogos" to proceed

  // ── Analytics on step change ──
  useEffect(() => {
    captureEvent("onboarding_v2:step_viewed", { step: currentStep });
  }, [currentStep]);

  // ── The footer's tray: what is picked, existing favourites first, then this session's in pick order ──
  const podcastTray = useMemo<TrayPick[]>(() => {
    const session = new Set(optimisticPodcasts.map((p) => p.id));
    const existing = favoritedPodcasts
      .filter((p) => p.id && !session.has(p.id) && !removedPodcastIds.has(p.id))
      .map((p) => ({ key: p.id, name: p.name, image: p.image_url }));
    const added = optimisticPodcasts
      .filter((p): p is Podcast & { id: string } => !!p.id && !removedPodcastIds.has(p.id))
      .map((p) => ({ key: p.id, name: p.name ?? "", image: p.image_url ?? null }));
    return [...existing, ...added];
  }, [favoritedPodcasts, optimisticPodcasts, removedPodcastIds]);

  const speakerTray = useMemo<TrayPick[]>(() => {
    const session = new Set(optimisticSpeakers.map((s) => s.x_handle));
    const existing = favoritedSpeakers
      .filter((f): f is typeof f & { x_handle: string } => !!f.x_handle && !session.has(f.x_handle) && !removedSpeakerHandles.has(f.x_handle))
      .map((f) => ({
        key: f.x_handle,
        name: [f.speaker?.first_name, f.speaker?.last_name].filter(Boolean).join(" ") || f.x_handle,
        image: f.speaker?.image_url ?? null,
      }));
    const added = optimisticSpeakers
      .filter((s): s is KOL & { x_handle: string } => !!s.x_handle && !removedSpeakerHandles.has(s.x_handle))
      .map((s) => ({ key: s.x_handle, name: generateDisplayName(s) || s.x_handle, image: s.image_url ?? null }));
    return [...existing, ...added];
  }, [favoritedSpeakers, optimisticSpeakers, removedSpeakerHandles]);

  // Picking favorites has no minimum: the fan is adding to a list, not setting up a feed.
  const podcastsNeeded = favoritesOnly ? 0 : picksNeeded(podcastSupply);

  // On a computer the name field takes focus; on a phone it waits for a tap, so the keyboard does not
  // open over the step before the fan has read it.
  const focusOnFinePointer = useCallback((input: HTMLInputElement | null) => {
    if (input && window.matchMedia?.("(pointer: fine)").matches) input.focus({ preventScroll: true });
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // RENDER
  // ──────────────────────────────────────────────────────────────────────────

  return (
    <OnboardingView
      step={currentStep}
      initialStep={initialStep}
      direction={direction}
      favoritesOnly={favoritesOnly}
      className={className}
      onClose={() => void handleCloseOnboarding()}
      onBack={(step) => goToStep(step, -1)}
      backFor={(step) => backFor(step, shouldSkipProfile)}
    >
      {currentStep === 0 && (
        <WelcomeStep
          greeting={startGreeting(cleanStartName(userInfo?.first_name))}
          onStart={() => {
            captureEvent(ANALYTICS_EVENTS.onboarding.started);
            goToStep(shouldSkipProfile ? 2 : 4);
          }}
          onPodcaster={() => goToStep("P1")}
        />
      )}

      {/* ── Name (the first of the steps after the welcome) ── */}
      {currentStep === 4 && (
        <StepBody className="max-w-md pb-10 pt-[6vh] sm:justify-center sm:pt-0">
          <form onSubmit={handleProfileSubmit} className="flex w-full flex-col" data-onboarding-name>
            <StepHeading title={NAME_STEP.title} line={NAME_STEP.line} />
            <label htmlFor="onboarding-first-name" className="sr-only">
              {NAME_STEP.placeholder}
            </label>
            <GlassInput
              id="onboarding-first-name"
              ref={focusOnFinePointer}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder={NAME_STEP.placeholder}
              autoComplete="given-name"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={40}
              className="mt-8 h-14 text-center text-lg sm:mt-10"
            />
            <PrimaryButton type="submit" disabled={isLoading || !firstName.trim()} className="mt-4 w-full">
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving
                </>
              ) : (
                <>
                  Continue <ChevronRight className="-mr-1 h-[18px] w-[18px]" aria-hidden />
                </>
              )}
            </PrimaryButton>
            <QuietButton
              className="mt-2 w-full"
              onClick={() => {
                captureEvent(ANALYTICS_EVENTS.onboarding.nameSkipped, { user_id: userInfo?.id });
                goToStep(2);
              }}
              data-onboarding-skip
            >
              {NAME_STEP.skip}
            </QuietButton>
          </form>
        </StepBody>
      )}

      {/* ── 01 Podcasts ── */}
      {currentStep === 2 && (
        <>
          <StepBody className="max-w-5xl pb-12 pt-3 sm:pt-6">
            {favoritesOnly ? (
              <StepHeading title={FAVORITES_PICKER.podcasts.title} line={FAVORITES_PICKER.podcasts.line} />
            ) : (
              <StepHeading
                number="01"
                tone="violet"
                title={PODCAST_STEP.title}
                line={fewerPicksLine(PODCAST_PICKS, podcastSupply) ?? PODCAST_STEP.line}
              />
            )}
            <div className="mx-auto mt-7 w-full max-w-xl sm:mt-8">
              <PodcastSearch
                onPodcastSelect={handlePodcastSelect}
                placeholder="Search podcasts"
                className="w-full"
                variant="on-dark"
                ref={podcastSearchRef}
              />
            </div>
            {podcastCategories.length > 0 && (
              <CategoryChips categories={podcastCategories} active={podcastCategory} onChange={setPodcastCategory} />
            )}
            <div
              className="mt-6 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5"
              data-onboarding-grid="podcasts"
              aria-busy={loadingPodcasts || loadingMorePodcasts || undefined}
            >
              {loadingPodcasts
                ? Array.from({ length: GRID_SKELETONS }, (_, i) => <PodcastTileSkeleton key={i} />)
                : visiblePodcasts.map((podcast, i) => (
                    <PodcastTile
                      key={podcast.id}
                      podcast={podcast}
                      selected={!!podcast.id && favoritedPodcastIds.has(podcast.id)}
                      onToggle={() => togglePodcastFavorite(podcast)}
                      order={i % PAGE_SIZE}
                    />
                  ))}
              {loadingMorePodcasts && Array.from({ length: MORE_SKELETONS }, (_, i) => <PodcastTileSkeleton key={`more-${i}`} />)}
            </div>
            {!loadingPodcasts && (
              <GridEnd
                hasMore={hasMorePodcasts}
                loading={loadingMorePodcasts}
                shown={visiblePodcasts.length}
                onMore={loadMorePodcasts}
                more={PODCAST_STEP.more}
                end={PODCAST_STEP.end}
              />
            )}
          </StepBody>
          <StepFooter className="max-w-5xl">
            <PickedSoFar picks={podcastTray} needed={podcastsNeeded} kind="podcast" />
            <PrimaryButton
              onClick={() => {
                captureEvent("onboarding_v2:podcasts_followed", { count: favoritedPodcastIds.size });
                goToStep(3);
              }}
              disabled={favoritedPodcastIds.size < podcastsNeeded}
              className="shrink-0"
              data-onboarding-continue
            >
              Continue <ChevronRight className="-mr-1 h-[18px] w-[18px]" aria-hidden />
            </PrimaryButton>
          </StepFooter>
        </>
      )}

      {/* ── 02 Speakers ── */}
      {currentStep === 3 && (
        <>
          <StepBody className="max-w-5xl pb-12 pt-3 sm:pt-6">
            {favoritesOnly ? (
              <StepHeading title={FAVORITES_PICKER.speakers.title} line={FAVORITES_PICKER.speakers.line} />
            ) : (
              <StepHeading number="02" tone="gold" title={SPEAKER_STEP.title} line={SPEAKER_STEP.line} />
            )}
            <div className="mx-auto mt-7 w-full max-w-xl sm:mt-8">
              <SpeakerSearch
                onKOLSelect={handleKOLSelect}
                placeholder="Search speakers"
                className="w-full"
                variant="on-dark"
                ref={kolSearchRef}
              />
            </div>
            <div
              className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5"
              data-onboarding-grid="speakers"
              aria-busy={loadingSpeakers || showSpeakersRead.isLoading || loadingMoreSpeakers || undefined}
            >
              {loadingSpeakers || showSpeakersRead.isLoading
                ? Array.from({ length: GRID_SKELETONS }, (_, i) => <SpeakerTileSkeleton key={i} />)
                : displaySpeakers.map((kol, i) => (
                    <SpeakerTile
                      key={kol.x_handle}
                      kol={kol}
                      selected={!!kol.x_handle && favoritedSpeakerHandles.has(kol.x_handle)}
                      onToggle={() => toggleSpeakerFavorite(kol)}
                      order={i % PAGE_SIZE}
                    />
                  ))}
              {loadingMoreSpeakers && Array.from({ length: MORE_SKELETONS }, (_, i) => <SpeakerTileSkeleton key={`more-${i}`} />)}
            </div>
            {!loadingSpeakers && !showSpeakersRead.isLoading && (
              <GridEnd
                hasMore={hasMoreSpeakers}
                loading={loadingMoreSpeakers}
                shown={displaySpeakers.length}
                onMore={loadMoreSpeakers}
                more={SPEAKER_STEP.more}
                end={SPEAKER_STEP.end}
              />
            )}
          </StepBody>
          <StepFooter className="max-w-5xl">
            <PickedSoFar picks={speakerTray} needed={0} kind="speaker" />
            {favoritesOnly ? (
              // The pickers alone end here: the picks are already saved, one write per tap.
              <PrimaryButton onClick={onDone} className="shrink-0" data-onboarding-favorites-done>
                {FAVORITES_PICKER.done}
              </PrimaryButton>
            ) : (
              <PrimaryButton
                onClick={() => {
                  captureEvent("onboarding_v2:speakers_followed", { count: favoritedSpeakerHandles.size });
                  setDeckPicks({ podcastIds: Array.from(favoritedPodcastIds), xHandles: Array.from(favoritedSpeakerHandles) });
                  goToStep("aha");
                }}
                className="shrink-0"
                data-onboarding-continue
              >
                {favoritedSpeakerHandles.size ? "Continue" : "Skip for now"} <ChevronRight className="-mr-1 h-[18px] w-[18px]" aria-hidden />
              </PrimaryButton>
            )}
          </StepFooter>
        </>
      )}

      {/* ── 03 Vote: the swipe deck, matched to the picks first (terminal payoff) ── */}
      {currentStep === "aha" && (
        <OnboardingSwipe
          podcastIds={deckPicks?.podcastIds ?? Array.from(favoritedPodcastIds)}
          xHandles={deckPicks?.xHandles ?? Array.from(favoritedSpeakerHandles)}
          onBack={() => goToStep(3, -1)}
          onFinish={handleComplete}
          flushRef={flushVotesRef}
        />
      )}

      {/* ── Podcaster P1: find the show ── */}
      {currentStep === "P1" && (
        <StepBody className="max-w-lg pb-10 pt-[6vh] sm:justify-center sm:pt-0">
          <StepHeading title={PODCASTER_STEP.findTitle} line={PODCASTER_STEP.findLine} />
          <div className="mt-8 w-full">
            <PodcastSearch
              onPodcastSelect={(podcast) => {
                setClaimPodcast(podcast);
                goToStep("P2");
              }}
              placeholder="Search your podcast"
              className="w-full"
              variant="on-dark"
            />
          </div>
          <p className="mt-5 text-center text-[15px] text-white/50">
            {PODCASTER_STEP.notListed}{" "}
            <button
              type="button"
              onClick={() => {
                setClaimPodcast(null);
                goToStep("P2");
              }}
              className="inline-flex min-h-11 items-center font-medium text-[#a594ff] transition-colors hover:text-white"
            >
              {PODCASTER_STEP.bookAnyway}
            </button>
          </p>
        </StepBody>
      )}

      {/* ── Podcaster P2: book a call (the call is the claim) ── */}
      {currentStep === "P2" && (
        <StepBody className="max-w-lg items-center pb-10 pt-[6vh] sm:justify-center sm:pt-0">
          {claimPodcast && (
            <ShowArtwork
              name={claimPodcast.name}
              src={claimPodcast.image_url}
              width={96}
              frameClassName="mb-6 h-24 w-24 shadow-[0_18px_40px_-14px_rgba(130,107,255,0.7)]"
              initialsClassName={SHOW_TILE_ON_DARK}
            />
          )}
          <StepHeading title={PODCASTER_STEP.claimTitle(claimPodcast?.name)} line={PODCASTER_STEP.claimLine} />
          <a
            href={bookCallHref(claimPodcast?.name)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              captureEvent(ANALYTICS_EVENTS.onboarding.podcasterBookCall, {
                podcast_name: claimPodcast?.name ?? null,
                has_podcast: !!claimPodcast,
              })
            }
            className={cn(
              "group mt-8 flex w-full items-center gap-4 rounded-2xl bg-dld-violet/[0.12] p-4 text-left sm:p-5",
              "shadow-[inset_0_0_0_1px_rgba(130,107,255,0.45)] transition-[background-color,transform] duration-150 hover:bg-dld-violet/[0.18] active:scale-[0.98]",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a594ff]",
            )}
            data-onboarding-book-call
          >
            <Image src={TEAM_MEMBER.imageUrl} alt="" width={112} height={112} className="h-14 w-14 shrink-0 rounded-full object-cover outline outline-1 -outline-offset-1 outline-white/10" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-white">{PODCASTER_STEP.call}</span>
              <span className="mt-0.5 block text-sm text-white/55">{PODCASTER_STEP.callMeta}</span>
            </span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-dld-violet text-white transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5">
              <ArrowUpRight className="h-5 w-5" aria-hidden />
            </span>
          </a>
          <QuietButton className="mt-3" onClick={() => goToStep(2)} data-onboarding-listener>
            {PODCASTER_STEP.listener}
          </QuietButton>
        </StepBody>
      )}
    </OnboardingView>
  );
}

// ─── The overlay and its steps ───────────────────────────────────────────────

/** Where Back goes from each step; null where there is nothing before it. */
function backFor(step: StepId, skipProfile: boolean): StepId | null {
  switch (step) {
    case 4:
      return 0;
    case 2:
      return skipProfile ? 0 : 4;
    case 3:
      return 2;
    case "P1":
      return 0;
    case "P2":
      return "P1";
    default:
      return null;
  }
}

/** The header's middle for each step: the logo on the welcome, the progress on the three steps (two for the pickers alone). */
function headerMiddle(step: StepId, favoritesOnly: boolean) {
  if (step === 0) {
    return <Image src="/dLogos_full_text_white.svg" alt="dLogos" width={120} height={34} className="h-7 w-auto sm:h-8" priority />;
  }
  if (step === "P1" || step === "P2") {
    return <span className="text-sm font-medium text-white/55">{PODCASTER_STEP.label}</span>;
  }
  if (step === 4) return <StepProgress current={0} />;
  if (step === 2) return <StepProgress current={1} total={favoritesOnly ? 2 : 3} />;
  if (step === 3) return <StepProgress current={2} total={favoritesOnly ? 2 : 3} />;
  return null;
}

/**
 * The overlay: the dark field, the header that stays put while steps change under it (the vote step
 * brings its own), and the current step sliding in. Back is hidden on the step the flow opened on, past
 * the welcome: there is nothing before it for this fan (the sidebar's "Add favorites" opens on podcasts).
 */
function OnboardingView({
  step,
  initialStep,
  direction,
  favoritesOnly,
  className,
  onClose,
  onBack,
  backFor: backOf,
  children,
}: {
  step: StepId;
  initialStep: StepId;
  direction: number;
  /** Just the favorites pickers: its own name, close label and two-step progress. */
  favoritesOnly: boolean;
  className?: string;
  onClose: () => void;
  onBack: (step: StepId) => void;
  backFor: (step: StepId) => StepId | null;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const dx = reduce ? 0 : direction;
  const back = step === initialStep ? null : backOf(step);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={favoritesOnly ? "Pick your favorites" : "Get started on dLogos"}
      className={cn("dark fixed inset-0 z-[200] flex flex-col overflow-hidden bg-[#09090b] font-author text-white antialiased", className)}
      data-onboarding-step={String(step)}
    >
      <Ambient />
      {step !== "aha" && (
        <FrameHeader onBack={back !== null ? () => onBack(back) : undefined} onClose={onClose} closeLabel={favoritesOnly ? "Close" : undefined}>
          {headerMiddle(step, favoritesOnly)}
        </FrameHeader>
      )}
      <AnimatePresence mode="wait" custom={dx}>
        <motion.div
          key={String(step)}
          custom={dx}
          variants={stepVariants}
          initial="enter"
          animate="center"
          exit="exit"
          className="relative flex min-h-0 flex-1 flex-col"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/**
 * The welcome: why we ask, the three steps, and the way in. The constellation fills the gutters on wide
 * screens; below that a fan of marks sits over the heading. The buttons stay in reach at the bottom of a
 * short phone, and sit under the steps where there is room.
 */
function WelcomeStep({ greeting, onStart, onPodcaster }: { greeting: string; onStart: () => void; onPodcaster: () => void }) {
  const wide = useMediaQuery("(min-width: 1280px)");
  return (
    <>
      {wide && <FloatingAvatars />}
      <StepBody centered className="max-w-xl items-center pt-2 sm:pt-4">
        <WelcomeHero greeting={greeting}>
          <div className="sticky bottom-0 z-10 mt-6 w-full bg-[linear-gradient(to_top,#09090b_72%,transparent)] pb-[max(16px,env(safe-area-inset-bottom))] pt-4 sm:mt-8 sm:pb-10">
            <Reveal delay={0.36}>
              <PrimaryButton className="w-full" onClick={onStart} data-onboarding-start>
                Let&apos;s go <ChevronRight className="-mr-1 h-[18px] w-[18px]" aria-hidden />
              </PrimaryButton>
              <QuietButton className="mt-1 w-full" onClick={onPodcaster} data-onboarding-podcaster>
                I&apos;m a podcaster
              </QuietButton>
            </Reveal>
          </div>
        </WelcomeHero>
      </StepBody>
    </>
  );
}

/** The footer's left side: the picks as marks, and the count beside them (read out as it changes). */
function PickedSoFar({ picks, needed, kind }: { picks: TrayPick[]; needed: number; kind: "podcast" | "speaker" }) {
  const line = pickCountLine(picks.length, needed);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <PicksTray picks={picks} needed={needed} kind={kind} />
      <p className="min-w-0 truncate text-sm tabular-nums text-white/60" aria-live="polite" data-onboarding-picks>
        {line}
      </p>
    </div>
  );
}
