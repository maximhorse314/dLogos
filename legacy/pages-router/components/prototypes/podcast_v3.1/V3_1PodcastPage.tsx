"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { CheckCircle2 } from "lucide-react";
import Head from "next/head";
import { useRouter } from "next/router";
import { useTheme } from "next-themes";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";

import {
  v31PodcastMeta,
  v31Stats,
  v31Nominees,
  v31Topics,
  v31Activities,
  v31Contributors,
  v31SimilarPods,
  v31ShowcaseEpisodes,
  v31EpisodePossibilities,
  v31Countdown,
  v31NominationCards,
  v31TopicCards,
  v31Episodes,
  v31PastTopics,
} from "./data";

import {
  V3ClaimBanner,
  V3Hero,
  V3ActivityFeed,
  V3CommunityLeaderboard,
  V3SimilarPods,
  V3DiveDeeper,
  V3ShareModal,
} from "@/prototypes/v3-dwarkesh/components";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components";

import { EpisodeShowcase } from "./EpisodeShowcase";
import { NextEpisodeVision } from "./NextEpisodeVision";
import { NominationCarousel } from "./NominationCarousel";
import { TopicGrid } from "./TopicGrid";
import { LatestEpisodes } from "./LatestEpisodes";

import { CommunityHighlightsV2 } from "@/components/podcast/v2/CommunityHighlightsV2";
import { DwarkeshGuestSuggestionModal } from "@/components/dwarkesh/DwarkeshGuestSuggestionModal";
import { AtomicTopics } from "@/components/AtomicTopics";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";
import type { Podcast, PodcastEmbeddedMedia } from "@/interfaces/podcast";

type TabId = "episodes" | "community";

const VALID_TABS: TabId[] = ["episodes", "community"];

// Sections displayed per tab in the sticky nav
const TAB_SECTIONS: Record<TabId, Array<{ id: string; label: string }>> = {
  episodes: [
    { id: "showcase", label: "Spotlight" },
    { id: "past-episodes", label: "Past Episodes" },
    { id: "dive-deeper", label: "Dive Deeper" },
  ],
  community: [
    { id: "next-episode", label: "Vote" },
    { id: "nominations", label: "Guests" },
    { id: "topics", label: "Trending Topics & Questions" },
    { id: "highlights", label: "Highlights" },
    { id: "community", label: "Top Fans" },
  ],
};

// Map section IDs to their parent tab (for cross-tab navigation)
const SECTION_TAB: Record<string, TabId> = {
  "next-episode": "community",
  highlights: "community",
  nominations: "community",
  topics: "community",
  community: "community",
  showcase: "episodes",
  "past-episodes": "episodes",
  "dive-deeper": "episodes",
};

// Real Dwarkesh podcast for community highlights (fetches real embedded media)
const DWARKESH_PODCAST: Podcast = {
  id: "566c00ab-3814-4815-825e-7efee5b482a4",
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast-9e1ec162",
  image_url: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
  description: "Deeply researched interviews",
};

const HIGHLIGHTS_MAX_HEIGHT = 600;

// ─── Dummy deep-dive links ────────────────────────────────────────────────────
const _DL = (id: string, order: number, url: string, desc: string): PodcastEmbeddedMedia => ({
  id, podcast_id: null, x_handle: null, asset_url: url, description: desc,
  status: "approved", order, show_on_podcast: true, show_on_speaker: false,
  show_on_nomination: false, asset_type: "link", created_at: "", updated_at: "",
});
const DIVE_LINKS: PodcastEmbeddedMedia[] = [
  _DL("d1", 1, "https://youtube.com/@TuckerCarlson",          "Full episodes, clips, and exclusive content on YouTube"),
  _DL("d2", 2, "https://tuckercarlson.com",                   "Official site — premium interviews and subscriber-only content"),
  _DL("d3", 3, "https://x.com/TuckerCarlson",                 "Follow Tucker on X for daily commentary and live threads"),
  _DL("d4", 4, "https://open.spotify.com/show/tucker-carlson","Listen on Spotify — full back catalogue of every episode"),
  _DL("d5", 5, "https://archive.org/tucker-transcripts",      "Episode transcripts archive — search every conversation by keyword"),
  _DL("d6", 6, "https://amazon.com/dp/tucker-the-long-slide", "The Long Slide — Tucker's essay collection on America's decline"),
];

