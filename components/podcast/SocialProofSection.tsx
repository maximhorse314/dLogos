import React, { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Users, TrendingUp, Eye, Activity, Crown } from "lucide-react";
import { PodcastNomination } from "@/interfaces/podcast";
import { 
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
  formatRelativeTime,
} from "@/utils/utils";

interface SocialProofSectionProps {
  guest: PodcastNomination;
  className?: string;
}

export function SocialProofSection({ guest, className = "" }: SocialProofSectionProps) {
  const voteCount = guest.votes_count || 0;
  const votes = guest.votes || [];
  
  // Mock data for additional metrics (in real implementation, these would come from props)
  const viewCount = Math.floor(voteCount * 2.5);
  const shareCount = Math.floor(voteCount * 0.3);
  const trendingRank = voteCount > 50 ? Math.floor(Math.random() * 10) + 1 : null;
  const seenByHost = voteCount > 100; // Mock condition for host/producer visibility

  // Get recent supporters (last 5)
  const recentSupporters = votes.slice(-5).reverse();

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Real-time Metrics */}
      <Card className="border border-border bg-background">
        <CardContent className="p-4 sm:p-6">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold text-foreground">
              Live Momentum
            </h3>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Supporters */}
            <div className="text-center">
              <div className="text-2xl lg:text-3xl font-bold text-green-700 dark:text-green-300">
                {voteCount.toLocaleString()}
              </div>
              <div className="text-xs lg:text-sm text-green-600 dark:text-green-400 font-medium">
                Supporters
              </div>
            </div>

            {/* Views */}
            <div className="text-center">
              <div className="text-2xl lg:text-3xl font-bold text-blue-700 dark:text-blue-300">
                {viewCount.toLocaleString()}
              </div>
              <div className="text-xs lg:text-sm text-blue-600 dark:text-blue-400 font-medium">
                Views
              </div>
            </div>

            {/* Shares */}
            <div className="text-center">
              <div className="text-2xl lg:text-3xl font-bold text-purple-700 dark:text-purple-300">
                {shareCount.toLocaleString()}
              </div>
              <div className="text-xs lg:text-sm text-purple-600 dark:text-purple-400 font-medium">
                Shares
              </div>
            </div>

            {/* Growth Rate */}
            <div className="text-center">
              <div className="text-2xl lg:text-3xl font-bold text-orange-700 dark:text-orange-300">
                +{Math.floor(voteCount * 0.1) || 1}
              </div>
              <div className="text-xs lg:text-sm text-orange-600 dark:text-orange-400 font-medium">
                Today
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Trending and Status Badges */}
      <div className="flex flex-wrap gap-3">
        {/* Trending Rank */}
        {trendingRank && (
          <Badge className="bg-gradient-to-r from-purple-600 to-pink-600 text-white px-4 py-2 text-sm font-medium">
            <TrendingUp className="w-4 h-4 mr-2" />
            #{trendingRank} Trending Nomination
          </Badge>
        )}

        {/* Host/Producer Visibility */}
        {seenByHost && (
          <Badge className="bg-gradient-to-r from-yellow-500 to-orange-500 text-white px-4 py-2 text-sm font-medium">
            <Eye className="w-4 h-4 mr-2" />
            Seen by host/producer
          </Badge>
        )}

        {/* High Engagement */}
        {voteCount > 25 && (
          <Badge className="bg-gradient-to-r from-green-600 to-emerald-600 text-white px-4 py-2 text-sm font-medium">
            <Crown className="w-4 h-4 mr-2" />
            High Engagement
          </Badge>
        )}
      </div>

      {/* Recent Supporters */}
      {recentSupporters.length > 0 && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-5 h-5 text-gray-600 dark:text-gray-400" />
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Recent Supporters
              </h3>
            </div>

            <div className="space-y-3">
              {recentSupporters.map((vote) => (
                <VoterTimeAgoItem
                  key={vote.id}
                  vote={vote}
                />
              ))}
            </div>

            {votes.length > recentSupporters.length && (
              <div className="mt-4 text-center">
                <button className="text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium">
                  View all {votes.length} supporters
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// Component to display voter with time ago (client-side only to avoid hydration issues)
function VoterTimeAgoItem({ vote }: { vote: any }) {
  const [timeAgo, setTimeAgo] = useState<string>("");
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    const updateTimeAgo = () => {
      setTimeAgo(formatRelativeTime(vote.created_at));
    };
    updateTimeAgo();
    // Update every minute for recent times
    const interval = setInterval(updateTimeAgo, 60000);
    return () => clearInterval(interval);
  }, [vote.created_at]);

  const voterName = generateDisplayName(vote.voter);

  return (
    <div className="flex items-center gap-3">
      <HexagonVoterAvatar
        src={getAvatarImageUrl(vote.voter?.image_url)}
        alt={voterName}
        initials={getInitials(voterName)}
        size="sm"
      />
      
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-gray-900 dark:text-white truncate">
          {voterName}
        </div>
        <div className="text-xs text-gray-500 dark:text-gray-400" suppressHydrationWarning>
          Supported {isMounted ? timeAgo : ""}
        </div>
      </div>

      <div className="text-xs text-green-600 dark:text-green-400 font-medium">
        +1
      </div>
    </div>
  );
}
