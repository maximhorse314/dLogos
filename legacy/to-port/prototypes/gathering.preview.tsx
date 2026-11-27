import React, { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  AttendeesSection,
  CaseSection,
  gatheringData,
  GettingThereSection,
  HeroSection,
  InviteCard,
  LiveActivityStrip,
  MobileRsvpBar,
  MoreGatheringsSection,
  RecentRsvpsCard,
  RsvpCard,
  ScheduleSection,
  SectionNav,
  SettingSection,
  SponsorCard,
  TopicsSection,
  useActivityToaster,
} from "@/prototypes/gathering/components";
import type { GatheringTopic } from "@/prototypes/gathering/components";

/**
 * Gathering prototype — the conversation-nomination idea taken off the
 * internet and into the world: two people, one real place (Arashiyama, Kyoto),
 * 150 chairs in a garden, and an RSVP instead of a vote. Sibling of
 * /prototypes/conversation; same nomination-page skeleton (sticky section
 * nav, content column + scrollable sticky rail), event-grounded sections
 * (setting, run of show, who's coming, getting there). All state is
 * client-side mock data.
 */
export default function GatheringPrototypePage() {
  const data = gatheringData;

  const [seatsClaimed, setSeatsClaimed] = useState(data.seatsClaimed);
  const [hasSeat, setHasSeat] = useState(false);
  const [livestreamCount, setLivestreamCount] = useState(data.livestreamCount);
  const [joinedLivestream, setJoinedLivestream] = useState(false);
  const [topics, setTopics] = useState<GatheringTopic[]>(data.topics);
  const [votedTopicIds, setVotedTopicIds] = useState<ReadonlySet<string>>(new Set());

  useActivityToaster(data);

  const handleRequestSeat = useCallback(() => {
    if (hasSeat) return;
    setHasSeat(true);
    setSeatsClaimed((n) => n + 1);
    toast.message(`Seat #${(seatsClaimed + 1).toLocaleString()} is yours`, {
      description: `${data.dateLabel}, ${data.venue.name}. Confirmation and the phone-pouch fine print land by email on the real page.`,
      position: "bottom-right",
      duration: 4500,
    });
  }, [hasSeat, seatsClaimed, data.dateLabel, data.venue.name]);

  const handleLivestream = useCallback(() => {
    if (joinedLivestream) return;
    setJoinedLivestream(true);
    setLivestreamCount((n) => n + 1);
    toast.message("You're on the livestream list", {
      description: "The stream link goes out the night before, in every timezone.",
      position: "bottom-right",
      duration: 3500,
    });
  }, [joinedLivestream]);

  const handleCalendar = useCallback(() => {
    toast.message("Saved the date", {
      description: `${data.dateLabel}, ${data.timeLabel}. Calendar wiring comes with the real page.`,
      position: "bottom-right",
      duration: 3500,
    });
  }, [data.dateLabel, data.timeLabel]);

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
    toast.message("Question added to the circle list", {
      description: "Top votes get asked in person at 10:15.",
      position: "bottom-right",
      duration: 3500,
    });
  }, []);

  return (
    <div className="min-h-screen">
      <SectionNav data={data} />

      <div className="mx-auto max-w-[1440px] px-6 pb-16 md:px-10">
        <div className="grid grid-cols-1 gap-6 md:gap-10 lg:grid-cols-[minmax(0,1fr)_356px] lg:gap-20">
          <div className="min-w-0 pb-32 pt-8 sm:pb-14 md:pb-0">
            <HeroSection data={data} seatsClaimed={seatsClaimed} />

            {/* RSVP card inline on small screens — the rail takes over on lg. */}
            <div className="pb-8 lg:hidden">
              <RsvpCard
                data={data}
                seatsClaimed={seatsClaimed}
                hasSeat={hasSeat}
                onRequestSeat={handleRequestSeat}
                livestreamCount={livestreamCount}
                onLivestream={handleLivestream}
                joinedLivestream={joinedLivestream}
              />
            </div>

            <LiveActivityStrip data={data} />
            <SettingSection data={data} />
            <CaseSection data={data} />
            <ScheduleSection data={data} />
            <TopicsSection
              data={data}
              topics={topics}
              votedTopicIds={votedTopicIds}
              onUpvote={handleTopicUpvote}
              onSuggest={handleSuggestTopic}
            />
            <AttendeesSection data={data} seatsClaimed={seatsClaimed} livestreamCount={livestreamCount} />
            <GettingThereSection data={data} />
            <MoreGatheringsSection data={data} />
          </div>

          <aside className="hidden lg:block">
            {/* Scrollable rail, same mechanics as the nomination page. */}
            <div
              className="sticky space-y-4 overflow-y-auto pb-6 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
              style={{ top: "calc(47px + 4rem)", maxHeight: "calc(100vh - 47px - 4rem)" }}
            >
              <RsvpCard
                data={data}
                seatsClaimed={seatsClaimed}
                hasSeat={hasSeat}
                onRequestSeat={handleRequestSeat}
                livestreamCount={livestreamCount}
                onLivestream={handleLivestream}
                joinedLivestream={joinedLivestream}
              />
              <SponsorCard />
              <RecentRsvpsCard data={data} />
              <InviteCard data={data} />
            </div>
          </aside>
        </div>
      </div>

      <MobileRsvpBar
        data={data}
        seatsClaimed={seatsClaimed}
        hasSeat={hasSeat}
        onRequestSeat={handleRequestSeat}
        onCalendar={handleCalendar}
      />
    </div>
  );
}
