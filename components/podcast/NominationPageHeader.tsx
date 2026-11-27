import React from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { ExternalLink, Users, TrendingUp, Eye, Share2 } from "lucide-react";
import { PodcastNomination, Podcast } from "@/interfaces/podcast";
import { 
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
} from "@/utils/utils";

interface NominationPageHeaderProps {
  guest: PodcastNomination;
  podcast: Podcast;
  onViewDetails: () => void;
  onSupport: () => void;
  onShare: () => void;
  isSupported?: boolean;
  isLoading?: boolean;
}

export function NominationPageHeader({
  guest,
  podcast,
  onViewDetails,
  onSupport,
  onShare,
  isSupported = false,
  isLoading = false,
}: NominationPageHeaderProps) {
  const displayName = generateDisplayName(guest.nominee);

  const xHandle = guest.x_handle || "";
  const voteCount = guest.votes_count || 0;
  
  // Mock data for views and shares - in real implementation these would come from props
  const viewCount = Math.floor(voteCount * 2.5); // Rough estimate
  const shareCount = Math.floor(voteCount * 0.3); // Rough estimate

  return (
    <div className="bg-background border-b border-border">
      <div className="container mx-auto px-3 sm:px-4 py-6 sm:py-8 md:py-12">
        <div className="max-w-6xl mx-auto">
          {/* Main Header Content - similar to podcast page layout */}
          <div className="bg-background rounded-lg p-4 sm:p-6 md:p-8 border">
            <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
              {/* Left side - Podcast and Nominee Info */}
              <div className="flex-shrink-0">
                <div className="flex items-center gap-4 mb-6">
                  {/* Podcast Logo */}
                  <div className="relative">
                    <PodcastImage
                      src={podcast.image_url || ""}
                      alt={podcast.name}
                      width={80}
                      height={80}
                      className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-lg object-cover"
                    />
                    <div className="absolute -bottom-1 -right-1 bg-orange-500 text-white rounded-full p-1">
                      <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M8 12V8l4 2-4 2z"/>
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM10 2a8 8 0 110 16 8 8 0 010-16z" clipRule="evenodd"/>
                      </svg>
                    </div>
                  </div>

                  {/* Nominee Avatar */}
                  <Avatar className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 border-2 border-border shadow-sm">
                    <AvatarImage 
                      src={getAvatarImageUrl(guest.nominee?.image_url) || undefined} 
                      alt={displayName} 
                      className="object-cover" 
                    />
                    <AvatarFallback className="text-lg sm:text-xl font-bold bg-gradient-to-br from-orange-500 to-red-600 text-white">
                      {getInitials(displayName)}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>

              {/* Right side - Content and Actions */}
              <div className="flex-1 space-y-4 lg:space-y-6">
                {/* Main Title */}
                <div className="space-y-2 sm:space-y-3">
                  <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-bold leading-tight text-center lg:text-left">
                    Nominate{" "}
                    <span className="text-orange-600 dark:text-orange-400">
                      {displayName}
                    </span>{" "}
                    for{" "}
                    <span className="text-blue-600 dark:text-blue-400">
                      {podcast.name}
                    </span>
                  </h1>

                  {/* Nominee Info */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-center lg:justify-start">
                    <span className="text-lg sm:text-xl font-semibold">
                      {displayName}
                    </span>
                    {xHandle && (
                      <a 
                        href={`https://x.com/${xHandle.replace("@", "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors font-medium"
                      >
                        {xHandle.startsWith("@") ? xHandle : `@${xHandle}`}
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Live Stats - matching podcast page style */}
                <div className="flex justify-center lg:justify-start">
                  <div className="flex items-center gap-4 sm:gap-8 md:gap-12 text-center lg:text-left">
                    <div className="flex flex-col items-center gap-y-1">
                      <div className="text-xl sm:text-2xl md:text-3xl font-bold text-orange-600 dark:text-orange-400">
                        {voteCount.toLocaleString()}
                      </div>
                      <div className="text-xs sm:text-sm text-muted-foreground font-medium">
                        {voteCount === 1 ? "supporter" : "supporters"}
                      </div>
                    </div>
                    
                    <div className="w-px h-6 sm:h-8 bg-border"></div>
                    
                    <div className="flex flex-col items-center gap-y-1">
                      <div className="text-xl sm:text-2xl md:text-3xl font-bold text-blue-600 dark:text-blue-400">
                        {viewCount.toLocaleString()}
                      </div>
                      <div className="text-xs sm:text-sm text-muted-foreground font-medium">
                        views
                      </div>
                    </div>
                    
                    <div className="w-px h-6 sm:h-8 bg-border"></div>
                    
                    <div className="flex flex-col items-center gap-y-1">
                      <div className="text-xl sm:text-2xl md:text-3xl font-bold text-green-600 dark:text-green-400">
                        {shareCount.toLocaleString()}
                      </div>
                      <div className="text-xs sm:text-sm text-muted-foreground font-medium">
                        shares
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 justify-center lg:justify-start">
                  <Button
                    onClick={onViewDetails}
                    variant="outline"
                    size="sm"
                    className="w-full sm:w-auto"
                  >
                    View Details
                  </Button>
                  
                  <Button
                    onClick={onSupport}
                    disabled={isLoading}
                    size="sm"
                    className={`w-full sm:w-auto transition-all duration-200 ${
                      isSupported
                        ? "bg-green-600 hover:bg-green-700 text-white"
                        : "bg-orange-600 hover:bg-orange-700 text-white"
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                        {isSupported ? "Supporting..." : "Supporting..."}
                      </>
                    ) : isSupported ? (
                      <>
                        <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                        </svg>
                        Supported
                      </>
                    ) : (
                      <>
                        <Users className="w-4 h-4 mr-2" />
                        Support
                      </>
                    )}
                  </Button>
                  
                  <Button
                    onClick={onShare}
                    variant="outline"
                    size="sm"
                    className="w-full sm:w-auto border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 dark:border-blue-400 dark:text-blue-400"
                  >
                    <Share2 className="w-4 h-4 mr-2" />
                    Share
                  </Button>
                </div>

                {/* Trending Badge */}
                {voteCount > 50 && (
                  <div className="flex justify-center lg:justify-start">
                    <Badge className="bg-gradient-to-r from-purple-600 to-pink-600 text-white px-3 py-1 text-xs font-medium">
                      <TrendingUp className="w-3 h-3 mr-1" />
                      Trending Nomination
                    </Badge>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
