import React from "react";
import { PodcastBase, PodcastNomination } from "@/interfaces/podcast";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { generateDisplayName, getAvatarImageUrl } from "@/utils/utils";
import { SpeakerCardHero } from "@/components/ui/organisms/cards/speaker-card/variants/SpeakerCardHero";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

interface OtherNomineeCardProps {
  nomination: PodcastNomination;
  podcast: PodcastBase;
}

/**
 * Component for voting on other nominees for the same podcast
 * Each instance manages its own hooks independently
 */
export function OtherNomineeCard({
  nomination,
  podcast,
}: OtherNomineeCardProps) {
  // Each component instance safely calls its own hooks
  const { count: votesCount } = usePodcastNominationVotesCount({
    podcast_id: podcast.id,
    x_handle: nomination.x_handle,
  });
  const engage = useNominateFlow();

  const nomineeDisplayName = generateDisplayName(nomination.nominee);
  const nomineeImage = getAvatarImageUrl(nomination.nominee?.image_url) || "/defaultProfile.jpg";

  const handleVote = () => {
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialSpeaker: {
        x_handle: nomination.x_handle,
        first_name: nomination.nominee?.first_name ?? nomineeDisplayName,
        last_name: nomination.nominee?.last_name,
        image_url: nomination.nominee?.image_url,
      } as any,
      initialPodcast: {
        id: podcast.id,
        name: podcast.name,
        slug: podcast.slug,
        image_url: podcast.image_url,
      } as any,
    });
  };

  return (
    <div className="relative h-80">
      {engage.modal}
      <SpeakerCardHero
        key={nomination.x_handle}
        title={nomineeDisplayName}
        subtitle={`on ${podcast.name}`}
        primaryImage={{
          src: nomineeImage,
          alt: nomineeDisplayName,
        }}
        secondaryTitle={podcast.name}
        secondaryImage={{
          src: podcast.image_url || "/images/podcast_banner.png",
          alt: podcast.name,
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

interface OtherNomineesSectionProps {
  otherNominees: PodcastNomination[];
  podcast: PodcastBase;
}

/**
 * Wrapper component that renders up to 3 OtherNomineeCard components
 * Each card manages its own hooks safely
 */
export function OtherNomineesSection({
  otherNominees,
  podcast,
}: OtherNomineesSectionProps) {
  if (!otherNominees || otherNominees.length === 0) {
    return null;
  }

  return (
    <div className="mb-16">
      <h3 className="text-2xl font-bold mb-6 px-4 sm:px-6 md:px-8">
        More voices on{" "}
        <span className="bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">
          {podcast.name}
        </span>
      </h3>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 px-4 sm:px-6 md:px-8">
        {otherNominees.slice(0, 3).map((nomination) => (
          <OtherNomineeCard
            key={nomination.x_handle}
            nomination={nomination}
            podcast={podcast}
          />
        ))}
      </div>
    </div>
  );
}

