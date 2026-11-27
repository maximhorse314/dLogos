"use client";

import React, { useState, useCallback, useMemo } from "react";
import Head from "next/head";
import Link from "next/link";
import { ArrowLeft, Share2 } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";

// Import Signal components
import {
  SignalHero,
  SignalLeaderboard,
  SignalGuestModal,
  SignalActivityTicker,
  SignalMilestoneProgress,
  SignalSupporterRecognition,
  SignalQuestionsSection,
  SignalShareModal,
  // Data
  signalThread,
  signalGuests,
  signalActivities,
  signalMilestone,
  signalSupporters,
  // Types
  type SignalGuest,
} from "@/prototypes/signal/components";

export default function SignalPage() {
  // State for interactions
  const [votedGuestIds, setVotedGuestIds] = useState<Set<string>>(new Set());
  const [upvotedQuestionIds, setUpvotedQuestionIds] = useState<Set<string>>(new Set());
  const [userSupporterNumber, setUserSupporterNumber] = useState<number | null>(null);

  // Modal state
  const [selectedGuest, setSelectedGuest] = useState<SignalGuest | null>(null);
  const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareGuestId, setShareGuestId] = useState<string | undefined>();

  // Calculate total endorsements (votes across all guests + base milestone)
  const totalEndorsements = useMemo(() => {
    const baseEndorsements = signalMilestone.current;
    const additionalVotes = votedGuestIds.size;
    return baseEndorsements + additionalVotes;
  }, [votedGuestIds]);

  // Guest data with updated vote counts
  const guestsWithVotes = useMemo(() => {
    return signalGuests.map((guest) => ({
      ...guest,
      voteCount: guest.voteCount + (votedGuestIds.has(guest.id) ? 1 : 0),
      isVoted: votedGuestIds.has(guest.id),
    }));
  }, [votedGuestIds]);

  // Milestone with updated count
  const milestoneWithProgress = useMemo(() => ({
    ...signalMilestone,
    current: totalEndorsements,
  }), [totalEndorsements]);

  // Handlers
  const handleVote = useCallback((guestId: string) => {
    setVotedGuestIds((prev) => {
      const next = new Set(prev);
      if (next.has(guestId)) {
        next.delete(guestId);
        setUserSupporterNumber(null);
      } else {
        next.add(guestId);
        // Assign supporter number if first vote
        if (prev.size === 0) {
          setUserSupporterNumber(totalEndorsements + 1);
        }
      }
      return next;
    });
  }, [totalEndorsements]);

  const handleShare = useCallback((guestId: string) => {
    setShareGuestId(guestId);
    setIsShareModalOpen(true);
  }, []);

  const handleGuestClick = useCallback((guest: SignalGuest) => {
    setSelectedGuest(guest);
    setIsGuestModalOpen(true);
  }, []);

  const handleUpvoteQuestion = useCallback((questionId: string) => {
    setUpvotedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  }, []);

  const handleSubmitQuestion = useCallback(
    (guestId: string, question: string, topic: string) => {
      // In a real app, this would submit to an API
      console.log("New question submitted:", { guestId, question, topic });
    },
    []
  );

  const handleOpenShareModal = useCallback(() => {
    setShareGuestId(undefined);
    setIsShareModalOpen(true);
  }, []);

  return (
    <>
      <Head>
        <title>Signal: {signalThread.podcast.name} Guest Requests | dLogos</title>
        <meta
          name="description"
          content={`What ${signalThread.engagementStats.replies.toLocaleString()} replies reveal about who should appear on ${signalThread.podcast.name}. See the community-driven guest demand leaderboard.`}
        />
        <meta property="og:title" content={`Signal: ${signalThread.podcast.name} Guest Requests`} />
        <meta
          property="og:description"
          content={`Synthesized from ${signalThread.authorHandle}'s viral thread. ${totalEndorsements.toLocaleString()} community endorsements.`}
        />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
      </Head>

      <div className="min-h-screen bg-gray-50 dark:bg-[#0e0b16]">
        {/* Top Navigation */}
        <nav className="sticky top-0 z-40 bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg border-b border-gray-200 dark:border-gray-800">
          <div className="max-w-6xl mx-auto px-4 py-3">
            <div className="flex items-center justify-between">
              <Link
                href="/prototypes"
                className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="text-sm font-medium">Back to Prototypes</span>
              </Link>
              <Button
                onClick={handleOpenShareModal}
                variant="outline"
                size="sm"
                className="gap-2"
              >
                <Share2 className="w-4 h-4" />
                Share
              </Button>
            </div>
          </div>
        </nav>

        {/* Main Content */}
        <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
          {/* Hero Section */}
          <SignalHero
            thread={signalThread}
            totalEndorsements={totalEndorsements}
            onShareClick={handleOpenShareModal}
          />

          {/* Activity Ticker */}
          <SignalActivityTicker
            activities={signalActivities}
            autoPlaySpeed={35}
          />

          {/* Milestone Progress */}
          <SignalMilestoneProgress milestone={milestoneWithProgress} />

          {/* Guest Leaderboard */}
          <SignalLeaderboard
            guests={guestsWithVotes}
            votedGuestIds={votedGuestIds}
            onVote={handleVote}
            onShare={handleShare}
            onGuestClick={handleGuestClick}
          />

          {/* Supporter Recognition */}
          <SignalSupporterRecognition
            supporters={signalSupporters}
            totalCount={totalEndorsements}
            userSupporterNumber={userSupporterNumber}
          />

          {/* Questions Section */}
          <SignalQuestionsSection
            guests={guestsWithVotes}
            upvotedQuestionIds={upvotedQuestionIds}
            onUpvoteQuestion={handleUpvoteQuestion}
            onSubmitQuestion={handleSubmitQuestion}
          />

          {/* Footer */}
          <footer className="text-center py-8 border-t border-gray-200 dark:border-gray-800">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Signal Page Prototype • Synthesizing community demand into actionable insights
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
              Built with dLogos • Making podcasts more fan-driven
            </p>
          </footer>
        </main>

        {/* Mobile Sticky Bottom Bar */}
        <div className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 p-4">
          <Button
            onClick={handleOpenShareModal}
            className={cn(
              "w-full h-12 text-base font-bold rounded-xl",
              "bg-gradient-to-r from-[#1DA1F2] to-[#0d8bdb]",
              "hover:from-[#0d8bdb] hover:to-[#0a7bc4]",
              "text-white shadow-lg"
            )}
          >
            <Share2 className="w-5 h-5 mr-2" />
            Share insight to X
          </Button>
        </div>

        {/* Add padding for mobile sticky bar */}
        <div className="h-20 lg:hidden" />

        {/* Guest Detail Modal */}
        <SignalGuestModal
          guest={selectedGuest}
          isOpen={isGuestModalOpen}
          onClose={() => setIsGuestModalOpen(false)}
          isVoted={selectedGuest ? votedGuestIds.has(selectedGuest.id) : false}
          onVote={handleVote}
          onShare={handleShare}
          upvotedQuestionIds={upvotedQuestionIds}
          onUpvoteQuestion={handleUpvoteQuestion}
          onSubmitQuestion={handleSubmitQuestion}
        />

        {/* Share Modal */}
        <SignalShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          thread={signalThread}
          guests={guestsWithVotes}
          selectedGuestId={shareGuestId}
          totalEndorsements={totalEndorsements}
          userSupporterNumber={userSupporterNumber}
        />
      </div>
    </>
  );
}
