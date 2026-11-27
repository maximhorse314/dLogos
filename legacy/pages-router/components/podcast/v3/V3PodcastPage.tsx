"use client";

import React, { useState, useCallback, useEffect, useRef, useMemo } from "react";
import Head from "next/head";
import Image from "next/image";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import useSWR, { useSWRConfig } from "swr";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Podcast, PodcastNomination, Topic } from "@/interfaces/podcast";
import { usePodcastNominationsInfinite } from "@/hooks/usePodcastNominationsInfinite";
import { usePodcastSignaturesCount } from "@/hooks/usePodcastSignaturesCount";
import { useNominationFieldCounts } from "@/hooks/useNominationFieldCounts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { podcastPageKeys, topicsKeys } from "@/lib/queryKeys";
import { usePodcastActivity } from "@/hooks/usePodcastActivity";
import { useRssEpisodesInfinite } from "@/hooks/useRssEpisodesInfinite";
import { useEmbeddedMediaInfinite } from "@/hooks/useEmbeddedMediaInfinite";
import { useTopicsInfinite } from "@/hooks/useTopicsInfinite";
import { Pencil, Sparkles, Star, Lightbulb, Loader2, Check, AlertCircle, X } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { usePodcastFavorite } from "@/hooks/usePodcastFavorite";
import { useAuthState } from "@/hooks/useAuthState";
import { useAccessToken } from "@/hooks/useAccessToken";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { podcastHubEntity } from "@/components/admin/hub/pageEntity";
import type { HubToolHost } from "@/components/admin/hub/types";
import { stripHtml } from "@/utils/stripHtml";
import { toast } from "@/components/ui/use-toast";
import dynamic from "next/dynamic";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";

// Admin-only components — dynamic import to reduce initial bundle for regular users
const AdminEditButton = dynamic(() => import("@/components/admin/AdminEditButton").then((m) => m.AdminEditButton), { ssr: false });
const AdminHubMount = dynamic(() => import("@/components/admin/hub/AdminHubMount").then((m) => m.AdminHubMount), { ssr: false });
const PodcastEmbeddedMediaManager = dynamic(() => import("@/components/podcast/PodcastEmbeddedMediaManager").then((m) => m.PodcastEmbeddedMediaManager), { ssr: false });
const EditSocialLinksModal = dynamic(() => import("@/components/podcast/v3/EditSocialLinksModal").then((m) => m.EditSocialLinksModal), { ssr: false });
const EditSimilarPodsModal = dynamic(() => import("@/components/podcast/v3/EditSimilarPodsModal").then((m) => m.EditSimilarPodsModal), { ssr: false });
const BulkTopicsModal = dynamic(() => import("@/components/podcast/v3/BulkTopicsModal").then((m) => m.BulkTopicsModal), { ssr: false });
const FeaturedEpisodesPicker = dynamic(() => import("@/components/podcast/v3/FeaturedEpisodesPicker").then((m) => m.FeaturedEpisodesPicker), { ssr: false });
const SectionSeedDialog = dynamic(() => import("@/components/admin/SectionSeedDialog").then((m) => m.SectionSeedDialog), { ssr: false });
import type { PodcastPageConfig, PodcastPageSection } from "@/interfaces/podcast";
import { DEFAULT_V3_SECTIONS, DEFAULT_V3_HERO, TOPICS_PAGE_SIZE, PODCAST_ACTIVITY_LIMIT, defaultV3SectionsForWrite } from "@/lib/podcast/defaults";
import { V3LiveActivityBand } from "@/components/podcast/v3/V3LiveActivityBand";
import { buildPodcastLayoutRows, podcastSectionTitleOverride, podcastSectionSubtitleOverride } from "@/lib/podcast/sections";
import { subtitleOr } from "@/lib/pageLayout/sectionManifest";
import { PageShareSection } from "@/components/share/PageShareSection";
import type { ShareSubject } from "@/components/share/pageShareLogic";

// v3 podcast components
import { V3ClaimBanner } from "@/components/podcast/v3/V3ClaimBanner";
import { V3SectionNav } from "@/components/podcast/v3/V3SectionNav";
import { V3Hero } from "@/components/podcast/v3/V3Hero";
import { pickTopThree } from "@/components/nomination/TopThreePodium";
import { PageSpin } from "@/components/play/PageSpin";
import { PageSwipe } from "@/components/play/PageSwipe";
import { podcastSpinCopy, podcastSwipeCopy } from "@/components/play/playCopy";
import { ActivityModal } from "@/components/explore/ActivityModal";
import { SaylorHeroCard } from "@/components/explore/SaylorHeroCard";
import { V3NominationLeaderboard, nomineeKey } from "@/components/podcast/v3/V3NominationLeaderboard";
import { countWithVote, useJustVoted, type JustVoted } from "@/hooks/useJustVoted";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";
import { ShapeDiscussionSection } from "@/components/nomination";
import { isTaxonomySatisfied } from "@/constants/taxonomy";
import { V3LatestEpisodes } from "@/components/podcast/v3/V3LatestEpisodes";
import { V3CommunityLeaderboard } from "@/components/podcast/v3/V3CommunityLeaderboard";
// Share modals — only loaded when user opens share
const V3ShareModal = dynamic(() => import("@/components/podcast/v3/V3ShareModal").then((m) => m.V3ShareModal), { ssr: false });
const UniversalShare = dynamic(() => import("@/components/podcast/v3/universal-share").then((m) => m.UniversalShare), { ssr: false });
import type { VoteResult, ShapeResult, EpisodeResult, ContributorResult, HighlightResult } from "@/components/podcast/v3/universal-share/types";
import { V3SpotlightEpisode } from "@/components/podcast/v3/V3SpotlightEpisode";
import type { ShareContext } from "@/components/podcast/v3/V3ShareModal";
import type { V3Section, V3Nominee, V3NomineeVoter } from "@/components/podcast/v3/types";
import { CommunityHighlightsV2 } from "@/components/podcast/v2/CommunityHighlightsV2";
import { HighlightsCollapsible } from "@/components/podcast/v3/HighlightsCollapsible";
import { useEngageShare } from "@/components/engage/useEngageShare";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { useEngageHashTrigger } from "@/components/engage/useEngageHashTrigger";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import type { UserIdentity } from "@/interfaces/petition";
const GuestSuggestionModalV2 = dynamic(() => import("@/components/podcast/v2/GuestSuggestionModalV2").then((m) => m.GuestSuggestionModalV2), { ssr: false });
// The first-visit welcome renders only for newcomers, so its code loads on demand.
const PodcastWelcomeModal = dynamic(() => import("@/components/nomination/welcome/PageWelcomeModals").then((m) => m.PodcastWelcomeModal), { ssr: false });
import { usePageWelcome } from "@/components/nomination/welcome/usePageWelcome";
import { buildPodcastWelcome } from "@/components/nomination/welcome/pageWelcomeLogic";
import { trackWelcomeAction } from "@/components/nomination/welcome/welcomeAnalytics";
import { AtomicTopics } from "@/components/AtomicTopics";
import { V3SimilarPods } from "@/components/podcast/v3/V3SimilarPods";
import type { TopFan, PodcastHeroStats } from "@/lib/load-podcast-detail";
import { NominationLeaderboardSkeleton } from "@/components/podcast/v3/skeletons/NominationLeaderboardSkeleton";
import { EpisodesSkeleton } from "@/components/podcast/v3/skeletons/EpisodesSkeleton";

// empty commit

// Data mappers
import {
  mapPodcastToV3Meta,
  mapToV3Stats,
  mapNominationsToV3Nominees,
  mapTopicsToV3Topics,
  mapActivityToV3Activity,
  mapTopFansToV3Contributors,
  mapFirstEpisodeToSpotlight,
} from "./v3DataMappers";
import { resolveNominationCategories, getCategoryLabel } from "@/constants/categories";

const fetcher = (url: string) => fetch(url).then((res) => res.json());
const ITEMS_PER_PAGE = 12;

// ---------------------------------------------------------------------------
// Section seed review components (used as renderReview props)
// ---------------------------------------------------------------------------

