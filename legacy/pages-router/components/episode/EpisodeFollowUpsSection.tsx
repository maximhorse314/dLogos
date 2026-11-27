import React, { useCallback, useMemo } from "react";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { GlassCard, GoldRingAvatar, V3SectionHeader } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import type { EpisodeFollowUp } from "@/lib/episodes/loadEpisodePage";

interface EpisodeFollowUpsSectionProps {
  followUps: EpisodeFollowUp[];
  podcast: {
    id: string;
    slug: string;
    name: string;
    image_url: string | null;
  };
}

/**
 * "Keep the conversation going" — after finishing an episode, surface this
 * podcast's top nominees so a fan can nominate the next guest. Vote goes
 * through the canonical engage chokepoint (quick-vote for an existing nominee;
 * suggest-guest for the ghost card), so vote analytics + auth deferral ride
 * along for free — this component never fires its own vote event.
 */
export function EpisodeFollowUpsSection({
  followUps,
  podcast,
}: EpisodeFollowUpsSectionProps) {
  const engage = useNominateFlow();
  const quickVote = useEngageQuickVote();

  // Minimal Podcast for the engage flows — matches how pages/podcasts/index.tsx
  // constructs a quick-vote target from a partial podcast row.
  const engagePodcast = useMemo<Podcast>(
    () =>
      ({
        id: podcast.id,
        name: podcast.name,
        slug: podcast.slug,
        image_url: podcast.image_url ?? undefined,
      }) as Podcast,
    [podcast.id, podcast.name, podcast.slug, podcast.image_url]
  );

  const handleNominate = useCallback(
    (fu: EpisodeFollowUp) => {
      const [firstName, ...rest] = fu.name.split(" ");
      const speaker: UserIdentity = {
        first_name: firstName || undefined,
        last_name: rest.join(" ") || undefined,
        x_handle: fu.xHandle ?? undefined,
        slug: fu.profileSlug,
        image_url: fu.imageUrl ?? undefined,
      };
      quickVote.trigger({ speaker, podcast: engagePodcast });
    },
    [quickVote, engagePodcast]
  );

  const handleSuggestGuest = useCallback(() => {
    engage.open({
      intent: ENGAGE_INTENTS.SUGGEST_GUEST,
      context: podcast.id,
      startStep: "vote",
      requireAuth: true,
      initialPodcast: engagePodcast,
    });
  }, [engage, podcast.id, engagePodcast]);

  if (followUps.length === 0) return null;

  return (
    <section id="follow-ups" className="scroll-mt-28">
      <V3SectionHeader
        title="Keep the conversation going"
        subtitle="The conversations this episode set up. Nominate a guest to kick off the next campaign."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {followUps.map((fu) => (
            <FollowUpCard
              key={fu.profileSlug}
              fu={fu}
              podcastSlug={podcast.slug}
              onNominate={() => handleNominate(fu)}
            />
          ))}
          <SuggestSomeoneCard onClick={handleSuggestGuest} />
        </div>
      </V3SectionHeader>
      {quickVote.modal}
      {engage.modal}
    </section>
  );
}

function FollowUpCard({
  fu,
  podcastSlug,
  onNominate,
}: {
  fu: EpisodeFollowUp;
  podcastSlug: string;
  onNominate: () => void;
}) {
  return (
    <GlassCard className="flex flex-col p-4">
      <Link
        href={`/podcasts/${podcastSlug}/guests/${fu.profileSlug}`}
        className="flex items-center gap-3 no-underline"
      >
        <GoldRingAvatar
          name={fu.name}
          imageUrl={fu.imageUrl ? getProxiedImageUrl(fu.imageUrl) : null}
          size="lg"
        />
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-gray-900 dark:text-white">
            {fu.name}
          </div>
          {fu.xHandle && (
            <div className="truncate text-[11px] text-gray-500">
              @{fu.xHandle.replace(/^@/, "")}
            </div>
          )}
        </div>
      </Link>
      {fu.pitch && (
        <p className="mt-3 flex-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
          {fu.pitch}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
          <Users className="h-3 w-3" />
          {fu.votes.toLocaleString()} want this
        </span>
        <Button
          variant="primary"
          size="sm"
          className="!h-8 !px-3 !text-xs"
          onClick={onNominate}
        >
          <Plus className="h-3 w-3" />
          Nominate
        </Button>
      </div>
    </GlassCard>
  );
}

function SuggestSomeoneCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-300 bg-transparent p-4 text-center text-gray-500 transition-colors hover:border-dld-gold2 hover:text-dld-goldInk dark:border-white/15"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-current">
        <Plus className="h-4 w-4" />
      </span>
      <span className="text-sm font-semibold">Suggest someone else</span>
    </button>
  );
}