function HighlightsCollapsible({ children }: { children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const [needsCollapse, setNeedsCollapse] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const check = () => setNeedsCollapse(el.scrollHeight > HIGHLIGHTS_MAX_HEIGHT);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative">
      <div
        ref={contentRef}
        className="overflow-hidden transition-[max-height] duration-500 ease-in-out"
        style={{ maxHeight: expanded || !needsCollapse ? "none" : `${HIGHLIGHTS_MAX_HEIGHT}px` }}
      >
        {children}
      </div>
      {needsCollapse && !expanded && (
        <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-white via-white/80 dark:from-[#0e0b16] dark:via-[#0e0b16]/80 to-transparent pointer-events-none" />
      )}
      {needsCollapse && (
        <div className="flex justify-center mt-[-1rem] mb-8 relative z-10">
          <button
            onClick={() => setExpanded(!expanded)}
            className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
          >
            {expanded ? "Show less" : "More"}
          </button>
        </div>
      )}
    </div>
  );
}

const TUCKER_PODCAST: Podcast = {
  id: "tucker-carlson-mock-id",
  name: "Tucker Carlson",
  slug: "tucker-carlson-mock",
  image_url: v31PodcastMeta.image,
  description: v31PodcastMeta.description,
};

export default function V3_1PodcastPage() {
  const router = useRouter();

  // Initialize active tab from URL query param
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab && VALID_TABS.includes(tab as TabId)) return tab as TabId;
    }
    return "episodes";
  });

  // Sync from URL when query changes (e.g. browser back/forward)
  useEffect(() => {
    const tab = router.query.tab;
    if (typeof tab === "string" && VALID_TABS.includes(tab as TabId)) {
      setActiveTab(tab as TabId);
    }
  }, [router.query.tab]);

  // Update URL when tab changes (pure — no scroll side-effect)
  const changeTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState({}, "", url.toString());
  }, []);

  // Switch tab and scroll so the sentinel is just past the viewport top,
  // putting tabs cleanly into sticky mode with no morph-zone landing.
  const switchTab = useCallback((tab: TabId) => {
    changeTab(tab);
    const sentinel = tabsSentinelRef.current;
    if (!sentinel) return;
    const scrollContainer = document.querySelector("[data-app-shell-main]");
    if (scrollContainer) {
      // sentinelDocTop = sentinel's absolute position inside the scroll container.
      // Adding +4 scrolls the sentinel just above the viewport top, which fires
      // the IntersectionObserver and snaps tabs into sticky mode before the user
      // sees any content — zero morph-zone flicker.
      const sentinelDocTop =
        sentinel.getBoundingClientRect().top -
        scrollContainer.getBoundingClientRect().top +
        scrollContainer.scrollTop;
      scrollContainer.scrollTo({ top: Math.max(0, sentinelDocTop + 4), behavior: "smooth" });
    } else {
      sentinel.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [changeTab]);

  const [activeSection, setActiveSection] = useState("");
  const [shareContext, setShareContext] = useState<ShareContext | null>(null);
  const [isTabsSticky, setIsTabsSticky] = useState(false);
  const tabsSentinelRef = useRef<HTMLDivElement>(null);
  const stickyBarRef = useRef<HTMLDivElement>(null);
  const pendingScrollRef = useRef<string | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  // const tabsRef = useRef<HTMLDivElement>(null);        // morph animation (commented out)
  // const compactContentRef = useRef<HTMLDivElement>(null); // morph animation (commented out)
  const sectionObserverRef = useRef<IntersectionObserver | null>(null);

  const { resolvedTheme } = useTheme();
  const { userSignedIn } = useAuthState();

  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [showTopicsModal, setShowTopicsModal] = useState(false);
  const [topicsInitialText, setTopicsInitialText] = useState<
    string | undefined
  >();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [localFavorited, setLocalFavorited] = useState(false);

  // TODO: morph animation — commented out, restore when ready
  // useEffect(() => {
  //   const MORPH_DISTANCE = 100;
  //   const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
  //   const tabs = tabsRef.current;
  //   if (!tabs) return;
  //   let naturalTop = 0;
  //   const measure = () => {
  //     const containerTop = scrollEl?.getBoundingClientRect().top ?? 0;
  //     const scrollTop = scrollEl?.scrollTop ?? window.scrollY;
  //     naturalTop = tabs.getBoundingClientRect().top - containerTop + scrollTop;
  //   };
  //   requestAnimationFrame(measure);
  //   const update = () => {
  //     const compact = compactContentRef.current;
  //     if (!compact) return;
  //     const scrollTop = scrollEl?.scrollTop ?? window.scrollY;
  //     const progress = Math.max(0, Math.min(1, (scrollTop - naturalTop) / MORPH_DISTANCE));
  //     tabs.style.setProperty("--morph", String(progress));
  //     compact.style.pointerEvents = progress > 0.5 ? "auto" : "none";
  //   };
  //   const target: EventTarget = scrollEl ?? window;
  //   target.addEventListener("scroll", update, { passive: true });
  //   const ro = new ResizeObserver(measure);
  //   ro.observe(document.body);
  //   update();
  //   return () => { target.removeEventListener("scroll", update); ro.disconnect(); };
  // }, []);

  // Track which section is in view for the sticky nav highlighting
  useEffect(() => {
    // Small delay so new tab sections render and register refs
    const timer = setTimeout(() => {
      sectionObserverRef.current?.disconnect();
      const scrollEl = document.querySelector(
        "[data-app-shell-main]",
      ) as HTMLElement | null;
      const observer = new IntersectionObserver(
        (entries) => {
          let bestRatio = 0;
          let bestId = "";
          entries.forEach((entry) => {
            if (
              entry.isIntersecting &&
              entry.intersectionRatio > bestRatio
            ) {
              bestRatio = entry.intersectionRatio;
              bestId = entry.target.id;
            }
          });
          if (bestId) setActiveSection(bestId);
        },
        {
          root: scrollEl || null,
          threshold: [0.1, 0.3, 0.5],
          rootMargin: "-60px 0px -40% 0px",
        },
      );

      TAB_SECTIONS[activeTab].forEach((s) => {
        const el = sectionRefs.current.get(s.id);
        if (el) observer.observe(el);
      });

      sectionObserverRef.current = observer;
    }, 60);

    return () => {
      clearTimeout(timer);
      sectionObserverRef.current?.disconnect();
    };
  }, [activeTab]);

  // Detect when tabs bar has scrolled past the top → compact/sticky mode
  useEffect(() => {
    const sentinel = tabsSentinelRef.current;
    if (!sentinel) return;
    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const observer = new IntersectionObserver(
      ([entry]) => setIsTabsSticky(!entry.isIntersecting),
      { root: scrollEl || null, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  const handleSuggestGuest = useCallback(() => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setShowSuggestionModal(true);
  }, [userSignedIn]);

  const handleSuggestTopic = useCallback(() => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setTopicsInitialText(undefined);
    setShowTopicsModal(true);
  }, [userSignedIn]);

  const handlePodcastShare = useCallback(() => {
    setShareContext({ type: "podcast" });
  }, []);

  const handleShare = useCallback((context: ShareContext) => {
    setShareContext(context);
  }, []);

  const scrollToElement = useCallback((el: HTMLElement) => {
    // Use the measured compact sticky bar height when available; fall back to
    // 52px (py-2.5 × 2 + ~32px button) so the offset is stable regardless of
    // whether the bar is currently expanded or compact when this runs.
    const stickyHeight = isTabsSticky
      ? (stickyBarRef.current?.offsetHeight ?? 52)
      : 52;
    const offset = stickyHeight + 24;
    const scrollContainer = document.querySelector("[data-app-shell-main]");
    if (scrollContainer) {
      const offsetTop =
        el.getBoundingClientRect().top -
        scrollContainer.getBoundingClientRect().top +
        scrollContainer.scrollTop -
        offset;
      scrollContainer.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [isTabsSticky]);

  const scrollToSection = useCallback(
    (sectionId: string) => {
      const el = sectionRefs.current.get(sectionId);
      if (el) scrollToElement(el);
    },
    [scrollToElement],
  );

  // After a tab switch, flush any pending scroll once the new sections are in the DOM
  useEffect(() => {
    const sectionId = pendingScrollRef.current;
    if (!sectionId) return;
    pendingScrollRef.current = null;
    // One rAF is enough — React flushes state synchronously in most cases,
    // but the rAF ensures layout is complete before we measure positions.
    const raf = requestAnimationFrame(() => {
      const el = sectionRefs.current.get(sectionId);
      if (el) scrollToElement(el);
    });
    return () => cancelAnimationFrame(raf);
  }, [activeTab, scrollToElement]);

  // Cross-tab aware navigation: switches tab then scrolls to a specific section
  const handleSectionClick = useCallback(
    (sectionId: string) => {
      const targetTab = SECTION_TAB[sectionId];
      if (targetTab && targetTab !== activeTab) {
        pendingScrollRef.current = sectionId; // override first-section default
        changeTab(targetTab);
      } else {
        scrollToSection(sectionId);
      }
    },
    [activeTab, changeTab, scrollToSection],
  );

  const registerRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) {
      sectionRefs.current.set(id, el);
    } else {
      sectionRefs.current.delete(id);
    }
  }, []);

  const currentSections = TAB_SECTIONS[activeTab];

  return (
    <TooltipProvider delayDuration={200}>
      <>
        <Head>
          <title>Help Shape the Tucker Carlson Show | dLogos</title>
          <meta
            name="description"
            content="Suggest and vote for guests on the Tucker Carlson Show. Shape the conversations that matter."
          />
          <meta name="robots" content="noindex, nofollow" />
          <meta property="og:type" content="website" />
          <meta
            property="og:title"
            content="Help Shape the Tucker Carlson Show"
          />
          <meta
            property="og:description"
            content="Suggest and vote for guests on the Tucker Carlson Show."
          />
          <meta property="og:image" content={v31PodcastMeta.image} />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:site" content="@dlogosxyz" />
          <meta
            name="twitter:title"
            content="Help Shape the Tucker Carlson Show"
          />
          <meta name="twitter:image" content={v31PodcastMeta.image} />
        </Head>

        {/* Global style overrides */}
        <style jsx global>{`
          [data-app-shell-main]
            > #app-scroll-container
            > div
            > footer.bg-\\[\\#fbf6f0\\] {
            display: none;
          }
          [data-app-shell-main] {
            padding-top: 3.5rem !important;
          }
          div.ml-20:has(> [data-app-shell-main]) {
            margin-left: 4rem !important;
          }
          div.ml-72:has(> [data-app-shell-main]) {
            margin-left: 16rem !important;
          }
          body[app-shell-enabled="true"] {
            position: static !important;
            top: auto !important;
          }
          :is(.dark) [data-radix-portal] [data-state] {
            --background: 0 0% 0%;
          }
          /* TODO: morph animation CSS — commented out, restore when ready
          .dld-morph-bar { ... }
          .dld-morph-inner { ... }
          .dld-morph-tab { ... }
          .dld-morph-tab-inactive { ... }
          .dld-morph-compact { ... }
          */
        `}</style>

        <div className="min-h-screen bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
          <V3ClaimBanner />

          <main>
            {/* ═══ Hero ═══ */}
            <section id="hero">
              <V3Hero
                podcast={{ ...v31PodcastMeta, hostHandle: "TuckerCarlson" }}
                stats={v31Stats}
                topNominees={v31Nominees.slice(0, 3)}
                topTopics={v31Topics.slice(0, 3)}
                topContributors={v31Contributors.slice(0, 3)}
                onSuggestGuest={handleSuggestGuest}
                onShare={handlePodcastShare}
                onShareItem={handleShare}
                onScrollTo={handleSectionClick}
              >
                <V3ActivityFeed
                  activities={v31Activities}
                  onShare={handleShare}
                />
              </V3Hero>
            </section>

            {/* ════════════════════════════════════════
                Heading Tabs — sticky on scroll
               ════════════════════════════════════════ */}

            {/* Sentinel: when this leaves the viewport the tabs enter compact/sticky mode */}
            <div ref={tabsSentinelRef} aria-hidden />

            <div
              ref={stickyBarRef}
              className={`sticky top-0 z-40 transition-all duration-300 ${
                isTabsSticky
                  ? "py-2.5 bg-white/95 dark:bg-[#0e0b16]/95 backdrop-blur-xl border-b border-gray-100 dark:border-dld-white/[0.07] shadow-sm"
                  : "pt-10 sm:pt-14 pb-2 sm:pb-4"
              }`}
            >
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex items-center min-w-0">

                  {/* ── Tabs (primary nav) ── */}
                  <div className="flex items-center gap-5 shrink-0">
                    {(["episodes", "community"] as TabId[]).map((tab) => (
                      <button
                        key={tab}
                        onClick={() => switchTab(tab)}
                        style={{ fontSize: isTabsSticky ? "0.9375rem" : "clamp(2rem, 4.5vw, 3rem)" }}
                        className={`font-author font-bold transition-all duration-300 cursor-pointer leading-tight capitalize ${
                          isTabsSticky ? "pb-0.5" : ""
                        } ${
                          activeTab === tab
                            ? isTabsSticky
                              ? "text-gray-900 dark:text-white border-b-2 border-gray-900 dark:border-white"
                              : "text-gray-900 dark:text-white"
                            : isTabsSticky
                            ? "text-gray-400 dark:text-gray-500 border-b-2 border-transparent hover:text-gray-600 dark:hover:text-gray-400"
                            : "text-gray-200 dark:text-gray-800 hover:text-gray-300 dark:hover:text-gray-700"
                        }`}
                      >
                        {tab === "episodes" ? "Episodes" : "Community"}
                      </button>
                    ))}
                  </div>

                  {/* ── Divider + Section pills (secondary nav) — sticky only ── */}
                  {isTabsSticky && (
                    <>
                      {/* Vertical rule separating tabs from sections */}
                      <div className="w-px h-4 self-center bg-gray-200 dark:bg-white/15 shrink-0 mx-4" />

                      <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1 scrollbar-none">
                        {currentSections.map((s) => (
                          <button
                            key={s.id}
                            onClick={() => scrollToSection(s.id)}
                            className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-200 whitespace-nowrap ${
                              activeSection === s.id
                                ? "bg-gray-100 dark:bg-white/[0.09] text-gray-900 dark:text-white"
                                : "text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/[0.05]"
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* ════════════════════════════════════════
                Episodes Panel
               ════════════════════════════════════════ */}
            {activeTab === "episodes" && (
              <>
                {/* Featured Episodes */}
                <section
                  id="showcase"
                  ref={(el) => registerRef("showcase", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <EpisodeShowcase episodes={v31ShowcaseEpisodes} />
                  </div>
                </section>

                {/* Past Episodes */}
                <section
                  id="past-episodes"
                  ref={(el) => registerRef("past-episodes", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <LatestEpisodes
                      episodes={v31Episodes}
                      podcastImage={v31PodcastMeta.image}
                      onShare={handleShare}
                    />
                  </div>
                </section>

                {/* Dive Deeper */}
                <section
                  id="dive-deeper"
                  ref={(el) => registerRef("dive-deeper", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <V3DiveDeeper links={DIVE_LINKS} podcastName="Tucker Carlson" />
                  </div>
                </section>
              </>
            )}

            {/* ════════════════════════════════════════
                Community Panel
               ════════════════════════════════════════ */}
            {activeTab === "community" && (
              <>
                {/* Next Episode — Voting */}
                <section
                  id="next-episode"
                  ref={(el) => registerRef("next-episode", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <NextEpisodeVision
                      possibilities={v31EpisodePossibilities}
                      countdown={v31Countdown}
                      onVote={(id) =>
                        console.log("Vote for possibility:", id)
                      }
                      onVoteQuestion={(qId) =>
                        console.log("Vote for question:", qId)
                      }
                      onScrollTo={handleSectionClick}
                    />
                  </div>
                </section>

                {/* Guests — Nominations */}
                <section
                  id="nominations"
                  ref={(el) => registerRef("nominations", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <NominationCarousel
                      cards={v31NominationCards}
                      onVote={(xHandle) => console.log("Vote for:", xHandle)}
                      onShare={(card) => handleShare({ type: "nominee", name: card.guest.name, xHandle: card.guest.xHandle, field: card.guest.field, voteCount: card.guest.voteCount, rank: card.guest.rank })}
                      onSuggestGuest={handleSuggestGuest}
                      onSuggestTopic={handleSuggestTopic}
                      onScrollToTopics={() => scrollToSection("topics")}
                    />
                  </div>
                </section>

                {/* Topics & Questions */}
                <section
                  id="topics"
                  ref={(el) => registerRef("topics", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <TopicGrid
                      cards={v31TopicCards}
                      onAskQuestion={() => {
                        setTopicsInitialText(undefined);
                        setShowTopicsModal(true);
                      }}
                      onSuggestGuest={handleSuggestGuest}
                      onShare={(card) =>
                        handleShare({
                          type: "topic",
                          text: card.title,
                          topicType: card.type,
                          upvotes: card.topicUpvotes,
                          submitter: "",
                        })
                      }
                      onSuggestTopic={handleSuggestTopic}
                      onScrollToNominations={() => scrollToSection("nominations")}
                    />
                  </div>
                </section>

                {/* Community Highlights */}
                <HighlightsCollapsible>
                  <section
                    id="highlights"
                    ref={(el) => registerRef("highlights", el)}
                    className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5"
                  >
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                      <CommunityHighlightsV2
                        podcastId={DWARKESH_PODCAST.id}
                        podcastSlug={DWARKESH_PODCAST.slug}
                        podcastName={DWARKESH_PODCAST.name}
                        hideExpandButton
                      />
                    </div>
                  </section>
                </HighlightsCollapsible>

                {/* Top Fans */}
                <section
                  id="community"
                  ref={(el) => registerRef("community", el)}
                  className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5"
                >
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <V3CommunityLeaderboard
                      contributors={v31Contributors}
                      onShare={handleShare}
                    />
                  </div>
                </section>
              </>
            )}

            <section className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <V3SimilarPods pods={v31SimilarPods} />
              </div>
            </section>
          </main>

          <footer className="py-8 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center" />
          </footer>
        </div>

        {/* Share Modal */}
        {shareContext && (
          <V3ShareModal
            isOpen={!!shareContext}
            onClose={() => setShareContext(null)}
            context={shareContext}
            previewImageUrl={v31PodcastMeta.image}
          />
        )}

        {/* Guest Suggestion Modal */}
        <DwarkeshGuestSuggestionModal
          isOpen={showSuggestionModal}
          onClose={() => setShowSuggestionModal(false)}
          onSuccess={() => setShowSuggestionModal(false)}
          podcast={TUCKER_PODCAST}
        />

        {/* Topics Modal */}
        <AtomicTopics
          open={showTopicsModal}
          onOpenChange={(open) => {
            setShowTopicsModal(open);
            if (!open) setTopicsInitialText(undefined);
          }}
          podcastId={TUCKER_PODCAST.id}
          podcastSlug={TUCKER_PODCAST.slug}
          directCreateMode
          initialText={topicsInitialText}
          variant={resolvedTheme === "dark" ? "dark" : undefined}
        />

        {/* Auth Dialog */}
        <AuthenticationDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          onComplete={() => {
            setShowAuthDialog(false);
            setShowSuggestionModal(true);
          }}
          title="Sign in to suggest a guest"
          description="Join the community to suggest and vote for guests you want to see on the Tucker Carlson Show."
        />
      </>
    </TooltipProvider>
  );
}

