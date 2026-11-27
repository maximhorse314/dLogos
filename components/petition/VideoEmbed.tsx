import React, { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExternalLink, Play, Pause } from "lucide-react";
import { MediaItem } from "@/interfaces/petition";

interface VideoEmbedProps {
  media: MediaItem;
  className?: string;
  autoPlay?: boolean;
  showTitle?: boolean;
}

export const VideoEmbed: React.FC<VideoEmbedProps> = ({ 
  media, 
  className = "", 
  autoPlay = false,
  showTitle = true 
}) => {
  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [hasError, setHasError] = useState(false);

  const handlePlayPause = () => {
    const video = document.getElementById(`video-${media.index}`) as HTMLVideoElement;
    if (video) {
      if (isPlaying) {
        video.pause();
      } else {
        video.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleVideoError = () => {
    setHasError(true);
  };

  const handleVideoPlay = () => {
    setIsPlaying(true);
  };

  const handleVideoPause = () => {
    setIsPlaying(false);
  };

  if (hasError) {
    return (
      <Card className={`p-4 border-dashed border-2 ${className}`}>
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              {media.title || "Video"}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Unable to load video.
            </p>
          </div>
          <Button 
            variant="outline" 
            size="sm"
            onClick={() => window.open(media.url, "_blank")}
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
        <video
          id={`video-${media.index}`}
          className="w-full h-full object-cover rounded-lg"
          controls
          preload="metadata"
          onError={handleVideoError}
          onPlay={handleVideoPlay}
          onPause={handleVideoPause}
          poster={media.thumbnail}
        >
          <source src={media.url} type="video/mp4" />
          <source src={media.url} type="video/webm" />
          <source src={media.url} type="video/ogg" />
          Your browser does not support the video tag.
        </video>
        
        {/* Custom play/pause overlay (optional) */}
        {!isPlaying && (
          <div 
            className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-30 cursor-pointer rounded-lg"
            onClick={handlePlayPause}
          >
            <div className="bg-white bg-opacity-90 rounded-full p-4 hover:bg-opacity-100 transition-all duration-200 shadow-lg">
              <Play className="h-8 w-8 text-gray-800 fill-gray-800 ml-1" />
            </div>
          </div>
        )}
      </div>
      
      {showTitle && media.title && (
        <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
          <h4 className="text-sm font-medium text-gray-900 dark:text-white line-clamp-2">
            {media.title}
          </h4>
          {media.description && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-3">
              {media.description}
            </p>
          )}
          {media.duration && (
            <p className="text-xs text-gray-400 mt-1">
              Duration: {Math.floor(media.duration / 60)}:{(media.duration % 60).toFixed(0).padStart(2, "0")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}; 