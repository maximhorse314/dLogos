import React, { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BoostCard,
  CaseSection,
  conversationData,
  FeaturedVideosSection,
  HeroSection,
  HowItWorksSection,
  LiveActivityStrip,
  MobileBottomBar,
  RallyCard,
  RecentSupportersCard,
  RelatedSection,
  SectionNav,
  SharePageSection,
  SupportersSection,
  TopicsSection,
  useActivityToaster,
  VenuesSection,
  VoicesSection,
  VoteCard,
} from "@/prototypes/conversation/components";
import type { ConversationTopic, ConversationVenue } from "@/prototypes/conversation/components";

/**
 * Conversation Nomination prototype — a hybrid of the guest nomination page
 * and the debate prototype: one petition-style nomination for a conversation
 * BETWEEN two people. It follows the nomination page's structure — sticky
 * section nav, left content column + sticky right-rail vote card, the same
 * section flow (context → topics → venues → supporters) — with the debate's
 * head-to-head presentation folded in. All state is client-side mock data.
 *
 * Design doc: docs/superpowers/specs/2026-07-28-conversation-nomination-prototype-design.md
 */
export default function ConversationPrototypePage() {
  const data = conversationData;

  const [votesCount, setVotesCount] = useState(data.votesCount);
  const [hasVoted, setHasVoted] = useState(false);
  const [topics, setTopics] = useState<ConversationTopic[]>(data.topics);
  const [votedTopicIds, setVotedTopicIds] = useState<ReadonlySet<string>>(new Set());
  const [venues, setVenues] = useState<ConversationVenue[]>(data.venues);
  const [chosenVenueId, setChosenVenueId] = useState<string | null>(null);

  useActivityToaster(data);

  const pairing = useMemo(
    () => `${data.speakerA.shortName} × ${data.speakerB.shortName}`,
    [data.speakerA.shortName, data.speakerB.shortName]
  );

  const handleVote = useCallback(() => {
    if (hasVoted) return;
    setHasVoted(true);
    setVotesCount((n) => n + 1);
    toast.message(`You're in — vote #${(votesCount + 1).toLocaleString()}`, {
      description: `Your name is on the wall for ${pairing}. Now shape what gets discussed.`,
      position: "bottom-right",
      duration: 4000,
    });
  }, [hasVoted, pairing, votesCount]);

  const handleShare = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.message("Link copied", {
        description: `Send it to someone who needs ${pairing} to happen.`,
        position: "bottom-right",
        duration: 3000,
      });
    } catch {
      toast.error("Couldn't copy link", { position: "bottom-right" });
    }
  }, [pairing]);

  const handleTopicUpvote = useCallback(
    (id: string) => {
      const alreadyVoted = votedTopicIds.has(id);
      setVotedTopicIds((prev) => {
        const next = new Set(prev);
        if (alreadyVoted) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      setTopics((prev) =>
        prev.map((t) => (t.id === id ? { ...t, votes: t.votes + (alreadyVoted ? -1 : 1) } : t))
      );
    },
    [votedTopicIds]
  );

  const handleSuggestTopic = useCallback((text: string) => {
    const isQuestion = text.trim().endsWith("?");
    const id = `suggested-${Date.now()}`;
    setTopics((prev) => [
      ...prev,
      { id, type: isQuestion ? "question" : "topic", text, votes: 1, target: "both" },
    ]);
    setVotedTopicIds((prev) => new Set(prev).add(id));
    toast.message("Suggestion added", {
      description: "It starts with your vote — rally others to push it up.",
      position: "bottom-right",
      duration: 3500,
    });
  }, []);

  const handleVoteVenue = useCallback(
    (id: string) => {
      if (id === chosenVenueId) return;
      setVenues((prev) =>
        prev.map((v) => {
          if (v.id === id) return { ...v, votes: v.votes + 1 };
          if (v.id === chosenVenueId) return { ...v, votes: v.votes - 1 };
          return v;
        })
      );
      const venue = venues.find((v) => v.id === id);
      toast.message(
        chosenVenueId ? `Moved your call to ${venue?.name ?? "this venue"}` : `Calling for ${venue?.name ?? "this venue"}`,
        {
          description: "One call each — the leading room gets pitched first.",
          position: "bottom-right",
          duration: 3500,
        }
      );
      setChosenVenueId(id);
    },
    [chosenVenueId, venues]
  );

  return (
    <div className="min-h-screen">
      <SectionNav data={data} />

      {/* Contained two-column grid, mirroring the nomination page's layout:
          content column + 356px sticky right rail. */}
      <div className="mx-auto max-w-[1440px] px-6 pb-16 md:px-10">
        <div className="grid grid-cols-1 gap-6 md:gap-10 lg:grid-cols-[minmax(0,1fr)_356px] lg:gap-20">
          <div className="min-w-0 pb-32 pt-8 sm:pb-14 md:pb-0">
            <HeroSection
              data={data}
              topics={topics}
              votedTopicIds={votedTopicIds}
              onTopicUpvote={handleTopicUpvote}
            />

            {/* Vote card inline on small screens — the rail takes over on lg. */}
            <div className="pb-8 lg:hidden">
              <VoteCard
                data={data}
                votesCount={votesCount}
                hasVoted={hasVoted}
                onVote={handleVote}
                onShare={handleShare}
              />
            </div>

            <LiveActivityStrip data={data} />
            <CaseSection data={data} />
            <VenuesSection
              data={data}
              venues={venues}
              chosenVenueId={chosenVenueId}
              onVoteVenue={handleVoteVenue}
            />
            <VoicesSection data={data} />
            <TopicsSection
              data={data}
              topics={topics}
              votedTopicIds={votedTopicIds}
              onUpvote={handleTopicUpvote}
              onSuggest={handleSuggestTopic}
            />
            <SupportersSection data={data} votesCount={votesCount} />
            <FeaturedVideosSection data={data} />
            <HowItWorksSection />
            <SharePageSection data={data} />
            <RelatedSection data={data} />
          </div>

          <aside className="hidden lg:block">
            {/* Scrollable rail, same mechanics as the real page: sticky with a
                viewport-capped height and a hidden scrollbar. */}
            <div
              className="sticky space-y-4 overflow-y-auto pb-6 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
              style={{ top: "calc(47px + 4rem)", maxHeight: "calc(100vh - 47px - 4rem)" }}
            >
              <VoteCard
                data={data}
                votesCount={votesCount}
                hasVoted={hasVoted}
                onVote={handleVote}
                onShare={handleShare}
              />
              <BoostCard />
              <RecentSupportersCard data={data} />
              <RallyCard data={data} />
            </div>
          </aside>
        </div>
      </div>

      <MobileBottomBar
        data={data}
        votesCount={votesCount}
        hasVoted={hasVoted}
        onVote={handleVote}
        onShare={handleShare}
      />
    </div>
  );
}
