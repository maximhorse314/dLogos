import React, { useState, useEffect } from "react";
import { Loader2, Megaphone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import Text from "@/components/ui/atoms/typography/Text";
import { CampaignTopicCard } from "./CampaignTopicCard";
import type { SpeakerCampaign, PodcastCampaign } from "@/interfaces/campaign";

type CampaignTopic = SpeakerCampaign | PodcastCampaign;

interface CampaignTopicsSectionProps {
  title: string;
  campaigns: CampaignTopic[];
  isLoading: boolean;
  emptyMessage?: string;
  onVote?: (campaignSlug: string, speakerId: string, hasVoted: boolean) => Promise<{ success: boolean; voted: boolean; voteCount: number }>;
  onShare?: (campaign: CampaignTopic) => void;
}

export const CampaignTopicsSection: React.FC<CampaignTopicsSectionProps> = ({
  title,
  campaigns,
  isLoading,
  emptyMessage = "No campaign topics yet",
  onVote,
  onShare,
}) => {
  // Track if we've finished the initial client-side data fetch
  // During SSR, isLoading is false because no request is made
  // We need to show loading state until we've fetched data on the client
  const [hasAttemptedFetch, setHasAttemptedFetch] = useState(false);

  useEffect(() => {
    // Mark that we've started the client-side fetch process
    // Wait a tick to allow SWR to start its request
    const timer = setTimeout(() => {
      setHasAttemptedFetch(true);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  // Consider loading if:
  // 1. SWR says it's loading, OR
  // 2. We haven't attempted the fetch yet (initial client render)
  const effectivelyLoading = isLoading || !hasAttemptedFetch;

  // Don't render if no campaigns and not loading (after fetch attempt)
  if (!effectivelyLoading && campaigns.length === 0) {
    return null;
  }

  return (
    <section className="mb-8">
      <Card>
        <CardContent className="p-6">
          <Text variant="h4" className="mb-4">
            {title}
          </Text>

          {effectivelyLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : campaigns.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <Megaphone className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>{emptyMessage}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {campaigns.map((campaign) => (
                <CampaignTopicCard
                  key={campaign.id}
                  campaign={campaign}
                  onVote={onVote}
                  onShare={onShare}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
};
