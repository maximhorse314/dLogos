"use client";

import React from "react";
import Image from "next/image";
import { ExternalLink, Share2, CheckCircle2, MessageCircle, Heart, Repeat2 } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/atoms/typography/Text";
import type { SignalThread } from "./types";
import { formatEngagement, formatTimeAgo } from "./data";

interface SignalHeroProps {
  thread: SignalThread;
  totalEndorsements: number;
  onShareClick: () => void;
  className?: string;
}

export function SignalHero({
  thread,
  totalEndorsements,
  onShareClick,
  className,
}: SignalHeroProps) {
  const timeSinceStart = formatTimeAgo(thread.startedAt);

  return (
    <section
      className={cn(
        "relative rounded-2xl overflow-hidden",
        "bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900",
        "border border-gray-700/50",
        className
      )}
    >
      {/* Background pattern */}
      <div className="absolute inset-0 opacity-5">
        <div className="absolute inset-0 bg-[url('/patterns/grid.svg')] bg-repeat" />
      </div>

      <div className="relative z-10 p-6 md:p-8 lg:p-10">
        {/* Source Attribution */}
        <div className="flex items-center gap-2 mb-6">
          <Badge
            variant="outline"
            className="bg-[#1DA1F2]/10 text-[#1DA1F2] border-[#1DA1F2]/30 font-medium"
          >
            <svg className="w-3.5 h-3.5 mr-1.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            Synthesized from X
          </Badge>
          <span className="text-gray-400 text-sm">•</span>
          <span className="text-gray-400 text-sm">Started {timeSinceStart}</span>
        </div>

        {/* Thread Author Section */}
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-10">
          {/* Left: Author + Tweet Preview */}
          <div className="flex-1 space-y-5">
            {/* Author Info */}
            <div className="flex items-center gap-3">
              <div className="relative">
                <Image
                  src={thread.authorAvatar}
                  alt={thread.authorName}
                  width={56}
                  height={56}
                  className="rounded-full ring-2 ring-gray-700"
                />
                {thread.authorVerified && (
                  <div className="absolute -bottom-1 -right-1 bg-[#1DA1F2] rounded-full p-0.5">
                    <CheckCircle2 className="w-4 h-4 text-white" />
                  </div>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <Text className="text-white font-bold text-lg">
                    {thread.authorName}
                  </Text>
                </div>
                <Text className="text-gray-400 text-sm">{thread.authorHandle}</Text>
              </div>
            </div>

            {/* Tweet Preview */}
            <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700/50">
              <Text className="text-gray-100 text-lg leading-relaxed">
                &ldquo;{thread.tweetPreview}&rdquo;
              </Text>

              {/* Engagement Stats */}
              <div className="flex items-center gap-6 mt-4 pt-4 border-t border-gray-700/50">
                <div className="flex items-center gap-1.5 text-gray-400">
                  <MessageCircle className="w-4 h-4" />
                  <span className="text-sm font-medium">
                    {formatEngagement(thread.engagementStats.replies)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-gray-400">
                  <Repeat2 className="w-4 h-4" />
                  <span className="text-sm font-medium">
                    {formatEngagement(thread.engagementStats.reposts)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-gray-400">
                  <Heart className="w-4 h-4" />
                  <span className="text-sm font-medium">
                    {formatEngagement(thread.engagementStats.likes)}
                  </span>
                </div>
                <a
                  href={thread.tweetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto flex items-center gap-1.5 text-[#1DA1F2] hover:text-[#1DA1F2]/80 transition-colors text-sm"
                >
                  View thread
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Right: Hook + CTA */}
          <div className="lg:w-[380px] space-y-5">
            {/* Hook */}
            <div className="space-y-3">
              <Text
                variant="h2"
                className="text-white font-author text-2xl md:text-3xl font-bold tracking-tight"
              >
                What {formatEngagement(thread.engagementStats.replies)} replies reveal about who should appear on{" "}
                <span className="text-purple-400">{thread.podcast.name}</span>
              </Text>
              <Text className="text-gray-300 text-base">
                We synthesized the conversation to find the guests fans actually want.
                See who&apos;s leading and add your voice.
              </Text>
            </div>

            {/* Stats Row */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Image
                  src={thread.podcast.image}
                  alt={thread.podcast.name}
                  width={40}
                  height={40}
                  className="rounded-lg"
                />
                <div>
                  <Text className="text-white text-sm font-medium">
                    {thread.podcast.name}
                  </Text>
                  <Text className="text-gray-400 text-xs">
                    hosted by {thread.podcast.host}
                  </Text>
                </div>
              </div>
            </div>

            {/* Endorsement Count */}
            <div className="bg-purple-900/20 rounded-xl p-4 border border-purple-500/20">
              <div className="flex items-center justify-between">
                <div>
                  <Text className="text-purple-300 text-sm font-medium">
                    Community Endorsements
                  </Text>
                  <Text className="text-white text-2xl font-bold">
                    {totalEndorsements.toLocaleString()}
                  </Text>
                </div>
                <div className="text-right">
                  <Text className="text-purple-300 text-sm">
                    from this thread
                  </Text>
                </div>
              </div>
            </div>

            {/* Primary Share CTA */}
            <Button
              onClick={onShareClick}
              className={cn(
                "w-full h-12 text-base font-bold rounded-xl",
                "bg-gradient-to-r from-[#1DA1F2] to-[#0d8bdb]",
                "hover:from-[#0d8bdb] hover:to-[#0a7bc4]",
                "text-white shadow-lg shadow-[#1DA1F2]/20",
                "transition-all duration-200"
              )}
            >
              <Share2 className="w-5 h-5 mr-2" />
              Share insight to X
            </Button>

            <Text className="text-gray-500 text-xs text-center">
              Powered by signal from {formatEngagement(thread.engagementStats.replies)} fans
            </Text>
          </div>
        </div>
      </div>
    </section>
  );
}

export default SignalHero;
