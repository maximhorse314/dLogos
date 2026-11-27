import React, { useState } from "react";
import { Tweet } from "react-tweet";
import { Button } from "@/components/ui/button";

interface HighlightTweetProps {
  tweetUrl: string;
  className?: string;
}

export const HighlightTweet: React.FC<HighlightTweetProps> = ({ 
  tweetUrl, 
  className = "" 
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const extractTweetId = (url: string): string | null => {
    try {
      const regex = /status\/(\d+)/;
      const match = url.match(regex);
      return match ? match[1] : null;
    } catch (error) {
      console.error("Error extracting tweet ID:", error);
      return null;
    }
  };

  const handleTweetClick = () => {
    // Open the original tweet URL in a new tab
    window.open(tweetUrl, "_blank", "noopener,noreferrer");
  };

  const tweetId = extractTweetId(tweetUrl);

  if (!tweetId) {
    console.error("HighlightTweet - Invalid tweet URL:", tweetUrl);
    return null;
  }

  return (
    <div className={`rounded-xl border bg-white/50 dark:bg-black/20 backdrop-blur-sm p-3 ${className}`}>
      <div className="relative">
        <div 
          className={`[&>div]:!m-0 [&>div>article]:!m-0 [&>div>article]:!border-0 [&>div>article]:!rounded-lg [&>div>article]:!shadow-none transition-all duration-300 overflow-hidden cursor-pointer ${
            isExpanded ? "" : "max-h-96"
          }`}
          onClick={handleTweetClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleTweetClick();
            }
          }}
        >
          <Tweet
            id={tweetId}
            onError={(error) => {
              console.error("Tweet loading error:", error);
            }}
          />
        </div>
        
        {/* Fade overlay and Show more button */}
        {!isExpanded && (
          <div className="relative">
            {/* Gradient fade overlay */}
            <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-white/95 via-white/80 via-white/50 via-white/20 dark:from-black/95 dark:via-black/80 dark:via-black/50 dark:via-black/20 to-transparent pointer-events-none" />
            
            {/* Show more button */}
            <div className="flex justify-center pt-4">
              <Button
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation(); // Prevent triggering the tweet click
                  setIsExpanded(true);
                }}
                className="bg-white/90 dark:bg-black/90 backdrop-blur-sm hover:bg-white dark:hover:bg-black border-gray-200 dark:border-gray-700 transition-colors"
              >
                <svg 
                  className="w-4 h-4 mr-2" 
                  fill="none" 
                  stroke="currentColor" 
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
                Show more
              </Button>
            </div>
          </div>
        )}

        {/* Show less button when expanded */}
        {isExpanded && (
          <div className="flex justify-center pt-4">
            <Button
              variant="outline"
              onClick={(e) => {
                e.stopPropagation(); // Prevent triggering the tweet click
                setIsExpanded(false);
              }}
              className="bg-white/90 dark:bg-black/90 backdrop-blur-sm hover:bg-white dark:hover:bg-black border-gray-200 dark:border-gray-700 transition-colors"
            >
              <svg 
                className="w-4 h-4 mr-2" 
                fill="none" 
                stroke="currentColor" 
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
              </svg>
              Show less
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default HighlightTweet; 