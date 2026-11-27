import { MomentsGrid } from "@/components/podcast/MomentsGrid";
import { CrowdsourceMoments } from "@/components/podcast/CrowdsourceMoments";
import { Card, CardContent } from "@/components/ui/card";
import { Video, ExternalLink } from "lucide-react";
import { PodcastMoment } from "@/interfaces/podcast";
import { KeyedMutator } from "swr";

interface PodcastMomentsProps {
  readonly podcastName: string;
  readonly podcastId?: string;
  readonly moments: PodcastMoment[];
  readonly isLoading: boolean;
  readonly error: any;
  readonly mutate: KeyedMutator<any>;
}

export function PodcastMoments({
  podcastName,
  podcastId,
  moments,
  isLoading,
  error,
  mutate
}: PodcastMomentsProps) {
  const approvedMedia = moments.filter((m: PodcastMoment) => m.status !== "pending");
  const unapprovedMedia = moments.filter((m: PodcastMoment) => m.status === "pending");

  if (isLoading) {
    return <div className="text-center py-12">Loading moments...</div>;
  }

  // If there are moments, show them regardless of authentication status
  if (moments.length > 0) {
    return (
      <div className="w-full space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <p className="text-muted-foreground">
              Fan-submitted moments curated and approved by the dLogos team.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CrowdsourceMoments
              title={`Spotlight content from ${podcastName}`}
              podcastId={podcastId ?? ""}
              podcastTitle={`${podcastName} Discussion`}
              description={`Share your favorite clips, moments, or highlights from ${podcastName}! Your find could be featured on the podcast page!`}
              className="flex-shrink-0"
              subtext="We credit every featured contributor. Your email stays private."
            />
          </div>
        </div>
        <MomentsGrid
          moments={approvedMedia}
          unapprovedMoments={unapprovedMedia}
          compact={true}
          podcastSlug={"podcast-page"}
          className=""
          showDiveDeeper={false}
          useMasonry={true}
          maxColumns={3}
        />
        <style jsx global>{`
          .line-clamp-3 {
            display: -webkit-box;
            -webkit-line-clamp: 3;
            -webkit-box-orient: vertical;
            overflow: hidden;
          }
        `}</style>
      </div>
    );
  }

  // Empty State Banner
  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <p className="text-muted-foreground">
            Fan-submitted moments curated and approved by the dLogos team.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CrowdsourceMoments
            title={`Spotlight content from ${podcastName}`}
            podcastId={podcastId ?? ""}
            podcastTitle={`${podcastName} Discussion`}
            description={`Share your favorite clips, moments, or highlights from ${podcastName}! Your find could be featured on the podcast page!`}
            className="flex-shrink-0"
            subtext="We credit every featured contributor. Your email stays private."
          />
        </div>
      </div>
      <Card className="border-2 border-dashed border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50">
        <CardContent className="p-12 text-center">
          <div className="w-16 h-16 bg-orange-100 dark:bg-orange-900/20 rounded-full flex items-center justify-center mx-auto mb-6">
            <Video className="w-8 h-8 text-orange-500" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-3">
            No clips curated yet
          </h3>
          <p className="text-gray-600 dark:text-gray-400 mb-6 max-w-md mx-auto">
            Be the first to share your favorite moments from{" "}
            <span className="font-medium">{podcastName}</span>! Submit clips,
            highlights, or memorable quotes that deserve to be featured. You
            will be credited!
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
            <CrowdsourceMoments
              title={`Share your favorite moments from ${podcastName}`}
              podcastId={podcastId ?? ""}
              podcastTitle={`${podcastName} Discussion`}
              description={`Share your favorite clips, moments, or highlights from ${podcastName}! Your find could be featured on the podcast page!`}
              className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white font-medium transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-md border-orange-500"
              subtext="We credit every featured contributor. Your email stays private."
            />
            <div className="flex items-center text-sm text-gray-500 dark:text-gray-400">
              <ExternalLink className="w-4 h-4 mr-1" />
              <span>YouTube, Instagram, TikTok, and X Tweets welcome</span>
            </div>
          </div>
          <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              💡 <span className="font-medium">Pro tip:</span> Include
              timestamps for video clips and context for quotes to increase your
              chances of being featured
            </p>
          </div>
        </CardContent>
      </Card>
      <style jsx global>{`
        .line-clamp-3 {
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </div>
  );
}
