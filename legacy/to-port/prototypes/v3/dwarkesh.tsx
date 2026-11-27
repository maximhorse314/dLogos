"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Head from "next/head";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";

import {
  // Data
  v3Sections,
  v3PodcastMeta,
  v3Stats,
  v3Nominees,
  v3Topics,
  v3PastTopics,
  v3Activities,
  v3Episodes,
  v3FeaturedEpisode,
  v3EpisodeClaims,
  v3YourQuestions,
  v3Clips,
  v3Commentary,
  v3Dialogues,
  v3Contributors,
  v3ContentSpread,
  v3FanParticipation,
  v3TopicEvolution,
  v3SpotlightEpisode,
  // Components
  V3ClaimBanner,
  V3SectionNav,
  V3Hero,
  V3NominationLeaderboard,

  V3TopicsQuestions,
  V3ActivityFeed,
  V3LatestEpisodes,
  V3FeaturedEpisode as V3FeaturedEpisodeComponent,
  V3HotClips,
  V3FanCommentary,
  V3FanDialogues,
  V3CommunityLeaderboard,
  V3SectionHeader,
  V3SpotlightEpisode,
  V3SimilarPods,
  V3DiveDeeper,
  V3ShareModal,
  v3SimilarPods,
} from "@/prototypes/v3-dwarkesh/components";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components";
import { DwarkeshGuestSuggestionModal } from "@/components/dwarkesh/DwarkeshGuestSuggestionModal";
import { DwarkeshCommunityHighlights } from "@/components/dwarkesh/DwarkeshCommunityHighlights";
import { AtomicTopics } from "@/components/AtomicTopics";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";
import type { Podcast } from "@/interfaces/podcast";

// Real podcast object for modals
const DWARKESH_PODCAST: Podcast = {
  id: "566c00ab-3814-4815-825e-7efee5b482a4",
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast-9e1ec162",
  image_url: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
  description: "Deeply researched interviews",
};

// Dynamic import for Recharts (SSR issue)
const V3DataInsights = dynamic(
  () => import("@/prototypes/v3-dwarkesh/components/V3DataInsights").then((mod) => mod.V3DataInsights),
  { ssr: false, loading: () => <div className="h-64 rounded-xl dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 animate-pulse" /> }
);

const HIGHLIGHTS_MAX_HEIGHT = 600; // px before collapsing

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

