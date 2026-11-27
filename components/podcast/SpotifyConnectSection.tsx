"use client";

import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Text from "@/components/ui/atoms/typography/Text";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { Podcast } from "@/interfaces/podcast";

// MOCK COMPONENT: This component shows a placeholder for Spotify integration.
// TODO: Implement actual Spotify OAuth connection and podcast import

interface SpotifyConnectSectionProps {
  podcasts?: Podcast[];
}

export function SpotifyConnectSection({ podcasts = [] }: SpotifyConnectSectionProps) {
  const handleConnectSpotify = () => {
    // MOCK: Log the action (in production, this would initiate Spotify OAuth)
    console.log("MOCK: Spotify connect initiated");
    alert("Spotify integration coming soon! This is a prototype feature.");
  };

  // Show first 4 podcasts as preview
  const previewPodcasts = podcasts.slice(0, 4);

  return (
    <section className="space-y-6">
      <Text variant="h4" className="text-gray-900 dark:text-white">
        Connect Your Spotify
      </Text>
      
      <Card className="overflow-hidden border border-gray-200/60 dark:border-gray-800 bg-gradient-to-br from-green-50 via-emerald-50/50 to-white dark:from-green-900/20 dark:via-emerald-900/10 dark:to-gray-900">
        <CardContent className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row items-center gap-6 md:gap-8">
            {/* Left: Spotify logo and description */}
            <div className="flex-1 text-center md:text-left">
              <div className="flex items-center justify-center md:justify-start gap-3 mb-4">
                {/* Spotify Logo */}
                <div className="w-12 h-12 rounded-full bg-[#1DB954] flex items-center justify-center shadow-lg shadow-green-500/30">
                  <svg className="w-7 h-7 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
                  </svg>
                </div>
                <Text variant="h5" className="text-gray-900 dark:text-white">
                  Spotify
                </Text>
              </div>
              
              <Text variant="bodyL" className="text-gray-600 dark:text-gray-300 mb-4 max-w-md">
                Connect your Spotify account to see personalized podcast recommendations based on your listening history.
              </Text>
              
              <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 mb-6 italic">
                🚧 This feature is coming soon
              </Text>
              
              <Button
                onClick={handleConnectSpotify}
                className="bg-[#1DB954] hover:bg-[#1ed760] text-white font-medium px-6"
              >
                <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
                </svg>
                Connect Spotify
              </Button>
            </div>
            
            {/* Right: Podcast preview */}
            {previewPodcasts.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex -space-x-3">
                  {previewPodcasts.map((podcast, index) => (
                    <div
                      key={podcast.id}
                      className="w-14 h-14 rounded-lg overflow-hidden border-2 border-white dark:border-gray-800 shadow-md hover:scale-110 hover:z-10 transition-transform"
                      style={{ zIndex: 4 - index }}
                    >
                      <PodcastImage
                        src={podcast.image_url || "/placeholder-podcast.png"}
                        alt={podcast.name || "Podcast"}
                        width={56}
                        height={56}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                </div>
                <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 ml-2">
                  +{Math.max(0, podcasts.length - 4)} more
                </Text>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}


