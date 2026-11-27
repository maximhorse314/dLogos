import React from "react";
import { PodcastBase } from "@/interfaces/podcast";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { SpeakerCardHero } from "@/components/ui/organisms/cards/speaker-card/variants/SpeakerCardHero";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

interface CrossVoteSectionProps {
  targetPodcast: PodcastBase;
  nomineeDisplayName: string;
  formattedXHandle: string | null;
  guestImageUrl?: string;
}

/**
 * Component for voting on a nominee to appear on a different podcast
 * Each instance manages its own hooks independently
 */
export function CrossVoteCard({
  targetPodcast,
  nomineeDisplayName,
  formattedXHandle,
  guestImageUrl,
}: CrossVoteSectionProps) {
  // Each component instance safely calls its own hooks
  const { count: votesCount } = usePodcastNominationVotesCount({
    podcast_id: targetPodcast.id,
    x_handle: formattedXHandle || undefined,
  });
  const engage = useNominateFlow();

  const guestImage = guestImageUrl || "/defaultProfile.jpg";

  const handleVote = () => {
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialSpeaker: formattedXHandle
        ? ({
            x_handle: formattedXHandle,
            first_name: nomineeDisplayName,
            image_url: guestImageUrl,
          } as any)
        : null,
      initialPodcast: {
        id: targetPodcast.id,
        name: targetPodcast.name,
        slug: targetPodcast.slug,
        image_url: targetPodcast.image_url,
      } as any,
    });
  };

  return (
    <div className="relative h-80">
      {engage.modal}
      <SpeakerCardHero
        key={targetPodcast.id}
        title={nomineeDisplayName}
        subtitle={`on ${targetPodcast.name}`}
        primaryImage={{
          src: guestImage,
          alt: nomineeDisplayName,
        }}
        secondaryTitle={targetPodcast.name}
        secondaryImage={{
          src: targetPodcast.image_url || "/images/podcast_banner.png",
          alt: targetPodcast.name,
          size: "2xl",
        }}
        metric={
          votesCount > 0
            ? {
                value: votesCount,
                label: votesCount === 1 ? "VOTE" : "VOTES",
                icon: "check",
              }
            : undefined
        }
        action={{
          label: "VOTE NOW",
          onClick: handleVote,
          variant: "primary",
        }}
        className="h-80"
      />
    </div>
  );
}

interface CrossVoteSectionWrapperProps {
  emergingPodcasts: PodcastBase[];
  nomineeDisplayName: string;
  formattedXHandle: string | null;
  guestImageUrl?: string;
}

/**
 * Wrapper component that renders up to 3 CrossVoteCard components
 * Each card manages its own hooks safely
 */
export function CrossVoteSection({
  emergingPodcasts,
  nomineeDisplayName,
  formattedXHandle,
  guestImageUrl,
}: CrossVoteSectionWrapperProps) {
  if (!emergingPodcasts || emergingPodcasts.length === 0) {
    return null;
  }

  return (
    <div className="mb-16">
      <h3 className="text-2xl font-bold mb-6 px-4 sm:px-6 md:px-8">
        Where else should{" "}
        <span className="bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 bg-clip-text text-transparent">
          {nomineeDisplayName}
        </span>{" "}
        appear?
      </h3>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 px-4 sm:px-6 md:px-8">
        {emergingPodcasts.slice(0, 3).map((targetPodcast) => (
          <CrossVoteCard
            key={targetPodcast.id}
            targetPodcast={targetPodcast}
            nomineeDisplayName={nomineeDisplayName}
            formattedXHandle={formattedXHandle}
            guestImageUrl={guestImageUrl}
          />
        ))}
      </div>
    </div>
  );
}

