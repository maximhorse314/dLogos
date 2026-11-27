import React, { useState } from "react";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Play, ExternalLink } from "lucide-react";
import Image from "next/image";
// Dynamically import ReactPlayer to avoid SSR issues
const ReactPlayer = dynamic(() => import("react-player/youtube"), {
  ssr: false,
  loading: () => (
    <div className="w-full bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse flex items-center justify-center" style={{ aspectRatio: "16/9" }}>
      <Play className="h-12 w-12 text-gray-400" />
    </div>
  ),
});
interface YouTubeEmbedProps {
  url: string;
  title?: string | undefined;
  description?: string | undefined;
  className?: string;
  autoPlay?: boolean;
  showTitle?: boolean;
}
export const YouTubeEmbed: React.FC<YouTubeEmbedProps> = ({
  url,
  title,
  description,
  className = "",
  autoPlay = false,
  showTitle = true
}) => {
  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [hasError, setHasError] = useState(false);
  const [showPlayer, setShowPlayer] = useState(autoPlay);
  // maxres does not exist for every video, so the thumbnail has a fallback rung.
  // It is STATE rather than an imperative `img.src = ...` because next/image
  // owns the element's src and restores it on the next render, which would
  // bounce the fallback straight back to the 404.
  const [thumbQuality, setThumbQuality] = useState<"maxresdefault" | "hqdefault">("maxresdefault");
  // TODO display fallback message if no URL is provided
  if (!url) return <>No video URL provided.</>;
  // Extract video ID from various YouTube URL formats
  const getVideoId = (url: string): string | null => {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
      /youtube\.com\/watch\?.*v=([^&\n?#]+)/,
      /youtube\.com\/shorts\/([^&\n?#]+)/, // Support for YouTube Shorts
    ];
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    return null;
  };
  const videoId = getVideoId(url);
  // Generate YouTube thumbnail URL
  const getThumbnailUrl = (videoId: string): string =>
    `https://img.youtube.com/vi/${videoId}/${thumbQuality}.jpg`;
  const handlePlayClick = () => {
    setShowPlayer(true);
    setIsPlaying(true);
  };
  if (!videoId || hasError) {
    return (
      <Card className={`p-4 border-dashed border-2 ${className}`}>
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              {title ?? "YouTube Video"}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Unable to load video.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.open(url, "_blank")}
          >
            <ExternalLink className="h-4 w-4 mr-1" />
            Open
          </Button>
        </div>
      </Card>
    );
  }
  return (
    <div className={`overflow-hidden ${className}`}>
      <div className="w-full relative" style={{ aspectRatio: "16/9" }}>
        {!showPlayer ? (
          // Custom thumbnail with play button
          <div
            className="relative w-full h-full cursor-pointer group"
            onClick={handlePlayClick}
          >
            <Image
              fill
              sizes="(min-width: 768px) 700px, 100vw"
              src={getThumbnailUrl(videoId)}
              alt={title ?? "YouTube Video"}
              className="w-full h-full object-cover"
              onError={() => {
                if (thumbQuality === "maxresdefault") {
                  setThumbQuality("hqdefault");
                } else {
                  setHasError(true);
                }
              }}
            />
            {/* Play button overlay */}
            <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-30 group-hover:bg-opacity-40 transition-all duration-200">
              <div className="bg-red-600 rounded-full p-4 group-hover:scale-110 transition-transform duration-200 shadow-lg">
                <Play className="h-8 w-8 text-white fill-white ml-1" />
              </div>
            </div>
            {/* YouTube logo */}
            <div className="absolute bottom-3 right-3">
              <div className="bg-red-600 px-3 py-1.5 rounded-md text-white text-xs font-bold shadow-lg">
                YouTube
              </div>
            </div>
          </div>
        ) : (
          // ReactPlayer when playing
          <ReactPlayer
            url={url}
            width="100%"
            height="100%"
            playing={isPlaying}
            controls={true}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => setHasError(true)}
          />
        )}
      </div>
    </div>
  );
};
export default YouTubeEmbed;






