"use client";

import React, { useState, useCallback, useRef } from "react";
import Head from "next/head";
import { TooltipProvider } from "@/components/ui/tooltip";

// Explore components — above the fold (eagerly loaded)
import { ExploreHero } from "@/prototypes/v3-explore/components/ExploreHero";
import { ExploreMomentumCards } from "@/prototypes/v3-explore/components/ExploreMomentumCards";

// V3 shared components
import { V3ActivityFeed } from "@/prototypes/v3-dwarkesh/components/V3ActivityFeed";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";
import { V3ShareModal } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";

// Auth
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";

// Data hooks for activity ticker
import { useHottestNominees } from "@/hooks/useHottestNominees";
import { nominationToActivity } from "@/prototypes/v3-explore/components/helpers";

// Dynamic imports for below-the-fold components (code-split)
import dynamic from "next/dynamic";

const ExploreEditorsPick = dynamic(
  () => import("@/prototypes/v3-explore/components/ExploreEditorsPick").then((m) => m.ExploreEditorsPick),
  { ssr: false, loading: () => <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"><div className="h-48 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] animate-pulse" /></div> }
);

const ExploreDreamGuests = dynamic(
  () => import("@/prototypes/v3-explore/components/ExploreDreamGuests").then((m) => m.ExploreDreamGuests),
  { ssr: false, loading: () => <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"><div className="h-48 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] animate-pulse" /></div> }
);

const ExplorePodcastGrid = dynamic(
  () => import("@/prototypes/v3-explore/components/ExplorePodcastGrid").then((m) => m.ExplorePodcastGrid),
  { ssr: false, loading: () => <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"><div className="h-64 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] animate-pulse" /></div> }
);

const ExploreTopQuestions = dynamic(
  () => import("@/prototypes/v3-explore/components/ExploreTopQuestions").then((m) => m.ExploreTopQuestions),
  { ssr: false, loading: () => <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"><div className="h-48 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] animate-pulse" /></div> }
);

const ExploreBrowse = dynamic(
  () => import("@/prototypes/v3-explore/components/ExploreBrowse").then((m) => m.ExploreBrowse),
  { ssr: false, loading: () => <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"><div className="h-64 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] animate-pulse" /></div> }
);

const ExploreCommunityChampions = dynamic(
  () => import("@/prototypes/v3-explore/components/ExploreCommunityChampions").then((m) => m.ExploreCommunityChampions),
  { ssr: false, loading: () => <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"><div className="h-48 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] animate-pulse" /></div> }
);

const ExploreNavigation = dynamic(
  () => import("@/prototypes/v3-explore/components/ExploreNavigation").then((m) => m.ExploreNavigation),
  { ssr: false }
);

// Newsletter
import { NewsletterSubscription } from "@/components/ui/organisms/newsletter";

