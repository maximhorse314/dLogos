"use client";

import React, { useEffect, useState } from "react";
import { Search, Calendar, Clock, Play, Pause } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/atoms/button/Button";
import { Card } from "@/components/ui/card";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { formatDate } from "@/utils/utils";
import type { PodcastEpisode } from "@/interfaces/podcast";

interface EpisodesSectionV2Props {
  episodes: PodcastEpisode[];
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes} min`;
}

export function EpisodesSectionV2({ episodes }: EpisodesSectionV2Props) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filteredEpisodes, setFilteredEpisodes] = useState<PodcastEpisode[]>(episodes);
  const [playingEpisodeId, setPlayingEpisodeId] = useState<string | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioRef, setAudioRef] = useState<HTMLAudioElement | null>(null);

  useEffect(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) {
      setFilteredEpisodes(episodes);
      return;
    }

    setFilteredEpisodes(
      episodes.filter((episode) => episode.name?.toLowerCase().includes(query))
    );
  }, [episodes, searchTerm]);

  useEffect(() => {
    return () => {
      if (audioRef) {
        audioRef.pause();
      }
    };
  }, [audioRef]);

  const togglePlayPause = (episode: PodcastEpisode) => {
    if (!episode.audio_url) return;

    if (playingEpisodeId === episode.id && audioRef) {
      if (audioRef.paused) {
        audioRef.play();
      } else {
        audioRef.pause();
      }
      return;
    }

    if (audioRef) {
      audioRef.pause();
      setIsAudioPlaying(false);
    }

    const audio = new Audio(episode.audio_url);
    audio.play();
    setAudioRef(audio);
    setPlayingEpisodeId(episode.id);
    setIsAudioPlaying(true);

    audio.addEventListener("play", () => setIsAudioPlaying(true));
    audio.addEventListener("pause", () => setIsAudioPlaying(false));
    audio.addEventListener("ended", () => {
      setPlayingEpisodeId(null);
      setIsAudioPlaying(false);
    });
  };

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white">
          Episodes
        </h2>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          type="text"
          placeholder="Search episodes..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10"
        />
      </div>

      {filteredEpisodes.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">No episodes found</p>
      ) : (
        <div className="space-y-4">
          {filteredEpisodes.map((episode) => (
            <Card key={episode.id} className="p-4 sm:p-5 md:p-6 border border-border/50">
              <div className="flex flex-col sm:flex-row gap-4 sm:gap-5">
                {episode.image_url && (
                  <div className="relative w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 flex-shrink-0">
                    <PodcastImage
                      src={episode.image_url}
                      alt={episode.name}
                      width={96}
                      height={96}
                      className="object-cover rounded w-full h-full"
                    />
                  </div>
                )}

                <div className="flex-1 space-y-3 min-w-0">
                  <h3 className="text-sm sm:text-base md:text-lg font-semibold leading-tight break-words">
                    {episode.name}
                  </h3>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      <span>{formatDate(episode.date_published)}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      <span>{formatDuration(episode.duration || 0)}</span>
                    </span>
                  </div>

                  <div
                    className="text-muted-foreground text-xs sm:text-sm leading-relaxed break-words"
                    style={{
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                    dangerouslySetInnerHTML={{ __html: episode.description || "" }}
                  />

                  {episode.audio_url && (
                    <Button
                      size="sm"
                      onClick={() => togglePlayPause(episode)}
                      className="w-full sm:w-auto"
                    >
                      {playingEpisodeId === episode.id && isAudioPlaying ? (
                        <>
                          <Pause className="mr-2 h-4 w-4" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="mr-2 h-4 w-4" />
                          Play
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

export default EpisodesSectionV2;