function ClipsReview({ data, onChange }: { data: any; onChange: (d: any) => void }) {
  const items: any[] = data?.clips || data || [];
  const update = (updated: any[]) => onChange(data?.clips ? { ...data, clips: updated } : updated);
  return (
    <div className="space-y-3">
      {items.map((clip: any, i: number) => (
        <div key={i} className="rounded-lg border p-3 space-y-2">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-2">
              <input value={clip.title || ""} onChange={(e) => { const u = [...items]; u[i] = { ...clip, title: e.target.value }; update(u); }} className="w-full text-sm font-medium bg-transparent border-b border-border/50 pb-1 outline-none" placeholder="Title" />
              <input value={clip.url || ""} onChange={(e) => { const u = [...items]; u[i] = { ...clip, url: e.target.value }; update(u); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none" placeholder="URL" />
              <textarea value={clip.description || ""} onChange={(e) => { const u = [...items]; u[i] = { ...clip, description: e.target.value }; update(u); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none resize-none" placeholder="Description" rows={2} />
            </div>
            <button type="button" onClick={() => update(items.filter((_: any, j: number) => j !== i))} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function DeepDivesReview({ data, onChange }: { data: any; onChange: (d: any) => void }) {
  const items: any[] = data?.links || data || [];
  const update = (updated: any[]) => onChange(data?.links ? { ...data, links: updated } : updated);
  return (
    <div className="space-y-3">
      {items.map((link: any, i: number) => (
        <div key={i} className="rounded-lg border p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-1.5">
              <input value={link.url || ""} onChange={(e) => { const u = [...items]; u[i] = { ...link, url: e.target.value }; update(u); }} className="w-full text-xs text-muted-foreground bg-transparent border-b border-border/50 pb-1 outline-none" placeholder="URL" />
              <textarea value={link.description || ""} onChange={(e) => { const u = [...items]; u[i] = { ...link, description: e.target.value }; update(u); }} className="w-full text-sm bg-transparent outline-none resize-none" placeholder="Description" rows={2} />
            </div>
            <button type="button" onClick={() => update(items.filter((_: any, j: number) => j !== i))} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function CategoryReview({ data, onChange }: { data: any; onChange: (d: any) => void }) {
  return (
    <div className="space-y-4">
      {data?.categories && data.categories.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Categories ({data.categories.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {data.categories.map((cat: string, i: number) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
                {cat}
                <button type="button" onClick={() => onChange({ ...data, categories: data.categories.filter((_: any, j: number) => j !== i) })} className="ml-0.5 rounded-full hover:bg-foreground/10 p-0.5 transition-colors">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      {data?.description !== undefined && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Description</p>
          <textarea
            value={data.description || ""}
            onChange={(e) => onChange({ ...data, description: e.target.value })}
            className="w-full text-sm bg-transparent border rounded-lg px-3 py-2 outline-none resize-none"
            placeholder="Podcast description..."
            rows={3}
          />
        </div>
      )}
      {data?.similar_pods && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Similar Pods ({data.similar_pods.length})</p>
          {data.similar_pods.map((pod: any, i: number) => (
            <div key={i} className="rounded-lg border p-3">
              <div className="flex items-start gap-2">
                {pod.image_url && <Image src={getProxiedImageUrl(pod.image_url, { fallback: "/images/podcast-placeholder.png" })} alt="" width={40} height={40} className="rounded-lg object-cover shrink-0" unoptimized />}
                <div className="flex-1 space-y-1.5">
                  <input value={pod.name || ""} onChange={(e) => { const u = [...data.similar_pods]; u[i] = { ...pod, name: e.target.value }; onChange({ ...data, similar_pods: u }); }} className="w-full text-sm font-medium bg-transparent border-b border-border/50 pb-1 outline-none" placeholder="Name" />
                  <input value={pod.host || ""} onChange={(e) => { const u = [...data.similar_pods]; u[i] = { ...pod, host: e.target.value }; onChange({ ...data, similar_pods: u }); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none" placeholder="Host" />
                  <textarea value={pod.description || ""} onChange={(e) => { const u = [...data.similar_pods]; u[i] = { ...pod, description: e.target.value }; onChange({ ...data, similar_pods: u }); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none resize-none" placeholder="Description" rows={2} />
                </div>
                <button type="button" onClick={() => onChange({ ...data, similar_pods: data.similar_pods.filter((_: any, j: number) => j !== i) })} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {data?.social_links && data.social_links.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Social Links ({data.social_links.length})</p>
          {data.social_links.map((link: any, i: number) => (
            <div key={i} className="rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <div className="flex-1 space-y-1.5">
                  <input value={link.name || ""} onChange={(e) => { const u = [...data.social_links]; u[i] = { ...link, name: e.target.value }; onChange({ ...data, social_links: u }); }} className="w-full text-sm font-medium bg-transparent border-b border-border/50 pb-1 outline-none" placeholder="Platform" />
                  <input value={link.url || ""} onChange={(e) => { const u = [...data.social_links]; u[i] = { ...link, url: e.target.value }; onChange({ ...data, social_links: u }); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none" placeholder="https://..." />
                </div>
                <button type="button" onClick={() => onChange({ ...data, social_links: data.social_links.filter((_: any, j: number) => j !== i) })} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const BASE_SECTIONS: V3Section[] = [
  { id: "hero", label: "Overview" },
  { id: "spotlight", label: "Featured" },
  { id: "highlights", label: "Highlights" },
  { id: "nominations", label: "Guests" },
  { id: "topics", label: "Topics" },
  { id: "episodes", label: "Episodes" },
  { id: "community", label: "Featured Fans" },
  { id: "dive-deeper", label: "Dive Deeper" },
  { id: "share", label: "Share" },
];

const BASE_SECTIONS_MAP = new Map(BASE_SECTIONS.map((s) => [s.id, s]));

// Maps page_config section ids → DOM section ids used in V3PodcastPage
const CONFIG_TO_DOM_ID: Record<string, string> = {
  spotlight:            "spotlight",
  community_highlights: "highlights",
  guest_suggestions:    "nominations",
  topics_questions:     "topics",
  latest_episodes:      "episodes",
  top_fans:             "community",
  dive_deeper:          "dive-deeper",
  share:                "share",
};

// ---------------------------------------------------------------------------
// Background seed task infrastructure
// ---------------------------------------------------------------------------

type BackgroundSeedTaskType = "clips" | "category" | "dive_deeper";

interface BackgroundSeedTask {
  id: string;
  type: BackgroundSeedTaskType;
  title: string;
  podcastId: string;
  seedEndpoint: string;
  seedParams?: Record<string, any>;
  prompt: string;
  status: "seeding" | "complete" | "error";
  results?: any;
  error?: string;
}

function BackgroundSeedRunner({
  taskId,
  seedEndpoint,
  seedParams,
  podcastId,
  prompt,
  accessToken,
  onComplete,
  onError,
}: {
  taskId: string;
  seedEndpoint: string;
  seedParams?: Record<string, any>;
  podcastId: string;
  prompt: string;
  accessToken: string | null;
  onComplete: (id: string, results: any) => void;
  onError: (id: string, error: string) => void;
}) {
  const hasRunRef = useRef(false);

  useEffect(() => {
    if (hasRunRef.current || !accessToken) return;
    hasRunRef.current = true;

    const run = async () => {
      try {
        const zeitRes = await fetch("/api/v2/admin/seed-page/zeitgeist", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({}),
        });
        const zeitData = await zeitRes.json();
        const zeitgeistContext = zeitData?.data?.zeitgeist_context || "";

        const body: Record<string, any> = {
          ...seedParams,
          podcast_id: podcastId,
          zeitgeist_context: zeitgeistContext,
          ...(prompt ? { prompt_override: prompt } : {}),
        };

        const res = await fetch(seedEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify(body),
        });
        const data = await res.json();

        if (!res.ok || !data.success) throw new Error(data.message || data.error || "Seeding failed");
        onComplete(taskId, data.data);
      } catch (err) {
        onError(taskId, err instanceof Error ? err.message : "Seeding failed");
      }
    };

    run();
  }, [taskId, accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

function FloatingSeedButton({
  task,
  onClick,
  onDismiss,
}: {
  task: BackgroundSeedTask;
  onClick: () => void;
  onDismiss?: () => void;
}) {
  return (
    <button
      onClick={task.status !== "seeding" ? onClick : undefined}
      className={`flex items-center gap-2.5 pl-3 pr-2 py-2 rounded-lg border shadow-lg text-sm transition-colors ${
        task.status === "complete"
          ? "bg-white dark:bg-gray-900 border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 cursor-pointer"
          : task.status === "error"
          ? "bg-white dark:bg-gray-900 border-destructive/30 hover:bg-red-50 dark:hover:bg-red-900/10 cursor-pointer"
          : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 cursor-default"
      }`}
    >
      {task.status === "seeding" && <Loader2 className="w-4 h-4 animate-spin text-amber-500 shrink-0" />}
      {task.status === "complete" && (
        <span className="w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
          <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
        </span>
      )}
      {task.status === "error" && <AlertCircle className="w-4 h-4 text-destructive shrink-0" />}

      <div className="flex flex-col items-start min-w-0">
        <span className="font-medium text-gray-900 dark:text-white text-xs leading-tight">{task.title}</span>
        {task.status === "seeding" && <span className="text-[10px] text-gray-400 dark:text-gray-500 leading-tight">Seeding…</span>}
        {task.status === "complete" && <span className="text-[10px] text-emerald-600 dark:text-emerald-400 leading-tight">Tap to review</span>}
        {task.status === "error" && <span className="text-[10px] text-destructive leading-tight">Failed</span>}
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDismiss(); }}
          className="ml-1 p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------

/**
 * NOTE ON WHAT IS *NOT* HERE. `initialPodcastLinks`, `initialTopNominees` and
 * `initialTopTopics` used to be props AND cache seeds — the same rows
 * serialized into the HTML twice. Everything this component needs from them it
 * now reads from the hydrated query cache (which is populated before the server
 * render, via _app's HydrationBoundary), so the payload carries one copy.
 * `initialHeroStats` stays: three scalars used as fallback counts, not a list.
 */
interface V3PodcastPageProps {
  podcast: Podcast;
  initialUrl?: string;
  shareImageUrl?: string;
  initialTotalVoteCount?: number;
  initialHeroStats?: PodcastHeroStats;
  onSeedPage?: () => void;
  onSeedSuccess?: (data: import("@/components/admin/SeedPageModal/SeedPageModal").SeedPageSuccessData) => void;
  onPageConfigChange?: (config: PodcastPageConfig | null) => void;
  onPodcastUpdate?: (partial: Partial<Podcast>) => void;
  onMutatePodcast?: () => void;
}

export function V3PodcastPage({ podcast, initialUrl, shareImageUrl, initialTotalVoteCount, initialHeroStats, onSeedPage, onSeedSuccess, onPageConfigChange, onPodcastUpdate, onMutatePodcast }: V3PodcastPageProps) {
  const { userSignedIn, userInfo } = useAuthState();
  const queryClient = useQueryClient();

  // SSR-hydrated bundle "top_fans" leaderboard (podcastPageKeys.topFans).
  //
  // A REAL QUERY, not a queryClient.getQueryData() peek: the peek was a
  // one-shot snapshot taken during render, so it never re-read after an
  // invalidation or a setQueryData and the leaderboard silently froze. This is
  // the same entry, subscribed to.
  //
  // GET /api/v2/podcasts/[id]/top-fans backs this now (same aggregate the SSR
  // bundle computes, over ALL of the podcast's nomination_signatures — see that
  // route's doc comment), so an invalidation of this key after a nomination
  // vote actually has something to refetch — it used to be `enabled: false`
  // with `staleTime: Infinity` because no such endpoint existed yet, which made
  // an invalidation here a no-op. Gated on EITHER of the two independent flags
  // that read this same data: the "top_fans" page_config SECTION (the full
  // leaderboard) and heroConfig.show_top_fans (the hero's 3-row preview card)
  // — mirrors get_podcast_page_bundle's v_compute_top_fans (that OR is what
  // decides whether the bundle's "top_fans" key is present at all), so a
  // podcast with only the hero card enabled still gets a populated seed/query
  // instead of the card rendering with no data. With both off, nothing fetches.
  const showTopFans = useMemo(() => {
    const sections = podcast.page_config?.sections;
    const entry = Array.isArray(sections) ? sections.find((s) => s?.id === "top_fans") : undefined;
    const sectionVisible = entry && typeof entry.visible === "boolean"
      ? entry.visible
      : DEFAULT_V3_SECTIONS.find((s) => s.id === "top_fans")?.visible ?? false;
    return sectionVisible || podcast.page_config?.hero?.show_top_fans === true;
  }, [podcast.page_config]);
  const { data: bundleTopFans } = useQuery<TopFan[]>({
    queryKey: podcastPageKeys.topFans(podcast.id),
    queryFn: () =>
      fetch(`/api/v2/podcasts/${podcast.id}/top-fans?limit=10`)
        .then((r) => r.json())
        .then((j) => (j?.success ? (j.data ?? []) : [])),
    enabled: !!podcast.id && showTopFans,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  const [activeSection, setActiveSection] = useState("hero");
  const activeSectionRef = useRef("hero");
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const scrollIgnoreRef = useRef(false);
  const scrollIgnoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Host image
  const primaryHostHandle = podcast.hosts?.[0]?.x_handle ?? null;
  const hostHandleForSearch = primaryHostHandle
    ? (primaryHostHandle.startsWith("@") ? primaryHostHandle : `@${primaryHostHandle}`)
    : null;
  const { data: hostProfileData } = useSWR(
    hostHandleForSearch ? `/api/v2/profiles/search?x_handle=${encodeURIComponent(hostHandleForSearch)}` : null,
    fetcher,
    { revalidateOnFocus: false }
  );
  const hostImageUrl = hostProfileData?.data?.[0]?.image_url;

  // Modal state
  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [showUniversalShare, setShowUniversalShare] = useState(false);
  const [universalShareNominee, setUniversalShareNominee] = useState<VoteResult | undefined>(undefined);
  const [universalSharePodcast, setUniversalSharePodcast] = useState(false);
  const [universalShareTopic, setUniversalShareTopic] = useState<ShapeResult | undefined>(undefined);
  const [universalShareEpisode, setUniversalShareEpisode] = useState<EpisodeResult | undefined>(undefined);
  const [universalShareContributor, setUniversalShareContributor] = useState<ContributorResult | undefined>(undefined);
  const [universalShareHighlight, setUniversalShareHighlight] = useState<HighlightResult | undefined>(undefined);
  const [shareContext, setShareContext] = useState<ShareContext | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"suggest" | "vote" | "favorite" | null>(null);
  const [topicsInitialText, setTopicsInitialText] = useState<string | undefined>();
  const [atomicTopicsOpen, setAtomicTopicsOpen] = useState(false);
  const [pinnedTopic, setPinnedTopic] = useState<Topic | null>(null);
  const [pinnedNomination, setPinnedNomination] = useState<PodcastNomination | null>(null);

  // Favorite
  const { isFavorited, isLoading: favoriteLoading, toggleFavorite } = usePodcastFavorite(podcast.id);

  // Nominations — SSR-hydrated via podcastPageKeys.nominations (see
  // getServerSideProps' infinitePageOf seed); useInfiniteQuery owns page
  // accumulation and dedup itself, so no manual page state/effect is needed.
  const {
    nominations,
    isLoading: nominationsLoading,
    hasNextPage: hasMoreNominations,
    isFetchingNextPage: isFetchingMoreNominations,
    fetchNextPage: fetchNextNominationsPage,
    refetch: mutateNominations,
    pledgeSummary,
  } = usePodcastNominationsInfinite({
    podcastId: podcast.id,
    limit: ITEMS_PER_PAGE,
    includeNominee: true,
    includeVotes: true,
    limitVotes: 4,
    sortBy: "votes",
  });

  // Reset local state when navigating to a different podcast via client-side routing
  useEffect(() => {
    setTopicsTotalCount(initialHeroStats?.questionsCovered ?? 0);
    setTopicsRefreshTrigger((t) => t + 1);
  }, [podcast.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Topics — V3TopicsQuestions is self-contained; parent only needs hero previews + stats count + refresh trigger.
  const [topicsTotalCount, setTopicsTotalCount] = useState(initialHeroStats?.questionsCovered ?? 0);
  const [topicsRefreshTrigger, setTopicsRefreshTrigger] = useState(0);

  // Activity — SSR-hydrated via podcastPageKeys.activityFeed. The limit is part
  // of that key, so it comes from the shared constant getServerSideProps also
  // assembles the feed with; a local `30` here would be a second copy able to
  // drift and quietly miss the seed.
  const { activities: rawActivities } = usePodcastActivity({
    podcastId: podcast.id,
    limit: PODCAST_ACTIVITY_LIMIT,
  });
  const activities = useMemo(() => mapActivityToV3Activity(rawActivities), [rawActivities]);
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  // Episodes — fetched here for spotlight fallback; primary source is featured_episode_snapshot in page_config.
  // SSR-hydrated (podcastPageKeys.episodes) so first paint has real episodes, no skeleton flash.
  const { episodes: rssEpisodes, isLoading: episodesLoading } = useRssEpisodesInfinite({
    podcastId: podcast.id,
    feedUrl: podcast.feed_url,
    limit: 12,
    enabled: !!podcast.feed_url,
  });

  // The separate SWR fetch of asset_type=link is GONE. `useEmbeddedMediaInfinite`
  // below already fetches media+link MERGED from the same endpoint and is
  // SSR-seeded; the link-only SWR call re-fetched the very same rows into a
  // second cache under a second library, fed by an `initialPodcastLinks` prop
  // that getServerSideProps produced by splitting the merged bundle back apart.
  // Nothing read its result any more either — the public "Dive Deeper" render
  // was retired, so its only remaining role was a mutate() next to the
  // refetchHighlights() that now covers it. If a caller needs just the links,
  // derive them: communityHighlights.filter((m) => m.asset_type === "link").

  // Community Highlights — SSR-hydrated via podcastPageKeys.media (merged
  // 'media'+'link' asset types, see GOTCHA 3). Passed down to
  // CommunityHighlightsV2 as an override so it renders the merged, paginated
  // list instead of its own single-asset-type useEmbeddedMedia fetch.
  const {
    media: communityHighlights,
    hasNextPage: hasMoreHighlights,
    isFetchingNextPage: isFetchingMoreHighlights,
    fetchNextPage: fetchNextHighlightsPage,
    refetch: refetchHighlights,
  } = useEmbeddedMediaInfinite({
    podcastId: podcast.id,
    limit: ITEMS_PER_PAGE,
    showOnPodcast: true,
    showOnNomination: false,
  });

  // Stats — seeded with the SSR-hydrated counts (initialHeroStats) so the hero
  // stat cards render real numbers in the server HTML instead of 0 before the
  // client-side fetch resolves (SEO crawlers only ever see the SSR pass).
  const {
    count: totalSignaturesCount,
    isLoading: signaturesCountLoading,
    error: signaturesCountError,
    mutate: mutateSignaturesCount,
  } = usePodcastSignaturesCount({
    podcastId: podcast.id,
    fallbackCount: initialHeroStats?.totalVotes,
  });
  const {
    total: totalNominees,
    isLoading: nomineesCountLoading,
    error: nomineesCountError,
    mutate: mutateNomineesCount,
  } = useNominationFieldCounts({
    podcastId: podcast.id,
    fallbackTotal: initialHeroStats?.guestNominations,
  });

  // The hero stats ("GUEST NOMINATIONS" / "TOTAL VOTES") are backed by the two
  // count hooks above, separately from the nominations list. Revalidate them
  // alongside the list whenever a vote or nomination is added, or the numbers
  // stay stale until the next focus/reconnect (BLD-2233).
  const refreshStatCounts = useCallback(() => {
    mutateSignaturesCount();
    mutateNomineesCount();
  }, [mutateSignaturesCount, mutateNomineesCount]);

  // Single chokepoint for "a nomination vote or a new nomination just
  // happened" — every call site that used to run `mutateNominations();
  // refreshStatCounts();` on its own now goes through here, so a vote changing
  // the Featured Fans leaderboard (podcastPageKeys.topFans) isn't a case
  // someone has to remember to add at each of the 4 places this fires.
  const refreshAfterNominationOrVote = useCallback(() => {
    mutateNominations();
    refreshStatCounts();
    queryClient.invalidateQueries({ queryKey: podcastPageKeys.topFans(podcast.id) });
  }, [mutateNominations, refreshStatCounts, queryClient, podcast.id]);

  // Admin controls, off while the admin is viewing the page as a fan.
  const { isAdmin: adminControls } = useIsAdmin();
  const isAdmin = !!(userSignedIn && adminControls);
  // The hub's Tools section opens the pencil's own modals — the pencil hands us
  // its host on mount. `setState` is the stable identity the prop requires.
  const [adminToolHost, setAdminToolHost] = useState<HubToolHost | null>(null);
  const adminHubEntity = useMemo(
    () => podcastHubEntity({ id: podcast.id, slug: podcast.slug, name: podcast.name, imageUrl: podcast.image_url }),
    [podcast.id, podcast.slug, podcast.name, podcast.image_url],
  );
  const { accessToken } = useAccessToken();

  // Hero top topics — small standalone list (top 3 user-sourced by votes),
  // unaffected by filter changes in the topics section below.
  //
  // SSR-SEEDED (topicsKeys.hero, anonymous entry) from the bundle's own
  // `hero_topics` key. It used to be an inline ad-hoc key with a 60s staleTime
  // and no seed, so this element cold-fetched on every load and every crawler
  // saw it empty. Cache shape is Topic[] — the unwrapped list, so the seed is
  // the same thing the fetch resolves to.
  //
  // GATED on the same flag V3Hero tests before rendering the cards
  // (heroConfig?.show_topics_questions === true, default off per
  // DEFAULT_V3_HERO) and the same flag get_podcast_page_bundle gates its
  // `hero_topics` key on. Ungated, a podcast with the cards switched off still
  // paid for this request on every load to fill a list nothing renders.
  const showHeroTopics = podcast.page_config?.hero?.show_topics_questions === true;
  const { data: heroTopicsData, isLoading: heroTopicsLoading } = useQuery<Topic[]>({
    queryKey: topicsKeys.hero(podcast.id, accessToken),
    queryFn: () =>
      fetch(`/api/v2/topics?podcast_id=${podcast.id}&source=user&sort=most_upvoted&limit=3&page=1`, {
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      })
        .then((r) => r.json())
        .then((j) => j?.data?.topics ?? []),
    enabled: !!podcast.id && showHeroTopics,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  const heroTopTopics = useMemo(
    () => mapTopicsToV3Topics(heroTopicsData ?? []),
    [heroTopicsData],
  );

  // Read-only view of the SSR-seeded merged topics list, for the crawlable
  // <sr-only> summary at the bottom of the page. `enabled: false` makes this a
  // pure cache read — it never fetches; ShapeDiscussionSection's "All" tab
  // owns the real query on this exact same key, so this is one extra
  // subscriber to an entry that already exists, not a second request.
  //
  // This is what replaces the old `initialTopTopics` prop: the same rows were
  // being serialized once into the query cache and again into props.
  // `sort` and `limit` (and the ABSENCE of a `type` filter) must match the seed
  // and ShapeDiscussionSection's "All" query exactly — they are cache-key
  // inputs, so a mismatch here would subscribe to an entry nobody ever writes
  // and the crawlable summary would be empty.
  const { topics: ssrTopics } = useTopicsInfinite({
    podcastId: podcast.id,
    sort: "most_upvoted",
    limit: TOPICS_PAGE_SIZE,
    enabled: false,
  });
  // Capped: this block exists so a crawler can read the list, not so the whole
  // topic table ships as invisible markup.
  const ssrCrawlableTopics = useMemo(
    () => ssrTopics.slice(0, 20),
    [ssrTopics],
  );
  const { mutate: swrMutate } = useSWRConfig();
  // Derive from podcast prop so parent updates (e.g. after seed save) propagate without reload
  const pageConfig = podcast.page_config ?? null;

  // The show's pd.jpg is ensured on the server (services/shareImages); this parked
  // Pages copy no longer mints it in the browser.

  // Admin editing state
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [isSavingDescription, setIsSavingDescription] = useState(false);
  const [isSavingCategories, setIsSavingCategories] = useState(false);
  const [socialLinksModalOpen, setSocialLinksModalOpen] = useState(false);
  const [featuredPickerOpen, setFeaturedPickerOpen] = useState(false);
  const [featuredPickerMode, setFeaturedPickerMode] = useState<"episode-only" | "insights-only" | "ai-seed">("episode-only");
  const [featuredDropdownOpen, setFeaturedDropdownOpen] = useState(false);
  const [deepDiveModalOpen, setDeepDiveModalOpen] = useState(false);
  const [similarPodsModalOpen, setSimilarPodsModalOpen] = useState(false);
  const [bulkTopicsOpen, setBulkTopicsOpen] = useState(false);
  // Section seed dialog states
  const [clipsSeedOpen, setClipsSeedOpen] = useState(false);
  const [categorySeedOpen, setCategorySeedOpen] = useState(false);
  const [deepDiveSeedOpen, setDeepDiveSeedOpen] = useState(false);
  const [similarPodsSeedOpen, setSimilarPodsSeedOpen] = useState(false);
  // Section seed initial results (for review mode from background tasks)
  const [clipsInitialResults, setClipsInitialResults] = useState<any>(undefined);
  const [categoryInitialResults, setCategoryInitialResults] = useState<any>(undefined);
  const [deepDiveInitialResults, setDeepDiveInitialResults] = useState<any>(undefined);
  // Section edit popovers
  const [diveDeeperEditOpen, setDiveDeeperEditOpen] = useState(false);
  const [similarPodsEditOpen, setSimilarPodsEditOpen] = useState(false);
  // Clips manual add modal
  const [clipsManualOpen, setClipsManualOpen] = useState(false);
  // Background seed tasks
  const [backgroundSeedTasks, setBackgroundSeedTasks] = useState<BackgroundSeedTask[]>([]);
  // Featured picker minimized state
  const [featuredPickerMinimized, setFeaturedPickerMinimized] = useState(false);
  // Featured episode AI seed minimized state
  const [featuredAiMinimized, setFeaturedAiMinimized] = useState(false);
  // Section seed dialog minimized states
  const [clipsSeedMinimized, setClipsSeedMinimized] = useState(false);
  const [categorySeedMinimized, setCategorySeedMinimized] = useState(false);
  const [deepDiveSeedMinimized, setDeepDiveSeedMinimized] = useState(false);
  // Section seed dialog seeding statuses (for floating button icons)
  const [clipsSeedStatus, setClipsSeedStatus] = useState<"idle" | "seeding" | "complete" | "error">("idle");
  const [categorySeedStatus, setCategorySeedStatus] = useState<"idle" | "seeding" | "complete" | "error">("idle");
  const [deepDiveSeedStatus, setDeepDiveSeedStatus] = useState<"idle" | "seeding" | "complete" | "error">("idle");

  const handleDescriptionSave = useCallback(async (description: string) => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }
    setIsSavingDescription(true);
    try {
      const res = await fetch(`/api/v2/podcasts?id=${podcast.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ description, hero_description: description }),
      });
      if (res.ok) {
        toast({ title: "Description updated" });
        onPodcastUpdate?.({ description, hero_description: description });
        onMutatePodcast?.();
      } else {
        const data = await res.json();
        toast({ variant: "destructive", title: data.error || "Failed to update description" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to update description" });
    } finally {
      setIsSavingDescription(false);
    }
  }, [accessToken, podcast.id]);

  const handleTitleSave = useCallback(async (name: string) => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      toast({ variant: "destructive", title: "Title cannot be empty" });
      return;
    }
    setIsSavingTitle(true);
    try {
      const res = await fetch(`/api/v2/podcasts?id=${podcast.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.ok) {
        toast({ title: "Title updated" });
        onPodcastUpdate?.({ name: trimmed });
        onMutatePodcast?.();
      } else {
        const data = await res.json().catch(() => ({}));
        toast({ variant: "destructive", title: data.error || "Failed to update title" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to update title" });
    } finally {
      setIsSavingTitle(false);
    }
  }, [accessToken, podcast.id]);

  const handleCategoriesSave = useCallback(async (categories: string[]) => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }
    setIsSavingCategories(true);
    try {
      const res = await fetch(`/api/v2/podcasts?id=${podcast.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ categories }),
      });
      if (res.ok) {
        onPodcastUpdate?.({ categories });
        onMutatePodcast?.();
        toast({ title: "Categories updated" });
      } else {
        const data = await res.json();
        toast({ variant: "destructive", title: data.error || "Failed to update categories" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to update categories" });
    } finally {
      setIsSavingCategories(false);
    }
  }, [accessToken, podcast.id]);

  const featuredGuids = useMemo(() => pageConfig?.featured_episode_guids ?? [], [pageConfig]);

  // Mapped data
  const podcastMeta = useMemo(() => mapPodcastToV3Meta(podcast, hostImageUrl), [podcast, hostImageUrl]);
  const stats = useMemo(
    () =>
      mapToV3Stats(
        totalNominees ?? 0,
        totalSignaturesCount ?? 0,
        topicsTotalCount,
        0
      ),
    [totalNominees, totalSignaturesCount, topicsTotalCount]
  );
  const serverV3Nominees = useMemo(() => {
    const serverNominees = mapNominationsToV3Nominees(nominations, podcast.categories ?? []);
    if (!pinnedNomination) return serverNominees;

    // x_handle is empty/null for X-less nominees — match on slug first.
    const rawHandle = pinnedNomination.x_handle || null;
    const xHandle = rawHandle
      ? rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`
      : "";
    const pinnedSlug = pinnedNomination.slug ?? null;

    // If server already returned the nomination, move it to front with isNew
    const idx = serverNominees.findIndex((n) =>
      pinnedSlug ? n.slug === pinnedSlug : !!xHandle && n.xHandle === xHandle,
    );
    if (idx !== -1) {
      const found = { ...serverNominees[idx], isNew: true };
      return [found, ...serverNominees.filter((_, i) => i !== idx)];
    }

    // Not yet in server data — build from the captured nomination object
    const name = pinnedNomination.nominee
      ? [pinnedNomination.nominee.first_name, pinnedNomination.nominee.last_name]
          .filter(Boolean).join(" ") || rawHandle || "Guest"
      : rawHandle || "Guest";
    // Category derived on read (not from votes[].field) — same rule as the mapper.
    const pinnedCategories = resolveNominationCategories(
      podcast.categories ?? [],
      pinnedNomination.nominee?.categories,
    );
    const pinnedV3: V3Nominee = {
      rank: 0,
      name,
      xHandle,
      slug: pinnedSlug,
      image: pinnedNomination.image_url ?? pinnedNomination.nominee?.image_url ?? "",
      field: pinnedCategories.length > 0 ? getCategoryLabel(pinnedCategories[0]) : "",
      categories: pinnedCategories,
      voteCount: pinnedNomination.votes_count ?? 1,
      topicCount: 0,
      trendDirection: "stable",
      trendDelta: 0,
      nominationStatus: pinnedNomination.status,
      statusUrl: pinnedNomination.status_url ?? null,
      statusNote: pinnedNomination.status_note ?? null,
      isNew: true,
    };
    return [pinnedV3, ...serverNominees];
  }, [nominations, pinnedNomination, podcast.categories]);

  // A vote cast anywhere on this page (Spin, Swipe, the board's own buttons) lands on the board at once: the row's
  // count steps up and it glows, then the list refetches. A vote that started a nomination adds its row up front.
  const serverV3NomineesRef = useRef(serverV3Nominees);
  serverV3NomineesRef.current = serverV3Nominees;
  const { voted: justVoted, glowKey: voteGlowKey } = useJustVoted({
    keyOf: (cast) => (cast.podcastId === podcast.id ? cast.nomineeSlug ?? cast.nomineeXHandle : null),
    countOf: (key) => serverV3NomineesRef.current.find((n) => nomineeKey(n) === key)?.voteCount ?? null,
    refresh: refreshAfterNominationOrVote,
  });
  // Votes here are the signed-in fan's, so they join the row's fans the moment the vote lands (not "No fans yet").
  const meAsVoter = useMemo<V3NomineeVoter | null>(() => {
    if (!userInfo) return null;
    const handle = userInfo.x_handle ? (userInfo.x_handle.startsWith("@") ? userInfo.x_handle : `@${userInfo.x_handle}`) : "";
    const name = [userInfo.first_name, userInfo.last_name].filter(Boolean).join(" ") || userInfo.username || handle || "Fan";
    return { name, handle, avatar: userInfo.image_url ?? "", source: "app" };
  }, [userInfo]);
  const v3Nominees = useMemo(
    () => withJustVoted(serverV3Nominees, justVoted, meAsVoter),
    [serverV3Nominees, justVoted, meAsVoter]
  );

  // Featured Fans leaderboard: from the bundle's dedicated "top_fans" key
  // (grouped over ALL of this podcast's nomination_signatures server-side),
  // NOT derived from the paginated `nominations` array — see
  // mapTopFansToV3Contributors' doc comment for why that would undercount.
  const v3Contributors = useMemo(() => mapTopFansToV3Contributors(bundleTopFans ?? []), [bundleTopFans]);
  const spotlightEpisode = useMemo(() => {
    const featuredGuid = featuredGuids[0];
    // Use snapshot stored in page_config first — avoids depending on a limited RSS fetch
    const snapshot = pageConfig?.featured_episode_snapshot;
    const episode =
      featuredGuid && snapshot?.guid === featuredGuid
        ? snapshot
        : featuredGuid
          ? (rssEpisodes?.find((ep) => ep.guid === featuredGuid) ?? rssEpisodes?.[0])
          : rssEpisodes?.[0];
    if (!episode) return null;
    const base = mapFirstEpisodeToSpotlight(episode, podcast.image_url ?? "");
    // Merge seeded spotlight_data from page_config if available
    const seeded = pageConfig?.spotlight_data;
    if (seeded) {
      return {
        ...base,
        insights: seeded.insights.length > 0 ? seeded.insights : base.insights,
        unansweredQuestions: seeded.unansweredQuestions.length > 0 ? seeded.unansweredQuestions : base.unansweredQuestions,
      };
    }
    return base;
  }, [rssEpisodes, podcast.image_url, featuredGuids, pageConfig?.featured_episode_snapshot, pageConfig?.spotlight_data]);

  // The show, as the share section's subject. The id is what the share event is
  // grouped by and the slug is the URL, so without both there is nothing
  // honest to offer and the section renders nothing.
  const shareSubject = useMemo<ShareSubject | null>(
    () =>
      podcast.id && podcast.slug
        ? {
            kind: "podcast",
            podcastId: podcast.id,
            slug: podcast.slug,
            name: podcast.name,
            imageUrl: podcast.image_url,
            hostXHandle: podcast.hosts?.[0]?.x_handle ?? null,
          }
        : null,
    [podcast.id, podcast.slug, podcast.name, podcast.image_url, podcast.hosts],
  );

  // The saved layout merged with the section defaults: the same rows the admin Layout card edits, so the page and
  // the card cannot disagree about a section the saved layout predates.
  const orderedSections = useMemo(
    () => buildPodcastLayoutRows(pageConfig?.sections).filter((s) => s.visible),
    [pageConfig]
  );

  const guestsLeaderboardVisible = orderedSections.some((s) => s.id === "guest_suggestions");
  // The hero's activity-feed setting, now read by the live band: the saved hero_sections order when there is
  // one, the older show_activity_feed flag otherwise (the same precedence V3Hero applies).
  const heroSections = pageConfig?.hero?.hero_sections;
  const heroActivityVisible = heroSections?.length
    ? heroSections.find((sec) => sec.id === "activity_feed")?.visible !== false
    : pageConfig?.hero?.show_activity_feed !== false;
  // Kairon's own section toggle decides once an admin has set it; until then a page that hid the feed through the
  // older hero setting keeps it hidden.
  const kaironSet = (pageConfig?.sections ?? []).some((sec) => sec.id === "activity_chiron");
  const kaironOn = kaironSet || heroActivityVisible;
  const topNominees = useMemo(() => pickTopThree(v3Nominees, (n) => n.voteCount, (n) => n.rank), [v3Nominees]);

  const v3Sections = useMemo(() => {
    const navSections = orderedSections
      .map((s) => BASE_SECTIONS_MAP.get(CONFIG_TO_DOM_ID[s.id] ?? ""))
      .filter((s): s is V3Section => {
        if (!s) return false;
        if (s.id === "spotlight" && !spotlightEpisode) return false;
        if (s.id === "community" && v3Contributors.length === 0) return false;
        return true;
      });
    return [BASE_SECTIONS_MAP.get("hero")!, ...navSections];
  }, [orderedSections, spotlightEpisode, v3Contributors.length]);

  // Scroll-based section tracking — works on both desktop and mobile.
  //
  // Why not IntersectionObserver: IO only fires on threshold crossings, so tall sections
  // (e.g. 12-episode grid) whose max intersection ratio stays between thresholds never get
  // a callback and stay unhighlighted indefinitely.
  //
  // Why capture:true on window: AppShell sets body[app-shell-enabled] which locks body
  // scroll; on mobile the md:hidden wrapper div becomes the actual scroll container.
  // Scroll events don't bubble, but they ARE dispatched during the capture phase, so
  // window.addEventListener(..., { capture: true }) catches them from any element.
  //
  // Why offsetParent check: AppShell renders {children} in BOTH the desktop shell (hidden
  // md:block) and the mobile wrapper (md:hidden) when the user is logged in. Each renders
  // a separate V3PodcastPage instance. The hidden desktop instance's section elements have
  // offsetParent === null (inside a display:none container) and getBoundingClientRect()
  // returns zeros. Filtering them out ensures we only measure the visible sections.
  useEffect(() => {
    const updateActiveSection = () => {
      if (scrollIgnoreRef.current) return;
      // Active section = the section whose top has most recently passed 1/3 of the viewport.
      const refLine = window.innerHeight / 3;
      let bestId = "hero";
      let bestTop = -Infinity;
      sectionRefs.current.forEach((el, id) => {
        // Skip elements inside a display:none subtree (e.g. hidden desktop shell on mobile).
        if (!el.offsetParent) return;
        const top = el.getBoundingClientRect().top;
        if (top <= refLine && top > bestTop) {
          bestTop = top;
          bestId = id;
        }
      });
      if (bestId !== activeSectionRef.current) {
        activeSectionRef.current = bestId;
        setActiveSection(bestId);
      }
    };

    // Desktop: also listen directly on the app-shell scroll container.
    const desktopEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const desktopContainer = desktopEl && desktopEl.clientHeight > 0 ? desktopEl : null;
    desktopContainer?.addEventListener("scroll", updateActiveSection, { passive: true });

    // Mobile + universal fallback: capture phase catches scroll from any inner container,
    // including the md:hidden AppShell wrapper div which doesn't bubble its scroll events.
    window.addEventListener("scroll", updateActiveSection, { passive: true, capture: true });

    updateActiveSection();
    return () => {
      desktopContainer?.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("scroll", updateActiveSection, true);
    };
  }, []);

  const registerRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) {
      sectionRefs.current.set(id, el);
    } else {
      sectionRefs.current.delete(id);
    }
  }, []);

  const handleSectionClick = useCallback((sectionId: string) => {
    const el = sectionRefs.current.get(sectionId);
    if (!el) return;

    // Immediately highlight the tapped tab and suppress scroll-driven updates for the
    // duration of the smooth scroll animation so intermediate sections don't steal focus.
    activeSectionRef.current = sectionId;
    setActiveSection(sectionId);
    scrollIgnoreRef.current = true;
    if (scrollIgnoreTimerRef.current) clearTimeout(scrollIgnoreTimerRef.current);
    scrollIgnoreTimerRef.current = setTimeout(() => {
      scrollIgnoreRef.current = false;
    }, 800);

    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const container = scrollEl && scrollEl.clientHeight > 0 ? scrollEl : null;
    if (container) {
      const stickyOffset = 140;
      const offsetTop =
        el.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        stickyOffset;
      container.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const engage = useNominateFlow();
  useEngageHashTrigger({
    enabled: Boolean(podcast),
    podcast: podcast ?? null,
    open: engage.open,
  });
  const handleSuggestGuest = useCallback(() => {
    engage.open({
      intent: ENGAGE_INTENTS.SUGGEST_GUEST,
      context: podcast.id,
      startStep: "vote",
      requireAuth: true,
      initialPodcast: podcast,
      // Pin the just-voted nominee to the top of the leaderboard with a
      // "New" badge (rank 0 / isNew via the v3Nominees memo) and refresh the
      // SWR cache so the server-side rank settles in. Mirrors the legacy
      // GuestSuggestionModalV2 onSuccess path so suggesting a guest still
      // produces visible feedback in the leaderboard.
      onAutoVoteSuccess: (speaker) => {
        // X-less nominees have no handle — identify by slug instead, and
        // always refresh the SWR cache so the new vote surfaces.
        if (speaker.x_handle || speaker.slug) {
          setPinnedNomination({
            podcast_id: podcast.id,
            x_handle: speaker.x_handle || "",
            slug: speaker.slug ?? null,
            status: "accepted",
            votes_count: 1,
            image_url: speaker.image_url,
            nominee: {
              x_handle: speaker.x_handle,
              slug: speaker.slug,
              first_name: speaker.first_name,
              last_name: speaker.last_name,
              image_url: speaker.image_url,
            },
          });
        }
        refreshAfterNominationOrVote();
      },
    });
  }, [engage, podcast, refreshAfterNominationOrVote]);

  const handleSuggestTopic = useCallback(() => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setTopicsInitialText(undefined);
    setAtomicTopicsOpen(true);
  }, [userSignedIn]);

  const handleAskQuestion = useCallback(
    (questionText: string) => {
      if (!userSignedIn) {
        setShowAuthDialog(true);
        return;
      }
      setTopicsInitialText(questionText);
      setAtomicTopicsOpen(true);
    },
    [userSignedIn]
  );

  // EngageModal-driven share for the nomination leaderboard. Opens directly
  // at the Rally step in single-step mode.
  const engageShare = useEngageShare(engage.open);
  const handleLeaderboardShare = useCallback((context: ShareContext) => {
    if (context.type !== "nominee") {
      // Fall back to the existing share modal for non-nominee items.
      handleShareRef.current(context);
      return;
    }
    const [firstName, ...rest] = context.name.split(" ");
    const speaker: UserIdentity = {
      id: context.xHandle,
      first_name: firstName || undefined,
      last_name: rest.join(" ") || undefined,
      x_handle: context.xHandle.replace(/^@/, ""),
      image_url: context.imageUrl,
      fields: context.field ? [context.field] : [],
    };
    engageShare.trigger({ speaker, podcast });
  }, [engageShare, podcast]);

  // Forward ref to handleShare (declared below) so the leaderboard fallback
  // can reach it without forcing a circular dependency.
  const handleShareRef = React.useRef<(context: ShareContext) => void>(() => {});

  const handleShare = useCallback((context: ShareContext) => {
    if (context.type === "nominee") {
      const [firstName, ...rest] = context.name.split(" ");
      setUniversalShareNominee({
        nominee: {
          id: context.xHandle,
          first_name: firstName,
          last_name: rest.join(" ") || undefined,
          x_handle: context.xHandle.replace("@", ""),
          image_url: context.imageUrl,
          fields: context.field ? [context.field] : [],
        },
        votesCount: context.voteCount,
      });
      setShowUniversalShare(true);
    } else if (context.type === "topic") {
      setUniversalShareTopic({
        items: [{
          topicText: context.text,
          topicType: context.topicType,
          topicAction: "upvoted",
          upvotes: context.upvotes,
        }],
        speakerXHandle: null,
      });
      setShowUniversalShare(true);
    } else if (context.type === "spotlight" || context.type === "episode") {
      setUniversalShareEpisode({ title: context.title, guestName: context.guestName, date: context.date, duration: context.duration });
      setShowUniversalShare(true);
    } else if (context.type === "contributor") {
      setUniversalShareContributor({ name: context.name, handle: context.handle, points: context.points, rank: context.rank, badge: context.badge });
      setShowUniversalShare(true);
    } else if (context.type === "highlight") {
      setUniversalShareHighlight({ mediaType: context.mediaType, title: context.title });
      setShowUniversalShare(true);
    } else {
      setShareContext(context);
    }
  }, []);

  // Keep the ref pointed at the latest handleShare for the leaderboard fallback path.
  React.useEffect(() => {
    handleShareRef.current = handleShare;
  }, [handleShare]);

  const handlePodcastShare = useCallback(() => {
    setUniversalSharePodcast(true);
    setShowUniversalShare(true);
  }, []);

  const handleFavoriteClick = useCallback(() => {
    if (!userSignedIn) {
      setPendingAction("favorite");
      setShowAuthDialog(true);
      return;
    }
    toggleFavorite(podcast.name);
  }, [userSignedIn, toggleFavorite, podcast.name]);

  const pendingSubmitRef = useRef<(() => Promise<void>) | null>(null);

  const handleNeedAuthForSubmit = useCallback((submitFn: () => Promise<void>) => {
    pendingSubmitRef.current = submitFn;
    setPendingAction("suggest");
    setShowAuthDialog(true);
  }, []);

  const handleAuthComplete = useCallback(
    async (result?: unknown) => {
      setShowAuthDialog(false);
      if (result && pendingAction === "suggest" && pendingSubmitRef.current) {
        await pendingSubmitRef.current();
        pendingSubmitRef.current = null;
      } else if (result && pendingAction === "favorite") {
        toggleFavorite(podcast.name);
      }
      setPendingAction(null);
    },
    [pendingAction, toggleFavorite, podcast.name]
  );

  const handleSuggestionSuccess = useCallback((nomination: PodcastNomination) => {
    setShowSuggestionModal(false);
    setPinnedNomination(nomination);
    refreshAfterNominationOrVote();
  }, [refreshAfterNominationOrVote]);

  const handleVoteComplete = useCallback((result: VoteResult) => {
    const { nominee, votesCount } = result;
    setPinnedNomination({
      podcast_id: podcast.id,
      x_handle: nominee.x_handle,
      status: "accepted",
      votes_count: votesCount,
      image_url: nominee.image_url,
      nominee: {
        x_handle: nominee.x_handle,
        first_name: nominee.first_name,
        last_name: nominee.last_name,
        image_url: nominee.image_url,
      },
    });
    refreshAfterNominationOrVote();
  }, [podcast.id, refreshAfterNominationOrVote]);

  // First-visit welcome (Brian, 2026-09-28): once on the first podcast page this browser
  // opens. pageWelcomeLogic.ts owns the rules and the copy; usePageWelcome owns the timing.
  // The counts wait for their own fetch: the SSR hero stats read 0 when a stat is hidden,
  // so a seed alone can't say "nobody has voted yet".
  const welcomeCountsSettled = !signaturesCountLoading && !nomineesCountLoading;
  const welcomeVoteCount = welcomeCountsSettled && !signaturesCountError ? totalSignaturesCount ?? null : null;
  const welcomeGuestCount = welcomeCountsSettled && !nomineesCountError ? totalNominees : null;
  const pageWelcome = usePageWelcome({
    kind: "podcast",
    ready: !favoriteLoading && welcomeCountsSettled,
    isAdmin,
    isInvolved: isFavorited,
    voteCount: welcomeVoteCount,
    podcastId: podcast.id,
  });
  const welcomeModel = useMemo(() => {
    if (!pageWelcome.source) return null;
    return buildPodcastWelcome({
      podcastName: podcast.name,
      voteCount: welcomeVoteCount,
      guestCount: welcomeGuestCount,
      askedCount: topicsTotalCount,
      askAvailable: orderedSections.some((sec) => sec.id === "topics_questions"),
      boardAvailable: orderedSections.some((sec) => sec.id === "guest_suggestions"),
      activities,
      nowMs: Date.now(),
    });
  }, [pageWelcome.source, podcast.name, welcomeVoteCount, welcomeGuestCount, topicsTotalCount, orderedSections, activities]);

  const baseUrl =
    initialUrl && typeof initialUrl === "string"
      ? new URL(initialUrl).origin
      : typeof window !== "undefined"
        ? window.location.origin
        : "https://dlogos.xyz";
  const pageUrl = initialUrl || `${baseUrl}/podcasts/${podcast.slug}`;
  const pageTitle = podcast.hero_title ? `${podcast.hero_title} | ${podcast.name}` : `${podcast.name} — dLogos`;
  const pageDescription = stripHtml(podcast.description).slice(0, 160) || `Suggest and vote for guests you want to see on ${podcast.name}.`;
  const pageImage = shareImageUrl || podcast.seo_image_url || podcast.image_url;

  return (
    <TooltipProvider delayDuration={200}>
      <Head>
        <title>{pageTitle}</title>
        <meta key="title" name="title" content={pageTitle} />
        <meta key="description" name="description" content={pageDescription} />
        <link key="canonical" rel="canonical" href={pageUrl} />
        <meta key="og:type" property="og:type" content="website" />
        <meta key="og:url" property="og:url" content={pageUrl} />
        <meta key="og:title" property="og:title" content={pageTitle} />
        <meta key="og:description" property="og:description" content={pageDescription} />
        {pageImage && <meta key="og:image" property="og:image" content={pageImage} />}
        <meta key="twitter:card" name="twitter:card" content="summary_large_image" />
        <meta key="twitter:url" name="twitter:url" content={pageUrl} />
        <meta key="twitter:title" name="twitter:title" content={pageTitle} />
        <meta key="twitter:description" name="twitter:description" content={pageDescription} />
        {pageImage && <meta key="twitter:image" name="twitter:image" content={pageImage} />}
        {podcast.image_url && <link rel="icon" href={podcast.image_url} key="favicon" />}
        {podcast.image_url && <link rel="apple-touch-icon" href={podcast.image_url} key="apple-touch-icon" />}
      </Head>

      {/* Match prototype styling: Community Highlights dark mode + Radix overlay */}
      <style jsx global>{`
        /* Community Highlights: dark mode overrides — match prototype */
        :is(.dark) #highlights button[class*="inline-flex"][class*="border"] {
          background: rgba(255,255,255,0.03) !important;
          backdrop-filter: blur(4px) !important;
          border-color: rgba(255,255,255,0.1) !important;
          color: #a096ab !important;
        }
        :is(.dark) #highlights button[class*="inline-flex"][class*="border"]:hover {
          background: rgba(255,255,255,0.08) !important;
          border-color: rgba(139,92,246,0.4) !important;
          color: #fff !important;
        }
        :is(.dark) #highlights button[class*="ghost"] {
          color: #a096ab !important;
        }
        :is(.dark) #highlights button[class*="ghost"]:hover {
          background: rgba(255,255,255,0.06) !important;
          color: #fff !important;
        }
        :is(.dark) #highlights .flex.gap-1 {
          background: rgba(255,255,255,0.03) !important;
          backdrop-filter: blur(4px) !important;
          border: 1px solid rgba(255,255,255,0.1) !important;
          border-radius: 0.5rem !important;
          padding: 0.25rem !important;
        }
        :is(.dark) #highlights .flex.gap-1 > button {
          color: #7e7287 !important;
          font-size: 0.75rem !important;
          font-weight: 500 !important;
          padding: 0.375rem 0.75rem !important;
          border-radius: 0.375rem !important;
          background: transparent !important;
          box-shadow: none !important;
          transition: color 0.15s !important;
        }
        :is(.dark) #highlights .flex.gap-1 > button:hover {
          color: #d1d5db !important;
        }
        :is(.dark) #highlights .flex.gap-1 > button.bg-white,
        :is(.dark) #highlights .flex.gap-1 > button[class*="dark:bg-gray"] {
          background: rgba(139,92,246,0.15) !important;
          color: rgb(139,92,246) !important;
          box-shadow: none !important;
        }
        :is(.dark) #highlights .flex.justify-center button {
          background: rgba(255,255,255,0.03) !important;
          backdrop-filter: blur(4px) !important;
          border-color: rgba(255,255,255,0.1) !important;
          color: #a096ab !important;
        }
        :is(.dark) #highlights .flex.justify-center button:hover {
          background: rgba(255,255,255,0.08) !important;
          border-color: rgba(139,92,246,0.4) !important;
          color: #fff !important;
        }
        :is(.dark) [data-radix-portal] [data-state] {
          --background: 0 0% 0%;
        }
      `}</style>

      <div className="min-h-screen overflow-x-clip bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
        <V3ClaimBanner podcast={podcast} />

        <V3SectionNav
          sections={v3Sections}
          activeSection={activeSection}
          onSectionClick={handleSectionClick}
          onShare={handlePodcastShare}
          isFavorited={isFavorited}
          onFavoriteClick={handleFavoriteClick}
          favoriteLoading={favoriteLoading}
          backHref="/podcasts"
          adminEdit={isAdmin ? (
            <span className="inline-flex items-center gap-1">
            <AdminEditButton
              context="podcast"
              podcast={{
                id: podcast.id,
                name: podcast.name,
                slug: podcast.slug,
                image_url: podcast.image_url,
                feed_url: podcast.feed_url,
                description: podcast.description,
                host: podcast.host,
                host_x_handle: podcast.hosts?.[0]?.x_handle ?? null,
                categories: podcast.categories,
                social_links: podcast.social_links,
              }}
              pageConfig={pageConfig}
              pageVariant="v3"
              onLayoutSaved={(config) => onPageConfigChange?.(config)}
              onSeedPage={onSeedPage}
              seedPageLabel="Switch to V2"
              onSeedSuccess={onSeedSuccess}
              onPageConfigChange={onPageConfigChange}
              podcastCategories={podcast.categories ?? []}
              iconOnly
              variant="ghost"
              size="sm"
              align="end"
              className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors h-auto"
              onToolHostReady={setAdminToolHost}
            />
            <AdminHubMount entity={adminHubEntity} toolHost={adminToolHost} />
            </span>
          ) : undefined}
        />

        <main>
          <section id="hero" ref={(el) => registerRef("hero", el)}>
            <V3Hero
              podcast={podcastMeta}
              stats={stats}
              topNominees={topNominees}
              showTopGuests={guestsLeaderboardVisible}
              topTopics={heroTopTopics.slice(0, 3)}
              topContributors={v3Contributors.slice(0, 3)}
              podcastId={podcast.id}
              onSuggestGuest={handleSuggestGuest}
              onShareItem={handleShare}
              onScrollTo={handleSectionClick}
              heroConfig={pageConfig?.hero ?? undefined}
              isAdmin={isAdmin}
              onTitleSave={handleTitleSave}
              isSavingTitle={isSavingTitle}
              onDescriptionSave={handleDescriptionSave}
              isSavingDescription={isSavingDescription}
              onEditSocials={() => setSocialLinksModalOpen(true)}
              onSaveCategories={handleCategoriesSave}
              isSavingCategories={isSavingCategories}
              podcastCategories={podcast.categories ?? []}
              onSeedHero={() => { setCategorySeedOpen(true); setCategorySeedMinimized(false); }}
              nominationsLoading={nominationsLoading}
              topicsLoading={heroTopicsLoading}
              contributorsLoading={nominationsLoading}
              onImageUpdate={(imageUrl) => { onPodcastUpdate?.({ image_url: imageUrl }); }}
            />


            {/* The show-level pledge position (P6a U3), directly under the hero.
                MOUNTS ONLY WHEN THE SHOW HAS MONEY -- `pledgeSummary` is null when
                it does not, and it is absent while the request is in flight, so
                nothing here renders a frame around a zero (P6a's display law).
                The figure comes from the ROUTE, not from summing the loaded rows:
                the leaderboard is paginated, so a client-side sum would present a
                page-one total as the show's. */}
            {pledgeSummary && pledgeSummary.total_amount_cents > 0 && (
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-2">
                <p className="text-[13px] font-medium text-dld-goldInk dark:text-dld-gold2">
                  {PLEDGE_DISCOVERY_COPY.showAggregate(
                    formatCents(pledgeSummary.total_amount_cents),
                    pledgeSummary.nomination_count,
                  )}
                </p>
              </div>
            )}
          </section>

          {podcast.slug === "the-joe-rogan-experience-684639a4" && (
            <section
              id="featured-campaign"
              ref={(el) => registerRef("featured-campaign", el)}
              className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10"
            >
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <SaylorHeroCard />
              </div>
            </section>
          )}

          {orderedSections.map((section) => {
            const secList = pageConfig?.sections;
            switch (section.id) {
              // The play modules sit on their own cards, so they carry no divider and only bottom padding: wherever
              // an admin moves them, the section before them supplies the space above.
              case "activity_chiron":
                if (!kaironOn || activities.length === 0) return null;
                return (
                  <div key="activity_chiron" id="kairon" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-4">
                    <V3LiveActivityBand
                      activities={activities}
                      onAllActivity={() => setActivityModalOpen(true)}
                      onShare={handleShare}
                      speed={pageConfig?.hero?.activity_feed_speed ?? undefined}
                    />
                  </div>
                );
              case "spin": {
                // The hero's own host line (podcast.host, else the feed's author), so the two never disagree.
                const copy = podcastSpinCopy({ name: podcast.name, host: podcastMeta.host });
                return (
                  <div key="spin" id="spin" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 sm:pb-8">
                    <PageSpin
                      scope={{ kind: "podcast", id: podcast.id }}
                      pinned={{ name: podcast.name, imageUrl: podcast.image_url ?? null }}
                      surface="podcast_page"
                      title={podcastSectionTitleOverride(secList, "spin") ?? copy.title}
                      subtitle={subtitleOr(podcastSectionSubtitleOverride(secList, "spin"), copy.subtitle)}
                    />
                  </div>
                );
              }
              case "swipe": {
                // The show's own Swipe: the same guests as the board, one at a time.
                const copy = podcastSwipeCopy(podcast.name);
                return (
                  <div key="swipe" id="swipe" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 sm:pb-10">
                    <PageSwipe
                      scope={{ podcastId: podcast.id }}
                      surface="podcast_page"
                      title={podcastSectionTitleOverride(secList, "swipe") ?? copy.title}
                      subtitle={subtitleOr(podcastSectionSubtitleOverride(secList, "swipe"), copy.subtitle)}
                    />
                  </div>
                );
              }
              case "spotlight":
                if (!spotlightEpisode && !isAdmin) return null;
                return (
                  <section key="spotlight" id="spotlight" ref={(el) => registerRef("spotlight", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
                      {isAdmin && (
                        <div className="absolute top-0 right-4 sm:right-6 lg:right-8 z-30">
                          <Popover open={featuredDropdownOpen} onOpenChange={setFeaturedDropdownOpen}>
                            <PopoverTrigger asChild>
                              <button
                                className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-dld-white/5 transition-colors"
                                title="Edit featured episode"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto min-w-[13rem] p-1" align="end">
                              <button
                                onClick={() => {
                                  setFeaturedPickerMode("episode-only");
                                  setFeaturedPickerOpen(true);
                                  setFeaturedDropdownOpen(false);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left whitespace-nowrap hover:bg-accent transition-colors"
                              >
                                <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                Set Featured Episode
                              </button>
                              <button
                                onClick={() => {
                                  setFeaturedPickerMode("insights-only");
                                  setFeaturedPickerOpen(true);
                                  setFeaturedDropdownOpen(false);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left whitespace-nowrap hover:bg-accent transition-colors"
                              >
                                <Lightbulb className="w-3.5 h-3.5 text-dld-violet shrink-0" />
                                Add insights &amp; questions
                              </button>
                              <button
                                onClick={() => {
                                  setFeaturedPickerMode("ai-seed");
                                  setFeaturedPickerOpen(true);
                                  setFeaturedAiMinimized(false);
                                  setFeaturedDropdownOpen(false);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left whitespace-nowrap hover:bg-accent transition-colors"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                Seed with AI
                              </button>
                            </PopoverContent>
                          </Popover>
                        </div>
                      )}
                      {spotlightEpisode ? (
                        <V3SpotlightEpisode
                          episode={spotlightEpisode}
                          podcastName={podcast.name}
                          onShare={handleShare}
                          onAskQuestion={handleAskQuestion}
                          titleOverride={podcastSectionTitleOverride(secList, "spotlight")}
                          subtitleOverride={podcastSectionSubtitleOverride(secList, "spotlight")}
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center py-12 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.06] text-center gap-2">
                          <span className="inline-flex p-2.5 rounded-lg bg-gray-100 dark:bg-white/[0.04]">
                            <Star className="w-5 h-5 text-gray-400 dark:text-gray-600" />
                          </span>
                          <p className="text-sm text-gray-400 dark:text-gray-600">No featured episode set</p>
                        </div>
                      )}
                    </div>
                  </section>
                );
              case "community_highlights":
                // Nothing to show and no admin controls to add it — skip the
                // whole wrapper (border-t + padding) rather than leaving a
                // blank gap where CommunityHighlightsV2 rendered null.
                if (!isAdmin && communityHighlights.length === 0) return null;
                return (
                  <HighlightsCollapsible key="community_highlights">
                    <section id="highlights" ref={(el) => registerRef("highlights", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                        <CommunityHighlightsV2
                          podcastId={podcast.id}
                          podcastSlug={podcast.slug}
                          podcastName={podcast.name}
                          media={communityHighlights}
                          hasNextPage={hasMoreHighlights}
                          isFetchingNextPage={isFetchingMoreHighlights}
                          onLoadMore={() => fetchNextHighlightsPage()}
                          onRefetch={() => refetchHighlights()}
                          onShare={handleShare}
                          onAdminAddMedia={isAdmin ? () => setClipsManualOpen(true) : undefined}
                          onAdminSeedWithAI={isAdmin ? () => { setClipsSeedOpen(true); setClipsSeedMinimized(false); } : undefined}
                          titleOverride={podcastSectionTitleOverride(secList, "community_highlights")}
                          subtitleOverride={podcastSectionSubtitleOverride(secList, "community_highlights")}
                        />
                      </div>
                    </section>
                  </HighlightsCollapsible>
                );
              case "guest_suggestions":
                return (
                  <section key="guest_suggestions" id="nominations" ref={(el) => registerRef("nominations", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                      {nominationsLoading && nominations.length === 0 ? (
                        <NominationLeaderboardSkeleton />
                      ) : (
                        <V3NominationLeaderboard
                          nominees={v3Nominees}
                          podcastId={podcast.id}
                          podcastSlug={podcast.slug}
                          podcastName={podcast.name}
                          podcastImage={podcast.image_url}
                          onShare={handleLeaderboardShare}
                          onSuggestGuest={handleSuggestGuest}
                          hasMore={hasMoreNominations}
                          isLoadingMore={isFetchingMoreNominations}
                          onLoadMore={() => fetchNextNominationsPage()}
                          onRequireAuth={() => { setPendingAction("vote"); setShowAuthDialog(true); }}
                          onVoteChange={refreshAfterNominationOrVote}
                          glowKey={voteGlowKey}
                          titleOverride={podcastSectionTitleOverride(secList, "guest_suggestions")}
                          subtitleOverride={podcastSectionSubtitleOverride(secList, "guest_suggestions")}
                        />
                      )}
                    </div>
                  </section>
                );
              case "topics_questions":
                return (
                  <section key="topics_questions" id="topics" ref={(el) => registerRef("topics", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                      <ShapeDiscussionSection
                        questions={[]}
                        topics={[]}
                        newQuestion=""
                        onNewQuestionChange={() => {}}
                        onAskQuestion={() => {}}
                        podcastId={podcast.id}
                        podcastSlug={podcast.slug}
                        podcastName={podcast.name}
                        podcastImageUrl={podcast.image_url ?? undefined}
                        isAdmin={isAdmin}
                        showSpeakerNames
                        // "most_upvoted" must equal the `sort` getServerSideProps
                        // seeds topicsKeys.list at, and the order the bundle RPC
                        // returns those rows in: user-submitted before AI, then
                        // votes DESC. Changing it here alone orphans the seed.
                        defaultSort="most_upvoted"
                        noTopBorder
                        title={podcastSectionTitleOverride(secList, "topics_questions")}
                        subtitle={podcastSectionSubtitleOverride(secList, "topics_questions") ?? undefined}
                        taxonomyLikelySatisfied={isTaxonomySatisfied(podcast.categories, podcast.tags)}
                        onShareTopic={(topic, type) => {
                          handleShare({
                            type: "topic",
                            text: topic.title,
                            topicType: type === "question" ? "question" : "statement",
                            upvotes: topic.votes_count || 0,
                            submitter: topic.creator?.first_name || "A supporter",
                          });
                        }}
                        onSuggestTopic={handleSuggestTopic}
                        onTotalCountChange={setTopicsTotalCount}
                        onPasteFromClaude={() => setBulkTopicsOpen(true)}
                      />
                    </div>
                  </section>
                );
              case "latest_episodes":
                return (
                  <section key="latest_episodes" id="episodes" ref={(el) => registerRef("episodes", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                      {episodesLoading && (!rssEpisodes || rssEpisodes.length === 0) ? (
                        <EpisodesSkeleton />
                      ) : (
                        <V3LatestEpisodes
                          podcastId={podcast.id}
                          podcastSlug={podcast.slug}
                          feedUrl={podcast.feed_url}
                          featuredGuids={featuredGuids}
                          podcastImage={podcast.image_url ?? undefined}
                          initialEpisodes={rssEpisodes}
                          onShare={handleShare}
                          titleOverride={podcastSectionTitleOverride(secList, "latest_episodes")}
                          subtitleOverride={podcastSectionSubtitleOverride(secList, "latest_episodes")}
                        />
                      )}
                    </div>
                  </section>
                );
              case "top_fans":
                return v3Contributors.length > 0 ? (
                  <section key="top_fans" id="community" ref={(el) => registerRef("community", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                      <V3CommunityLeaderboard
                        contributors={v3Contributors}
                        onShare={handleShare}
                        titleOverride={podcastSectionTitleOverride(secList, "top_fans")}
                        subtitleOverride={podcastSectionSubtitleOverride(secList, "top_fans")}
                      />
                    </div>
                  </section>
                ) : null;
              case "dive_deeper":
                // Public render retired (SEO focus is the 3 merged sections —
                // guest_suggestions/topics_questions/community_highlights;
                // dive_deeper's links now surface merged into Community
                // Highlights via useEmbeddedMediaInfinite). Its separate SWR
                // fetch and the V3DiveDeeper import went with it — the admin
                // add/seed modals below stay, and refetchHighlights() is what
                // now refreshes the links they write.
                return null;
              case "share":
                // No subject, no section: the wrapper's border and padding
                // would otherwise leave an empty band closing the page.
                if (!shareSubject) return null;
                return (
                  <section key="share" id="share" ref={(el) => registerRef("share", el)} className="py-6 sm:py-10 border-t border-gray-200 dark:border-white/10">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                      <PageShareSection
                        subject={shareSubject}
                        pageConfig={pageConfig}
                        title={podcastSectionTitleOverride(secList, "share")}
                        subtitle={podcastSectionSubtitleOverride(secList, "share")}
                      />
                    </div>
                  </section>
                );
              default:
                return null;
            }
          })}

          {(isAdmin || (pageConfig?.similar_pods?.length ?? 0) > 0) && (
            <>
              <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2 to-transparent opacity-80 dark:opacity-50" />

              <section className="py-6 sm:py-10">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
                  {isAdmin && (
                    <div className="absolute top-0 right-4 sm:right-6 lg:right-8 z-30">
                      <Popover open={similarPodsEditOpen} onOpenChange={setSimilarPodsEditOpen}>
                        <PopoverTrigger asChild>
                          <button
                            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-dld-white/5 transition-colors"
                            title="Edit similar pods"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-48 p-1" align="end">
                          <button
                            onClick={() => { setSimilarPodsModalOpen(true); setSimilarPodsEditOpen(false); }}
                            className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm hover:bg-accent transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                            Edit Manually
                          </button>
                          <button
                            onClick={() => { setSimilarPodsSeedOpen(true); setSimilarPodsEditOpen(false); }}
                            className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm hover:bg-accent transition-colors"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            Seed with AI
                          </button>
                        </PopoverContent>
                      </Popover>
                    </div>
                  )}
                  <V3SimilarPods pods={pageConfig?.similar_pods ?? []} podcastName={podcast.name} isAdmin={isAdmin} />
                </div>
              </section>
            </>
          )}

          {/* Crawlable summaries. Both lists read the SSR-HYDRATED QUERY CACHE
              (the nominations entry via v3Nominees, the two topic entries via
              the read-only useTopicsInfinite pair above) rather than props
              carrying a second copy of the same rows. The visual hero,
              leaderboard and topic sections already render this data for human
              users; this <div className="sr-only"> keeps it in the DOM for
              crawlers and the AEO audit while making it visually invisible
              (matches the home/explore pattern). Without sr-only these rendered
              as raw bullets at the bottom of the page — see screenshot review. */}
          {(v3Nominees.length > 0 || ssrCrawlableTopics.length > 0) && (
            <div className="sr-only">
              {v3Nominees.length > 0 && (
                <section
                  aria-labelledby="ssr-top-nominees"
                  data-testid="ssr-top-nominees"
                >
                  <h2 id="ssr-top-nominees">
                    Top nominees on {podcast?.name ?? "this podcast"}
                  </h2>
                  <ol>
                    {v3Nominees.map((n, i) => (
                      <li key={n.slug ?? n.xHandle ?? n.name}>
                        <a href={`/podcasts/${podcast?.slug}/guests/${n.slug ?? n.xHandle.replace(/^@/, "")}`}>
                          {i + 1}. {n.name} — {n.voteCount} vote
                          {n.voteCount === 1 ? "" : "s"}
                        </a>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {ssrCrawlableTopics.length > 0 && (
                <section
                  aria-labelledby="ssr-top-topics"
                  data-testid="ssr-top-topics"
                >
                  <h2 id="ssr-top-topics">
                    What listeners want discussed on{" "}
                    {podcast?.name ?? "this podcast"}
                  </h2>
                  <ul>
                    {ssrCrawlableTopics.map((t) => (
                      <li key={t.id}>
                        {t.type === "question" ? "Q" : "T"}: {t.title}
                        {(t.votes_count ?? 0) > 0 && ` — ${t.votes_count} upvotes`}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

        </main>

        {shareContext && (
          <V3ShareModal
            isOpen={!!shareContext}
            onClose={() => setShareContext(null)}
            context={shareContext}
            previewImageUrl={podcastMeta.image}
            podcastSlug={podcast.slug}
          />
        )}

        <UniversalShare
          isOpen={showUniversalShare}
          onClose={() => {
            setShowUniversalShare(false);
            setUniversalShareNominee(undefined);
            setUniversalSharePodcast(false);
            setUniversalShareTopic(undefined);
            setUniversalShareEpisode(undefined);
            setUniversalShareContributor(undefined);
            setUniversalShareHighlight(undefined);
          }}
          podcast={podcast}
          nominations={v3Nominees}
          shareNominee={universalShareNominee}
          sharePodcast={universalSharePodcast}
          shareTopic={universalShareTopic}
          shareEpisode={universalShareEpisode}
          shareContributor={universalShareContributor}
          shareHighlight={universalShareHighlight}
          onVoteComplete={handleVoteComplete}
        />

        <GuestSuggestionModalV2
          isOpen={showSuggestionModal}
          onClose={() => setShowSuggestionModal(false)}
          onSuccess={handleSuggestionSuccess}
          podcast={podcast}
          onNeedAuth={handleNeedAuthForSubmit}
        />

        <AtomicTopics
          open={atomicTopicsOpen}
          onOpenChange={(open) => {
            setAtomicTopicsOpen(open);
            if (!open) setTopicsInitialText(undefined);
          }}
          podcastId={podcast.id}
          podcastSlug={podcast.slug}
          onEngagementChange={() => {}}
          onTopicEngagement={(topic, _type, action) => {
            if (action === "create") {
              setPinnedTopic(topic);
              setTopicsRefreshTrigger((n) => n + 1);
            }
          }}
          directCreateMode
          initialText={topicsInitialText}
        />

        <AuthenticationDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          onComplete={handleAuthComplete}
          allowEditEmail
          title={
            pendingAction === "suggest"
              ? "Sign in to suggest a guest"
              : pendingAction === "favorite"
                ? "Sign in to favorite"
                : "Sign in to vote"
          }
          description={`Join the community to suggest and vote for guests you want to see on ${podcast.name}.`}
        />

        {isAdmin && (
          <>
            <EditSocialLinksModal
              open={socialLinksModalOpen}
              onOpenChange={setSocialLinksModalOpen}
              podcastId={podcast.id}
              currentLinks={podcastMeta.socialLinks}
              onSuccess={(links) => { onPodcastUpdate?.({ social_links: links }); onMutatePodcast?.(); }}
            />
            <FeaturedEpisodesPicker
              open={featuredPickerOpen}
              onOpenChange={(open) => { setFeaturedPickerOpen(open); if (!open) setFeaturedAiMinimized(false); }}
              feedUrl={podcast.feed_url}
              currentFeaturedGuids={featuredGuids}
              podcastId={podcast.id}
              currentPageConfig={pageConfig}
              singleSelect
              podcastCategories={podcast.categories ?? []}
              mode={featuredPickerMode}
              onSuccess={(updatedConfig) => {
                onPageConfigChange?.(updatedConfig);
                onMutatePodcast?.();
              }}
              onSeedInBackground={() => {
                setFeaturedPickerMinimized(true);
              }}
              minimized={featuredAiMinimized}
              onMinimizedChange={(m) => {
                setFeaturedAiMinimized(m);
              }}
            />
            <PodcastEmbeddedMediaManager
              open={clipsManualOpen}
              onOpenChange={(open) => {
                setClipsManualOpen(open);
                if (!open) {
                  swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(podcast.id), undefined, { revalidate: true });
                  refetchHighlights();
                }
              }}
              initialMode="manage"
              podcast={{ id: podcast.id, name: podcast.name, slug: podcast.slug }}
              assetType="media"
            />
            <PodcastEmbeddedMediaManager
              open={deepDiveModalOpen}
              onOpenChange={(open) => {
                setDeepDiveModalOpen(open);
                if (!open) {
                  swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(podcast.id), undefined, { revalidate: true });
                  refetchHighlights();
                }
              }}
              initialMode="manage"
              podcast={{ id: podcast.id, name: podcast.name, slug: podcast.slug }}
              assetType="link"
            />
            <EditSimilarPodsModal
              open={similarPodsModalOpen}
              onOpenChange={setSimilarPodsModalOpen}
              podcastId={podcast.id}
              currentPageConfig={pageConfig}
              currentSimilarPods={pageConfig?.similar_pods ?? []}
              onSuccess={(pods) => {
                const next = pageConfig ? { ...pageConfig, similar_pods: pods } : { hero: DEFAULT_V3_HERO, sections: defaultV3SectionsForWrite(), similar_pods: pods };
                // Optimistic update only — the modal already PATCHed these pods,
                // so `next` is authoritative. Do NOT revalidate here: the
                // `?slug=` GET is CDN-cached (s-maxage=120), so an immediate
                // refetch would clobber this with stale data and the freshly
                // added cards would vanish. SWR resyncs on focus once the TTL
                // lapses.
                onPageConfigChange?.(next);
              }}
            />
            <BulkTopicsModal
              open={bulkTopicsOpen}
              onOpenChange={setBulkTopicsOpen}
              podcastId={podcast.id}
              podcast={{ name: podcast.name, host: podcast.host, description: podcast.description, feed_url: podcast.feed_url }}
              onSuccess={() => setTopicsRefreshTrigger((n) => n + 1)}
            />
            {/* Section Seed Dialogs */}
            <SectionSeedDialog
              open={clipsSeedOpen}
              onOpenChange={(open) => { setClipsSeedOpen(open); if (!open) setClipsInitialResults(undefined); }}
              title="Community Highlights"
              podcastId={podcast.id}
              podcastName={podcast.name}
              seedEndpoint="/api/v2/admin/seed-page/clips-highlights"
              seedParams={{ item_count: 6 }}
              promptKey="clips_highlights"
              initialStep={clipsInitialResults !== undefined ? 3 : undefined}
              initialResults={clipsInitialResults}
              onSeedInBackground={(prompt, existingResults) => {
                const id = Math.random().toString(36).slice(2);
                setBackgroundSeedTasks((prev) => [
                  ...prev,
                  { id, type: "clips", title: "Community Highlights", podcastId: podcast.id, seedEndpoint: "/api/v2/admin/seed-page/clips-highlights", seedParams: { item_count: 6 }, prompt, status: existingResults ? "complete" : "seeding", results: existingResults },
                ]);
                if (existingResults) {
                  toast({ title: "Community Highlights ready to review" });
                }
              }}
              showAuthorToggle
              renderReview={(data, onChange) => <ClipsReview data={data} onChange={onChange} />}
              onSave={async (data, postAsDlogos) => {
                if (!accessToken) throw new Error("Not authenticated");
                const clips = data?.clips || data || [];
                for (const clip of clips) {
                  await fetch("/api/v2/embedded-media", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
                    body: JSON.stringify({
                      podcast_id: podcast.id, asset_url: clip.url, description: clip.title || clip.description,
                      asset_type: "media", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
                      post_as_dlogos: postAsDlogos,
                    }),
                  });
                }
                swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(podcast.id), undefined, { revalidate: true });
                refetchHighlights();
              }}
              controlledMinimized={clipsSeedMinimized}
              onControlledMinimizedChange={setClipsSeedMinimized}
              onSeedStatusChange={setClipsSeedStatus}
            />
            <SectionSeedDialog
              open={categorySeedOpen}
              onOpenChange={(open) => { setCategorySeedOpen(open); if (!open) setCategoryInitialResults(undefined); }}
              title="Categories & Similar Pods"
              podcastId={podcast.id}
              podcastName={podcast.name}
              seedEndpoint="/api/v2/admin/seed-page/category-similar"
              promptKey="category_similar"
              initialStep={categoryInitialResults !== undefined ? 3 : undefined}
              initialResults={categoryInitialResults}
              onSeedInBackground={(prompt, existingResults) => {
                const id = Math.random().toString(36).slice(2);
                setBackgroundSeedTasks((prev) => [
                  ...prev,
                  { id, type: "category", title: "Categories & Similar Pods", podcastId: podcast.id, seedEndpoint: "/api/v2/admin/seed-page/category-similar", prompt, status: existingResults ? "complete" : "seeding", results: existingResults },
                ]);
                if (existingResults) {
                  toast({ title: "Categories & Similar Pods ready to review" });
                }
              }}
              renderReview={(data, onChange) => <CategoryReview data={data} onChange={onChange} />}
              onSave={async (data /*, _postAsDlogos */) => {
                if (!accessToken) throw new Error("Not authenticated");
                const patchBody: Record<string, any> = {};
                if (data?.categories?.length) patchBody.categories = data.categories;
                if (data?.description) {
                  patchBody.description = data.description;
                  patchBody.hero_description = data.description;
                }
                if (data?.social_links?.length) patchBody.social_links = data.social_links;
                const updatedConfig = {
                  hero: DEFAULT_V3_HERO,
                  sections: defaultV3SectionsForWrite(),
                  ...pageConfig,
                  similar_pods: data?.similar_pods,
                };
                patchBody.page_config = updatedConfig;
                await fetch(`/api/v2/podcasts?id=${podcast.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
                  body: JSON.stringify(patchBody),
                });
                onPageConfigChange?.(updatedConfig);
                // Update optimistic podcast state for categories/description/social_links
                const podcastPartial: Partial<typeof podcast> = {};
                if (data?.categories?.length) podcastPartial.categories = data.categories;
                if (data?.description) {
                  podcastPartial.description = data.description;
                  podcastPartial.hero_description = data.description;
                }
                if (data?.social_links?.length) podcastPartial.social_links = data.social_links;
                if (Object.keys(podcastPartial).length > 0) onPodcastUpdate?.(podcastPartial);
                // Optimistic only — everything just PATCHed above is mirrored
                // into local state. Do NOT revalidate: the `?slug=` GET is
                // CDN-cached (s-maxage=120), so an immediate refetch would
                // clobber these values with stale data and the seeded pods /
                // categories would not show. SWR resyncs on focus.
              }}
              onManualEdit={() => setSimilarPodsModalOpen(true)}
              manualEditLabel="Edit Manually"
              controlledMinimized={categorySeedMinimized}
              onControlledMinimizedChange={setCategorySeedMinimized}
              onSeedStatusChange={setCategorySeedStatus}
              subTasks={[
                { id: "categories", label: "Categories", defaultSelected: true },
                { id: "description", label: "Description", defaultSelected: true },
                { id: "similar_pods", label: "Similar Pods", defaultSelected: true },
                { id: "social_links", label: "Social Links", defaultSelected: true },
              ]}
            />
            <SectionSeedDialog
              open={similarPodsSeedOpen}
              onOpenChange={setSimilarPodsSeedOpen}
              title="Similar Pods"
              podcastId={podcast.id}
              podcastName={podcast.name}
              seedEndpoint="/api/v2/admin/seed-page/category-similar"
              seedParams={{ sections: ["similar_pods"] }}
              promptKey="category_similar"
              renderReview={(data, onChange) => (
                <div className="space-y-2">
                  {(data?.similar_pods || []).map((pod: any, i: number) => (
                    <div key={i} className="rounded-lg border p-3">
                      <div className="flex items-start gap-2">
                        {pod.image_url && <Image src={getProxiedImageUrl(pod.image_url, { fallback: "/images/podcast-placeholder.png" })} alt="" width={40} height={40} className="rounded-lg object-cover shrink-0" unoptimized />}
                        <div className="flex-1 space-y-1.5">
                          <input value={pod.name || ""} onChange={(e) => { const u = [...data.similar_pods]; u[i] = { ...pod, name: e.target.value }; onChange({ ...data, similar_pods: u }); }} className="w-full text-sm font-medium bg-transparent border-b border-border/50 pb-1 outline-none" placeholder="Name" />
                          <input value={pod.host || ""} onChange={(e) => { const u = [...data.similar_pods]; u[i] = { ...pod, host: e.target.value }; onChange({ ...data, similar_pods: u }); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none" placeholder="Host" />
                          <textarea value={pod.description || ""} onChange={(e) => { const u = [...data.similar_pods]; u[i] = { ...pod, description: e.target.value }; onChange({ ...data, similar_pods: u }); }} className="w-full text-xs text-muted-foreground bg-transparent outline-none resize-none" placeholder="Description" rows={2} />
                        </div>
                        <button type="button" onClick={() => onChange({ ...data, similar_pods: data.similar_pods.filter((_: any, j: number) => j !== i) })} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              onSave={async (data /*, _postAsDlogos */) => {
                if (!accessToken) throw new Error("Not authenticated");
                const updatedConfig = {
                  hero: DEFAULT_V3_HERO,
                  sections: defaultV3SectionsForWrite(),
                  ...pageConfig,
                  similar_pods: data?.similar_pods,
                };
                await fetch(`/api/v2/podcasts?id=${podcast.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
                  body: JSON.stringify({ page_config: updatedConfig }),
                });
                // Optimistic only — `updatedConfig` was just PATCHed, so it's
                // authoritative. Do NOT revalidate: the `?slug=` GET is
                // CDN-cached (s-maxage=120), so an immediate refetch would
                // clobber this with stale data and the seeded pods would not
                // show. SWR resyncs on focus.
                onPageConfigChange?.(updatedConfig);
              }}
              onManualEdit={() => { setSimilarPodsSeedOpen(false); setSimilarPodsModalOpen(true); }}
              manualEditLabel="Edit Manually"
            />
            <SectionSeedDialog
              open={deepDiveSeedOpen}
              onOpenChange={(open) => { setDeepDiveSeedOpen(open); if (!open) setDeepDiveInitialResults(undefined); }}
              title="Dive Deeper"
              podcastId={podcast.id}
              podcastName={podcast.name}
              seedEndpoint="/api/v2/admin/seed-page/deep-dives"
              seedParams={{ item_count: 5 }}
              promptKey="deep_dives"
              initialStep={deepDiveInitialResults !== undefined ? 3 : undefined}
              initialResults={deepDiveInitialResults}
              onSeedInBackground={(prompt, existingResults) => {
                const id = Math.random().toString(36).slice(2);
                setBackgroundSeedTasks((prev) => [
                  ...prev,
                  { id, type: "dive_deeper", title: "Dive Deeper", podcastId: podcast.id, seedEndpoint: "/api/v2/admin/seed-page/deep-dives", seedParams: { item_count: 5 }, prompt, status: existingResults ? "complete" : "seeding", results: existingResults },
                ]);
                if (existingResults) {
                  toast({ title: "Dive Deeper ready to review" });
                }
              }}
              showAuthorToggle
              renderReview={(data, onChange) => <DeepDivesReview data={data} onChange={onChange} />}
              onSave={async (data, postAsDlogos) => {
                if (!accessToken) throw new Error("Not authenticated");
                const links = data?.links || data || [];
                for (const link of links) {
                  await fetch("/api/v2/embedded-media", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
                    body: JSON.stringify({
                      podcast_id: podcast.id, asset_url: link.url, description: link.description,
                      asset_type: "link", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
                      post_as_dlogos: postAsDlogos,
                    }),
                  });
                }
                swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(podcast.id), undefined, { revalidate: true });
                refetchHighlights();
              }}
              onManualEdit={() => setDeepDiveModalOpen(true)}
              manualEditLabel="Edit Manually"
              controlledMinimized={deepDiveSeedMinimized}
              onControlledMinimizedChange={setDeepDiveSeedMinimized}
              onSeedStatusChange={setDeepDiveSeedStatus}
            />
          </>
        )}

        <ActivityModal
          open={activityModalOpen}
          onClose={() => setActivityModalOpen(false)}
          podcastId={podcast.id}
          podcastName={podcast.name}
        />

        {/* Floating background seed tasks */}
        {isAdmin && (backgroundSeedTasks.length > 0 || featuredPickerMinimized || featuredAiMinimized || clipsSeedMinimized || categorySeedMinimized || deepDiveSeedMinimized) && (
          <div className="fixed bottom-6 right-6 z-50 flex flex-col-reverse gap-2 items-end pointer-events-none">
            {/* Featured picker minimized button */}
            {featuredPickerMinimized && (
              <div className="pointer-events-auto">
                <FloatingSeedButton
                  task={{ id: "featured", type: "clips", title: "Episode Setup", podcastId: podcast.id, seedEndpoint: "", prompt: "", status: "complete" }}
                  onClick={() => { setFeaturedPickerMinimized(false); setFeaturedPickerOpen(true); }}
                />
              </div>
            )}
            {/* Featured AI seed minimized button */}
            {featuredAiMinimized && (
              <div className="pointer-events-auto">
                <FloatingSeedButton
                  task={{ id: "featured-ai", type: "clips", title: "Episode Setup", podcastId: podcast.id, seedEndpoint: "", prompt: "", status: "complete" }}
                  onClick={() => setFeaturedAiMinimized(false)}
                />
              </div>
            )}
            {/* Section seed minimized buttons */}
            {clipsSeedMinimized && (
              <div className="pointer-events-auto">
                <FloatingSeedButton
                  task={{ id: "clips-seed", type: "clips", title: "Community Highlights", podcastId: podcast.id, seedEndpoint: "", prompt: "", status: clipsSeedStatus === "idle" ? "seeding" : clipsSeedStatus }}
                  onClick={() => setClipsSeedMinimized(false)}
                />
              </div>
            )}
            {categorySeedMinimized && (
              <div className="pointer-events-auto">
                <FloatingSeedButton
                  task={{ id: "category-seed", type: "category", title: "Categories & Similar Pods", podcastId: podcast.id, seedEndpoint: "", prompt: "", status: categorySeedStatus === "idle" ? "seeding" : categorySeedStatus }}
                  onClick={() => setCategorySeedMinimized(false)}
                />
              </div>
            )}
            {deepDiveSeedMinimized && (
              <div className="pointer-events-auto">
                <FloatingSeedButton
                  task={{ id: "dive-deeper-seed", type: "dive_deeper", title: "Dive Deeper", podcastId: podcast.id, seedEndpoint: "", prompt: "", status: deepDiveSeedStatus === "idle" ? "seeding" : deepDiveSeedStatus }}
                  onClick={() => setDeepDiveSeedMinimized(false)}
                />
              </div>
            )}
            {/* Section seed task buttons */}
            {backgroundSeedTasks.map((task) => (
              <div key={task.id} className="pointer-events-auto">
                <FloatingSeedButton
                  task={task}
                  onClick={() => {
                    if (task.type === "clips") { setClipsInitialResults(task.results); setClipsSeedOpen(true); }
                    else if (task.type === "category") { setCategoryInitialResults(task.results); setCategorySeedOpen(true); }
                    else if (task.type === "dive_deeper") { setDeepDiveInitialResults(task.results); setDeepDiveSeedOpen(true); }
                    setBackgroundSeedTasks((prev) => prev.filter((t) => t.id !== task.id));
                  }}
                />
              </div>
            ))}
            {/* Background seed runners (invisible) */}
            {backgroundSeedTasks.filter((t) => t.status === "seeding").map((task) => (
              <BackgroundSeedRunner
                key={task.id}
                taskId={task.id}
                seedEndpoint={task.seedEndpoint}
                seedParams={task.seedParams}
                podcastId={task.podcastId}
                prompt={task.prompt}
                accessToken={accessToken}
                onComplete={(id, results) => {
                  setBackgroundSeedTasks((prev) => {
                    const t = prev.find((t) => t.id === id);
                    if (t) toast({ title: `${t.title} ready to review`, description: "Tap the floating button to see results." });
                    return prev.map((t) => t.id === id ? { ...t, status: "complete", results } : t);
                  });
                }}
                onError={(id, error) => {
                  setBackgroundSeedTasks((prev) => {
                    const t = prev.find((t) => t.id === id);
                    if (t) toast({ variant: "destructive", title: `${t.title} seeding failed`, description: error });
                    return prev.map((t) => t.id === id ? { ...t, status: "error", error } : t);
                  });
                }}
              />
            ))}
          </div>
        )}
      </div>
      {engage.modal}
      {welcomeModel && pageWelcome.source && (
        <PodcastWelcomeModal
          open={pageWelcome.open}
          onOpenChange={pageWelcome.setOpen}
          model={welcomeModel}
          variant={pageWelcome.variant}
          podcastName={podcast.name}
          podcastImageUrl={podcast.image_url ?? null}
          handlers={{
            nominate: handleSuggestGuest,
            board: () => handleSectionClick("nominations"),
            ask: () => handleSectionClick("topics"),
            share: handlePodcastShare,
          }}
          onAction={(action) =>
            trackWelcomeAction({
              page: "podcast",
              action,
              source: pageWelcome.source!,
              stage: welcomeModel.stage,
              variant: pageWelcome.variant,
              podcastId: podcast.id,
            })
          }
        />
      )}
    </TooltipProvider>
  );
}

/**
 * The board's rows with this page's new votes in them: counts stepped up, the voter among the row's fans, and a row
 * added for a new nomination.
 */
function withJustVoted(rows: V3Nominee[], voted: Record<string, JustVoted>, me: V3NomineeVoter | null): V3Nominee[] {
  const keys = Object.keys(voted);
  if (keys.length === 0) return rows;
  const onBoard = new Set<string>();
  const counted = rows.map((n) => {
    const key = nomineeKey(n);
    const vote = voted[key];
    if (!vote) return n;
    onBoard.add(key);
    return { ...n, voteCount: countWithVote(n.voteCount, vote), voters: withVoter(n.voters ?? [], me) };
  });
  const started: V3Nominee[] = keys
    .filter((key) => !onBoard.has(key))
    .map((key) => {
      const { cast } = voted[key];
      return {
        rank: 0,
        name: cast.nomineeName,
        xHandle: cast.nomineeXHandle ?? "",
        slug: cast.nomineeSlug,
        image: cast.nomineeImageUrl ?? "",
        field: "",
        categories: [],
        voteCount: 1,
        topicCount: 0,
        trendDirection: "stable",
        trendDelta: 0,
        isNew: true,
        voters: me ? [me] : [],
      };
    });
  return [...started, ...counted];
}

/** The fan first among a row's fans, unless the server's list already has them. */
function withVoter(voters: V3NomineeVoter[], me: V3NomineeVoter | null): V3NomineeVoter[] {
  if (!me) return voters;
  const listed = voters.some((v) => (!!me.handle && v.handle === me.handle) || (!!me.avatar && v.avatar === me.avatar) || v.name === me.name);
  return listed ? voters : [me, ...voters];
}