export default function V3ExplorePage() {
  // Share modal
  const [shareContext, setShareContext] = useState<ShareContext | null>(null);
  const handleShare = useCallback((context: ShareContext) => {
    setShareContext(context);
  }, []);

  // Auth
  const { userSignedIn } = useAuthState();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [authTitle, setAuthTitle] = useState("Sign in");
  const [authDescription, setAuthDescription] = useState("");

  const requireAuth = useCallback((title: string, description: string, onComplete: () => void) => {
    if (userSignedIn) {
      onComplete();
      return;
    }
    setAuthTitle(title);
    setAuthDescription(description);
    setShowAuthDialog(true);
  }, [userSignedIn]);

  const handleSuggestGuest = useCallback(() => {
    requireAuth(
      "Sign in to nominate a guest",
      "Join the community to nominate and vote for guests on your favorite podcasts.",
      () => { window.location.href = "/podcasts/nominate"; }
    );
  }, [requireAuth]);

  const handleSuggestTopic = useCallback(() => {
    requireAuth(
      "Sign in to suggest a topic",
      "Join the community to suggest topics and questions for upcoming episodes.",
      () => { /* Scroll to questions section */ }
    );
  }, [requireAuth]);

  const handleVote = useCallback((xHandle: string, podcastId: string) => {
    requireAuth(
      "Sign in to vote",
      "Join the community to vote for guests you want to see on your favorite podcasts.",
      () => { window.location.href = `/podcasts/nominate`; }
    );
  }, [requireAuth]);

  // Ref for Browse section (scroll target)
  const browseRef = useRef<HTMLDivElement>(null);
  const scrollToBrowse = useCallback(() => {
    const scrollContainer = document.querySelector("[data-app-shell-main]");
    if (browseRef.current && scrollContainer) {
      const stickyOffset = 100;
      const offsetTop = browseRef.current.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top + scrollContainer.scrollTop - stickyOffset;
      scrollContainer.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else if (browseRef.current) {
      browseRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // Activity ticker data
  const { nominations: recentNominations } = useHottestNominees({
    limit: 20,
    sortBy: "new",
    includeNominee: true,
    includePodcast: true,
  });

  const activities = recentNominations.map((n, i) => nominationToActivity(n, i));

  return (
    <TooltipProvider delayDuration={200}>
      <>
        <Head>
          <title>dLogos — Shape the Conversations That Matter</title>
          <meta name="description" content="Nominate guests, vote on topics, and fund the dialogues you want to hear. Join the community shaping the future of podcasting." />
          <meta name="robots" content="noindex, nofollow" />

          <meta property="og:type" content="website" />
          <meta property="og:title" content="dLogos — Shape the Conversations That Matter" />
          <meta property="og:description" content="Nominate guests, vote on topics, and fund the dialogues you want to hear." />
          <meta property="og:url" content="https://dlogos.xyz" />
          <meta property="og:site_name" content="dLogos" />

          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:site" content="@dlogosxyz" />
          <meta name="twitter:title" content="dLogos — Shape the Conversations That Matter" />
          <meta name="twitter:description" content="Nominate guests, vote on topics, and fund the dialogues you want to hear." />
        </Head>

        {/* App shell CSS overrides */}
        <style jsx global>{`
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
        `}</style>

        <div className="min-h-screen bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
          <main>
            {/* ───── SECTION 1: Hero — Proof-loaded with live stats ───── */}
            <ExploreHero
              onSuggestGuest={handleSuggestGuest}
              onScrollToBrowse={scrollToBrowse}
            />

            {/* ───── SECTION 2: Hot Right Now — Leaderboard race ───── */}
            <section className="py-8 sm:py-14 border-t border-gray-100 dark:border-dld-white/5">
              <ExploreMomentumCards onVote={handleVote} />
            </section>

            {/* ───── SECTION 3: Editorial Block ───── */}
            {/* 3a. Editor's Pick */}
            <section className="py-8 sm:py-12 border-t border-gray-200/60 dark:border-dld-white/[0.08]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExploreEditorsPick onShare={handleShare} />
              </div>
            </section>

            {/* 3b. Live Activity Ticker */}
            {activities.length > 0 && (
              <section className="py-3 border-t border-gray-100 dark:border-dld-white/5">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </span>
                    <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Live Activity</span>
                  </div>
                </div>
                <V3ActivityFeed activities={activities} onShare={handleShare} />
              </section>
            )}

            {/* 3c. Dream Guest Suggestions — in editorial zone, not buried below Browse */}
            <section className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExploreDreamGuests onNominate={handleSuggestGuest} />
              </div>
            </section>

            {/* ───── SECTION 4: Curated Discovery ───── */}
            {/* 4a. Trending Podcasts */}
            <section className="py-6 sm:py-10 border-t border-gray-200/60 dark:border-dld-white/[0.08]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExplorePodcastGrid onShare={handleShare} />
              </div>
            </section>

            {/* 4b. Rising Questions */}
            <section className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExploreTopQuestions onSuggestTopic={handleSuggestTopic} onShare={handleShare} />
              </div>
            </section>

            {/* 4c. Browse & Discover — compact, with search */}
            <section ref={browseRef} className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExploreBrowse onShare={handleShare} />
              </div>
            </section>

            {/* ───── SECTION 5: Community + Wayfinding ───── */}
            <section className="py-6 sm:py-8 border-t border-gray-200/60 dark:border-dld-white/[0.08]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExploreCommunityChampions onShare={handleShare} />
              </div>
            </section>

            <section className="py-6 sm:py-8 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <ExploreNavigation />
              </div>
            </section>

            {/* ───── SECTION 6: Newsletter ───── */}
            <section className="py-6 sm:py-10 border-t border-gray-100 dark:border-dld-white/5">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <NewsletterSubscription />
              </div>
            </section>
          </main>

          {/* Footer */}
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
          />
        )}

        {/* Auth Dialog */}
        <AuthenticationDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          onComplete={() => { setShowAuthDialog(false); }}
          title={authTitle}
          description={authDescription}
        />
      </>
    </TooltipProvider>
  );
}