export default function V3DwarkeshPage() {
  const [activeSection, setActiveSection] = useState("hero");
  const [shareContext, setShareContext] = useState<ShareContext | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);

  // Theme
  const { resolvedTheme } = useTheme();

  // Auth & modal state
  const { userSignedIn } = useAuthState();
  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [showTopicsModal, setShowTopicsModal] = useState(false);
  const [topicsInitialText, setTopicsInitialText] = useState<string | undefined>();
  const [showAuthDialog, setShowAuthDialog] = useState(false);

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

  const handleAskQuestion = useCallback((questionText: string) => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setTopicsInitialText(questionText);
    setShowTopicsModal(true);
  }, [userSignedIn]);

  const handlePodcastShare = useCallback(() => {
    setShareContext({ type: "podcast" });
  }, []);

  // Set up IntersectionObserver once, refs register/unregister into it
  useEffect(() => {
    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    observerRef.current = new IntersectionObserver(
      (entries) => {
        // Pick the most-visible intersecting entry
        let best: IntersectionObserverEntry | null = null;
        entries.forEach((entry) => {
          if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
            best = entry;
          }
        });
        if (best) setActiveSection((best as IntersectionObserverEntry).target.id);
      },
      { root: scrollEl || null, threshold: [0.1, 0.3, 0.5], rootMargin: "-60px 0px -40% 0px" }
    );
    // Observe any already-registered refs
    sectionRefs.current.forEach((el) => observerRef.current?.observe(el));
    return () => observerRef.current?.disconnect();
  }, []);


  const handleSectionClick = useCallback((sectionId: string) => {
    const el = sectionRefs.current.get(sectionId);
    if (!el) return;
    const scrollContainer = document.querySelector("[data-app-shell-main]");
    // Account for top navbar (56px) + sticky section nav (~44px)
    const stickyOffset = 140;
    if (scrollContainer) {
      const offsetTop = el.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top + scrollContainer.scrollTop - stickyOffset;
      scrollContainer.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const registerRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) {
      sectionRefs.current.set(id, el);
      observerRef.current?.observe(el);
    } else {
      const prev = sectionRefs.current.get(id);
      if (prev) observerRef.current?.unobserve(prev);
      sectionRefs.current.delete(id);
    }
  }, []);

  const handleShare = useCallback((context: ShareContext) => {
    setShareContext(context);
  }, []);

  return (
    <TooltipProvider delayDuration={200}>
    <>
      <Head>
        <title>Help Dwarkesh Find His Next Great Guest | dLogos</title>
        <meta name="description" content="Suggest and vote for guests on the Dwarkesh Podcast. Join the community in shaping conversations that matter." />
        <meta name="robots" content="noindex, nofollow" />

        {/* Open Graph */}
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Help Dwarkesh Find His Next Great Guest" />
        <meta property="og:description" content="Suggest and vote for guests on the Dwarkesh Podcast. Join the community in shaping conversations that matter." />
        <meta property="og:image" content={v3PodcastMeta.image} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:url" content="https://dlogos.xyz/podcasts/dwarkesh-podcast-9e1ec162" />
        <meta property="og:site_name" content="dLogos" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:site" content="@dlogosxyz" />
        <meta name="twitter:title" content="Help Dwarkesh Find His Next Great Guest" />
        <meta name="twitter:description" content="Suggest and vote for guests on the Dwarkesh Podcast. Join the community in shaping conversations that matter." />
        <meta name="twitter:image" content={v3PodcastMeta.image} />
      </Head>

      {/* Hide AppLayout footer for this dark prototype page */}
      <style jsx global>{`
        [data-app-shell-main] > #app-scroll-container > div > footer.bg-\\[\\#fbf6f0\\] {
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
        /* Prevent modals from breaking AppShell with body scroll lock */
        body[app-shell-enabled="true"] {
          position: static !important;
          top: auto !important;
        }
        /* Community Highlights: dark mode overrides */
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
        /* Community Highlights: Filter tabs — dark mode only */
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
        /* Active filter tab — dark mode */
        :is(.dark) #highlights .flex.gap-1 > button.bg-white,
        :is(.dark) #highlights .flex.gap-1 > button[class*="dark:bg-gray"] {
          background: rgba(139,92,246,0.15) !important;
          color: rgb(139,92,246) !important;
          box-shadow: none !important;
        }
        /* Expand/collapse button — dark mode */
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
        /* Force dark overlay for Radix dialogs — dark mode only */
        :is(.dark) [data-radix-portal] [data-state] {
          --background: 0 0% 0%;
        }
      `}</style>

      <div className="min-h-screen bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
        {/* Claim Banner */}
        <V3ClaimBanner />

        {/* Sticky Section Nav */}
        <V3SectionNav
          sections={v3Sections}
          activeSection={activeSection}
          onSectionClick={handleSectionClick}
          onShare={handlePodcastShare}
        />

        {/* Sections */}
        <main>
          {/* Hero + Activity ticker + Stats */}
          <section id="hero" ref={(el) => registerRef("hero", el)}>
            <V3Hero podcast={v3PodcastMeta} stats={v3Stats} topNominees={v3Nominees.slice(0, 3)} topTopics={v3Topics.slice(0, 3)} topContributors={v3Contributors.slice(0, 3)} onSuggestGuest={handleSuggestGuest} onShare={handlePodcastShare} onShareItem={handleShare} onScrollTo={handleSectionClick}>
              <V3ActivityFeed activities={v3Activities} onShare={handleShare} />
            </V3Hero>
          </section>

          {/* Spotlight Episode */}
          <section id="spotlight" ref={(el) => registerRef("spotlight", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3SpotlightEpisode episode={v3SpotlightEpisode} onShare={handleShare} onAskQuestion={handleAskQuestion} />
            </div>
          </section>

          {/* Community Highlights */}
          <HighlightsCollapsible>
            <section id="highlights" ref={(el) => registerRef("highlights", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <DwarkeshCommunityHighlights
                  podcastId={DWARKESH_PODCAST.id}
                  podcastSlug={DWARKESH_PODCAST.slug}
                  podcastName={DWARKESH_PODCAST.name}
                />
              </div>
            </section>
          </HighlightsCollapsible>

          {/* Nomination Leaderboard */}
          <section id="nominations" ref={(el) => registerRef("nominations", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3NominationLeaderboard nominees={v3Nominees} onShare={handleShare} onSuggestGuest={handleSuggestGuest} />
            </div>
          </section>

          {/* Topics & Questions */}
          <section id="topics" ref={(el) => registerRef("topics", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3TopicsQuestions topics={v3Topics} pastTopics={v3PastTopics} onShare={handleShare} onSuggestTopic={handleSuggestTopic} />
            </div>
          </section>

          {/* Latest Episodes */}
          <section id="episodes" ref={(el) => registerRef("episodes", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3LatestEpisodes episodes={v3Episodes} onShare={handleShare} />
            </div>
          </section>

          {/* Featured Episode + Episode DNA — disabled for now
          <section id="featured" ref={(el) => registerRef("featured", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3FeaturedEpisodeComponent
                episode={v3FeaturedEpisode}
                claims={v3EpisodeClaims}
                questions={v3YourQuestions}
                onShare={handleShare}
              />
            </div>
          </section>
          */}

          {/* Hot Clips — disabled for now
          <section id="clips" ref={(el) => registerRef("clips", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3HotClips clips={v3Clips} onShare={handleShare} />
            </div>
          </section>
          */}

          {/* Fan Dialogues — disabled for now
          <section id="dialogues" ref={(el) => registerRef("dialogues", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3FanDialogues dialogues={v3Dialogues} onShare={handleShare} />
            </div>
          </section>
          */}

          {/* Fan Commentary — disabled for now
          <section id="commentary" ref={(el) => registerRef("commentary", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3FanCommentary commentary={v3Commentary} onShare={handleShare} />
            </div>
          </section>
          */}

          {/* Community Leaderboard */}
          <section id="community" ref={(el) => registerRef("community", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3CommunityLeaderboard contributors={v3Contributors} onShare={handleShare} />
            </div>
          </section>

          {/* Data Insights — disabled for now
          <section id="insights" ref={(el) => registerRef("insights", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3DataInsights
                contentSpread={v3ContentSpread}
                fanParticipation={v3FanParticipation}
                topicEvolution={v3TopicEvolution}
              />
            </div>
          </section>
          */}

          {/* Guest Network — disabled for now
          <section className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3SectionHeader title="Guest Network" subtitle="How guests connect through shared ideas, references, and debates">
                <div className="h-48 rounded-xl border-2 border-dashed border-dld-white/10 flex items-center justify-center">
                  <p className="text-sm text-gray-600">Guest network visualization &mdash; coming soon</p>
                </div>
              </V3SectionHeader>
            </div>
          </section>
          */}

          {/* Dive Deeper */}
          <section id="dive-deeper" ref={(el) => registerRef("dive-deeper", el)} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3DiveDeeper />
            </div>
          </section>

          {/* Similar Pods */}
          <section className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <V3SimilarPods pods={v3SimilarPods} />
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="py-8 border-t border-gray-100 dark:border-dld-white/5">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          </div>
        </footer>
      </div>

      {/* V3 Share Modal (for inline share buttons) */}
      {shareContext && (
        <V3ShareModal
          isOpen={!!shareContext}
          onClose={() => setShareContext(null)}
          context={shareContext}
          previewImageUrl={v3PodcastMeta.image}
        />
      )}

      {/* Guest Suggestion Modal (real, from production) */}
      <DwarkeshGuestSuggestionModal
        isOpen={showSuggestionModal}
        onClose={() => setShowSuggestionModal(false)}
        onSuccess={() => setShowSuggestionModal(false)}
        podcast={DWARKESH_PODCAST}
      />

      {/* Topics/Questions Modal (same as production podcast page) */}
      <AtomicTopics
        open={showTopicsModal}
        onOpenChange={(open) => {
          setShowTopicsModal(open);
          if (!open) setTopicsInitialText(undefined);
        }}
        podcastId={DWARKESH_PODCAST.id}
        podcastSlug={DWARKESH_PODCAST.slug}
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
        description="Join the community to suggest and vote for guests you want to see on the Dwarkesh Podcast."
      />
    </>
    </TooltipProvider>
  );
}
